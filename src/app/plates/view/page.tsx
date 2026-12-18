import type { Metadata } from "next";
import { Suspense } from "react";
import { PlateView } from "@/components/plates/PlateView";
import { getCatalog, groupIntoSets } from "@/lib/catalog";
import { plateSets } from "@/lib/plates";

export const metadata: Metadata = { title: "Backing plate" };

export default async function PlatePage() {
  const shards = await getCatalog();
  const sets = plateSets(groupIntoSets(shards));
  return (
    <main>
      {/* Plates are user content, unknown at build time: one page reads ?id=
          in the browser, so it needs a Suspense boundary. */}
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading backing plate…</p>}>
        <PlateView sets={sets} shards={shards} />
      </Suspense>
    </main>
  );
}
