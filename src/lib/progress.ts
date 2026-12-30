import { RARITY_LABEL, type CatalogSet, type CatalogShard, type RarityCode } from "./catalog";
import type { Holding } from "./collection";

/** One rarity's run of designs in a Limited Drop (e.g. all six Rares). */
export type RarityTier = {
  code: RarityCode;
  label: string;
  /** Finish name shared by the tier, e.g. "textured + holo". */
  finish: string | null;
  shards: CatalogShard[];
  owned: number;
  total: number;
  complete: boolean;
};

export type SetProgress = {
  /**
   * Owned / total for the progress bar. For Limited Drops this is the rarity
   * tier closest to completion, because collectors aim for one full rarity
   * set rather than every finish.
   */
  owned: number;
  total: number;
  complete: boolean;
  /** Limited Drops only: one entry per rarity, Common first. */
  tiers: RarityTier[];
  /** Limited Drops only: the tier closest to completion. */
  best: RarityTier | null;
};

const RARITY_ORDER: RarityCode[] = ["C", "R", "U"];

/** Split a set's shards into rarity tiers (Common, Rare, Ultra-Rare). */
export function rarityTiers(
  shards: CatalogShard[],
  get?: (shardId: number) => Holding,
): RarityTier[] {
  return RARITY_ORDER.map((code) => {
    const list = shards.filter((s) => s.rarity_code === code);
    const owned = get ? list.filter((s) => get(s.shard_id).qty_owned > 0).length : 0;
    return {
      code,
      label: RARITY_LABEL[code] ?? code,
      finish: list[0]?.finish ?? null,
      shards: list,
      owned,
      total: list.length,
      complete: list.length > 0 && owned === list.length,
    };
  }).filter((t) => t.total > 0);
}

export function setProgress(
  set: CatalogSet,
  get: (shardId: number) => Holding,
): SetProgress {
  if (set.multiFinish) {
    const tiers = rarityTiers(set.shards, get);
    // Closest to done; ties go to the rarer tier.
    const best = tiers.reduce<RarityTier | null>(
      (top, t) => (!top || t.owned / t.total >= top.owned / top.total ? t : top),
      null,
    );
    return {
      owned: best?.owned ?? 0,
      total: best?.total ?? 0,
      complete: tiers.some((t) => t.complete),
      tiers,
      best,
    };
  }
  const owned = set.shards.filter((s) => get(s.shard_id).qty_owned > 0).length;
  return {
    owned,
    total: set.shards.length,
    complete: !set.single && owned === set.shards.length,
    tiers: [],
    best: null,
  };
}

/** "4/6", or for Limited Drops the leading tier, e.g. "Rare 4/6". */
export function progressLabel(p: SetProgress) {
  if (p.best) {
    const done = p.tiers.filter((t) => t.complete).map((t) => t.label);
    if (done.length) return `${done.join(" + ")} complete ✓`;
    return `${p.best.label} ${p.best.owned}/${p.best.total}`;
  }
  return `${p.owned}/${p.total}`;
}

export type OwnershipFilter = "all" | "owned" | "missing" | "favorites" | "wishlist" | "trade";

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
    case "favorites":
      return h.is_favorite;
    case "wishlist":
      return h.on_wishlist;
    case "trade":
      return h.qty_owned > 1 || h.qty_for_trade > 0;
    default:
      return true;
  }
}
