import type { Metadata, ResolvingMetadata } from "next";
import { Suspense } from "react";
import { CollectorView } from "@/components/CollectorView";
import { getCatalog, groupIntoSets } from "@/lib/catalog";
import { getEditions } from "@/lib/editions";

// Link previews can only show what is baked in at build time, and the
// collector is read from the link in the browser, so every collector link
// shares this card: written to read well whoever it is.
const title = "A collector’s collection";
const description =
  "Shards they have for trade or sale, the ones they’re hunting, and how their collection is coming along. On Shardfolio, the fan-made Displate Shard tracker.";
export async function generateMetadata(_: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  return {
    title,
    description,
    // Keep the site-wide share image (setting openGraph here would drop it).
    openGraph: { title, description, siteName: "Shardfolio", type: "profile", images: (await parent).openGraph?.images ?? [] },
  };
}

export default async function CollectorPage() {
  const [shards, editions] = await Promise.all([getCatalog(), getEditions()]);
  const sets = groupIntoSets(shards);
  // Luminos are counted apart: there will be no more of them.
  const editionTotal = editions.filter((e) => e.tier !== "lumino" && e.status !== "upcoming").length;
  return (
    <main>
      {/* Collectors are user content, unknown at build time: one page reads
          ?u= in the browser, so it needs a Suspense boundary. */}
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading collection…</p>}>
        <CollectorView sets={sets} editionTotal={editionTotal} />
      </Suspense>
    </main>
  );
}
