"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Check, FileText, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import clsx from "clsx";
import { api, ApiError, type CaseDetail, type Health, type Mode } from "@/lib/api";
import { EMPTY_CASE, SAMPLES, type CaseForm } from "@/lib/samples";
import { carcError, icdError, identifierHint, requiredText, serviceCodeError, stateError, STATES } from "@/lib/validation";
import { PageHeader, useApi } from "../AppShell";
import { AgentRun } from "./AgentRun";
import { CaseView } from "./CaseView";

type Field = keyof Omit<CaseForm, "facts">;
const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "hybrid+rerank", label: "Hybrid + rerank", hint: "BM25 and dense fused, then a cross-encoder reorders" },
  { id: "hybrid", label: "Hybrid", hint: "Reciprocal rank fusion only" },
  { id: "bm25", label: "BM25", hint: "Keyword baseline" },
  { id: "dense", label: "Dense", hint: "Embedding baseline" },
];

function validate(f: CaseForm): Partial<Record<Field | "facts", string>> {
  return {
    service: requiredText(f.service, "denied service") ?? undefined,
    diagnosis: requiredText(f.diagnosis, "diagnosis") ?? undefined,
    service_code: serviceCodeError(f.service_code) ?? undefined,
    diagnosis_code: icdError(f.diagnosis_code) ?? undefined,
    denial_code: carcError(f.denial_code) ?? undefined,
    state: stateError(f.state) ?? undefined,
    denial_reason: f.denial_reason.length > 1000 ? "Keep it under 1,000 characters" : undefined,
    facts: f.facts.some((x) => x.length > 400) ? "Keep each fact under 400 characters" : undefined,
  };
}

/** `demo`: the public no-account page. Drafts through /api/demo/draft and shows the result inline, unsaved. */
export function NewCaseView({ demo = false }: { demo?: boolean } = {}) {
  const router = useRouter();
  const { data: health } = useApi<Health>("/api/health");
  const [form, setForm] = useState<CaseForm>(EMPTY_CASE);
  const [touched, setTouched] = useState<Partial<Record<Field | "facts", boolean>>>({});
  const [server, setServer] = useState<Partial<Record<string, string>>>({});
  const [mode, setMode] = useState<Mode>("hybrid+rerank");
  const [useLlm, setUseLlm] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0);
  const [result, setResult] = useState<CaseDetail | null>(null);
  const errors = validate(form);
  const invalid = Object.values(errors).some(Boolean);
  const llmUp = Boolean(health?.llm.reachable);

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const shown = (f: Field | "facts") => server[f] ?? (touched[f] ? errors[f] : undefined);
  function set(f: Field, v: string) {
    setForm((s) => ({ ...s, [f]: v }));
    setServer((e) => ({ ...e, [f]: undefined, form: undefined }));
  }
  function setFact(i: number, v: string) {
    setForm((s) => ({ ...s, facts: s.facts.map((x, j) => (j === i ? v : x)) }));
    setTouched((t) => ({ ...t, facts: true }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ service: true, diagnosis: true, service_code: true, diagnosis_code: true, denial_code: true, state: true, facts: true, denial_reason: true });
    if (invalid || busy) return;
    setBusy(true);
    setServer({});
    try {
      const body = { ...form, facts: form.facts.filter((x) => x.trim()), mode, use_llm: useLlm && llmUp, state: form.state || null, title: form.title || null };
      if (demo) {
        setResult(await api<CaseDetail>("/api/demo/draft", { method: "POST", body: JSON.stringify(body) }));
        setBusy(false);
        setTimeout(() => document.getElementById("demo-result")?.scrollIntoView({ behavior: "smooth" }), 50);
        return;
      }
      const c = await api<CaseDetail>("/api/cases", { method: "POST", body: JSON.stringify(body) });
      router.push(`/app/cases/${c.id}`);
    } catch (err) {
      setServer(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err instanceof Error ? err.message : "Drafting failed" });
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader eyebrow={demo ? "No account needed. Nothing is saved. Not legal, medical or billing advice." : "New appeal"} title={demo ? "Try it on a denial" : "Describe the denial"} />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className="mr-1 flex items-center gap-1.5 text-sm text-muted">
          Try a sample:
        </span>
        {SAMPLES.map((s) => (
          <motion.button
            key={s.label}
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              setForm(s.form);
              setTouched({});
              setServer({});
              setFlash((n) => n + 1);
            }}
            className="rounded-md border border-line bg-surface px-3.5 py-1.5 text-sm text-fg hover:border-line-strong"
          >
            {s.label}
          </motion.button>
        ))}
        <span className="text-xs text-faint">real codes, synthetic clinical facts</span>
      </div>

      <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <motion.div key={flash} initial={flash ? { opacity: 0.4, scale: 0.99 } : false} animate={{ opacity: 1, scale: 1 }} className="card space-y-5 p-6">
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_160px]">
            <Input label="Denied service" name="service" value={form.service} error={shown("service")} hint={identifierHint(form.service)} placeholder="Positive airway pressure device (CPAP)" onChange={(v) => set("service", v)} onBlur={() => setTouched((t) => ({ ...t, service: true }))} />
            <Input label="HCPCS / CPT" name="service_code" value={form.service_code} error={shown("service_code")} placeholder="E0601" mono maxLength={12} ok={!!form.service_code && !errors.service_code} onChange={(v) => set("service_code", v.toUpperCase())} onBlur={() => setTouched((t) => ({ ...t, service_code: true }))} />
          </div>
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_160px]">
            <Input label="Diagnosis" name="diagnosis" value={form.diagnosis} error={shown("diagnosis")} hint={identifierHint(form.diagnosis)} placeholder="Obstructive sleep apnea (adult)" onChange={(v) => set("diagnosis", v)} onBlur={() => setTouched((t) => ({ ...t, diagnosis: true }))} />
            <Input label="ICD-10-CM" name="diagnosis_code" value={form.diagnosis_code} error={shown("diagnosis_code")} placeholder="G47.33" mono maxLength={12} ok={!!form.diagnosis_code && !errors.diagnosis_code} onChange={(v) => set("diagnosis_code", v.toUpperCase())} onBlur={() => setTouched((t) => ({ ...t, diagnosis_code: true }))} />
          </div>
          <div className="grid gap-5 md:grid-cols-[160px_minmax(0,1fr)_120px]">
            <Input label="Denial code" name="denial_code" value={form.denial_code} error={shown("denial_code")} placeholder="CO-50" mono maxLength={12} ok={!!form.denial_code && !errors.denial_code} onChange={(v) => set("denial_code", v.toUpperCase())} onBlur={() => setTouched((t) => ({ ...t, denial_code: true }))} />
            <Input label="Denial reason (from the notice)" name="denial_reason" value={form.denial_reason} error={shown("denial_reason")} hint={identifierHint(form.denial_reason)} placeholder="Not medically necessary" maxLength={1000} onChange={(v) => set("denial_reason", v)} onBlur={() => setTouched((t) => ({ ...t, denial_reason: true }))} />
            <Input label="State" name="state" value={form.state} error={shown("state")} placeholder="OH" mono maxLength={2} list="states" ok={!!form.state && !errors.state} onChange={(v) => set("state", v.toUpperCase())} onBlur={() => setTouched((t) => ({ ...t, state: true }))} />
            <datalist id="states">
              {STATES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div>
            <div className="mb-2 flex flex-col gap-0.5 min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between">
              <label className="text-sm text-muted">Clinical facts in the record</label>
              <span className="text-xs text-faint">{form.facts.filter((f) => f.trim()).length}/12 · each one becomes a citable source</span>
            </div>
            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {form.facts.map((f, i) => (
                  <motion.div key={i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, x: -30 }} className="overflow-clip">
                    <div className="flex items-start gap-2">
                      <span className="mt-3 w-7 flex-none font-mono text-xs text-violet">{f.trim() ? `F${3 + form.facts.slice(0, i).filter((x) => x.trim()).length}` : "·"}</span>
                      <div className="min-w-0 flex-1">
                        <textarea
                          aria-label={`Fact ${i + 1}`}
                          rows={1}
                          value={f}
                          maxLength={420}
                          onChange={(e) => setFact(i, e.target.value)}
                          placeholder="Sleep test on 2026-08-20: AHI of 22 events per hour"
                          className={clsx("field field-sizing-content min-h-[4.75rem] resize-y sm:min-h-[46px]", f.length > 400 && "border-ember/60")}
                        />
                        {identifierHint(f) && <p className="mt-1 text-xs text-amber">{identifierHint(f)}</p>}
                        {f.length > 360 && <p className={clsx("mt-1 text-xs", f.length > 400 ? "text-ember" : "text-faint")}>{f.length}/400</p>}
                      </div>
                      <button type="button" aria-label={`Remove fact ${i + 1}`} onClick={() => setForm((s) => ({ ...s, facts: s.facts.filter((_, j) => j !== i) }))} className="mt-2 rounded-md p-2 text-faint hover:bg-raised hover:text-ember">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            {shown("facts") && <p className="mt-1.5 text-xs text-ember">{shown("facts")}</p>}
            {form.facts.length < 12 && (
              <button type="button" onClick={() => setForm((s) => ({ ...s, facts: [...s.facts, ""] }))} className="mt-3 flex items-center gap-1.5 text-sm text-violet hover:text-fg">
                <Plus className="h-4 w-4" /> Add a fact
              </button>
            )}
          </div>
        </motion.div>

        <div className="space-y-4">
          <div className="card p-5">
            <p className="text-sm font-medium">Retrieval</p>
            <div className="mt-3 space-y-1.5">
              {MODES.map((m) => (
                <button key={m.id} type="button" onClick={() => setMode(m.id)} aria-pressed={mode === m.id} className="relative block w-full rounded-lg px-3 py-2 text-left">
                  {mode === m.id && <motion.span layoutId="mode-pill" className="absolute inset-0 rounded-md border border-signal bg-raised" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
                  <span className="relative block text-sm">{m.label}</span>
                  <span className="relative block text-xs text-faint">{m.hint}</span>
                </button>
              ))}
            </div>
          </div>
          {!demo && <div className="card p-5">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span>
                <span className="block text-sm font-medium">Draft with local LLM</span>
                <span className="block text-xs text-faint">{llmUp ? `${health?.llm.model} via Ollama` : "Not reachable here: the extractive drafter quotes the policy instead"}</span>
              </span>
              <input type="checkbox" className="peer sr-only" checked={useLlm && llmUp} disabled={!llmUp} onChange={(e) => setUseLlm(e.target.checked)} />
              <span className={clsx("relative h-6 w-11 flex-none rounded-full transition-colors", useLlm && llmUp ? "bg-signal" : "bg-line")}>
                <motion.span layout className={clsx("absolute top-1 h-4 w-4 rounded-full bg-ink", useLlm && llmUp ? "right-1" : "left-1")} />
              </span>
            </label>
          </div>}
          <div className="card flex gap-3 p-4 text-xs leading-relaxed text-muted">
            <ShieldCheck className="h-4 w-4 flex-none text-signal" />
            Don&apos;t enter patient names or addresses: those are not detected. Emails, phone numbers, SSNs, MBIs, record and claim numbers and dates of birth are redacted before anything is stored.
          </div>
          <AnimatePresence>
            {server.form && (
              <motion.p role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto", x: [0, -6, 6, -3, 0] }} exit={{ opacity: 0 }} className="flex gap-2 rounded-lg border border-ember/30 bg-ember/10 px-3 py-2 text-sm text-ember">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" /> {server.form}
              </motion.p>
            )}
          </AnimatePresence>
          <motion.button
            whileHover={!invalid ? { scale: 1.015 } : undefined}
            whileTap={!invalid ? { scale: 0.98 } : undefined}
            aria-disabled={invalid || busy}
            className={clsx("group flex w-full items-center justify-center gap-2 rounded-lg py-3.5 font-medium transition-colors", invalid ? "bg-signal/40 text-on-accent/80" : "bg-signal text-on-accent")}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            Draft appeal
            {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
          </motion.button>
        </div>
      </form>
      {result && (
        <div id="demo-result" className="mt-12 border-t border-line pt-10">
          <CaseView demo={result} />
        </div>
      )}
      <AnimatePresence>{busy && <AgentRun llm={!demo && useLlm && llmUp} />}</AnimatePresence>
    </div>
  );
}

function Input({
  label,
  error,
  hint,
  ok,
  mono,
  onChange,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> & { label: string; error?: string; hint?: string | null; ok?: boolean; mono?: boolean; onChange: (v: string) => void }) {
  const id = `f-${props.name}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-muted">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          {...props}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
          className={clsx("field pr-9", mono && "font-mono uppercase", error ? "border-ember/60 focus:ring-ember/10" : ok && "border-signal/40")}
        />
        <AnimatePresence>
          {ok && !error && (
            <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} className="absolute right-3 top-1/2 -translate-y-1/2 text-signal" aria-label={`${label} looks valid`}>
              <Check className="h-4 w-4" />
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {error ? (
          <motion.p id={`${id}-err`} role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1.5 text-xs text-ember">
            {error}
          </motion.p>
        ) : hint ? (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-1.5 text-xs text-amber">
            {hint}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
