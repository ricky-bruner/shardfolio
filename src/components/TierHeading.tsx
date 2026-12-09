"use client";

import type { CatalogShard, RarityCode } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { FinishChips, finishStyle } from "./FinishChips";

/**
 * Heading for one rarity run of a Limited Drop ("Rare set"), with the
 * signed-in user's progress on it. `shards` is the whole tier, so filters
 * on the page don't change the count.
 */
export function TierHeading({
  code,
  label,
  finish,
  shards,
  size = "md",
}: {
  code: RarityCode;
  label: string;
  finish: string | null;
  shards: CatalogShard[];
  size?: "sm" | "md";
}) {
  const { signedIn, loaded, get } = useCollection();
  const owned = shards.filter((s) => get(s.shard_id).qty_owned > 0).length;
  const complete = owned === shards.length;
  const pct = Math.round((owned / shards.length) * 100);

  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${
        size === "md" ? "mb-5 border-b border-line pb-2" : "mb-3"
      }`}
    >
      <span className={`rarity-tag !static ${size === "md" ? "!text-xs" : ""}`} data-rarity={code} data-finish={finishStyle(finish)}>
        {label}
      </span>
      <span
        className={
          size === "md"
            ? "font-display text-xl font-bold tracking-tight"
            : "text-sm font-semibold"
        }
      >
        {shards.length} designs
      </span>
      <FinishChips finish={finish} />
      {signedIn && loaded && (
        <span className="ml-auto flex items-center gap-2 text-xs">
          <span
            className={`font-semibold tabular-nums ${complete ? "text-emerald-700" : "text-ink"}`}
          >
            {complete ? "Complete ✓" : `${owned}/${shards.length}`}
          </span>
          <span
            className="h-1.5 w-20 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuenow={owned}
            aria-valuemin={0}
            aria-valuemax={shards.length}
            aria-label={`${label} set: ${owned} of ${shards.length} owned`}
          >
            <span
              className={`block h-full rounded-full ${complete ? "bg-emerald-500" : "bg-accent"}`}
              style={{ width: `${pct}%` }}
            />
          </span>
        </span>
      )}
    </div>
  );
}
