"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type SearchEntry = {
  kind: "shard" | "edition";
  name: string;
  /** The line under the name: its brand and set, or tier. */
  note: string;
  href: string;
  /** Searched but not shown (item codes). */
  codes?: string;
};

const GROUPS = [
  { kind: "shard", label: "Shards" },
  { kind: "edition", label: "Limited Editions" },
] as const;
const EACH = 5;

/** One search over sets, shards and Limited Editions. */
export function HomeSearch({ entries }: { entries: SearchEntry[] }) {
  const [q, setQ] = useState("");
  const index = useMemo(() => entries.map((e) => ({ e, name: e.name.toLowerCase(), text: `${e.name} ${e.note} ${e.codes ?? ""}`.toLowerCase() })), [entries]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length
    ? index
        .filter((x) => words.every((w) => x.text.includes(w)))
        // Names that match come before brands and sets that do.
        .sort((a, b) => Number(words.every((w) => b.name.includes(w))) - Number(words.every((w) => a.name.includes(w))))
        .map((x) => x.e)
    : [];

  const groups = GROUPS.map((g) => ({ ...g, list: found.filter((e) => e.kind === g.kind) })).filter((g) => g.list.length);

  return (
    <div role="search" className="relative z-30 mt-7 max-w-xl">
      <svg
        className="pointer-events-none absolute top-1/2 left-4.5 -translate-y-1/2 text-muted"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name, brand or code"
        aria-label="Search shards and Limited Editions"
        className="h-12 w-full rounded-full bg-white pr-5 pl-12 text-base text-ink outline-none placeholder:text-muted focus:ring-4 focus:ring-[#7c5cff]/60"
      />
      {words.length > 0 && (
        <div className="absolute inset-x-0 top-full mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-line bg-surface p-2 text-ink shadow-2xl">
          <p role="status" className={found.length ? "sr-only" : "px-3 py-4 text-sm text-muted"}>
            {found.length ? `${found.length} found` : "Nothing found. Try a brand, a character or an item code."}
          </p>
          {/* Side by side from tablets up, so neither hides below the other. */}
          <div className={groups.length > 1 ? "grid sm:grid-cols-2" : ""}>
            {groups.map(({ kind, label, list }) => (
              <section key={kind} aria-label={label} className="min-w-0">
                <h2 className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{label}</h2>
                <ul>
                  {list.slice(0, EACH).map((e) => (
                    <li key={e.href}>
                      <Link href={e.href} className="block rounded-xl px-3 py-2 hover:bg-paper focus-visible:bg-paper">
                        <span className="block truncate font-semibold">{e.name}</span>
                        <span className="block truncate text-xs text-muted">{e.note}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {list.length > EACH && (
                  <p className="px-3 pb-2 text-xs text-muted">{list.length - EACH} more. Add a word to narrow it down.</p>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
