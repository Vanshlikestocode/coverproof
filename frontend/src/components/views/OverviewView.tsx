"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useState } from "react";
import { ArrowUpRight, FilePlus2, Gavel, Library, ShieldCheck, Trophy } from "lucide-react";
import clsx from "clsx";
import type { CaseStatus, CaseSummary, Overview } from "@/lib/api";
import { ErrorState, PageHeader, StatusBadge, useApi } from "../AppShell";
import { AnimatedNumber, Reveal } from "../motion";

const FILTERS: ("all" | CaseStatus)[] = ["all", "draft", "ready", "submitted", "won", "lost"];

export function OverviewView() {
  const { data: ov } = useApi<Overview>("/api/overview");
  const { data: cases, error, reload, loading } = useApi<CaseSummary[]>("/api/cases");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const shown = (cases ?? []).filter((c) => filter === "all" || c.status === filter);

  const tiles = [
    { label: "Appeals", value: ov?.cases, icon: Gavel, suffix: "", decimals: 0 },
    { label: "Supported on first pass", value: ov?.first_pass_support == null ? null : ov.first_pass_support * 100, icon: ShieldCheck, suffix: "%", decimals: 0 },
    { label: "Policies cited", value: ov?.policies_cited, icon: Library, suffix: "", decimals: 0 },
    { label: "Measured overturn rate", value: ov?.overturn_rate == null ? null : ov.overturn_rate * 100, icon: Trophy, suffix: "%", decimals: 0 },
  ];

  return (
    <div>
      <PageHeader eyebrow="Workspace" title={<>Your appeals</>}>
                  <Link href="/app/new" className="flex items-center gap-2 rounded-lg bg-signal px-4 py-2.5 text-sm font-medium text-on-accent">
            <FilePlus2 className="h-4 w-4" /> New appeal
          </Link>
              </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <Reveal key={t.label} delay={i * 0.07}>
            <div className="card h-full p-5">
              <t.icon className="h-5 w-5 text-violet" />
              <p className="mt-4 font-display text-3xl font-medium">
                <AnimatedNumber value={t.value ?? (ov ? null : undefined)} suffix={t.suffix} decimals={t.decimals} />
              </p>
              <p className="mt-1 text-xs text-faint">{t.label}</p>
            </div>
          </Reveal>
        ))}
      </div>
      {ov && ov.overturn_rate == null && <p className="mt-3 text-xs text-faint">The overturn rate appears once you mark appeals as won or lost.</p>}

      <div className="mt-10 mb-4 flex flex-wrap items-center gap-1">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className="relative rounded-md px-3.5 py-1.5 text-sm">
            {filter === f && <motion.span layoutId="filter-pill" className="absolute inset-0 rounded-md bg-raised ring-1 ring-line" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
            <span className={clsx("relative", filter === f ? "text-fg" : "text-faint")}>
              {f}
              {f !== "all" && ov?.by_status[f] ? <span className="ml-1.5 text-faint">{ov.by_status[f]}</span> : null}
            </span>
          </button>
        ))}
      </div>

      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-20" />)}</div>
      ) : !cases?.length ? (
        <Reveal className="card grid place-items-center gap-4 px-6 py-16 text-center">
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="grid h-14 w-14 place-items-center rounded-md border border-line-strong">
            <Gavel className="h-6 w-6 text-signal" />
          </motion.div>
          <div>
            <p className="font-display text-2xl font-medium">No appeals yet</p>
            <p className="mt-1 text-sm text-muted">Describe a denied claim and get a letter where every sentence cites Medicare policy.</p>
          </div>
          <Link href="/app/new" className="rounded-lg bg-signal px-4 py-2.5 text-sm font-medium text-on-accent">
            Draft your first appeal
          </Link>
        </Reveal>
      ) : (
        <ul className="space-y-3">
          {shown.map((c, i) => (
            <motion.li key={c.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={`/app/cases/${c.id}`} className="card group flex flex-wrap items-center gap-4 p-4 transition-colors hover:border-line-strong">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={c.status} />
                    <span className="truncate font-medium">{c.title}</span>
                  </div>
                  <p className="mt-1 truncate text-xs text-faint">
                    {c.service_code && <span className="font-mono text-violet">{c.service_code}</span>} {c.diagnosis}
                    {c.diagnosis_code && <span className="font-mono"> · {c.diagnosis_code}</span>} · {new Date(c.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="hidden text-right text-xs sm:block">
                  <p className="font-mono text-fg">
                    {c.stats.kept ?? 0}/{c.stats.drafted ?? 0} kept
                  </p>
                  <p className="text-faint">{c.drafter}</p>
                </div>
                <ArrowUpRight className="h-4 w-4 text-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-fg" />
              </Link>
            </motion.li>
          ))}
          {!shown.length && <p className="py-8 text-center text-sm text-faint">No appeals with status &ldquo;{filter}&rdquo;.</p>}
        </ul>
      )}
    </div>
  );
}
