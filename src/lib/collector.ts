import type { WallSettings } from "./editionWall";
import type { PageSettings } from "./pageStyle";
import type { ShowcaseStyle } from "./auth";
import { selectHoldings, type Holding } from "./collection";
import { type CollectorEditions, loadCollectorEditions } from "./myEditions";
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
} & Partial<PageSettings> &
  Partial<WallSettings>;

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
  /** Limited Editions they have for trade, and on their wishlist. */
  edition_spare_ids?: number[];
  edition_wish_ids?: number[];
  /** Limited Editions they own, and up to three to show off. */
  edition_count?: number;
  edition_showcase_ids?: number[];
};

export type Collector = {
  profile: CollectorProfile;
  holdings: Map<number, Holding>;
  misprints: Map<number, number>;
  editions: CollectorEditions;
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
  const base = "id, username, display_name, bio, is_public, showcase_style, created_at";
  const fetchProfile = (cols: string) =>
    supabase.from("profiles").select(cols).eq("username", name).maybeSingle<CollectorProfile>();
  const page = `${base}, page_background, page_accent, page_title, page_default_tab, page_hidden_tabs`;
  const wall = `${page}, wall_picks, wall_style, wall_room, wall_nameplates, wall_spots`;
  let { data: profile, error } = await fetchProfile(`${wall}, wall_gap, wall_lines`);
  // Before the wall rows migration: standard rows.
  if (error?.code === "42703") ({ data: profile, error } = await fetchProfile(wall));
  // Before the wall migration: the standard wall.
  if (error?.code === "42703") ({ data: profile, error } = await fetchProfile(page));
  // Before the page customization migration: the page as standard.
  if (error?.code === "42703") ({ data: profile, error } = await fetchProfile(base));
  if (error) throw error;
  if (!profile) return null;
  const [shards, misprints, editions] = await Promise.all([
    selectHoldings(profile.id),
    supabase
      .from("user_misprints")
      .select("misprint_id, quantity")
      .eq("user_id", profile.id)
      .range(0, 9999),
    loadCollectorEditions(profile.id),
  ]);
  if (shards.error) throw shards.error;
  const holdings = shards.holdings ?? new Map<number, Holding>();
  const owned = new Map<number, number>();
  for (const row of misprints.data ?? []) owned.set(Number(row.misprint_id), row.quantity);
  return { profile, holdings, misprints: owned, editions };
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
    edition_spare_ids: (c.edition_spare_ids ?? []).map(Number),
    edition_wish_ids: (c.edition_wish_ids ?? []).map(Number),
    edition_count: c.edition_count ?? 0,
    edition_showcase_ids: (c.edition_showcase_ids ?? []).map(Number),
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
