"use client";

import { useEffect, useState } from "react";
import type { CatalogSet } from "@/lib/catalog";
import { useMyEditions } from "@/lib/myEditions";
import { CollectionView } from "./CollectionView";
import { EditionCollection } from "./editions/EditionCollection";

type Side = "shards" | "editions";

/** My Collection's two sides. /collection/#editions opens the second. */
export function MyCollection({ sets }: { sets: CatalogSet[] }) {
  const { ready } = useMyEditions();
  const [side, setSide] = useState<Side>("shards");
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (h) setSide(h.startsWith("editions") ? "editions" : "shards");
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const choose = (next: Side) => {
    setSide(next);
    // Kept in the address, so a reload or Back returns to the same side.
    history.replaceState(null, "", next === "editions" ? "#editions" : window.location.pathname);
  };
  const switcher = ready && (
    <div
      role="group"
      aria-label="What to show"
      className="mb-6 inline-flex gap-1 rounded-full border border-white/15 bg-white/5 p-1 sm:mb-8"
    >
      {(
        [
          ["shards", "Shards"],
          ["editions", "Limited Editions"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={side === value}
          onClick={() => choose(value)}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors ${
            side === value ? "bg-white text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
  return ready && side === "editions" ? <EditionCollection switcher={switcher} /> : <CollectionView sets={sets} switcher={switcher} />;
}
