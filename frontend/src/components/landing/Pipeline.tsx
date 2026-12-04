"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { useRef, useState } from "react";
import { Check, CircleSlash } from "lucide-react";
import clsx from "clsx";

const STEPS = [
  { title: "Redact", body: "Emails, phone numbers, SSNs, Medicare numbers and dates of birth are stripped before anything is stored or prompted." },
  { title: "Retrieve two ways", body: "BM25 catches exact codes and terms; bge-small embeddings catch paraphrase. Reciprocal rank fusion merges both lists." },
  { title: "Rerank", body: "A MiniLM cross-encoder reads each query and span together and reorders the top 30." },
  { title: "Draft with citations", body: "Local llama3.2 writes the body. Every sentence must name the facts and policy spans it relies on." },
  { title: "Check every sentence", body: "Every number must appear in the cited text, a negation needs one in the source, and nearly all of the sentence's words must come from what it cites. Failures get one repair, then are dropped." },
];

export function Pipeline() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const fill = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => setStep(Math.min(STEPS.length - 1, Math.floor(v * STEPS.length))));

  return (
    <section id="how" ref={ref} className="relative" style={{ height: `${STEPS.length * 85}vh` }}>
      <div className="sticky top-0 flex h-screen items-center">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div>
            <p className="text-sm font-medium text-muted">How the agent works</p>
            <h2 className="mt-3 font-display text-4xl font-medium md:text-5xl">From denial to defensible letter</h2>
            <div className="relative mt-10 pl-6">
              <div className="absolute left-0 top-1 h-[calc(100%-8px)] w-px bg-line" />
              <motion.div className="absolute left-0 top-1 h-[calc(100%-8px)] w-px origin-top bg-signal" style={{ scaleY: fill }} />
              <ol className="space-y-6">
                {STEPS.map((s, i) => (
                  <motion.li key={s.title} animate={{ opacity: i === step ? 1 : 0.35, x: i === step ? 6 : 0 }} transition={{ type: "spring", stiffness: 200, damping: 24 }}>
                    <span className={clsx("absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full transition-colors", i <= step ? "bg-signal" : "bg-line")} />
                    <p className="font-mono text-xs text-faint">0{i + 1}</p>
                    <p className="font-display text-xl font-medium">{s.title}</p>
                    <AnimatePresence initial={false}>
                      {i === step && (
                        <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="max-w-sm overflow-clip text-sm leading-relaxed text-muted">
                          {s.body}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </motion.li>
                ))}
              </ol>
            </div>
          </div>
          <div className="card relative grid min-h-[420px] place-items-center overflow-clip p-6">
            <AnimatePresence mode="wait">
              <motion.div key={step} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -24 }} transition={{ duration: 0.45 }} className="relative w-full">
                {[<Redact key="r" />, <Fuse key="f" />, <Rerank key="k" />, <Draft key="d" />, <CheckStep key="c" />][step]}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}

function Redact() {
  const parts: [string, boolean][] = [
    ["Patient ", false],
    ["MBI 1EG4-TE5-MK73", true],
    [", call ", false],
    ["555-123-4567", true],
    [". Home sleep test: AHI 22 events per hour.", false],
  ];
  return (
    <div className="mx-auto max-w-md rounded-lg border border-line bg-ink/70 p-5 font-mono text-sm leading-7">
      {parts.map(([t, secret], i) =>
        secret ? (
          <span key={i} className="relative inline-block">
            <span className="text-ember">{t}</span>
            <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.5 + i * 0.25, duration: 0.45, ease: [0.7, 0, 0.3, 1] }} className="absolute inset-0 origin-left rounded-sm bg-fg" />
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 + i * 0.25 }} className="absolute inset-0 grid place-items-center text-[10px] font-bold text-on-accent">
              REDACTED
            </motion.span>
          </span>
        ) : (
          <span key={i} className="text-muted">
            {t}
          </span>
        ),
      )}
    </div>
  );
}

const DOCS = ["L33718", "NCD 240.4", "L33611", "L33797", "L35000"];
function Fuse() {
  const bm = [0, 2, 1, 3];
  const de = [1, 0, 4, 2];
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
      {[bm, de].map((list, c) => (
        <div key={c} className={clsx("space-y-2", c === 1 && "order-3")}>
          <p className="text-center font-mono text-[11px] text-faint">{c ? "dense" : "BM25"}</p>
          {list.map((d, i) => (
            <motion.div key={d} initial={{ opacity: 0, x: c ? 30 : -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.1 }} className="rounded-lg border border-line bg-ink/70 px-3 py-2 font-mono text-xs">
              <span className="text-faint">#{i + 1}</span> {DOCS[d]}
            </motion.div>
          ))}
        </div>
      ))}
      <motion.div initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.6, type: "spring" }} className="order-2 grid h-16 w-16 place-items-center rounded-full bg-signal font-mono text-xs font-bold text-on-accent">
        RRF
      </motion.div>
      <p className="order-4 col-span-3 pt-2 text-center font-mono text-[11px] text-faint">reciprocal rank fusion of both rankings (illustrative)</p>
    </div>
  );
}

function Rerank() {
  const [order, setOrder] = useState([2, 0, 3, 1]);
  return (
    <motion.div className="mx-auto max-w-sm space-y-2" onViewportEnter={() => setTimeout(() => setOrder([0, 1, 2, 3]), 700)}>
      {order.map((d) => (
        <motion.div key={d} layout transition={{ type: "spring", stiffness: 260, damping: 22 }} className="flex items-center gap-3 rounded-lg border border-line bg-ink/70 px-3 py-2.5 text-sm">
          <span className="font-mono text-xs text-violet">{DOCS[d]}</span>
          <div className="h-1.5 flex-1 overflow-clip rounded-full bg-line">
            <motion.div layout className="h-full rounded-full bg-signal" style={{ width: `${[94, 81, 47, 22][d]}%` }} />
          </div>
        </motion.div>
      ))}
      <p className="pt-2 text-center font-mono text-[11px] text-faint">cross-encoder relevance (illustrative)</p>
    </motion.div>
  );
}

function Draft() {
  const lines = [
    ["The claim for the CPAP device was denied as not medically necessary", "F1 F2"],
    ["The policy covers CPAP for adults with obstructive sleep apnea after a qualifying sleep test", "P1"],
    ["The home sleep test recorded an AHI of 22 events per hour", "F3"],
  ];
  return (
    <div className="paper mx-auto max-w-md rounded-lg p-5 text-[15px] leading-7">
      {lines.map(([t, c], i) => (
        <motion.p key={i} initial={{ clipPath: "inset(0 100% 0 0)" }} animate={{ clipPath: "inset(0 0% 0 0)" }} transition={{ delay: i * 0.6, duration: 0.6, ease: "linear" }}>
          {t}.{" "}
          {c.split(" ").map((x) => (
            <span key={x} className="mr-1 inline-grid h-4 place-items-center rounded bg-line-strong px-1 align-text-top font-sans text-[10px] font-bold text-white">
              {x}
            </span>
          ))}
        </motion.p>
      ))}
    </div>
  );
}

function CheckStep() {
  const rows = [
    { t: "The policy covers CPAP after a qualifying sleep test", ok: true },
    { t: "The AHI was 22 events per hour", ok: true },
    { t: "The policy requires an AHI of at least 30 events per hour", ok: false, why: "30 not found in cited source" },
    { t: "An evaluation took place before the test", ok: true },
  ];
  return (
    <ul className="mx-auto max-w-md space-y-2">
      {rows.map((r, i) => (
        <motion.li key={i} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: r.ok ? 0 : [0, -6, 6, -3, 0] }} transition={{ delay: i * 0.35 }} className={clsx("flex gap-2.5 rounded-lg border p-2.5 text-sm", r.ok ? "border-signal/25 bg-signal/5" : "border-ember/30 bg-ember/5")}>
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.35 + 0.2, type: "spring", stiffness: 500 }} className={clsx("mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full", r.ok ? "bg-signal text-on-accent" : "bg-ember/20 text-ember")}>
            {r.ok ? <Check className="h-3 w-3" /> : <CircleSlash className="h-3 w-3" />}
          </motion.span>
          <span>
            <span className={clsx(!r.ok && "text-muted line-through decoration-ember")}>{r.t}</span>
            {r.why && <span className="block font-mono text-[11px] text-ember">{r.why}</span>}
          </span>
        </motion.li>
      ))}
    </ul>
  );
}
