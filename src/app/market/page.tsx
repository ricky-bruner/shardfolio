import type { Metadata } from "next";
import { MarketBrowser } from "@/components/market/MarketBrowser";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Marketplace",
  description: "Displate Shards collectors have up for sale or trade.",
};

export default async function MarketPage() {
  // The catalog is baked in at build time; the offers load in the browser.
  const shards = await getCatalog();
  return (
    <main>
      <MarketBrowser shards={shards} />
    </main>
  );
}
