"""Citation checker: a sentence survives only if the sources it cites support it.

Gates, all deterministic except the last:
0. it is a full sentence (6+ words, not a heading or a list lead-in);
1. it cites at least one source, and every cited id exists;
2. every number or code in the sentence appears in a cited source (no invented thresholds, dates or codes);
3. a negation in the sentence must have a negation in a cited source (a "not covered" claim needs a "not" to cite);
4. lexical coverage: at least 90% of the sentence's content words appear in the cited sources;
5. semantic support: a cross-encoder score between the sentence and each cited policy span. It is computed and shown, but
   calibration (ai-engine/scripts/eval_checker.py, dev split) found it added nothing over gate 4, so its threshold is 0.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from .text import codes_and_numbers, sentences, tokens

# Letter scaffolding that any appeal sentence may use without a source saying it.
GENERIC = frozenset(
    tokens(
        """patient beneficiary medicare claim claims denial denied deny appeal appealing request requested reconsideration
        redetermination coverage covered cover policy policies service services item items therefore respectfully we our us
        this letter submit submitted provider physician practitioner treating please review reviewed according states state
        stated under accordance specifically indicate indicates include includes including meet meets met satisfy satisfies
        criterion criteria requirement requirements required require also support supports supported documented documentation
        record records medical medically necessary necessity reasonable lcd ncd local national determination article section
        listed list above following follows based when where while whether who whom whose what how because since so very only
        both either thus however additionally furthermore moreover does did do had having one ones"""
    )
)
NEGATION = re.compile(
    r"\b(not|no|never|without|non|neither|nor|cannot|isn't|aren't|doesn't|don't|won't|exclud\w*|unless)\b", re.I
)
CITE = re.compile(r"\[([PF]\d{1,2})\]")


@dataclass
class Thresholds:
    lexical: float = 0.9  # calibrated in eval_checker.py (dev split); see eval.json["checker"]
    # sigmoid(cross-encoder logit). Calibration found no dev-set gain over the lexical gate, so it is reported, not enforced.
    semantic: float = 0.0


@dataclass
class Verdict:
    supported: bool
    reasons: list[str] = field(default_factory=list)
    lexical: float = 0.0
    semantic: float | None = None
    evidence: dict[str, str] = field(default_factory=dict)  # cited id -> best-matching source sentence


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def best_sentence(claim: str, source: str) -> str:
    """The source sentence sharing the most content words with the claim (what the UI highlights)."""
    want = set(tokens(claim))
    cands = sentences(source) or [source]
    return max(cands, key=lambda s: len(want & set(tokens(s))))


def check_sentence(text: str, cites: list[str], sources: dict[str, str], reranker=None, th: Thresholds | None = None) -> Verdict:
    th = th or Thresholds()
    cites = list(dict.fromkeys(c.strip("[] ") for c in cites))
    v = Verdict(False)
    if len(text.split()) < 6 or text.rstrip().endswith(":"):  # "30.3 - Acupuncture" can be copied verbatim but argues nothing
        v.reasons.append("a fragment, not a full sentence")
        return v
    if not cites:
        v.reasons.append("cites no source")
        return v
    unknown = [c for c in cites if c not in sources]
    if unknown:
        v.reasons.append(f"cites unknown source {', '.join(unknown)}")
        return v
    cited = [sources[c] for c in cites]
    joined = "\n".join(cited)
    missing = codes_and_numbers(text) - codes_and_numbers(joined)
    if missing:
        v.reasons.append(f"{', '.join(sorted(missing))} not found in cited source")
    if NEGATION.search(text) and not NEGATION.search(joined):
        v.reasons.append("negation not supported by cited source")
    content = set(tokens(text)) - GENERIC
    have = set(tokens(joined))
    v.lexical = round(len(content & have) / len(content), 3) if content else 1.0
    if v.lexical < th.lexical:
        gaps = sorted(content - have)[:4]
        v.reasons.append(f"words not in cited source: {', '.join(gaps)}")
    policy = [sources[c] for c in cites if c.startswith("P")]
    if policy and reranker is not None:
        v.semantic = round(max(_sigmoid(float(s)) for s in reranker.score(text, policy)), 3)
        if v.semantic < th.semantic:
            v.reasons.append("cited policy text does not address this claim")
    v.evidence = {c: best_sentence(text, sources[c]) for c in cites}
    v.supported = not v.reasons
    return v


def split_cites(sentence: str) -> tuple[str, list[str]]:
    """'Text [P1][F2].' -> ('Text.', ['P1', 'F2']) for free-text drafts."""
    cites = CITE.findall(sentence)
    clean = re.sub(r"\s*\[[PF]\d{1,2}\]", "", sentence).strip()
    return clean, cites
