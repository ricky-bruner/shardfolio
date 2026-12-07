import type { CatalogSet, CatalogShard } from "./catalog";
import type { Holding } from "./collection";

export type SetProgress = {
  /** Shards (finishes) owned / total. */
  owned: number;
  total: number;
  /** Designs with at least one finish owned / total designs. */
  designsOwned: number;
  designsTotal: number;
  complete: boolean;
};

export function setProgress(
  set: CatalogSet,
  get: (shardId: number) => Holding,
): SetProgress {
  const ownedDesigns = new Set<number>();
  let owned = 0;
  for (const s of set.shards) {
    if (get(s.shard_id).qty_owned > 0) {
      owned++;
      ownedDesigns.add(s.design_id);
    }
  }
  return {
    owned,
    total: set.shards.length,
    designsOwned: ownedDesigns.size,
    designsTotal: set.designCount,
    complete: owned === set.shards.length,
  };
}

export function progressLabel(set: CatalogSet, p: SetProgress) {
  return set.multiFinish
    ? `Designs ${p.designsOwned}/${p.designsTotal} · Finishes ${p.owned}/${p.total}`
    : `${p.owned}/${p.total}`;
}

export type OwnershipFilter = "all" | "owned" | "missing" | "wishlist" | "trade";

export function matchesOwnership(
  shard: CatalogShard,
  filter: OwnershipFilter,
  get: (shardId: number) => Holding,
) {
  const h = get(shard.shard_id);
  switch (filter) {
    case "owned":
      return h.qty_owned > 0;
    case "missing":
      return h.qty_owned === 0;
    case "wishlist":
      return h.on_wishlist;
    case "trade":
      return h.qty_owned > 1 || h.qty_for_trade > 0;
    default:
      return true;
  }
}
