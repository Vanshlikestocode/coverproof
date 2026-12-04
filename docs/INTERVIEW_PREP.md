# Interview prep: CoverProof

All numbers come from `ai-engine/artifacts/eval.json`. Section references point to README "Evaluation".

## 30-second pitch

CoverProof turns a denied Medicare claim into an appeal letter where every sentence cites the CMS policy text that supports it. It does hybrid retrieval (BM25 plus dense embeddings, fused, then a cross-encoder rerank) over about 1,200 NCDs and LCDs, and a local llama3.2 drafts the letter. A deterministic citation checker then drops any sentence whose numbers, negations or wording aren't in the source it cites. Everything runs on small open models: no paid APIs, no GPU.

## 2-minute architecture walk-through

1. **Corpus.** I parse the CMS Medicare Coverage Database CSV exports. HTML is turned into text with the criteria lists preserved, then split into ~170-word spans, each tagged with its policy, section and the states its MAC serves.
2. **Index.** A numpy CSR BM25 (no scipy, so it fits a serverless bundle) plus bge-small-en-v1.5 int8 ONNX embeddings stored as fp16.
3. **Agent.**
   - Redact identifiers.
   - Plan three queries: a natural-language "when is X covered for Y" question, a keyword line with the denial reason, and a documentation query.
   - Fuse BM25 and dense rankings with RRF and rerank the top 30 with a MiniLM cross-encoder.
   - Keep at most two spans per policy, and at most one span of statutory boilerplate.
   - llama3.2 drafts JSON sentences, each with a list of fact (F) and policy (P) source ids.
4. **Checker.** Gates in order: cites exist; every number or code appears in a cited source; negation parity; at least 90% of content words covered. Rejected sentences get one LLM repair round, the repair is checked again, and whatever still fails is dropped and shown with its reason.
5. **App.** FastAPI with JWT, owner-scoped cases, a DB-backed rate limiter, Alembic, and Postgres on Neon. Next.js 16 frontend with live validation. The hosted API uses an extractive drafter because there is no LLM in serverless.

## Technical questions (with the answer I'd give)

**Why hybrid retrieval?** The two retrievers fail differently. BM25 nails exact codes and terms ("E0601", "AHI"); dense catches paraphrase ("breathing pauses during sleep"). On both eval sets, plain RRF fusion beats each retriever alone in MRR@10, and it costs almost nothing.

**Did the reranker help?** It depends on the query, and I report it as measured. On natural-language passage questions, the cross-encoder improves every base retriever. On the templated, code-heavy denial descriptions (set A), it lowered MRR. MS MARCO was trained on short web questions, not on "Claim for E0601 was denied, CO-50…". That's why the agent reranks with a question-form query it writes itself. In production I'd also condition the reranker on the query type, or fine-tune it on CMS data.

**How do you evaluate retrieval without human labels?** Two sets with different biases:
- Set A uses CMS's own linkage. Billing articles list HCPCS and ICD-10 codes and link to LCDs. A query names a code pair, and the relevant documents are every LCD/NCD CMS links to an article containing both. No model touches those labels.
- Set B is llama3.2-written questions about sampled spans. Near-duplicate copies from other MACs count as relevant. I report the query/passage term overlap, because LLM-written questions favour lexical retrievers.
- Nothing was tuned on either set: RRF k=60, pool 100 and rerank depth 30 were fixed before the first run.

**How did you calibrate the checker?** I built labelled (sentence, span) pairs. Verbatim sentences, wrong-span citations and number swaps are labelled by construction. LLM paraphrases and contradictions are noisy labels. Thresholds were picked on a dev split (the most permissive setting that keeps unsupported acceptance ≤10%) and reported on a held-out split. Calibration showed the cross-encoder "semantic" gate added nothing beyond the lexical gate, so it is shown in the UI but not enforced.

**What does the checker miss?** Contradictions that reuse the source's vocabulary, like reversing a condition without a negation word. About 16% of LLM-written contradictions pass, and some of those are label noise. The fix is an NLI model, at the cost of bundle size and latency.

**Why not just ask the LLM if a sentence is supported?** Same model, same blind spots, no audit trail, and no LLM on the hosted demo. The deterministic gates are explainable ("31 not found in cited source"), and a reviewer can trust them.

**How is PHI handled?** The product doesn't need identity. Regex redaction of MBI, SSN, phone, email, DOB and member/record numbers runs on every free-text field, including user edits, before storage or prompting. Letters use placeholders. Tests assert that the raw identifiers never appear in stored data.

**Serverless constraints?** No torch: both encoders run as int8 ONNX on onnxruntime. Drafting is synchronous, the rate limiter is DB-backed because instances don't share memory, request bodies are capped, and the bundle stays well under Vercel's 500 MB Python limit.

## Trade-offs to defend

- A strict lexical gate (≥90%) stops invented criteria but rejects about 40% of honest paraphrases. Repair recovers some; the rest are dropped. For appeals, a missing sentence is cheaper than a false one.
- Duplicate MAC copies are collapsed at search time, which makes results more diverse but means the cited LCD may belong to another MAC. The state filter fixes that when the user supplies a state.
- An extractive drafter on the hosted demo reads stiffly, but it is always supported and costs nothing.
- Spans of ~170 words are big enough to hold a whole criteria list, small enough for the reranker's window.

## Failure modes to mention

- Set A's labels are incomplete: an unlinked but relevant LCD counts as a miss. This biases every method equally.
- Medicare Advantage and commercial payers use other policies, which aren't in the corpus.
- llama3.2 (3B) sometimes cites the wrong id, or none. The parser recovers prose citations, but drafts can still end up mostly rejected. The UI shows that honestly.
- The corpus is a snapshot (CMS exports of 2026-11-26); policies change weekly.
