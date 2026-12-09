/**
 * A shard's finish as one chip per feature, always in the same order and
 * style: 3D Textured, Holo, Gold, Chrome. The catalog stores a rarity's
 * finish as text ("textured + holo + gold"); this reads it into features so
 * every rarity shows them the same way.
 */

export type FinishFeature = "textured" | "holo" | "gold" | "chrome";

const FEATURES: { key: FinishFeature; label: string; match: RegExp; swatch: string }[] = [
  {
    key: "textured",
    label: "3D Textured",
    match: /textur/i,
    swatch:
      "repeating-linear-gradient(135deg, #8a8592 0 2px, #c9c4cf 2px 4px)",
  },
  {
    key: "holo",
    label: "Holo",
    match: /holo/i,
    swatch:
      "conic-gradient(from 200deg, #ff6ad5, #ffd36a, #7dffb2, #6ad8ff, #b36aff, #ff6ad5)",
  },
  {
    key: "gold",
    label: "Gold",
    match: /gold/i,
    swatch: "linear-gradient(135deg, #f7e08a, #b8892c 55%, #f3d27a)",
  },
  {
    key: "chrome",
    label: "Chrome",
    match: /chrome/i,
    swatch: "linear-gradient(135deg, #f4f6f8, #8f99a3 50%, #e6eaee)",
  },
];

/** The features named in a finish, in canonical order, plus anything unknown. */
export function finishFeatures(finish: string | null) {
  if (!finish) return { known: [], other: [] as string[] };
  const parts = finish.split("+").map((p) => p.trim()).filter(Boolean);
  const known = FEATURES.filter((f) => parts.some((p) => f.match.test(p)));
  const other = parts.filter((p) => !FEATURES.some((f) => f.match.test(p)));
  return { known, other };
}

/** "chrome" for chrome finishes, which get their own frame and sheen. */
export function finishStyle(finish: string | null): "chrome" | undefined {
  return finish && /chrome/i.test(finish) ? "chrome" : undefined;
}

export function FinishChips({
  finish,
  className = "",
}: {
  finish: string | null;
  className?: string;
}) {
  const { known, other } = finishFeatures(finish);
  if (!known.length && !other.length) return null;
  return (
    <ul className={`flex flex-wrap gap-0.5 ${className}`} aria-label={`Finish: ${finish}`}>
      {known.map((f) => (
        <li
          key={f.key}
          className="inline-flex h-5 items-center gap-[3px] whitespace-nowrap rounded-full border border-ink/10 bg-surface pl-[3px] pr-[6px] text-[10px] font-medium tracking-tight leading-none text-ink/80"
        >
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full ring-1 ring-black/10"
            style={{ background: f.swatch }}
          />
          {f.label}
        </li>
      ))}
      {other.map((o) => (
        <li
          key={o}
          className="inline-flex h-5 items-center rounded-full border border-ink/10 bg-surface px-2 text-[10.5px] font-medium leading-none text-ink/80"
        >
          {o}
        </li>
      ))}
    </ul>
  );
}
