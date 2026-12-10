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
};

/** Listings for one shard in US dollars, cheapest (with shipping) first. */
export async function loadEbayListings(shardId: number): Promise<EbayListing[]> {
  const { data, error } = await supabase
    .from("ebay_listings")
    .select("item_id, title, price, currency, shipping, auction, best_offer, ends_at, country, url, image_url, last_seen_at")
    .eq("shard_id", shardId)
    .eq("currency", "USD");
  if (error) throw error;
  const list = (data ?? []).map((l) => ({ ...l, price: Number(l.price), shipping: l.shipping === null ? null : Number(l.shipping) }));
  return list.sort((a, b) => a.price + (a.shipping ?? 0) - (b.price + (b.shipping ?? 0)));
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
