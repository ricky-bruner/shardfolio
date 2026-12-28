"use client";

// Which guides a collector has seen or dismissed: the welcome tour, the
// "Getting started" checklist and one-time tips. Kept in the browser, and
// for signed-in collectors on the account too (guides_seen), so they don't
// come back on every new device.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useAuth } from "./auth";
import { supabase } from "./supabase";

export type GuideId =
  | "tour"
  | "checklist"
  | "tip-tile-controls"
  | "tip-shard-panel"
  | "tip-interested"
  | "tip-your-page"
  | "tip-your-card"
  | "tip-idea-builder"
  | "tip-editions"
  | "tip-edition-page"
  | "tip-edition-copies";

const LOCAL_KEY = "shardfolio:guides-seen";

type State = {
  /** Whose guides these are; null when signed out. */
  userId: string | null;
  /** False until the browser (and the account, if signed in) were read. */
  loaded: boolean;
  seen: ReadonlySet<string>;
  /** Asked to show the tour, from the menu or a link. */
  tourOpen: boolean;
};

const EMPTY: State = { userId: null, loaded: false, seen: new Set(), tourOpen: false };
let state: State = EMPTY;
const listeners = new Set<() => void>();

function setState(next: State) {
  state = next;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function readLocal(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}
function writeLocal(seen: ReadonlySet<string>) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...seen]));
  } catch {
    // Private browsing or storage full: the account copy still works.
  }
}

let loading: string | null = null;
async function load(userId: string | null) {
  const local = readLocal();
  if (!userId) {
    setState({ ...state, userId: null, loaded: true, seen: local });
    return;
  }
  if (loading === userId) return;
  loading = userId;
  const { data, error } = await supabase.from("guides_seen").select("guide");
  loading = null;
  // Before the migration runs, or offline: the browser's copy alone.
  const remote = error ? [] : (data ?? []).map((r) => r.guide as string);
  setState({ ...state, userId, loaded: true, seen: new Set([...local, ...remote]) });
}

/** Remember a guide as seen, so it isn't shown again. */
export async function markGuideSeen(id: GuideId) {
  if (state.seen.has(id)) return;
  const seen = new Set(state.seen).add(id);
  setState({ ...state, seen });
  writeLocal(seen);
  if (state.userId) {
    await supabase
      .from("guides_seen")
      .upsert({ user_id: state.userId, guide: id }, { onConflict: "user_id,guide", ignoreDuplicates: true });
  }
}

/** Open the welcome tour again (the account menu's "Getting started"). */
export function openTour() {
  setState({ ...state, tourOpen: true });
}
export function closeTour() {
  setState({ ...state, tourOpen: false });
}

export function useGuides() {
  const { ready, user } = useAuth();
  const s = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!ready) return;
    if (!state.loaded || state.userId !== userId) void load(userId);
  }, [ready, userId]);

  const seen = useCallback((id: GuideId) => s.seen.has(id), [s.seen]);
  return { loaded: s.loaded && s.userId === userId, seen, tourOpen: s.tourOpen };
}
