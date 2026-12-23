import type { Holding } from "./collection";
import type { SharedCopy } from "./myEditions";

/**
 * What two collectors could swap, based on wishlists and spares. A spare is
 * a shard offered for trade; for a collector who hasn't offered anything,
 * any shard they own more than one of. Limited Editions count only when a
 * copy is offered for trade. Matches cross over: a shard for an edition is
 * fine. Shardfolio only points out matches;
 * collectors arrange the trade themselves.
 */
export type TradeMatch = {
  /** Their spares that are on your wishlist. */
  forYou: number[];
  /** Your spares that are on their wishlist. */
  fromYou: number[];
  /** The same, for Limited Editions (Displate numbers). */
  editionsForYou: number[];
  editionsFromYou: number[];
};

export const NO_MATCH: TradeMatch = { forYou: [], fromYou: [], editionsForYou: [], editionsFromYou: [] };

/** Everything that could go each way, shards and editions together. */
export const matchCounts = (m: TradeMatch) => ({
  forYou: m.forYou.length + m.editionsForYou.length,
  fromYou: m.fromYou.length + m.editionsFromYou.length,
});

/** Limited Editions with a copy up for trade, each once. */
export const editionSpares = (copies: Pick<SharedCopy, "displate_id" | "offer">[]) => [
  ...new Set(copies.filter((c) => c.offer === "trade" || c.offer === "either").map((c) => c.displate_id)),
];

type EditionLists = { spares: Iterable<number>; wishes: Iterable<number> };
const NO_EDITIONS: EditionLists = { spares: [], wishes: [] };

export function tradeMatch(
  theirs: { spares: Iterable<number>; wishes: Iterable<number> },
  mine: { spares: Set<number>; get: (shardId: number) => Holding },
  theirEditions = NO_EDITIONS,
  myEditions = NO_EDITIONS,
): TradeMatch {
  const forYou = [...theirs.spares].filter((id) => mine.get(id).on_wishlist);
  const fromYou = [...theirs.wishes].filter((id) => mine.spares.has(id));
  const myWishes = new Set(myEditions.wishes);
  const mySpares = new Set(myEditions.spares);
  return {
    forYou,
    fromYou,
    editionsForYou: [...theirEditions.spares].filter((id) => myWishes.has(id)),
    editionsFromYou: [...theirEditions.wishes].filter((id) => mySpares.has(id)),
  };
}

/** Their spares and wishlist, from a full collection. */
export function tradeLists(holdings: Map<number, Holding>) {
  const spares: number[] = [];
  const wishes: number[] = [];
  let offers = false;
  for (const h of holdings.values()) if (h.offer) offers = true;
  for (const [id, h] of holdings) {
    const spare = offers ? h.offer === "trade" || h.offer === "either" : h.qty_owned > 1;
    if (spare) spares.push(id);
    if (h.on_wishlist) wishes.push(id);
  }
  return { spares, wishes };
}

/** For sorting: two-way matches first, then by how much could change hands. */
export function tradeScore(m: TradeMatch) {
  const { forYou, fromYou } = matchCounts(m);
  return (forYou > 0 && fromYou > 0 ? 1000 : 0) + forYou + fromYou;
}
