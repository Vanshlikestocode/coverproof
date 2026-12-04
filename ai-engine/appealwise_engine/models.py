"""ONNX Runtime wrappers for the two small transformer models (no torch at build or serve time).

Embedder: BAAI bge-small-en-v1.5 (int8), CLS pooling, L2-normalised, 384-d.
Reranker: ms-marco-MiniLM-L-6-v2 cross-encoder (int8), one relevance logit per (query, passage) pair.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODELS = Path(__file__).resolve().parents[1] / "models"
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


def _session(path: Path) -> ort.InferenceSession:
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    opts.log_severity_level = 3
    # No busy-waiting worker threads: they starve other processes on shared or serverless CPUs.
    opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
    return ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])


class _Model:
    def __init__(self, folder: Path, max_len: int):
        self.tok = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tok.enable_truncation(max_len)
        self.tok.enable_padding(pad_id=0, pad_token="[PAD]")  # noqa: S106 - a vocabulary token, not a secret
        self.sess = _session(folder / "model.onnx")
        self.inputs = {i.name for i in self.sess.get_inputs()}

    def _feed(self, enc) -> dict[str, np.ndarray]:
        feed = {
            "input_ids": np.array([e.ids for e in enc], dtype=np.int64),
            "attention_mask": np.array([e.attention_mask for e in enc], dtype=np.int64),
        }
        if "token_type_ids" in self.inputs:
            feed["token_type_ids"] = np.array([e.type_ids for e in enc], dtype=np.int64)
        return feed


class Embedder(_Model):
    def __init__(self, folder: Path = MODELS / "bge-small", max_len: int = 256):
        super().__init__(folder, max_len)

    def encode(self, texts: list[str], batch: int = 32, query: bool = False) -> np.ndarray:
        out = []
        for i in range(0, len(texts), batch):
            part = [QUERY_PREFIX + t if query else t for t in texts[i : i + batch]]
            hidden = self.sess.run(None, self._feed(self.tok.encode_batch(part)))[0]
            cls = hidden[:, 0, :]
            out.append(cls / np.linalg.norm(cls, axis=1, keepdims=True))
        return np.vstack(out).astype(np.float32) if out else np.zeros((0, 384), np.float32)


class Reranker(_Model):
    def __init__(self, folder: Path = MODELS / "minilm-rerank", max_len: int = 320):
        super().__init__(folder, max_len)

    def score(self, query: str, passages: list[str], batch: int = 16) -> np.ndarray:
        out = []
        for i in range(0, len(passages), batch):
            enc = self.tok.encode_batch([(query, p) for p in passages[i : i + batch]])
            out.append(self.sess.run(None, self._feed(enc))[0][:, 0])
        return np.concatenate(out) if out else np.zeros(0, np.float32)
