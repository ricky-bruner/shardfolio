import type { Holding } from "./collection";

/**
 * What two collectors could swap, based only on wishlists and duplicates:
 * a spare is any shard someone owns more than one of. Shardfolio only points
 * out matches; collectors arrange the trade themselves.
 */
export type TradeMatch = {
  /** Their spares that are on your wishlist. */
  forYou: number[];
  /** Your spares that are on their wishlist. */
  fromYou: number[];
};

export const NO_MATCH: TradeMatch = { forYou: [], fromYou: [] };

export function tradeMatch(
  theirs: { spares: Iterable<number>; wishes: Iterable<number> },
  mine: (shardId: number) => Holding,
): TradeMatch {
  const forYou = [...theirs.spares].filter((id) => mine(id).on_wishlist);
  const fromYou = [...theirs.wishes].filter((id) => mine(id).qty_owned > 1);
  return { forYou, fromYou };
}

/** Their spares and wishlist, from a full collection. */
export function tradeLists(holdings: Map<number, Holding>) {
  const spares: number[] = [];
  const wishes: number[] = [];
  for (const [id, h] of holdings) {
    if (h.qty_owned > 1) spares.push(id);
    if (h.on_wishlist) wishes.push(id);
  }
  return { spares, wishes };
}

/** For sorting: two-way matches first, then by how much could change hands. */
export function tradeScore(m: TradeMatch) {
  const both = m.forYou.length > 0 && m.fromYou.length > 0 ? 1000 : 0;
  return both + m.forYou.length + m.fromYou.length;
}
