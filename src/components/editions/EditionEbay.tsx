"use client";

import { useEffect, useState } from "react";
import { type ShardEbayListing, totalUsd } from "@/lib/ebay";
import { loadEditionListings } from "@/lib/editionListings";
import { EbayListings } from "../market/ShardMarket";

/** On an edition's page: live eBay listings matched to it. Nothing when there are none. */
export function EditionEbay({ id }: { id: number }) {
  const [list, setList] = useState<ShardEbayListing[]>([]);
  useEffect(() => {
    let live = true;
    loadEditionListings(id)
      .then((all) => live && setList((all ?? []).map((l) => ({ ...l, lot: [] })).sort((a, b) => totalUsd(a) - totalUsd(b))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id]);
  return <EbayListings list={list} className="" />;
}
