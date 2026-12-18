import type { Metadata } from "next";
import { Suspense } from "react";
import { PlateForm } from "@/components/plates/PlateForm";
import { getCatalog, groupIntoSets } from "@/lib/catalog";
import { plateSets } from "@/lib/plates";

export const metadata: Metadata = { title: "Suggest a backing plate", robots: { index: false } };

export default async function AddPlatePage() {
  const shards = await getCatalog();
  const sets = plateSets(groupIntoSets(shards));
  return (
    <main>
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading…</p>}>
        <PlateForm sets={sets} shards={shards} />
      </Suspense>
    </main>
  );
}
