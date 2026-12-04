# LinkedIn launch kit: CoverProof

Status: **ready to post, not posted.** No LinkedIn integration exists in this environment. Per the publishing cadence, it goes out the day after the GitHub push.

Attach `assets/launch/carousel.pdf` as a document; LinkedIn renders it as a swipeable carousel. Or use `assets/launch/cover.png` as a single image. The live site has a no-sign-up demo at `/try`.

---

Every Medicare denial has a policy behind it. The hard part of an appeal is finding the exact paragraph and quoting it correctly.

Chat assistants will happily write the letter, and they'll invent the coverage criteria too. A reviewer who checks the quote catches that.

So I built CoverProof, an appeal copilot where every sentence has to cite the CMS policy text that supports it.

How it works:
→ Identifiers (MBIs, SSNs, phones, DOBs) are stripped before anything is stored or prompted.
→ The corpus is 1,195 national and local coverage determinations cut into 14,442 citable spans. Retrieval combines BM25 and embeddings, then a cross-encoder reranks the results. Everything runs as int8 ONNX: no GPU, no paid API.
→ A local LLM drafts the letter. Every sentence must name its sources.
→ A deterministic checker keeps a sentence only if its numbers, negations and wording appear in the text it cites. Anything else gets one repair attempt, then it's struck out with the reason shown.

What I measured (no tuning on the test sets):
• Combining keyword and embedding search beat either one alone on both query sets (MRR 0.501 vs 0.475 / 0.453 on 128 denial scenarios built from CMS's own code-to-policy links).
• The reranker helped on plain-language questions (+0.068 MRR over the best single retriever) and slightly hurt on code-heavy denial text, a difference too small to be conclusive. I report both.
• The checker rejected 100% of claims cited to the wrong policy and 100% of claims with a changed number, but accepted only 60% of honest paraphrases. That's the price of being strict.
• The honest part: a 3B local model writes mostly unsupported prose. Only 13–20% of its first-draft sentences pass. That's the whole argument for the checker.

An independent security review found no critical issues and 11 real ones, including a regex that one 20 KB request could stall for about 3 seconds. All 11 are fixed, each with a regression test where testable.

Try it without signing up: https://coverproof.vercel.app/try
Code: https://github.com/Vanshlikestocode/coverproof

Not legal, medical or billing advice. I'd like to hear from anyone who works denials: what makes an appeal letter actually win?

#HealthcareRCM #MedicalBilling #RAG #InformationRetrieval #LLM #FastAPI #NextJS

---

## Asset checklist

| Asset | File |
|---|---|
| Cover image (1200×627) | `assets/launch/cover.png` |
| Carousel, 7 slides (1080×1350, plus PDF) | `assets/launch/carousel-1..7.png`, `assets/launch/carousel.pdf` |
| Architecture diagram | `assets/launch/architecture.png` |
| Product screenshots | `assets/screenshots/*.jpg` (from the e2e journey) |

Every number comes from `ai-engine/artifacts/eval.json`. Re-render the visuals with `python docs/launch/render.py`.
