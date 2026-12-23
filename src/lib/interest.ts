"use client";

import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase";

/**
 * Interest pings: telling a collector you'd like something they offer.
 * Shardfolio carries no messages. The ping gives them your Discord username
 * (as it was when you sent it) so they can reach out there if they choose;
 * you see only whether they've answered.
 */

export type Want = "trade" | "buy";
export type PingStatus = "open" | "contacted" | "declined";

/** What a ping is about: one shard, a set offer (optionally one rarity), or a copy of a Limited Edition. */
export type PingTarget =
  | { shardId: number }
  | { setId: number; rarityCode: string | null }
  | { copyId: number; editionId: number };

/** What you'd put into a trade: your shards, and your Limited Editions. */
export type Offering = { shards: number[]; editions: number[] };
export const NO_OFFERING: Offering = { shards: [], editions: [] };

export type ReceivedPing = {
  id: number;
  username: string;
  display_name: string | null;
  /** Whether the sender has a public collector page to link to. */
  sender_public?: boolean;
  discord: string;
  /** Shards they'd put into a trade (shard ids; empty for buys). Older databases leave it out. */
  offering?: number[];
  shard_id: number | null;
  set_id: number | null;
  rarity_code: string | null;
  /** The Limited Edition it's about. Older databases leave these three out. */
  displate_id?: number | null;
  /** Which of your copies, while you still have it. */
  copy_id?: number | null;
  /** Limited Editions they'd put into a trade. */
  offering_editions?: number[];
  want: Want;
  status: PingStatus;
  seen: boolean;
  created_at: string;
  answered_at: string | null;
};

export type SentPing = Omit<ReceivedPing, "discord" | "seen" | "copy_id"> & {
  /** They marked it "messaged" since you last looked (older databases leave it out). */
  news?: boolean;
};

export const DAILY_PINGS = 20;

// By edition, not copy: one ping covers every copy they offer.
const editionKey = (username: string, editionId: number) => `${username}:e${editionId}`;
export const pingKey = (username: string, t: PingTarget) =>
  "shardId" in t
    ? `${username}:s${t.shardId}`
    : "copyId" in t
      ? editionKey(username, t.editionId)
      : `${username}:set${t.setId}:${t.rarityCode ?? ""}`;

const keyOf = (p: Pick<SentPing, "username" | "shard_id" | "set_id" | "rarity_code" | "displate_id">) =>
  p.displate_id != null
    ? editionKey(p.username, Number(p.displate_id))
    : p.shard_id != null
    ? pingKey(p.username, { shardId: Number(p.shard_id) })
    : pingKey(p.username, { setId: Number(p.set_id), rarityCode: p.rarity_code });

// ---- One store for the signed-in collector: what they've pinged, their
// Discord username and how many new pings they have.

type State = {
  userId: string | null;
  /** Ping keys sent in the last 30 days (they can't ping those again). */
  sent: Set<string> | null;
  /** Their Discord username; null if they have none, undefined until loaded. */
  discord: string | null | undefined;
  unread: number;
};

let state: State = { userId: null, sent: null, discord: undefined, unread: 0 };
let loadingFor: string | null = null;
const listeners = new Set<() => void>();
const emit = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const SIGNED_OUT: State = { userId: null, sent: null, discord: undefined, unread: 0 };

async function load(userId: string) {
  loadingFor = userId;
  const [sentRes, contactRes, unreadRes] = await Promise.all([
    supabase.rpc("my_interest_sent"),
    supabase.from("profile_contacts").select("discord").eq("user_id", userId).maybeSingle(),
    supabase.rpc("my_interest_unread"),
  ]);
  if (loadingFor !== userId) return;
  const monthAgo = Date.now() - 30 * 86400_000;
  emit({
    userId,
    sent: new Set(
      ((sentRes.data ?? []) as SentPing[]).filter((p) => Date.parse(p.created_at) > monthAgo).map(keyOf),
    ),
    discord: contactRes.error ? null : (contactRes.data?.discord ?? null),
    unread: typeof unreadRes.data === "number" ? unreadRes.data : 0,
  });
}

/** Ensure the store is loaded for this collector (call from an effect or handler). */
export function ensureInterest(userId: string | null | undefined, force = false) {
  if (!userId) {
    loadingFor = null;
    if (state.userId) emit(SIGNED_OUT);
    return;
  }
  if (!force && (loadingFor === userId || state.userId === userId)) return;
  void load(userId);
}

/** The interest store for the signed-in collector. */
export function useInterest(userId: string | null | undefined): State {
  useEffect(() => {
    ensureInterest(userId);
  }, [userId]);
  const s = useSyncExternalStore(subscribe, () => state, () => SIGNED_OUT);
  return s.userId === (userId ?? null) ? s : SIGNED_OUT;
}

/** Let the store know their Discord username changed (account page). */
export function interestDiscordChanged(discord: string | null) {
  if (state.userId) emit({ discord });
}

// ---- Actions

const message = (err: { message?: string } | null) => {
  const m = err?.message ?? "";
  if (/Pick a username/.test(m)) return "Pick a username on your account page first.";
  if (/Discord/.test(m)) return "Add your Discord username on your account page first.";
  if (/already/.test(m)) return "You've already let them know about this one.";
  if (/taking pings/.test(m)) return "This collector isn't taking pings right now.";
  if (/only offer shards you own/.test(m)) return "You can only offer shards you own. Check your collection and try again.";
  if (/only offer editions you own/.test(m)) return "You can only offer editions you own. Check your collection and try again.";
  if (/up to 10/.test(m)) return `Pick up to ${MAX_OFFERING} things to offer.`;
  if (/aren't offering|offering that for/.test(m)) return "They aren't offering that like this any more.";
  if (/most pings/.test(m)) return `That's the most pings you can send today (${DAILY_PINGS}). Try again tomorrow.`;
  if (/suspended/.test(m)) return "Your account is suspended, so you can't send pings.";
  if (/available/.test(m)) return "That collector isn't available.";
  if (/function .* does not exist|Could not find the function/i.test(m)) return "Pings need a database update first.";
  return "Couldn't send that. Try again.";
};

export async function sendPing(
  username: string,
  target: PingTarget,
  want: Want,
  offering: Offering = NO_OFFERING,
): Promise<string | null> {
  const { error } = await supabase.rpc("send_interest", {
    to_username: username,
    p_shard: "shardId" in target ? target.shardId : null,
    p_set: "setId" in target ? target.setId : null,
    p_rarity: "setId" in target ? target.rarityCode : null,
    p_want: want,
    // Left out when empty, so plain pings work before the trade-offer migration.
    ...(want === "trade" && offering.shards.length ? { p_offering: offering.shards } : {}),
    ...(want === "trade" && offering.editions.length ? { p_offering_editions: offering.editions } : {}),
    ...("copyId" in target ? { p_copy: target.copyId } : {}),
  });
  if (error) return message(error);
  emit({ sent: new Set([...(state.sent ?? []), pingKey(username, target)]) });
  return null;
}

export async function loadReceived(): Promise<ReceivedPing[] | null> {
  const { data, error } = await supabase.rpc("my_interest_received");
  return error ? null : ((data ?? []) as ReceivedPing[]);
}

export async function loadSent(): Promise<SentPing[] | null> {
  const { data, error } = await supabase.rpc("my_interest_sent");
  return error ? null : ((data ?? []) as SentPing[]);
}

async function refreshUnread() {
  const { data } = await supabase.rpc("my_interest_unread");
  if (typeof data === "number") emit({ unread: data });
}

/** You've seen the pings about your offers. */
export async function markSeen() {
  await supabase.rpc("mark_interest_seen");
  await refreshUnread();
}

/** You've seen the answers to pings you sent (the Sent tab). */
export async function markAnswersSeen() {
  const { error } = await supabase.rpc("mark_interest_answers_seen");
  if (!error) await refreshUnread();
}

export async function answerPing(id: number, answer: PingStatus): Promise<boolean> {
  const { error } = await supabase.rpc("answer_interest", { ping: id, answer });
  return !error;
}

export async function withdrawPing(p: SentPing): Promise<boolean> {
  const { error } = await supabase.rpc("withdraw_interest", { ping: p.id });
  if (error) return false;
  const sent = new Set(state.sent ?? []);
  sent.delete(keyOf(p));
  emit({ sent });
  return true;
}

export async function blockPings(username: string, blocked: boolean): Promise<boolean> {
  const { error } = await supabase.rpc("block_interest", { from_username: username, blocked });
  return !error;
}

export async function loadBlocks(): Promise<{ username: string; blocked_at: string }[] | null> {
  const { data, error } = await supabase.rpc("my_interest_blocks");
  return error ? null : (data ?? []);
}

/** Whether a "trade" or "buy" ping fits an offer. */
export const wantsFor = (offer: "trade" | "sale" | "either"): Want[] =>
  offer === "trade" ? ["trade"] : offer === "sale" ? ["buy"] : ["buy", "trade"];

/** The most a trade ping can include, shards and editions together. */
export const MAX_OFFERING = 10;

/** Enough about a shard to show it in the trade picker. */
export type OwnShard = {
  shard_id: number;
  display_name: string;
  item_code: string;
  rarity: string;
  set_name: string;
  creator: string;
  rarity_code: string;
  image_url: string | null;
  image_status: string | null;
};

// Catalog rows for shards the user owns, fetched once per page load.
const ownCache = new Map<number, OwnShard>();

/** Catalog details for these shards (the user's own), for the trade picker. */
export async function loadOwnShards(ids: number[]): Promise<OwnShard[] | null> {
  const missing = ids.filter((id) => !ownCache.has(id));
  for (let i = 0; i < missing.length; i += 300) {
    const { data, error } = await supabase
      .from("shard_catalog")
      .select("shard_id, display_name, item_code, rarity, rarity_code, set_name, creator, image_url, image_status")
      .in("shard_id", missing.slice(i, i + 300));
    if (error) return null;
    for (const s of (data ?? []) as OwnShard[]) ownCache.set(Number(s.shard_id), { ...s, shard_id: Number(s.shard_id) });
  }
  return ids.flatMap((id) => ownCache.get(id) ?? []);
}

// --- Reporting a collector ------------------------------------------------------

export const REPORT_REASONS = [
  { value: "never_shipped", label: "They took payment or my side of a trade and never sent theirs" },
  { value: "never_paid", label: "They got what I sent and never paid" },
  { value: "not_as_described", label: "What arrived wasn't what they described" },
  { value: "fake_offer", label: "The offer looks fake, or they asked for something odd" },
  { value: "harassment", label: "Harassment or abuse" },
  { value: "other", label: "Something else" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

/** Report a collector to Shardfolio's admins; null when it's sent. */
export async function reportCollector(
  username: string,
  reason: ReportReason,
  details: string,
  pingId: number | null = null,
): Promise<string | null> {
  const { error } = await supabase.rpc("report_collector", {
    about_username: username,
    p_reason: reason,
    p_details: details,
    p_ping: pingId,
  });
  if (!error) return null;
  const m = error.message;
  if (/already reported/.test(m)) return "You've already reported them today. We'll look at it.";
  if (/most reports/.test(m)) return "That's the most reports you can send in a day. Email us if it's urgent.";
  if (/sentence or two/.test(m)) return "Say what happened in a sentence or two.";
  if (/suspended/.test(m)) return "Your account is suspended.";
  if (/function .* does not exist|Could not find the function/i.test(m)) return "Reports need a database update first.";
  return "Couldn't send that. Try again, or email us.";
}

// --- Warnings about suspended collectors ------------------------------------------

export type InterestWarning = {
  id: number;
  about_username: string;
  shard_id: number | null;
  set_id: number | null;
  displate_id?: number | null;
  seen: boolean;
  created_at: string;
};

export async function loadWarnings(): Promise<InterestWarning[]> {
  const { data, error } = await supabase.rpc("my_interest_warnings");
  return error ? [] : ((data ?? []) as InterestWarning[]);
}

export async function markWarningsSeen() {
  const { error } = await supabase.rpc("mark_interest_warnings_seen");
  if (!error) await refreshUnread();
}

// ---- Notices from Shardfolio (removed and restored plates, artist link reviews)

export type NoticeKind = "plate_removed" | "plate_restored" | "artist_approved" | "artist_rejected";
export type Notice = {
  id: number;
  kind: NoticeKind;
  plate_id: number | null;
  /** The design's name, or the artist name. */
  subject: string | null;
  note: string | null;
  seen: boolean;
  created_at: string;
};

/** Your notices, newest first (none before the migration). */
export async function loadNotices(): Promise<Notice[]> {
  const { data, error } = await supabase.rpc("my_notices");
  return error ? [] : ((data ?? []) as Notice[]);
}

export async function markNoticesSeen() {
  const { error } = await supabase.rpc("mark_notices_seen");
  if (!error) await refreshUnread();
}
