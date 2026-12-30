"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { type Edition, type EditionStock, loadEditionStock } from "@/lib/editions";

const never = () => () => {};
/** Whether dates can be in the reader's own time: not while the page is as it was prerendered. */
export const useLocalTime = () => useSyncExternalStore(never, () => true, () => false);

/**
 * The editions baked into the page, with today's stock for the ones that
 * weren't sold out when it was built.
 */
export function useLiveEditions(editions: Edition[]): Edition[] {
  const [stock, setStock] = useState<Map<number, EditionStock>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    const open = editions.filter((e) => e.status !== "sold_out" && e.status !== "ended").map((e) => e.displate_id);
    loadEditionStock(open).then((s) => {
      if (!cancelled && s.size > 0) setStock(s);
    });
    return () => {
      cancelled = true;
    };
  }, [editions]);
  return useMemo(
    () => (stock.size === 0 ? editions : editions.map((e) => ({ ...e, ...stock.get(e.displate_id) }))),
    [editions, stock],
  );
}
