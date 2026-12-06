"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, BookOpenCheck, Code2, Cpu, Lock, ScanSearch, ShieldCheck } from "lucide-react";
import clsx from "clsx";
import data from "@/data/landing.json";
import { HeroClaim } from "./landing/HeroClaim";
import { Pipeline } from "./landing/Pipeline";
import { Pricing } from "./Pricing";
import { Logo } from "./Logo";
import { AnimatedNumber, Reveal, WordsIn } from "./motion";

const REPO = "https://github.com/Vanshlikestocode/coverproof";
type Retr = Record<string, { mrr: number; r5: number; r10: number }> & { n: number };
const R = data.retrieval as unknown as Record<"code_grounded" | "passage_questions", Retr>;
const CHECK = data.checker as unknown as Record<string, { n: number; accepted: number }> | null;
const LETTERS = data.letters as unknown as Record<string, Record<string, number | null>> | null;
const pct = (v: number | null | undefined) => (v == null ? null : +(v * 100).toFixed(1));

export function Landing() {
  return (
    <div className="relative overflow-x-clip">
      <nav className="fixed inset-x-0 top-0 z-40 border-b border-line bg-ink">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
          <Logo />
          <div className="ml-6 hidden gap-6 text-sm text-muted md:flex">
            <a href="#how" className="hover:text-fg">How it works</a>
            <a href="#results" className="hover:text-fg">Results</a>
            <a href="#letter" className="hover:text-fg">Sample letter</a>
            <a href="#pricing" className="hover:text-fg">Pricing</a>
            <a href={REPO} className="hover:text-fg">Code</a>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-muted hover:text-fg">Sign in</Link>
            <Link href="/check" className="whitespace-nowrap rounded-md bg-signal px-3.5 py-2 text-sm font-medium text-on-accent">Try it now</Link>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <section className="relative min-h-screen border-b border-line pt-28">
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 pb-24 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div>
            <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-md border border-line bg-surface/80 px-3 py-1 text-xs text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-signal" /> Medicare denial appeals, grounded in CMS coverage policy
            </motion.p>
            <h1 className="mt-6 font-display text-5xl font-medium leading-[1.02] md:text-7xl">
              <WordsIn text="Check the claim against the LCD" />
              <br />
              <WordsIn text="before you bill." delay={0.45} />
            </h1>
            <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }} className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
              CoverProof checks CPAP and home oxygen documentation against the LCD, the policy article and the Standard Documentation Requirements, and quotes the paragraph behind every criterion. It runs in your browser, so case text never leaves it. When a claim is denied anyway, it drafts the appeal from {data.corpus.docs.toLocaleString()} Medicare coverage policies and keeps only sentences the cited text supports.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1 }} className="mt-9 flex flex-wrap items-center gap-3">
                <Link href="/check" className="group flex items-center gap-2 rounded-lg bg-signal px-5 py-3.5 font-medium text-on-accent">
                  Check a CPAP or oxygen case, no sign-up <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Link>
              <Link href="/try" className="rounded-lg border border-line px-5 py-3.5 text-muted hover:border-line-strong hover:text-fg">Draft an appeal letter</Link>
            </motion.div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }} className="mt-10 flex flex-wrap gap-x-8 gap-y-3 text-sm">
              {[
                [data.corpus.spans, "citable policy spans"],
                [data.corpus.lcd, "local coverage determinations"],
                [0, "paid AI APIs"],
              ].map(([v, l]) => (
                <div key={l as string}>
                  <AnimatedNumber value={v as number} className="font-display text-2xl font-semibold" />
                  <span className="ml-2 text-faint">{l}</span>
                </div>
              ))}
            </motion.div>
          </div>
          <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}>
            <HeroClaim />
          </motion.div>
        </div>
      </section>

      {/* MARQUEE */}
      <section aria-label="Policies in the index" className="relative border-y border-line bg-surface/40 py-5">
        {[0, 1].map((row) => (
          <div key={row} className="flex overflow-clip [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
            <div className="flex shrink-0 gap-3 py-1.5" style={{ animation: `marquee ${70 + row * 15}s linear infinite ${row ? "reverse" : ""}` }}>
              {[...data.titles.slice(row * 24, row * 24 + 24), ...data.titles.slice(row * 24, row * 24 + 24)].map((t, i) => (
                <span key={i} className="whitespace-nowrap rounded-md border border-line px-3.5 py-1.5 text-xs text-muted">{t}</span>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* WHY */}
      <section className="mx-auto max-w-6xl px-6 py-28">
        <Reveal>
          <p className="text-sm font-medium text-muted">The problem</p>
          <h2 className="mt-3 max-w-3xl font-display text-4xl font-semibold tracking-tight md:text-5xl">Denials are cheap to send and expensive to answer.</h2>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {[
            { icon: ScanSearch, title: "The rule is somewhere", body: "Coverage criteria live in hundreds of NCDs and LCDs, often duplicated across contractors with small differences. Finding the right paragraph is the slow part." },
            { icon: BookOpenCheck, title: "Generic letters lose", body: "A letter that says 'medically necessary' without quoting the criteria gives the reviewer nothing to check. Chat assistants happily invent criteria that sound right." },
            { icon: ShieldCheck, title: "So every sentence is checked", body: "CoverProof keeps a sentence only when its numbers, negations and wording match the exact policy text it cites. You can see why anything was dropped." },
          ].map((c, i) => (
            <Reveal key={c.title} delay={i * 0.1}>
              <div className="card h-full p-6">
                <c.icon className="h-6 w-6 text-signal" />
                <p className="mt-5 font-display text-xl font-semibold">{c.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{c.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <Pipeline />

      {/* RESULTS */}
      <section id="results" className="relative mx-auto max-w-6xl px-6 py-28">
        <Reveal>
          <p className="text-sm font-medium text-muted">Measured on held-out queries</p>
          <h2 className="mt-3 max-w-3xl font-display text-4xl font-semibold tracking-tight md:text-5xl">Keyword and embedding search together beat either one alone.</h2>
          <p className="mt-4 max-w-2xl text-muted">
            {R.code_grounded.n} denial scenarios built from CMS&apos;s own code-to-policy links, and {R.passage_questions.n} questions written by a local model about specific passages. Nothing was tuned on these sets. The cross-encoder reranker helps on plain-language questions and hurts on code-heavy denial descriptions, so the agent reranks with a plain question it writes itself.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          {(["code_grounded", "passage_questions"] as const).map((k, si) => (
            <Reveal key={k} delay={si * 0.1} className="card p-6">
              <p className="text-sm text-faint">{k === "code_grounded" ? "Code-grounded denials" : "Passage questions"} · MRR@10</p>
              <div className="mt-5 space-y-4">
                {(["bm25", "dense", "hybrid", "hybrid+rerank"] as const).map((m, i, all) => {
                  const v = R[k][m].mrr;
                  const best = v === Math.max(...all.map((x) => R[k][x].mrr));
                  return (
                    <div key={m}>
                      <div className="mb-1.5 flex justify-between text-sm">
                        <span className={best ? "text-signal" : "text-muted"}>{m}</span>
                        <span className="font-mono">{v.toFixed(3)}</span>
                      </div>
                      <div className="h-2.5 overflow-clip rounded-full bg-line">
                        <motion.div initial={{ width: 0 }} whileInView={{ width: `${v * 100}%` }} viewport={{ once: true }} transition={{ duration: 1.2, delay: i * 0.12, ease: [0.16, 1, 0.3, 1] }} className={clsx("h-full rounded-full", best ? "bg-signal" : "bg-faint")} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-5 text-xs text-faint">
                Recall@10: BM25 {pct(R[k].bm25.r10)}% · dense {pct(R[k].dense.r10)}% · hybrid + rerank {pct(R[k]["hybrid+rerank"].r10)}%
              </p>
            </Reveal>
          ))}
        </div>
        {CHECK && (
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            {[
              ["Verbatim policy sentences accepted", CHECK.verbatim?.accepted, "signal"],
              ["Claims cited to the wrong policy rejected", CHECK.wrong_span ? 1 - CHECK.wrong_span.accepted : null, "violet"],
              ["Claims with a changed number rejected", CHECK.number_swap ? 1 - CHECK.number_swap.accepted : null, "amber"],
            ].map(([label, v, tone], i) => (
              <Reveal key={label as string} delay={i * 0.08} className="card p-6">
                <p className={clsx("font-display text-5xl font-semibold", { signal: "text-signal", violet: "text-violet", amber: "text-amber" }[tone as string])}>
                  <AnimatedNumber value={pct(v as number)} decimals={1} suffix="%" />
                </p>
                <p className="mt-2 text-sm text-muted">{label}</p>
                <p className="mt-1 text-xs text-faint">citation checker, held-out test pairs</p>
              </Reveal>
            ))}
          </div>
        )}
        {LETTERS && (
          <p className="mt-6 text-sm text-muted">
            In end-to-end letters drafted by llama3.2, {pct(LETTERS["hybrid+rerank"]?.letters_citing_relevant as number)}% of letters built on hybrid + rerank cite a policy CMS links to the claim&apos;s codes, against {pct(LETTERS["bm25"]?.letters_citing_relevant as number)}% with BM25 and {pct(LETTERS["dense"]?.letters_citing_relevant as number)}% with dense retrieval.{" "}
            <Link href="/signup" className="text-violet underline-offset-4 hover:underline">Full report in the app</Link>
          </p>
        )}
      </section>

      {/* LETTER */}
      {data.sample && (
        <section id="letter" className="relative mx-auto max-w-6xl px-6 pb-28">
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <Reveal>
              <p className="text-sm font-medium text-muted">A real draft</p>
              <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight">What survives the checker, and what doesn&apos;t.</h2>
              <p className="mt-4 text-muted">
                What survived a llama3.2 draft for evaluation case {data.sample.case}, after one repair round, and a sentence the checker dropped, with its reason. Nothing here was edited by hand.
              </p>
            </Reveal>
            <div>
              <div className="paper rounded-lg p-7">
                {data.sample.kept.map((s: { text: string; cites: string[] }, i: number) => (
                  <motion.p key={i} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.25 }} className="mb-2 text-[15px] leading-7">
                    {s.text}{" "}
                    {s.cites.map((c) => (
                      <span key={c} className="mr-1 inline-grid h-4 place-items-center rounded bg-line-strong px-1 align-text-top font-sans text-[10px] font-bold text-white">{c}</span>
                    ))}
                  </motion.p>
                ))}
                {data.sample.rejected.map((s: { text: string; reasons: string[] }, i: number) => (
                  <motion.p key={`r${i}`} initial={{ opacity: 0 }} whileInView={{ opacity: 1, x: [0, -5, 5, 0] }} viewport={{ once: true }} transition={{ delay: 1.2 }} className="mt-3 border-t border-paper-ink/15 pt-3 text-[14px] leading-6 text-paper-ink/55">
                    <span className="line-through decoration-ember">{s.text}</span>
                    <span className="mt-1 block font-sans text-[11px] text-ember">dropped: {s.reasons.join("; ")}</span>
                  </motion.p>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      <Pricing />

      {/* STACK + CTA */}
      <section className="relative border-t border-line">
        <div className="relative mx-auto max-w-6xl px-6 py-24 text-center">
          <div className="mx-auto mb-10 flex max-w-3xl flex-wrap justify-center gap-2">
            {[
              [Cpu, "bge-small + MiniLM on ONNX Runtime"],
              [Lock, "Local llama3.2 only"],
              [ShieldCheck, "Identifiers redacted"],
              [BookOpenCheck, "CMS public-domain policy text"],
            ].map(([Icon, t]) => {
              const I = Icon as typeof Cpu;
              return (
                <span key={t as string} className="flex items-center gap-2 rounded-md border border-line bg-surface/80 px-3.5 py-1.5 text-xs text-muted">
                  <I className="h-3.5 w-3.5 text-violet" /> {t as string}
                </span>
              );
            })}
          </div>
          <h2 className="font-display text-5xl font-semibold tracking-tight md:text-6xl">
            Answer the next denial with the rule.
          </h2>
          <div className="mt-10 flex justify-center gap-3">
              <Link href="/check" className="group flex items-center gap-2 rounded-lg bg-signal px-6 py-4 font-medium text-on-accent">
                Run a pre-bill check <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
            <a href={REPO} className="flex items-center gap-2 rounded-lg border border-line px-6 py-4 text-muted hover:text-fg">
              <Code2 className="h-4 w-4" /> Source
            </a>
          </div>
        </div>
      </section>
      <footer className="border-t border-line px-6 py-8 text-center text-xs leading-relaxed text-faint">
        Policy text: CMS Medicare Coverage Database exports (public domain). Not legal, medical or billing advice; a person reviews every letter before it is sent. Code: MIT.
      </footer>
    </div>
  );
}
