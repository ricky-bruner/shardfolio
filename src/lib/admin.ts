import type { CatalogShard, CatalogStatus, Misprint, RarityCode } from "./catalog";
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
  set: { id: number; name: string; series_id: number; creator_id: number };
  series: {
    id: number;
    name: string;
    status: CatalogStatus;
    sets: number;
    store_price: number | null;
    /** yyyy-mm-dd, or null when not known. */
    release_date: string | null;
  };
  /** The brand's eBay details for the listing helper; null before that
   *  migration has run. Specifics are [name, value] rows, in order. */
  brand: { id: number; name: string; ebay_category: string | null; ebay_specifics: [string, string][] } | null;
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
  const set = await supabase.from("sets").select("id, name, series_id, creator_id").eq("id", setId).single();
  if (set.error) throw new Error(set.error.message);
  const [series, siblings, designs, brand] = await Promise.all([
    supabase.from("series").select("id, name, status, store_price, release_date").eq("id", set.data.series_id).single(),
    supabase.from("sets").select("id", { count: "exact", head: true }).eq("series_id", set.data.series_id),
    supabase
      .from("designs")
      .select(
        "id, design_no, name, display_name, displate_art_url, shards(id, item_code, in_stock, status, finish, rarities(code), shard_images(id, url, status, is_primary))",
      )
      .eq("set_id", setId)
      .order("design_no"),
    supabase.from("creators").select("id, name, ebay_category, ebay_specifics").eq("id", set.data.creator_id).single(),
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
    series: {
      ...(series.data as { id: number; name: string; status: CatalogStatus; release_date: string | null }),
      store_price: series.data?.store_price == null ? null : Number(series.data.store_price),
      sets: siblings.count ?? 1,
    },
    brand: brand.error
      ? null
      : {
          id: brand.data.id,
          name: brand.data.name,
          ebay_category: brand.data.ebay_category,
          ebay_specifics: Object.entries((brand.data.ebay_specifics ?? {}) as Record<string, string>),
        },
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
    if (after.series.release_date !== before.series.release_date) {
      await run(
        supabase.from("series").update({ release_date: after.series.release_date }).eq("id", after.series.id).select("id"),
      );
    }
    if (after.series.store_price !== before.series.store_price) {
      await run(
        supabase.from("series").update({ store_price: after.series.store_price }).eq("id", after.series.id).select("id"),
      );
    }
    if (after.brand && JSON.stringify(after.brand) !== JSON.stringify(before.brand)) {
      const specifics = Object.fromEntries(
        after.brand.ebay_specifics.map(([k, v]) => [k.trim(), v.trim()]).filter(([k, v]) => k && v),
      );
      await run(
        supabase
          .from("creators")
          .update({ ebay_category: after.brand.ebay_category?.trim() || null, ebay_specifics: specifics })
          .eq("id", after.brand.id)
          .select("id"),
      );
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

// --- eBay match review ---------------------------------------------------------

export type ReviewListing = {
  item_id: string;
  title: string;
  price: number;
  currency: string;
  country: string | null;
  url: string;
  image_url: string | null;
  shard_id: number | null;
  set_id: number | null;
  set_rarity: RarityCode | null;
  /** Several shards sold together, matched by hand. */
  lot_shard_ids: number[] | null;
  matched_by: "code" | "name" | "set" | "manual" | null;
  /** An admin's decision, if any (ignored listings have no match). */
  decision: { ignored: boolean } | null;
};

export async function loadReviewListings(): Promise<ReviewListing[]> {
  const [listings, manual] = await Promise.all([
    supabase
      .from("ebay_listings")
      .select("item_id, title, price, currency, country, url, image_url, shard_id, set_id, set_rarity, lot_shard_ids, matched_by")
      .order("title")
      .range(0, 9999),
    supabase.from("ebay_manual_matches").select("item_id, ignored").range(0, 9999),
  ]);
  if (listings.error) throw new Error(listings.error.message);
  // Before the review migration runs, there are no decisions to show.
  const decided = new Map((manual.data ?? []).map((m) => [m.item_id as string, { ignored: m.ignored as boolean }]));
  return (listings.data as Omit<ReviewListing, "decision">[]).map((l) => ({
    ...l,
    price: Number(l.price),
    decision: decided.get(l.item_id) ?? null,
  }));
}

export type MatchChoice =
  | { shard_id: number }
  | { set_id: number; set_rarity: RarityCode | null }
  | { lot: number[] }
  | { ignore: true };

export async function matchListing(itemId: string, choice: MatchChoice): Promise<string | null> {
  const { error } = await supabase.rpc("admin_match_listing", {
    p_item_id: itemId,
    p_shard_id: "shard_id" in choice ? choice.shard_id : null,
    p_set_id: "set_id" in choice ? choice.set_id : null,
    p_set_rarity: "set_id" in choice ? choice.set_rarity : null,
    p_ignore: "ignore" in choice,
    p_lot: "lot" in choice ? choice.lot : null,
  });
  return error?.message ?? null;
}

export async function clearListingMatch(itemId: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_clear_listing_match", { p_item_id: itemId });
  return error?.message ?? null;
}

// --- Nicknames (design_aliases) -------------------------------------------------

export type Alias = { id: number; design_id: number; alias: string };

export async function loadAliases(): Promise<Alias[]> {
  const { data, error } = await supabase.from("design_aliases").select("id, design_id, alias").order("alias").range(0, 9999);
  if (error) throw new Error(error.message);
  return data as Alias[];
}

export async function addAlias(designId: number, alias: string): Promise<Alias | { error: string }> {
  const { data, error } = await supabase
    .from("design_aliases")
    .insert({ design_id: designId, alias: alias.trim() })
    .select("id, design_id, alias")
    .single();
  if (error) {
    return { error: /duplicate|unique/i.test(error.message) ? "That design already has this nickname." : error.message };
  }
  return data as Alias;
}

export async function removeAlias(id: number): Promise<string | null> {
  const { data, error } = await supabase.from("design_aliases").delete().eq("id", id).select("id");
  if (error) return error.message;
  return data?.length ? null : "the database refused the change (are you still signed in as an admin?)";
}

// --- Rebuilding the site ------------------------------------------------------

export type DeployRun = {
  id: number;
  status: string;
  conclusion: string | null;
  event: string;
  created_at: string;
  updated_at: string;
  url: string;
  commit: string;
};

async function rebuildSite<T>(action: "status" | "rebuild"): Promise<T | { error: string }> {
  const { data, error } = await supabase.functions.invoke<T & { error?: string }>("rebuild-site", { body: { action } });
  if (data?.error) return { error: data.error };
  if (error) {
    // The function's own message, when it sent one.
    const ctx = (error as { context?: Response }).context;
    const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    if (body?.error) return { error: body.error };
    return {
      error: /not found|404|Failed to send/i.test(error.message)
        ? "The rebuild-site function isn't deployed yet."
        : error.message,
    };
  }
  return data as T;
}

/** The last few deploys of the site. */
export const loadDeploys = () => rebuildSite<{ runs: DeployRun[] }>("status");

/** Start a deploy, so catalog changes go live. */
export const startDeploy = () => rebuildSite<{ started: boolean }>("rebuild");

// --- Running a sync now --------------------------------------------------------

export type SyncJob = "ebay" | "editions" | "artists";
export type SyncNow = {
  /** As pg_cron has it; null when it's off. */
  schedule: string | null;
  /** Null until it first runs after the migration. */
  last: {
    id: number;
    started_at: string;
    finished_at: string | null;
    by_hand: boolean;
    running: boolean;
    status_code: number | null;
    /** What the function answered, as JSON. */
    reply: string | null;
    error: string | null;
  } | null;
};

/** A sync's schedule and last run; null when that can't be loaded. */
export async function loadSyncNow(job: SyncJob): Promise<SyncNow | null> {
  const { data, error } = await supabase.rpc("admin_sync_now", { which: job });
  return error ? null : (data as SyncNow);
}

/** Start a sync, unless one is already going. */
export async function runSync(job: SyncJob): Promise<string | null> {
  const { error } = await supabase.rpc("admin_run_sync", { which: job });
  return error ? error.message : null;
}

// --- eBay sync status ---------------------------------------------------------

export type SyncRun = {
  id: number;
  started_at: string;
  finished_at: string;
  listings: number | null;
  matched: number | null;
  removed: number | null;
  error: string | null;
  /** Limited Editions, which can fail on their own. Missing before their migration. */
  edition_listings?: number | null;
  edition_matched?: number | null;
  edition_error?: string | null;
};
export type SyncStatus = { runs: SyncRun[]; listings: number; matched: number; last_seen_at: string | null };

export async function loadSyncStatus(): Promise<SyncStatus | { error: string }> {
  const { data, error } = await supabase.rpc("admin_ebay_sync_status");
  if (error) {
    return { error: /does not exist|Could not find/i.test(error.message) ? "Sync status needs a database update first." : error.message };
  }
  return data as SyncStatus;
}

// --- Misprints ----------------------------------------------------------------

export type MisprintRow = Misprint;
export type MisprintDraft = Omit<Misprint, "id"> & { id: number | null };

export async function loadMisprints(shardIds: number[]): Promise<Misprint[]> {
  if (!shardIds.length) return [];
  const { data, error } = await supabase
    .from("misprints")
    .select("id, shard_id, kind, label, description, replaced, source_url, pictures")
    .in("shard_id", shardIds)
    .order("id");
  if (error) throw new Error(error.message);
  return data as Misprint[];
}

/** Add or update a misprint; returns the stored row. */
export async function saveMisprint(m: MisprintDraft): Promise<Misprint | { error: string }> {
  const row = {
    shard_id: m.shard_id,
    kind: m.kind,
    label: m.label.trim(),
    description: m.description?.trim() || null,
    replaced: m.replaced,
    source_url: m.source_url?.trim() || null,
  };
  if (!row.label) return { error: "Give it a label." };
  if (row.source_url && !row.source_url.startsWith("https://")) return { error: "The source link must start with https://." };
  const cols = "id, shard_id, kind, label, description, replaced, source_url, pictures";
  const res = m.id
    ? await supabase.from("misprints").update(row).eq("id", m.id).select(cols).single()
    : await supabase.from("misprints").insert(row).select(cols).single();
  return res.error ? { error: res.error.message } : (res.data as Misprint);
}

export async function deleteMisprint(id: number): Promise<string | null> {
  const { error } = await supabase.from("misprints").delete().eq("id", id);
  return error?.message ?? null;
}

// --- Brands and series ----------------------------------------------------------

export type BrandRow = {
  id: number;
  name: string;
  code: string;
  kind: "licensed" | "artist";
  displate_url: string | null;
  displate_brand_slug: string | null;
};
export type SeriesEditRow = {
  id: number;
  name: string;
  code: string;
  drop_type_id: number;
  status: CatalogStatus;
  release_date: string | null;
  store_price: number | null;
  notes: string | null;
};

export async function loadBrandsAndSeries(): Promise<{ brands: BrandRow[]; series: SeriesEditRow[]; dropTypes: Lookup[] }> {
  const [b, s, dt] = await Promise.all([
    supabase.from("creators").select("id, name, code, kind, displate_url, displate_brand_slug").order("name"),
    supabase.from("series").select("id, name, code, drop_type_id, status, release_date, store_price, notes").order("release_date", { ascending: false, nullsFirst: true }),
    supabase.from("drop_types").select("id, name, code").order("sort_order"),
  ]);
  const error = b.error ?? s.error ?? dt.error;
  if (error) throw new Error(error.message);
  return {
    brands: b.data as BrandRow[],
    series: (s.data as SeriesEditRow[]).map((x) => ({ ...x, store_price: x.store_price == null ? null : Number(x.store_price) })),
    dropTypes: dt.data as Lookup[],
  };
}

export async function saveBrand(b: BrandRow): Promise<string | null> {
  const name = b.name.trim();
  if (!name) return "Give the brand a name.";
  const slug = b.displate_brand_slug?.trim().toLowerCase() || null;
  if (slug && !/^[a-z0-9-]{1,80}$/.test(slug)) return "The Displate brand slug is lowercase letters, digits and dashes.";
  const url = b.displate_url?.trim() || null;
  if (url && !url.startsWith("https://")) return "The Displate link must start with https://.";
  const { error } = await supabase
    .from("creators")
    .update({ name, kind: b.kind, displate_url: url, displate_brand_slug: slug })
    .eq("id", b.id);
  if (error?.code === "23505") return "Another brand already uses that name or slug.";
  return error?.message ?? null;
}

export async function saveSeries(s: SeriesEditRow): Promise<string | null> {
  const name = s.name.trim();
  if (!name) return "Give the series a name.";
  const { error } = await supabase
    .from("series")
    .update({
      name,
      status: s.status,
      release_date: s.release_date || null,
      store_price: s.store_price,
      notes: s.notes?.trim() || null,
    })
    .eq("id", s.id);
  if (error?.code === "23505") return "Another series of that drop type already has that name.";
  return error?.message ?? null;
}
