<p align="center">
  <img src="assets/launch/cover.png" alt="CoverProof: every denial has a policy. Cite it." width="820">
</p>

<p align="center">
  <b>Claim-denial appeal copilot.</b> Describe a denied Medicare claim and get an appeal letter where every sentence<br>
  cites the CMS coverage-policy text that supports it. Anything unsupported is struck out, and you see why.
</p>

<p align="center">
  <a href="https://coverproof.vercel.app/check"><b>Pre-bill check (no sign-up)</b></a> ·
  <a href="https://coverproof.vercel.app/try">Appeal demo</a> ·
  <a href="#evaluation">Evaluation</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#run-it-locally">Run locally</a> ·
  <a href="VERIFICATION_REPORT.md">Verification report</a>
</p>

---

## Pre-bill DME check (the main product)

Small DME suppliers and independent billers check an order before billing Medicare at **https://coverproof.vercel.app/check**. It needs no account, and two synthetic demo cases are built in.

- **Items:** CPAP (E0601) and stationary home oxygen (E1390, E0439). Bi-level (E0470) and portable oxygen have extra LCD criteria and aren't covered yet.
- **Sources:** each coverage criterion comes with the paragraph it rests on, quoted from LCD L33718 or L33797, the policy article (A52467 or A52514) and the Standard Documentation Requirements article A55426. `ai-engine/scripts/build_dme_checklists.py` pulls every quote verbatim from the CMS export and fails if an anchor phrase is missing.
- **Verdicts:** paste the order and notes, and each criterion is marked met, missing, unclear or not met. Thresholds are read from the policy:
  - AHI/RDI of at least 15 with 30+ events, or 5–14 with a qualifying symptom and 10+ events.
  - 4+ hours a night on 70% of nights.
  - SpO2 ≤88% or PO2 ≤55 for Group I; 89% or 56–59 plus edema, pulmonary hypertension or hematocrit over 56% for Group II.
- **Documentation rules:**
  - Tests performed by the supplier don't qualify, and neither does unsupervised home testing.
  - Supplier-prepared statements and attestations don't count as medical record.
  - Signature stamps are rejected.
- **Modifiers:** it suggests KX (PAP, months 1–3 versus 4+) or N1/N2 (oxygen).
- **Privacy:** the check is pure TypeScript (`frontend/src/lib/dmecheck.ts`). It runs in the browser tab, makes no request with the case text and stores nothing. A "Remove identifiers" helper strips MBIs, SSNs, phones, emails, DOBs and record numbers; names and addresses must be removed by hand.
- **Price:** published at $49 per user a month, or $149 for up to 5 seats. Billing isn't switched on during the beta.
- **Limits:**
  - It reads only what is pasted, and it can't confirm that an evaluation came before the sleep test.
  - "Met" needs explicit wording; anything ambiguous is "unclear".
  - It's a checklist aid, not a coverage decision.

The appeal-letter copilot below is the second feature: when a claim is denied anyway, it drafts the appeal with checked citations.

## The problem

Providers lose a large share of revenue to denials. Kodiak estimates the 2025 average initial denial rate at 11.6%, about $48.4B ([TechTarget](https://www.techtarget.com/revcyclemanagement/news/366641065/Hospitals-lost-over-48B-from-claims-denials-uncollected-bills)). Most denials are never appealed. A good Medicare appeal quotes the coverage criteria in the right National or Local Coverage Determination (NCD or LCD), and finding that paragraph across hundreds of policies, often near-duplicated by different contractors, is the slow part. Chat assistants are fast, but they paraphrase criteria from memory and invent thresholds. A reviewer checking the letter catches that.

## What it does

| | |
|---|---|
| ![Case letter](assets/screenshots/05-case-letter.jpg) | ![Sentence check](assets/screenshots/06-sentence-check.jpg) |
| **Cited letter.** Each citation chip links to the exact policy span, with the supporting sentence highlighted. The agent trace shows every step and its timing. | **Citation check.** Each drafted sentence is kept or struck through, with the reason. You can check your own sentences with the same gates. |
| ![Policy search](assets/screenshots/07-policy-search.jpg) | ![Evaluation](assets/screenshots/08-evaluation.jpg) |
| **Retrieval lab.** BM25, dense and hybrid + rerank side by side on any question, filtered to the MACs that serve a state. | **Evaluation.** Every number below, rendered from `eval.json`. |

**Features**
- No-sign-up demo at `/try`: the full agent with the extractive drafter. Nothing is stored, and it is rate-limited per IP and globally.
- Corpus: 1,195 active Medicare policies (851 LCDs, 344 NCDs) cut into 14,442 citable spans. Each LCD is mapped to the states its contractor (MAC) serves.
- Hybrid retrieval: BM25 plus bge-small-en-v1.5 embeddings, reciprocal rank fusion, and a MiniLM cross-encoder rerank. Both transformers run as int8 ONNX: no torch, no GPU, no paid API.
- The agent:
  1. redacts identifiers;
  2. plans three queries;
  3. retrieves, keeping at most two spans per policy;
  4. local llama3.2 drafts sentences that each cite fact and policy sources;
  5. the citation checker runs, rejected sentences get one repair round, and what still fails is dropped;
  6. the letter is assembled with numbered references to the cited passages.
- Identifier redaction on every free-text field, including edits and search queries: emails, phones, SSNs, Medicare numbers (MBI), DOB, member/record/claim numbers. Letters use placeholders.
- Accounts with JWT auth and owner-scoped cases, plus a status pipeline (draft, ready, submitted, won, lost) and a measured overturn rate.
- Database-backed rate limits on every expensive route, live field validation, and a strict CSP.

## Architecture

![Architecture](assets/launch/architecture.png)

```
frontend/   Next.js 16 · React 19 · Tailwind 4 · Motion · Recharts                 (Vercel)
backend/    FastAPI · SQLAlchemy · Alembic · PyJWT · scrypt                          (Vercel Python / Docker)
ai-engine/  appealwise_engine/
              text.py       HTML -> text with criteria lists kept, tokens, ~170-word spans
              retrieval.py  numpy BM25 (CSR postings), dense search, RRF, cross-encoder rerank, state filter
              models.py     onnxruntime wrappers for bge-small (embeddings) and MiniLM (rerank)
              agent.py      redact -> plan -> retrieve -> draft -> check -> repair -> assemble
              checker.py    citation checker (calibrated thresholds)
              phi.py        identifier redaction (bounded, linear-time patterns)
              llm.py        Ollama client with truncated-JSON salvage; no paid APIs
            scripts/        build_corpus, build_index, make_eval, evaluate, eval_checker, eval_letters
api/        Vercel entry point            tests/  pytest + Playwright e2e
```

**Why the checker is deterministic.** The LLM writes sentences but never decides what counts as support. A sentence survives only if:
- it cites existing sources;
- every number and code in it appears in a cited source;
- any negation in it has a negation in the source;
- at least 90% of its content words appear in the cited text.

A cross-encoder score is also computed and shown, but calibration found it added nothing over the lexical gate, so it is not enforced (see below). Every rejection has a reason a person can verify ("31 not found in cited source").

## Evaluation

Every number below is produced by `ai-engine/scripts/*` into [`eval.json`](ai-engine/artifacts/eval.json). No retrieval parameter was tuned on these sets: RRF k=60, a 100-candidate pool and rerank depth 30 were fixed before the first run.

### Retrieval

Two query sets with different biases. Recall@k is the share of queries with a relevant result in the top k, after identical MAC copies are collapsed.

**A. Code-grounded denials (128).** Each query names a HCPCS Level II service and a covered ICD-10 diagnosis from a CMS billing article. Relevant means every LCD/NCD that CMS itself links to an article listing both codes. No model touches these labels.

| Retriever | R@1 | R@5 | R@10 | MRR@10 |
|---|---:|---:|---:|---:|
| BM25 | 39.1% | 58.6% | 68.0% | 0.475 |
| Dense (bge-small) | 34.4% | 60.2% | 70.3% | 0.453 |
| **Hybrid (RRF)** | **39.8%** | **61.7%** | 70.3% | **0.501** |
| BM25 + rerank | 35.2% | 61.7% | 70.3% | 0.461 |
| Dense + rerank | 35.9% | 61.7% | **72.7%** | 0.470 |
| Hybrid + rerank (shipped) | 35.2% | 59.4% | 71.9% | 0.465 |

**B. Passage questions (150).** llama3.2 wrote one appeal-style question per sampled span and was told not to copy phrases (median query/passage term overlap 0.62). Relevant means that span or a near-identical copy (token Jaccard ≥ 0.9).

| Retriever | R@1 | R@5 | R@10 | MRR@10 |
|---|---:|---:|---:|---:|
| BM25 | 46.0% | 70.7% | 82.7% | 0.577 |
| Dense (bge-small) | 47.3% | 73.3% | 82.0% | 0.582 |
| Hybrid (RRF) | 50.7% | **82.0%** | 88.7% | 0.625 |
| BM25 + rerank | 53.3% | 78.7% | 88.0% | 0.643 |
| Dense + rerank | **54.7%** | 80.0% | 88.0% | **0.654** |
| Hybrid + rerank (shipped) | 54.0% | 80.7% | **90.0%** | 0.650 |

**How to read this honestly**
- **Fusion beats either retriever alone on both sets.** Hybrid RRF is the best MRR on A (0.501 vs 0.475 BM25, 0.453 dense) and beats both single retrievers on B (0.625).
- **The reranker helps natural-language questions and hurts code-heavy denial descriptions.** On B, hybrid + rerank beats the best single retriever by +0.068 MRR (paired bootstrap 95% CI +0.006 to +0.131). On A it is −0.036 vs hybrid alone (CI −0.092 to +0.017). MS MARCO trained the cross-encoder on short web questions, not on "Claim for E0601 was denied, CO-50…". That is why the agent reranks with a plain question it writes itself ("When is X covered by Medicare for Y?"). Hybrid + rerank was chosen before these runs and is reported as measured, not swapped for the best row.
- Set A's labels are incomplete: a relevant LCD that CMS doesn't link to the code pair counts as a miss, for every method alike. Set B is LLM-written and favours lexical overlap.
- Latency: the median rerank times (1–2 s) were measured while a local LLM shared the CPU. BM25 takes 0.3 ms and dense 10–25 ms.

### Citation checker

657 labelled (sentence, cited span) pairs from 160 policy spans. Thresholds were picked on the dev split (the most permissive setting keeping unsupported acceptance ≤ 10%) and are reported on the held-out test split.

| Pair type (test) | Label | n | Accepted, calibrated | Accepted, hand-set (0.6 / 0.25) |
|---|---|---:|---:|---:|
| Verbatim policy sentence | supported | 80 | 97.5% | 95.0% |
| LLM paraphrase of one requirement | supported* | 80 | 60.0% | 98.8% |
| LLM-written contradiction | unsupported* | 77 | 15.6% | 71.4% |
| Faithful sentence cited to the wrong policy | unsupported | 80 | 0.0% | 0.0% |
| Faithful sentence with one number changed | unsupported | 13 | 0.0% | 15.4% |

\* LLM-written labels are noisy. The other labels hold by construction.

On the test split, 91.3% of accepted sentences are supported and 7.1% of unsupported ones get through.

**Trade-off, stated plainly:** a gate strict enough to stop invented criteria also rejects about 40% of honest paraphrases, which is why rejected sentences get one repair round. The contradictions that still pass reuse the source's own words while reversing a condition. Catching those needs an NLI model (roadmap).

### End-to-end letters

30 code-grounded denial cases go through the full agent (redact, retrieve, draft, check, one repair, assemble). The only facts are the codes and the denial reason, with no invented clinical details. The drafter is llama3.2 at temperature 0. "CMS-linked" means the cited policy is one CMS links to the case's codes (the set A labels).

| Retriever | Sentences drafted | First-pass support | Kept per letter | Letters with 0 kept | Citations to a CMS-linked policy | Letters citing one |
|---|---:|---:|---:|---:|---:|---:|
| BM25 | 141 | 19.9% | 6.13 | 0 | 46.3% | 60.0% |
| Dense | 135 | 17.8% | 4.67 | 0 | 45.7% | 63.3% |
| Hybrid + rerank (shipped) | 125 | 12.8% | 4.97 | 0 | 35.1% | 53.3% |
| Hybrid + rerank, extractive drafter, no LLM (hosted demo) | 149 | 100.0% | 4.97 | 0 | 42.9% | 63.3% |

**How to read this honestly**
- **A 3B model writes mostly unsupported prose.** Only 13–20% of its first-draft sentences pass the checker. The letter is still never empty, because the repair round and the checker together leave only supported text. This is the case for a checker over a drafter, but it also means the LLM letters are thin.
- **On whole letters, the shipped retriever didn't win.** Hybrid + rerank trails BM25 and dense on every letter metric here. With 30 cases, the gap in letters citing a CMS-linked policy (53.3% vs 60–63%) is 2–3 letters, so this is inconclusive, but it is reported as measured. Retrieval quality on its own is in the tables above.
- **Repair can copy fragments.** It sometimes copied bare headings from a source ("30.3 - Acupuncture"). Those passed as "kept" in these runs. The checker now rejects fragments (under 6 words, or ending in a colon). The no-LLM row was re-measured with that gate and didn't change. The three LLM rows were measured before it, and their re-run was blocked because the local GPU was unavailable (other workloads held the Metal memory), so their "kept per letter" is an upper bound.
- **Two runs.** The BM25 and dense rows come from a run on 2026-12-03 that was interrupted later; the hybrid rows come from 2026-12-04. The code and model were the same for all of them.
- **Latency.** The extractive drafter takes about 1 s per letter. llama3.2 on this machine took a median of 39–50 s, while other workloads shared it.

## Technologies

Python 3.12+ · FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL (Neon) / SQLite · onnxruntime · tokenizers · numpy · Ollama (llama3.2) · Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Motion · Recharts · Vercel · Docker · GitHub Actions · Playwright · ruff · pip-audit

## Run it locally

**Docker (Postgres + API + web):**
```bash
JWT_SECRET=$(openssl rand -hex 32) docker compose up --build
```
Then open http://localhost:3000. For LLM drafting, run `ollama serve` with `llama3.2` pulled on the host. Without it, the extractive drafter is used.

**Without Docker:**
```bash
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
cd backend && ../.venv/bin/uvicorn app.main:app --port 8000      # migrations run on startup locally
cd frontend && npm ci && npm run dev                            # http://localhost:3000
```

**Rebuild the corpus, index and evaluation.** The CMS exports `ncd.zip`, `current_lcd.zip` and `current_article.zip` come from the [Medicare Coverage Database downloads](https://www.cms.gov/medicare-coverage-database/downloads/downloads.aspx) (the inner `*_csv.zip` files, unpacked under `data/raw/cms/ex`). The two ONNX models come from Hugging Face (`Xenova/bge-small-en-v1.5`, `Xenova/ms-marco-MiniLM-L-6-v2`, `onnx/model_quantized.onnx`) into `ai-engine/models/`.
```bash
.venv/bin/python ai-engine/scripts/build_corpus.py --raw data/raw/cms/ex   # spans + state map
.venv/bin/python ai-engine/scripts/build_index.py                          # BM25 + embeddings (~5 min on an M4)
.venv/bin/python ai-engine/scripts/make_eval.py --raw data/raw/cms/ex      # sets A and B (B needs Ollama)
.venv/bin/python ai-engine/scripts/evaluate.py && .venv/bin/python ai-engine/scripts/eval_checker.py
.venv/bin/python ai-engine/scripts/eval_letters.py --n 30                  # needs Ollama
```

### Environment

See [`.env.example`](.env.example).
- `DATABASE_URL` and `JWT_SECRET` are **required in production**. The API refuses to start without them, and refuses a secret shorter than 32 characters or one containing `change-me`.
- `LLM_ENABLED=false` on hosts without a local LLM.
- `CORS_ORIGINS` is a comma-separated list.
- `OLLAMA_URL` and `OLLAMA_MODEL` select the local model.
- `EMAIL_CHECK_DELIVERABILITY` turns the DNS check on signup on or off.

### Deploy (Vercel + Neon)

- **API.** A Vercel project at the repository root (`api/index.py`, `vercel.json`).
  - Set `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `APPEALWISE_ENV=production` and `LLM_ENABLED=false`.
  - Hosted instances don't run migrations at cold start. Run them once per schema change: `cd backend && DATABASE_URL=<neon url> ../.venv/bin/alembic upgrade head`.
- **Web.** A Vercel project rooted at `frontend/`, with `NEXT_PUBLIC_API_URL` set to the API.

## API

Interactive docs live at `/docs`. Every case route is owner-scoped and returns 404 for anything else.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/validate-email` | Accounts (rate-limited per IP, per email and per pair) |
| POST | `/api/demo/draft` | No-account demo: draft without storing (8/hour per IP) |
| POST / GET | `/api/cases`, `/api/cases/{id}` | Draft an appeal; read one |
| PATCH / DELETE | `/api/cases/{id}` | Status, edited letter (redacted); delete |
| POST | `/api/cases/{id}/redraft`, `/api/cases/{id}/check` | Redraft with another retriever; check your own sentence |
| POST | `/api/search` | Policy search (POST so queries never reach access logs) |
| GET | `/api/policies?key=L33718`, `/api/model`, `/api/health`, `/api/overview` | Policy text, eval report, status, workspace totals |

## Testing

```bash
.venv/bin/ruff check . && .venv/bin/ruff format --check .
.venv/bin/python -m pytest tests -q                       # engine, API, security regressions
DATABASE_URL=postgresql://... .venv/bin/python -m pytest tests/test_api.py -q
cd frontend && npm run lint && npx tsc --noEmit && node --experimental-strip-types src/lib/validation.test.ts && npm run build
.venv/bin/python tests/e2e/journey.py --web http://localhost:3000
```

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs lint, the tests on SQLite and Postgres, a dependency audit, the frontend build and the browser e2e. Results, the independent security review and its fixes are in [VERIFICATION_REPORT.md](VERIFICATION_REPORT.md).

## Known limitations

- Traditional Medicare only. Medicare Advantage and commercial payers use their own policies, which are not in the corpus.
- The corpus is a snapshot of the CMS exports from 2026-11-26. Policies change weekly.
- Names and street addresses are not detected by redaction; the UI says so. The hosted demo is not for PHI.
- The checker misses contradictions that reuse the source's own words (see above).
- The hosted demo has no LLM, so it uses the extractive drafter.
- Not legal, medical or billing advice: a person reviews and sends every letter.

## Roadmap

- LCD and policy-article change alerts per HCPCS code, from a weekly Medicare Coverage Database sync.
- More DME families after CPAP and oxygen (hospital beds, glucose monitors, orthoses), using the same quote-verified checklist builder.


- An NLI gate for the checker; a reranker fine-tuned on CMS query/span pairs.
- Ingest the denial notice (PDF or 835 remittance) to fill in the case automatically, plus billing-article code tables as sources.
- Customer-uploaded payer policies, checked by the same gates.

## Naming

The product is CoverProof. Its development code name was "appealwise", which still appears in internal identifiers: the `appealwise_engine` package, the `APPEALWISE_ENV` variable and this folder's name. The name changed before launch because another company already ships a claim-denial product called Appealwise.

## Data and license

Code: [MIT](LICENSE). The policy text is from the CMS Medicare Coverage Database, a US government work in the public domain. Only narrative policy text, HCPCS Level II codes and ICD-10-CM codes are used: CPT descriptors (AMA copyright) are not redistributed. The models are bge-small-en-v1.5 (MIT) and ms-marco-MiniLM-L-6-v2 (Apache-2.0).
