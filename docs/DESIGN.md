# CoverProof design brief

The direction is "Case file", chosen by the owner on 2026-12-03 from three domain-derived options. The other two were "Claim form" and "Legal pad"; the comparison is in `docs/design/directions.png` (`docs/design/directions.py` renders it).

## The 10 questions

1. **Product.** "I paste in a denied Medicare claim and get an appeal letter where every sentence points to the policy line that backs it. Anything unsupported is crossed out, with the reason."
2. **Users.** Appeals specialists and billers at provider groups and DME suppliers. They work at a desk in long sessions, many cases a week, alongside their EHR and the denial notice. They need to verify a sentence quickly, not be impressed.
3. **Industry.** Healthcare revenue cycle. These people trust paper: case folders, forms, stamps, redlines and citations. They distrust anything that looks like a chatbot.
4. **Personality.** Exact, procedural, quietly confident. It must NOT feel like an "AI assistant" (no glow, no sparkle, no chat bubble).
5. **Colour system.** Taken from a manila case file and the inks stamped on it.
   - Page: manila `#EAD9AE`. Sheets: `#F6EDD3` and `#FBF6E7`. Typed text: `#1E1A14`.
   - The one accent is received-stamp violet `#4A3C8C`. It means "act here", "cited" and "verified against source".
   - Semantic inks: denied-stamp red `#A3221B` (rejected or error), approved-stamp green `#2E6B3A` (overturned), pencil-orange `#7A4F0E` (warning).
   - Charts use a light-to-dark folder-brown ramp for baselines, and the violet for the shipped retriever.
   - Every text pair is 4.5:1 or better and every control border 3:1 or better (contrast.py output below).
6. **Typography.** IBM Plex throughout, three roles:
   - Plex Serif for headings and the letter itself, because it is a document.
   - Plex Sans for the interface.
   - Plex Mono for codes, ids and data (HCPCS, ICD-10, CARC, scores), echoing a typed form.

   Weights are 400/500/600. Numbers use tabular figures.
7. **References.**
   - A manila appeals folder with a received date-stamp: base and accent.
   - CMS-1500 and UB-04 claim forms: labelled boxes and typed data in mono.
   - A lawyer's redline: strike-through plus a margin reason for rejected sentences.
   - Federal Register typesetting: serif body and numbered references.
   - The rubber "DENIED" and "APPROVED" stamps themselves: case status.
8. **Components.**
   - Case form with live field validation and an identifier-redaction hint.
   - Sample-denial chips.
   - Retrieval-mode selector.
   - Agent progress (step list plus a bar) and agent trace.
   - Letter sheet with citation chips.
   - Source cards with highlighted evidence.
   - Sentence verdict list.
   - "Check your own sentence" form.
   - Status stepper (draft, ready, submitted, won, lost).
   - Policy search comparison (three columns).
   - Evaluation charts and tables.
   - Empty, loading and error states for every list.
9. **Information architecture.** The primary screen is the case. The letter sits on the left and its sources on the right, so verification needs no navigation. Navigation order is Appeals, New appeal, Policy search, Evaluation, Settings. The landing page leads with the real artifact (a denial becoming a cited letter), then how it works, real results, and a real draft.
10. **Signature.** The stamp and redline language. "DENIED CO-50" is stamped on the claim, and unsupported sentences are struck through with a red margin reason. Each citation chip highlights its exact source line. It lives on the landing hero, the case letter and the sentence check.

## Tokens

Defined once in `frontend/src/app/globals.css` (`@theme inline`). Roles: `ink` (page), `surface`, `raised`, `line`, `line-strong`, `fg`, `muted`, `faint`, `signal` (accent), `on-accent`, `violet` (codes), `success`, `ember` (danger), `amber` (warning), `paper`, `paper-ink`. Radii are 6–8px, borders are 1px rules, and there are no gradients, glows or glass.

Contrast (`~/.claude/skills/intelligent-design-system/scripts/contrast.py --tokens frontend/src/app/globals.css`), checked 2026-12-03, all pass:

| Pair | Ratio |
|---|---:|
| fg on ink / surface / raised | 12.39 / 14.82 / 16.02 |
| muted on ink | 6.13 |
| faint on ink | 4.79 |
| signal on ink | 6.49 |
| on-accent on signal | 9.07 |
| violet on ink | 7.96 |
| success on ink | 4.58 |
| ember on ink | 5.37 |
| amber on ink | 5.09 |
| line-strong on ink (UI) | 3.01 |
| line-strong on raised (UI) | 3.89 |

## Motion

Motion lives on content only:
- counters, chart bars and progress;
- the stamp landing on the denied claim;
- citation chips appearing as the letter is written;
- rejected sentences shaking once;
- list and layout transitions.

Nothing loops for decoration, and `prefers-reduced-motion` is respected through `MotionConfig reducedMotion="user"` and the CSS override.
