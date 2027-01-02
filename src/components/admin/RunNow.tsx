"use client";

import { useEffect, useRef, useState } from "react";
import { loadSyncNow, runSync, type SyncJob, type SyncNow } from "@/lib/admin";

const ago = (iso: string) => {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
};

const n = (v: unknown, one: string, many = `${one}s`) => {
  const x = Number(v) || 0;
  return `${x.toLocaleString("en-US")} ${x === 1 ? one : many}`;
};

/** "17 * * * *" as words, for the kinds we use. */
function often(cron: string | null): string {
  if (!cron) return "Not on a schedule.";
  const [minute, hour] = cron.split(" ");
  const step = /\/(\d+)$/.exec(minute);
  if (step && hour === "*") return `Runs by itself every ${step[1]} minutes.`;
  if (/^\d+$/.test(minute) && hour === "*") return "Runs by itself every hour.";
  const hours = /^\*\/(\d+)$/.exec(hour);
  return hours ? `Runs by itself every ${hours[1]} hours.` : `Runs by itself (${cron}).`;
}

type Reply = Record<string, unknown> & { error?: string | null };

/** What a sync's answer comes to, in a sentence. */
function outcome(job: SyncJob, r: Reply): string {
  if (job === "ebay") {
    const e = (r.editions ?? {}) as Reply;
    return `${n(r.listings, "shard listing")} (${n(r.matched, "matched", "matched")})${
      e.error ? "" : `, ${n(e.listings, "Limited Edition listing")} (${n(e.matched, "matched", "matched")})`
    }`;
  }
  if (job === "editions") {
    return [
      r.discovered ? "looked for new editions" : null,
      `read ${Number(r.read) || 0}`,
      `${Number(r.added) || 0} new`,
      r.failed ? `${r.failed} couldn’t be read` : null,
      r.rebuilt ? "rebuilding the site" : null,
    ]
      .filter(Boolean)
      .join(", ");
  }
  const parts = [
    r.artists ? n(r.artists, "artist") : null,
    r.artist_pages ? `${n(r.artworks, "artwork")} from ${n(r.artist_pages, "page")}` : null,
    r.new_collections ? n(r.new_collections, "new collection") : null,
    r.collection_pages ? n(r.collection_pages, "collection page") : null,
    r.failed ? `${r.failed} couldn’t be read` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "nothing to do";
}

function result(job: SyncJob, last: NonNullable<SyncNow["last"]>): { text: string; bad: boolean } {
  let r: Reply | null = null;
  try {
    r = last.reply ? (JSON.parse(last.reply) as Reply) : null;
  } catch {
    // Not the sync's own answer.
  }
  const error = last.error ?? r?.error ?? (job === "ebay" ? ((r?.editions as Reply | undefined)?.error ?? null) : null);
  if (error) return { text: error, bad: true };
  if (r && last.status_code === 200) return { text: outcome(job, r), bad: false };
  return last.status_code
    ? { text: `It answered ${last.status_code}. Check its logs in Supabase.`, bad: true }
    : { text: "No answer came back. Check its logs in Supabase.", bad: true };
}

/** Run a sync now, and how its last run went. */
export function RunNow({ job, onDone }: { job: SyncJob; onDone?: () => void }) {
  // Null while loading, or before the migration.
  const [now, setNow] = useState<SyncNow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  const last = now?.last ?? null;
  const running = !!last?.running;
  useEffect(() => {
    let live = true;
    const look = async () => {
      const s = await loadSyncNow(job);
      if (!live || !s) return;
      setNow(s);
      // It was going and has finished: show what it brought in.
      if (running && !s.last?.running) done.current?.();
    };
    if (!running) look();
    // Often while one runs; otherwise now and then, for the schedule's.
    const t = setInterval(look, running ? 4000 : 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [job, running]);

  if (!now) return null;

  async function start() {
    setBusy(true);
    setError(await runSync(job));
    const s = await loadSyncNow(job);
    if (s) setNow(s);
    setBusy(false);
  }

  const went = last && !running ? result(job, last) : null;
  return (
    <div className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <button
        type="button"
        onClick={start}
        disabled={busy || running}
        className="h-9 shrink-0 rounded-full bg-ink px-4 font-semibold text-white hover:bg-accent disabled:opacity-40"
      >
        {running ? "Running…" : busy ? "Starting…" : "Run now"}
      </button>
      <p role="status" className="min-w-0 flex-1 basis-72">
        {running ? (
          <>
            Started {last!.by_hand ? "by hand" : "on schedule"} {ago(last!.started_at)}. It can take two minutes.
          </>
        ) : went ? (
          <>
            Last run {ago(last!.started_at)}:{" "}
            <span className={went.bad ? "break-words text-red-700" : ""}>{went.text}.</span>
          </>
        ) : null}{" "}
        <span className="text-muted">{often(now.schedule)}</span>
        {error && <span className="block text-red-700">{error}.</span>}
      </p>
    </div>
  );
}
