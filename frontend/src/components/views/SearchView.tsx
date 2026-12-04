"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ExternalLink, Loader2, Search } from "lucide-react";
import clsx from "clsx";
import { api, type Mode, type SearchHit } from "@/lib/api";
import { stateError, STATES } from "@/lib/validation";
import { PageHeader } from "../AppShell";

const COLUMNS: { mode: Mode; label: string; note: string }[] = [
  { mode: "bm25", label: "BM25", note: "keyword baseline" },
  { mode: "dense", label: "Dense", note: "bge-small embeddings" },
  { mode: "hybrid+rerank", label: "Hybrid + rerank", note: "what CoverProof uses" },
];
const EXAMPLES = [
  "When is a CPAP device covered for obstructive sleep apnea?",
  "documentation required for home oxygen",
  "how often can a screening colonoscopy be repeated",
  "criteria for a power wheelchair",
];

type Result = { mode: Mode; hits: SearchHit[]; ms: number };

export function SearchView() {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const qErr = q && q.trim().length < 3 ? "Type at least 3 characters" : q.length > 300 ? "Keep it under 300 characters" : null;
  const sErr = stateError(state);

  async function run(query: string) {
    if (query.trim().length < 3 || sErr) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await Promise.all(
        COLUMNS.map((c) => api<Result>("/api/search", { method: "POST", body: JSON.stringify({ q: query, mode: c.mode, k: 6, state: state ? state.toUpperCase() : null }) })),
      );
      setResults(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }

  const ids = (results ?? []).map((r) => new Set(r.hits.map((h) => h.span_id)));
  const shared = (id: number) => ids.filter((s) => s.has(id)).length;

  return (
    <div>
      <PageHeader eyebrow="Retrieval lab" title={<>Three retrievers, one query</>} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
        className="card flex flex-wrap items-start gap-3 p-4"
        noValidate
      >
        <div className="min-w-[260px] flex-1">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
            <input aria-label="Search policy text" value={q} onChange={(e) => setQ(e.target.value)} maxLength={320} placeholder="Ask what a policy requires…" className={clsx("field pl-10", qErr && "border-ember/60")} />
          </div>
          {qErr && <p className="mt-1 text-xs text-ember">{qErr}</p>}
        </div>
        <div className="w-28">
          <input aria-label="State filter" value={state} onChange={(e) => setState(e.target.value.toUpperCase())} maxLength={2} list="states-search" placeholder="State" className={clsx("field font-mono uppercase", sErr && "border-ember/60")} />
          <datalist id="states-search">
            {STATES.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {sErr && <p className="mt-1 text-xs text-ember">{sErr}</p>}
        </div>
        <button disabled={busy || !!qErr || !!sErr || q.trim().length < 3} className="flex items-center gap-2 rounded-lg bg-signal px-5 py-3 text-sm font-medium text-on-accent disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Compare
        </button>
        <div className="flex w-full flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              type="button"
              key={ex}
              onClick={() => {
                setQ(ex);
                run(ex);
              }}
              className="rounded-md border border-line px-3 py-1 text-xs text-muted hover:border-line-strong hover:text-fg"
            >
              {ex}
            </button>
          ))}
        </div>
      </form>
      {err && <p className="mt-4 text-sm text-ember" role="alert">{err}</p>}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col, ci) => {
          const r = results?.find((x) => x.mode === col.mode);
          return (
            <section key={col.mode} aria-label={col.label} className={clsx("rounded-lg border p-3", col.mode === "hybrid+rerank" ? "border-signal bg-surface" : "border-line bg-surface")}>
              <div className="mb-3 flex items-baseline justify-between px-1">
                <h2 className="font-display text-lg font-semibold">{col.label}</h2>
                <span className="text-xs text-faint">{r ? `${r.ms} ms` : col.note}</span>
              </div>
              <div className="space-y-2">
                <AnimatePresence mode="popLayout">
                  {busy && !r
                    ? [0, 1, 2].map((i) => <div key={`sk-${i}`} className="skeleton h-24" />)
                    : r?.hits.map((h, i) => (
                        <motion.article
                          key={`${col.mode}-${h.span_id}`}
                          layout
                          initial={{ opacity: 0, y: 20, rotateX: -20 }}
                          animate={{ opacity: hover == null || hover === h.span_id ? 1 : 0.35, y: 0, rotateX: 0 }}
                          transition={{ delay: ci * 0.08 + i * 0.05, type: "spring", stiffness: 260, damping: 24 }}
                          onMouseEnter={() => setHover(h.span_id)}
                          onMouseLeave={() => setHover(null)}
                                                    className={clsx("rounded-md border border-l-4 bg-ink p-3", hover === h.span_id ? "border-signal" : shared(h.span_id) > 1 ? "border-line border-l-line-strong" : "border-line")}
                        >
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="font-mono text-faint">#{i + 1}</span>
                            <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-fg">{h.doc_key}</span>
                            {shared(h.span_id) > 1 && <span className="text-faint">in {shared(h.span_id)} lists</span>}
                            <a href={h.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${h.doc_key}`} className="ml-auto text-faint hover:text-fg">
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                          <p className="mt-1.5 text-sm font-medium leading-snug">{h.title}</p>
                          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted">{h.text}</p>
                        </motion.article>
                      ))}
                </AnimatePresence>
                {!results && !busy && <p className="px-1 py-10 text-center text-xs text-faint">Results appear here</p>}
                {r && !r.hits.length && <p className="px-1 py-10 text-center text-xs text-faint">No matches</p>}
              </div>
            </section>
          );
        })}
      </div>
      {results && <p className="mt-4 text-xs text-faint">A thick left rule marks a span that more than one retriever found. Hover a card to trace it across columns.</p>}
    </div>
  );
}
