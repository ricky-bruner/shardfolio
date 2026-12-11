import type { RarityCode } from "./catalog";

// Item codes and set slugs for new catalog entries. No imports beyond types,
// so the tests run it directly (npm run test:codes).

export const RARITY_CODES: RarityCode[] = ["C", "R", "U"];

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** A set's slug: brand then set name, without repeating the brand
 *  ("Star Wars" + "Star Wars Stained Glass" -> star-wars-stained-glass). */
export function setSlug(brand: string, setName: string) {
  const b = slugify(brand);
  let rest = slugify(setName);
  if (rest === b) rest = "";
  else if (rest.startsWith(b + "-")) rest = rest.slice(b.length + 1);
  return [b, rest].filter(Boolean).join("-");
}

const CODE_RE = /^([A-Z0-9]+)-([A-Z0-9]+)-([A-Z])(\d+)-([A-Z0-9]+)$/;

/**
 * Item codes for a new set: BRAND-SERIES-<rarity><n>-TYPE, where n counts the
 * set's designs in that rarity, carrying on from codes already in use (a
 * second set in the same series and brand continues at C4, R3...).
 * `designs[i]` lists the rarities design i comes in.
 */
export function itemCodes(
  prefix: { brand: string; series: string; dropType: string },
  designs: RarityCode[][],
  existing: Iterable<string>,
): { rarity: RarityCode; variant: number; code: string }[][] {
  const start: Record<string, number> = {};
  for (const code of existing) {
    const m = CODE_RE.exec(code);
    if (!m || m[1] !== prefix.brand || m[2] !== prefix.series || m[5] !== prefix.dropType) continue;
    start[m[3]] = Math.max(start[m[3]] ?? 0, Number(m[4]));
  }
  const next = { ...start };
  return designs.map((rarities) =>
    rarities.map((rarity) => {
      const variant = (next[rarity] = (next[rarity] ?? 0) + 1);
      return { rarity, variant, code: `${prefix.brand}-${prefix.series}-${rarity}${variant}-${prefix.dropType}` };
    }),
  );
}
