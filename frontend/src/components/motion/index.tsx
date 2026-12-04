"use client";

import {
  animate,
  motion,
  useInView,
  useReducedMotion,
  type HTMLMotionProps,
} from "motion/react";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

/** Fades and lifts children in when they scroll into view. */
export function Reveal({ delay = 0, y = 24, className, ...rest }: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
      {...rest}
    />
  );
}

/** Counts up to `value` once visible. Renders an em dash while the value is unknown. */
export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = "",
  className,
}: {
  value: number | null | undefined;
  decimals?: number;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value == null || !inView) return;
    const controls = animate(0, value, { duration: reduce ? 0 : 1.4, ease: [0.16, 1, 0.3, 1], onUpdate: setShown });
    return () => controls.stop();
  }, [value, inView, reduce]);
  return (
    <span ref={ref} className={clsx("tabular-nums", className)}>
      {value == null ? "—" : shown.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix}
    </span>
  );
}

/** Pulsing status dot. */
export function Pulse({ tone = "signal" }: { tone?: "signal" | "ember" | "amber" | "faint" }) {
  const color = { signal: "bg-signal", ember: "bg-ember", amber: "bg-amber", faint: "bg-faint" }[tone];
  return (
    <span className="relative inline-flex h-2 w-2">
      {tone !== "faint" && <span className={clsx("absolute inset-0 rounded-full", color)} style={{ animation: "pulse-ring 1.8s ease-out infinite" }} />}
      <span className={clsx("relative h-2 w-2 rounded-full", color)} />
    </span>
  );
}

/** Splits a headline into words that rise in one after another. */
export function WordsIn({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  return (
    <span className={className}>
      {text.split(" ").map((w, i) => (
        <span key={i} className="inline-block overflow-clip align-bottom pb-[0.08em]">
          <motion.span
            className="inline-block"
            initial={{ y: "110%", rotate: 4 }}
            animate={{ y: 0, rotate: 0 }}
            transition={{ duration: 0.9, delay: delay + i * 0.06, ease: [0.16, 1, 0.3, 1] }}
          >
            {w}&nbsp;
          </motion.span>
        </span>
      ))}
    </span>
  );
}
