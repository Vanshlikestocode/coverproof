import pytest
from app.main import app
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # runs lifespan -> migrations
        yield c


@pytest.fixture(autouse=True)
def reset_throttle(client):
    """Each test starts with clean rate-limit state (limits are per client IP, shared by all tests)."""
    from app.db import Attempt, SessionLocal

    with SessionLocal() as db:
        db.query(Attempt).delete()
        db.commit()


def auth(client, email="ana@example.com", name="Ana", password="correct-horse-7"):
    r = client.post("/api/auth/signup", json={"email": email, "name": name, "password": password})
    if r.status_code == 409:
        r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code in (200, 201), r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


CASE = {
    "service": "Positive airway pressure device (CPAP)",
    "service_code": "e0601",
    "diagnosis": "Obstructive sleep apnea (adult)",
    "diagnosis_code": "g47.33",
    "denial_code": "co-50",
    "denial_reason": "Not medically necessary",
    "state": "oh",
    "facts": ["Home sleep test: AHI of 22 events per hour with 148 events recorded.", "  "],
    "use_llm": False,
}


def test_health_model_reference(client):
    h = client.get("/api/health").json()
    assert h["index"]["loaded"] and h["index"]["policies"] > 1000 and h["llm"]["reachable"] is False
    m = client.get("/api/model").json()
    assert {"code_grounded", "passage_questions"} <= set(m["retrieval"]) and "checker" in m
    ref = client.get("/api/reference").json()
    assert "OH" in ref["states"] and ref["carc"]["50"]


def test_signup_login_me(client):
    h = auth(client, "bob@example.com", "Bob")
    assert client.get("/api/auth/me", headers=h).json()["email"] == "bob@example.com"
    assert (
        client.post("/api/auth/signup", json={"email": "BOB@example.com", "name": "B", "password": "whatever1"}).status_code
        == 409
    )
    assert client.post("/api/auth/signup", json={"email": "bad", "name": "B", "password": "whatever1"}).status_code == 422


def test_auth_required_everywhere(client):
    for method, path in [
        ("get", "/api/cases"),
        ("post", "/api/cases"),
        ("get", "/api/overview"),
        ("post", "/api/search"),
        ("get", "/api/policies?key=L33718"),
    ]:
        assert getattr(client, method)(path).status_code == 401, path
    assert client.get("/api/cases", headers={"Authorization": "Bearer nonsense"}).status_code == 401


def test_login_rate_limit(client):
    auth(client, "rl@example.com", "RL")
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": "rl@example.com", "password": "wrong-pass"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "rl@example.com", "password": "correct-horse-7"}).status_code == 429


def test_full_case_journey(client):
    h = auth(client)
    r = client.post("/api/cases", json=CASE, headers=h)
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["service_code"] == "E0601" and c["diagnosis_code"] == "G47.33" and c["denial_code"] == "CO-50" and c["state"] == "OH"
    assert c["facts"] == [CASE["facts"][0]]  # blank facts dropped
    assert c["status"] == "ready" and c["drafter"] == "extractive" and c["result"]["stats"]["kept"] > 0
    assert "References" in c["letter"] and not c["edited"]
    cid = c["id"]

    assert any(x["id"] == cid for x in client.get("/api/cases", headers=h).json())
    p = client.patch(
        f"/api/cases/{cid}", json={"status": "submitted", "letter": "Edited letter, call 555-123-4567."}, headers=h
    ).json()
    assert p["status"] == "submitted" and p["edited"] and "555-123-4567" not in p["letter"]
    assert client.patch(f"/api/cases/{cid}", json={"status": "bogus"}, headers=h).status_code == 422

    ok = client.post(
        f"/api/cases/{cid}/check",
        json={"text": "The home sleep test recorded an AHI of 22 events per hour.", "cites": ["F3"]},
        headers=h,
    ).json()
    assert ok["supported"], ok
    bad = client.post(
        f"/api/cases/{cid}/check",
        json={"text": "The home sleep test recorded an AHI of 31 events per hour.", "cites": ["F3"]},
        headers=h,
    ).json()
    assert not bad["supported"] and any("31" in x for x in bad["reasons"])

    rd = client.post(f"/api/cases/{cid}/redraft?mode=bm25&use_llm=false", headers=h).json()
    assert rd["result"]["mode"] == "bm25" and not rd["edited"] and rd["status"] == "submitted"

    s = client.post(
        "/api/search",
        json={"q": "When is CPAP covered for sleep apnea", "mode": "hybrid+rerank", "state": "OH", "k": 5},
        headers=h,
    ).json()
    assert len(s["hits"]) == 5 and s["hits"][0]["rerank"] is not None
    pol = client.get("/api/policies?key=l33718", headers=h).json()
    assert pol["key"] == "L33718" and pol["spans"]
    assert client.get("/api/policies?key=L00000", headers=h).status_code == 404

    client.patch(f"/api/cases/{cid}", json={"status": "won"}, headers=h)
    ov = client.get("/api/overview", headers=h).json()
    assert ov["cases"] >= 1 and ov["overturn_rate"] == 1.0 and ov["policies_cited"] > 0

    other = auth(client, "eve@example.com", "Eve")
    for method, path, kw in [
        ("get", f"/api/cases/{cid}", {}),
        ("patch", f"/api/cases/{cid}", {"json": {"status": "lost"}}),
        ("post", f"/api/cases/{cid}/redraft", {}),
        ("post", f"/api/cases/{cid}/check", {"json": {"text": "abc def", "cites": ["F1"]}}),
        ("delete", f"/api/cases/{cid}", {}),
    ]:
        assert getattr(client, method)(path, headers=other, **kw).status_code == 404, path
    assert client.get("/api/overview", headers=other).json()["cases"] == 0

    assert client.delete(f"/api/cases/{cid}", headers=h).status_code == 204
    assert client.get(f"/api/cases/{cid}", headers=h).status_code == 404


def test_identifiers_redacted_before_storage(client):
    h = auth(client, "phi@example.com", "Phi")
    body = {
        **CASE,
        "title": "Case for jo@clinic.org",
        "denial_reason": "Member ID: XK-99812 denied",
        "facts": ["MBI 1EG4-TE5-MK73, SSN 123-45-6789, DOB: 04/12/1950"],
    }
    c = client.post("/api/cases", json=body, headers=h).json()
    blob = str(client.get(f"/api/cases/{c['id']}", headers=h).json())
    for secret in ("jo@clinic.org", "XK-99812", "1EG4-TE5-MK73", "123-45-6789", "04/12/1950"):
        assert secret not in blob, secret


@pytest.mark.parametrize(
    "patch, field, needle",
    [
        ({"service": "  "}, "service", "at least 3"),
        ({"service_code": "E06"}, "service_code", "5 characters"),
        ({"diagnosis_code": "G4733"}, "diagnosis_code", "G47.33"),
        ({"denial_code": "denied!"}, "denial_code", "CO-50"),
        ({"state": "ZZ"}, "state", "two-letter"),
        ({"facts": ["x" * 401]}, "facts", "400"),
        ({"facts": ["a"] * 13}, "facts", "at most 12"),
        ({"mode": "magic"}, "mode", "hybrid+rerank"),
    ],
)
def test_case_validation_messages(client, patch, field, needle):
    h = auth(client)
    r = client.post("/api/cases", json={**CASE, **patch}, headers=h)
    assert r.status_code == 422
    hit = [e for e in r.json()["detail"] if e["loc"][-1] == field or e["loc"][1] == field]
    assert hit and needle in hit[0]["msg"], r.json()


def test_body_size_limit_and_security_headers(client):
    h = auth(client)
    big = client.post(
        "/api/cases", headers={**h, "content-type": "application/json"}, content=b'{"service":"' + b"x" * 70000 + b'"}'
    )
    assert big.status_code == 413
    r = client.get("/api/cases", headers=h)
    assert (
        r.headers["x-content-type-options"] == "nosniff"
        and r.headers["x-frame-options"] == "DENY"
        and r.headers["cache-control"] == "no-store"
    )


def test_search_validation_and_state_filter(client):
    h = auth(client)

    def post(**body):
        return client.post("/api/search", json=body, headers=h)

    assert post(q="ab").status_code == 422
    assert post(q="cpap device", state="ZZ").status_code == 422
    assert post(q="cpap device", mode="magic").status_code == 422
    assert post(q="knee arthroscopy", state="CA", mode="bm25", k=10).json()["hits"]
    assert client.get("/api/search?q=cpap%20device", headers=h).status_code == 405  # never in a URL (access logs)


def test_draft_rate_limit(client):
    from app.db import Attempt, SessionLocal, now

    h = auth(client, "busy@example.com", "Busy")
    uid = client.get("/api/auth/me", headers=h).json()["id"]
    with SessionLocal() as db:
        db.add_all([Attempt(key=f"draft:{uid}", at=now()) for _ in range(30)])
        db.commit()
    assert client.post("/api/cases", json=CASE, headers=h).status_code == 429


def test_agent_failure_hides_internals(client, monkeypatch):
    import app.main as main

    def boom(*a, **k):
        raise RuntimeError("/secret/path/details")

    monkeypatch.setattr(main, "draft_appeal", boom)
    h = auth(client)
    r = client.post("/api/cases", json=CASE, headers=h)
    assert r.status_code == 500 and "/secret" not in r.text


@pytest.mark.parametrize(
    "payload, field, needle",
    [
        ({"email": "not-an-email", "name": "A", "password": "abc12345"}, "email", "@"),
        ({"email": "ok@example.org", "name": "   ", "password": "abc12345"}, "name", "Enter your name"),
        ({"email": "ok@example.org", "name": "A", "password": "short1"}, "password", "8 characters"),
        ({"email": "ok@example.org", "name": "A", "password": "lettersonly"}, "password", "letter and one number"),
        ({"email": "jordan@example.org", "name": "A", "password": "jordan2024!"}, None, "must not contain your email"),
    ],
)
def test_signup_validation_messages(client, payload, field, needle):
    r = client.post("/api/auth/signup", json=payload)
    assert r.status_code == 422
    hit = [e for e in r.json()["detail"] if needle in e["msg"]]
    assert hit, r.json()
    if field:
        assert hit[0]["loc"][-1] == field


def test_validation_errors_never_echo_password(client):
    r = client.post("/api/auth/signup", json={"email": "z@example.org", "name": "Z", "password": "secretonly"})
    assert r.status_code == 422 and "secretonly" not in r.text and "input" not in r.text


def test_login_burst_cannot_exceed_limit(client):
    from concurrent.futures import ThreadPoolExecutor

    auth(client, "burst@example.com", "Burst")
    body = {"email": "burst@example.com", "password": "wrong-pass-1"}
    with ThreadPoolExecutor(10) as pool:
        codes = list(pool.map(lambda _: client.post("/api/auth/login", json=body).status_code, range(20)))
    assert codes.count(401) <= 5 and codes.count(429) >= 15, codes


def test_email_deliverability_dns():
    """Needs network: real DNS lookups. Skipped offline."""
    import socket

    from app.main import normalize_email

    try:
        socket.gethostbyname("gmail.com")
    except OSError:
        pytest.skip("no network")
    assert normalize_email("someone@gmail.com", deliverability=True) == "someone@gmail.com"
    with pytest.raises(ValueError):
        normalize_email("someone@example.com", deliverability=True)


# --- regressions for the independent security review (VERIFICATION_REPORT.md) ---------------------------


def test_chunked_body_rejected(client):
    r = client.post(
        "/api/auth/login",
        headers={"transfer-encoding": "chunked", "content-type": "application/json"},
        content=iter([b'{"email":', b'"x@y.org"}']),
    )
    assert r.status_code == 411


def test_cites_items_bounded(client):
    h = auth(client)
    cid = client.post("/api/cases", json=CASE, headers=h).json()["id"]
    r = client.post(f"/api/cases/{cid}/check", json={"text": "abc def ghi", "cites": ["F1" * 500]}, headers=h)
    assert r.status_code == 422


def test_payer_and_search_query_redacted(client):
    h = auth(client, "payer@example.com", "Payer")
    c = client.post("/api/cases", json={**CASE, "payer": "Plan for jo@clinic.org"}, headers=h).json()
    assert "jo@clinic.org" not in c["payer"]
    s = client.post("/api/search", json={"q": "cpap for patient jo@clinic.org"}, headers=h)
    assert s.status_code == 200 and "jo@clinic.org" not in s.text


def test_patch_is_rate_limited(client):
    h = auth(client, "patcher@example.com", "Patcher")
    cid = client.post("/api/cases", json=CASE, headers=h).json()["id"]
    codes = [client.patch(f"/api/cases/{cid}", json={"status": "ready"}, headers=h).status_code for _ in range(125)]
    assert codes.count(429) >= 5


def test_global_login_limit_per_email(client):
    from app.db import Attempt, SessionLocal, now

    auth(client, "target@example.com", "Target")
    with SessionLocal() as db:  # 20 failures from other IPs in the window
        db.add_all([Attempt(key="login-email:target@example.com", at=now()) for _ in range(20)])
        db.commit()
    r = client.post("/api/auth/login", json={"email": "target@example.com", "password": "correct-horse-7"})
    assert r.status_code == 429


def test_spoofed_real_ip_ignored_off_vercel(client, monkeypatch):
    from app import auth as auth_mod
    from starlette.requests import Request

    req = Request({"type": "http", "headers": [(b"x-real-ip", b"6.6.6.6")], "client": ("10.0.0.1", 1)})
    monkeypatch.setattr(auth_mod, "ON_VERCEL", False)
    assert auth_mod.client_ip(req) == "10.0.0.1"
    monkeypatch.setattr(auth_mod, "ON_VERCEL", True)
    assert auth_mod.client_ip(req) == "6.6.6.6"
    v6 = Request({"type": "http", "headers": [], "client": ("2001:db8:1:2:3:4:5:6", 1)})
    monkeypatch.setattr(auth_mod, "ON_VERCEL", False)
    assert auth_mod.client_ip(v6) == "2001:db8:1:2::/64"


def test_signup_dns_check_runs_after_throttle(client, monkeypatch):
    """The deliverability lookup happens inside the handler (threadpool), after the per-IP throttle."""
    import app.main as main

    calls = []
    monkeypatch.setattr(main, "CHECK_DELIVERABILITY", True)

    def fake(value, deliverability=False):
        calls.append(deliverability)
        if deliverability:
            raise ValueError("The domain name nomail.example does not accept email.")
        return value.strip().lower()

    monkeypatch.setattr(main, "normalize_email", fake)
    r = client.post("/api/auth/signup", json={"email": "a@nomail.example", "name": "A", "password": "abc12345"})
    assert (
        r.status_code == 422 and r.json()["detail"][0]["loc"][-1] == "email" and "does not accept" in r.json()["detail"][0]["msg"]
    )
    assert calls == [False, True]
    for _ in range(12):
        r = client.post("/api/auth/signup", json={"email": "a@nomail.example", "name": "A", "password": "abc12345"})
    assert r.status_code == 429  # failing signups are counted, so the lookup cannot be hammered


def test_weak_jwt_secret_refused_in_production():
    import subprocess
    import sys

    code = "import os; os.environ.update(VERCEL='1', DATABASE_URL='sqlite://', JWT_SECRET='change-me-to-a-long-random-string'); import app.auth"
    r = subprocess.run(  # noqa: S603 - fixed command, test only
        [sys.executable, "-c", code],
        cwd=str(__import__("pathlib").Path(__file__).resolve().parents[1] / "backend"),
        capture_output=True,
        text=True,
    )
    assert r.returncode != 0 and "too weak" in r.stderr


def test_public_demo_drafts_without_account_or_storage(client):
    from app.db import Case, SessionLocal

    with SessionLocal() as db:
        before = db.query(Case).count()
    r = client.post("/api/demo/draft", json={**CASE, "facts": ["MBI 1EG4-TE5-MK73. AHI of 22 events per hour."], "use_llm": True})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["demo"] and d["id"] is None and d["drafter"] == "extractive" and d["result"]["stats"]["kept"] > 0
    assert "1EG4-TE5-MK73" not in r.text
    with SessionLocal() as db:
        assert db.query(Case).count() == before
    codes = [client.post("/api/demo/draft", json=CASE).status_code for _ in range(8)]
    assert codes[-1] == 429  # 8 per hour per IP
