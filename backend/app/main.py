"""CoverProof API: describe a denied claim, get an appeal letter whose every sentence cites Medicare policy text."""

from __future__ import annotations

import json
import logging
import os
import re
import sys
import time
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from email_validator import EmailNotValidError, validate_email
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import func, select

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai-engine"))

from appealwise_engine import llm  # noqa: E402
from appealwise_engine.agent import CARC, draft_appeal, source_texts  # noqa: E402
from appealwise_engine.checker import check_sentence  # noqa: E402
from appealwise_engine.phi import redact  # noqa: E402
from appealwise_engine.retrieval import ARTIFACTS, MODES, Retriever  # noqa: E402

from .auth import DUMMY_HASH, clear_attempts, client_ip, current_user, hash_password, issue_token, throttle, verify_password  # noqa: E402
from .db import HOSTED, Case, SessionLocal, User, now  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("appealwise")

MAX_BODY_BYTES = 64 * 1024
# Hosted demo has no LLM: the extractive drafter runs instead. Locally, Ollama is used when it answers.
LLM_ENABLED = os.environ.get("LLM_ENABLED", "true").lower() not in {"0", "false", "no"}
STATES = frozenset(
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA "
    "RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS".split()
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if HOSTED:  # serverless cold starts stay fast; migrations run as a deploy step (see README)
        yield
        return
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    cfg.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "migrations"))
    try:
        command.upgrade(cfg, "head")  # schema is always current before the first request
    except Exception:
        # Two cold starts can race on an empty database; the loser retries once the winner committed.
        log.warning("migration failed, retrying once", exc_info=True)
        time.sleep(1.5)
        command.upgrade(cfg, "head")
    yield


app = FastAPI(
    title="CoverProof API",
    version="1.0.0",
    description="Claim-denial appeal copilot grounded in CMS coverage policy.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.environ.get("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method in {"POST", "PATCH"}:
        if "chunked" in request.headers.get("transfer-encoding", "").lower():  # would bypass the length check below
            return JSONResponse(status_code=411, content={"detail": "Content-Length required"})
        length = request.headers.get("content-length")
        if length is not None and (not length.isdigit() or int(length) > MAX_BODY_BYTES):
            return JSONResponse(status_code=413, content={"detail": "Request body too large"})
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    """Field errors without echoing submitted values (FastAPI's default includes passwords)."""
    detail = [
        {"loc": list(e["loc"]), "msg": str(e["msg"]).removeprefix("Value error, "), "type": e["type"]} for e in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": detail})


@lru_cache(maxsize=1)
def retriever() -> Retriever:
    return Retriever(Path(os.environ.get("ARTIFACTS_DIR", ARTIFACTS)))


# --- schemas -----------------------------------------------------------------

CHECK_DELIVERABILITY = os.environ.get("EMAIL_CHECK_DELIVERABILITY", "true").lower() not in {"0", "false", "no"}


def normalize_email(value: str, deliverability: bool = False) -> str:
    try:
        return validate_email(value.strip(), check_deliverability=deliverability, timeout=3).normalized.lower()
    except EmailNotValidError as exc:
        raise ValueError(str(exc)) from None


class SignupIn(BaseModel):
    email: str = Field(max_length=254)
    name: str = Field(max_length=100)
    password: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return normalize_email(v)  # syntax only here: the DNS check runs in the handler, after the throttle

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Enter your name")
        return v

    @field_validator("password")
    @classmethod
    def _password(cls, v: str) -> str:
        if len(v) < 8:
            raise ValueError("Use at least 8 characters")
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Use at least one letter and one number")
        return v

    @model_validator(mode="after")
    def _password_not_email(self) -> SignupIn:
        local = self.email.split("@")[0]
        if len(local) >= 3 and local in self.password.lower():
            raise ValueError("Password must not contain your email address")
        return self


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return normalize_email(v)  # syntax only: never reveal whether a domain or account exists


class EmailCheckIn(BaseModel):
    email: str = Field(max_length=254)


HCPCS = re.compile(r"[A-Z0-9]\d{3}[A-Z0-9]")
ICD10 = re.compile(r"[A-TV-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?")
CARC_CODE = re.compile(r"((CO|PR|OA|PI)-?)?[A-Z]?\d{1,3}")
Mode = Literal["bm25", "dense", "hybrid", "bm25+rerank", "dense+rerank", "hybrid+rerank"]


def _upper_or_none(v: str | None) -> str | None:
    v = (v or "").strip().upper()
    return v or None


class CaseIn(BaseModel):
    title: str | None = Field(None, max_length=120)
    payer: str = Field("Medicare", max_length=80)
    state: str | None = Field(None, max_length=4)
    service: str = Field(max_length=300)
    service_code: str | None = Field(None, max_length=12)
    diagnosis: str = Field(max_length=300)
    diagnosis_code: str | None = Field(None, max_length=12)
    denial_code: str | None = Field(None, max_length=12)
    denial_reason: str = Field("", max_length=1000)
    facts: list[str] = Field(default_factory=list, max_length=12)
    mode: Mode = "hybrid+rerank"
    use_llm: bool = True

    @field_validator("service", "diagnosis")
    @classmethod
    def _required(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 3:
            raise ValueError("Describe it in at least 3 characters")
        return v

    @field_validator("state")
    @classmethod
    def _state(cls, v: str | None) -> str | None:
        v = _upper_or_none(v)
        if v and v not in STATES:
            raise ValueError("Use a two-letter US state or territory code")
        return v

    @field_validator("service_code")
    @classmethod
    def _hcpcs(cls, v: str | None) -> str | None:
        v = _upper_or_none(v)
        if v and not HCPCS.fullmatch(v):
            raise ValueError("HCPCS/CPT codes are 5 characters, like E0601 or 95810")
        return v

    @field_validator("diagnosis_code")
    @classmethod
    def _icd(cls, v: str | None) -> str | None:
        v = _upper_or_none(v)
        if v and not ICD10.fullmatch(v):
            raise ValueError("ICD-10-CM codes look like G47.33 or M17.11")
        return v

    @field_validator("denial_code")
    @classmethod
    def _carc(cls, v: str | None) -> str | None:
        v = _upper_or_none(v)
        if v and not CARC_CODE.fullmatch(v):
            raise ValueError("Denial codes look like CO-50 or 197")
        return v

    @field_validator("facts")
    @classmethod
    def _facts(cls, v: list[str]) -> list[str]:
        out = [" ".join(f.split()) for f in v if f.strip()]
        if any(len(f) > 400 for f in out):
            raise ValueError("Keep each fact under 400 characters")
        return out


class CasePatch(BaseModel):
    status: Literal["draft", "ready", "submitted", "won", "lost"] | None = None
    letter: str | None = Field(None, max_length=20000)


class SentenceIn(BaseModel):
    text: str = Field(min_length=3, max_length=600)
    cites: list[Annotated[str, Field(max_length=4)]] = Field(max_length=6)


class SearchIn(BaseModel):
    """POST, not GET: a query may describe a patient, and query strings end up in access logs."""

    q: str = Field(min_length=3, max_length=300)
    mode: Mode = "hybrid+rerank"
    state: str | None = Field(None, max_length=4)
    k: int = Field(8, ge=1, le=20)


def user_out(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "created_at": u.created_at.isoformat()}


def case_out(c: Case, full: bool = False) -> dict:
    stats = (c.result or {}).get("stats", {})
    out = {
        "id": c.id,
        "title": c.title,
        "payer": c.payer,
        "state": c.state,
        "service": c.service,
        "service_code": c.service_code,
        "diagnosis": c.diagnosis,
        "diagnosis_code": c.diagnosis_code,
        "denial_code": c.denial_code,
        "denial_reason": c.denial_reason,
        "facts": c.facts,
        "status": c.status,
        "drafter": (c.result or {}).get("drafter"),
        "stats": stats,
        "created_at": c.created_at.isoformat(),
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }
    if full:
        out["result"] = c.result
        out["letter"] = c.letter or (c.result or {}).get("letter")
        out["edited"] = c.letter is not None
    return out


# --- auth --------------------------------------------------------------------


@app.post("/api/auth/signup", status_code=201)
def signup(body: SignupIn, request: Request):
    throttle(f"signup:{client_ip(request)}", limit=10, window=3600)
    if CHECK_DELIVERABILITY:  # sync handler: runs in the threadpool, never on the event loop
        try:
            normalize_email(body.email, deliverability=True)
        except ValueError as exc:
            raise HTTPException(422, [{"loc": ["body", "email"], "msg": str(exc), "type": "value_error"}]) from None
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == body.email)):
            raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
        user = User(email=body.email, name=body.name, password_hash=hash_password(body.password))
        db.add(user)
        db.commit()
        return {"token": issue_token(user), "user": user_out(user)}


@app.post("/api/auth/validate-email")
def check_email(body: EmailCheckIn, request: Request):
    """Live signup feedback: syntax plus whether the domain accepts mail. Never says whether an account exists."""
    throttle(f"email-check:{client_ip(request)}", limit=60, window=300)
    try:
        return {"valid": True, "email": normalize_email(body.email, CHECK_DELIVERABILITY), "message": None}
    except ValueError as exc:
        return {"valid": False, "email": None, "message": str(exc)}


@app.post("/api/auth/login")
def login(body: LoginIn, request: Request):
    ip = client_ip(request)
    pair = f"login:{body.email}|{ip}"  # per email+IP so a stranger cannot lock someone out from elsewhere
    throttle(f"login-ip:{ip}", limit=30, window=300)
    throttle(f"login-email:{body.email}", limit=20, window=900)  # caps a distributed guess across many IPs
    throttle(pair, limit=5, window=300)
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == body.email))
    ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not ok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password")
    clear_attempts(pair)
    return {"token": issue_token(user), "user": user_out(user)}


@app.get("/api/auth/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


# --- health, model, reference data ----------------------------------------------


@app.get("/api/health")
def health():
    try:
        r = retriever()
        index = {"loaded": True, "policies": len(r.docs), "spans": len(r.spans)}
    except Exception:  # report, never crash the health check; details go to the log only
        log.exception("index failed to load")
        index = {"loaded": False, "error": "index failed to load"}
    up = LLM_ENABLED and llm.available()
    return {
        "status": "ok" if index["loaded"] else "degraded",
        "index": index,
        "llm": {"enabled": LLM_ENABLED, "reachable": up, "model": llm.OLLAMA_MODEL},
        "modes": list(MODES),
    }


@app.get("/api/model")
def model_card():
    path = ARTIFACTS / "eval.json"
    if not path.exists():
        raise HTTPException(404, "No evaluation report; run ai-engine/scripts/evaluate.py")
    return json.loads(path.read_text())


@app.get("/api/reference")
def reference():
    return {"states": sorted(STATES), "carc": CARC, "modes": list(MODES)}


@app.post("/api/search")
def search(body: SearchIn, user: User = Depends(current_user)):
    throttle(f"search:{user.id}", limit=120, window=300)
    q, mode, k = redact(body.q)[0], body.mode, body.k
    state = (body.state or "").upper() or None
    if state and state not in STATES:
        raise HTTPException(422, "Unknown state")
    r = retriever()
    t = time.perf_counter()
    hits = r.search(q, k=k, mode=mode, state=state)
    out = []
    for h in hits:
        span, doc = r.spans[h.span], r.doc_of(h.span)
        out.append(
            {
                "span_id": h.span,
                "doc_key": doc["key"],
                "doc_kind": doc["kind"],
                "title": doc["title"],
                "section": span["section"],
                "text": span["text"],
                "url": doc["url"],
                "score": round(h.score, 4),
                "rerank": None if h.rerank is None else round(h.rerank, 3),
                "bm25_rank": h.bm25_rank,
                "dense_rank": h.dense_rank,
            }
        )
    return {"mode": mode, "ms": round((time.perf_counter() - t) * 1000), "hits": out}


@app.get("/api/policies")
def policy(key: str = Query(min_length=2, max_length=20), user: User = Depends(current_user)):
    throttle(f"read:{user.id}", limit=300, window=300)
    r = retriever()
    doc = next((d for d in r.docs if d["key"].lower() == key.strip().lower()), None)
    if doc is None:
        raise HTTPException(404, "Policy not found")
    a, b = doc["spans"]
    return {
        **{k: v for k, v in doc.items() if k != "spans"},
        "spans": [{"id": s["id"], "section": s["section"], "text": s["text"]} for s in r.spans[a:b]],
    }


# --- cases -------------------------------------------------------------------


def run_agent(c: Case, mode: str, use_llm: bool) -> dict:
    case = {
        "service": c.service,
        "service_code": c.service_code,
        "diagnosis": c.diagnosis,
        "diagnosis_code": c.diagnosis_code,
        "denial_code": c.denial_code,
        "denial_reason": c.denial_reason,
        "state": c.state,
        "facts": c.facts,
    }
    return draft_appeal(case, retriever(), mode=mode, use_llm=use_llm and LLM_ENABLED)


def draft_quota(user: User) -> None:
    throttle(f"draft:{user.id}", limit=30, window=3600)
    throttle("draft:all", limit=600, window=3600)  # caps total drafting cost however many accounts exist


def build_case(body: CaseIn, owner_id: int, use_llm: bool) -> Case:
    """Redact every free-text field, then run the agent. Nothing is stored here."""
    fields = {}
    for key in ("service", "diagnosis", "denial_reason"):
        fields[key], _ = redact(getattr(body, key))
    facts = [redact(f)[0] for f in body.facts]
    title = redact(body.title or f"{body.service[:60]}{f' ({body.service_code})' if body.service_code else ''}")[0]
    c = Case(
        owner_id=owner_id,
        title=title[:200],
        payer=redact(body.payer.strip())[0] or "Medicare",
        state=body.state,
        service_code=body.service_code,
        diagnosis_code=body.diagnosis_code,
        denial_code=body.denial_code,
        facts=facts,
        created_at=now(),
        updated_at=now(),
        **fields,
    )
    try:
        c.result = run_agent(c, body.mode, use_llm)
    except Exception:
        log.exception("agent failed")
        raise HTTPException(500, "Drafting failed; please try again") from None
    c.status = "ready" if c.result["stats"]["kept"] else "draft"
    return c


@app.post("/api/cases", status_code=201)
def create_case(body: CaseIn, user: User = Depends(current_user)):
    draft_quota(user)
    c = build_case(body, user.id, body.use_llm)
    with SessionLocal() as db:
        db.add(c)
        db.commit()
        return case_out(c, full=True)


@app.post("/api/demo/draft")
def demo_draft(body: CaseIn, request: Request):
    """No-account demo: the same agent with the extractive drafter, nothing stored, tight per-IP and global limits."""
    throttle(f"demo:{client_ip(request)}", limit=8, window=3600)
    throttle("draft:all", limit=600, window=3600)
    return {**case_out(build_case(body, 0, use_llm=False), full=True), "demo": True}


def owned_case(db, case_id: int, user: User) -> Case:
    c = db.get(Case, case_id)
    if c is None or c.owner_id != user.id:  # 404 either way: don't reveal other users' ids
        raise HTTPException(404, "Case not found")
    return c


@app.get("/api/cases")
def list_cases(user: User = Depends(current_user)):
    with SessionLocal() as db:
        rows = db.scalars(select(Case).where(Case.owner_id == user.id).order_by(Case.created_at.desc()).limit(200))
        return [case_out(c) for c in rows]


@app.get("/api/cases/{case_id}")
def get_case(case_id: int, user: User = Depends(current_user)):
    with SessionLocal() as db:
        return case_out(owned_case(db, case_id, user), full=True)


@app.patch("/api/cases/{case_id}")
def update_case(case_id: int, body: CasePatch, user: User = Depends(current_user)):
    throttle(f"write:{user.id}", limit=120, window=300)
    with SessionLocal() as db:
        c = owned_case(db, case_id, user)
        if body.status:
            c.status = body.status
        if body.letter is not None:
            c.letter = redact(body.letter)[0]
        db.commit()
        return case_out(c, full=True)


@app.post("/api/cases/{case_id}/redraft")
def redraft(case_id: int, mode: Mode = "hybrid+rerank", use_llm: bool = True, user: User = Depends(current_user)):
    draft_quota(user)
    with SessionLocal() as db:
        c = owned_case(db, case_id, user)
        try:
            c.result = run_agent(c, mode, use_llm)
        except Exception:
            log.exception("agent failed")
            raise HTTPException(500, "Drafting failed; please try again") from None
        c.letter = None
        if c.status == "draft" and c.result["stats"]["kept"]:
            c.status = "ready"
        db.commit()
        return case_out(c, full=True)


@app.post("/api/cases/{case_id}/check")
def check_custom_sentence(case_id: int, body: SentenceIn, user: User = Depends(current_user)):
    """Check a sentence the user wrote against this case's sources, with the same gates the agent uses."""
    throttle(f"check:{user.id}", limit=120, window=300)
    with SessionLocal() as db:
        c = owned_case(db, case_id, user)
        sources = source_texts((c.result or {}).get("sources", []))
    v = check_sentence(redact(body.text)[0], [x.strip("[] ").upper() for x in body.cites], sources, retriever().reranker)
    return {"supported": v.supported, "reasons": v.reasons, "lexical": v.lexical, "semantic": v.semantic, "evidence": v.evidence}


@app.delete("/api/cases/{case_id}", status_code=204)
def delete_case(case_id: int, user: User = Depends(current_user)):
    throttle(f"write:{user.id}", limit=120, window=300)
    with SessionLocal() as db:
        db.delete(owned_case(db, case_id, user))
        db.commit()


@app.get("/api/overview")
def overview(user: User = Depends(current_user)):
    """Workspace totals; the overturn rate is measured from outcomes the user records."""
    with SessionLocal() as db:
        by_status = dict(
            db.execute(select(Case.status, func.count()).where(Case.owner_id == user.id).group_by(Case.status)).all()
        )
        results = [r for (r,) in db.execute(select(Case.result).where(Case.owner_id == user.id)) if r]
    drafted = sum(r["stats"]["drafted"] for r in results)
    first = sum(r["stats"]["supported_first_pass"] for r in results)
    kept = sum(r["stats"]["kept"] for r in results)
    cited = {s["doc_key"] for r in results for s in r.get("sources", []) if s["kind"] == "policy"}
    decided = by_status.get("won", 0) + by_status.get("lost", 0)
    return {
        "cases": sum(by_status.values()),
        "by_status": by_status,
        "sentences_drafted": drafted,
        "sentences_kept": kept,
        "first_pass_support": round(first / drafted, 3) if drafted else None,
        "policies_cited": len(cited),
        "overturn_rate": round(by_status.get("won", 0) / decided, 3) if decided else None,
    }
