"""End-to-end letter evaluation: the same agent and checker, fed by different retrievers.

Cases are the first N code-grounded denials (set A), turned into appeal requests with no invented clinical facts.
Per retriever we report:
  first_pass_support   share of drafted sentences the checker accepts before repair (micro-average)
  kept_per_letter      supported sentences that reach the letter after one repair round
  relevant_citation    share of policy citations in kept sentences that point to a policy CMS links to the case's codes
  letters_citing_relevant  share of letters with at least one such citation
The drafter is llama3.2 (temperature 0, fixed seed); the extractive drafter is reported for hybrid+rerank as a no-LLM floor.

Usage: python ai-engine/scripts/eval_letters.py [--n 30]
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from appealwise_engine.agent import draft_appeal  # noqa: E402
from appealwise_engine.llm import OLLAMA_MODEL, available  # noqa: E402
from appealwise_engine.retrieval import ARTIFACTS, Retriever  # noqa: E402

MODES = ["bm25", "dense", "hybrid+rerank"]


def case_from(q: dict) -> dict:
    return {
        "service": q["service"],
        "service_code": q["hcpcs"],
        "diagnosis": q["diagnosis"] or "the diagnosis on the claim",
        "diagnosis_code": q["icd10"],
        "denial_code": "CO-50",
        "denial_reason": "Not medically necessary",
        "facts": [],
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=30)
    ap.add_argument("--modes", default=",".join(MODES), help="LLM rows to run (comma list; empty for none)")
    ap.add_argument("--no-extractive", action="store_true", help="skip the no-LLM row")
    args = ap.parse_args()
    llm_modes = [m for m in args.modes.split(",") if m]
    if llm_modes and not available():
        raise SystemExit("Ollama with the model is required")
    ret = Retriever()
    qs = [q for q in json.loads((ARTIFACTS / "eval_queries.json").read_text()) if q["set"] == "code_grounded"][: args.n]
    runs = [(m, True) for m in llm_modes] + ([] if args.no_extractive else [("hybrid+rerank", False)])
    out: dict = {}
    samples = []
    for mode, llm in runs:
        name = mode if llm else f"{mode} (extractive, no LLM)"
        drafted = supported = kept = rel_cites = cites = letters_rel = llm_failures = 0
        secs, kept_list = [], []
        for q in qs:
            case = case_from(q)
            r = draft_appeal(case, ret, mode=mode, use_llm=llm)
            if llm and not r["drafter"].startswith("llm"):
                # The model returned nothing usable twice: counted and reported, excluded from the LLM averages.
                llm_failures += 1
                print(f"  {name} {q['id']} LLM failed, excluded", flush=True)
                continue
            st = r["stats"]
            drafted += st["drafted"]
            supported += st["supported_first_pass"]
            kept += st["kept"]
            kept_list.append(st["kept"])
            secs.append(st["seconds"])
            rel = set(q["relevant_docs"])
            src = {s["id"]: s for s in r["sources"]}
            hit = False
            for s in r["sentences"]:
                if s["supported"]:
                    for c in s["cites"]:
                        if c.startswith("P"):
                            cites += 1
                            if src[c]["doc_key"] in rel:
                                rel_cites += 1
                                hit = True
            letters_rel += hit
            if mode == "hybrid+rerank" and llm and len(samples) < 3:
                samples.append({"case": q["id"], "letter": r["letter"], "sentences": r["sentences"]})
            print(
                f"  {name} {q['id']} drafted {st['drafted']} first-pass {st['supported_first_pass']} kept {st['kept']} {st['seconds']}s",
                flush=True,
            )
        n = len(qs) - llm_failures
        out[name] = {
            "cases": n,
            "llm_failures": llm_failures,
            "sentences_drafted": drafted,
            "first_pass_support": round(supported / drafted, 3) if drafted else None,
            "kept_per_letter_mean": round(kept / n, 2) if n else None,
            "letters_with_zero_kept": sum(1 for k in kept_list if k == 0),
            "relevant_citation": round(rel_cites / cites, 3) if cites else None,
            "letters_citing_relevant": round(letters_rel / n, 3) if n else None,
            "median_seconds": round(statistics.median(secs), 2),
        }
        print(name, out[name], flush=True)
        # Saved after every row and merged with earlier runs, so an interrupted run keeps what it finished.
        path = ARTIFACTS / "eval.json"
        old = json.loads(path.read_text()) if path.exists() else {}
        letters = old.setdefault("letters", {"model": OLLAMA_MODEL, "results": {}, "runs": {}})
        letters["results"][name] = out[name]
        letters.setdefault("runs", {})[name] = time.strftime("%Y-%m-%d %H:%M")
        path.write_text(json.dumps(old, indent=1))
        if samples and mode == "hybrid+rerank" and llm:
            (ARTIFACTS / "letter_samples.json").write_text(json.dumps(samples, indent=1))


if __name__ == "__main__":
    main()
