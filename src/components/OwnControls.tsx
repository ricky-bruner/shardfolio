"use client";

import Link from "next/link";
import { useCollection } from "@/lib/collection";

/**
 * Owned count plus favorite and wishlist toggles for one shard. Signed-out visitors get a
 * prompt to sign in instead.
 */
export function OwnControls({
  shardId,
  name,
  size = "sm",
  canOwn = true,
  stacked = false,
}: {
  /** One full-width, labelled control per line (the shard panel on phones).
   *  Cards instead give Own the full width on phones and leave favorite and
   *  wishlist to the panel. */
  stacked?: boolean;
  shardId: number;
  name: string;
  size?: "sm" | "md";
  /** False for shards that aren't out yet: wishlist and favorite only. */
  canOwn?: boolean;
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
    <div
      className={`flex ${stacked ? "flex-col items-stretch gap-2" : "items-center gap-1.5"} ${
        loaded ? "" : "pointer-events-none opacity-50"
      }`}
    >
      {!canOwn ? null : owned === 0 ? (
        <button
          type="button"
          onClick={() => update(shardId, { qty_owned: 1 })}
          className={`${btn} ${stacked ? "w-full" : "w-full sm:w-auto"} rounded-full border border-ink/15 bg-surface px-3 font-semibold hover:border-ink hover:bg-ink hover:text-white`}
          aria-label={`Own: mark ${name} as owned`}
        >
          + Own
        </button>
      ) : (
        <div
          className={`${btn} inline-flex items-center overflow-hidden rounded-full bg-accent font-medium text-white ${stacked ? "justify-between" : "flex-1 justify-between sm:flex-none sm:justify-start"}`}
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
      {stacked ? (
        <Toggles shardId={shardId} name={name} btn={`${btn} w-full justify-start gap-2 px-3`} labeled />
      ) : (
        <span className="hidden items-center gap-1.5 sm:inline-flex">
          <Toggles shardId={shardId} name={name} btn={`${btn} justify-center`} />
        </span>
      )}
    </div>
  );
}

/** A check (or ×N) in the plate's top-right corner for shards you own. */
export function OwnedMark({ shardId }: { shardId: number }) {
  const { signedIn, loaded, get } = useCollection();
  const owned = signedIn && loaded ? get(shardId).qty_owned : 0;
  if (owned === 0) return null;
  return (
    <span
      className="absolute top-1 right-1 z-[2] inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold text-white shadow-md ring-[1.5px] ring-white transition-transform group-hover:-translate-y-1 sm:top-2 sm:right-2 sm:h-6 sm:min-w-6 sm:px-1.5 sm:text-[11px] sm:ring-2"
      title={owned > 1 ? `Owned · ${owned - 1} duplicate${owned > 2 ? "s" : ""}` : "Owned"}
    >
      {owned > 1 ? `×${owned}` : (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-2.5 w-2.5 sm:h-3 sm:w-3">
          <path d="M4 12.5 9.5 18 20 6.5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      <span className="sr-only">Owned</span>
    </span>
  );
}

/** Favorite and wishlist toggles. */
function Toggles({ shardId, name, btn, labeled = false }: { shardId: number; name: string; btn: string; labeled?: boolean }) {
  const { get, update } = useCollection();
  const h = get(shardId);
  return (
    <>
        <button
          type="button"
          onClick={() => update(shardId, { is_favorite: !h.is_favorite })}
          aria-pressed={h.is_favorite}
          aria-label={h.is_favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
          title={h.is_favorite ? "One of your favorites" : "Favorite"}
          className={`${btn} inline-flex items-center rounded-full border ${
            h.is_favorite
              ? "border-pink-300 bg-pink-50 text-pink-600"
              : "border-line bg-surface text-muted hover:text-pink-600"
          }`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 20.5s-7.5-4.6-9.4-9.3C1.3 7.9 3.4 4.5 6.8 4.5c2 0 3.5 1.1 4.2 2.4.7-1.3 2.2-2.4 4.2-2.4 3.4 0 5.5 3.4 4.2 6.7-1.9 4.7-9.4 9.3-9.4 9.3Z"
              fill={h.is_favorite ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
          {labeled && <span>{h.is_favorite ? "Favorited" : "Favorite"}</span>}
        </button>
        <button
          type="button"
          onClick={() => update(shardId, { on_wishlist: !h.on_wishlist })}
          aria-pressed={h.on_wishlist}
          aria-label={h.on_wishlist ? `Remove ${name} from wishlist` : `Add ${name} to wishlist`}
          title={h.on_wishlist ? "On your wishlist" : "Add to wishlist"}
          className={`${btn} inline-flex items-center rounded-full border ${
            h.on_wishlist
              ? "border-accent/40 bg-accent-soft text-accent"
              : "border-line bg-surface text-muted hover:text-accent"
          }`}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 6h11M9 12h11M9 18h6" />
            {h.on_wishlist ? (
              <path d="M3.5 6h.01M3.5 12h.01M16.5 18.2l1.8 1.8 3.2-3.6" />
            ) : (
              <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01M19 15.5v5M16.5 18h5" />
            )}
          </svg>
          {labeled && <span>{h.on_wishlist ? "Wishlisted" : "Wishlist"}</span>}
        </button>
    </>
  );
}
