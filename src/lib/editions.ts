import type { Metadata } from "next";
import { supabase } from "./supabase";

/**
 * Limited and Ultra Limited Edition Displates, and Luminos (the light-up
 * ones): numbered runs, apart from shards. The `edition-sync` function reads the facts from Displate's public
 * pages; admins only correct names, series and hiding, and add the ones whose
 * page Displate has taken down. Those are still owned, wanted and traded.
 */
export type EditionTier = "standard" | "ultra" | "lumino";
/** "early": selling to some ahead of its release, Displate's early access. */
export type EditionStatus = "upcoming" | "early" | "active" | "sold_out" | "ended";

export type Edition = {
  displate_id: number;
  title: string;
  display_name: string | null;
  tier: EditionTier;
  maker_name: string;
  maker_nick: string | null;
  licensed: boolean;
  /** Null for most Luminos: Displate rarely said how many it made. */
  run_size: number | null;
  amount_left: number;
  status: EditionStatus;
  released_at: string;
  ends_at: string | null;
  long_cm: number | null;
  short_cm: number | null;
  orientation: "portrait" | "landscape";
  price_cents: number | null;
  currency: string | null;
  features: string[];
  /** Null for one whose page was gone and whose picture nobody has found. */
  image_url: string | null;
  /** Displate no longer has a page for it. */
  page_gone: boolean;
  /** An admin typed in its facts. */
  by_hand: boolean;
  /** How much of released_at is known. */
  released_to: "day" | "month" | "year";
  /** The convention it was sold at, for one not sold online ("an event" when unnamed). */
  event: string | null;
  /** Displate's photos of it. Only loaded for admins; null until its page is read for them. */
  photos?: string[] | null;
  /** The photo showing it glow, or under a blacklight. "" = an admin says it doesn't. */
  glow_photo: string | null;
  uv_photo: string | null;
  series_id: number | null;
  series_no: number | null;
  hidden: boolean;
  checked_at: string;
  series: { name: string } | null;
};

const BASIC_COLUMNS =
  "displate_id, title, display_name, tier, maker_name, maker_nick, licensed, run_size, amount_left, status, released_at, " +
  "ends_at, long_cm, short_cm, orientation, price_cents, currency, features, image_url, series_id, series_no, hidden, " +
  "checked_at, glow_photo, uv_photo, page_gone, by_hand, released_to, series:edition_series(name)";

const COLUMNS = `${BASIC_COLUMNS}, event`;

export const TIER_LABEL: Record<EditionTier, string> = {
  standard: "Limited Edition",
  ultra: "Ultra Limited Edition",
  lumino: "Lumino",
};
/** Short enough for a tag on the art. */
export const TIER_SHORT: Record<EditionTier, string> = { standard: "LE", ultra: "ULE", lumino: "Lumino" };
/** The shards' rarity tag to borrow: dark like a common, gold like an ultra-rare, bright like a rare. */
export const TIER_TAG: Record<EditionTier, string> = { standard: "C", ultra: "U", lumino: "R" };

/** "500 made", or that nobody but Displate knows. */
export const editionRun = (e: Pick<Edition, "run_size">) =>
  e.run_size ? `${e.run_size.toLocaleString("en-US")} made` : "run not published";
/** For sorting by run: unknown ones last. */
export const runOrder = (e: Pick<Edition, "run_size">) => e.run_size ?? 1e9;

export const EDITIONS_PATH = "/editions/";
export const editionPath = (id: number) => `/editions/${id}/`;
export const displateEditionUrl = (id: number) => `https://displate.com/limited-edition/displate/${id}`;

export const editionName = (e: Pick<Edition, "title" | "display_name">) => e.display_name ?? e.title;

// Drops open at midnight in Poland, so dates and years are read there:
// anywhere else would move some to the day before. Only an edition's own page
// gives the day in the reader's time (`local`), as they saw it go on sale.
const DROP_ZONE = "Europe/Warsaw";
export const editionDate = (iso: string, to: Edition["released_to"] = "day", local = false) =>
  new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: to === "year" ? undefined : "long",
    day: to === "day" ? "numeric" : undefined,
    timeZone: local ? undefined : DROP_ZONE,
  });
/** "2024-01-04", for a date box. */
export const editionDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: DROP_ZONE });
export const editionYear = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { year: "numeric", timeZone: DROP_ZONE });

/** "45 × 32 cm (17.7 × 12.6 in)", longest side first. */
export function editionSize(e: Pick<Edition, "long_cm" | "short_cm">): string | null {
  if (!e.long_cm || !e.short_cm) return null;
  const inches = (cm: number) => (cm / 2.54).toFixed(1);
  return `${e.long_cm} × ${e.short_cm} cm (${inches(e.long_cm)} × ${inches(e.short_cm)} in)`;
}

export function editionPrice(e: Pick<Edition, "price_cents" | "currency">): string | null {
  if (!e.price_cents || !e.currency) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: e.currency,
    minimumFractionDigits: e.price_cents % 100 ? 2 : 0,
  }).format(e.price_cents / 100);
}

/** When it goes on sale to everyone: "December 30 at 5 PM CST" in the reader's
 *  own time. `local` false gives the day in Poland, for prerendered pages. */
export const editionOpens = (iso: string, local: boolean) =>
  local
    ? new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", hour: "numeric", timeZoneName: "short" })
    : editionDate(iso);

/** Where its sale stands, in a few words. */
export function editionStatus(
  e: Pick<Edition, "status" | "amount_left" | "run_size" | "released_at">,
  local: boolean,
): string {
  const left = `${e.amount_left.toLocaleString("en-US")} of ${e.run_size?.toLocaleString("en-US") ?? "?"} left`;
  switch (e.status) {
    case "upcoming":
      return `Coming ${editionOpens(e.released_at, local)}`;
    case "early":
      return `Early access · ${left}`;
    case "active":
      return left;
    case "sold_out":
      return "Sold out";
    case "ended":
      return "No longer sold";
  }
}

/**
 * Displate keeps edition art in a few fixed sizes only: 280 and 560 wide,
 * and the full-size original. Null when there's no art to link to: show it
 * with EditionImg, which has a stand-in.
 */
export const editionImage = (e: Pick<Edition, "image_url">, size: "small" | "medium" | "full" = "medium") =>
  size === "medium" || !e.image_url
    ? e.image_url
    : e.image_url.replace(/(static\.displate\.com\/)\d+x\d+\//, `$1${size === "small" ? "280x392" : "2880x4032"}/`);

/**
 * Displate only ever published a blurred "Event exclusive" picture as these
 * ones' art, but its first photo of each shows the plate straight on. So the
 * part of that photo with the plate on it stands in: where it is, in the
 * photo's 1200 pixels.
 */
const PHOTO_ART: Record<number, { photo: string; x: number; y: number; w: number; h: number }> = {
  // Majin Vegeta
  8132725: {
    photo: "limited/2025-06-25/ad2559883584aa0e48e7e701cb0e789a_99e1e0bd1df86093962095905f321172",
    x: 274, y: 62, w: 653, h: 914,
  },
  // The Legend of Goku
  8132817: {
    photo: "limited/2025-06-26/d928e94431b366a66985325c0b13cf14_3458da007378d2a6ddfc58f6206a4700",
    x: 274, y: 62, w: 653, h: 914,
  },
  // Flames of Marineford
  8132825: {
    photo: "limited/2025-06-26/9ec639241e5709fe3a4bc43ba4fe44bd_6e87af2c22124602c67d728cb192624c",
    x: 153, y: 281, w: 894, h: 639,
  },
  // The Mandalorian
  8132834: {
    photo: "limited/2025-07-11/d57419b586a627542c3b93a147ae5abd_651c690ef8c37268661a7f1e4033be33",
    x: 295, y: 66, w: 610, h: 851,
  },
};
export function photoArt(e: Pick<Edition, "displate_id">) {
  const p = PHOTO_ART[e.displate_id];
  if (!p) return null;
  const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
  return {
    url: `https://cdn.displate.com/static.displate.com/1200x1200/${p.photo}.jpg`,
    /** Places the whole photo so that only the plate shows in its box. */
    style: { width: pct(1200 / p.w), height: pct(1200 / p.h), left: pct(-p.x / p.w), top: pct(-p.y / p.h) },
  };
}

/** Art for a link preview, straight from Displate's CDN (never re-hosted). */
export const editionPreview = (e: Edition): NonNullable<Metadata["openGraph"]>["images"] | null => {
  const alt = `${editionName(e)}, a Displate ${TIER_LABEL[e.tier]}`;
  const photo = photoArt(e);
  if (photo) return [{ url: photo.url, alt, width: 1200, height: 1200 }];
  return e.image_url ? [{ url: e.image_url, alt, width: 560, height: 784 }] : null;
};

/** Every edition that isn't hidden, newest first. Runs at build time. */
export async function getEditions(): Promise<Edition[]> {
  const load = (columns: string) =>
    supabase
      .from("editions")
      .select(columns)
      .eq("hidden", false)
      .order("released_at", { ascending: false })
      .order("displate_id", { ascending: false })
      .range(0, 4999);
  let { data, error } = await load(COLUMNS);
  // 42703: the migration for event exclusives hasn't been run yet. Build without it.
  if (error?.code === "42703") ({ data, error } = await load(BASIC_COLUMNS));
  if (error) {
    // PGRST205: the editions migration hasn't been run yet. Build without them.
    if (error.code === "PGRST205") return [];
    throw new Error(`Couldn't load editions: ${error.message}`);
  }
  return data as unknown as Edition[];
}

/** These editions, as they are now. Hidden ones are left out. */
export async function loadEditionsByIds(ids: number[]): Promise<Edition[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("editions").select(COLUMNS).eq("hidden", false).in("displate_id", ids);
  if (error) throw new Error(error.message);
  return data as unknown as Edition[];
}

/** The released, visible editions in each of these series. */
export async function loadSeriesParts(seriesIds: number[]): Promise<Map<number, number[]>> {
  const parts = new Map<number, number[]>();
  if (seriesIds.length === 0) return parts;
  const { data, error } = await supabase
    .from("editions")
    .select("displate_id, series_id")
    .eq("hidden", false)
    .neq("status", "upcoming")
    .in("series_id", seriesIds);
  if (error) throw new Error(error.message);
  for (const e of data as { displate_id: number; series_id: number }[]) {
    parts.set(e.series_id, [...(parts.get(e.series_id) ?? []), e.displate_id]);
  }
  return parts;
}

/** What changes between site builds. */
export type EditionStock = Pick<Edition, "displate_id" | "amount_left" | "status" | "checked_at" | "released_at">;

/** Current stock for editions that weren't sold out when the site was built. */
export async function loadEditionStock(ids: number[]): Promise<Map<number, EditionStock>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("editions")
    .select("displate_id, amount_left, status, checked_at, released_at")
    .in("displate_id", ids);
  if (error) return new Map();
  return new Map((data as EditionStock[]).map((e) => [e.displate_id, e]));
}

// --- Admin -------------------------------------------------------------------

export type EditionSeries = { id: number; name: string };
export type EditionSyncRun = {
  started_at: string;
  discovered: boolean;
  read: number;
  added: number;
  failed: number;
  rebuilt: boolean;
  error: string | null;
};
export type EditionSync = {
  waiting: number;
  given_up: { displate_id: number; error: string | null }[];
  runs: EditionSyncRun[];
};

/** Every edition (hidden ones too), the series, and how the sync is going. */
export async function loadEditionsAdmin(): Promise<{ editions: Edition[]; series: EditionSeries[]; sync: EditionSync }> {
  const [editions, series, sync] = await Promise.all([
    supabase.from("editions").select(`${COLUMNS}, photos`).order("released_at", { ascending: false }).range(0, 4999),
    supabase.from("edition_series").select("id, name").order("name"),
    supabase.rpc("admin_edition_sync"),
  ]);
  const error = editions.error ?? series.error ?? sync.error;
  if (error) {
    throw new Error(["PGRST205", "42703"].includes(error.code)
        ? "Run the latest editions migration in Supabase first."
        : error.message);
  }
  return {
    editions: editions.data as unknown as Edition[],
    series: series.data as EditionSeries[],
    sync: sync.data as EditionSync,
  };
}

export type EditionCorrection = Partial<Pick<Edition, "display_name" | "series_id" | "series_no" | "hidden" | "glow_photo" | "uv_photo">>;

export async function correctEdition(id: number, change: EditionCorrection): Promise<string | null> {
  // Asking for the row back shows whether it was really changed: access rules
  // skip rows silently.
  const { data, error } = await supabase.from("editions").update(change).eq("displate_id", id).select("displate_id");
  if (error) return error.message;
  return data.length === 1 ? null : "That edition wasn't changed. Are you still signed in as an admin?";
}

/** Make a series and put these editions in it, numbered as given. */
export async function saveEditionSeries(name: string, parts: { id: number; no: number }[]): Promise<string | null> {
  const { data, error } = await supabase.from("edition_series").insert({ name: name.trim() }).select("id").single<{ id: number }>();
  if (error) return error.code === "23505" ? "There's already a series with that name." : error.message;
  for (const p of parts) {
    const failed = await correctEdition(p.id, { series_id: data.id, series_no: p.no });
    if (failed) return failed;
  }
  return null;
}

/** Delete a series; its editions stay, on their own. */
export async function deleteEditionSeries(id: number): Promise<string | null> {
  const { error } = await supabase.from("edition_series").delete().eq("id", id);
  return error?.message ?? null;
}

/** The number in a Displate edition link (or the bare number). Null when it isn't one. */
export function parseEditionLink(input: string): number | null {
  const m =
    /^(?:https?:\/\/)?(?:www\.)?displate\.com\/(?:[a-z-]+\/)?(?:limited-edition\/displate|lumino)\/(\d{1,12})(?:[/?#].*)?$/i.exec(input.trim()) ??
    /^(\d{1,12})$/.exec(input.trim());
  return m ? Number(m[1]) : null;
}

/** A picture on Displate's CDN, in the size we keep. Null when it's anywhere else. */
export function parseEditionArt(input: string): string | null {
  const m = /^https:\/\/(?:cdn\.displate\.com\/)?static\.displate\.com\/\d+x\d+\/((?:limited|lumino)\/[A-Za-z0-9_/-]+)\.jpg(?:\?.*)?$/.exec(input.trim());
  return m ? `https://cdn.displate.com/static.displate.com/560x784/${m[1]}.jpg` : null;
}

/** What an admin types in for an edition Displate has taken down. */
export type EditionByHandFacts = Pick<
  Edition,
  "title" | "maker_name" | "licensed" | "tier" | "run_size" | "released_to" | "orientation" | "image_url"
> & { released: string; sold_out: boolean; displate_id?: number | null };

/** Add an edition Displate no longer lists, or change the one with this id. */
export async function saveEditionByHand(facts: EditionByHandFacts, id: number | null = null): Promise<string | null> {
  const { error } = await supabase.rpc("admin_save_edition", { e: facts, id });
  if (error?.code === "PGRST202") return "Run the latest editions migration in Supabase first.";
  return error?.message ?? null;
}

export async function queueEdition(id: number): Promise<string | null> {
  const { error } = await supabase.rpc("admin_queue_edition", { id });
  return error?.message ?? null;
}

/** "Lachesis (1 of 3)" → its number and how many there are. */
export function seriesPart(title: string): { no: number; of: number } | null {
  const m = /\((\d{1,2})\s*(?:of|out of|\/)\s*(\d{1,2})\)\s*$/i.exec(title);
  const no = Number(m?.[1]);
  const of = Number(m?.[2]);
  return m && no >= 1 && no <= of && of >= 2 ? { no, of } : null;
}

/** Editions that look like one series: same maker, same "of N", close together. */
export function suggestSeries(editions: Edition[]): { of: number; editions: Edition[] }[] {
  const groups: { of: number; maker: string; last: number; editions: Edition[]; nos: Set<number> }[] = [];
  const YEAR = 365 * 24 * 3600 * 1000;
  for (const e of [...editions].sort((a, b) => a.released_at.localeCompare(b.released_at))) {
    const part = e.series_id ? null : seriesPart(e.title);
    if (!part) continue;
    const at = Date.parse(e.released_at);
    const fits = groups.find(
      (g) => g.maker === e.maker_name && g.of === part.of && !g.nos.has(part.no) && at - g.last < YEAR,
    );
    if (fits) {
      fits.editions.push(e);
      fits.nos.add(part.no);
      fits.last = at;
    } else {
      groups.push({ of: part.of, maker: e.maker_name, last: at, editions: [e], nos: new Set([part.no]) });
    }
  }
  return groups
    .filter((g) => g.editions.length > 1)
    .map((g) => ({
      of: g.of,
      editions: g.editions.sort((a, b) => seriesPart(a.title)!.no - seriesPart(b.title)!.no),
    }));
}
