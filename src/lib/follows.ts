"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useAuth } from "./auth";
import { supabase } from "./supabase";

// Who the signed-in collector follows, by username. Follows are private: only
// you can see yours. One store for the whole page, so every Follow button and
// the Following filters agree.

type State = { userId: string | null; usernames: ReadonlySet<string>; loaded: boolean };

const EMPTY: State = { userId: null, usernames: new Set(), loaded: false };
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

async function load(userId: string) {
  setState({ userId, usernames: new Set(), loaded: false });
  const { data, error } = await supabase.rpc("my_following");
  if (state.userId !== userId) return; // signed out or switched meanwhile
  const names = error ? [] : (data as { username: string }[]).map((r) => r.username);
  setState({ userId, usernames: new Set(names), loaded: true });
}

/** Follow or unfollow. Updates straight away; puts it back if the database says no. */
async function setFollowing(username: string, follow: boolean): Promise<string | null> {
  const before = state;
  const next = new Set(state.usernames);
  if (follow) next.add(username);
  else next.delete(username);
  setState({ ...state, usernames: next });
  const { error } = await supabase.rpc("follow_collector", { uname: username, follow });
  if (error) {
    if (state.userId === before.userId) setState({ ...state, usernames: before.usernames });
    return error.message;
  }
  return null;
}

export function useFollowing() {
  const { ready, user } = useAuth();
  const s = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!ready) return;
    if (!userId) {
      if (state !== EMPTY) setState(EMPTY);
    } else if (state.userId !== userId) {
      void load(userId);
    }
  }, [ready, userId, s.userId]); // s.userId: load again if the store was emptied

  const isFollowing = useCallback((username: string) => s.usernames.has(username), [s.usernames]);
  return {
    signedIn: !!userId,
    loaded: s.loaded,
    usernames: s.usernames,
    isFollowing,
    setFollowing,
  };
}
