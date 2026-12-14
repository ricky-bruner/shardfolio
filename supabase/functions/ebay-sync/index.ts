// ebay-sync: refresh live eBay listings for Displate Shards.
//
// Searches eBay's Browse API (active listings), matches each title to a shard
// (match.ts) and replaces the contents of ebay_listings: new listings are
// added, prices updated, ended listings removed. Nothing about sellers is
// stored, and photos stay on eBay's servers.
//
// Runs on a schedule (schedule.sql). POST {"dryRun": true} to see what it
// would store without writing anything.
// Each real run is logged in ebay_sync_runs for the admin page (runs older
// than 60 days are cleared).
//
// Deploy: Supabase dashboard > Edge Functions > Deploy a new function > Via
// editor, name it "ebay-sync", add both index.ts and match.ts, and turn off
// "Verify JWT" (the schedule calls it with a shared secret instead).
// Secrets (Edge Functions > Secrets): EBAY_CLIENT_ID, EBAY_CLIENT_SECRET,
// EBAY_SYNC_SECRET. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided
// by Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { matcher, type MatchShard } from "./match.ts";

const QUERIES = ["displate shard", "displate shards"];

// eBay sites to search. Outside the US, only sellers located in that site's
// country, so US listings (which other sites show too) come in once.
const MARKETPLACES: { id: string; country?: string }[] = [
  { id: "EBAY_US" },
  { id: "EBAY_GB", country: "GB" },
  { id: "EBAY_DE", country: "DE" },
  { id: "EBAY_FR", country: "FR" },
  { id: "EBAY_IT", country: "IT" },
  { id: "EBAY_ES", country: "ES" },
];
/** eBay sites whose item pages we link to (matches the table's check). */
const ITEM_PAGE = /^https:\/\/www\.ebay\.(com|co\.uk|de|fr|it|es)\/itm\/[0-9]+$/;
const PAGE = 200;
const MAX_PAGES = 10; // per query; eBay stops at 10,000 results anyway

type Summary = {
  itemId: string;
  title: string;
  price?: { value: string; currency: string };
  shippingOptions?: { shippingCostType?: string; shippingCost?: { value: string } }[];
  buyingOptions?: string[];
  itemEndDate?: string;
  itemCreationDate?: string;
  itemLocation?: { country?: string };
  itemWebUrl?: string;
  image?: { imageUrl?: string };
  thumbnailImages?: { imageUrl?: string }[];
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function sameSecret(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function appToken() {
  const id = Deno.env.get("EBAY_CLIENT_ID");
  const secret = Deno.env.get("EBAY_CLIENT_SECRET");
  if (!id || !secret) throw new Error("EBAY_CLIENT_ID or EBAY_CLIENT_SECRET is not set.");
  const res = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=" + encodeURIComponent("https://api.ebay.com/oauth/api_scope"),
  });
  if (!res.ok) throw new Error(`eBay token: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

async function search(token: string, q: string, market: { id: string; country?: string }): Promise<Summary[]> {
  const out: Summary[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL("https://api.ebay.com/buy/browse/v1/item_summary/search");
    url.searchParams.set("q", q);
    url.searchParams.set("limit", String(PAGE));
    url.searchParams.set("offset", String(page * PAGE));
    if (market.country) url.searchParams.set("filter", `itemLocationCountry:${market.country}`);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": market.id },
    });
    if (!res.ok) throw new Error(`eBay search "${q}" on ${market.id}: ${res.status} ${await res.text()}`);
    const body = (await res.json()) as { itemSummaries?: Summary[]; total?: number; next?: string };
    out.push(...(body.itemSummaries ?? []));
    if (!body.next || !body.itemSummaries?.length) break;
  }
  return out;
}

/** US dollars per unit of each currency (European Central Bank rates, via
 *  frankfurter.dev). Missing rates leave a listing's dollar price empty. */
async function usdRates(): Promise<Map<string, number>> {
  const rates = new Map([["USD", 1]]);
  try {
    const res = await fetch("https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP,EUR");
    const body = (await res.json()) as { rates?: Record<string, number> };
    for (const [c, perUsd] of Object.entries(body.rates ?? {})) if (perUsd > 0) rates.set(c, 1 / perUsd);
  } catch {
    // Prices still show in their own currency.
  }
  return rates;
}

function money(v?: string) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  if (!sameSecret(req.headers.get("x-sync-secret") ?? "", Deno.env.get("EBAY_SYNC_SECRET") ?? "")) {
    return reply({ error: "Not allowed." }, 401);
  }
  const dryRun = Boolean(((await req.json().catch(() => ({}))) as { dryRun?: boolean }).dryRun);
  const started = new Date().toISOString();

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  try {
    // The catalog and nicknames, for matching.
    const [{ data: shards, error: e1 }, { data: aliases, error: e2 }, { data: manual, error: e3 }] = await Promise.all([
      db.from("shard_catalog").select("shard_id, item_code, design_id, design_name, display_name, creator, rarity_code, set_id, set_name, drop_type_code"),
      db.from("design_aliases").select("design_id, alias"),
      // An admin's decision about a listing wins over the matcher.
      db.from("ebay_manual_matches").select("item_id, shard_id, set_id, set_rarity, lot_shard_ids, ignored"),
    ]);
    if (e1 || e2 || e3) throw new Error(`catalog: ${(e1 ?? e2 ?? e3)!.message}`);
    const decided = new Map((manual ?? []).map((m) => [m.item_id as string, m]));
    const nick = new Map<number, string[]>();
    for (const a of aliases ?? []) nick.set(a.design_id, [...(nick.get(a.design_id) ?? []), a.alias]);
    const catalog = (shards ?? []).map((s) => ({ ...s, aliases: nick.get(s.design_id) ?? [] })) as MatchShard[];
    const match = matcher(catalog);
    const names = new Map(catalog.map((s) => [s.shard_id, `${s.creator} / ${s.display_name} (${s.rarity_code})`]));
    const setNames = new Map(catalog.map((s) => [s.set_id, `${s.creator} / ${s.set_name}`]));

    // Every listing from every query, once.
    const token = await appToken();
    const found = new Map<string, Summary>();
    for (const market of MARKETPLACES) {
      for (const q of QUERIES) for (const s of await search(token, q, market)) if (!found.has(s.itemId)) found.set(s.itemId, s);
    }
    const rates = await usdRates();
    const usd = (v: number | null, currency: string) => {
      const r = rates.get(currency);
      return v === null || !r ? null : Math.round(v * r * 100) / 100;
    };

    const rows = [];
    for (const s of found.values()) {
      if (!/shard/i.test(s.title ?? "")) continue;
      const price = money(s.price?.value);
      if (price === null || !s.itemWebUrl) continue;
      const page = new URL(s.itemWebUrl);
      const url = `${page.origin}${page.pathname}`;
      if (!ITEM_PAGE.test(url) || !/^v1\|\d+\|\d+$/.test(s.itemId)) continue;
      const ship = s.shippingOptions?.[0];
      const currency = s.price?.currency ?? "USD";
      const shipping = ship?.shippingCostType === "FIXED" ? money(ship.shippingCost?.value) : null;
      const image = s.image?.imageUrl ?? s.thumbnailImages?.[0]?.imageUrl ?? null;
      const d = decided.get(s.itemId);
      const m = d ? null : match(s.title);
      rows.push({
        item_id: s.itemId,
        ...(d
          ? {
              shard_id: d.shard_id,
              set_id: d.set_id,
              set_rarity: d.set_rarity,
              lot_shard_ids: d.lot_shard_ids,
              matched_by: d.ignored ? null : "manual",
            }
          : {
              shard_id: m && m.how !== "set" ? m.shard_id : null,
              set_id: m?.how === "set" ? m.set_id : null,
              set_rarity: m?.how === "set" ? m.rarity : null,
              lot_shard_ids: null,
              matched_by: m?.how ?? null,
            }),
        title: s.title.slice(0, 200),
        price,
        currency,
        shipping,
        price_usd: usd(price, currency),
        shipping_usd: usd(shipping, currency),
        auction: s.buyingOptions?.includes("AUCTION") ?? false,
        best_offer: s.buyingOptions?.includes("BEST_OFFER") ?? false,
        ends_at: s.itemEndDate ?? null,
        listed_at: s.itemCreationDate ?? null,
        country: /^[A-Z]{2}$/.test(s.itemLocation?.country ?? "") ? s.itemLocation!.country : null,
        url,
        image_url: image && image.startsWith("https://i.ebayimg.com/") ? image : null,
        last_seen_at: started,
      });
    }
    const matched = rows.filter((r) => r.matched_by).length;

    if (dryRun) {
      return reply({
        dryRun: true,
        listings: rows.length,
        matched,
        matches: rows
          .filter((r) => r.matched_by)
          .map((r) =>
            r.lot_shard_ids
              ? `lot of ${r.lot_shard_ids.map((id: number) => names.get(id)).join(", ")}  <=  ${r.title}`
              : r.set_id
                ? `${setNames.get(r.set_id)} · whole ${r.set_rarity ?? "?"} set  <=  ${r.title}`
                : `${names.get(r.shard_id!)}  <=  ${r.title}`,
          )
          .sort(),
        unmatched: rows.filter((r) => !r.matched_by).map((r) => r.title).sort(),
      });
    }

    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from("ebay_listings").upsert(rows.slice(i, i + 500), { onConflict: "item_id" });
      if (error) throw new Error(`save: ${error.message}`);
    }
    // Listings not seen this run have ended. Only clear them after a run that
    // found something, so an eBay hiccup never empties the table.
    let removed = 0;
    if (rows.length > 0) {
      const { count, error } = await db
        .from("ebay_listings")
        .delete({ count: "exact" })
        .lt("last_seen_at", started);
      if (error) throw new Error(`clean up: ${error.message}`);
      removed = count ?? 0;
    }
    await logRun(db, { started_at: started, listings: rows.length, matched, removed });
    return reply({ listings: rows.length, matched, removed });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (!dryRun) await logRun(db, { started_at: started, error: error.slice(0, 2000) });
    return reply({ error }, 500);
  }
});

/** Record a run for the admin page; a logging failure never fails the sync. */
async function logRun(db: ReturnType<typeof createClient>, run: Record<string, unknown>) {
  try {
    await db.from("ebay_sync_runs").insert(run);
    await db
      .from("ebay_sync_runs")
      .delete()
      .lt("started_at", new Date(Date.now() - 60 * 86400_000).toISOString());
  } catch {
    // Before the ebay_sync_runs migration, or a hiccup: skip it.
  }
}
