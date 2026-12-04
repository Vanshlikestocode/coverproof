"""Print the README / verification-report tables straight from artifacts/eval.json (so prose never retypes a number).

Usage: python ai-engine/scripts/report_tables.py
"""

from __future__ import annotations

import json
from pathlib import Path

EV = json.loads((Path(__file__).resolve().parents[1] / "artifacts" / "eval.json").read_text())
MODES = ["bm25", "dense", "hybrid", "bm25+rerank", "dense+rerank", "hybrid+rerank"]


def pct(v):
    return "n/a" if v is None else f"{v * 100:.1f}%"


def retrieval() -> None:
    for name, label in (("code_grounded", "A. Code-grounded denials"), ("passage_questions", "B. Passage questions")):
        r = EV["retrieval"][name]
        print(f"\n**{label}** ({r['n']} queries)\n")
        print("| Retriever | R@1 | R@3 | R@5 | R@10 | MRR@10 | median ms |\n|---|---:|---:|---:|---:|---:|---:|")
        for m in MODES:
            x = r[m]
            print(
                f"| {m} | {pct(x['recall@1'])} | {pct(x['recall@3'])} | {pct(x['recall@5'])} | {pct(x['recall@10'])} | {x['mrr@10']:.3f} | {x['median_ms']} |"
            )
        c1, c2 = r["ci_mrr_hybrid_rerank_minus_best_single"], r["ci_mrr_hybrid_rerank_minus_hybrid"]
        print(
            f"\nhybrid+rerank minus {c1['baseline']}: MRR {c1['delta']:+.3f} (95% CI {c1['ci95'][0]:+.3f} to {c1['ci95'][1]:+.3f}); "
            f"hybrid+rerank minus hybrid: {c2['delta']:+.3f} ({c2['ci95'][0]:+.3f} to {c2['ci95'][1]:+.3f})"
        )


def checker() -> None:
    c = EV["checker"]
    print(f"\n**Checker** thresholds {c['thresholds']}, pairs {c['pairs']}\n")
    print("| Pair type | label | n (test) | accepted (calibrated) | accepted (hand-set 0.6 / 0.25) |\n|---|---|---:|---:|---:|")
    for t, lab in [
        ("verbatim", "supported"),
        ("paraphrase", "supported*"),
        ("contradiction", "unsupported*"),
        ("wrong_span", "unsupported"),
        ("number_swap", "unsupported"),
    ]:
        print(
            f"| {t} | {lab} | {c['test'][t]['n']} | {pct(c['test'][t]['accepted'])} | {pct(c['default_thresholds_test'][t]['accepted'])} |"
        )
    print(
        f"\nprecision of accepted (test): {pct(c['test']['precision_of_accepted'])}; unsupported accepted: {pct(c['test']['unsupported_accept_rate'])}"
    )


def letters() -> None:
    if "letters" not in EV:
        return
    L = EV["letters"]
    print(f"\n**Letters** ({L['model']}; runs: {L.get('runs')})\n")
    print(
        "| Retriever | sentences | first-pass support | kept / letter | letters with 0 kept | citations to CMS-linked policy | letters citing one | median s |"
    )
    print("|---|---:|---:|---:|---:|---:|---:|---:|")
    for m, v in L["results"].items():
        print(
            f"| {m} | {v['sentences_drafted']} | {pct(v['first_pass_support'])} | {v['kept_per_letter_mean']} | {v['letters_with_zero_kept']} | "
            f"{pct(v['relevant_citation'])} | {pct(v['letters_citing_relevant'])} | {v['median_seconds']} |"
        )


if __name__ == "__main__":
    print(f"corpus: {EV['corpus']}  generated {EV['generated']}  {EV['machine']}")
    retrieval()
    checker()
    letters()
