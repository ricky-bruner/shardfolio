import type { Metadata } from "next";
import { Suspense } from "react";
import { ArtistsBrowser } from "@/components/artists/ArtistsBrowser";

export const metadata: Metadata = {
  title: "Artists",
  description: "Search Displate's verified artists by name and find their work.",
};

export default function ArtistsPage() {
  return (
    <main>
      {/* The search is in the address (?q=), read in the browser. */}
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading artists…</p>}>
        <ArtistsBrowser />
      </Suspense>
    </main>
  );
}
