"""Copy the numbers and samples the landing page shows into frontend/src/data/landing.json.

Every figure on the landing page comes from artifacts/eval.json; the letter excerpt is a real llama3.2 output from
eval_letters.py; policy titles come from docs.json. Usage: python ai-engine/scripts/export_web_data.py
"""

from __future__ import annotations

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "ai-engine" / "artifacts"


def main() -> None:
    ev = json.loads((ART / "eval.json").read_text())
    docs = json.loads((ART / "docs.json").read_text())
    titles = sorted({d["title"] for d in docs if len(d["title"]) <= 70})
    random.Random(7).shuffle(titles)
    sample = None
    samples_path = ART / "letter_samples.json"
    if samples_path.exists():
        best = []
        for smp in json.loads(samples_path.read_text()):
            sents = []
            for x in smp["sentences"]:
                # The sample predates the fragment gate: apply today's rule so the page never shows a fragment as kept.
                if x["supported"] and (len(x["text"].split()) < 6 or x["text"].rstrip().endswith(":")):
                    x = {**x, "supported": False, "reasons": ["a fragment, not a full sentence"]}
                sents.append(x)
            kept = [x for x in sents if x["supported"] and any(c.startswith("P") for c in x["cites"])]
            if len(kept) > len(best):
                best = kept
                rejected = [x for x in sents if not x["supported"]]
                sample = {"case": smp["case"], "kept": kept[:4], "rejected": rejected[:1]}
    out = {
        "corpus": ev["corpus"],
        "retrieval": {
            k: {
                m: {"mrr": v[m]["mrr@10"], "r5": v[m]["recall@5"], "r10": v[m]["recall@10"]}
                for m in ("bm25", "dense", "hybrid", "hybrid+rerank")
            }
            | {"n": v["n"]}
            for k, v in ev["retrieval"].items()
        },
        "checker": ev.get("checker", {}).get("test"),
        "letters": ev.get("letters", {}).get("results"),
        "titles": titles[:48],
        "sample": sample,
    }
    path = ROOT / "frontend" / "src" / "data" / "landing.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, indent=1))
    print("wrote", path)


if __name__ == "__main__":
    main()
