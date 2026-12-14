"use client";

import { useEffect, useState } from "react";
import { refreshValues, type Venue } from "./market";
import { supabase } from "./supabase";

// Logging sales by hand: trusted collectors ("sales loggers", chosen by an
// admin) work through eBay's sold listings and record what they see. eBay's
// API licence rules out keeping sold listings from the API, so this is how
// values grow beyond collectors' own reports.

export type SaleFormat = "auction" | "fixed" | "offer";

export const FORMAT_LABEL: Record<SaleFormat, string> = {
  auction: "Auction",
  fixed: "Buy It Now",
  offer: "Best offer",
};

/** Daily caps, as the database enforces them (admins have none). */
export const LOGGER_DAILY_CAP = 300;

/** Whether you can log sales (admins can): null while checking. */
export function useIsSalesLogger(userId: string | undefined): boolean | null {
  const [state, setState] = useState<{ id: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabase.rpc("is_sales_logger").then(({ data, error }) => {
      if (live) setState({ id: userId, ok: !error && data === true });
    });
    return () => {
      live = false;
    };
  }, [userId]);
  if (!userId) return false;
  return state?.id === userId ? state.ok : null;
}

export type LoggedSale = {
  id: number;
  shard_id: number;
  price: number;
  quantity: number;
  sold_on: string;
  venue: Venue;
  sale_format: SaleFormat | null;
  listing_url: string | null;
  created_at: string;
};

/** Your most recent reports, newest first, and how many in the last day. */
export async function loadMyLogged(userId: string): Promise<{ recent: LoggedSale[]; today: number }> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [recent, today] = await Promise.all([
    supabase
      .from("shard_sales")
      .select("id, shard_id, price, quantity, sold_on, venue, sale_format, listing_url, created_at")
      .eq("reporter_id", userId)
      .order("created_at", { ascending: false })
      .limit(25),
    supabase
      .from("shard_sales")
      .select("id", { count: "exact", head: true })
      .eq("reporter_id", userId)
      .gt("created_at", since),
  ]);
  if (recent.error) throw new Error(recent.error.message);
  return {
    recent: (recent.data ?? []).map((r) => ({ ...r, id: Number(r.id), shard_id: Number(r.shard_id), price: Number(r.price) })),
    today: today.count ?? 0,
  };
}

/** A sale already on record for this listing link, if any. */
export async function findLogged(url: string): Promise<{ shard_id: number; price: number; sold_on: string } | null> {
  const { data } = await supabase
    .from("shard_sales_public")
    .select("shard_id, price, sold_on")
    .eq("listing_url", url)
    .maybeSingle();
  return data ? { shard_id: Number(data.shard_id), price: Number(data.price), sold_on: data.sold_on } : null;
}

export type LogEntry = {
  shardId: number;
  price: number;
  quantity: number;
  soldOn: string;
  venue: Venue;
  format: SaleFormat | null;
  listingUrl: string | null;
};

export async function logSale(userId: string, e: LogEntry): Promise<void> {
  const { error } = await supabase.from("shard_sales").insert({
    reporter_id: userId,
    shard_id: e.shardId,
    price: e.price,
    quantity: e.quantity,
    sold_on: e.soldOn,
    venue: e.venue,
    sale_format: e.format,
    listing_url: e.listingUrl,
  });
  if (error) {
    if (error.code === "23505") throw new Error("That sale is already on record.");
    if (error.code === "23514") throw new Error("Check the price, date and link.");
    throw new Error(error.message);
  }
  void refreshValues();
}

/**
 * A price in another currency, in US dollars at the European Central Bank's
 * rate for that day (frankfurter.dev, as the eBay sync uses). Null if the
 * rate can't be had.
 */
export async function toUsd(amount: number, currency: string, day: string): Promise<number | null> {
  if (currency === "USD") return amount;
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${day}?base=${currency}&symbols=USD`);
    const body = (await res.json()) as { rates?: { USD?: number } };
    const rate = body.rates?.USD;
    return rate && rate > 0 ? Math.round(amount * rate * 100) / 100 : null;
  } catch {
    return null;
  }
}

// --- admins: who logs sales ---------------------------------------------------------

export async function loadLoggers(): Promise<{ user_id: string; username: string | null; added_at: string }[]> {
  const { data, error } = await supabase
    .from("sales_loggers")
    .select("user_id, added_at, profile:profiles!sales_loggers_user_id_fkey(username)")
    .order("added_at");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => {
    const p = r.profile as { username: string | null } | { username: string | null }[] | null;
    return { user_id: r.user_id, added_at: r.added_at, username: (Array.isArray(p) ? p[0] : p)?.username ?? null };
  });
}

export async function setSalesLogger(id: string, allow: boolean, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_set_sales_logger", { target: id, allow, why });
  return error ? error.message : null;
}
