"use client";

import { useRouter } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";
import { API_URL, token, type Health, type User } from "@/lib/api";
import { PageHeader, useApi } from "../AppShell";
import { Pulse, Reveal } from "../motion";

export function SettingsView() {
  const router = useRouter();
  const { data: user } = useApi<User>("/api/auth/me");
  const { data: health } = useApi<Health>("/api/health");
  const rows: [string, React.ReactNode][] = [
    ["Name", user?.name],
    ["Email", user?.email],
    ["Member since", user ? new Date(user.created_at).toLocaleDateString() : null],
  ];
  return (
    <div>
      <PageHeader eyebrow="Account" title="Settings" />
      <div className="grid gap-5 md:grid-cols-2">
        <Reveal className="card p-6">
          <h2 className="font-medium">Profile</h2>
          <dl className="mt-4 space-y-3 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-faint">{k}</dt>
                <dd className="truncate">{v ?? <span className="skeleton inline-block h-4 w-32" />}</dd>
              </div>
            ))}
          </dl>
          <button
            onClick={() => {
              token.clear();
              router.push("/login");
            }}
            className="mt-6 flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-muted hover:text-fg"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </Reveal>
        <Reveal delay={0.08} className="card p-6">
          <h2 className="font-medium">Engine</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-faint">API</dt>
              <dd className="font-mono text-xs">{API_URL}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-faint">Policy index</dt>
              <dd className="flex items-center gap-2">
                <Pulse tone={health?.index.loaded ? "signal" : "faint"} />
                {health ? `${health.index.policies} policies, ${health.index.spans?.toLocaleString()} spans` : "…"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-faint">Drafter</dt>
              <dd>{health ? (health.llm.reachable ? `${health.llm.model} (local Ollama)` : "extractive (no LLM reachable)") : "…"}</dd>
            </div>
          </dl>
        </Reveal>
        <Reveal delay={0.16} className="card flex gap-3 p-6 text-sm leading-relaxed text-muted md:col-span-2">
          <ShieldCheck className="h-5 w-5 flex-none text-signal" />
          <p>
            CoverProof never needs patient identity. Emails, phone numbers, SSNs, Medicare numbers (MBI), member and record numbers and
            dates of birth are redacted from every field before storage, and letters use placeholders for beneficiary details. Each
            appeal is visible only to the account that created it.
          </p>
        </Reveal>
      </div>
    </div>
  );
}
