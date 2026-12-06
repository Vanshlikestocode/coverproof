import Link from "next/link";
import { Logo } from "@/components/Logo";
import { Pricing } from "@/components/Pricing";
import { CheckView } from "@/components/views/CheckView";

export const metadata = {
  title: "CoverProof: DME pre-bill documentation check (CPAP, home oxygen)",
  description: "Check CPAP and home oxygen documentation against the LCD, policy article and SDR before billing Medicare. Runs in your browser; nothing is sent.",
};

export default function CheckPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3">
          <Link href="/" aria-label="CoverProof home">
            <Logo />
          </Link>
          <nav className="ml-auto flex items-center gap-4 text-sm text-muted">
            <Link href="/try" className="hover:text-fg">Appeal letters</Link>
            <a href="#pricing" className="hover:text-fg">Pricing</a>
            <Link href="/login" className="hover:text-fg">Sign in</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-10">
        <CheckView />
      </main>
      <Pricing />
    </div>
  );
}
