/** A folded letter with a check mark: the denial turned around. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 font-display text-lg font-medium ${className}`}>
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden>
        <rect x="1" y="1" width="30" height="30" rx="6" fill="#fbf6e7" stroke="#8a7a55" />
        <path d="M8 10.5h16v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 8 22.5z" fill="none" stroke="#1e1a14" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M8 11l8 6 8-6" fill="none" stroke="#1e1a14" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M17.5 21.5l2.4 2.4 5-5.4" fill="none" stroke="#4a3c8c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      CoverProof
    </span>
  );
}
