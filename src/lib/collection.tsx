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
  /** Copies put up for trade or sale (qty_for_trade is how many). */
  offer: Offer | null;
  /** Asking price for one copy, for sale offers. */
  asking_price: number | null;
  /** Where it's listed for sale (Mercari or eBay item page), for sale offers. */
  listing_url: string | null;
};

export type Offer = "trade" | "sale" | "either";

export type OfferChange = Pick<Holding, "offer" | "qty_for_trade" | "asking_price">;

/** Keep an offer consistent: copies need an offer, trades have no price. */
function tidyOffer(h: Holding) {
  h.qty_for_trade = Math.min(Math.max(0, Math.floor(h.qty_for_trade)), h.qty_owned);
  if (h.qty_for_trade === 0 || !h.offer) {
    h.qty_for_trade = 0;
    h.offer = null;
  }
  if (h.offer !== "sale" && h.offer !== "either") {
    h.asking_price = null;
    h.listing_url = null;
  }
}

export const EMPTY_HOLDING: Holding = {
  qty_owned: 0,
  qty_for_trade: 0,
  on_wishlist: false,
  is_favorite: false,
  favorite_rank: null,
  offer: null,
  asking_price: null,
  listing_url: null,
};
const EMPTY = EMPTY_HOLDING;

const BASE_COLUMNS = "shard_id, qty_owned, qty_for_trade, on_wishlist, is_favorite, favorite_rank";
// False until a load shows the offers migration has run; saves then leave
// the offer columns out so nothing breaks before it does.
let offersReady = false;
// Likewise for listing links (a later migration).
let listingsReady = false;

/** A user's holdings, with offers once the database has them. */
export async function selectHoldings(userId: string) {
  const query = (cols: string) =>
    supabase.from("user_shards").select(cols).eq("user_id", userId).range(0, 9999);
  let res = await query(`${BASE_COLUMNS}, offer, asking_price, listing_url`);
  if (!res.error) offersReady = listingsReady = true;
  else if (res.error.code === "42703") {
    res = await query(`${BASE_COLUMNS}, offer, asking_price`);
    if (res.error?.code === "42703") res = await query(BASE_COLUMNS);
    else if (!res.error) offersReady = true;
  }
  if (res.error) return { holdings: null, error: res.error };
  const holdings = new Map<number, Holding>();
  for (const row of (res.data ?? []) as unknown as Record<string, unknown>[]) {
    holdings.set(Number(row.shard_id), {
      qty_owned: Number(row.qty_owned),
      qty_for_trade: Number(row.qty_for_trade),
      on_wishlist: Boolean(row.on_wishlist),
      is_favorite: Boolean(row.is_favorite),
      favorite_rank: row.favorite_rank == null ? null : Number(row.favorite_rank),
      offer: (row.offer as Offer | null | undefined) ?? null,
      asking_price: row.asking_price == null ? null : Number(row.asking_price),
      listing_url: (row.listing_url as string | null | undefined) ?? null,
    });
  }
  return { holdings, error: null };
}

/** A holding as a user_shards row to save. */
function toRow(h: Holding) {
  if (offersReady && listingsReady) return h;
  const row: Partial<Holding> = { ...h };
  delete row.listing_url;
  if (!offersReady) {
    delete row.offer;
    delete row.asking_price;
  }
  return row;
}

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
  /** Change the offers on several owned shards at once; one save. */
  setOffers: (changes: Map<number, OfferChange>) => Promise<boolean>;
  /** How many of a misprint the user owns (0 if none). */
  misprintQty: (misprintId: number) => number;
  /** Misprint id -> quantity owned. Never counts toward set progress. */
  ownedMisprints: Map<number, number>;
  /** Set how many of a misprint the user owns; 0 removes it. */
  setMisprintQty: (misprintId: number, qty: number) => Promise<void>;
  error: string | null;
};

const CollectionContext = createContext<CollectionState | null>(null);

export function CollectionProvider({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const userId = user?.id ?? null;
  // Holdings are tagged with the user they were loaded for, so switching
  // accounts (or signing out) never shows someone else's data.
  const [state, setState] = useState<{
    userId: string | null;
    map: Map<number, Holding>;
    misprints: Map<number, number>;
  }>({ userId: null, map: new Map(), misprints: new Map() });
  const [error, setError] = useState<string | null>(null);
  const isCurrent = state.userId === userId;
  const holdings = useMemo(
    () => (isCurrent ? state.map : new Map<number, Holding>()),
    [isCurrent, state.map],
  );
  const ownedMisprints = useMemo(
    () => (isCurrent ? state.misprints : new Map<number, number>()),
    [isCurrent, state.misprints],
  );
  const loaded = ready && (!userId || isCurrent);
  const setHoldings = useCallback(
    (fn: (prev: Map<number, Holding>) => Map<number, Holding>) =>
      setState((s) => ({ ...s, map: fn(s.map) })),
    [],
  );
  const setMisprints = useCallback(
    (fn: (prev: Map<number, number>) => Map<number, number>) =>
      setState((s) => ({ ...s, misprints: fn(s.misprints) })),
    [],
  );
  const misprintsRef = useRef(ownedMisprints);
  useEffect(() => {
    misprintsRef.current = ownedMisprints;
  }, [ownedMisprints]);
  const holdingsRef = useRef(holdings);
  useEffect(() => {
    holdingsRef.current = holdings;
  }, [holdings]);

  useEffect(() => {
    if (!ready || !user) return;
    let cancelled = false;
    Promise.all([
      selectHoldings(user.id),
      supabase
        .from("user_misprints")
        .select("misprint_id, quantity")
        .eq("user_id", user.id)
        .range(0, 9999),
    ]).then(([{ holdings: loadedHoldings, error: err }, mp]) => {
        if (cancelled) return;
        if (err) setError(err.message);
        // PGRST205: the misprints migration hasn't been run yet.
        else if (mp.error && mp.error.code !== "PGRST205") setError(mp.error.message);
        const misprints = new Map<number, number>();
        for (const row of mp.data ?? []) misprints.set(Number(row.misprint_id), row.quantity);
        const map = loadedHoldings ?? new Map<number, Holding>();
        setState({ userId: user.id, map, misprints });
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
      tidyOffer(next);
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
              { user_id: user.id, shard_id: shardId, ...toRow(next) },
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
        rows.map(({ shard_id, ...h }) => ({ user_id: user.id, shard_id, ...toRow(h) })),
        { onConflict: "user_id,shard_id" },
      );
      if (err) {
        setError("Couldn't save the new order. Please try again.");
        setHoldings(() => before);
      }
    },
    [user, setHoldings],
  );

  const misprintQty = useCallback((id: number) => ownedMisprints.get(id) ?? 0, [ownedMisprints]);

  const setMisprintQty = useCallback(
    async (misprintId: number, qty: number) => {
      if (!user) return;
      const before = misprintsRef.current.get(misprintId) ?? 0;
      const next = Math.max(0, Math.floor(qty));
      if (next === before) return;
      setMisprints((prev) => {
        const m = new Map(prev);
        if (next === 0) m.delete(misprintId);
        else m.set(misprintId, next);
        return m;
      });
      setError(null);
      const { error: err } =
        next === 0
          ? await supabase
              .from("user_misprints")
              .delete()
              .eq("user_id", user.id)
              .eq("misprint_id", misprintId)
          : await supabase
              .from("user_misprints")
              .upsert(
                { user_id: user.id, misprint_id: misprintId, quantity: next },
                { onConflict: "user_id,misprint_id" },
              );
      if (err) {
        setError("Couldn't save that change. Please try again.");
        setMisprints((prev) => {
          const m = new Map(prev);
          if (before === 0) m.delete(misprintId);
          else m.set(misprintId, before);
          return m;
        });
      }
    },
    [user, setMisprints],
  );

  const setOffers = useCallback(
    async (changes: Map<number, OfferChange>) => {
      if (!user || changes.size === 0) return true;
      const before = holdingsRef.current;
      const rows: (Holding & { shard_id: number })[] = [];
      for (const [shardId, change] of changes) {
        const h = before.get(shardId);
        if (!h || h.qty_owned === 0) continue; // only shards you own
        const next = { ...h, ...change };
        tidyOffer(next);
        rows.push({ ...next, shard_id: shardId });
      }
      setHoldings((prev) => {
        const m = new Map(prev);
        for (const { shard_id, ...h } of rows) m.set(shard_id, h);
        return m;
      });
      setError(null);
      const { error: err } = await supabase.from("user_shards").upsert(
        rows.map(({ shard_id, ...h }) => ({ user_id: user.id, shard_id, ...toRow(h) })),
        { onConflict: "user_id,shard_id" },
      );
      if (err) {
        setError("Couldn't save your offers. Please try again.");
        setHoldings(() => before);
        return false;
      }
      return true;
    },
    [user, setHoldings],
  );

  const value = useMemo<CollectionState>(
    () => ({
      loaded,
      signedIn: !!user,
      holdings,
      get,
      update,
      reorderFavorites,
      setOffers,
      misprintQty,
      ownedMisprints,
      setMisprintQty,
      error,
    }),
    [loaded, user, holdings, get, update, reorderFavorites, setOffers, misprintQty, ownedMisprints, setMisprintQty, error],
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
