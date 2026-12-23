import type { Metadata } from "next";
import { MyCollection } from "@/components/MyCollection";
import { getCatalog, groupIntoSets } from "@/lib/catalog";

export const metadata: Metadata = { title: "My Collection" };

export default async function CollectionPage() {
  // The catalog is baked in at build time; the user's own collection is
  // loaded in the browser after sign-in.
  const sets = groupIntoSets(await getCatalog());
  return (
    <main>
      <MyCollection sets={sets} />
    </main>
  );
}
