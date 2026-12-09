/** Two arrows passing each other: a swap. */
export function TradeIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 7h11l-3-3M16 13H5l3 3" />
    </svg>
  );
}
