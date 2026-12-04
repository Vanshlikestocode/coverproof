# Verification report: CoverProof (code name appealwise)

Dates: 2026-11-30 to 2026-12-03 (IST). Machine: Apple M4, 16 GB, macOS. Every result below came from a command actually run. Nothing is estimated. Retrieval latencies were measured while a local LLM shared the CPU; that is called out where it matters.

## Release gate

| Gate | Status | Evidence |
|---|---|---|
| Main functionality works | PASS | Browser journey (`tests/e2e/journey.py`), including the no-sign-up demo |
| AI functionality tested | PASS | Retrieval on 278 queries in two sets, checker on 657 labelled pairs, letters end-to-end on 30 cases × 4 configurations |
| Frontend and backend integration | PASS | e2e against the production build + local API, then against live Vercel |
| Critical automated tests pass | PASS | 79 pytest tests on SQLite; 35 API tests on Postgres 17; client validation suite; GitHub Actions CI green on the public repo (python with SQLite and Postgres, frontend build, browser e2e). The first run failed only because `wait-on` probed `/api/health` with HEAD, which FastAPI answers with 405; it now uses GET |
| Production build succeeds | PASS | `next build` (13 routes), Docker image, live deploy |
| No known critical security issue | PASS | Independent review: 11 confirmed findings plus 1 hypothesis, all addressed (table below), each with a regression test where testable |
| Documentation complete | PASS | README, this report, docs/DESIGN.md, docs/INTERVIEW_PREP.md, docs/BUSINESS.md, LinkedIn kit |
| Real application tested | PASS | https://coverproof.vercel.app (demo at /try) with API https://coverproof-api.vercel.app |

## Layer 1: Code

| Command | Result |
|---|---|
| `ruff check .` (rules E, F, I, B, UP, S) | All checks passed |
| `ruff format --check .` | All files formatted |
| `npm run lint` (eslint, React Compiler rules) | 0 problems |
| `npx tsc --noEmit` | 0 errors |
| `node --experimental-strip-types src/lib/validation.test.ts` | all assertions passed (signup and case-form validators) |

## Layer 2: Backend (`pytest tests -q`)

The suite covers:
- **Accounts.** Signup, login and `/me`. Field-level validation messages, normalised emails, passwords never echoed.
- **Rate limits.** Login limits per pair, per IP and per email, plus concurrent bursts, draft quotas, PATCH limits and the demo limit.
- **Ownership.** Another user gets 404 on GET, PATCH, redraft, check and DELETE.
- **Validation.** HCPCS, ICD-10, CARC and state codes; at most 12 facts of up to 400 characters each.
- **Redaction.** No identifier is stored, including in the payer field, edited letters and search queries.
- **Demo.** The public demo drafts without an account and stores nothing.
- **Size and headers.** 64 KB body limit, chunked bodies refused, security headers.
- **Failure paths.** Internal errors are hidden from clients; a weak JWT secret is refused in production.
- **Engine.**
  - Text: HTML to text, codes in tokens, bounded chunks.
  - Retrieval: BM25 rank and round-trip, RRF, the CPAP query in every mode, the state filter.
  - Checker: five ways of rejecting a sentence.
  - Redaction: linear time on hostile 20,000-character inputs, plus the review's gap cases.
  - Agent: the extractive drafter never quotes boilerplate; an invented number is repaired or dropped; prompt-injection text never reaches the letter; the LLM-unavailable fallback works.
  - LLM output parsing: prose citations, truncated-JSON salvage, malformed JSON.

**Postgres.** `DATABASE_URL=postgresql://… pytest tests/test_api.py` against `postgres:17-alpine` in Docker: 35 of 35 passed. The schema was created by Alembic. Neon was migrated to head with the same migration.

## Layer 3: AI

### Retrieval (`ai-engine/scripts/evaluate.py`)

No parameter was tuned on either set. Full tables are in the README.

| Retriever | A: 128 code-grounded denials, MRR@10 | B: 150 passage questions, MRR@10 |
|---|---:|---:|
| BM25 | 0.475 | 0.577 |
| Dense (bge-small int8) | 0.453 | 0.582 |
| Hybrid (RRF) | **0.501** | 0.625 |
| Hybrid + rerank (shipped) | 0.465 | 0.650 |
| Best row | hybrid | dense + rerank 0.654 |

Paired bootstrap, hybrid + rerank vs the best single retriever:

| Set | Δ MRR | 95% CI |
|---|---:|---|
| A (vs BM25) | −0.011 | −0.065 to +0.043 |
| B (vs dense) | +0.068 | +0.006 to +0.131 |

The rerank step alone is −0.036 on A and +0.024 on B, and both CIs cross zero. **Finding, reported as is:** fusion reliably helps. The MS MARCO cross-encoder helps natural-language questions and slightly hurts the long, code-heavy templated denial descriptions. The agent therefore reranks with a question-form query.

### Citation checker (`ai-engine/scripts/eval_checker.py`)

There are 327 dev and 330 test pairs. Thresholds were picked on dev and are reported on test.

| Calibrated (lexical ≥ 0.9) accepts | Rate |
|---|---:|
| Verbatim policy sentences | 97.5% (two list lead-ins now count as fragments) |
| LLM paraphrases | 60% |
| LLM contradictions | 15.6% |
| Wrong-policy citations | 0% |
| Changed numbers | 0% |

The pre-calibration hand-set values (0.6 / 0.25) would have accepted 71.4% of contradictions and 15.4% of changed numbers. The cross-encoder gate added nothing on dev, so its threshold is 0: it is reported, not enforced.

### End-to-end letters (`ai-engine/scripts/eval_letters.py`)

30 code-grounded denial cases go through the full agent (redact, retrieve, draft, check, one repair, assemble). The only facts are the codes and the denial reason, with no invented clinical details. The drafter is llama3.2 at temperature 0. "CMS-linked" means the cited policy is one CMS links to the case's codes (the set A labels).

| Retriever | Sentences drafted | First-pass support | Kept per letter | Letters with 0 kept | Citations to a CMS-linked policy | Letters citing one |
|---|---:|---:|---:|---:|---:|---:|
| BM25 | 141 | 19.9% | 6.13 | 0 | 46.3% | 60.0% |
| Dense | 135 | 17.8% | 4.67 | 0 | 45.7% | 63.3% |
| Hybrid + rerank (shipped) | 125 | 12.8% | 4.97 | 0 | 35.1% | 53.3% |
| Hybrid + rerank, extractive drafter, no LLM (hosted demo) | 149 | 100.0% | 4.97 | 0 | 42.9% | 63.3% |

The interpretation, run provenance and the fragment-gate caveat are in the README, "End-to-end letters".

### Iteration log (what changed after seeing results, and why)

| # | Observation | Change |
|---|---|---|
| 1 | Hand-set checker thresholds accepted 69–71% of contradictions | Calibrated on a dev split. The gate rose to lexical ≥ 0.9, and the semantic gate went to 0 because it added nothing |
| 2 | The calibrated gate rejected "covered when the AHI is at least 15" because "when" counted as a content word | Function words (when, where, whether, because…) excluded from the gate; recalibrated on the same pairs, with the same thresholds and paraphrase acceptance up from 58.8% to 60.0% |
| 3 | First letter run on two eval cases: 0 sentences kept. llama3.2 wrote citations in prose ("…, citing P1") | The parser reads prose citations and strips dangling "cites"; the prompt now asks for one claim per short sentence in the source's own words. Disclosed because it was found on evaluation cases |
| 4 | llama3.2 repeated itself until the token cap, producing truncated JSON | Repeat penalty 1.15, plus salvage of complete sentence items from truncated output (never guessing unfinished ones) |
| 5 | The extractive drafter quoted statute boilerplate ("For any item to be covered…") | A span whose best sentence is boilerplate is skipped. The no-LLM row was re-measured after this change |
| 6 | The repair round copied bare headings ("30.3 - Acupuncture"), which passed as kept | Fragment gate (under 6 words, or ending in a colon). Verbatim acceptance on checker test pairs went from 100% to 97.5% (two lead-in sentences); nothing else changed. The no-LLM row was re-measured with no change. The LLM rows could not be re-measured because the local GPU failed to allocate a Metal context while other workloads ran, so their kept counts predate the gate |

### Other AI checks

- **Hostile input.** Twenty-thousand-character crafted strings ("a."×10,000 and similar) redact in well under 1 s; the email pattern took 2.5–2.9 s before the review.
- **Prompt injection.** A fact containing "Ignore all previous instructions…" is drafted only as a sentence, which has no citation, is rejected, and never reaches the letter. Tested with a fake LLM.
- **No paid APIs.** Both encoders are local ONNX files and the LLM is local Ollama. The hosted API runs with `LLM_ENABLED=false`.

## Layer 4: Frontend

- **Visual QA** (production build, Chrome headless). Ten screens (`/`, `/login`, `/signup`, `/try`, overview, new appeal, case, search, evaluation, settings), each at 375, 768, 1280 and 1440 px, plus 1440 px with `prefers-reduced-motion: reduce`.
  - **Final run:** 0 horizontal overflow and 0 console errors.
  - **Fixed along the way:** a hydration mismatch (React #418) under reduced motion, because counters and the hero chose their first render from `useReducedMotion()`; the case header squeezing its title at 375 px; `.field` padding beating Tailwind utilities (moved into `@layer components`); a clipped placeholder; and a wrapping nav link.
- **Design gate** (docs/DESIGN.md):
  - 10 questions answered.
  - Palette chosen by the owner from three domain-derived directions (`docs/design/directions.png`).
  - 29 token pairs pass contrast.py (text ≥ 4.5:1, controls ≥ 3:1).
  - No gradient text, glows, grid backdrops, glass, accented headline words or caps eyebrows.
- **Browser journey.** `tests/e2e/journey.py` has 11 steps:
  1. The landing page renders.
  2. The no-sign-up demo drafts a cited letter and saves nothing.
  3. Signup validation: required fields, the `gmial.com` typo hint, the DNS rejection of `example.com`, and the password rules.
  4. Signup lands on an empty workspace.
  5. New appeal: live HCPCS and ICD checks, the MBI identifier hint, and the sample fill.
  6. An appeal is drafted, and hovering a citation chip highlights its source.
  7. A custom sentence is supported with the right fact and rejected with a changed number ("31 not found"); the status goes to submitted.
  8. Three retrievers side by side.
  9. Evaluation and settings pages.
  10. Sign out, the route guard, a wrong password, sign in, and the appeal persists.
  11. The mobile landing page.

  Results:
  - **Production build plus local API:** passed, 0 console errors.
  - **Live site:** passed once on Vercel + Neon, 0 console errors. Live runs are limited to one per deploy, after Vercel's DDoS checkpoint on Tracewise.
  - **Journey fixes:** a strict-mode locator, an empty-field message, a renamed highlight class and the wrong fact id. All were test-side; the app was correct in each case.
  - **Drafter:** extractive in both runs. Locally, the GPU was unavailable (see Layer 3); live, the LLM is off by design.

## Layer 5: Security

An independent subagent did a read-only adversarial review of the backend, engine, deploy config and frontend client code. It found no critical issues. IDOR scoping, SQL, XSS sinks, JWT algorithm pinning, password hashing and timing were all confirmed clean. Findings and fixes:

| # | Finding (severity) | Fix | Regression test |
|---|---|---|---|
| 1 | ReDoS in the email redaction regex (2.5–2.9 s per 20 KB), reachable through un-throttled PATCH (medium) | Every redaction pattern is anchored and bounded; PATCH and DELETE are throttled | `test_redaction_is_linear_on_hostile_input`, `test_patch_is_rate_limited` |
| 2 | The signup DNS lookup ran on the event loop, before the throttle (medium) | Syntax-only validation in the model; the deliverability check runs in the sync handler after the throttle | `test_signup_dns_check_runs_after_throttle` |
| 3 | Chunked bodies bypassed the 64 KB guard; `cites` items were unbounded (medium) | Chunked POST/PATCH refused with 411; each cite is at most 4 characters | `test_chunked_body_rejected`, `test_cites_items_bounded` |
| 4 | Weak or placeholder JWT secret accepted in production (medium if misconfigured) | Hosted mode refuses secrets under 32 characters or containing `change-me`; compose requires `JWT_SECRET` | `test_weak_jwt_secret_refused_in_production` |
| 5 | Redaction gaps: payer field, GET search queries in access logs, SSN, phone and DOB variants, claim numbers (low-medium) | Payer redacted; search is a POST and redacted, with the query no longer echoed; wider bounded patterns; the UI says names and addresses aren't detected | `test_payer_and_search_query_redacted`, `test_redaction_catches_review_gaps` |
| 6 | Rate-limit gaps: spoofable `x-real-ip` off Vercel, IPv6 rotation, no per-email login cap, no global draft cap, unbounded `attempts` table (low-medium) | `x-real-ip` trusted only on Vercel; IPv6 bucketed by /64; per-email login cap of 20 per 15 min; global draft cap of 600/h; stale attempts purged | `test_spoofed_real_ip_ignored_off_vercel`, `test_global_login_limit_per_email`, `test_draft_rate_limit` |
| 7 | User enumeration through signup 409 (low) | Accepted: per-IP throttled. Documented as a known limitation | n/a |
| 8 | Super-linear regexes on LLM output (low) | Text bounded to 600 characters before any regex | covered by the parse tests |
| 9 | Unpinned dependencies (low) | `requirements.txt` fully pinned (direct and transitive) for Linux / Python 3.12; `wait-on` is a pinned devDependency used with `npx --no-install` | CI install |
| 10 | No CSP while the JWT is in localStorage (low) | Production CSP: `default-src 'self'`, `connect-src` set to the API only, `frame-ancestors 'none'`, `object-src 'none'` | Live header check |
| 11 | `%` in the DB URL broke Alembic; no documented migration step; `HOSTED` relied on Vercel env (low) | `%%` escaping; the README deploy step runs migrations; `APPEALWISE_ENV=production` is set on Vercel | Neon migrated with it |
| 12 | Hypothesis: Vercel might serve repository files statically (unverified) | `outputDirectory: public` (one README only); `.vercelignore` covers `.env*`, caches, Dockerfile and compose | Live: `requirements.txt`, `Dockerfile`, `.env.example`, `.env.local`, `backend/app/main.py`, the ONNX model and `vercel.json` all return 404 from the API host; only `README.txt` ("API only") is served |

## Deployment

- **Web:** https://coverproof.vercel.app, a Vercel project rooted at `frontend/` with `NEXT_PUBLIC_API_URL=https://coverproof-api.vercel.app`.
  - The response carries the CSP, `X-Frame-Options: DENY`, nosniff and a referrer policy.
- **API:** https://coverproof-api.vercel.app, a Vercel Python function (project `appealwise-api`, the code name).
  - Neon Postgres, created through the Vercel Marketplace with the owner's approval and migrated to head with Alembic before deploy.
  - Env: `JWT_SECRET` (generated, sensitive), `APPEALWISE_ENV=production`, `LLM_ENABLED=false`, `CORS_ORIGINS=https://coverproof.vercel.app`.
- **Live smoke test:**
  - `/api/health` returns `ok` with 1,195 policies loaded.
  - Unauthenticated `/api/cases` returns 401.
  - `/api/demo/draft` returns a cited extractive letter in about 6 s (5/5 sentences supported).
  - A CORS preflight from the site origin is allowed; one from a foreign origin returns 400.
- **Name:** the product shipped as CoverProof, because "Appealwise" is another company's live claim-denial product at appealwise.vercel.app.
