import { supabase } from "./supabase";

/**
 * Displate artist links: a collector who is also a Displate artist links
 * their artist page from their account. An admin approves each link before
 * it shows; then their collector page links to their Displate shop and
 * backing plates of their designs credit them.
 */
export type ArtistLinkStatus = "pending" | "approved" | "rejected";
export type ArtistLink = {
  artist_nick: string;
  status: ArtistLinkStatus;
  review_note: string | null;
  reviewed_at: string | null;
};

export const ARTIST_NICK = /^[A-Za-z0-9_.-]{1,60}$/;

export const displateArtistUrl = (nick: string) => `https://displate.com/artist/${encodeURIComponent(nick)}`;

/**
 * The artist name from what was pasted: a displate.com/artist/<name> link
 * (with or without https://, www. or a trailing path) or the bare name.
 * Null when it isn't one.
 */
export function parseArtistNick(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const m = /^(?:https?:\/\/)?(?:www\.)?displate\.com\/artist\/([^/?#\s]+)/i.exec(s);
  const nick = m ? decodeURIComponent(m[1]) : s.replace(/^@/, "");
  return ARTIST_NICK.test(nick) ? nick : null;
}

/** Your own link, whatever its state; null for none, undefined before the migration. */
export async function loadMyArtistLink(userId: string): Promise<ArtistLink | null | undefined> {
  const { data, error } = await supabase
    .from("artist_links")
    .select("artist_nick, status, review_note, reviewed_at")
    .eq("user_id", userId)
    .maybeSingle<ArtistLink>();
  if (error) return undefined;
  return data ?? null;
}

/** A collector's approved artist name, if they have one. */
export async function loadApprovedArtist(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("artist_links")
    .select("artist_nick")
    .eq("user_id", userId)
    .eq("status", "approved")
    .maybeSingle<{ artist_nick: string }>();
  if (error) return null;
  return data?.artist_nick ?? null;
}

/**
 * Save your artist link. A new or changed link (or a turned-down one saved
 * again) goes to an admin for review.
 */
export async function saveArtistLink(userId: string, nick: string, exists: boolean): Promise<string | null> {
  const { error } = exists
    ? await supabase.from("artist_links").update({ artist_nick: nick }).eq("user_id", userId)
    : await supabase.from("artist_links").insert({ artist_nick: nick });
  if (!error) return null;
  if (/username/i.test(error.message)) return "Pick a username first.";
  return error.code === "23514"
    ? "That doesn't look like a Displate artist name."
    : "Couldn't save your artist page. Please try again.";
}

export async function removeArtistLink(userId: string): Promise<string | null> {
  const { error } = await supabase.from("artist_links").delete().eq("user_id", userId);
  return error ? "Couldn't remove your artist page. Please try again." : null;
}

// --- Admin -------------------------------------------------------------------

export type AdminArtistLink = {
  user_id: string;
  username: string | null;
  artist_nick: string;
  status: ArtistLinkStatus;
  review_note: string | null;
  created_at: string;
  updated_at: string;
  /** Designs Shardfolio knows by this artist (from links collectors pasted). */
  designs: number;
  /** Backing plates made from those designs. */
  plates: number;
  /** Another collector already approved for this artist. */
  taken_by: string | null;
};

/** Every link, waiting ones first. Empty before the migration. */
export async function loadArtistLinks(): Promise<AdminArtistLink[]> {
  const { data, error } = await supabase.rpc("admin_artist_links");
  if (error) {
    if (error.code === "PGRST202") return [];
    throw new Error(error.message);
  }
  return data as AdminArtistLink[];
}

/** Approve a link, or turn it down with a note its owner sees. */
export async function reviewArtistLink(userId: string, approve: boolean, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_review_artist_link", { target: userId, approve, why: why || null });
  return error ? error.message : null;
}

// --- Verified artists ----------------------------------------------------------
// Displate's own list of verified creators, read weekly by artist-sync.

export const ARTISTS_PATH = "/artists/";

/** One of an artist's artworks, as Displate's list shows it. */
export type ArtistSample = { id: number; title: string; image_url: string; wide: boolean };
export type ListedArtist = {
  author_id: number;
  nick: string;
  display_name: string;
  avatar_url: string | null;
  artworks_count: number;
  samples: ArtistSample[];
};
export type ArtistSort = "displate" | "name" | "works";
export const ARTISTS_PER_PAGE = 24;

/** Verified artists matching every word, from `skip` on, and how many match in all. */
export async function searchArtists(q: string, sort: ArtistSort, skip = 0): Promise<{ artists: ListedArtist[]; total: number }> {
  const { data, error } = await supabase.rpc("search_artists", { q, sort, skip, how_many: ARTISTS_PER_PAGE });
  if (error) throw new Error(error.message);
  const rows = data as (ListedArtist & { total: number })[];
  return { artists: rows, total: Number(rows[0]?.total ?? 0) };
}

export type ArtistSync = {
  artists: number;
  hidden: Pick<ListedArtist, "author_id" | "nick" | "display_name">[];
  sweep: {
    started_at: string;
    finished_at: string | null;
    next_page: number;
    total: number;
    added: number;
    last_run_at: string | null;
    error: string | null;
  } | null;
};

/** Admins: how reading the list is going, and who's hidden. Null before the migration. */
export async function loadArtistSync(): Promise<ArtistSync | null> {
  const { data, error } = await supabase.rpc("admin_artist_sync");
  if (error) {
    if (error.code === "PGRST202") return null;
    throw new Error(error.message);
  }
  return data as ArtistSync;
}

/** Admins: take an artist off Shardfolio, or put them back. */
export async function hideArtist(authorId: number, hide: boolean, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_hide_artist", { artist: authorId, hide, why });
  return error ? error.message : null;
}
