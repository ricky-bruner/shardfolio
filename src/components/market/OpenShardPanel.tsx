"use client";

import { useEffect } from "react";
import type { CatalogShard } from "@/lib/catalog";
import { openMarket } from "./ShardMarket";

/** On a shard's share page: open its panel once the page is up. */
export function OpenShardPanel({ shard }: { shard: CatalogShard }) {
  useEffect(() => {
    // After this render settles: the panel host closes itself on every page
    // change, which would otherwise shut it straight away.
    const t = setTimeout(() => openMarket(shard), 0);
    return () => clearTimeout(t);
  }, [shard]);
  return null;
}
