import { supabase } from "./supabase";

// One row of the `shard_catalog` view (see the initial schema migration).
export type CatalogShard = {
  shard_id: number;
  item_code: string;
  variant_no: number;
  in_stock: boolean;
  shard_status: CatalogStatus;
  rarity: string;
  rarity_code: RarityCode;
  finish: string | null;
  rarity_sort: number;
  design_id: number;
  design_no: number;
  design_name: string;
  display_name: string;
  displate_art_url: string | null;
  displate_collection: string | null;
  displate_collection_url: string | null;
  artist: string | null;
  set_id: number;
  set_name: string;
  set_slug: string;
  set_sort: number;
  series_id: number;
  series_name: string;
  series_code: string;
  release_date: string | null;
  series_status: CatalogStatus;
  drop_type: string;
  drop_type_code: DropTypeCode;
  creator_id: number;
  creator: string;
  creator_code: string;
  creator_kind: "licensed" | "artist";
  image_url: string | null;
  image_status: "active" | "broken" | "removed" | null;
  /** Known misprints of this shard (added by getCatalog, not the view). */
  misprints: Misprint[];
};

/** An oddity of one shard: a misprint (wrong art or name on the box, or on the
 *  plate itself), or a prototype of it. */
export type Misprint = {
  id: number;
  shard_id: number;
  kind: "box" | "shard" | "prototype";
  /** What it says or shows instead, e.g. "Talia Young"; what a prototype is marked, e.g. "Textra XS". */
  label: string;
  description: string | null;
  /** Displate sent out corrected versions. */
  replaced: boolean;
  source_url: string | null;
  /** Our own pictures of it; they come with the site. */
  pictures: string[];
};

/** Misprints among these; prototypes aren't mistakes. */
export const onlyMisprints = (list: Misprint[]) => list.filter((m) => m.kind !== "prototype");
export const onlyPrototypes = (list: Misprint[]) => list.filter((m) => m.kind === "prototype");

export type RarityCode = "C" | "R" | "U";

/**
 * teased: shown in Displate's promotional material, not announced;
 * announced: officially coming; released: out; retired: no longer sold.
 */
export type CatalogStatus = "teased" | "announced" | "released" | "retired";
/** The two "not out yet" states. */
export type Unreleased = "teased" | "announced";

export const UNRELEASED_LABEL: Record<Unreleased, string> = {
  teased: "Teased",
  announced: "Announced",
};

/**
 * Whether a shard is out yet. Unreleased shards can be wishlisted and
 * favorited but not owned, and stay out of totals and set progress.
 */
export function unreleased(s: CatalogShard): Unreleased | null {
  if (s.shard_status === "teased" || s.series_status === "teased") return "teased";
  if (s.shard_status === "announced" || s.series_status === "announced") return "announced";
  return null;
}
export type DropTypeCode = "SD" | "LD" | "AD" | "EE" | (string & {});

export type CatalogSet = {
  slug: string;
  name: string;
  creator: string;
  creatorCode: string;
  seriesName: string;
  dropType: string;
  dropTypeCode: DropTypeCode;
  /** Shards in display order: by design, then rarity. */
  shards: CatalogShard[];
  designCount: number;
  /** True when designs come in several finishes (Limited Drops). */
  multiFinish: boolean;
  /** One shard sold on its own: it counts as a shard, but not as a set to complete. */
  single: boolean;
  collections: { name: string; url: string }[];
  /** Set when none of the set is out yet. */
  unreleased: Unreleased | null;
};

/** Display order for drop types; unknown types go last. */
export const DROP_TYPE_ORDER: DropTypeCode[] = ["SD", "LD", "AD", "EE"];

export const RARITY_LABEL: Record<RarityCode, string> = {
  C: "Common",
  R: "Rare",
  U: "Ultra-Rare",
};

/** Every shard in the catalog. Runs at build time (static export). */
export async function getCatalog(): Promise<CatalogShard[]> {
  const [shards, misprints] = await Promise.all([
    supabase
      .from("shard_catalog")
      .select("*")
      .order("item_code")
      .range(0, 9999), // past Supabase's default 1,000-row page
    supabase
      .from("misprints")
      .select("id, shard_id, kind, label, description, replaced, source_url, pictures")
      .order("id"),
  ]);
  if (shards.error) throw new Error(`Couldn't load the catalog: ${shards.error.message}`);
  // PGRST205: the misprints migration hasn't been run yet. Build without them.
  if (misprints.error && misprints.error.code !== "PGRST205") {
    throw new Error(`Couldn't load misprints: ${misprints.error.message}`);
  }
  const byShard = new Map<number, Misprint[]>();
  for (const m of (misprints.data ?? []) as Misprint[]) {
    const list = byShard.get(m.shard_id) ?? [];
    list.push(m);
    byShard.set(m.shard_id, list);
  }
  return (shards.data as Omit<CatalogShard, "misprints">[]).map((s) => ({
    ...s,
    misprints: byShard.get(s.shard_id) ?? [],
  }));
}

const SITE = "https://shardfolio.com";
/** A picture that comes with the site, for art that isn't on Displate (public/art). */
export const isOwnPicture = (url: string | null) => !!url?.startsWith(`${SITE}/art/`);

/** Where a drop type's sets start on the Shards page: "Limited Drop" is at #limited-drops. */
export const dropAnchor = (dropType: string) => `${dropType.toLowerCase().replace(/\s+/g, "-")}s`;

const dropTypeRank = (code: string) => {
  const i = DROP_TYPE_ORDER.indexOf(code);
  return i === -1 ? DROP_TYPE_ORDER.length : i;
};

/** Groups shards into sets, sorted by drop type, creator, then set. */
export function groupIntoSets(shards: CatalogShard[]): CatalogSet[] {
  const bySlug = new Map<string, CatalogShard[]>();
  for (const s of shards) {
    const list = bySlug.get(s.set_slug) ?? [];
    list.push(s);
    bySlug.set(s.set_slug, list);
  }

  const sets: CatalogSet[] = [];
  const setSort = new Map<string, number>();
  for (const [slug, list] of bySlug) {
    list.sort(
      (a, b) => a.design_no - b.design_no || a.rarity_sort - b.rarity_sort,
    );
    const first = list[0];
    const designs = new Set(list.map((s) => s.design_id));
    const collections = new Map<string, string>();
    for (const s of list) {
      if (s.displate_collection_url) {
        collections.set(s.displate_collection_url, s.displate_collection ?? "");
      }
    }
    sets.push({
      slug,
      name: first.set_name,
      creator: first.creator,
      creatorCode: first.creator_code,
      seriesName: first.series_name,
      dropType: first.drop_type,
      dropTypeCode: first.drop_type_code,
      shards: list,
      designCount: designs.size,
      multiFinish: designs.size < list.length,
      single: list.length === 1,
      collections: [...collections].map(([url, name]) => ({ url, name })),
      unreleased: list.every((s) => unreleased(s)) ? unreleased(first) : null,
    });
    setSort.set(slug, first.set_sort);
  }

  return sets.sort(
    (a, b) =>
      dropTypeRank(a.dropTypeCode) - dropTypeRank(b.dropTypeCode) ||
      a.creator.localeCompare(b.creator) ||
      a.seriesName.localeCompare(b.seriesName) ||
      (setSort.get(a.slug) ?? 0) - (setSort.get(b.slug) ?? 0),
  );
}

/**
 * Displate's CDN takes the size from the URL (/artwork/<W>x<H>/...). Ask for
 * the width needed, keeping their 5:7 portrait ratio. URLs without a size
 * (Limited Drop images) are returned as they are.
 */
export function displateImage(url: string | null, width: number): string | null {
  if (!url) return null;
  // These come with the site, wherever it's running.
  if (isOwnPicture(url)) return url.slice(SITE.length);
  const height = Math.round(width * 1.4);
  return url.replace(
    /(cdn\.displate\.com\/artwork\/)\d+x\d+\//,
    `$1${width}x${height}/`,
  );
}
