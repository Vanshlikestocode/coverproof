export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const TOKEN_KEY = "appealwise.token";

export type User = { id: number; email: string; name: string; created_at: string };

export type Mode = "bm25" | "dense" | "hybrid" | "bm25+rerank" | "dense+rerank" | "hybrid+rerank";
export type CaseStatus = "draft" | "ready" | "submitted" | "won" | "lost";

export type Source = {
  id: string;
  kind: "fact" | "policy";
  text: string;
  span_id?: number;
  doc_key?: string;
  doc_kind?: "LCD" | "NCD";
  title?: string;
  section?: string;
  effective?: string;
  url?: string;
  contractors?: string[];
  score?: number;
  rerank?: number | null;
  bm25_rank?: number | null;
  dense_rank?: number | null;
};

export type Sentence = {
  text: string;
  cites: string[];
  supported: boolean;
  repaired: boolean;
  reasons: string[];
  lexical: number;
  semantic: number | null;
  evidence: Record<string, string>;
};

export type TraceStep = { step: string; detail: string; ms: number };

export type Stats = {
  drafted: number;
  supported_first_pass: number;
  kept: number;
  rejected: number;
  support_rate_first_pass: number | null;
  seconds: number;
};

export type DraftResult = {
  letter: string;
  drafter: string;
  mode: Mode;
  queries: string[];
  sources: Source[];
  sentences: Sentence[];
  trace: TraceStep[];
  redactions: string[];
  stats: Stats;
};

export type CaseSummary = {
  id: number;
  title: string;
  payer: string;
  state: string | null;
  service: string;
  service_code: string | null;
  diagnosis: string;
  diagnosis_code: string | null;
  denial_code: string | null;
  denial_reason: string;
  facts: string[];
  status: CaseStatus;
  drafter: string | null;
  stats: Partial<Stats>;
  created_at: string;
  updated_at: string | null;
};

export type CaseDetail = CaseSummary & { result: DraftResult | null; letter: string | null; edited: boolean };

export type Overview = {
  cases: number;
  by_status: Partial<Record<CaseStatus, number>>;
  sentences_drafted: number;
  sentences_kept: number;
  first_pass_support: number | null;
  policies_cited: number;
  overturn_rate: number | null;
};

export type SearchHit = {
  span_id: number;
  doc_key: string;
  doc_kind: "LCD" | "NCD";
  title: string;
  section: string;
  text: string;
  url: string;
  score: number;
  rerank: number | null;
  bm25_rank: number | null;
  dense_rank: number | null;
};

export type Health = {
  status: string;
  index: { loaded: boolean; policies?: number; spans?: number };
  llm: { enabled: boolean; reachable: boolean; model: string };
  modes: Mode[];
};

export type Verdict = { supported: boolean; reasons: string[]; lexical: number; semantic: number | null; evidence: Record<string, string> };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const token = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// Safe to send twice: reads, plus auth calls whose repeat changes nothing (login, email check).
const RETRYABLE_POST = /^\/api\/(auth\/(login|validate-email)|search)$/;
export const NETWORK_ERROR = "Couldn't reach CoverProof. Check your connection and try again; the server may have been waking up.";

function timeoutFor(path: string): number {
  // Drafting runs retrieval, the local LLM and the checker in-request.
  return /\/api\/cases(\/\d+\/redraft)?$/.test(path.split("?")[0]) ? 150_000 : 30_000;
}

async function send(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const t = token.get();
  if (t) headers.set("Authorization", `Bearer ${t}`);
  if (init.body) headers.set("Content-Type", "application/json");
  const method = (init.method ?? "GET").toUpperCase();
  const attempts = method === "GET" || RETRYABLE_POST.test(path.split("?")[0]) ? 2 : 1;
  let res: Response | undefined;
  for (let i = 0; !res; i++) {
    try {
      res = await send(`${API_URL}${path}`, { ...init, headers }, timeoutFor(path));
    } catch {
      // A dropped or timed-out connection (never an HTTP error): retry once if the call is safe to repeat.
      if (i + 1 >= attempts) throw new ApiError(0, NETWORK_ERROR);
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  if (res.status === 401 && t) {
    token.clear();
    // Outside React, so no router here; a full reload also drops any stale in-memory state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/app")) window.location.href = "/login";
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const list: { loc?: (string | number)[]; msg: string }[] = Array.isArray(body.detail) ? body.detail : [];
    const fields = Object.fromEntries(list.map((d) => [String(d.loc?.at(-1) ?? "form"), d.msg]));
    const detail = list.length ? list.map((d) => d.msg).join("; ") : body.detail;
    throw new ApiError(res.status, detail || `Request failed (${res.status})`, fields);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
