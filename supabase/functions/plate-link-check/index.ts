// plate-link-check: notice when Displate removes a design a backing plate
// links to.
//
// Each run looks at up to BATCH designs that backing plates still use and
// that haven't been looked at for a day (designs_to_check), one page at a
// time with a pause between, and records what Displate answered
// (record_design_check). The rules live in the database: a 404 marks a
// design missing; a second one at least 20 hours later takes its plates
// down and tells their suggesters. Anything other than a normal page or a
// 404/410 (403, 429, 5xx, timeouts) proves nothing and changes nothing.
//
// Runs every hour on a schedule (schedule.sql), so each design is looked at
// about once a day. POST {"dryRun": true} to see what Displate answers
// without recording anything. Each real run is logged in link_check_runs
// for the admin page.
//
// Deploy: Supabase dashboard > Edge Functions > Deploy a new function > Via
// editor, name it "plate-link-check", paste this file, and turn off "Verify
// JWT" (the schedule calls it with a shared secret instead).
// Secret (Edge Functions > Secrets): LINK_CHECK_SECRET. SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";

const BATCH = 30;
const PAUSE_MS = 1500;
const USER_AGENT = "ShardfolioLinkCheck/1.0 (+https://shardfolio.com)";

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

/** Displate's answer for a design page; 0 when it didn't answer. */
async function pageStatus(displateId: number): Promise<number> {
  try {
    const res = await fetch(`https://displate.com/displate/${displateId}`, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
    await res.body?.cancel();
    return res.status;
  } catch {
    return 0;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  if (!sameSecret(req.headers.get("x-sync-secret") ?? "", Deno.env.get("LINK_CHECK_SECRET") ?? "")) {
    return reply({ error: "Not allowed." }, 401);
  }
  const dryRun = Boolean(((await req.json().catch(() => ({}))) as { dryRun?: boolean }).dryRun);
  const started = new Date().toISOString();
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const counts = { checked: 0, missing: 0, removed: 0, skipped: 0 };
  const seen: { displate_id: number; status: number; result?: string }[] = [];
  let failure: string | null = null;

  try {
    const { data: due, error } = await db.rpc("designs_to_check", { how_many: BATCH });
    if (error) throw new Error(`designs_to_check: ${error.message}`);
    let refused = 0;
    for (const [i, d] of ((due ?? []) as { design_id: number; displate_id: number }[]).entries()) {
      if (i > 0) await sleep(PAUSE_MS);
      const status = await pageStatus(d.displate_id);
      counts.checked++;
      // Displate turning us away twice in a row: stop for now, try next hour.
      refused = status === 403 || status === 429 ? refused + 1 : 0;
      if (dryRun) {
        seen.push({ displate_id: d.displate_id, status });
      } else {
        const { data: result, error: e } = await db.rpc("record_design_check", {
          design: d.design_id,
          http_status: status,
        });
        if (e) throw new Error(`record_design_check: ${e.message}`);
        if (result === "missing") counts.missing++;
        else if (result === "removed") counts.removed++;
        else if (result === "skipped") counts.skipped++;
        seen.push({ displate_id: d.displate_id, status, result: result as string });
      }
      if (refused >= 2) {
        failure = `Displate refused us (${status}); stopped early.`;
        break;
      }
    }
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }

  if (!dryRun) {
    await db.rpc("log_link_check_run", {
      started,
      checked: counts.checked,
      missing: counts.missing,
      removed: counts.removed,
      skipped: counts.skipped,
      failure,
    });
  }
  return reply({ dryRun, ...counts, error: failure, seen }, failure && !counts.checked ? 500 : 200);
});
