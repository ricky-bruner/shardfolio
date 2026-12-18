import { supabase } from "./supabase";

/** One row of the backing_plate_cards view. */
export type PlateCard = {
  id: number;
  size: PlateSize;
  finish: PlateFinish;
  orientation: PlateOrientation;
  tags: PlateTag[];
  note: string;
  hidden: boolean;
  created_at: string;
  updated_at: string;
  design_ref_id: number;
  displate_id: number;
  design_name: string;
  artist_name: string | null;
  artist_nick: string | null;
  image_url: string;
  brand_name: string | null;
  author_username: string | null;
  is_mine: boolean;
  set_ids: number[];
  like_count: number;
  liked_by_me: boolean;
  layout: Placement[];
  /** The collector approved as the design's Displate artist (null before the migration). */
  artist_username?: string | null;
  /** When Displate removed the design and the plate was hidden (authors and admins only see it). */
  removed_at?: string | null;
};

export type PlateSize = "M" | "L" | "XL";
export type PlateFinish = "matte" | "gloss";
export type PlateOrientation = "portrait" | "landscape";
export type PlateTag = "dark" | "bright" | "colorful" | "minimal" | "pattern" | "scenery" | "abstract" | "retro";

/** Displate's sizes, long side by short side. XL is four M panels, 2 x 2. */
export const PLATE_SIZES: Record<PlateSize, { cm: [number, number]; inches: [number, number]; panels: number }> = {
  M: { cm: [45, 32], inches: [17.7, 12.6], panels: 1 },
  L: { cm: [67.5, 48], inches: [26.6, 18.9], panels: 1 },
  XL: { cm: [90, 64], inches: [35.4, 25.2], panels: 4 },
};

export const sizeLabel = (s: PlateSize) => {
  const [l, w] = PLATE_SIZES[s].inches;
  const [lc, wc] = PLATE_SIZES[s].cm;
  return `${s} · ${l} × ${w} in (${lc} × ${wc} cm)`;
};

export const FINISH_LABEL: Record<PlateFinish, string> = { matte: "Matte", gloss: "Gloss" };
export const ORIENTATION_LABEL: Record<PlateOrientation, string> = { portrait: "Portrait", landscape: "Landscape" };

export const PLATE_TAGS: { key: PlateTag; label: string }[] = [
  { key: "dark", label: "Dark" },
  { key: "bright", label: "Bright" },
  { key: "colorful", label: "Colorful" },
  { key: "minimal", label: "Minimal" },
  { key: "pattern", label: "Pattern" },
  { key: "scenery", label: "Scenery" },
  { key: "abstract", label: "Abstract" },
  { key: "retro", label: "Retro" },
];
export const TAG_LABEL = Object.fromEntries(PLATE_TAGS.map((t) => [t.key, t.label])) as Record<PlateTag, string>;

export const MAX_PLATE_SETS = 12;
export const MAX_PLATE_TAGS = 3;
export const MAX_PLATE_NOTE = 300;

export const PLATES_PATH = "/plates/";
export const platePath = (id: number) => `/plates/view/?id=${id}`;
export const plateEditPath = (id: number) => `/plates/add/?id=${id}`;
/** The design on Displate, where it can be bought. */
export const displateDesignUrl = (displateId: number) => `https://displate.com/displate/${displateId}`;
export { displateArtistUrl } from "./artists";

/** Who made the design: the brand for licensed art, otherwise the artist. */
export const plateCredit = (p: Pick<PlateCard, "brand_name" | "artist_name" | "artist_nick">) =>
  p.brand_name ?? p.artist_name ?? p.artist_nick ?? "Displate artist";

/**
 * A design's art at a given width, keeping its own shape (designs can be
 * portrait or landscape). Displate's CDN resizes to the size in the URL, but
 * never above the size the design's page gives: bigger copies are watermarked.
 */
export function plateImage(url: string, width: number): string {
  const m = /(cdn\.displate\.com\/artwork\/)(\d+)x(\d+)\//.exec(url);
  if (!m) return url;
  if (width >= Number(m[2])) return url;
  const height = Math.round((width * Number(m[3])) / Number(m[2]));
  return url.replace(m[0], `${m[1]}${width}x${height}/`);
}

const missingTable = (e: { code?: string } | null) => e?.code === "PGRST205" || e?.code === "42P01";

/** Every plate the viewer can see, newest first. */
export async function loadPlateCards(): Promise<PlateCard[]> {
  const { data, error } = await supabase
    .from("backing_plate_cards")
    .select("*")
    .order("created_at", { ascending: false })
    .range(0, 1999);
  if (error) {
    if (missingTable(error)) return [];
    throw new Error(error.message);
  }
  return data as PlateCard[];
}

/** Plates suggested for one set, most liked first. */
export async function loadPlatesForSet(setId: number): Promise<PlateCard[]> {
  const { data, error } = await supabase
    .from("backing_plate_cards")
    .select("*")
    .contains("set_ids", [setId])
    .eq("hidden", false)
    .order("like_count", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(12);
  if (error) {
    if (missingTable(error)) return [];
    throw new Error(error.message);
  }
  return data as PlateCard[];
}

export async function loadPlateCard(id: number): Promise<PlateCard | null> {
  const { data, error } = await supabase.from("backing_plate_cards").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as PlateCard | null;
}

/** Plates already suggesting this design, to point people at them. */
export async function platesWithDesign(designRefId: number): Promise<PlateCard[]> {
  const { data, error } = await supabase
    .from("backing_plate_cards")
    .select("*")
    .eq("design_ref_id", designRefId)
    .eq("hidden", false);
  if (error) return [];
  return data as PlateCard[];
}

export type PlateDraft = {
  design_ref_id: number;
  size: PlateSize;
  finish: PlateFinish;
  orientation: PlateOrientation;
  tags: PlateTag[];
  note: string;
  set_ids: number[];
  layout: Placement[];
};

/** Adds a plate (no id) or saves changes to one. Returns its id. */
export async function savePlate(id: number | null, d: PlateDraft): Promise<{ id: number } | { error: string }> {
  const { data, error } = await supabase.rpc("save_backing_plate", {
    plate: id,
    design: d.design_ref_id,
    plate_size: d.size,
    plate_finish: d.finish,
    plate_orientation: d.orientation,
    plate_tags: d.tags,
    plate_note: d.note,
    set_ids: d.set_ids,
    plate_layout: d.layout,
  });
  if (error) {
    // The database's own messages are written for people (username, limits,
    // a design already suggested for a set); others get a general one.
    const known = /username|Too many|already a backing plate|at least one set|at most|removed this design/i.test(error.message);
    return { error: known ? error.message : "Couldn’t save the plate. Check it and try again." };
  }
  return { id: data as number };
}

export async function deletePlate(id: number): Promise<string | null> {
  const { error } = await supabase.from("backing_plates").delete().eq("id", id);
  return error ? "Couldn’t delete the plate. Try again." : null;
}

export async function setPlateLike(userId: string, plateId: number, like: boolean): Promise<boolean> {
  const { error } = like
    ? await supabase.from("backing_plate_likes").insert({ user_id: userId, plate_id: plateId })
    : await supabase.from("backing_plate_likes").delete().eq("user_id", userId).eq("plate_id", plateId);
  return !error;
}

export async function reportPlate(userId: string, plateId: number, reason: string): Promise<boolean> {
  const { error } = await supabase
    .from("backing_plate_reports")
    .insert({ plate_id: plateId, reporter_id: userId, reason: reason.trim().slice(0, 500) });
  // Reporting twice is fine: the first report already counts.
  return !error || error.code === "23505";
}

/** A set, as the plate pages need it. */
export type PlateSet = { id: number; slug: string; name: string; creator: string };

/** Sets for the plate pages' pickers and labels, by brand then name. */
export function plateSets(sets: { slug: string; name: string; creator: string; shards: { set_id: number }[] }[]): PlateSet[] {
  return sets
    .filter((s) => s.shards.length > 0)
    .map((s) => ({ id: s.shards[0].set_id, slug: s.slug, name: s.name, creator: s.creator }))
    .sort((a, b) => a.creator.localeCompare(b.creator) || a.name.localeCompare(b.name));
}

// --- Mockups ---------------------------------------------------------------------

/** A shard on a plate: its top-left corner as a fraction of the plate's width and height. */
export type Placement = { s: number; x: number; y: number };

export const MAX_PLACEMENTS = 40;

/** A shard is a standard trading card: 2.5 x 3.5 in (6.35 x 8.89 cm), corners about 3 mm. */
export const CARD_CM = { w: 6.35, h: 8.89, radius: 0.3 };

/** The plate's width and height in cm, as hung. */
export function plateCm(size: PlateSize, orientation: PlateOrientation): { w: number; h: number } {
  const [long, short] = PLATE_SIZES[size].cm;
  return orientation === "landscape" ? { w: long, h: short } : { w: short, h: long };
}

/** Grid the cards snap to, in cm. */
export const SNAP_CM = 0.5;
