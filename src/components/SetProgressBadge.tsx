"use client";

import type { CatalogSet } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { progressLabel, setProgress } from "@/lib/progress";

/** "4/6" (or designs + finishes for Limited Drops) with a progress bar. */
export function SetProgressBadge({
  set,
  large = false,
}: {
  set: CatalogSet;
  large?: boolean;
}) {
  const { signedIn, loaded, get } = useCollection();
  if (!signedIn || !loaded) return null;
  const p = setProgress(set, get);
  const pct = p.total ? Math.round((p.owned / p.total) * 100) : 0;

  return (
    <div className={large ? "min-w-48" : "min-w-36"}>
      <div className={`flex items-center gap-2 ${large ? "text-sm" : "text-xs"}`}>
        <span className={`font-medium ${p.complete ? "text-emerald-700" : "text-ink"}`}>
          {p.complete ? "Complete ✓" : progressLabel(set, p)}
        </span>
        {!p.complete && <span className="text-muted">owned</span>}
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuenow={p.owned}
        aria-valuemin={0}
        aria-valuemax={p.total}
        aria-label={`${set.creator} ${set.name}: ${p.owned} of ${p.total} owned`}
      >
        <div
          className={`h-full rounded-full ${p.complete ? "bg-emerald-500" : "bg-accent"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
