// edition-sync: keep the Limited Edition catalog (public.editions) current.
//
// Runs every hour (schedule.sql). What there is to do comes from the database
// (edition_sync_plan, editions_to_read):
//   - First run: queue every edition in Displate's public limited-edition
//     sitemaps. The next runs read BATCH pages each until none are waiting.
//   - After that: once a day, look for new editions and read the ones on sale
//     or coming up again for their stock. The rest are looked at monthly, to
//     notice when Displate takes a page down; the edition stays here.
//     Around a drop's release its page is read every hour instead.
//   - When new editions are in (or one goes on sale) and none are waiting: rebuild the site, so
//     each gets its page.
// Facts only: art stays on Displate's CDN. If pages stop looking as expected
// (parse.ts), nothing is saved and the run's error shows on the admin page.
//
// POST {"dryRun": true} reads up to 3 pages and returns what it would save.
//
// Deploy: Supabase dashboard > Edge Functions > Deploy a new function > Via
// editor, name it "edition-sync", paste this file, add a second file named
// parse.ts with that file's contents, and turn off "Verify JWT" (the
// schedule calls it with a shared secret instead).
// Secrets (Edge Functions > Secrets): EDITION_SYNC_SECRET, and
// GITHUB_DEPLOY_TOKEN (already there for rebuild-site). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { parseEditionPage, parseSitemap, parseSitemapIndex } from "./parse.ts";

const BATCH = 30;
const PAUSE_MS = 1500;
/** Stop starting new pages after this long; the next run carries on. */
const TIME_LIMIT_MS = 100_000;
const USER_AGENT = "ShardfolioEditions/1.0 (+https://shardfolio.com)";
const SITEMAPS = "https://sitemaps.displate.com/sitemap-limited-products-index.xml";
const DISPATCH = "https://api.github.com/repos/ricky-bruner/shardfolio/actions/workflows/deploy.yml/dispatches";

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

const get = (url: string) =>
  fetch(url, { headers: { "User-Agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(10_000) });

async function getXml(url: string) {
  const res = await get(url);
  if (!res.ok) throw new Error(`Displate's sitemap answered ${res.status}`);
  return await res.text();
}

/**
 * Edition numbers in the sitemaps: all of them, or the latest year's. A drop
 * is filed under the month its art was uploaded, often months before it sells.
 */
async function findEditions(all: boolean): Promise<number[]> {
  const months = parseSitemapIndex(await getXml(SITEMAPS));
  if (months.length === 0) throw new Error("Displate's limited-edition sitemap is empty or has changed");
  const ids: number[] = [];
  for (const url of all ? months : months.slice(-12)) {
    ids.push(...parseSitemap(await getXml(url)));
    await sleep(250);
  }
  return ids;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  if (!sameSecret(req.headers.get("x-sync-secret") ?? "", Deno.env.get("EDITION_SYNC_SECRET") ?? "")) {
    return reply({ error: "Not allowed." }, 401);
  }
  const dryRun = Boolean(((await req.json().catch(() => ({}))) as { dryRun?: boolean }).dryRun);
  const begun = Date.now();
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const rpc = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data as T;
  };

  if (dryRun) {
    try {
      const ids = (await findEditions(false)).slice(-3);
      const seen = [];
      for (const id of ids) {
        const res = await get(`https://displate.com/limited-edition/displate/${id}`);
        seen.push(res.ok ? parseEditionPage(await res.text(), id) : { id, status: res.status });
        await sleep(PAUSE_MS);
      }
      return reply({ dryRun, seen });
    } catch (e) {
      return reply({ dryRun, error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }

  const run = { discovered: false, read: 0, added: 0, failed: 0, rebuilt: false };
  let failure: string | null = null;

  try {
    type Plan = { fill: boolean; discover: boolean; rebuild: boolean };
    const plan = (await rpc<Plan[]>("edition_sync_plan"))[0];

    if (plan.discover || plan.fill) {
      try {
        await rpc("queue_editions", { ids: await findEditions(plan.fill) });
        run.discovered = true;
      } catch (e) {
        // Still read what's already known.
        failure = e instanceof Error ? e.message : String(e);
      }
    }

    // The first run only fills the queue; its sitemaps take a while.
    if (!plan.fill) {
      const done = new Set<number>();
      const misses: { id: number; why: string; gone: boolean }[] = [];
      let refused = 0;
      let unreadable = 0;
      // Reading a page can turn up new drops, so ask again until there's nothing new.
      reading: while (done.size < BATCH) {
        const due = (await rpc<{ displate_id: number }[]>("editions_to_read", { how_many: BATCH }))
          .map((d) => d.displate_id)
          .filter((id) => !done.has(id));
        if (due.length === 0) break;
        for (const id of due) {
          if (done.size >= BATCH || Date.now() - begun > TIME_LIMIT_MS) break reading;
          if (done.size > 0) await sleep(PAUSE_MS);
          done.add(id);
          let status = 0;
          let html = "";
          try {
            const res = await get(`https://displate.com/limited-edition/displate/${id}`);
            status = res.status;
            html = await res.text();
          } catch {
            // No answer: status stays 0.
          }
          if (status === 403 || status === 429) {
            if (++refused >= 2) {
              failure = `Displate refused us (${status}); stopped early.`;
              break reading;
            }
            continue;
          }
          refused = 0;
          if (status === 404 || status === 410) {
            misses.push({ id, why: `Displate has no such edition (${status})`, gone: true });
            continue;
          }
          if (status !== 200) continue; // Proves nothing: try again next hour.
          try {
            const { edition, others } = parseEditionPage(html, id);
            if ((await rpc<string>("save_edition", { e: edition })) === "added") run.added++;
            if (others.length) await rpc("queue_editions", { ids: others });
            run.read++;
          } catch (e) {
            const why = e instanceof Error ? e.message : String(e);
            misses.push({ id, why, gone: false });
            // Nothing readable at all: their pages have changed, not one edition.
            if (++unreadable >= 3 && run.read === 0) {
              failure = `Displate's edition pages can't be read (${why}); stopped, nothing changed.`;
              break reading;
            }
          }
        }
      }
      run.failed = misses.length;
      // When every page is unreadable it isn't those editions' fault: keep their tries.
      for (const m of misses) {
        if (m.gone || run.read > 0) await rpc("miss_edition", m);
      }

      if ((await rpc<Plan[]>("edition_sync_plan"))[0].rebuild) {
        const token = Deno.env.get("GITHUB_DEPLOY_TOKEN");
        if (!token) throw new Error("The GITHUB_DEPLOY_TOKEN secret isn't set, so the site wasn't rebuilt.");
        const res = await fetch(DISPATCH, {
          method: "POST",
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${token}`,
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "shardfolio-rebuild",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ref: "main" }),
        });
        if (res.status !== 204) throw new Error(`Couldn't rebuild the site: GitHub said ${res.status}`);
        run.rebuilt = true;
      }
    }
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }

  const { error: logError } = await db.rpc("log_edition_sync_run", {
    started: new Date(begun).toISOString(),
    ...run,
    failure,
  });
  return reply({ ...run, error: failure ?? logError?.message ?? null }, failure && !run.read ? 500 : 200);
});
