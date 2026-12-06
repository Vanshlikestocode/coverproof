import Link from "next/link";
import clsx from "clsx";

const TIERS = [
  { name: "Free", price: "$0", per: "", points: ["Patients and caregivers: unlimited", "Providers: 5 checks a month", "CPAP and home oxygen checklists"] },
  { name: "Pro", price: "$49", per: "/month per user", points: ["Unlimited pre-bill checks", "Appeal letters with checked citations", "Every criterion quoted from the LCD, policy article and SDR"], featured: true },
  { name: "Team", price: "$149", per: "/month, up to 5 seats", points: ["Everything in Pro", "For small DME suppliers and billing offices"] },
];

/** Published prices. Billing is not switched on yet: during the beta every check is free, and the page says so. */
export function Pricing() {
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="mx-auto max-w-6xl px-6 py-20">
      <h2 id="pricing-title" className="font-display text-3xl font-medium md:text-4xl">
        Pricing
      </h2>
      <p className="mt-2 max-w-2xl text-muted">
        Open prices, no sales call. Billing isn&apos;t switched on yet: during the beta every check is free.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {TIERS.map((t) => (
          <div key={t.name} className={clsx("card flex flex-col p-6", t.featured && "border-signal")}>
            <p className="text-sm font-medium text-muted">{t.name}</p>
            <p className="mt-2 font-display text-4xl font-medium">
              {t.price}
              <span className="ml-1 font-sans text-sm text-faint">{t.per}</span>
            </p>
            <ul className="mt-4 space-y-2 text-sm text-muted">
              {t.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <Link href="/check" className={clsx("mt-6 rounded-md px-4 py-2.5 text-center text-sm font-medium", t.featured ? "bg-signal text-on-accent" : "border border-line-strong text-fg")}>
              Run a check
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
