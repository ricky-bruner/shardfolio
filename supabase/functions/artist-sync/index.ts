// artist-sync: keep the list of Displate's verified artists (public.artists)
// current, from its public "Verified Creators" pages.
//
// Runs every hour (schedule.sql), but only has work once a week: a sweep of
// the whole list (about 130 pages), BATCH pages a run, so it takes about four
// runs. The database remembers where it got to (artist_sync_plan). If a page
// can't be read, the next run tries it again; the error shows on the admin page.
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
import { parseArtistList } from "./parse.ts";

const BATCH = 40;
const PAUSE_MS = 1500;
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

async function readPage(page: number) {
  const res = await fetch(`https://displate.com/browse-verified-creators?page=${page}`, {
    headers: { "User-Agent": USER_AGENT },
    redirect: "follow",
    signal: AbortSignal.timeout(10_000),
  });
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
  const run = { pages: 0, artists: 0, finished: false };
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
    if (!plan) return reply({ ...run, note: "Nothing to do: the list was read within the last week." });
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
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (sweep !== null) await db.rpc("fail_artist_sweep", { sweep, why });
    return reply({ ...run, error: why }, 500);
  }
});
