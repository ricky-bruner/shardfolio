import Link from "next/link";
import type { CatalogShard } from "@/lib/catalog";
import { ShardArt } from "./ShardTile";

// Outer cards tilt out and sit lower. Indexed by how far from the middle.
const LAYOUTS: Record<number, { rotate: number; x: number; y: number; z: number }[]> = {
  1: [{ rotate: 0, x: 0, y: 0, z: 3 }],
  2: [
    { rotate: -6, x: -42, y: 6, z: 2 },
    { rotate: 6, x: 42, y: 6, z: 3 },
  ],
  3: [
    { rotate: -10, x: -70, y: 14, z: 1 },
    { rotate: 0, x: 0, y: 0, z: 3 },
    { rotate: 10, x: 70, y: 14, z: 2 },
  ],
  4: [
    { rotate: -12, x: -100, y: 20, z: 1 },
    { rotate: -4, x: -34, y: 4, z: 2 },
    { rotate: 4, x: 34, y: 4, z: 3 },
    { rotate: 12, x: 100, y: 20, z: 2 },
  ],
  5: [
    { rotate: -14, x: -140, y: 22, z: 1 },
    { rotate: -7, x: -72, y: 6, z: 2 },
    { rotate: 0, x: 0, y: 0, z: 3 },
    { rotate: 7, x: 72, y: 6, z: 2 },
    { rotate: 14, x: 140, y: 22, z: 1 },
  ],
  6: [
    { rotate: -15, x: -170, y: 30, z: 1 },
    { rotate: -9, x: -104, y: 12, z: 2 },
    { rotate: -3, x: -36, y: 2, z: 3 },
    { rotate: 3, x: 36, y: 2, z: 4 },
    { rotate: 9, x: 104, y: 12, z: 2 },
    { rotate: 15, x: 170, y: 30, z: 1 },
  ],
};

/** A fanned hand of plates, each linking to its place on its set page. */
export function ShardFan({
  shards,
  className = "",
  cardClass = "w-36 md:w-44",
  scale = 1,
}: {
  shards: CatalogShard[];
  className?: string;
  cardClass?: string;
  scale?: number;
}) {
  const shown = shards.slice(0, 6);
  const layout = LAYOUTS[shown.length];
  if (!layout) return null;
  return (
    <div className={`relative ${className}`}>
      {shown.map((s, i) => {
        const f = layout[i];
        return (
          <Link
            key={s.shard_id}
            href={`/sets/${s.set_slug}/#${s.item_code}`}
            className={`group absolute top-1/2 left-1/2 ${cardClass}`}
            style={{
              zIndex: f.z,
              transform: `translate(calc(-50% + ${f.x * scale}px), calc(-50% + ${f.y}px)) rotate(${f.rotate}deg)`,
            }}
            title={`${s.creator} · ${s.display_name}`}
          >
            <ShardArt shard={s} width={400} priority />
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Two rows of up to three plates, the back row peeking above the front.
 * `shards` come in priority order: the first three make the front row
 * (#1 in the middle, #2 left, #3 right), the next three the back row.
 * Offsets are in card widths/heights so the layout scales with the card.
 */
export function ShardStacks({
  shards,
  className = "",
  cardClass = "w-36 md:w-44",
}: {
  shards: CatalogShard[];
  className?: string;
  cardClass?: string;
}) {
  const shown = shards.slice(0, 6);
  if (shown.length === 0) return null;
  const rows = [shown.slice(0, 3), shown.slice(3)].filter((r) => r.length);
  const twoRows = rows.length === 2;

  const cards = rows.flatMap((row, r) => {
    const front = r === 0;
    // Front row sits lower; a lone row stays centred.
    const rowY = twoRows ? (front ? 26 : -26) : 0;
    return centerFirst(row).map((s, slot) => {
      const offset = slot - (row.length - 1) / 2; // -1, 0, 1 (or ±0.5)
      return {
        s,
        x: offset * 78,
        y: rowY + Math.abs(offset) * 6,
        rotate: offset * 7,
        z: (front ? 10 : 0) + 3 - Math.abs(offset) * 2,
      };
    });
  });

  return (
    <div className={`relative ${className}`}>
      {cards.map(({ s, x, y, rotate, z }) => (
        <Link
          key={s.shard_id}
          href={`/sets/${s.set_slug}/#${s.item_code}`}
          className={`group absolute top-1/2 left-1/2 ${cardClass}`}
          style={{
            zIndex: z,
            transform: `translate(calc(-50% + ${x}%), calc(-50% + ${y}%)) rotate(${rotate}deg)`,
          }}
          title={`${s.creator} · ${s.display_name}`}
        >
          <ShardArt shard={s} width={400} priority />
        </Link>
      ))}
    </div>
  );
}

/**
 * Order cards for the fan so the first lands in the middle (right of centre
 * when the count is even) and the rest alternate outwards:
 * [a, b, c, d] becomes [d, b, a, c].
 */
export function centerFirst<T>(cards: T[]): T[] {
  const out: T[] = new Array(cards.length);
  const mid = Math.floor(cards.length / 2);
  cards.forEach((card, i) => {
    const step = Math.ceil(i / 2);
    out[i % 2 === 0 ? mid + step : mid - step] = card;
  });
  return out;
}

/** Ultra-Rares first, then Rares, then Commons; one per design. */
export function pickFeatured(shards: CatalogShard[], count: number, oneBrandEach = false) {
  const order = { U: 0, R: 1, C: 2 } as Record<string, number>;
  const usable = shards
    .filter((s) => s.image_url && s.image_status !== "broken")
    .sort((a, b) => (order[a.rarity_code] ?? 3) - (order[b.rarity_code] ?? 3));
  const picked: CatalogShard[] = [];
  const seen = new Set<string>();
  for (const s of usable) {
    const key = oneBrandEach ? s.creator : String(s.design_id);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(s);
    if (picked.length === count) break;
  }
  // Put the rarest in the middle of the fan.
  if (picked.length >= 3) {
    const [first, ...rest] = picked;
    const mid = Math.floor(picked.length / 2);
    rest.splice(mid, 0, first);
    return rest;
  }
  return picked;
}
