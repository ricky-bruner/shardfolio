"use client";

import type { CollectorEditions } from "@/lib/myEditions";
import { useEditionsById } from "@/lib/myEditions";
import { wallPlates, type WallSettings, wallSettings } from "@/lib/editionWall";
import { EditionGrid, newestFirst } from "./EditionCollection";
import { EditionWall } from "./EditionWall";

/** The Limited Editions tab on a collector's page: their wall, then every one they own. */
export function CollectorEditionsTab({ theirs, name, wall }: { theirs: CollectorEditions; name: string; wall: Partial<WallSettings> }) {
  const { editions, failed } = useEditionsById(theirs.copies.map((c) => c.displate_id));
  if (!editions) {
    return <p className="py-16 text-center text-muted">{failed ? "Couldn't load these. Try refreshing the page." : "Loading…"}</p>;
  }
  const settings = wallSettings(wall);
  return (
    <div className="space-y-8">
      <EditionWall title={`${name}’s wall`} plates={wallPlates(editions, theirs.copies, settings.picks)} wall={settings} />
      <section>
        <h2 className="font-display mb-5 text-2xl font-bold tracking-tight">All of them</h2>
        <EditionGrid
          editions={newestFirst(editions, theirs.copies.map((c) => c.displate_id))}
          copies={theirs.copies}
          empty="No Limited Editions marked as owned yet."
        />
      </section>
    </div>
  );
}
