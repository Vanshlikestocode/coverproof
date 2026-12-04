"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import clsx from "clsx";

/** Looping story: a claim is denied, policy spans fly in, a cited letter writes itself, the checker approves it. */
const SPANS = [
  { key: "NCD 240.4", text: "The use of CPAP is covered under Medicare when used in adult patients with OSA…" },
  { key: "L33718", text: "AHI or RDI ≥ 15 events per hour with a minimum of 30 events…" },
  { key: "L33718", text: "an in-person clinical evaluation by the treating practitioner prior to the sleep test…" },
];
const LINES = [
  { t: "Medicare covers CPAP for adults with OSA", c: 1 },
  { t: "and requires an AHI of at least 15 events per hour", c: 2 },
  { t: "after an in-person evaluation before the test", c: 3 },
];

export function HeroClaim() {
  const reduce = useReducedMotion();
  // Always start at 0 so server and client HTML match; reduced motion jumps straight to the final state after hydration.
  const [phase, setPhase] = useState(0); // 0 claim, 1 denied, 2 spans, 3 letter, 4 approved
  useEffect(() => {
    if (reduce && phase === 4) return;
    const timings = [1100, 1500, 1700, 2600, 2800];
    const t = setTimeout(() => setPhase((p) => (reduce ? 4 : (p + 1) % 5)), reduce ? 0 : timings[phase]);
    return () => clearTimeout(t);
  }, [phase, reduce]);

  return (
    <div className="relative mx-auto h-[460px] w-full max-w-[520px]" aria-hidden>
      {/* the claim */}
      <motion.div
        className="card absolute left-0 top-6 w-[300px] p-5"
        animate={{ x: phase >= 3 ? -30 : 0, rotate: phase >= 3 ? -6 : -2, scale: phase >= 3 ? 0.86 : 1, opacity: phase >= 3 ? 0.45 : 1 }}
        transition={{ type: "spring", stiffness: 140, damping: 18 }}
      >
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">Claim 4471-B</p>
        <p className="mt-3 text-sm">Positive airway pressure device</p>
        <p className="font-mono text-xs text-violet">E0601 · G47.33</p>
        <div className="mt-4 h-1.5 w-full rounded-full bg-line" />
        <div className="mt-2 h-1.5 w-2/3 rounded-full bg-line" />
        <AnimatePresence>
          {phase >= 1 && (
            <motion.div
              initial={{ scale: 3, opacity: 0, rotate: -30 }}
              animate={{ scale: 1, opacity: 1, rotate: -14, x: [0, -4, 4, 0] }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 18, x: { type: "tween", duration: 0.35, delay: 0.15 } }}
              className="absolute right-4 top-12 rounded-md border-2 border-ember px-2 py-1 font-mono text-sm font-bold uppercase tracking-widest text-ember"
            >
              Denied · CO-50
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* policy spans flying in */}
      {SPANS.map((s, i) => (
        <motion.div
          key={i}
          className="card absolute right-0 w-[250px] p-3"
          style={{ top: 30 + i * 86 }}
          initial={false}
          animate={
            phase === 2
              ? { x: 0, opacity: 1, scale: 1, rotate: [6, -3, 0][i] }
              : phase >= 3
                ? { x: -120, y: 170 - i * 40, opacity: 0, scale: 0.4 }
                : { x: 160, opacity: 0, scale: 0.9, rotate: 8 }
          }
          transition={{ delay: phase === 2 ? i * 0.18 : i * 0.08, type: "spring", stiffness: 160, damping: 18 }}
        >
          <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-[10px] text-violet">{s.key}</span>
          <p className="mt-1.5 text-[11px] leading-snug text-muted">{s.text}</p>
        </motion.div>
      ))}

      {/* the letter */}
      <motion.div
        className="paper absolute bottom-0 right-2 w-[360px] rounded-lg border border-line-strong p-5"
        initial={false}
        animate={phase >= 3 ? { y: 0, opacity: 1, rotate: 1.5 } : { y: 60, opacity: 0, rotate: 6 }}
        transition={{ type: "spring", stiffness: 120, damping: 16 }}
      >
        <p className="font-sans text-[10px] uppercase tracking-[0.2em] text-paper-ink/60">Request for redetermination</p>
        <div className="mt-3 space-y-1.5 text-[13px] leading-snug">
          {LINES.map((l, i) => (
            <motion.p key={i} initial={false} animate={{ opacity: phase >= 3 ? 1 : 0, x: phase >= 3 ? 0 : -8 }} transition={{ delay: phase >= 3 ? 0.35 + i * 0.45 : 0 }}>
              {l.t}
              <motion.span
                initial={false}
                animate={{ scale: phase >= 3 ? [0, 1.4, 1] : 0 }}
                transition={{ delay: phase >= 3 ? 0.6 + i * 0.45 : 0 }}
                className="ml-1 inline-grid h-4 min-w-4 place-items-center rounded bg-line-strong px-1 align-text-top font-sans text-[10px] font-bold text-white"
              >
                {l.c}
              </motion.span>
            </motion.p>
          ))}
        </div>
        <AnimatePresence>
          {phase === 4 && (
            <motion.div
              initial={{ scale: 2.6, opacity: 0, rotate: 20 }}
              animate={{ scale: 1, opacity: 1, rotate: 8 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 16 }}
              className="absolute -right-3 -top-4 rounded-md border-2 border-line-strong bg-paper px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-line-strong"
            >
              3/3 cited · ready
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* progress dots */}
      <div className="absolute -bottom-8 left-1/2 flex -translate-x-1/2 gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <motion.span key={i} animate={{ width: phase === i ? 22 : 6 }} className={clsx("h-1.5 rounded-full", phase === i ? "bg-signal" : "bg-line")} />
        ))}
      </div>
    </div>
  );
}
