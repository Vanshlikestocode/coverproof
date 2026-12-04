"""Build the BM25 postings and the dense span matrix from artifacts/spans.json.gz.

Usage: python ai-engine/scripts/build_index.py
"""

from __future__ import annotations

import gzip
import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from appealwise_engine.models import Embedder  # noqa: E402
from appealwise_engine.retrieval import ARTIFACTS, BM25, index_text  # noqa: E402


def main() -> None:
    docs = json.loads((ARTIFACTS / "docs.json").read_text())
    with gzip.open(ARTIFACTS / "spans.json.gz", "rt", encoding="utf-8") as fh:
        spans = json.load(fh)
    texts = [index_text(docs[s["doc"]], s) for s in spans]
    t = time.time()
    bm = BM25.build(texts)
    bm.save(ARTIFACTS / "bm25.npz")
    print(f"bm25: {len(bm.vocab)} terms, {len(bm.docs)} postings, {time.time() - t:.1f}s", flush=True)
    t = time.time()
    emb = Embedder()
    # Sort by length so each batch pads little; restore the original order afterwards.
    order = np.argsort([len(x) for x in texts])
    vecs = np.zeros((len(texts), 384), np.float32)
    step = 256
    for i in range(0, len(order), step):
        idx = order[i : i + step]
        vecs[idx] = emb.encode([texts[j] for j in idx], batch=32)
        print(f"  embedded {min(i + step, len(order))}/{len(order)} ({time.time() - t:.0f}s)", flush=True)
    np.save(ARTIFACTS / "dense.npy", vecs.astype(np.float16))
    print(f"dense: {vecs.shape}, {time.time() - t:.1f}s")


if __name__ == "__main__":
    main()
