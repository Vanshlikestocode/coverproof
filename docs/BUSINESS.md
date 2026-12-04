# Commercial evaluation: CoverProof

This is a planning document. Market figures are sourced where they're stated. Everything else is an assumption and is labelled as one.

**Target customer.** Revenue-cycle teams at independent hospitals, physician groups, DME suppliers and the billing companies that serve them. They appeal Medicare and Medicare Advantage denials every week, without the budget for an enterprise denial-management suite.

**Persona.** Meera, an appeals specialist at a 40-provider orthopaedic and sleep-medicine group. She handles about 60 denials a month. For each one she finds the right LCD for her MAC, pulls the criteria paragraph, matches it to the chart and writes a redetermination letter. Finding the paragraph is the slow part, and a generic "medically necessary" letter rarely works.

**Pain point (sourced)**
- The average initial denial rate was 11.6% in 2025, an estimated $48.4B in lost provider revenue. Most of the growth came from clinical and prior-auth denials ([TechTarget, reporting Kodiak data](https://www.techtarget.com/revcyclemanagement/news/366641065/Hospitals-lost-over-48B-from-claims-denials-uncollected-bills)).
- KFF reports that standard prior-auth denial rates were 12% in Medicare Advantage, and that few patients appeal ([KFF](https://www.kff.org/medicare/issue-brief/prior-authorization-metrics-provide-new-insights-into-insurer-practices-but-gaps-remain/)).
- One appealed claim costs about $57 to work (Premier, 2023, via [Experian](https://experian.com/blogs/healthcare/state-of-claims-2025)).

**Current alternatives**
- **Manual work:** search the MCD website, copy paragraphs, use Word templates. Free, but slow and inconsistent.
- **Denial-management modules in large RCM suites.** Strong workflow and analytics, but priced for health systems. Letter content is template-driven.
- **General chat assistants.** Fast, but they paraphrase criteria from memory, invent thresholds, and can't show which policy sentence supports a claim. That matters when a reviewer checks.

**Competitive advantage**
1. Every sentence in the letter is checked against the exact policy span it cites. Unsupported sentences are dropped, and the user sees why.
2. Jurisdiction-aware retrieval: LCDs are filtered to the MACs that serve the claim's state, and NCDs always apply.
3. The whole thing runs on small open models (ONNX embeddings and reranker, local llama3.2). There's no per-token API bill, and no PHI leaves the customer's environment when self-hosted.
4. A measured overturn rate from the outcomes the team records.

**Pricing (hypothesis to test)**
- Free self-hosted community edition: Medicare NCD/LCD corpus, single user.
- Team plan at about $15 per appeal or $299 a month for up to 50 appeals. A won appeal is typically worth far more than the fee (an assumption that depends on claim mix).
- Enterprise: Medicare Advantage plan policies and commercial payer medical policies (licensed per payer), EHR and clearinghouse integrations, SSO, audit log, BAA.

**Customer acquisition**
- Content around specific high-denial services: a public "what the LCD actually requires" page per policy, generated from the same index.
- Partnerships with independent billing companies, where one partner brings dozens of practices.
- Conference talks and webinars for HFMA and AAPC chapters.

**First 100 customers.** DME suppliers and sleep and orthopaedic practices: high Medicare volume, criteria-heavy LCDs (PAP, oxygen, glucose monitors, orthoses). Run a free pilot in exchange for anonymised outcome data, so the overturn rate can be measured per service.

**First 10,000 users.** A free browser tool for policy search and criteria lookup with no login, which funnels into drafting. Partner with coding-education communities. Offer a self-hosted Docker image for privacy-sensitive groups.

**Main operating costs.** Hosting (Vercel and Neon free tiers today; a small CPU box handles the ONNX models), corpus refresh jobs (CMS publishes weekly exports), and support. The largest cost is building payer-specific corpora beyond Medicare.

**Business risks**
- Medicare Advantage and commercial payers use their own policies, which aren't all public. Coverage beyond traditional Medicare needs licensing or customer-supplied policy documents.
- Regulatory: letters assist staff but don't replace their judgement. The product must never auto-submit, and it has to support a BAA and HIPAA controls once real PHI is involved. Today it redacts identifiers instead.
- Large RCM vendors could add citation-checked drafting.
- Outcome data is slow to accumulate, because appeals take weeks to decide.

**Regulatory considerations**
- CMS MCD narrative text is public domain. CPT descriptors are AMA-copyrighted, so they aren't redistributed (only HCPCS Level II and ICD-10-CM descriptions are used).
- HIPAA: the hosted demo is not for PHI. Identifiers are redacted on input, and letters use placeholders.

**Investor pitch (one paragraph).** Providers lose tens of billions of dollars a year to denials and leave most of them unappealed, because building a policy-grounded argument takes hours. CoverProof turns a denial into a letter that quotes the governing Medicare policy, with a citation checker that refuses unsupported claims, using small open models a provider can run themselves. We start with Medicare DME and specialty practices, where criteria are public and well-defined, and expand into payer policies through partnerships.

**MVP to company roadmap**
1. Now: Medicare NCD/LCD corpus, cited drafting, checker, outcome tracking.
2. Next: ingest the denial letter (PDF/835 remittance) to auto-fill the case; billing-article code tables; MAC-specific appeal addresses and deadlines.
3. Then: customer-uploaded payer policies with the same checker; EHR document retrieval for clinical facts; a team workflow.
4. Later: outcome-trained ranking of arguments per payer and service.
