"""Text handling shared by indexing, retrieval and the citation checker: HTML to text, tokens, chunks, sentences."""

from __future__ import annotations

import html
import re
import unicodedata

BLOCK = re.compile(r"</?(p|div|br|tr|h[1-6]|ul|ol|table|blockquote)\b[^>]*>", re.I)
LI = re.compile(r"<li\b[^>]*>", re.I)
TAG = re.compile(r"<[^>]+>")


def ascii_fold(s: str) -> str:
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    s = s.replace("–", "-").replace("—", "-").replace("≥", ">=").replace("≤", "<=").replace("§", "Sec.")
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


def html_to_text(raw: str) -> str:
    """Block elements become line breaks and list items become '- ' lines, so criteria lists survive."""
    s = LI.sub("\n- ", raw or "")
    s = BLOCK.sub("\n", s)
    s = ascii_fold(html.unescape(TAG.sub(" ", s)))
    lines = (re.sub(r"[ \t\r\f\v]+", " ", ln).strip() for ln in s.split("\n"))
    return "\n".join(ln for ln in lines if ln and ln != "-")


STOP = frozenset(
    """a an and are as at be been but by for from has have if in into is it its of on or that the their them then there
    these they this to was were which will with within shall must may can such other than also any all each per this those
    should would could been being being upon via""".split()
)
WORD = re.compile(r"[a-z]\d+(?:\.\d+)?[a-z\d]*|[a-z]+|\d+(?:\.\d+)?", re.I)
CODE = re.compile(r"\b(?:[A-Z]\d{2}(?:\.[0-9A-Z]{1,4})?|[A-Z]\d{4}|\d{4}[0-9T]|\d+(?:\.\d+)?)\b")


def stem(w: str) -> str:
    """Tiny suffix stripper: enough to merge plural/verb forms (criteria/criterion stay distinct, which is fine)."""
    for suf, rep in (
        ("ies", "y"),
        ("sses", "ss"),
        ("ness", ""),
        ("ing", ""),
        ("edly", ""),
        ("ed", ""),
        ("ly", ""),
        ("es", "e"),
        ("s", ""),
    ):
        if w.endswith(suf) and len(w) - len(suf) >= 3 and not w.endswith("ss" if suf == "s" else "\0"):
            return w[: -len(suf)] + rep
    return w


def tokens(text: str) -> list[str]:
    return [stem(t) for t in (m.lower() for m in WORD.findall(text)) if t not in STOP and len(t) > 1 or t.isdigit()]


def codes_and_numbers(text: str) -> set[str]:
    """Numbers and code-like tokens (ICD-10, HCPCS, thresholds) that a cited source must also contain."""
    return {m.upper().rstrip(".") for m in CODE.findall(text)}


SENT = re.compile(r"(?<=[.!?;:])\s+(?=[A-Z(\"'\-])|\n+")


def sentences(text: str) -> list[str]:
    return [s.strip() for s in SENT.split(text) if len(s.strip()) > 2]


def chunk(text: str, target: int = 170, hard_max: int = 260) -> list[str]:
    """Greedy line packing to ~target words; a single overlong line is split on sentence boundaries."""
    units: list[str] = []
    for line in text.split("\n"):
        if len(line.split()) <= hard_max:
            units.append(line)
            continue
        buf: list[str] = []
        for s in sentences(line):
            if buf and len(" ".join(buf).split()) + len(s.split()) > target:
                units.append(" ".join(buf))
                buf = []
            buf.append(s)
        if buf:
            units.append(" ".join(buf))
    out, cur, n = [], [], 0
    for u in units:
        w = len(u.split())
        if cur and n + w > target:
            out.append("\n".join(cur))
            cur, n = [], 0
        cur.append(u)
        n += w
    if cur:
        # A tiny tail reads better merged into the previous chunk than as its own span.
        if out and n < 40:
            out[-1] += "\n" + "\n".join(cur)
        else:
            out.append("\n".join(cur))
    return out
