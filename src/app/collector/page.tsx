import type { Metadata } from "next";
import { Suspense } from "react";
import { CollectorView } from "@/components/CollectorView";
import { getCatalog, groupIntoSets } from "@/lib/catalog";

export const metadata: Metadata = { title: "Collector" };

export default async function CollectorPage() {
  const sets = groupIntoSets(await getCatalog());
  return (
    <main>
      {/* Collectors are user content, unknown at build time: one page reads
          ?u= in the browser, so it needs a Suspense boundary. */}
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading collection…</p>}>
        <CollectorView sets={sets} />
      </Suspense>
    </main>
  );
}
