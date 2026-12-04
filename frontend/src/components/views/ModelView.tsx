"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import clsx from "clsx";
import { ErrorState, PageHeader, useApi } from "../AppShell";
import { Reveal } from "../motion";

type Row = Record<string, number>;
type SetResult = Record<string, Row> & { n: number };
type Ci = { baseline?: string; delta: number; ci95: [number, number] };
export type EvalReport = {
  retrieval: Record<"code_grounded" | "passage_questions", SetResult & { ci_mrr_hybrid_rerank_minus_best_single: Ci; ci_mrr_hybrid_rerank_minus_hybrid: Ci }>;
  corpus: { docs: number; lcd: number; ncd: number; spans: number; distinct_span_texts: number; source: string };
  checker?: {
    thresholds: { lexical: number; semantic: number };
    test: Record<string, { n: number; accepted: number } | number>;
    pairs: { dev: number; test: number };
    note: string;
  };
  letters?: { model: string; results: Record<string, Record<string, number | null>> };
  machine: string;
  generated: string;
  passage_question_term_overlap_median: number;
};

const MODES = ["bm25", "dense", "hybrid", "bm25+rerank", "dense+rerank", "hybrid+rerank"];
// Folder-brown ramp (light to dark) for baselines; the shipped retriever gets the stamp violet.
const COLORS: Record<string, string> = { bm25: "#cdbb8c", dense: "#b8a576", hybrid: "#8a7a55", "bm25+rerank": "#6a5a3a", "dense+rerank": "#3f3423", "hybrid+rerank": "#4a3c8c" };
const SETS = [
  { id: "code_grounded", label: "Code-grounded denials", blurb: "A HCPCS Level II service plus a covered ICD-10 diagnosis from a CMS billing article. Relevant = every LCD/NCD CMS links to an article listing both codes. Labels come from CMS tables, not from a model." },
  { id: "passage_questions", label: "Passage questions", blurb: "llama3.2 wrote one appeal-style question per sampled policy span, told not to copy phrases. Relevant = that span or a near-identical copy from another MAC." },
] as const;
const pct = (v: number | null | undefined, d = 1) => (v == null ? "n/a" : `${(v * 100).toFixed(d)}%`);

export function ModelView() {
  const { data, error, reload } = useApi<EvalReport>("/api/model");
  const [set, setSet] = useState<(typeof SETS)[number]["id"]>("code_grounded");
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <div className="skeleton h-96" />;
  if (!data.retrieval) return <ErrorState message="The evaluation report is incomplete; run ai-engine/scripts/evaluate.py." />;
  const res = data.retrieval[set];
  const chart = ["recall@1", "recall@3", "recall@5", "recall@10"].map((k) => ({ k, ...Object.fromEntries(MODES.map((m) => [m, +(res[m][k] * 100).toFixed(1)])) }));
  const ci = res.ci_mrr_hybrid_rerank_minus_best_single;
  const ci2 = res.ci_mrr_hybrid_rerank_minus_hybrid;

  return (
    <div>
      <PageHeader eyebrow="Evaluation" title={<>Measured, not claimed</>} />
      <Reveal className="card mb-6 grid grid-cols-2 gap-4 p-5 text-sm md:grid-cols-4">
        {[
          ["Policies", `${data.corpus.docs.toLocaleString()} (${data.corpus.lcd} LCD, ${data.corpus.ncd} NCD)`],
          ["Citable spans", data.corpus.spans.toLocaleString()],
          ["Distinct span texts", data.corpus.distinct_span_texts.toLocaleString()],
          ["Run", `${data.generated} · ${data.machine}`],
        ].map(([k, v]) => (
          <div key={k}>
            <p className="text-xs text-faint">{k}</p>
            <p className="mt-1">{v}</p>
          </div>
        ))}
      </Reveal>

      <div className="mb-4 flex flex-wrap gap-1">
        {SETS.map((s) => (
          <button key={s.id} onClick={() => setSet(s.id)} aria-pressed={set === s.id} className="relative rounded-md px-4 py-2 text-sm">
            {set === s.id && <motion.span layoutId="set-pill" className="absolute inset-0 rounded-md bg-raised ring-1 ring-line" />}
            <span className={clsx("relative", set === s.id ? "text-fg" : "text-faint")}>
              {s.label} <span className="text-faint">({data.retrieval[s.id].n})</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mb-5 max-w-3xl text-sm text-muted">{SETS.find((s) => s.id === set)?.blurb}</p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Reveal className="card p-5">
          <p className="mb-3 text-sm font-medium">Recall@k (share of queries with a relevant span in the top k)</p>
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={chart} margin={{ left: -18 }}>
                <CartesianGrid stroke="#cdbb8c" vertical={false} />
                <XAxis dataKey="k" stroke="#6a5a3a" fontSize={12} />
                <YAxis stroke="#6a5a3a" fontSize={12} domain={[0, 100]} unit="%" />
                <Tooltip contentStyle={{ background: "#fbf6e7", border: "1px solid #8a7a55", borderRadius: 6, color: "#1e1a14" }} cursor={{ fill: "#1e1a140d" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {MODES.map((m) => (
                  <Bar key={m} dataKey={m} fill={COLORS[m]} radius={[4, 4, 0, 0]} animationDuration={900} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Reveal>
        <Reveal delay={0.08} className="card overflow-x-auto p-5">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-faint">
                <th className="pb-2 font-normal">Retriever</th>
                <th className="pb-2 text-right font-normal">MRR@10</th>
                <th className="pb-2 text-right font-normal">R@5</th>
                <th className="pb-2 text-right font-normal">ms</th>
              </tr>
            </thead>
            <tbody>
              {MODES.map((m, i) => (
                <motion.tr key={m} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className={clsx("border-t border-line", m === "hybrid+rerank" && "text-signal")}>
                  <td className="py-2">
                    <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: COLORS[m] }} />
                    {m}
                  </td>
                  <td className="py-2 text-right font-mono">{res[m]["mrr@10"].toFixed(3)}</td>
                  <td className="py-2 text-right font-mono">{pct(res[m]["recall@5"])}</td>
                  <td className="py-2 text-right font-mono text-faint">{res[m].median_ms}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            Hybrid + rerank vs {ci.baseline} (best single retriever): MRR {ci.delta >= 0 ? "+" : ""}
            {ci.delta.toFixed(3)}, paired bootstrap 95% CI [{ci.ci95[0].toFixed(3)}, {ci.ci95[1].toFixed(3)}]. Rerank vs hybrid without it: {ci2.delta >= 0 ? "+" : ""}
            {ci2.delta.toFixed(3)} [{ci2.ci95[0].toFixed(3)}, {ci2.ci95[1].toFixed(3)}].
          </p>
        </Reveal>
      </div>

      {data.checker && (
        <Reveal className="card mt-6 p-5">
          <p className="text-sm font-medium">Citation checker on held-out pairs ({data.checker.pairs.test} test, thresholds picked on {data.checker.pairs.dev} dev)</p>
          <p className="mt-1 text-xs text-faint">
            Lexical ≥ {data.checker.thresholds.lexical}, semantic ≥ {data.checker.thresholds.semantic}. {data.checker.note}.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-5">
            {["verbatim", "paraphrase", "contradiction", "wrong_span", "number_swap"].map((t, i) => {
              const v = data.checker!.test[t] as { n: number; accepted: number } | undefined;
              if (!v) return null;
              const good = t === "verbatim" || t === "paraphrase";
              return (
                <div key={t} className="rounded-lg border border-line bg-ink/50 p-4">
                  <p className="text-xs text-faint">
                    {t.replace("_", " ")} <span className="text-faint">(n={v.n})</span>
                  </p>
                  <p className={clsx("mt-1 font-display text-2xl font-medium", good ? "text-signal" : "text-ember")}>{pct(v.accepted, 0)}</p>
                  <p className="text-[11px] text-faint">accepted · {good ? "should pass" : "should fail"}</p>
                  <div className="mt-3 h-1.5 overflow-clip rounded-full bg-line">
                    <motion.div initial={{ width: 0 }} whileInView={{ width: `${v.accepted * 100}%` }} viewport={{ once: true }} transition={{ duration: 1, delay: i * 0.1 }} className={clsx("h-full rounded-full", good ? "bg-signal" : "bg-ember")} />
                  </div>
                </div>
              );
            })}
          </div>
        </Reveal>
      )}

      {data.letters && (
        <Reveal className="card mt-6 overflow-x-auto p-5">
          <p className="text-sm font-medium">Letters: same agent and checker, different retriever ({data.letters.model})</p>
          <table className="mt-4 w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-faint">
                <th className="pb-2 font-normal">Retriever</th>
                <th className="pb-2 text-right font-normal">First-pass support</th>
                <th className="pb-2 text-right font-normal">Kept / letter</th>
                <th className="pb-2 text-right font-normal">Citations to a CMS-linked policy</th>
                <th className="pb-2 text-right font-normal">Letters citing one</th>
                <th className="pb-2 text-right font-normal">Median s</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(data.letters.results).map(([m, v]) => (
                <tr key={m} className={clsx("border-t border-line", m === "hybrid+rerank" && "text-signal")}>
                  <td className="py-2">{m}</td>
                  <td className="py-2 text-right font-mono">{pct(v.first_pass_support as number)}</td>
                  <td className="py-2 text-right font-mono">{v.kept_per_letter_mean}</td>
                  <td className="py-2 text-right font-mono">{pct(v.relevant_citation as number)}</td>
                  <td className="py-2 text-right font-mono">{pct(v.letters_citing_relevant as number)}</td>
                  <td className="py-2 text-right font-mono text-faint">{v.median_seconds}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
      )}
    </div>
  );
}
