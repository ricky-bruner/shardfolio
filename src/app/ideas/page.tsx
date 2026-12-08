import type { Metadata } from "next";
import { IdeasBrowser } from "@/components/ideas/IdeasBrowser";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Set ideas",
  description: "Fan-made Displate Shard set ideas, built from real drop structures and Displate artists' designs.",
};

export default async function IdeasPage() {
  // Ideas are loaded in the browser; the catalog (for slots that use a
  // catalog shard) is baked in at build time.
  const shards = await getCatalog();
  return (
    <main>
      <IdeasBrowser shards={shards} />
    </main>
  );
}
