"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "./auth";
import { supabase } from "./supabase";

/** What the signed-in user has recorded for one shard. */
export type Holding = {
  qty_owned: number;
  qty_for_trade: number;
  on_wishlist: boolean;
  is_favorite: boolean;
  /** Position among the user's favorites; lower comes first. */
  favorite_rank: number | null;
};

const EMPTY: Holding = {
  qty_owned: 0,
  qty_for_trade: 0,
  on_wishlist: false,
  is_favorite: false,
  favorite_rank: null,
};

/** Sort favorites by the user's chosen order (unranked last). */
export function byFavoriteRank(a: Holding, b: Holding) {
  const ra = a.favorite_rank ?? Number.MAX_SAFE_INTEGER;
  const rb = b.favorite_rank ?? Number.MAX_SAFE_INTEGER;
  return ra - rb;
}

type CollectionState = {
  /** True once the user's collection has loaded (or there's no user). */
  loaded: boolean;
  signedIn: boolean;
  holdings: Map<number, Holding>;
  get: (shardId: number) => Holding;
  /** Change a shard's record; saved to the database right away. */
  update: (shardId: number, change: Partial<Holding>) => Promise<void>;
  /** Save a new favorites order: shard ids, first to last. */
  reorderFavorites: (shardIds: number[]) => Promise<void>;
  error: string | null;
};

const CollectionContext = createContext<CollectionState | null>(null);

export function CollectionProvider({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const userId = user?.id ?? null;
  // Holdings are tagged with the user they were loaded for, so switching
  // accounts (or signing out) never shows someone else's data.
  const [state, setState] = useState<{ userId: string | null; map: Map<number, Holding> }>(
    { userId: null, map: new Map() },
  );
  const [error, setError] = useState<string | null>(null);
  const isCurrent = state.userId === userId;
  const holdings = useMemo(
    () => (isCurrent ? state.map : new Map<number, Holding>()),
    [isCurrent, state.map],
  );
  const loaded = ready && (!userId || isCurrent);
  const setHoldings = useCallback(
    (fn: (prev: Map<number, Holding>) => Map<number, Holding>) =>
      setState((s) => ({ ...s, map: fn(s.map) })),
    [],
  );
  const holdingsRef = useRef(holdings);
  useEffect(() => {
    holdingsRef.current = holdings;
  }, [holdings]);

  useEffect(() => {
    if (!ready || !user) return;
    let cancelled = false;
    supabase
      .from("user_shards")
      .select("shard_id, qty_owned, qty_for_trade, on_wishlist, is_favorite, favorite_rank")
      .eq("user_id", user.id)
      .range(0, 9999)
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError(err.message);
        const map = new Map<number, Holding>();
        for (const row of data ?? []) {
          map.set(Number(row.shard_id), {
            qty_owned: row.qty_owned,
            qty_for_trade: row.qty_for_trade,
            on_wishlist: row.on_wishlist,
            is_favorite: row.is_favorite,
            favorite_rank: row.favorite_rank,
          });
        }
        setState({ userId: user.id, map });
      });
    return () => {
      cancelled = true;
    };
  }, [user, ready]);

  const get = useCallback((id: number) => holdings.get(id) ?? EMPTY, [holdings]);

  const update = useCallback(
    async (shardId: number, change: Partial<Holding>) => {
      if (!user) return;
      const before = holdingsRef.current.get(shardId) ?? EMPTY;
      const next: Holding = { ...before, ...change };
      next.qty_owned = Math.max(0, next.qty_owned);
      next.qty_for_trade = Math.min(Math.max(0, next.qty_for_trade), next.qty_owned);
      // New favorites go to the end of the list; unfavoriting drops the place.
      if (!next.is_favorite) next.favorite_rank = null;
      else if (!before.is_favorite) {
        let last = 0;
        for (const h of holdingsRef.current.values()) last = Math.max(last, h.favorite_rank ?? 0);
        next.favorite_rank = last + 1;
      }
      const isEmpty = next.qty_owned === 0 && !next.on_wishlist && !next.is_favorite;

      // Show the change immediately; roll back if saving fails.
      setHoldings((prev) => {
        const m = new Map(prev);
        if (isEmpty) m.delete(shardId);
        else m.set(shardId, next);
        return m;
      });
      setError(null);

      const { error: err } = isEmpty
        ? await supabase
            .from("user_shards")
            .delete()
            .eq("user_id", user.id)
            .eq("shard_id", shardId)
        : await supabase
            .from("user_shards")
            .upsert(
              { user_id: user.id, shard_id: shardId, ...next },
              { onConflict: "user_id,shard_id" },
            );

      if (err) {
        setError("Couldn't save that change. Please try again.");
        setHoldings((prev) => {
          const m = new Map(prev);
          if (before === EMPTY) m.delete(shardId);
          else m.set(shardId, before);
          return m;
        });
      }
    },
    [user, setHoldings],
  );

  const reorderFavorites = useCallback(
    async (shardIds: number[]) => {
      if (!user) return;
      const before = holdingsRef.current;
      const rows = shardIds
        .filter((id) => before.get(id)?.is_favorite)
        .map((id, i) => ({ ...before.get(id)!, favorite_rank: i + 1, shard_id: id }));
      setHoldings((prev) => {
        const m = new Map(prev);
        for (const { shard_id, ...h } of rows) m.set(shard_id, h);
        return m;
      });
      setError(null);
      const { error: err } = await supabase.from("user_shards").upsert(
        rows.map((r) => ({ user_id: user.id, ...r })),
        { onConflict: "user_id,shard_id" },
      );
      if (err) {
        setError("Couldn't save the new order. Please try again.");
        setHoldings(() => before);
      }
    },
    [user, setHoldings],
  );

  const value = useMemo<CollectionState>(
    () => ({ loaded, signedIn: !!user, holdings, get, update, reorderFavorites, error }),
    [loaded, user, holdings, get, update, reorderFavorites, error],
  );

  return (
    <CollectionContext.Provider value={value}>{children}</CollectionContext.Provider>
  );
}

export function useCollection() {
  const ctx = useContext(CollectionContext);
  if (!ctx) throw new Error("useCollection must be used inside <CollectionProvider>");
  return ctx;
}
