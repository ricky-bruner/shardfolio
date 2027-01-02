// artist-sync: keep Displate's verified artists (public.artists), their artworks
// (public.artworks) and collections (public.collections) current, from its
// public "Verified Creators" pages and the artists' own.
//
// Runs every hour (schedule.sql) and reads up to BATCH pages:
//   - Once a week, a sweep of the whole list (about 130 pages, so four runs).
//     The database remembers where it got to (artist_sync_plan).
//   - Otherwise artists' own pages, 108 artworks to a page (artist_works_plan):
//     ones never read, then ones whose artwork count changed, then any not read
//     for 60 days. The first fill is about 4,900 pages, so five days or so.
//   - When no artist is waiting, their collections (collections_plan), each
//     again after 30 days. The first fill takes nine days or more.
// Once a week one run goes through Displate's sitemap of collections instead,
// for new ones; artists' pages name the small ones it leaves out.
// A list page that can't be read is tried again next run, any other the
// next day. Errors show on the admin page.
//
// POST {"dryRun": true} reads the first page and returns what it would save.
//
// Deploy: Supabase dashboard > Edge Functions > Deploy a new function > Via
// editor, name it "artist-sync", paste this file, add a second file named
// parse.ts with that file's contents, and turn off "Verify JWT" (the schedule
// calls it with a shared secret instead).
// Secrets: none to add. It shares EDITION_SYNC_SECRET with edition-sync;
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { parseArtistList, parseArtistPage, parseCollectionIndex, parseCollectionList, parseCollectionPage } from "./parse.ts";

const BATCH = 40;
const PAUSE_MS = 1500;
const COLLECTIONS = "https://sitemaps.displate.com/sitemap-collections-index.xml";
/** Give up on a run after this many pages in a row can't be read. */
const MISSES = 3;
/** Stop starting new pages after this long; the next run carries on. */
const TIME_LIMIT_MS = 100_000;
const USER_AGENT = "ShardfolioArtists/1.0 (+https://shardfolio.com)";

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const get = (url: string, patience = 10_000) =>
  fetch(url, { headers: { "User-Agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(patience) });

async function getXml(url: string) {
  const res = await get(url, 30_000);
  if (!res.ok) throw new Error(`Displate's sitemap answered ${res.status}`);
  return await res.text();
}

async function readPage(page: number) {
  const res = await get(`https://displate.com/browse-verified-creators?page=${page}`);
  if (!res.ok) throw new Error(`Displate answered ${res.status} for page ${page} of its verified artists`);
  try {
    return parseArtistList(await res.text(), page);
  } catch (e) {
    throw new Error(`Page ${page} of Displate's verified artists can't be read: ${e instanceof Error ? e.message : e}`);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  if (!sameSecret(req.headers.get("x-sync-secret") ?? "", Deno.env.get("EDITION_SYNC_SECRET") ?? "")) {
    return reply({ error: "Not allowed." }, 401);
  }
  const dryRun = Boolean(((await req.json().catch(() => ({}))) as { dryRun?: boolean }).dryRun);
  const begun = Date.now();
  const run = { pages: 0, artists: 0, finished: false, artist_pages: 0, artworks: 0, collection_pages: 0, new_collections: 0, failed: 0 };
  let sweep: number | null = null;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const rpc = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data as T;
  };

  try {
    if (dryRun) return reply({ dryRun, ...(await readPage(1)) });

    const plan = (await rpc<{ sweep: number; page: number }[]>("artist_sync_plan"))[0];
    if (plan) {
      sweep = plan.sweep;
      for (let page = plan.page; run.pages < BATCH && !run.finished; page++) {
        if (run.pages > 0) {
          if (Date.now() - begun > TIME_LIMIT_MS) break;
          await sleep(PAUSE_MS);
        }
        const { total, artists } = await readPage(page);
        run.finished = await rpc<boolean>("save_artists", { sweep, page, total, list: artists });
        run.pages++;
        run.artists += artists.length;
      }
      return reply(run);
    }

    // Big files, so a run of their own.
    const nicks = await rpc<string[] | null>("collections_to_find");
    if (nicks) {
      let why: string | null = null;
      try {
        const files = parseCollectionIndex(await getXml(COLLECTIONS));
        if (files.length === 0) throw new Error("Displate's list of collections is empty or has changed");
        const wanted = new Set(nicks);
        for (const url of files) {
          run.new_collections += await rpc<number>("queue_collections", { list: parseCollectionList(await getXml(url), wanted) });
        }
      } catch (e) {
        why = e instanceof Error ? e.message : String(e);
      }
      await rpc("collections_found", { why });
      return reply({ ...run, error: why }, why ? 500 : 200);
    }

    // The lists are up to date: read artists' own pages, then collections.
    let missed = 0; // in a row
    for (let n = 0; n < BATCH && Date.now() - begun < TIME_LIMIT_MS; n++) {
      const artist = (await rpc<{ artist: number; nick: string; page: number }[]>("artist_works_plan"))[0];
      const collection = artist
        ? null
        : (await rpc<{ collection: number; nick: string; slug: string; page: number }[]>("collections_plan"))[0];
      const next = artist ?? collection;
      if (!next) break;
      if (n > 0) await sleep(PAUSE_MS);
      const path = encodeURIComponent(next.nick) + (collection ? `/${collection.slug}` : "");
      let gone = false;
      try {
        const res = await get(`https://displate.com/artist/${path}?page=${next.page}`);
        if (!res.ok) {
          gone = res.status === 404 || res.status === 410;
          // Refused: don't try the others.
          if (res.status === 403 || res.status === 429) missed = MISSES;
          throw new Error(`Displate answered ${res.status}`);
        }
        const html = await res.text();
        if (collection) {
          const { name, ...rest } = parseCollectionPage(html, next.nick, collection.slug, next.page);
          await rpc("save_collection", { collection: collection.collection, page: next.page, title: name, ...rest });
          run.collection_pages++;
        } else {
          const { total, last, artworks, collections } = parseArtistPage(html, next.nick, next.page);
          await rpc("save_artworks", { artist: artist.artist, page: next.page, total, last, list: artworks });
          if (next.page === 1 && collections.length) await rpc("queue_named_collections", { artist: artist.artist, slugs: collections });
          run.artist_pages++;
          run.artworks += artworks.length;
        }
        missed = 0;
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        if (collection) await rpc("miss_collection", { collection: collection.collection, why, gone });
        else await rpc("miss_artworks", { artist: artist.artist, why });
        run.failed++;
        // A page that's gone says nothing about the next one.
        if (!gone && ++missed >= MISSES) return reply({ ...run, error: `Stopped early at ${path}: ${why}` }, 500);
      }
    }
    return reply(run);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (sweep !== null) await db.rpc("fail_artist_sweep", { sweep, why });
    return reply({ ...run, error: why }, 500);
  }
});
