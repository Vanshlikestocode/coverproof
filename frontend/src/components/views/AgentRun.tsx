"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import clsx from "clsx";

/** Full-screen overlay while the agent works. Steps advance on a rough clock (the request is one call);
 *  the real per-step timings are shown on the case page afterwards. */
export function AgentRun({ llm }: { llm: boolean }) {
  const steps = [
    "Redacting identifiers",
    "Planning retrieval queries",
    "BM25 + dense search over the policy index",
    "Cross-encoder rerank",
    llm ? "Drafting with the local LLM" : "Quoting the strongest policy sentences",
    "Checking every citation",
    ...(llm ? ["Repairing rejected sentences"] : []),
    "Assembling the letter",
  ];
  const [at, setAt] = useState(0);
  useEffect(() => {
    const per = llm ? 2600 : 450;
    const t = setInterval(() => setAt((a) => Math.min(a + 1, steps.length - 1)), per);
    return () => clearInterval(t);
  }, [llm, steps.length]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center bg-ink/90 px-6" role="status" aria-live="polite">
      <motion.div initial={{ scale: 0.92, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 24 }} className="card w-full max-w-md border-line-strong p-7">
        <div className="mb-1 flex items-baseline justify-between">
          <p className="font-display text-xl font-medium">Drafting your appeal</p>
          <span className="font-mono text-xs text-faint">
            step {at + 1}/{steps.length}
          </span>
        </div>
        <div className="mt-3 h-1 overflow-clip rounded-sm bg-line">
          <motion.div className="h-full bg-signal" animate={{ width: `${((at + 1) / steps.length) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
        </div>
        <p className="mt-2 text-xs text-faint">{llm ? "Local LLM drafts take 10 to 40 seconds" : "Usually a few seconds"}</p>
        <ul className="mt-6 space-y-2.5">
          {steps.map((s, i) => (
            <motion.li key={s} initial={{ opacity: 0, x: -10 }} animate={{ opacity: i <= at ? 1 : 0.35, x: 0 }} transition={{ delay: i * 0.05 }} className="flex items-center gap-3 text-sm">
              <span className={clsx("grid h-5 w-5 flex-none place-items-center rounded-sm", i < at ? "bg-signal text-on-accent" : i === at ? "border border-signal text-signal" : "border border-line")}>
                {i < at ? <Check className="h-3 w-3" /> : i === at ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
              </span>
              <span className={i === at ? "text-fg" : "text-muted"}>{s}</span>
            </motion.li>
          ))}
        </ul>
      </motion.div>
    </motion.div>
  );
}
