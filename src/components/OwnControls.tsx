"use client";

import Link from "next/link";
import { useCollection } from "@/lib/collection";

/**
 * Owned count + wishlist toggle for one shard. Signed-out visitors get a
 * prompt to sign in instead.
 */
export function OwnControls({
  shardId,
  name,
  size = "sm",
}: {
  shardId: number;
  name: string;
  size?: "sm" | "md";
}) {
  const { signedIn, loaded, get, update } = useCollection();
  const h = get(shardId);
  const owned = h.qty_owned;
  const btn = size === "md" ? "h-8 min-w-8 text-sm" : "h-7 min-w-7 text-xs";

  if (!signedIn) {
    return (
      <Link
        href="/signin/"
        className="inline-flex h-7 items-center text-[11px] font-medium text-muted hover:text-accent"
      >
        Sign in to track
      </Link>
    );
  }

  return (
    <div className={`flex items-center gap-1.5 ${loaded ? "" : "pointer-events-none opacity-50"}`}>
      {owned === 0 ? (
        <button
          type="button"
          onClick={() => update(shardId, { qty_owned: 1 })}
          className={`${btn} rounded-full border border-line bg-surface px-2.5 font-medium hover:border-accent hover:text-accent`}
          aria-label={`Mark ${name} as owned`}
        >
          + Own
        </button>
      ) : (
        <div
          className={`${btn} inline-flex items-center overflow-hidden rounded-full bg-accent font-medium text-white`}
          role="group"
          aria-label={`${name}: ${owned} owned`}
        >
          <button
            type="button"
            onClick={() => update(shardId, { qty_owned: owned - 1 })}
            className="h-full px-2 hover:bg-black/15"
            aria-label={owned === 1 ? `Remove ${name} from owned` : `Own one fewer ${name}`}
          >
            −
          </button>
          <span className="px-0.5 tabular-nums" title={owned > 1 ? `${owned - 1} duplicate(s)` : "Owned"}>
            {owned === 1 ? "✓" : `×${owned}`}
          </span>
          <button
            type="button"
            onClick={() => update(shardId, { qty_owned: owned + 1 })}
            className="h-full px-2 hover:bg-black/15"
            aria-label={`Own one more ${name}`}
          >
            +
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => update(shardId, { on_wishlist: !h.on_wishlist })}
        aria-pressed={h.on_wishlist}
        aria-label={h.on_wishlist ? `Remove ${name} from wishlist` : `Add ${name} to wishlist`}
        title={h.on_wishlist ? "On your wishlist" : "Add to wishlist"}
        className={`${btn} inline-flex items-center justify-center rounded-full border ${
          h.on_wishlist
            ? "border-pink-300 bg-pink-50 text-pink-600"
            : "border-line bg-surface text-muted hover:text-pink-600"
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 20.5s-7.5-4.6-9.4-9.3C1.3 7.9 3.4 4.5 6.8 4.5c2 0 3.5 1.1 4.2 2.4.7-1.3 2.2-2.4 4.2-2.4 3.4 0 5.5 3.4 4.2 6.7-1.9 4.7-9.4 9.3-9.4 9.3Z"
            fill={h.on_wishlist ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.8"
          />
        </svg>
      </button>
    </div>
  );
}

/** Dims art for shards the signed-in user doesn't own yet. */
export function useIsMissing(shardId: number) {
  const { signedIn, loaded, get } = useCollection();
  return signedIn && loaded && get(shardId).qty_owned === 0;
}
