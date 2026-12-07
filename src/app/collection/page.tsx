import type { Metadata } from "next";
import { CollectionView } from "@/components/CollectionView";
import { getCatalog, groupIntoSets } from "@/lib/catalog";

export const metadata: Metadata = { title: "My Collection" };

export default async function CollectionPage() {
  // The catalog is baked in at build time; the user's own collection is
  // loaded in the browser after sign-in.
  const sets = groupIntoSets(await getCatalog());
  return (
    <main className="mx-auto max-w-7xl px-4 pt-8 pb-8 sm:px-6">
      <CollectionView sets={sets} />
    </main>
  );
}
