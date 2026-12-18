"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import type { CatalogShard } from "@/lib/catalog";
import { loadPlatesForSet, type PlateCard, PLATES_PATH } from "@/lib/plates";
import { PlateTile } from "./PlateTile";

/** A set page's "Backing plate ideas": the best-liked plates suggested for it. */
export function SetPlates({ setId, setSlug, shards }: { setId: number; setSlug: string; shards: CatalogShard[] }) {
  const shardMap = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const { ready, user } = useAuth();
  const [plates, setPlates] = useState<PlateCard[] | null>(null);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    loadPlatesForSet(setId)
      .then((p) => live && setPlates(p))
      .catch(() => live && setPlates([]));
    return () => {
      live = false;
    };
  }, [ready, setId, user?.id]);

  if (!plates) return null;
  return (
    <section aria-labelledby="set-plates" className="mt-12 border-t border-line pt-8">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="set-plates" className="font-display text-2xl font-bold tracking-tight">
          Backing plate ideas
        </h2>
        <p className="text-sm text-muted">Displates collectors suggest as a backdrop for this set.</p>
        <span className="ml-auto flex gap-4 text-sm font-semibold">
          {plates.length > 0 && (
            <Link href={`${PLATES_PATH}?set=${encodeURIComponent(setSlug)}`} className="text-accent hover:underline">
              See all ›
            </Link>
          )}
          <Link href={user ? "/plates/add/" : "/signin/"} className="text-accent hover:underline">
            Suggest one
          </Link>
        </span>
      </div>
      {plates.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No suggestions for this set yet. Know a Displate that would suit it?</p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {plates.slice(0, 4).map((p) => (
            <PlateTile key={p.id} plate={p} shards={shardMap} />
          ))}
        </div>
      )}
    </section>
  );
}
