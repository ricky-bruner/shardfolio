"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Edition } from "./editions";
import { saleError, tidyListingUrl, type Venue } from "./market";
import type { Condition } from "./myEditions";
import type { SaleFormat } from "./salesLog";
import { supabase } from "./supabase";

/** One row of `edition_values`: what an edition sells for, from sales collectors report. */
export type EditionValue = {
  displate_id: number;
  /** Median of the last five sales, in US dollars. */
  value: number;
  /** Sales reported; each is one copy. */
  sales: number;
  low: number;
  high: number;
  last_sold_on: string;
};

/** One row of `edition_sales_public`: a reported sale, without who reported it. */
export type EditionSaleReport = {
  id: number;
  displate_id: number;
  price: number;
  sold_on: string;
  venue: Venue;
  sale_format: SaleFormat | null;
  condition: Condition | null;
  listing_url: string | null;
  is_mine: boolean;
};

// --- values: loaded once per visit, shared by every component ----------------

type ValueMap = Map<number, EditionValue>;
let values: ValueMap | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

async function fetchValues() {
  const { data, error } = await supabase.from("edition_values").select("*").returns<EditionValue[]>();
  // PGRST205: the edition sales migration hasn't been run yet, so none have a value.
  if (error && error.code !== "PGRST205") throw error;
  values = new Map(
    (data ?? []).map((r) => [
      Number(r.displate_id),
      { ...r, displate_id: Number(r.displate_id), value: Number(r.value), low: Number(r.low), high: Number(r.high) },
    ]),
  );
  listeners.forEach((l) => l());
}

function refreshValues() {
  loading = fetchValues().catch(() => {
    // The next component to mount tries again.
    loading = null;
  });
  return loading;
}

const ensureValues = () => {
  if (!loading) void refreshValues();
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Every edition's value, or null while loading. */
export function useEditionValues(): ValueMap | null {
  useEffect(ensureValues, []);
  return useSyncExternalStore(
    subscribe,
    () => values,
    () => null,
  );
}

/** What these copies are worth at today's values. Editions that haven't sold count as nothing. */
export const copiesWorth = (copies: { displate_id: number }[], values: ValueMap) =>
  Math.round(copies.reduce((sum, c) => sum + (values.get(c.displate_id)?.value ?? 0), 0) * 100) / 100;

// --- sales --------------------------------------------------------------------

/** An edition's latest sales. Null before the edition sales migration has run. */
export async function loadEditionSales(id: number): Promise<EditionSaleReport[] | null> {
  const { data, error } = await supabase
    .from("edition_sales_public")
    .select("*")
    .eq("displate_id", id)
    .order("sold_on", { ascending: false })
    .order("id", { ascending: false })
    .limit(50)
    .returns<EditionSaleReport[]>();
  if (error?.code === "PGRST205") return null;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ ...r, id: Number(r.id), displate_id: Number(r.displate_id), price: Number(r.price) }));
}

export type NewEditionSale = Pick<
  EditionSaleReport,
  "displate_id" | "price" | "sold_on" | "venue" | "sale_format" | "condition" | "listing_url"
>;

export async function reportEditionSale(userId: string, s: NewEditionSale) {
  const { error } = await supabase.from("edition_sales").insert({
    ...s,
    reporter_id: userId,
    // Every link to one eBay or Mercari listing tidies to the same address, so it counts once.
    listing_url: s.listing_url && (tidyListingUrl(s.listing_url) ?? s.listing_url),
  });
  if (error) throw new Error(saleError(error));
  await refreshValues();
}

export async function deleteEditionSale(id: number) {
  const { error } = await supabase.from("edition_sales").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await refreshValues();
}

/** The first day it could have sold, as yyyy-mm-dd: drops open at midnight in
 *  Poland, a day sooner with early access, when it's still the day before in America. */
export const firstSaleDay = (e: Pick<Edition, "released_at">) =>
  new Date(Date.parse(e.released_at) - 2 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Europe/Warsaw" });
