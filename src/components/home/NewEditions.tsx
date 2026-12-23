"use client";

import Link from "next/link";
import { EditionTile } from "@/components/editions/EditionTile";
import { useLiveEditions } from "@/components/editions/useLiveEditions";
import { type Edition, EDITIONS_PATH } from "@/lib/editions";

/** The latest few editions on the home page, with today's stock. */
export function NewEditions({ editions: built }: { editions: Edition[] }) {
  const editions = useLiveEditions(built);
  if (!editions.length) return null;
  return (
    <section aria-labelledby="home-editions" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <div className="mb-3 flex items-baseline gap-4">
        <h2 id="home-editions" className="font-display text-xl font-bold tracking-tight">
          Newest Limited Editions
        </h2>
        <Link href={EDITIONS_PATH} className="ml-auto shrink-0 text-sm font-semibold text-accent hover:underline">
          See all ›
        </Link>
      </div>
      {/* Five across, or as many as fill one row (two on phones). */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5 max-lg:[&>:nth-child(5)]:hidden sm:max-lg:[&>:nth-child(4)]:hidden">
        {editions.map((e) => (
          <EditionTile key={e.displate_id} edition={e} />
        ))}
      </div>
    </section>
  );
}
