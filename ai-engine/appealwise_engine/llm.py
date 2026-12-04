"""Minimal client for a local Ollama server. No paid APIs: if Ollama is not reachable, callers fall back."""

from __future__ import annotations

import json
import os
import re

import httpx

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.2")


class LLMUnavailable(RuntimeError):
    pass


def generate_json(prompt: str, system: str = "", seed: int = 7, timeout: float = 180.0, num_predict: int = 1200) -> dict:
    """One JSON completion. A malformed reply gets one retry with another seed; a dead server fails fast."""
    last = ""
    for attempt in range(2):
        try:
            r = httpx.post(
                f"{OLLAMA_URL}/api/generate",
                json={
                    "model": OLLAMA_MODEL,
                    "prompt": prompt,
                    "system": system,
                    "format": "json",
                    "stream": False,
                    "options": {
                        "temperature": 0,
                        "seed": seed + attempt,
                        "num_predict": num_predict,
                        "num_ctx": 8192,
                        "repeat_penalty": 1.15,  # 3B models loop on long lists otherwise
                    },
                },
                timeout=timeout,
            )
            r.raise_for_status()
        except httpx.HTTPError as exc:
            raise LLMUnavailable(str(exc)) from None
        try:
            text = r.json()["response"]
        except (KeyError, ValueError) as exc:
            last = str(exc)
            continue
        try:
            out = json.loads(text)
            if isinstance(out, dict):
                return out
            last = "reply was not a JSON object"
        except ValueError as exc:
            last = str(exc)
            if salvaged := salvage_sentences(text):  # cut off at the token limit: keep the complete items
                return salvaged
    raise LLMUnavailable(f"malformed reply: {last}")


_ITEM = re.compile(r'\{\s*"text"\s*:\s*"((?:[^"\\]|\\.){1,2000})"\s*,\s*"cites"\s*:\s*\[([^\]]{0,200})\]\s*\}')
_BARE = re.compile(r'"((?:[^"\\]|\\.){10,2000})"\s*,')


def salvage_sentences(text: str) -> dict | None:
    """Recover complete sentence items from JSON truncated mid-list. Unfinished items are dropped, never guessed."""
    text = text[:20000]
    items = [{"text": json.loads(f'"{t}"'), "cites": re.findall(r"[PF]\d{1,2}", c)} for t, c in _ITEM.findall(text)]
    if not items and '"sentences"' in text:
        items = [{"text": json.loads(f'"{t}"')} for t in _BARE.findall(text.split('"sentences"', 1)[1])]
    return {"sentences": items} if items else None


def available(timeout: float = 2.0) -> bool:
    try:
        tags = httpx.get(f"{OLLAMA_URL}/api/tags", timeout=timeout).json()
    except (httpx.HTTPError, ValueError):
        return False
    return OLLAMA_MODEL.split(":")[0] in {m["name"].split(":")[0] for m in tags.get("models", [])}
