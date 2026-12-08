"use client";

import type { CatalogSet } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { progressLabel, setProgress } from "@/lib/progress";

/** "4/6" (or designs + finishes for Limited Drops) with a progress bar. */
export function SetProgressBadge({
  set,
  large = false,
  tone = "light",
}: {
  set: CatalogSet;
  large?: boolean;
  /** "dark" for use on the night-coloured bands. */
  tone?: "light" | "dark";
}) {
  const { signedIn, loaded, get } = useCollection();
  // Nothing to track until it's out.
  if (!signedIn || !loaded || set.unreleased) return null;
  const p = setProgress(set, get);
  const pct = p.total ? Math.round((p.owned / p.total) * 100) : 0;
  const dark = tone === "dark";

  return (
    <div className={large ? "min-w-48" : "min-w-36"}>
      <div className={`flex items-center gap-2 ${large ? "text-sm" : "text-xs"}`}>
        <span
          className={`font-medium ${
            p.complete ? (dark ? "text-emerald-300" : "text-emerald-700") : dark ? "text-white" : "text-ink"
          }`}
        >
          {p.complete && !p.best ? "Complete ✓" : progressLabel(p)}
        </span>
        {!p.complete && <span className={dark ? "text-white/50" : "text-muted"}>owned</span>}
      </div>
      <div
        className={`mt-1 h-1.5 overflow-hidden rounded-full ${dark ? "bg-white/15" : "bg-line"}`}
        role="progressbar"
        aria-valuenow={p.owned}
        aria-valuemin={0}
        aria-valuemax={p.total}
        aria-label={`${set.creator} ${set.name}: ${p.owned} of ${p.total} owned`}
      >
        <div
          className={`h-full rounded-full ${
            p.complete ? "bg-emerald-500" : dark ? "bg-gradient-to-r from-[#9fdcff] to-[#c7b4ff]" : "bg-accent"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
