"use client";

import { useCallback, useEffect, useState } from "react";
import { findCollectors, type CollectorRow } from "@/lib/moderation";

const FIELD =
  "h-9 w-full min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none focus:border-accent";

/** Find a collector by username, display name or email, and pick one. */
export function CollectorSearch({
  selected,
  onSelect,
  refreshKey = 0,
}: {
  selected: string | null;
  onSelect: (row: CollectorRow) => void;
  /** Change it to search again (after a suspension, say). */
  refreshKey?: number;
}) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<CollectorRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = useCallback((term: string) => {
    findCollectors(term)
      .then((r) => {
        setRows(r);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => search(q), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, search, refreshKey]);

  return (
    <div className="lg:sticky lg:top-20">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Username, name or email"
        aria-label="Find a collector"
        className={FIELD}
      />
      <p className="mt-2 text-xs text-muted">
        {q ? "Matches" : "Newest accounts"}, up to 50. Email addresses only show here.
      </p>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {!rows && !error && <p className="mt-3 text-sm text-muted">Loading…</p>}
      {rows && rows.length === 0 && <p className="mt-3 text-sm text-muted">No collectors match.</p>}
      {rows && rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onSelect(r)}
                aria-current={selected === r.id}
                className={`block w-full px-3 py-2.5 text-left hover:bg-ink/5 ${selected === r.id ? "bg-accent/10" : ""}`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold">{r.username ? `@${r.username}` : "No username yet"}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {r.suspended_at ? (
                      <span className="font-semibold text-red-600">Suspended</span>
                    ) : r.role === "admin" ? (
                      "Admin"
                    ) : r.is_public ? (
                      "Public"
                    ) : (
                      "Private"
                    )}
                  </span>
                </span>
                <span className="block truncate text-xs text-muted">{r.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
