"""Redact direct identifiers before anything is stored or sent to a model. The product needs none of them:
a letter uses placeholders that staff fill in inside their own system."""

from __future__ import annotations

import re

_MBI_L = "AC-HJKMNP-RT-Y"  # Medicare Beneficiary Identifier letters (no S, L, O, I, B, Z)
# Every quantifier is bounded and anchored so a 20,000-character hostile input stays linear (see tests).
PATTERNS: list[tuple[str, re.Pattern]] = [
    ("EMAIL", re.compile(r"(?<![\w.+-])[\w][\w.+-]{0,63}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}\b")),
    (
        "SSN",
        re.compile(
            r"\b\d{3}-\d{2}-\d{4}\b|\b(?:SSN|social security(?: number| no\.?)?)\s*[:#]?\s*\d{3}[ -]?\d{2}[ -]?\d{4}\b", re.I
        ),
    ),
    (
        "MBI",
        re.compile(
            rf"\b[1-9][{_MBI_L}][{_MBI_L}0-9]\d-?[{_MBI_L}][{_MBI_L}0-9]\d-?[{_MBI_L}]{{2}}\d{{2}}\b",
            re.I,
        ),
    ),
    (
        "PHONE",
        re.compile(
            r"(?<!\d)(?:\+?1[ .-]?)?(?:\(\d{3}\)\s?|\d{3}[ .-])\d{3}[ .-]\d{4}(?!\d)"
            r"|\b(?:phone|tel|telephone|cell|mobile|fax)\.?\s*(?:no\.?|number|#)?\s*[:#]?\s*\+?\d{10,11}\b",
            re.I,
        ),
    ),
    (
        "DOB",
        re.compile(
            r"\b(?:DOB|D\.O\.B\.?|date of birth|birth ?date|born(?: on)?)\s*[:#]?\s*"
            r"(?:[A-Za-z]{3,9}\.? \d{1,2},? \d{4}|\d{1,2} [A-Za-z]{3,9}\.? \d{4}|[\d/.-]{6,10})",
            re.I,
        ),
    ),
    (
        "MRN",
        re.compile(
            r"\b(?:MRN|medical record (?:number|no\.?)|member id|policy (?:number|no\.?)|claim (?:number|no\.?|#)|claim#|ICN|DCN)"
            r"\s*[:#]?\s*[A-Z0-9-]{4,30}",
            re.I,
        ),
    ),
]


def redact(text: str) -> tuple[str, list[str]]:
    found: list[str] = []
    for label, pat in PATTERNS:
        text, n = pat.subn(f"[{label} REDACTED]", text)
        found += [label] * n
    return text, found
