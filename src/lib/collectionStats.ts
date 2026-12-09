import type { CatalogSet, CatalogShard } from "./catalog";
import { byFavoriteRank, type Holding } from "./collection";
import { setProgress } from "./progress";

/** How many favorites (or owned shards) the showcase shows. */
export const SHOWCASE_SIZE = 6;

const RARITY_ORDER: Record<string, number> = { U: 0, R: 1, C: 2 };

/** A repeatable shuffle key: the same shard and seed always rank the same. */
function shuffleRank(id: number, seed: number) {
  let h = (id ^ seed) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

export type CollectionStats = {
  total: number;
  unique: number;
  spares: number;
  wish: number;
  byRarity: Record<string, number>;
  complete: number;
};

/** The counts at the top of a collection page. */
export function collectionStats(
  allShards: CatalogShard[],
  releasedSets: CatalogSet[],
  get: (shardId: number) => Holding,
): CollectionStats {
  let total = 0;
  let unique = 0;
  let spares = 0;
  let wish = 0;
  const byRarity = { C: 0, R: 0, U: 0 } as Record<string, number>;
  for (const s of allShards) {
    const h = get(s.shard_id);
    if (h.qty_owned > 0) {
      unique++;
      total += h.qty_owned;
      spares += h.qty_owned - 1;
      byRarity[s.rarity_code] = (byRarity[s.rarity_code] ?? 0) + 1;
    }
    if (h.on_wishlist) wish++;
  }
  const complete = releasedSets.filter((set) => setProgress(set, get).complete).length;
  return { total, unique, spares, wish, byRarity, complete };
}

/**
 * The showcase: the collector's first favorites in their order, or else a
 * random pick (by `seed`) from what they own, rarest first.
 */
export function pickShowcase(
  allShards: CatalogShard[],
  get: (shardId: number) => Holding,
  seed: number,
): { shards: CatalogShard[]; favorites: boolean } {
  const usable = allShards.filter((s) => s.image_url && s.image_status !== "broken");
  const favorites = usable
    .filter((s) => get(s.shard_id).is_favorite)
    .sort((a, b) => byFavoriteRank(get(a.shard_id), get(b.shard_id)));
  if (favorites.length) {
    return { shards: favorites.slice(0, SHOWCASE_SIZE), favorites: true };
  }
  const picked = usable
    .filter((s) => get(s.shard_id).qty_owned > 0)
    .sort(
      (a, b) =>
        (RARITY_ORDER[a.rarity_code] ?? 3) - (RARITY_ORDER[b.rarity_code] ?? 3) ||
        shuffleRank(a.shard_id, seed) - shuffleRank(b.shard_id, seed),
    )
    .slice(0, SHOWCASE_SIZE);
  return { shards: picked, favorites: false };
}
