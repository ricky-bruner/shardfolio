"use client";

import { useEffect, useState } from "react";
import { loadSyncStatus, type SyncRun, type SyncStatus } from "@/lib/admin";
import { RunNow } from "./RunNow";

// The sync runs every hour; past this, something's off.
const STALE_HOURS = 3;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const hoursSince = (iso: string) => (Date.now() - Date.parse(iso)) / 3600_000;

function ago(iso: string) {
  const h = hoursSince(iso);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min ago`;
  if (h < 48) return `${Math.round(h)} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** How the eBay sync is doing: its last runs and what's stored now. */
export function SyncStatusPanel() {
  const [status, setStatus] = useState<SyncStatus | { error: string } | null>(null);
  const [showRuns, setShowRuns] = useState(false);
  // Goes up when a run finishes, to load what it did.
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    loadSyncStatus().then((s) => live && setStatus(s));
    return () => {
      live = false;
    };
  }, [round]);

  if (!status) return <p className="mb-5 text-sm text-muted">Checking the eBay sync…</p>;
  if ("error" in status) return <p className="mb-5 text-sm text-muted">eBay sync status: {status.error}</p>;

  const last: SyncRun | undefined = status.runs[0];
  const lastGood = status.runs.find((r) => !r.error);
  // Before the sync logs runs, fall back to when listings were last refreshed.
  const refreshed = lastGood?.started_at ?? status.last_seen_at;
  const failing = !!last?.error;
  const stale = !refreshed || hoursSince(refreshed) > STALE_HOURS;
  const bad = failing || stale || !!last?.edition_error;
  const tone = bad ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50";
  const dot = bad ? "bg-red-500" : "bg-emerald-500";

  return (
    <>
    <RunNow job="ebay" onDone={() => setRound((r) => r + 1)} />
    <div className={`mb-6 rounded-2xl border p-4 ${tone}`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span className="inline-flex items-center gap-2 font-semibold">
          <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          {failing
            ? `The last sync failed (${ago(last!.started_at)})`
            : stale
              ? refreshed
                ? `No sync for ${ago(refreshed).replace(" ago", "")}`
                : "The sync hasn't run yet"
              : `Synced ${ago(refreshed!)}`}
        </span>
        <span className="text-muted">
          Shards: {status.listings} listings · {status.matched} matched
          {last && !last.error && last.removed != null && ` · ${last.removed} ended last run`}
          {last?.edition_listings != null &&
            ` · Limited Editions: ${last.edition_listings} listings · ${last.edition_matched} matched`}
        </span>
        {status.runs.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowRuns(!showRuns)}
            aria-expanded={showRuns}
            className="ml-auto text-xs font-semibold text-accent hover:underline"
          >
            {showRuns ? "Hide runs" : `Last ${status.runs.length} runs`}
          </button>
        ) : (
          <span className="ml-auto text-xs text-muted">Runs show here once the updated sync function is deployed.</span>
        )}
      </div>
      {failing && <p className="mt-2 font-mono text-xs break-words text-red-800">{last!.error}</p>}
      {last?.edition_error && (
        <p className="mt-2 text-xs break-words text-red-800">
          Shards synced, but Limited Editions failed: <span className="font-mono">{last.edition_error}</span>
        </p>
      )}
      {stale && !failing && (
        <p className="mt-2 text-xs text-red-800">
          It should run every hour. Check the ebay-sync schedule and function logs in Supabase.
        </p>
      )}
      {showRuns && (
        <table className="mt-3 w-full text-left text-xs">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-medium">Started</th>
              <th className="py-1 font-medium">Took</th>
              <th className="py-1 font-medium">Listings</th>
              <th className="py-1 font-medium">Matched</th>
              <th className="py-1 font-medium">Ended</th>
              <th className="py-1 font-medium">Editions</th>
              <th className="py-1 font-medium">Result</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {status.runs.map((r) => (
              <tr key={r.id} className="border-t border-black/5">
                <td className="py-1">{when(r.started_at)}</td>
                <td className="py-1">{Math.max(1, Math.round((Date.parse(r.finished_at) - Date.parse(r.started_at)) / 1000))} s</td>
                <td className="py-1">{r.listings ?? "—"}</td>
                <td className="py-1">{r.matched ?? "—"}</td>
                <td className="py-1">{r.removed ?? "—"}</td>
                <td className={`py-1 ${r.edition_error ? "text-red-700" : ""}`} title={r.edition_error ?? undefined}>
                  {r.edition_error ? "Failed" : r.edition_listings != null ? `${r.edition_matched} of ${r.edition_listings}` : "—"}
                </td>
                <td className={`py-1 ${r.error ? "text-red-700" : ""}`} title={r.error ?? undefined}>
                  {r.error ? `Failed: ${r.error.slice(0, 60)}${r.error.length > 60 ? "…" : ""}` : "OK"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
    </>
  );
}
