// ebay-sync: refresh live eBay listings for Displate Shards.
//
// Searches eBay's Browse API (active listings), matches each title to a shard
// (match.ts) and replaces the contents of ebay_listings: new listings are
// added, prices updated, ended listings removed. Nothing about sellers is
// stored, and photos stay on eBay's servers.
//
// Runs on a schedule (schedule.sql). POST {"dryRun": true} to see what it
// would store without writing anything.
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

async function search(token: string, q: string): Promise<Summary[]> {
  const out: Summary[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL("https://api.ebay.com/buy/browse/v1/item_summary/search");
    url.searchParams.set("q", q);
    url.searchParams.set("limit", String(PAGE));
    url.searchParams.set("offset", String(page * PAGE));
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": "EBAY_US" },
    });
    if (!res.ok) throw new Error(`eBay search "${q}": ${res.status} ${await res.text()}`);
    const body = (await res.json()) as { itemSummaries?: Summary[]; total?: number; next?: string };
    out.push(...(body.itemSummaries ?? []));
    if (!body.next || !body.itemSummaries?.length) break;
  }
  return out;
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
    const [{ data: shards, error: e1 }, { data: aliases, error: e2 }] = await Promise.all([
      db.from("shard_catalog").select("shard_id, item_code, design_id, design_name, display_name, creator, rarity_code"),
      db.from("design_aliases").select("design_id, alias"),
    ]);
    if (e1 || e2) throw new Error(`catalog: ${(e1 ?? e2)!.message}`);
    const nick = new Map<number, string[]>();
    for (const a of aliases ?? []) nick.set(a.design_id, [...(nick.get(a.design_id) ?? []), a.alias]);
    const catalog = (shards ?? []).map((s) => ({ ...s, aliases: nick.get(s.design_id) ?? [] })) as MatchShard[];
    const match = matcher(catalog);
    const names = new Map(catalog.map((s) => [s.shard_id, `${s.creator} / ${s.display_name} (${s.rarity_code})`]));

    // Every listing from every query, once.
    const token = await appToken();
    const found = new Map<string, Summary>();
    for (const q of QUERIES) for (const s of await search(token, q)) found.set(s.itemId, s);

    const rows = [];
    for (const s of found.values()) {
      if (!/shard/i.test(s.title ?? "")) continue;
      const price = money(s.price?.value);
      if (price === null || !s.itemWebUrl) continue;
      const page = new URL(s.itemWebUrl);
      const url = `https://www.ebay.com${page.pathname}`;
      if (!/^https:\/\/www\.ebay\.com\/itm\//.test(url) || !/^v1\|\d+\|\d+$/.test(s.itemId)) continue;
      const ship = s.shippingOptions?.[0];
      const image = s.image?.imageUrl ?? s.thumbnailImages?.[0]?.imageUrl ?? null;
      const m = match(s.title);
      rows.push({
        item_id: s.itemId,
        shard_id: m?.shard_id ?? null,
        matched_by: m?.how ?? null,
        title: s.title.slice(0, 200),
        price,
        currency: s.price?.currency ?? "USD",
        shipping: ship?.shippingCostType === "FIXED" ? money(ship.shippingCost?.value) : null,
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
    const matched = rows.filter((r) => r.shard_id).length;

    if (dryRun) {
      return reply({
        dryRun: true,
        listings: rows.length,
        matched,
        matches: rows
          .filter((r) => r.shard_id)
          .map((r) => `${names.get(r.shard_id!)}  <=  ${r.title}`)
          .sort(),
        unmatched: rows.filter((r) => !r.shard_id).map((r) => r.title).sort(),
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
    return reply({ listings: rows.length, matched, removed });
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
