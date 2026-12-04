"""Retrieval evaluation: every mode on both query sets, with paired-bootstrap confidence intervals.

Recall@k here is success@k: the share of queries with at least one relevant result in the top k (after duplicate-text
collapse). MRR@10 is the mean reciprocal rank of the first relevant result. No parameter was tuned on these sets: RRF k=60,
a 100-candidate pool and rerank depth 30 were fixed before the first run.

Usage: python ai-engine/scripts/evaluate.py   (writes artifacts/eval.json; keeps any "letters"/"checker" sections)
"""

from __future__ import annotations

import json
import platform
import statistics
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from appealwise_engine.retrieval import ARTIFACTS, MODES, Retriever  # noqa: E402
from appealwise_engine.text import tokens  # noqa: E402

KS = (1, 3, 5, 10)


def ranks(ret: Retriever, q: dict, hits) -> int | None:
    """1-based rank of the first relevant hit, or None."""
    if q["set"] == "code_grounded":
        rel = set(q["relevant_docs"])
        for r, h in enumerate(hits, 1):
            if ret.doc_of(h.span)["key"] in rel:
                return r
        return None
    rel = set(q["relevant_spans"])
    src = set(tokens(ret.spans[q["source_span"]]["text"]))
    for r, h in enumerate(hits, 1):
        if h.span in rel:
            return r
        t = set(tokens(ret.spans[h.span]["text"]))  # copies first seen after the eval set was built
        if t and len(src & t) / len(src | t) >= 0.9:
            return r
    return None


def metrics(rs: list[int | None]) -> dict:
    n = len(rs)
    out = {f"recall@{k}": round(sum(1 for r in rs if r and r <= k) / n, 4) for k in KS}
    out["mrr@10"] = round(sum(1 / r for r in rs if r and r <= 10) / n, 4)
    return out


def rr(rs: list[int | None]) -> np.ndarray:
    return np.array([1 / r if r and r <= 10 else 0.0 for r in rs])


def paired_ci(a: np.ndarray, b: np.ndarray, iters: int = 5000, seed: int = 0) -> list[float]:
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(a), size=(iters, len(a)))
    d = (a[idx] - b[idx]).mean(axis=1)
    return [round(float(np.percentile(d, 2.5)), 4), round(float(np.percentile(d, 97.5)), 4)]


def main() -> None:
    ret = Retriever()
    queries = json.loads((ARTIFACTS / "eval_queries.json").read_text())
    sets = {s: [q for q in queries if q["set"] == s] for s in ("code_grounded", "passage_questions")}
    ret.embedder, ret.reranker  # noqa: B018 - load models before timing
    results: dict = {}
    all_ranks: dict = {}
    for name, qs in sets.items():
        results[name] = {"n": len(qs)}
        for mode in MODES:
            rs, lat = [], []
            for q in qs:
                t = time.perf_counter()
                hits = ret.search(q["query"], k=10, mode=mode)
                lat.append((time.perf_counter() - t) * 1000)
                rs.append(ranks(ret, q, hits))
            all_ranks[(name, mode)] = rs
            results[name][mode] = {**metrics(rs), "median_ms": round(statistics.median(lat), 1)}
            print(name, mode, results[name][mode], flush=True)
        best_base = max(("bm25", "dense"), key=lambda m: results[name][m]["mrr@10"])
        results[name]["ci_mrr_hybrid_rerank_minus_best_single"] = {
            "baseline": best_base,
            "delta": round(results[name]["hybrid+rerank"]["mrr@10"] - results[name][best_base]["mrr@10"], 4),
            "ci95": paired_ci(rr(all_ranks[(name, "hybrid+rerank")]), rr(all_ranks[(name, best_base)])),
        }
        results[name]["ci_mrr_hybrid_rerank_minus_hybrid"] = {
            "delta": round(results[name]["hybrid+rerank"]["mrr@10"] - results[name]["hybrid"]["mrr@10"], 4),
            "ci95": paired_ci(rr(all_ranks[(name, "hybrid+rerank")]), rr(all_ranks[(name, "hybrid")])),
        }
    overlap = [q["query_term_overlap"] for q in sets["passage_questions"]]
    path = ARTIFACTS / "eval.json"
    old = json.loads(path.read_text()) if path.exists() else {}
    old.update(
        {
            "retrieval": results,
            "corpus": {
                "docs": len(ret.docs),
                "lcd": sum(d["kind"] == "LCD" for d in ret.docs),
                "ncd": sum(d["kind"] == "NCD" for d in ret.docs),
                "spans": len(ret.spans),
                "distinct_span_texts": len(set(ret.dup_key)),
                "source": "CMS Medicare Coverage Database exports (ncd.zip, current_lcd.zip), downloaded 2026-11-30",
            },
            "passage_question_term_overlap_median": statistics.median(overlap) if overlap else None,
            "machine": f"{platform.machine()} {platform.system()}, CPU onnxruntime int8",
            "generated": time.strftime("%Y-%m-%d %H:%M"),
        }
    )
    path.write_text(json.dumps(old, indent=1))
    print("wrote", path)


if __name__ == "__main__":
    main()
