"use client";

import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { Check, CircleHelp, CircleSlash, ExternalLink, FileWarning, Lock, Minus } from "lucide-react";
import clsx from "clsx";
import data from "@/data/dme-checklists.json";
import { checkOxygen, checkPap, DEMO_CASES, type Status } from "@/lib/dmecheck";
import { identifierHint, redactText } from "@/lib/validation";

type ItemId = "pap" | "oxygen";
type Quote = { source: string; quote: string };
const DOCS = data.documents as Record<string, { title: string; version: number; effective: string; url: string }>;
const ITEMS = data.items as unknown as { id: ItemId; name: string; hcpcs: string[]; lcd: string; article: string; quotes: Record<string, Quote> }[];
const RUN = { pap: checkPap, oxygen: checkOxygen };

const STATUS: Record<Status, { label: string; cls: string; Icon: typeof Check }> = {
  met: { label: "Met", cls: "text-success border-success/50", Icon: Check },
  not_met: { label: "Not met", cls: "text-ember border-ember/60", Icon: CircleSlash },
  unclear: { label: "Unclear", cls: "text-amber border-amber/60", Icon: CircleHelp },
  missing: { label: "Missing", cls: "text-muted border-line-strong", Icon: Minus },
};

/** Pre-bill DME documentation check. Case text never leaves this tab: no request is made with it and nothing is stored. */
export function CheckView() {
  const [itemId, setItemId] = useState<ItemId>("pap");
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<{ item: ItemId; text: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const item = ITEMS.find((i) => i.id === itemId)!;
  const result = useMemo(() => (checked ? RUN[checked.item](checked.text) : null), [checked]);
  const resultItem = checked ? ITEMS.find((i) => i.id === checked.item)! : item;
  const counts = result ? (Object.keys(STATUS) as Status[]).map((s) => [s, result.results.filter((r) => r.status === s).length] as const) : [];
  const hint = identifierHint(text);

  return (
    <div>
      <p className="text-sm text-muted">Pre-bill DME documentation check</p>
      <h1 className="mt-2 font-display text-4xl font-medium leading-tight md:text-5xl">Check the documentation before you bill</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Pick the item, paste the order and the treating practitioner&apos;s notes, and see each coverage criterion marked met, missing or unclear, with the
        exact LCD, policy article and documentation-requirements paragraph it comes from.
      </p>
      <p className="mt-3 inline-flex items-center gap-2 rounded-md border border-line px-3 py-1.5 text-xs text-muted">
        <Lock className="h-3.5 w-3.5 text-signal" /> Runs in this browser tab. Your text is never sent or saved.
      </p>

      <div className="mt-8 grid gap-6 items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-label="Case" className="card p-5">
          <div role="radiogroup" aria-label="Item" className="grid gap-2 sm:grid-cols-2">
            {ITEMS.map((i) => (
              <button
                key={i.id}
                role="radio"
                aria-checked={itemId === i.id}
                onClick={() => setItemId(i.id)}
                className={clsx("rounded-md border px-3 py-2.5 text-left", itemId === i.id ? "border-signal bg-raised" : "border-line")}
              >
                <span className="block text-sm font-medium">{i.name}</span>
                <span className="block font-mono text-xs text-violet">{i.hcpcs.join(" · ")}</span>
              </button>
            ))}
          </div>
          <ul className="mt-4 space-y-1 text-xs text-muted">
            {[item.lcd, item.article, "A55426"].map((k) => (
              <li key={k}>
                <a href={DOCS[k].url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 hover:text-fg">
                  <span className="font-mono text-fg">{k}</span> {DOCS[k].title} (version {DOCS[k].version}) <ExternalLink className="h-3 w-3" />
                </a>
              </li>
            ))}
            <li className="text-faint">The same LCD and articles apply in all four DME MAC jurisdictions (JA, JB, JC, JD).</li>
          </ul>

          <label htmlFor="notes" className="mt-5 block text-sm text-muted">
            Order and chart notes
          </label>
          <textarea
            id="notes"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setNote(null);
            }}
            rows={10}
            maxLength={20000}
            placeholder="Paste the standard written order, the practitioner's visit notes, the sleep test or blood gas report, and the delivery ticket."
            className="field mt-1.5 resize-y font-mono text-sm"
          />
          {hint && (
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-amber">
              {hint.replace("It will be redacted; letters use placeholders instead.", "")}
              <button
                type="button"
                onClick={() => {
                  const r = redactText(text);
                  setText(r.text);
                  setNote(`${r.count} identifier(s) removed. Names and addresses are not detected; remove them by hand.`);
                }}
                className="underline underline-offset-2"
              >
                Remove identifiers
              </button>
            </p>
          )}
          {note && <p className="mt-1.5 text-xs text-muted" role="status">{note}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => setChecked({ item: itemId, text })} disabled={!text.trim()} className="rounded-md bg-signal px-4 py-2.5 text-sm font-medium text-on-accent disabled:opacity-40">
              Check documentation
            </button>
            <button
              onClick={() => {
                setText(DEMO_CASES[itemId]);
                setChecked({ item: itemId, text: DEMO_CASES[itemId] });
              }}
              className="rounded-md border border-line-strong px-4 py-2.5 text-sm"
            >
              Load demo case (synthetic patient)
            </button>
          </div>
        </section>

        <section aria-label="Results" aria-live="polite">
          {!result ? (
            <div className="card grid h-full min-h-48 place-items-center p-8 text-center text-sm text-muted">Results appear here, one card per coverage criterion.</div>
          ) : (
            <div className="space-y-3">
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={clsx("card p-5", result.ready ? "border-success/60" : "border-amber/60")}>
                <p className="font-display text-xl font-medium">{result.ready ? "Documentation looks complete for the initial claim" : "Needs attention before billing"}</p>
                <p className="mt-1 flex flex-wrap gap-3 text-sm">
                  {counts.map(([s, n]) => (
                    <span key={s} className={STATUS[s].cls.split(" ")[0]}>
                      {n} {STATUS[s].label.toLowerCase()}
                    </span>
                  ))}
                </p>
                <p className="mt-3 text-sm">
                  <span className="font-medium">Modifier: </span>
                  {result.modifier}
                </p>
                <Cited q={resultItem.quotes[result.item === "pap" ? "kx" : "modifiers"]} />
              </motion.div>
              {result.results.map((r, i) => {
                const s = STATUS[r.status];
                return (
                  <motion.article key={`${checked!.item}-${r.id}`} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }} className="card p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={clsx("inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs font-medium", s.cls)}>
                        <s.Icon className="h-3 w-3" /> {s.label}
                      </span>
                      <h2 className="text-sm font-medium">{r.label}</h2>
                    </div>
                    <p className="mt-2 text-sm text-muted">{r.detail}</p>
                    {r.evidence && (
                      <p className="mt-2 border-l-2 border-line-strong pl-3 font-mono text-xs text-fg">
                        <span className="text-faint">From your notes: </span>
                        {r.evidence}
                      </p>
                    )}
                    <details className="mt-2 text-xs" open={r.status !== "met"}>
                      <summary className="cursor-pointer text-violet">What the policy says</summary>
                      {r.cites.map((c) => (
                        <Cited key={c} q={resultItem.quotes[c]} />
                      ))}
                    </details>
                  </motion.article>
                );
              })}
              <p className="flex gap-2 text-xs text-faint">
                <FileWarning className="h-4 w-4 flex-none" /> A checklist aid, not a coverage decision. It reads only what you paste; dates and the order of events still need a person&apos;s eye. Not legal,
                medical or billing advice.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Cited({ q }: { q: Quote }) {
  const doc = DOCS[q.source];
  return (
    <blockquote className="mt-2 whitespace-pre-line rounded-md bg-raised p-3 font-letter text-[13px] leading-relaxed text-fg">
      {q.quote}
      <footer className="mt-1.5 font-sans text-[11px] text-faint">
        <a href={doc.url} target="_blank" rel="noreferrer noopener" className="hover:text-fg">
          {q.source}, {doc.title}
        </a>
      </footer>
    </blockquote>
  );
}
