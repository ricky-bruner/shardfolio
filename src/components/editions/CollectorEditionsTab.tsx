"use client";

import type { CollectorEditions } from "@/lib/myEditions";
import { useEditionsById } from "@/lib/myEditions";
import { EditionGrid, newestFirst } from "./EditionCollection";

/** The Limited Editions tab on a collector's page: the ones they own. */
export function CollectorEditionsTab({ theirs }: { theirs: CollectorEditions }) {
  const { editions, failed } = useEditionsById(theirs.copies.map((c) => c.displate_id));
  if (!editions) {
    return <p className="py-16 text-center text-muted">{failed ? "Couldn't load these. Try refreshing the page." : "Loading…"}</p>;
  }
  return (
    <EditionGrid
      editions={newestFirst(editions, theirs.copies.map((c) => c.displate_id))}
      copies={theirs.copies}
      empty="No Limited Editions marked as owned yet."
    />
  );
}
