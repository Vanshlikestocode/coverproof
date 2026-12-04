"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  CircleSlash,
  ClipboardCopy,
  Download,
  ExternalLink,
  FileCheck2,
  Loader2,
  PencilLine,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import clsx from "clsx";
import { api, ApiError, type CaseDetail, type CaseStatus, type Mode, type Source, type Verdict } from "@/lib/api";
import { ErrorState, useApi } from "../AppShell";
import { AnimatedNumber, Reveal } from "../motion";
import { AgentRun } from "./AgentRun";

const FLOW: CaseStatus[] = ["draft", "ready", "submitted", "won", "lost"];

/** Reference numbers in the letter follow the first appearance of each policy source among kept sentences. */
function referenceOrder(c: CaseDetail): string[] {
  const order: string[] = [];
  for (const s of c.result?.sentences ?? []) if (s.supported) for (const id of s.cites) if (id.startsWith("P") && !order.includes(id)) order.push(id);
  return order;
}

function highlight(text: string, marks: string[]) {
  const needles = marks.map((m) => m.replace(/^[-\s]+/, "").trim()).filter((m) => m.length > 12);
  if (!needles.length) return text;
  const parts: React.ReactNode[] = [];
  let rest = text;
  let key = 0;
  while (rest) {
    const hits = needles.map((n) => [rest.indexOf(n), n] as const).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0]);
    if (!hits.length) {
      parts.push(rest);
      break;
    }
    const [i, n] = hits[0];
    parts.push(rest.slice(0, i));
    parts.push(
      <motion.mark key={key++} initial={{ backgroundColor: "rgba(168,132,98,0)" }} animate={{ backgroundColor: "rgba(168,132,98,0.28)" }} className="rounded px-0.5 text-fg">
        {n}
      </motion.mark>,
    );
    rest = rest.slice(i + n.length);
  }
  return parts;
}

/** `demo`: a result from the public no-account endpoint. Shown read-only: no saving, editing, redrafting or checks. */
export function CaseView({ demo }: { demo?: CaseDetail } = {}) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const fetched = useApi<CaseDetail>(demo ? null : `/api/cases/${id}`);
  const { error, reload, setData } = fetched;
  const c = demo ?? fetched.data;
  const [active, setActive] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("hybrid+rerank");

  const order = useMemo(() => (c ? referenceOrder(c) : []), [c]);
  const evidence = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const s of c?.result?.sentences ?? []) if (s.supported) for (const [k, v] of Object.entries(s.evidence)) (out[k] ??= []).push(v);
    return out;
  }, [c]);

  if (error) return <ErrorState message={error} retry={reload} />;
  if (!c) return <div className="space-y-4"><div className="skeleton h-12 w-2/3" /><div className="skeleton h-[480px]" /></div>;
  const r = c.result;

  async function patch(body: object, msg?: string) {
    setBusy("patch");
    try {
      setData(await api<CaseDetail>(`/api/cases/${id}`, { method: "PATCH", body: JSON.stringify(body) }));
      if (msg) setNotice(msg);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(null);
    }
  }

  async function redraft() {
    setBusy("redraft");
    try {
      setData(await api<CaseDetail>(`/api/cases/${id}/redraft?mode=${encodeURIComponent(mode)}`, { method: "POST" }));
      setNotice(`Redrafted with ${mode}`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Redraft failed");
    } finally {
      setBusy(null);
    }
  }

  const letter = c.letter ?? "";
  const download = () => {
    const url = URL.createObjectURL(new Blob([letter], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `appeal-${c.id}.txt` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      {!demo && (
        <Link href="/app" className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> All appeals
        </Link>
      )}
      <div className="mb-6 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-[20rem]">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-faint">
            {demo ? "Demo, not saved" : `Case #${c.id}`} · {c.payer}
            {c.state ? ` · ${c.state}` : ""}
          </p>
          <h1 className="mt-2 font-display text-3xl font-medium md:text-4xl">{c.title}</h1>
          <p className="mt-2 text-sm text-muted">
            {c.service} {c.service_code && <span className="font-mono text-violet">{c.service_code}</span>} · {c.diagnosis}{" "}
            {c.diagnosis_code && <span className="font-mono text-violet">{c.diagnosis_code}</span>} · denial{" "}
            <span className="font-mono text-ember">{c.denial_code ?? "n/a"}</span>
          </p>
        </div>
        {!demo && <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-surface p-1" role="group" aria-label="Case status">
          {FLOW.map((s) => (
            <button key={s} onClick={() => patch({ status: s }, `Marked ${s}`)} aria-pressed={c.status === s} className="relative rounded-lg px-3 py-1.5 text-xs">
              {c.status === s && <motion.span layoutId="status-pill" className="absolute inset-0 rounded-lg bg-raised ring-1 ring-line" transition={{ type: "spring", stiffness: 420, damping: 30 }} />}
              <span className={clsx("relative", c.status === s ? "text-fg" : "text-faint")}>{s}</span>
            </button>
          ))}
        </div>}
      </div>

      {r && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Sentences drafted", r.stats.drafted, ""],
            ["Supported first pass", r.stats.support_rate_first_pass == null ? null : r.stats.support_rate_first_pass * 100, "%"],
            ["In the letter", r.stats.kept, ""],
            ["Rejected", r.stats.rejected, ""],
            ["Seconds", r.stats.seconds, "s"],
          ].map(([label, v, suf], i) => (
            <Reveal key={label as string} delay={i * 0.06} className="card p-4">
              <p className="text-xs text-faint">{label}</p>
              <p className="mt-1 font-display text-2xl font-semibold">
                <AnimatedNumber value={v as number | null} decimals={suf === "s" ? 1 : 0} suffix={suf as string} />
              </p>
            </Reveal>
          ))}
        </div>
      )}

      {r && <Trace c={c} />}

      <AnimatePresence>
        {notice && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onAnimationComplete={() => setTimeout(() => setNotice(null), 2600)} className="mb-4 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-muted" role="status">
            {notice}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section aria-label="Appeal letter">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-medium">Letter</h2>
            {c.edited && <span className="rounded bg-amber/15 px-2 py-0.5 text-xs text-amber">edited</span>}
            <span className="rounded bg-raised px-2 py-0.5 font-mono text-xs text-muted">{r?.drafter}</span>
            <div className="ml-auto flex gap-1">
              {demo ? null : !editing ? (
                <IconButton label="Edit letter" onClick={() => { setDraftText(letter); setEditing(true); }} icon={PencilLine} />
              ) : (
                <>
                  <IconButton label="Save letter" onClick={async () => { await patch({ letter: draftText }, "Letter saved"); setEditing(false); }} icon={Check} />
                  <IconButton label="Cancel edit" onClick={() => setEditing(false)} icon={X} />
                </>
              )}
              <IconButton label="Copy letter" onClick={() => navigator.clipboard.writeText(letter).then(() => setNotice("Copied to clipboard"))} icon={ClipboardCopy} />
              <IconButton label="Download letter" onClick={download} icon={Download} />
            </div>
          </div>
          <motion.div initial={{ opacity: 0, rotateX: 8, y: 30 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} style={{ transformPerspective: 1200 }} className="paper relative overflow-clip rounded-lg border border-line-strong p-7 md:p-9">
            {r && r.stats.kept > 0 && !editing && (
              <motion.div initial={{ scale: 2.4, opacity: 0, rotate: -24 }} animate={{ scale: 1, opacity: 1, rotate: -12 }} transition={{ delay: 0.6, type: "spring", stiffness: 300, damping: 16 }} className="pointer-events-none absolute right-6 top-6 rounded-md border-2 border-line-strong px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-widest text-line-strong">
                every claim cited
              </motion.div>
            )}
            {editing ? (
              <textarea aria-label="Letter text" value={draftText} onChange={(e) => setDraftText(e.target.value)} maxLength={20000} className="h-[560px] w-full resize-y bg-transparent text-[15px] leading-8 outline-none" />
            ) : (
              <div className="whitespace-pre-wrap text-[15.5px] leading-8">
                {letter.split(/(\[\d+\])/).map((part, i) => {
                  const m = part.match(/^\[(\d+)\]$/);
                  if (!m) return <Fragment key={i}>{part}</Fragment>;
                  const sid = order[Number(m[1]) - 1];
                  return (
                    <button
                      key={i}
                      onMouseEnter={() => setActive(sid)}
                      onFocus={() => setActive(sid)}
                      onClick={() => document.getElementById(`src-${sid}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                      className={clsx("mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded-md px-1 align-text-top font-sans text-[11px] font-semibold transition-colors", active === sid ? "bg-signal text-on-accent" : "bg-signal/15 text-signal")}
                      aria-label={`Citation ${m[1]}: source ${sid}`}
                    >
                      {m[1]}
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>

          {r && <Sentences c={c} />}
          {r && !demo && <CheckBox caseId={c.id} sources={r.sources} />}

          {!demo && <div className="card mt-6 flex flex-wrap items-center gap-3 p-4">
            <RefreshCw className="h-4 w-4 text-violet" />
            <span className="text-sm">Redraft with</span>
            <select aria-label="Retrieval mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)} className="rounded-lg border border-line bg-ink px-2 py-1.5 text-sm">
              {["hybrid+rerank", "hybrid", "bm25+rerank", "dense+rerank", "bm25", "dense"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <button onClick={redraft} disabled={!!busy} className="rounded-md border border-line-strong px-3 py-1.5 text-sm text-fg hover:border-signal disabled:opacity-50">
              {busy === "redraft" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Redraft"}
            </button>
            <button
              onClick={async () => {
                if (!confirm("Delete this appeal? This cannot be undone.")) return;
                await api(`/api/cases/${c.id}`, { method: "DELETE" });
                router.push("/app");
              }}
              className="ml-auto flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-faint hover:bg-ember/10 hover:text-ember"
            >
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>}
        </section>

        <section aria-label="Sources" className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto lg:pr-1">
          <h2 className="mb-3 font-display text-xl font-medium">Sources</h2>
          <div className="space-y-3">
            {(r?.sources ?? []).map((s, i) => (
              <SourceCard key={s.id} s={s} i={i} active={active === s.id} refNo={order.indexOf(s.id) + 1} marks={evidence[s.id] ?? []} onHover={() => setActive(s.id)} />
            ))}
          </div>
        </section>
      </div>
      <AnimatePresence>{busy === "redraft" && <AgentRun llm={(r?.drafter ?? "").startsWith("llm")} />}</AnimatePresence>
    </div>
  );
}

function IconButton({ label, onClick, icon: Icon }: { label: string; onClick: () => void; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.9 }} onClick={onClick} aria-label={label} title={label} className="rounded-lg border border-line bg-surface p-2 text-muted hover:text-fg">
      <Icon className="h-4 w-4" />
    </motion.button>
  );
}

function Trace({ c }: { c: CaseDetail }) {
  const steps = c.result?.trace ?? [];
  return (
    <div className="card mb-6 overflow-x-auto p-4">
      <ol className="flex min-w-max items-stretch gap-2" aria-label="Agent trace">
        {steps.map((s, i) => (
          <motion.li key={s.step} initial={{ opacity: 0, y: 10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.1 + i * 0.09, type: "spring", stiffness: 300, damping: 24 }} className="flex items-center gap-2">
            <div className="w-44 rounded-lg border border-line bg-ink/60 px-3 py-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-wider text-violet">{s.step}</span>
                <span className="font-mono text-[11px] text-faint">{s.ms} ms</span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted">{s.detail}</p>
            </div>
            {i < steps.length - 1 && (
              <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.2 + i * 0.09 }} className="h-px w-4 origin-left bg-line-strong" />
            )}
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

function SourceCard({ s, i, active, refNo, marks, onHover }: { s: Source; i: number; active: boolean; refNo: number; marks: string[]; onHover: () => void }) {
  const [open, setOpen] = useState(false);
  const policy = s.kind === "policy";
  return (
    <motion.article
      id={`src-${s.id}`}
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0, scale: active ? 1.015 : 1 }}
      transition={{ delay: i * 0.04, type: "spring", stiffness: 260, damping: 26 }}
      onMouseEnter={onHover}
      className={clsx("card relative overflow-clip p-4 transition-colors", active && "border-signal")}
    >
      {active && <motion.span layoutId="src-rule" className="absolute inset-y-0 left-0 w-0.5 bg-signal" />}
      <div className="flex flex-wrap items-center gap-2">
        <span className={clsx("rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold", policy ? "bg-raised text-fg" : "border border-line text-muted")}>{s.id}</span>
        {policy ? (
          <>
            <span className="rounded-md bg-raised px-1.5 py-0.5 font-mono text-[11px] text-fg">{s.doc_key}</span>
            {refNo > 0 && <span className="rounded-sm border border-signal px-1.5 py-0.5 text-[11px] text-signal">cited as [{refNo}]</span>}
            <a href={s.url} target="_blank" rel="noreferrer noopener" className="ml-auto text-faint hover:text-fg" aria-label={`Open ${s.doc_key} on cms.gov`}>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </>
        ) : (
          <span className="text-xs text-faint">from the case</span>
        )}
      </div>
      {policy && (
        <>
          <p className="mt-2 text-sm font-medium leading-snug">{s.title}</p>
          <p className="text-xs text-faint">{s.section}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10.5px] text-faint">
            <span className="rounded bg-ink/60 px-1.5 py-0.5">bm25 #{s.bm25_rank ?? "–"}</span>
            <span className="rounded bg-ink/60 px-1.5 py-0.5">dense #{s.dense_rank ?? "–"}</span>
            {s.rerank != null && <span className="rounded bg-ink/60 px-1.5 py-0.5">rerank {s.rerank.toFixed(2)}</span>}
          </div>
        </>
      )}
      <p className={clsx("mt-2.5 whitespace-pre-line text-[13px] leading-relaxed text-muted", policy && !open && "line-clamp-6")}>{highlight(s.text, marks)}</p>
      {policy && (
        <button onClick={() => setOpen((o) => !o)} className="mt-1.5 text-xs text-violet hover:text-fg">
          {open ? "Show less" : "Show full span"}
        </button>
      )}
    </motion.article>
  );
}

function Sentences({ c }: { c: CaseDetail }) {
  const list = c.result?.sentences ?? [];
  return (
    <div className="card mt-6 p-5">
      <div className="mb-4 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-signal" />
        <h3 className="font-medium">Citation check</h3>
        <span className="ml-auto text-xs text-faint">every sentence must be supported by what it cites</span>
      </div>
      <ul className="space-y-2.5">
        {list.map((s, i) => (
          <motion.li
            key={i}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0, ...(s.supported ? {} : { rotate: [0, -0.6, 0.6, 0] }) }}
            transition={{ delay: 0.3 + i * 0.06 }}
            className={clsx("rounded-lg border p-3 text-sm", s.supported ? "border-line" : "border-ember/40")}
          >
            <div className="flex gap-2.5">
              <span className={clsx("mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-sm", s.supported ? "bg-signal text-on-accent" : "border border-ember text-ember")}>
                {s.supported ? <Check className="h-3 w-3" /> : <CircleSlash className="h-3 w-3" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={clsx(!s.supported && "text-muted line-through decoration-ember/60")}>{s.text}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {s.cites.map((x) => (
                    <span key={x} className="rounded bg-raised px-1.5 py-0.5 font-mono text-muted">{x}</span>
                  ))}
                  <span className="text-faint">lexical {(s.lexical * 100).toFixed(0)}%</span>
                  {s.semantic != null && <span className="text-faint">· semantic {(s.semantic * 100).toFixed(0)}%</span>}
                  {s.repaired && (
                    <span className="flex items-center gap-1 rounded bg-amber/15 px-1.5 py-0.5 text-amber">
                      <Wrench className="h-3 w-3" /> repaired
                    </span>
                  )}
                  {!s.supported && <span className="text-ember">{s.reasons.join("; ")}</span>}
                </div>
              </div>
            </div>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

function CheckBox({ caseId, sources }: { caseId: number; sources: Source[] }) {
  const [text, setText] = useState("");
  const [cites, setCites] = useState<string[]>([]);
  const [v, setV] = useState<Verdict | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const textErr = text && text.trim().length < 3 ? "Write a full sentence" : text.length > 600 ? "Keep it under 600 characters" : null;
  const citeErr = text && !cites.length ? "Pick at least one source it relies on" : null;

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || textErr || citeErr) return;
    setBusy(true);
    setErr(null);
    try {
      setV(await api<Verdict>(`/api/cases/${caseId}/check`, { method: "POST", body: JSON.stringify({ text, cites }) }));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "Check failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={run} className="card mt-6 p-5" noValidate>
      <div className="mb-3 flex items-center gap-2">
        <FileCheck2 className="h-4 w-4 text-violet" />
        <h3 className="font-medium">Add your own sentence</h3>
        <span className="ml-auto text-xs text-faint">checked with the same gates</span>
      </div>
      <textarea aria-label="Sentence to check" value={text} onChange={(e) => { setText(e.target.value); setV(null); }} rows={2} maxLength={620} placeholder="The policy covers the device when the AHI is at least 15 events per hour." className={clsx("field resize-y", textErr && "border-ember/60")} />
      {textErr && <p className="mt-1 text-xs text-ember">{textErr}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Sources this sentence cites">
        {sources.map((s) => (
          <button type="button" key={s.id} aria-pressed={cites.includes(s.id)} onClick={() => { setCites((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id])); setV(null); }} className={clsx("rounded-md px-2 py-1 font-mono text-xs transition-colors", cites.includes(s.id) ? "bg-signal text-on-accent" : "bg-raised text-muted hover:text-fg")}>
            {s.id}
          </button>
        ))}
      </div>
      {citeErr && <p className="mt-1 text-xs text-amber">{citeErr}</p>}
      <div className="mt-3 flex items-center gap-3">
        <button disabled={busy || !text.trim() || !!textErr || !!citeErr} className="rounded-md bg-signal px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check sentence"}
        </button>
        <AnimatePresence mode="popLayout">
          {v && (
            <motion.p key={String(v.supported)} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1, x: v.supported ? 0 : [0, -5, 5, 0] }} className={clsx("text-sm", v.supported ? "text-signal" : "text-ember")} role="status">
              {v.supported ? "Supported by the cited source" : `Rejected: ${v.reasons.join("; ")}`}
            </motion.p>
          )}
          {err && <p className="text-sm text-ember">{err}</p>}
        </AnimatePresence>
      </div>
    </form>
  );
}
