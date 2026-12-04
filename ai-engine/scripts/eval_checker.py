"""Calibrate and test the citation checker on labelled (sentence, cited span) pairs.

Pair types (label in brackets):
  verbatim      a sentence copied from the span                                  [supported, by construction]
  paraphrase    llama3.2 restates one requirement of the span                    [supported, LLM-written: noisy]
  contradiction llama3.2 writes a similar-sounding claim the span does not make  [unsupported, LLM-written: noisy]
  wrong_span    the paraphrase, cited to a span from a different policy           [unsupported, by construction]
  number_swap   the paraphrase with one of its numbers changed                     [unsupported, by construction]
Spans are split 50/50 into dev and test. Thresholds are picked on dev only: the most permissive pair that keeps
unsupported acceptance on dev at or below 10%. Test numbers are reported as measured.

Usage: python ai-engine/scripts/eval_checker.py [--n 160]
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from appealwise_engine.checker import Thresholds, check_sentence  # noqa: E402
from appealwise_engine.llm import generate_json  # noqa: E402
from appealwise_engine.retrieval import ARTIFACTS, Retriever  # noqa: E402
from appealwise_engine.text import codes_and_numbers, sentences  # noqa: E402

PROMPT = """Passage from a Medicare coverage policy:
<<<
{text}
>>>
Return JSON with two single sentences:
"faithful": restate ONE specific requirement or fact from the passage in your own words, keeping any numbers exact;
"contradiction": a sentence on the same topic that sounds plausible but that the passage does NOT support (change the
requirement, reverse it, or add a condition the passage never states)."""
SECTIONS = {
    "Coverage indications, limitations and/or medical necessity",
    "Indications and limitations of coverage",
    "Documentation requirements and associated information",
}


def swap_number(s: str, rng: random.Random) -> str | None:
    nums = [m for m in re.finditer(r"\b\d+(?:\.\d+)?\b", s)]
    if not nums:
        return None
    m = rng.choice(nums)
    v = m.group()
    new = str(int(float(v)) + rng.choice([1, 2, 5, 10])) if "." not in v else f"{float(v) + 0.5:g}"
    return s[: m.start()] + new + s[m.end() :]


def build(ret: Retriever, n: int) -> list[dict]:
    rng = random.Random(51)
    pool = [s for s in ret.spans if s["section"] in SECTIONS and len(s["text"].split()) >= 60]
    rng.shuffle(pool)
    pairs, seen = [], set()
    for s in pool:
        if s["doc"] in seen:
            continue
        seen.add(s["doc"])
        split = "dev" if len(seen) % 2 else "test"
        src = f"{ret.docs[s['doc']]['key']} {ret.docs[s['doc']]['title']}. {s['section']}.\n{s['text']}"
        other = rng.choice([o for o in pool[:400] if o["doc"] != s["doc"]])
        other_src = f"{ret.docs[other['doc']]['key']} {ret.docs[other['doc']]['title']}. {other['section']}.\n{other['text']}"
        out = generate_json(PROMPT.format(text=s["text"]))
        faithful, contra = str(out.get("faithful", "")).strip(), str(out.get("contradiction", "")).strip()
        verb = [x for x in sentences(s["text"]) if 10 <= len(x.split()) <= 60]
        base = {"span": s["id"], "split": split}
        if verb:
            pairs.append({**base, "type": "verbatim", "label": True, "text": rng.choice(verb).strip(" -"), "source": src})
        if len(faithful.split()) >= 6:
            pairs.append({**base, "type": "paraphrase", "label": True, "text": faithful, "source": src})
            pairs.append({**base, "type": "wrong_span", "label": False, "text": faithful, "source": other_src})
            if codes_and_numbers(faithful) and (sw := swap_number(faithful, rng)):
                pairs.append({**base, "type": "number_swap", "label": False, "text": sw, "source": src})
        if len(contra.split()) >= 6:
            pairs.append({**base, "type": "contradiction", "label": False, "text": contra, "source": src})
        print(f"  {len(seen)}/{n} spans, {len(pairs)} pairs", flush=True)
        if len(seen) >= n:
            break
    return pairs


def score(pairs: list[dict], ret: Retriever) -> list[dict]:
    """Run the gates once with permissive thresholds and keep the raw scores for the grid search."""
    loose = Thresholds(lexical=0.0, semantic=0.0)
    for p in pairs:
        v = check_sentence(p["text"], ["P1"], {"P1": p["source"]}, ret.reranker, loose)
        p["hard_fail"] = bool(v.reasons)  # number/negation gates, independent of thresholds
        p["lexical"], p["semantic"] = v.lexical, v.semantic
    return pairs


def accept(p: dict, th: Thresholds) -> bool:
    return not p["hard_fail"] and p["lexical"] >= th.lexical and p["semantic"] >= th.semantic


def report(pairs: list[dict], th: Thresholds) -> dict:
    out = {}
    for t in ("verbatim", "paraphrase", "contradiction", "wrong_span", "number_swap"):
        ps = [p for p in pairs if p["type"] == t]
        if ps:
            out[t] = {"n": len(ps), "accepted": round(sum(accept(p, th) for p in ps) / len(ps), 3)}
    pos, neg = [p for p in pairs if p["label"]], [p for p in pairs if not p["label"]]
    acc_pos = sum(accept(p, th) for p in pos)
    acc_neg = sum(accept(p, th) for p in neg)
    out["supported_accept_rate"] = round(acc_pos / len(pos), 3)
    out["unsupported_accept_rate"] = round(acc_neg / len(neg), 3)
    out["precision_of_accepted"] = round(acc_pos / max(1, acc_pos + acc_neg), 3)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=160)
    ap.add_argument("--rescore", action="store_true", help="reuse saved pairs, recompute scores only")
    args = ap.parse_args()
    ret = Retriever()
    cache = ARTIFACTS / "checker_pairs.json"
    pairs = json.loads(cache.read_text()) if args.rescore and cache.exists() else build(ret, args.n)
    pairs = score(pairs, ret)
    cache.write_text(json.dumps(pairs, indent=1))
    dev, test = [p for p in pairs if p["split"] == "dev"], [p for p in pairs if p["split"] == "test"]
    best = None
    for lex in [x / 20 for x in range(0, 20)]:
        for sem in [x / 20 for x in range(0, 20)]:
            th = Thresholds(lex, sem)
            r = report(dev, th)
            if r["unsupported_accept_rate"] <= 0.10 and (
                best is None or r["supported_accept_rate"] > best[1]["supported_accept_rate"]
            ):
                best = (th, r)
    th = best[0]
    result = {
        "thresholds": {"lexical": th.lexical, "semantic": th.semantic},
        "dev": report(dev, th),
        "test": report(test, th),
        "default_thresholds_test": report(test, Thresholds(lexical=0.6, semantic=0.25)),  # the pre-calibration hand-set values
        "pairs": {"dev": len(dev), "test": len(test)},
        "note": "paraphrase/contradiction labels are LLM-written and noisy; verbatim/wrong_span/number_swap labels hold by construction",
    }
    print(json.dumps(result, indent=1))
    path = ARTIFACTS / "eval.json"
    old = json.loads(path.read_text()) if path.exists() else {}
    old["checker"] = result
    path.write_text(json.dumps(old, indent=1))


if __name__ == "__main__":
    main()
