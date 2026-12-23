"use client";

import type { CatalogShard } from "@/lib/catalog";
import { SideSwitch, useSide } from "../SideSwitch";
import { EditionMarket } from "./EditionMarket";
import { MarketBrowser } from "./MarketBrowser";

/** The Marketplace's two sides. /market/#editions opens the second. */
export function Marketplace({ shards }: { shards: CatalogShard[] }) {
  const [side, choose] = useSide();
  const switcher = <SideSwitch side={side} onChoose={choose} />;
  return side === "editions" ? <EditionMarket switcher={switcher} /> : <MarketBrowser shards={shards} switcher={switcher} />;
}
