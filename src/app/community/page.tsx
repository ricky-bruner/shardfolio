import type { Metadata } from "next";
import { CommunityBrowser } from "@/components/community/CommunityBrowser";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "Community" };

export default async function CommunityPage() {
  // The catalog is baked in at build time, for the collectors' showcase art;
  // the collectors themselves load in the browser.
  const shards = await getCatalog();
  return (
    <main>
      <CommunityBrowser shards={shards} />
    </main>
  );
}
