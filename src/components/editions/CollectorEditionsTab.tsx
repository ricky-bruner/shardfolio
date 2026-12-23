"use client";

import type { CollectorEditions } from "@/lib/myEditions";
import { useEditionsById } from "@/lib/myEditions";
import { EditionGrid, newestFirst } from "./EditionCollection";

/** The Limited Editions tab on a collector's page: what they own, then what they're after. */
export function CollectorEditionsTab({ theirs, showWishes }: { theirs: CollectorEditions; showWishes: boolean }) {
  const wishes = showWishes ? theirs.wishes : [];
  const { editions, failed } = useEditionsById([...theirs.copies.map((c) => c.displate_id), ...wishes]);
  if (!editions) {
    return <p className="py-16 text-center text-muted">{failed ? "Couldn't load these. Try refreshing the page." : "Loading…"}</p>;
  }
  const wished = newestFirst(editions, wishes);
  return (
    <div className="space-y-12">
      <EditionGrid
        editions={newestFirst(editions, theirs.copies.map((c) => c.displate_id))}
        copies={theirs.copies}
        empty="No Limited Editions marked as owned yet."
      />
      {wished.length > 0 && (
        <section>
          <h2 className="font-display mb-5 text-2xl font-bold tracking-tight">On the wishlist</h2>
          <EditionGrid editions={wished} empty="" />
        </section>
      )}
    </div>
  );
}
