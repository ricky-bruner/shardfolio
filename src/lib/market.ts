"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { CatalogShard } from "./catalog";
import type { Offer } from "./collection";
import { supabase } from "./supabase";

/** One row of `shard_values`: a shard's value from reported sales. */
export type ShardValue = {
  shard_id: number;
  /** Median of the last five reports (one copy's price), in US dollars. */
  value: number;
  /** Copies sold across every report. */
  sales: number;
  /** Reports the value rests on. */
  reports: number;
  low: number;
  high: number;
  last_sold_on: string;
};

export type Venue = "ebay" | "mercari" | "private" | "other";

export const VENUE_LABEL: Record<Venue, string> = {
  ebay: "eBay",
  mercari: "Mercari",
  private: "Private sale",
  other: "Elsewhere",
};

/** One row of `shard_sales_public`: a reported sale, without who reported it. */
export type ShardSale = {
  id: number;
  shard_id: number;
  price: number;
  sold_on: string;
  venue: Venue;
  listing_url: string | null;
  is_mine: boolean;
  /** Copies sold at this price each. */
  quantity: number;
};

// --- values: loaded once per visit, shared by every component ----------------

type ValueMap = Map<number, ShardValue>;
let values: ValueMap | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

async function fetchValues() {
  const { data, error } = await supabase.from("shard_values").select("*");
  if (error) throw error;
  const next: ValueMap = new Map();
  for (const r of data ?? []) {
    next.set(Number(r.shard_id), {
      shard_id: Number(r.shard_id),
      value: Number(r.value),
      sales: Number(r.sales),
      // Until the quantity migration runs there is no reports column.
      reports: Number(r.reports ?? r.sales),
      low: Number(r.low),
      high: Number(r.high),
      last_sold_on: r.last_sold_on,
    });
  }
  values = next;
  listeners.forEach((l) => l());
}

function ensureValues() {
  loading ??= fetchValues().catch(() => {
    // Leave values unset; the next component to mount tries again.
    loading = null;
  });
}

/** Reload values after a report was added or removed. */
export function refreshValues() {
  loading = fetchValues().catch(() => {
    loading = null;
  });
  return loading;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Every shard's value, or null while loading. */
export function useShardValues(): ValueMap | null {
  useEffect(ensureValues, []);
  return useSyncExternalStore(
    subscribe,
    () => values,
    () => null,
  );
}

// --- sales --------------------------------------------------------------------

export async function loadSales(shardId: number): Promise<ShardSale[]> {
  const { data, error } = await supabase
    .from("shard_sales_public")
    .select("*")
    .eq("shard_id", shardId)
    .order("sold_on", { ascending: false })
    .order("id", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    id: Number(r.id),
    shard_id: Number(r.shard_id),
    price: Number(r.price),
    quantity: Number(r.quantity ?? 1),
  }));
}

export type SaleReport = {
  shardId: number;
  /** One copy's price. */
  price: number;
  quantity: number;
  soldOn: string;
  venue: Venue;
  listingUrl: string | null;
};

export async function reportSale(userId: string, r: SaleReport) {
  const { error } = await supabase.from("shard_sales").insert({
    reporter_id: userId,
    shard_id: r.shardId,
    price: r.price,
    quantity: r.quantity,
    sold_on: r.soldOn,
    venue: r.venue,
    listing_url: r.listingUrl,
  });
  if (error) throw new Error(saleError(error));
  await refreshValues();
}

export async function deleteSale(id: number) {
  const { error } = await supabase.from("shard_sales").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await refreshValues();
}

export function saleError(e: { code?: string; message: string }) {
  if (e.code === "23505") return "That sale is already on record.";
  if (e.code === "23514") return "Check the price, date and link.";
  // Messages raised by the sale check triggers are written for people.
  return e.message;
}

/**
 * What a collection is worth at today's values: every copy owned, counting
 * only shards that have sold. `unpriced` is how many owned shards haven't.
 */
export function collectionWorth(
  holdings: Map<number, { qty_owned: number }>,
  values: Map<number, ShardValue>,
) {
  let value = 0;
  let unpriced = 0;
  for (const [id, h] of holdings) {
    if (h.qty_owned <= 0) continue;
    const v = values.get(id);
    if (v) value += v.value * h.qty_owned;
    else unpriced++;
  }
  return { value: Math.round(value * 100) / 100, unpriced };
}

// --- offers: who has a shard for trade or sale -------------------------------

export type ShardOffer = {
  shard_id: number;
  username: string;
  display_name: string | null;
  ships_from: string | null;
  offer: Offer;
  quantity: number;
  asking_price: number | null;
  is_mine: boolean;
  /** Their Mercari or eBay listing, if they linked one. */
  listing_url: string | null;
};

export const OFFER_LABEL: Record<Offer, string> = {
  trade: "For trade",
  sale: "For sale",
  either: "For sale or trade",
};

/** Tidy a pasted Mercari or eBay item link (tracking bits off); null if
 *  it isn't one. */
export function tidyListingUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m)\./, "");
  if (host === "mercari.com") {
    const m = u.pathname.match(/^\/us\/item\/(m\d{6,15})\/?$/i);
    return m ? `https://www.mercari.com/us/item/${m[1].toLowerCase()}/` : null;
  }
  // Any eBay site: item numbers are the same everywhere, so every link to
  // one listing tidies to the same ebay.com address.
  if (/^ebay\.(com|co\.uk|de|fr|it|es|ca|com\.au|ie|at|ch|nl|be)$/.test(host)) {
    const m = u.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{9,15})\/?$/);
    return m ? `https://www.ebay.com/itm/${m[1]}` : null;
  }
  return null;
}

/** "Mercari" or "eBay", for a tidied listing link. */
export function listingSite(url: string) {
  return url.includes("mercari.com") ? "Mercari" : "eBay";
}

/** Public collectors offering this shard, cheapest asking price first. */
export async function loadOffers(shardId: number): Promise<ShardOffer[]> {
  const { data, error } = await supabase
    .from("shard_offers")
    .select("shard_id, username, display_name, ships_from, offer, quantity, asking_price, is_mine, listing_url")
    .eq("shard_id", shardId)
    .order("asking_price", { ascending: true, nullsFirst: false })
    .order("updated_at", { ascending: false });
  // Before the offers migration has run there's no view: nobody to list.
  if (error) return [];
  return (data ?? []).map((r) => ({
    ...r,
    shard_id: Number(r.shard_id),
    quantity: Number(r.quantity),
    asking_price: r.asking_price == null ? null : Number(r.asking_price),
  }));
}

/** Every public offer, newest first, for the Marketplace page. */
export async function loadAllOffers(): Promise<(ShardOffer & { updated_at: string })[]> {
  const { data, error } = await supabase
    .from("shard_offers")
    .select("shard_id, username, display_name, ships_from, offer, quantity, asking_price, is_mine, listing_url, updated_at")
    .order("updated_at", { ascending: false })
    .range(0, 1999);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    shard_id: Number(r.shard_id),
    quantity: Number(r.quantity),
    asking_price: r.asking_price == null ? null : Number(r.asking_price),
  }));
}

const regionNames =
  typeof Intl !== "undefined" && "DisplayNames" in Intl
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

/** "US" -> "United States". */
export function countryName(code: string) {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Countries for the "ships from" picker: the common ones for shards. */
export const SHIP_COUNTRIES = [
  "US", "CA", "MX", "GB", "IE", "DE", "FR", "NL", "BE", "LU", "ES", "PT", "IT",
  "AT", "CH", "PL", "CZ", "SE", "DK", "NO", "FI", "AU", "NZ", "JP", "KR", "SG",
  "BR", "ZA",
];

// --- display ------------------------------------------------------------------

/** $25, $24.50, $1,240. */
export function formatUsd(n: number) {
  const cents = !Number.isInteger(n) && n < 1000 ? 2 : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents,
    maximumFractionDigits: cents,
  }).format(n);
}

/** What collectors would type to find this shard on a marketplace. */
export function searchTerms(s: CatalogShard) {
  const tier = s.rarity_code === "U" ? " ultra rare" : s.rarity_code === "R" ? " rare" : "";
  return `displate shard ${s.creator} ${s.display_name}${tier}`;
}

export function marketSearches(s: CatalogShard) {
  const q = encodeURIComponent(searchTerms(s));
  return [
    { label: "eBay listings", href: `https://www.ebay.com/sch/i.html?_nkw=${q}` },
    { label: "eBay sold", href: `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1` },
    { label: "Mercari", href: `https://www.mercari.com/search/?keyword=${q}` },
  ];
}

/** Today as yyyy-mm-dd in the visitor's time zone, for the date field. */
export function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
