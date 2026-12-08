import type { Metadata } from "next";
import { Suspense } from "react";
import { IdeaView } from "@/components/ideas/IdeaView";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "Set idea" };

export default async function IdeaPage() {
  const shards = await getCatalog();
  return (
    <main>
      {/* Ideas are user content, unknown at build time: one page reads ?id=
          in the browser, so it needs a Suspense boundary. */}
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading idea…</p>}>
        <IdeaView shards={shards} />
      </Suspense>
    </main>
  );
}
