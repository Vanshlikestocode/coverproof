"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Cpu, FilePlus2, FlaskConical, LayoutDashboard, LogOut, Search, Settings } from "lucide-react";
import clsx from "clsx";
import { api, token, type CaseStatus, type Health, type User } from "@/lib/api";
import { Logo } from "./Logo";
import { Pulse } from "./motion";

const NAV = [
  { href: "/app", label: "Appeals", icon: LayoutDashboard },
  { href: "/app/new", label: "New appeal", icon: FilePlus2 },
  { href: "/app/search", label: "Policy search", icon: Search },
  { href: "/app/model", label: "Evaluation", icon: FlaskConical },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

/** Fetch helper with loading/error state and a reload function. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!path) return;
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    // State is only set after the fetch resolves (async), the documented data-fetching case.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const { data: health } = useApi<Health>("/api/health");

  useEffect(() => {
    if (!token.get()) {
      router.replace("/login");
      return;
    }
    api<User>("/api/auth/me").then(setUser).catch(() => router.replace("/login"));
  }, [router]);

  const active = (href: string) => (href === "/app" ? pathname === "/app" || pathname.startsWith("/app/cases") : pathname.startsWith(href));
  const llmReady = health?.llm.reachable;

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 flex-none flex-col border-r border-line bg-surface/60 px-4 py-6 md:flex">
        <Link href="/" className="px-2">
          <Logo />
        </Link>
        <nav className="mt-10 space-y-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm">
              {active(n.href) && (
                <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg border border-line bg-raised" transition={{ type: "spring", stiffness: 400, damping: 32 }} />
              )}
              <n.icon className={clsx("relative h-4 w-4", active(n.href) ? "text-signal" : "text-faint")} />
              <span className={clsx("relative", active(n.href) ? "text-fg" : "text-muted")}>{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-4">
          <div className="card space-y-2.5 p-3 text-xs">
            <div className="flex items-center gap-2 text-muted">
              <Cpu className="h-3.5 w-3.5" /> Engine
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Policy index</span>
              <span className="flex items-center gap-2">
                <Pulse tone={health ? (health.index.loaded ? "signal" : "ember") : "faint"} />
                {health ? (health.index.loaded ? `${health.index.policies?.toLocaleString()} policies` : "error") : "…"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Drafter</span>
              <span className="flex items-center gap-2">
                <Pulse tone={health ? (llmReady ? "signal" : "amber") : "faint"} />
                {health ? (llmReady ? health.llm.model : "extractive") : "…"}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 px-2">
            <div className="grid h-8 w-8 place-items-center rounded-md bg-raised text-sm font-medium text-fg">
              {user?.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1 text-sm">
              {user ? (
                <>
                  <div className="truncate">{user.name}</div>
                  <div className="truncate text-xs text-faint">{user.email}</div>
                </>
              ) : (
                <div className="skeleton h-8 w-full" />
              )}
            </div>
            <button
              aria-label="Sign out"
              onClick={() => {
                token.clear();
                router.push("/login");
              }}
              className="rounded-md p-1.5 text-faint hover:bg-raised hover:text-fg"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-line bg-ink/80 px-5 md:hidden">
          <Logo />
          <nav className="ml-auto flex gap-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-label={n.label} className={clsx("rounded-md p-2", active(n.href) ? "bg-raised text-signal" : "text-faint")}>
                <n.icon className="h-4 w-4" />
              </Link>
            ))}
          </nav>
        </header>
        {/* Enter-only transition. An exit wrapper (AnimatePresence mode="wait") would render the next
            page inside the outgoing one, then remount it, losing state set in the first second. */}
        <motion.main
          key={pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-10"
        >
          {children}
        </motion.main>
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-sm text-muted">{eyebrow}</p>}
        <h1 className="mt-2 font-display text-4xl font-medium leading-tight md:text-5xl">{title}</h1>
      </div>
      <div className="ml-auto flex items-center gap-3">{children}</div>
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="card flex items-center gap-4 border-ember/30 p-5 text-sm">
      <span className="text-ember">{message}</span>
      {retry && (
        <button onClick={retry} className="ml-auto rounded-lg border border-line px-3 py-1.5 text-muted hover:text-fg">
          Retry
        </button>
      )}
    </div>
  );
}

const STATUS_STYLE: Record<CaseStatus, string> = {
  draft: "text-muted ring-line",
  ready: "bg-raised text-fg ring-line-strong",
  submitted: "text-amber ring-amber/50",
  won: "text-success ring-success",
  lost: "text-ember ring-ember/60",
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  return <span className={clsx("rounded-md px-2.5 py-0.5 text-xs ring-1", STATUS_STYLE[status])}>{status}</span>;
}
