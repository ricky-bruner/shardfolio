"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./auth";
import { type Edition, loadEditionsByIds } from "./editions";
import { supabase } from "./supabase";

export type Condition = "sealed" | "like_new" | "good" | "damaged";
export const CONDITION_LABEL: Record<Condition, string> = {
  sealed: "Sealed",
  like_new: "Like new",
  good: "Good",
  damaged: "Damaged",
};

/** One copy as its collector's page shows it. Null means they haven't said. */
export type SharedCopy = {
  id: number;
  displate_id: number;
  copy_no: number | null;
  condition: Condition | null;
  has_box: boolean | null;
  has_certificate: boolean | null;
};

/** One of your own copies. Only you can read the price, or a number you don't show. */
export type Copy = SharedCopy & { show_number: boolean; price_paid: number | null };
export type CopyDetails = Omit<Copy, "id" | "displate_id">;

/** "No. 127 of 1,000 · Sealed · Box · Certificate": what's known about a copy. */
export function copySummary(c: SharedCopy, runSize: number): string {
  return [
    c.copy_no && `No. ${c.copy_no.toLocaleString("en-US")} of ${runSize.toLocaleString("en-US")}`,
    c.condition && CONDITION_LABEL[c.condition],
    c.has_box === true && "Box",
    c.has_box === false && "No box",
    c.has_certificate === true && "Certificate",
    c.has_certificate === false && "No certificate",
  ]
    .filter(Boolean)
    .join(" · ");
}

type MyEditions = {
  signedIn: boolean;
  /** Loaded, and the database has the tables: controls can show. */
  ready: boolean;
  copies: Copy[];
  wishes: Set<number>;
  copiesOf: (id: number) => Copy[];
  /** Each returns what went wrong, or null. */
  addCopy: (id: number) => Promise<string | null>;
  saveCopy: (copyId: number, details: CopyDetails) => Promise<string | null>;
  removeCopy: (copyId: number) => Promise<string | null>;
  toggleWish: (id: number) => Promise<string | null>;
};

const Context = createContext<MyEditions | null>(null);

const COLUMNS = "id, displate_id, copy_no, show_number, condition, has_box, has_certificate, price_paid";
const TRY_AGAIN = "Couldn't save that. Please try again.";

type State = { userId: string | null; ok: boolean; copies: Copy[]; wishes: Set<number> };
const NOTHING: State = { userId: null, ok: false, copies: [], wishes: new Set() };

const toCopy = (row: Copy): Copy => ({ ...row, price_paid: row.price_paid == null ? null : Number(row.price_paid) });

export function MyEditionsProvider({ children }: { children: React.ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const userId = user?.id ?? null;
  // Tagged with whose it is, so switching accounts never shows someone else's.
  const [state, setState] = useState<State>(NOTHING);
  const mine = userId && state.userId === userId ? state : NOTHING;
  const wishesRef = useRef(mine.wishes);
  useEffect(() => {
    wishesRef.current = mine.wishes;
  }, [mine.wishes]);

  useEffect(() => {
    if (!authReady || !userId) return;
    let cancelled = false;
    Promise.all([
      supabase.from("user_editions").select(COLUMNS).order("id").range(0, 9999).returns<Copy[]>(),
      supabase.from("edition_wishes").select("displate_id").eq("user_id", userId).range(0, 9999),
    ]).then(([copies, wishes]) => {
      if (cancelled) return;
      // An error means the migration hasn't been run, or no connection: the
      // controls stay away rather than failing when pressed.
      setState({
        userId,
        ok: !copies.error && !wishes.error,
        copies: (copies.data ?? []).map(toCopy),
        wishes: new Set((wishes.data ?? []).map((w) => Number(w.displate_id))),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, userId]);

  const setCopies = useCallback(
    (fn: (prev: Copy[]) => Copy[]) => setState((s) => (s.userId === userId ? { ...s, copies: fn(s.copies) } : s)),
    [userId],
  );
  const setWish = useCallback(
    (id: number, on: boolean) =>
      setState((s) => {
        if (s.userId !== userId) return s;
        const wishes = new Set(s.wishes);
        if (on) wishes.add(id);
        else wishes.delete(id);
        return { ...s, wishes };
      }),
    [userId],
  );

  const addCopy = useCallback(
    async (id: number) => {
      if (!userId) return TRY_AGAIN;
      const { data, error } = await supabase
        .from("user_editions")
        .insert({ user_id: userId, displate_id: id })
        .select(COLUMNS)
        .single<Copy>();
      // P0001: one of our own checks, worded for people.
      if (error) return error.code === "P0001" ? `${error.message}.` : TRY_AGAIN;
      setCopies((prev) => [...prev, toCopy(data)]);
      return null;
    },
    [userId, setCopies],
  );

  const saveCopy = useCallback(
    async (copyId: number, details: CopyDetails) => {
      const { data, error } = await supabase
        .from("user_editions")
        .update(details)
        .eq("id", copyId)
        .select(COLUMNS)
        .single<Copy>();
      if (error?.code === "23505") return "You already have a copy with that number.";
      if (error) return error.code === "P0001" ? `${error.message}.` : TRY_AGAIN;
      setCopies((prev) => prev.map((c) => (c.id === copyId ? toCopy(data) : c)));
      return null;
    },
    [setCopies],
  );

  const removeCopy = useCallback(
    async (copyId: number) => {
      const { error } = await supabase.from("user_editions").delete().eq("id", copyId);
      if (error) return TRY_AGAIN;
      setCopies((prev) => prev.filter((c) => c.id !== copyId));
      return null;
    },
    [setCopies],
  );

  const toggleWish = useCallback(
    async (id: number) => {
      if (!userId) return TRY_AGAIN;
      const on = !wishesRef.current.has(id);
      // Shown right away; put back if saving fails.
      setWish(id, on);
      const { error } = on
        ? await supabase.from("edition_wishes").insert({ user_id: userId, displate_id: id })
        : await supabase.from("edition_wishes").delete().eq("user_id", userId).eq("displate_id", id);
      // 23505: already there, from another tab.
      if (!error || error.code === "23505") return null;
      setWish(id, !on);
      return TRY_AGAIN;
    },
    [userId, setWish],
  );

  const { copies, wishes } = mine;
  const byEdition = useMemo(() => {
    const map = new Map<number, Copy[]>();
    for (const c of copies) map.set(c.displate_id, [...(map.get(c.displate_id) ?? []), c]);
    return map;
  }, [copies]);
  const copiesOf = useCallback((id: number) => byEdition.get(id) ?? [], [byEdition]);

  const value = useMemo<MyEditions>(
    () => ({ signedIn: !!userId, ready: mine.ok, copies, wishes, copiesOf, addCopy, saveCopy, removeCopy, toggleWish }),
    [userId, mine.ok, copies, wishes, copiesOf, addCopy, saveCopy, removeCopy, toggleWish],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useMyEditions() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useMyEditions must be used inside <MyEditionsProvider>");
  return ctx;
}

/** The editions with these numbers, kept as the list changes. Null while the first ones load. */
export function useEditionsById(ids: number[]): { editions: Map<number, Edition> | null; failed: boolean } {
  const [editions, setEditions] = useState<Map<number, Edition> | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(new Set<number>());
  const key = [...new Set(ids)].sort((a, b) => a - b).join();
  useEffect(() => {
    const wanted = key ? key.split(",").map(Number).filter((id) => !asked.current.has(id)) : [];
    wanted.forEach((id) => asked.current.add(id));
    loadEditionsByIds(wanted)
      .then((list) => {
        setEditions((prev) => new Map([...(prev ?? []), ...list.map((e) => [e.displate_id, e] as const)]));
        setFailed(false);
      })
      .catch(() => {
        wanted.forEach((id) => asked.current.delete(id));
        setFailed(true);
      });
  }, [key]);
  return { editions, failed };
}

/** Another collector's editions, as they let others see them. */
export type CollectorEditions = { copies: SharedCopy[]; wishes: number[] };

export async function loadCollectorEditions(userId: string): Promise<CollectorEditions> {
  const [copies, wishes] = await Promise.all([
    supabase
      .from("collector_editions")
      .select("id, displate_id, copy_no, condition, has_box, has_certificate")
      .eq("user_id", userId)
      .order("id")
      .range(0, 9999)
      .returns<SharedCopy[]>(),
    supabase.from("edition_wishes").select("displate_id").eq("user_id", userId).range(0, 9999),
  ]);
  // Before the migration (or without a connection) their page just has none.
  return { copies: copies.data ?? [], wishes: (wishes.data ?? []).map((w) => Number(w.displate_id)) };
}
