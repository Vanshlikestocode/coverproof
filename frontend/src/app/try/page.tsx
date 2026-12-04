import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { NewCaseView } from "@/components/views/NewCaseView";

export default function TryPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-ink">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-3">
          <Link href="/" aria-label="CoverProof home">
            <Logo />
          </Link>
          <Link href="/signup" className="ml-auto rounded-md bg-signal px-3.5 py-2 text-sm font-medium text-on-accent">
            Create an account to save appeals
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-10">
        <Suspense fallback={<div className="skeleton h-40" />}>
          <NewCaseView demo />
        </Suspense>
      </main>
    </div>
  );
}
