import type { CatalogShard, CatalogStatus, RarityCode } from "./catalog";
import { RARITY_CODES } from "./itemCodes";
import { supabase } from "./supabase";

// Admin page helpers. Everything here reads the live database: the built
// pages only carry the catalog as of the last deploy.

export const STATUSES: { value: CatalogStatus; label: string }[] = [
  { value: "teased", label: "Teased" },
  { value: "announced", label: "Announced" },
  { value: "released", label: "Released" },
  { value: "retired", label: "Retired" },
];

export { itemCodes, RARITY_CODES, setSlug, slugify } from "./itemCodes";

/** The deploy workflow: catalog changes show on the site once it runs. */
export const DEPLOY_URL = "https://github.com/ricky-bruner/shardfolio/actions/workflows/deploy.yml";

export type Lookup = { id: number; name: string; code: string };
export type SeriesRow = Lookup & { drop_type_id: number; status: CatalogStatus };
export type Lookups = {
  dropTypes: Lookup[];
  creators: (Lookup & { kind: "licensed" | "artist" })[];
  series: SeriesRow[];
};

export async function loadLookups(): Promise<Lookups> {
  const [dt, cr, se] = await Promise.all([
    supabase.from("drop_types").select("id, name, code").order("sort_order"),
    supabase.from("creators").select("id, name, code, kind").order("name"),
    supabase.from("series").select("id, name, code, drop_type_id, status").order("name"),
  ]);
  const error = dt.error ?? cr.error ?? se.error;
  if (error) throw new Error(error.message);
  return {
    dropTypes: dt.data as Lookup[],
    creators: cr.data as Lookups["creators"],
    series: se.data as SeriesRow[],
  };
}

/** The live catalog, one row per shard. */
export async function loadLiveCatalog(): Promise<CatalogShard[]> {
  const { data, error } = await supabase.from("shard_catalog").select("*").order("item_code").range(0, 9999);
  if (error) throw new Error(error.message);
  return (data as Omit<CatalogShard, "misprints">[]).map((s) => ({ ...s, misprints: [] }));
}

// --- One set, as stored (not the view's merged values) -----------------------

export type SetDetail = {
  set: { id: number; name: string; series_id: number };
  series: { id: number; name: string; status: CatalogStatus; sets: number };
  designs: {
    id: number;
    design_no: number;
    name: string;
    display_name: string | null;
    displate_art_url: string | null;
    shards: {
      id: number;
      item_code: string;
      rarity_code: RarityCode;
      in_stock: boolean;
      status: CatalogStatus;
      finish: string | null;
      image: { id: number; url: string | null; status: "active" | "broken" | "removed" } | null;
    }[];
  }[];
};

export async function loadSetDetail(setId: number): Promise<SetDetail> {
  const set = await supabase.from("sets").select("id, name, series_id").eq("id", setId).single();
  if (set.error) throw new Error(set.error.message);
  const [series, siblings, designs] = await Promise.all([
    supabase.from("series").select("id, name, status").eq("id", set.data.series_id).single(),
    supabase.from("sets").select("id", { count: "exact", head: true }).eq("series_id", set.data.series_id),
    supabase
      .from("designs")
      .select(
        "id, design_no, name, display_name, displate_art_url, shards(id, item_code, in_stock, status, finish, rarities(code), shard_images(id, url, status, is_primary))",
      )
      .eq("set_id", setId)
      .order("design_no"),
  ]);
  const error = series.error ?? siblings.error ?? designs.error;
  if (error) throw new Error(error.message);
  type Raw = {
    id: number;
    design_no: number;
    name: string;
    display_name: string | null;
    displate_art_url: string | null;
    shards: {
      id: number;
      item_code: string;
      in_stock: boolean;
      status: CatalogStatus;
      finish: string | null;
      rarities: { code: RarityCode } | null;
      shard_images: { id: number; url: string | null; status: "active" | "broken" | "removed"; is_primary: boolean }[];
    }[];
  };
  const order = (c: RarityCode) => RARITY_CODES.indexOf(c);
  return {
    set: set.data,
    series: { ...(series.data as { id: number; name: string; status: CatalogStatus }), sets: siblings.count ?? 1 },
    designs: (designs.data as unknown as Raw[]).map((d) => ({
      id: d.id,
      design_no: d.design_no,
      name: d.name,
      display_name: d.display_name,
      displate_art_url: d.displate_art_url,
      shards: d.shards
        .map((s) => {
          const img = s.shard_images.find((i) => i.is_primary) ?? null;
          return {
            id: s.id,
            item_code: s.item_code,
            rarity_code: s.rarities?.code ?? "C",
            in_stock: s.in_stock,
            status: s.status,
            finish: s.finish,
            image: img && { id: img.id, url: img.url, status: img.status },
          };
        })
        .sort((a, b) => order(a.rarity_code) - order(b.rarity_code)),
    })),
  };
}

/** Saves what changed between `before` and `after`; returns an error message or null. */
export async function saveSetDetail(before: SetDetail, after: SetDetail): Promise<string | null> {
  // Row-level security turns a refused write into "0 rows" rather than an
  // error, so each write returns its rows and an empty result counts as a failure.
  const run = async (q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) => {
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("the database refused the change (are you still signed in as an admin?)");
  };
  try {
    if (after.set.name !== before.set.name) {
      await run(supabase.from("sets").update({ name: after.set.name }).eq("id", after.set.id).select("id"));
    }
    if (after.series.status !== before.series.status) {
      await run(supabase.from("series").update({ status: after.series.status }).eq("id", after.series.id).select("id"));
    }
    for (const d of after.designs) {
      const was = before.designs.find((x) => x.id === d.id)!;
      if (d.display_name !== was.display_name || d.displate_art_url !== was.displate_art_url) {
        await run(
          supabase
            .from("designs")
            .update({ display_name: d.display_name, displate_art_url: d.displate_art_url })
            .eq("id", d.id).select("id"),
        );
      }
      for (const s of d.shards) {
        const old = was.shards.find((x) => x.id === s.id)!;
        if (s.in_stock !== old.in_stock || s.status !== old.status || s.finish !== old.finish) {
          await run(
            supabase.from("shards").update({ in_stock: s.in_stock, status: s.status, finish: s.finish }).eq("id", s.id).select("id"),
          );
        }
        const a = s.image;
        const b = old.image;
        if (a && b && (a.url !== b.url || a.status !== b.status) && a.url) {
          await run(supabase.from("shard_images").update({ url: a.url, status: a.status }).eq("id", b.id).select("id"));
        } else if (a?.url && !b) {
          await run(
            supabase
              .from("shard_images")
              .insert({ shard_id: s.id, source: "displate_cdn", url: a.url, status: a.status, is_primary: true }).select("id"),
          );
        }
      }
    }
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

// --- Adding a set ---------------------------------------------------------------

export type NewSetPayload = {
  drop_type_code: string;
  status: CatalogStatus;
  creator: { id: number } | { name: string; code: string; kind: "licensed" | "artist" };
  series: { id: number } | { name: string; code: string; release_date: string | null };
  set: { name: string; slug: string };
  designs: {
    design_no: number;
    name: string;
    displate_art_url: string | null;
    shards: { rarity_code: RarityCode; item_code: string; variant_no: number; image_url: string | null; in_stock: boolean }[];
  }[];
};

export async function addSet(payload: NewSetPayload): Promise<{ slug: string } | { error: string }> {
  const { data, error } = await supabase.rpc("admin_add_set", { payload });
  if (error) return { error: error.message };
  return { slug: data as string };
}
