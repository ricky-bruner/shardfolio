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
  /** Who their AI Free seal comes from, if they have one. */
  ai_free: "artist" | "admin" | null;
};
export type ArtistSort = "displate" | "name" | "works";
export const ARTISTS_PER_PAGE = 24;

/** Verified artists matching every word, from `skip` on, and how many match in all. */
export async function searchArtists(
  q: string,
  sort: ArtistSort,
  skip = 0,
  aiFree = false,
): Promise<{ artists: ListedArtist[]; total: number }> {
  const { data, error } = await supabase.rpc("search_artists", {
    q,
    sort,
    skip,
    how_many: ARTISTS_PER_PAGE,
    ai_free_only: aiFree,
  });
  if (error) throw new Error(error.message);
  const rows = data as (ListedArtist & { total: number })[];
  return { artists: rows, total: Number(rows[0]?.total ?? 0) };
}

/** An artist's page here; with one of their collections, or an artwork open, when given. */
export const artistPath = (nick: string, collection?: string | null, artwork?: number) =>
  `/artists/view/?a=${encodeURIComponent(nick)}${collection ? `&c=${encodeURIComponent(collection)}` : ""}${artwork ? `&art=${artwork}` : ""}`;

export const displateCollectionUrl = (nick: string, slug: string) =>
  `${displateArtistUrl(nick)}/${encodeURIComponent(slug)}`;

/** An artist and whether all their artworks are in yet. */
export type Artist = ListedArtist & { verified: boolean; works_read: boolean; ai_free_since: string | null };
export type Artwork = {
  displate_id: number;
  title: string;
  /** Path on Displate's CDN; see artworkImage. */
  image: string;
  wide: boolean;
  /** Displate sells it in Textra too. */
  textra: boolean;
};
export type ArtworkSort = "displate" | "new" | "name";
export type ArtworkSearch = { q: string; sort: ArtworkSort; textra: boolean; collection: string | null };
/** How an artist groups their artworks on Displate. */
export type Collection = {
  slug: string;
  name: string;
  artworks_count: number;
  /** Its first four artworks. */
  samples: Pick<Artwork, "image" | "wide">[];
};
export const ARTWORKS_PER_PAGE = 48;

/** Artwork from Displate's CDN, in sizes its own pages use: bigger ones are watermarked. */
export function artworkImage(w: Pick<Artwork, "image" | "wide">, size: "tile" | "large"): string {
  const [short, long] = size === "tile" ? [270, 380] : [857, 1200];
  return `https://cdn.displate.com/artwork/${w.wide ? `${long}x${short}` : `${short}x${long}`}/${w.image}.jpg`;
}

/** When its art was uploaded, from the picture's path: "September 2026". */
export function artworkMonth(w: Pick<Artwork, "image">): string | null {
  const m = /^(\d{4})-(\d{2})-\d{2}\//.exec(w.image);
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12
    ? new Date(Number(m[1]), Number(m[2]) - 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : null;
}

/** An artist by their Displate page name; null when they aren't here. */
export async function loadArtist(nick: string): Promise<Artist | null> {
  const { data, error } = await supabase.rpc("get_artist", { page_name: nick });
  if (error) throw new Error(error.message);
  return (data as Artist[])[0] ?? null;
}

/** An artist's artworks from `skip` on, and how many match in all. */
export async function loadArtworks(authorId: number, s: ArtworkSearch, skip = 0): Promise<{ works: Artwork[]; total: number }> {
  const { data, error } = await supabase.rpc("artist_artworks", {
    artist: authorId,
    q: s.q,
    sort: s.sort,
    textra_only: s.textra,
    skip,
    how_many: ARTWORKS_PER_PAGE,
    in_collection: s.collection,
  });
  if (error) throw new Error(error.message);
  const rows = data as (Artwork & { total: number })[];
  return { works: rows, total: Number(rows[0]?.total ?? 0) };
}

/** An artist's collections, biggest first; the ones read so far. */
export async function loadCollections(authorId: number): Promise<Collection[]> {
  const { data, error } = await supabase.rpc("artist_collections", { artist: authorId });
  if (error) throw new Error(error.message);
  return data as Collection[];
}

/** The collections one artwork is in. */
export async function loadArtworkCollections(authorId: number, id: number): Promise<Pick<Collection, "slug" | "name">[]> {
  const { data, error } = await supabase.rpc("artwork_collections", { artist: authorId, artwork: id });
  if (error) throw new Error(error.message);
  return data as Pick<Collection, "slug" | "name">[];
}

export async function loadArtwork(authorId: number, id: number): Promise<Artwork | null> {
  const { data, error } = await supabase.rpc("get_artwork", { artist: authorId, artwork: id });
  if (error) throw new Error(error.message);
  return (data as Artwork[])[0] ?? null;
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
  /** Reading their artworks; missing before that migration. */
  works?: {
    artworks: number;
    /** Artists whose artworks are all in. */
    read: number;
    last_at: string | null;
    /** What the artworks take up in the database. */
    megabytes: number;
    failing: { nick: string; error: string }[];
  };
  /** Missing before the collections migration. */
  collections?: { known: number; read: number; error: string | null };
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

// --- The AI Free seal ------------------------------------------------------------

export type MyAiFree = {
  nick: string;
  display_name: string;
  /** Who the seal on your page comes from, if it has one. */
  source: "artist" | "admin" | null;
  /** When you said it, if you have. */
  said_at: string | null;
  /** An admin took it down. */
  removed: boolean;
};

/** Your seal; null when your artist page isn't on the verified list, undefined if it couldn't be loaded. */
export async function loadMyAiFree(): Promise<MyAiFree | null | undefined> {
  const { data, error } = await supabase.rpc("my_ai_free");
  if (error) return undefined;
  return (data as MyAiFree[])[0] ?? null;
}

/** Say you don't use AI in any of your work, or take it back. */
export async function saveAiFree(say: boolean): Promise<string | null> {
  const { error } = await supabase.rpc("save_ai_free", { say });
  return error ? error.message : null;
}

export type AdminSeal = {
  author_id: number;
  nick: string;
  display_name: string;
  given_at: string | null;
  said_at: string | null;
  said_by: string | null;
  removed_at: string | null;
  showing: "artist" | "admin" | null;
};

/** Admins: every seal, and the ones taken down. Null before the migration. */
export async function loadSeals(): Promise<AdminSeal[] | null> {
  const { data, error } = await supabase.rpc("admin_ai_free");
  if (error) {
    if (error.code === "PGRST202") return null;
    throw new Error(error.message);
  }
  return data as AdminSeal[];
}

/** Admins: give the seal, remove it, or let the artist say it again after a removal. */
export async function setSeal(authorId: number, act: "give" | "remove" | "allow", why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_set_ai_free", { artist: authorId, act, why });
  return error ? error.message : null;
}
