import type { Metadata } from "next";
import { Suspense } from "react";
import { PlatesBrowser } from "@/components/plates/PlatesBrowser";
import { getCatalog, groupIntoSets } from "@/lib/catalog";
import { plateSets } from "@/lib/plates";

export const metadata: Metadata = {
  title: "Backing plates",
  description: "Displates that make great backdrops for Displate Shards, suggested by collectors for each set.",
};

export default async function PlatesPage() {
  // The sets are baked in at build time; the plates load in the browser.
  const shards = await getCatalog();
  const sets = plateSets(groupIntoSets(shards));
  return (
    <main>
      {/* ?set= picks a set from a set page's link, so it needs a Suspense boundary. */}
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading backing plates…</p>}>
        <PlatesBrowser sets={sets} shards={shards} />
      </Suspense>
    </main>
  );
}
