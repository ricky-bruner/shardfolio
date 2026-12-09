import type { ShowcaseStyle } from "./auth";
import type { Holding } from "./collection";
import { supabase } from "./supabase";

/** What anyone may see of a public collector's profile. */
export type CollectorProfile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  is_public: boolean;
  showcase_style: ShowcaseStyle;
  created_at: string;
};

/** One row of the collector_cards view (the Community directory). */
export type CollectorCard = {
  username: string;
  display_name: string | null;
  bio: string | null;
  showcase_style: ShowcaseStyle;
  joined_at: string;
  unique_owned: number;
  duplicates: number;
  sets_complete: number;
  wishlist_count: number;
  idea_count: number;
  last_active_at: string;
  showcase_ids: number[];
  /** The layout and background the collector picked for this card. */
  card_style?: ShowcaseStyle;
  card_background?: string;
  /** Shards they own more than one of, and their wishlist (trade matching). */
  spare_ids?: number[];
  wish_ids?: number[];
};

export type Collector = {
  profile: CollectorProfile;
  holdings: Map<number, Holding>;
  misprints: Map<number, number>;
};

const USERNAME = /^[a-z0-9_]{3,24}$/;

/** A collector's public page. Usernames are the address: /collector/?u=name */
export function collectorHref(username: string) {
  return `/collector/?u=${encodeURIComponent(username)}`;
}

/**
 * A collector's profile and collection, or null if there's no such username
 * or the profile is private (the database won't say which). Your own
 * profile loads even while private.
 */
export async function loadCollector(username: string): Promise<Collector | null> {
  const name = username.trim().toLowerCase();
  if (!USERNAME.test(name)) return null;
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, is_public, showcase_style, created_at")
    .eq("username", name)
    .maybeSingle<CollectorProfile>();
  if (error) throw error;
  if (!profile) return null;
  const [shards, misprints] = await Promise.all([
    supabase
      .from("user_shards")
      .select("shard_id, qty_owned, qty_for_trade, on_wishlist, is_favorite, favorite_rank")
      .eq("user_id", profile.id)
      .range(0, 9999),
    supabase
      .from("user_misprints")
      .select("misprint_id, quantity")
      .eq("user_id", profile.id)
      .range(0, 9999),
  ]);
  if (shards.error) throw shards.error;
  const holdings = new Map<number, Holding>();
  for (const row of shards.data ?? []) {
    holdings.set(Number(row.shard_id), {
      qty_owned: row.qty_owned,
      qty_for_trade: row.qty_for_trade,
      on_wishlist: row.on_wishlist,
      is_favorite: row.is_favorite,
      favorite_rank: row.favorite_rank,
    });
  }
  const owned = new Map<number, number>();
  for (const row of misprints.data ?? []) owned.set(Number(row.misprint_id), row.quantity);
  return { profile, holdings, misprints: owned };
}

export async function loadCollectorCards(): Promise<CollectorCard[]> {
  const { data, error } = await supabase
    .from("collector_cards")
    .select("*")
    .order("unique_owned", { ascending: false })
    .limit(1000)
    .returns<CollectorCard[]>();
  if (error) throw error;
  return (data ?? []).map((c) => ({
    ...c,
    showcase_ids: (c.showcase_ids ?? []).map(Number),
    spare_ids: (c.spare_ids ?? []).map(Number),
    wish_ids: (c.wish_ids ?? []).map(Number),
  }));
}

/** Whether a username has a public page (for linking to it). */
export async function isPublicCollector(username: string): Promise<boolean> {
  const { data } = await supabase
    .from("collector_cards")
    .select("username")
    .eq("username", username)
    .maybeSingle();
  return !!data;
}

export function joinedLabel(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}
