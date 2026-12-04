"""Hybrid retrieval over policy spans: BM25 + dense (bge-small) fused with reciprocal rank fusion, then a cross-encoder rerank.

Every mode used in the evaluation (bm25, dense, hybrid, *+rerank) goes through `Retriever.search`, so the numbers in
eval.json are produced by the same code path the API serves.
"""

from __future__ import annotations

import gzip
import json
import math
from collections import Counter
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path

import numpy as np

from .text import tokens

ARTIFACTS = Path(__file__).resolve().parents[1] / "artifacts"
MODES = ("bm25", "dense", "hybrid", "bm25+rerank", "dense+rerank", "hybrid+rerank")


def index_text(doc: dict, span: dict) -> str:
    """What gets indexed: the policy title and section give a span its context ("it is covered when..." alone is ambiguous)."""
    return f"{doc['title']}. {span['section']}.\n{span['text']}"


class BM25:
    """Okapi BM25 over a CSR-style postings layout (numpy only; no scipy in the serving bundle)."""

    def __init__(
        self, vocab: dict[str, int], idf: np.ndarray, offsets: np.ndarray, docs: np.ndarray, weights: np.ndarray, n: int
    ):
        self.vocab, self.idf, self.offsets, self.docs, self.weights, self.n = vocab, idf, offsets, docs, weights, n

    @classmethod
    def build(cls, texts: list[str], k1: float = 1.2, b: float = 0.75) -> BM25:
        toks = [tokens(t) for t in texts]
        lens = np.array([len(t) for t in toks], dtype=np.float32)
        avg = float(lens.mean())
        post: dict[str, list[tuple[int, int]]] = {}
        for i, ts in enumerate(toks):
            for term, tf in Counter(ts).items():
                post.setdefault(term, []).append((i, tf))
        vocab = {t: j for j, t in enumerate(sorted(post))}
        offsets, docs, weights = [0], [], []
        idf = np.zeros(len(vocab), dtype=np.float32)
        for t, j in vocab.items():
            plist = post[t]
            idf[j] = math.log(1 + (len(texts) - len(plist) + 0.5) / (len(plist) + 0.5))
            for i, tf in plist:
                docs.append(i)
                # Precomputed tf saturation and length norm: query time is a scatter-add.
                weights.append(tf * (k1 + 1) / (tf + k1 * (1 - b + b * lens[i] / avg)))
            offsets.append(len(docs))
        return cls(vocab, idf, np.array(offsets, np.int64), np.array(docs, np.int32), np.array(weights, np.float32), len(texts))

    def scores(self, query: str) -> np.ndarray:
        s = np.zeros(self.n, dtype=np.float32)
        for t in set(tokens(query)):
            j = self.vocab.get(t)
            if j is not None:
                a, b = self.offsets[j], self.offsets[j + 1]
                np.add.at(s, self.docs[a:b], self.idf[j] * self.weights[a:b])
        return s

    def save(self, path: Path) -> None:
        terms = np.array(sorted(self.vocab, key=self.vocab.get))
        np.savez_compressed(path, terms=terms, idf=self.idf, offsets=self.offsets, docs=self.docs, weights=self.weights, n=self.n)

    @classmethod
    def load(cls, path: Path) -> BM25:
        z = np.load(path)
        vocab = {str(t): j for j, t in enumerate(z["terms"])}
        return cls(vocab, z["idf"], z["offsets"], z["docs"], z["weights"], int(z["n"]))


@dataclass
class Hit:
    span: int
    score: float
    bm25_rank: int | None = None
    dense_rank: int | None = None
    rerank: float | None = None


def rrf(*rankings: list[int], k: int = 60) -> list[tuple[int, float]]:
    fused: dict[int, float] = {}
    for ranking in rankings:
        for r, i in enumerate(ranking):
            fused[i] = fused.get(i, 0.0) + 1.0 / (k + r + 1)
    return sorted(fused.items(), key=lambda x: -x[1])


class Retriever:
    def __init__(self, artifacts: Path = ARTIFACTS):
        self.dir = artifacts
        self.docs: list[dict] = json.loads((artifacts / "docs.json").read_text())
        with gzip.open(artifacts / "spans.json.gz", "rt", encoding="utf-8") as fh:
            self.spans: list[dict] = json.load(fh)
        self.bm25 = BM25.load(artifacts / "bm25.npz")
        self.dense = np.load(artifacts / "dense.npy").astype(np.float32)  # stored fp16, scored in fp32
        self.span_state_ok: dict[str, np.ndarray] = {}
        self.dup_key = [hash(s["text"]) for s in self.spans]

    @cached_property
    def embedder(self):
        from .models import Embedder

        return Embedder()

    @cached_property
    def reranker(self):
        from .models import Reranker

        return Reranker()

    def doc_of(self, span_id: int) -> dict:
        return self.docs[self.spans[span_id]["doc"]]

    def _mask(self, state: str | None) -> np.ndarray | None:
        """Spans from NCDs (national) plus LCDs whose MAC serves `state`."""
        if not state:
            return None
        if state not in self.span_state_ok:
            ok = np.array([not d["states"] or state in d["states"] for d in self.docs])
            self.span_state_ok[state] = ok[np.array([s["doc"] for s in self.spans])]
        return self.span_state_ok[state]

    def _top(self, scores: np.ndarray, n: int, mask: np.ndarray | None) -> list[int]:
        if mask is not None:
            scores = np.where(mask, scores, -np.inf)
        idx = np.argpartition(-scores, min(n, len(scores) - 1))[:n]
        idx = idx[np.argsort(-scores[idx], kind="stable")]
        return [int(i) for i in idx if np.isfinite(scores[i])]

    def search(
        self,
        query: str,
        k: int = 10,
        mode: str = "hybrid+rerank",
        state: str | None = None,
        pool: int = 100,
        rerank_depth: int = 30,
        dedupe: bool = True,
        extra_queries: list[str] | None = None,
    ) -> list[Hit]:
        """`extra_queries` are fused into the first-stage ranking (multi-query); the rerank always uses `query`."""
        if mode not in MODES:
            raise ValueError(f"unknown mode {mode}")
        base, rerank = mode.split("+")[0], mode.endswith("+rerank")
        mask = self._mask(state)
        queries = [query, *(extra_queries or [])]
        bm_rank: dict[int, int] = {}
        de_rank: dict[int, int] = {}
        rankings: list[list[int]] = []
        if base in ("bm25", "hybrid"):
            for q in queries:
                sc = self.bm25.scores(q)
                r = self._top(np.where(sc > 0, sc, -np.inf), pool, mask)  # no shared term: not a candidate
                rankings.append(r)
                for pos, i in enumerate(r):
                    bm_rank.setdefault(i, pos + 1)
        if base in ("dense", "hybrid"):
            qv = self.embedder.encode(queries, query=True)
            for row in qv:
                r = self._top(self.dense @ row, pool, mask)
                rankings.append(r)
                for pos, i in enumerate(r):
                    de_rank.setdefault(i, pos + 1)
        fused = rrf(*rankings) if len(rankings) > 1 else [(i, 1.0 / (61 + r)) for r, i in enumerate(rankings[0])]
        if dedupe:  # MACs publish identical text under different LCD numbers; keep the best-ranked copy
            seen, kept = set(), []
            for i, s in fused:
                if self.dup_key[i] not in seen:
                    seen.add(self.dup_key[i])
                    kept.append((i, s))
            fused = kept
        hits = [Hit(i, s, bm_rank.get(i), de_rank.get(i)) for i, s in fused]
        if rerank and hits:
            head = hits[:rerank_depth]
            scores = self.reranker.score(query, [index_text(self.doc_of(h.span), self.spans[h.span]) for h in head])
            for h, sc in zip(head, scores):
                h.rerank = h.score = float(sc)
            hits = sorted(head, key=lambda h: -h.score) + hits[rerank_depth:]
        return hits[:k]
