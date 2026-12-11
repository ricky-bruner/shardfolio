import { supabase } from "./supabase";

/** A live eBay listing matched to a shard (filled in by the ebay-sync job). */
export type EbayListing = {
  item_id: string;
  title: string;
  price: number;
  currency: string;
  /** Flat shipping cost; null when eBay doesn't give one. */
  shipping: number | null;
  auction: boolean;
  best_offer: boolean;
  ends_at: string | null;
  country: string | null;
  url: string;
  image_url: string | null;
  last_seen_at: string;
  /** Set when the listing is a whole Limited Drop set rather than one shard. */
  set_id: number | null;
  /** That set's finish, if the title says. */
  set_rarity: string | null;
  /** A lot: several named shards sold together for one price. */
  lot_shard_ids: number[] | null;
  /** Price and shipping in US dollars at the day's rate; null if unknown. */
  price_usd: number | null;
  shipping_usd: number | null;
};

/** Any current listing, matched or not, for the Marketplace's eBay tab. */
export type EbayMarketListing = EbayListing & {
  shard_id: number | null;
  listed_at: string | null;
  first_seen_at: string;
};

/** Every current listing in US dollars, newest on eBay first. */
export async function loadAllEbayListings(): Promise<EbayMarketListing[]> {
  const { data, error } = await supabase
    .from("ebay_listings")
    .select(
      "item_id, shard_id, set_id, set_rarity, lot_shard_ids, title, price, currency, shipping, price_usd, shipping_usd, auction, best_offer, ends_at, country, url, image_url, listed_at, first_seen_at, last_seen_at",
    )
    .limit(5000);
  if (error) throw error;
  return (data ?? [])
    .map(numbers)
    .sort((a, b) => listedOn(b).localeCompare(listedOn(a)));
}

/** When a listing went up: eBay's date, or when the sync first saw it. */
export function listedOn(l: { listed_at: string | null; first_seen_at: string }) {
  return l.listed_at ?? l.first_seen_at;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
function numbers<T extends { price: unknown; shipping: unknown; price_usd: unknown; shipping_usd: unknown }>(l: T) {
  return { ...l, price: Number(l.price), shipping: num(l.shipping), price_usd: num(l.price_usd), shipping_usd: num(l.shipping_usd) };
}

/** Price plus shipping in US dollars, for sorting; listings without a
 *  dollar figure sort last. */
export function totalUsd(l: Pick<EbayListing, "price_usd" | "shipping_usd">) {
  return l.price_usd === null ? Infinity : l.price_usd + (l.shipping_usd ?? 0);
}

/** An amount in the listing's own currency ("£20", "€18.50"). */
export function formatMoney(n: number, currency: string) {
  const cents = !Number.isInteger(n) && n < 1000 ? 2 : 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: cents,
      maximumFractionDigits: cents,
    }).format(n);
  } catch {
    return `${n} ${currency}`;
  }
}

/** Listings for one shard, cheapest (with shipping, in dollars) first:
 *  the shard on its own, and whole sets of its finish that include it. */
/** The other shards in a lot, named for the shard panel. */
export type LotShard = { shard_id: number; display_name: string; rarity_code: string };
export type ShardEbayListing = EbayListing & { lot: LotShard[] };

/** One shard's listings: its own, its set's, then lots it's in. Lots come
 *  last, since their price covers several shards. */
export async function loadEbayListings(shard: {
  shard_id: number;
  set_id: number;
  rarity_code: string;
}): Promise<ShardEbayListing[]> {
  const { data, error } = await supabase
    .from("ebay_listings")
    .select(
      "item_id, set_id, set_rarity, lot_shard_ids, title, price, currency, shipping, price_usd, shipping_usd, auction, best_offer, ends_at, country, url, image_url, last_seen_at",
    )
    .or(
      `shard_id.eq.${shard.shard_id},lot_shard_ids.cs.{${shard.shard_id}},and(set_id.eq.${shard.set_id},or(set_rarity.is.null,set_rarity.eq.${shard.rarity_code}))`,
    );
  if (error) throw error;
  const list = (data ?? []).map(numbers);
  const others = [...new Set(list.flatMap((l) => l.lot_shard_ids ?? []))].filter((id) => id !== shard.shard_id);
  const names = new Map<number, LotShard>();
  if (others.length) {
    const { data: rows } = await supabase
      .from("shard_catalog")
      .select("shard_id, display_name, rarity_code")
      .in("shard_id", others);
    for (const r of (rows ?? []) as LotShard[]) names.set(r.shard_id, r);
  }
  return list
    .map((l) => ({
      ...l,
      lot: (l.lot_shard_ids ?? []).filter((id: number) => id !== shard.shard_id).flatMap((id: number) => names.get(id) ?? []),
    }))
    .sort((a, b) => Number(!!a.lot_shard_ids) - Number(!!b.lot_shard_ids) || totalUsd(a) - totalUsd(b));
}

/** "3 hours ago", for when the listings were last checked. */
export function ago(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  return `${Math.round(hours / 24)} days ago`;
}
