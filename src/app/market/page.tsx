import type { Metadata } from "next";
import { Marketplace } from "@/components/market/Marketplace";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Marketplace",
  description: "Displate Shards and Limited Editions collectors have up for sale or trade.",
};

export default async function MarketPage() {
  // The catalog is baked in at build time; the offers load in the browser.
  const shards = await getCatalog();
  return (
    <main>
      <Marketplace shards={shards} />
    </main>
  );
}
