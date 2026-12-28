import { type EditionTier, TIER_SHORT, TIER_TAG } from "@/lib/editions";

const TIERS: { tier: EditionTier; name: string; text: string }[] = [
  {
    tier: "standard",
    name: "Limited Edition",
    text: "A standard-size Displate (45 × 32 cm) with special finishes, usually 200 to 1,500 made. A few were only sold at events.",
  },
  {
    tier: "ultra",
    name: "Ultra Limited Edition",
    text: "Larger (67.5 × 48 cm) and usually rarer, with 300 to 700 made.",
  },
  {
    tier: "lumino",
    name: "Lumino",
    text: "Lights up with built-in OLEDs. Discontinued: 15 came out in 2023 and 2024, and Displate no longer makes them. It rarely said how many there were.",
  },
];

/** What the three kinds are, folded away beside the filters. */
export function TierGuide() {
  return (
    <details className="group text-sm">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded font-medium text-accent hover:underline [&::-webkit-details-marker]:hidden">
        What are LE, ULE and Lumino?
        <span aria-hidden="true" className="inline-block leading-none transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="mt-3 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <dl className="grid gap-4 md:grid-cols-3 md:gap-6">
          {TIERS.map((t) => (
            <div key={t.tier}>
              <dt className="flex min-h-5 items-center gap-2 font-semibold">
                <span className="rarity-tag !static" data-rarity={TIER_TAG[t.tier]}>
                  {TIER_SHORT[t.tier]}
                </span>
                {/* The tag already says Lumino. */}
                {t.name !== TIER_SHORT[t.tier] && t.name}
              </dt>
              <dd className="mt-1.5 text-muted">{t.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-muted">
          Every copy is numbered, so each one you own is its own entry, with its number, condition, box and certificate.
        </p>
      </div>
    </details>
  );
}
