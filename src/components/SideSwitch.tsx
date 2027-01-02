"use client";

import { useEffect, useState } from "react";

export type Side = "shards" | "editions";

/** Which side of a page is showing: its address ending in #editions opens the second. */
export function useSide(): [Side, (next: Side) => void] {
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
  return [side, choose];
}

/** The Shards / Limited Editions switch at the top of My Collection and the Marketplace. */
export function SideSwitch({ side, onChoose }: { side: Side; onChoose: (next: Side) => void }) {
  return (
    <div
      role="group"
      aria-label="What to show"
      className="mb-6 flex w-fit gap-1 rounded-full border border-white/15 bg-white/5 p-1 max-md:mx-auto sm:mb-8"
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
          onClick={() => onChoose(value)}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors ${
            side === value ? "bg-white text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
