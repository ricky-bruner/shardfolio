"use client";

import { useCallback, useEffect, useState } from "react";
import { DEPLOY_URL, loadDeploys, startDeploy, type DeployRun } from "@/lib/admin";
import { REBUILD_STARTED } from "./NewsAdmin";

const ago = (iso: string) => {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const running = (r: DeployRun | undefined) => !!r && r.status !== "completed";

function describe(r: DeployRun) {
  if (running(r)) return { dot: "bg-amber-400 animate-pulse", text: `Rebuilding, started ${ago(r.created_at)}` };
  if (r.conclusion === "success") return { dot: "bg-emerald-400", text: `Live, last rebuilt ${ago(r.updated_at)}` };
  if (r.conclusion === "cancelled") return { dot: "bg-white/40", text: `Last rebuild was cancelled ${ago(r.updated_at)}` };
  return { dot: "bg-red-400", text: `Last rebuild failed ${ago(r.updated_at)}` };
}

/**
 * "Rebuild the site": catalog edits only show once the static site is
 * rebuilt. Starts the deploy through the rebuild-site function and shows how
 * the latest one went.
 */
export function RebuildButton() {
  const [runs, setRuns] = useState<DeployRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const res = await loadDeploys();
    if ("error" in res) setError(res.error);
    else {
      setError(null);
      setRuns(res.runs);
    }
  }, []);

  useEffect(() => {
    let live = true;
    loadDeploys().then((res) => {
      if (!live) return;
      if ("error" in res) setError(res.error);
      else setRuns(res.runs);
    });
    return () => {
      live = false;
    };
  }, []);

  // A rebuild started elsewhere on the page (publishing a News post).
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const started = () => {
      clearTimeout(t);
      // GitHub takes a moment to list the new run.
      t = setTimeout(refresh, 4000);
    };
    window.addEventListener(REBUILD_STARTED, started);
    return () => {
      window.removeEventListener(REBUILD_STARTED, started);
      clearTimeout(t);
    };
  }, [refresh]);

  // While a rebuild runs, check on it every 15 seconds.
  const latest = runs?.[0];
  useEffect(() => {
    if (!running(latest)) return;
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [latest, refresh]);

  async function rebuild() {
    setBusy(true);
    const res = await startDeploy();
    if ("error" in res) {
      setError(res.error);
      setBusy(false);
      return;
    }
    // GitHub takes a moment to list the new run.
    setTimeout(async () => {
      await refresh();
      setBusy(false);
    }, 4000);
  }

  const state = latest ? describe(latest) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <button
        type="button"
        onClick={rebuild}
        disabled={busy || running(latest) || (!!error && !runs)}
        className="h-9 rounded-full bg-white px-4 font-semibold text-ink hover:bg-white/90 disabled:opacity-50"
      >
        {busy ? "Starting…" : running(latest) ? "Rebuilding…" : "Rebuild the site"}
      </button>
      {state && latest && (
        <span className="inline-flex items-center gap-2 text-white/75">
          <span aria-hidden className={`h-2 w-2 rounded-full ${state.dot}`} />
          {state.text}
          <a href={latest.url} target="_blank" rel="noreferrer" className="font-medium text-[#c7b4ff] hover:underline">
            Details ↗
          </a>
        </span>
      )}
      {error && (
        <span className="text-white/60">
          {error}{" "}
          <a href={DEPLOY_URL} target="_blank" rel="noreferrer" className="font-medium text-[#c7b4ff] hover:underline">
            Rebuild on GitHub ↗
          </a>
        </span>
      )}
      {!runs && !error && <span className="text-white/50">Checking the last rebuild…</span>}
    </div>
  );
}
