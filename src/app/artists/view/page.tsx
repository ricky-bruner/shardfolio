import type { Metadata } from "next";
import { Suspense } from "react";
import { ArtistView } from "@/components/artists/ArtistView";
import { getCatalog } from "@/lib/catalog";
import { getEditions } from "@/lib/editions";

export const metadata: Metadata = { title: "Artist" };

export default async function ArtistPage() {
  // Baked in at build time: what we have by artists, not brands.
  const [shards, editions] = await Promise.all([getCatalog(), getEditions()]);
  return (
    <main>
      {/* Thousands of artists: one page reads ?a= in the browser, so it needs
          a Suspense boundary. */}
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading artist…</p>}>
        <ArtistView
          editions={editions.filter((e) => !e.licensed && e.maker_nick)}
          shards={shards.filter((s) => s.artist)}
        />
      </Suspense>
    </main>
  );
}
