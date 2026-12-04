"""Build the two retrieval evaluation sets. Nothing here is hand-labelled by the author.

A. code-grounded denials (document-level labels from CMS's own data). A query names a HCPCS Level II service and a
   covered ICD-10 diagnosis taken from a billing-and-coding article. The relevant policies are every LCD/NCD that CMS links
   to an article listing both codes. Labels come from CMS's tables, not from any model.
B. passage questions (passage-level labels, LLM-written). llama3.2 writes one appeal-style question per sampled span.
   The relevant set is that span plus near-identical copies (token Jaccard >= 0.9) published by other MACs.

Usage: python ai-engine/scripts/make_eval.py --raw data/raw/cms/ex [--n-a 150] [--n-b 150]
"""

from __future__ import annotations

import argparse
import csv
import gzip
import json
import random
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from appealwise_engine.llm import LLMUnavailable, generate_json  # noqa: E402
from appealwise_engine.retrieval import ARTIFACTS  # noqa: E402
from appealwise_engine.text import tokens  # noqa: E402

csv.field_size_limit(sys.maxsize)
HCPCS_L2 = re.compile(r"[A-V]\d{4}")  # Level II (CMS, public domain). Numeric CPT codes are skipped entirely.
TEMPLATES = [
    "Claim for {svc} ({code}) was denied as not reasonable and necessary. Diagnosis: {dx} ({icd}). Which coverage criteria support an appeal?",
    "Medicare denial, CARC 50: {svc} ({code}) billed with ICD-10 {icd} {dx}. What does the coverage policy require?",
    "How do I appeal a denied {svc} ({code}) for a beneficiary with {dx} ({icd})?",
]
TEMPLATES_NO_DX = [
    "Claim for {svc} ({code}) was denied as not reasonable and necessary. Which coverage criteria support an appeal?",
    "What does Medicare require before it covers {svc} ({code})?",
]


def rows(path: Path) -> list[dict]:
    with open(path, encoding="utf-8", errors="replace", newline="") as fh:
        return list(csv.DictReader(fh))


def code_grounded(raw: Path, docs: list[dict], n: int, rng: random.Random) -> list[dict]:
    art = raw / "current_article" / "csv"
    lcd_key = {d["key"] for d in docs if d["kind"] == "LCD"}
    ncd_key = {d["ncd_id"]: d["key"] for d in docs if d["kind"] == "NCD"}
    title = {d["key"]: d["title"] for d in docs}
    a_docs: dict[str, set[str]] = defaultdict(set)
    for r in rows(art / "article_related_documents.csv"):
        if r["r_lcd_id"] and f"L{r['r_lcd_id']}" in lcd_key:
            a_docs[r["article_id"]].add(f"L{r['r_lcd_id']}")
    for r in rows(art / "article_related_ncd_documents.csv"):
        if r["r_ncd_id"] in ncd_key:
            a_docs[r["article_id"]].add(ncd_key[r["r_ncd_id"]])
    hcpcs: dict[str, dict[str, str]] = defaultdict(dict)  # article -> code -> description
    code_arts: dict[str, set[str]] = defaultdict(set)
    for r in rows(art / "article_x_hcpc_code.csv"):
        if HCPCS_L2.fullmatch(r["hcpc_code_id"]) and r["article_id"] in a_docs:
            hcpcs[r["article_id"]][r["hcpc_code_id"]] = r["long_description"]
            code_arts[r["hcpc_code_id"]].add(r["article_id"])
    icds: dict[str, dict[str, str]] = defaultdict(dict)
    icd_arts: dict[str, set[str]] = defaultdict(set)
    for r in rows(art / "article_x_icd10_covered.csv"):
        if r["article_id"] in hcpcs and r["range"] == "N":
            icds[r["article_id"]][r["icd10_code_id"]] = r["description"]
            icd_arts[r["icd10_code_id"]].add(r["article_id"])

    articles = sorted(hcpcs)
    rng.shuffle(articles)
    used_titles: set[str] = set()
    out = []
    for a in articles:
        topic = min(title[k] for k in a_docs[a])  # one query per policy topic keeps big LCD families from dominating
        if topic in used_titles:
            continue
        code = rng.choice(sorted(hcpcs[a]))
        svc = hcpcs[a][code].lower()
        if icds[a]:
            icd = rng.choice(sorted(icds[a]))
            arts = code_arts[code] & icd_arts[icd]
            q = TEMPLATES[len(out) % len(TEMPLATES)].format(svc=svc, code=code, dx=icds[a][icd], icd=icd)
        else:
            icd, arts = None, code_arts[code]
            q = TEMPLATES_NO_DX[len(out) % len(TEMPLATES_NO_DX)].format(svc=svc, code=code)
        relevant = sorted(set().union(*(a_docs[x] for x in arts)))
        used_titles.add(topic)
        out.append(
            {
                "id": f"A{len(out):03d}",
                "set": "code_grounded",
                "query": q,
                "hcpcs": code,
                "service": svc,
                "icd10": icd,
                "diagnosis": icds[a][icd] if icd else None,
                "relevant_docs": relevant,
            }
        )
        if len(out) >= n:
            break
    return out


PROMPT = """Passage from the Medicare coverage policy "{title}":
<<<
{text}
>>>
Write ONE question that a hospital billing specialist preparing an appeal of a denied claim might type into a search box,
and that this passage answers. Use your own words: do not copy any run of more than three words from the passage, and do
not mention LCD or NCD numbers. Return JSON: {{"question": "..."}}"""

EVAL_SECTIONS = {
    "Coverage indications, limitations and/or medical necessity",
    "Documentation requirements and associated information",
    "Indications and limitations of coverage",
    "Item/service description",
    "Analysis of evidence (rationale for determination)",
}


def passage_questions(docs: list[dict], spans: list[dict], n: int, rng: random.Random) -> list[dict]:
    pool = [s for s in spans if s["section"] in EVAL_SECTIONS and len(s["text"].split()) >= 80]
    rng.shuffle(pool)
    tok = [set(tokens(s["text"])) for s in spans]
    seen_docs: set[int] = set()
    out = []
    for s in pool:
        if s["doc"] in seen_docs:
            continue
        seen_docs.add(s["doc"])
        try:
            q = str(generate_json(PROMPT.format(title=docs[s["doc"]]["title"], text=s["text"])).get("question", "")).strip()
        except LLMUnavailable as exc:
            raise SystemExit(f"Ollama is required for set B: {exc}") from None
        if not 5 <= len(q.split()) <= 45:
            continue
        a = tok[s["id"]]
        near = [j for j, b in enumerate(tok) if b and len(a & b) / len(a | b) >= 0.9]
        qt = set(tokens(q))
        out.append(
            {
                "id": f"B{len(out):03d}",
                "set": "passage_questions",
                "query": q,
                "source_span": s["id"],
                "relevant_spans": near,
                "query_term_overlap": round(len(qt & a) / max(1, len(qt)), 3),
            }
        )
        print(f"  B{len(out):03d} {q}", flush=True)
        if len(out) >= n:
            break
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data/raw/cms/ex")
    ap.add_argument("--n-a", type=int, default=150)
    ap.add_argument("--n-b", type=int, default=150)
    ap.add_argument("--only-a", action="store_true", help="rebuild set A, keep the existing set B")
    args = ap.parse_args()
    docs = json.loads((ARTIFACTS / "docs.json").read_text())
    with gzip.open(ARTIFACTS / "spans.json.gz", "rt", encoding="utf-8") as fh:
        spans = json.load(fh)
    a = code_grounded(Path(args.raw), docs, args.n_a, random.Random(49))
    print(f"set A: {len(a)} queries, mean relevant docs {sum(len(x['relevant_docs']) for x in a) / len(a):.1f}", flush=True)
    path = ARTIFACTS / "eval_queries.json"
    if args.only_a:
        b = [q for q in json.loads(path.read_text()) if q["set"] == "passage_questions"]
    else:
        b = passage_questions(docs, spans, args.n_b, random.Random(50))
    print(f"set B: {len(b)} queries")
    path.write_text(json.dumps(a + b, indent=1))


if __name__ == "__main__":
    main()
