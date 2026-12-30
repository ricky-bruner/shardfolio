import type { EbayMarketListing } from "./ebay";
import { supabase } from "./supabase";

/** A live eBay listing for a Limited Edition (filled in by the ebay-sync job). */
export type EditionListing = EbayMarketListing & { displate_id: number };

const COLUMNS =
  "item_id, displate_id, title, price, currency, shipping, price_usd, shipping_usd, auction, best_offer, ends_at, " +
  "listed_at, country, url, image_url, first_seen_at, last_seen_at";

/** Every row of a query: the database returns at most 1,000 at a time. */
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string; code: string } | null }>,
): Promise<{ data: T[]; error: { message: string; code: string } | null }> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) return { data: [], error };
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return { data: rows, error: null };
  }
}
const PAGE = 1000;

const num = (v: number | null) => (v === null ? null : Number(v));

/**
 * Listings matched to an edition, newest on eBay first: every one, or one
 * edition's. Null before the edition listings migration has run.
 */
export async function loadEditionListings(id?: number): Promise<EditionListing[] | null> {
  // An auction can end between the sync's visits.
  const now = new Date().toISOString();
  const { data, error } = await allRows<EditionListing>((from, to) => {
    let query = supabase
      .from("edition_listings")
      .select(COLUMNS)
      .not("displate_id", "is", null)
      .or(`ends_at.is.null,ends_at.gt.${now}`)
      .order("listed_at", { ascending: false, nullsFirst: false })
      .order("item_id")
      .range(from, to);
    if (id !== undefined) query = query.eq("displate_id", id);
    return query.returns<EditionListing[]>();
  });
  if (error?.code === "PGRST205") return null;
  if (error) throw new Error(error.message);
  return data.map((l) => ({
    ...l,
    displate_id: Number(l.displate_id),
    price: Number(l.price),
    shipping: num(l.shipping),
    price_usd: num(l.price_usd),
    shipping_usd: num(l.shipping_usd),
    // Only shards are matched to sets and lots.
    shard_id: null,
    set_id: null,
    set_rarity: null,
    lot_shard_ids: null,
  }));
}

// --- Admins: checking the matches ---------------------------------------------

export type EditionReviewListing = {
  item_id: string;
  title: string;
  price: number;
  currency: string;
  country: string | null;
  url: string;
  image_url: string | null;
  displate_id: number | null;
  matched_by: "name" | "manual" | null;
  /** An admin has decided on it: matched, or not one edition. */
  decided: boolean;
};
export type EditionAlias = { id: number; displate_id: number; alias: string };

/** Every listing and nickname, matched or not. Null before the migration has run. */
export async function loadEditionReview(): Promise<{ listings: EditionReviewListing[]; aliases: EditionAlias[] } | null> {
  const [listings, manual, aliases] = await Promise.all([
    allRows<Omit<EditionReviewListing, "decided">>((from, to) =>
      supabase
        .from("edition_listings")
        .select("item_id, title, price, currency, country, url, image_url, displate_id, matched_by")
        .order("title")
        .order("item_id")
        .range(from, to)
        .returns<Omit<EditionReviewListing, "decided">[]>(),
    ),
    allRows<{ item_id: string }>((from, to) =>
      supabase.from("edition_manual_matches").select("item_id").order("item_id").range(from, to),
    ),
    allRows<EditionAlias>((from, to) =>
      supabase.from("edition_aliases").select("id, displate_id, alias").order("alias").order("id").range(from, to),
    ),
  ]);
  const error = listings.error ?? manual.error ?? aliases.error;
  if (error?.code === "PGRST205") return null;
  if (error) throw new Error(error.message);
  const decided = new Set(manual.data.map((m) => m.item_id));
  return {
    listings: listings.data.map((l) => ({ ...l, price: Number(l.price), decided: decided.has(l.item_id) })),
    aliases: aliases.data,
  };
}

/** Match a listing to an edition, or with null mark it as not one. Returns an error message, if any. */
export async function matchEditionListing(itemId: string, displateId: number | null): Promise<string | null> {
  const { error } = await supabase.rpc("admin_match_edition_listing", { p_item_id: itemId, p_displate_id: displateId });
  return error?.message ?? null;
}

export async function clearEditionMatch(itemId: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_clear_edition_match", { p_item_id: itemId });
  return error?.message ?? null;
}

export async function addEditionAlias(displateId: number, alias: string): Promise<EditionAlias | { error: string }> {
  const { data, error } = await supabase
    .from("edition_aliases")
    .insert({ displate_id: displateId, alias: alias.trim() })
    .select("id, displate_id, alias")
    .single();
  if (error) return { error: error.code === "23505" ? "That edition already has this nickname." : error.message };
  return data;
}

export async function removeEditionAlias(id: number): Promise<string | null> {
  const { error } = await supabase.from("edition_aliases").delete().eq("id", id);
  return error?.message ?? null;
}
