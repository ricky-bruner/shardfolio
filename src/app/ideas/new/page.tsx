import type { Metadata } from "next";
import { Suspense } from "react";
import { IdeaBuilder } from "@/components/ideas/IdeaBuilder";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "Suggest a shard set" };

export default async function NewIdeaPage() {
  const shards = await getCatalog();
  return (
    <main>
      {/* Reads ?id= in the browser (static export), so it needs a Suspense boundary. */}
      <Suspense fallback={null}>
        <IdeaBuilder shards={shards} />
      </Suspense>
    </main>
  );
}
