"use client";

import { useEffect, useState } from "react";
import type { CatalogStatus } from "@/lib/catalog";
import {
  loadBrandsAndSeries,
  saveBrand,
  saveSeries,
  STATUSES,
  type BrandRow,
  type Lookup,
  type SeriesEditRow,
} from "@/lib/admin";

const FIELD =
  "h-8 w-full min-w-0 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-accent";
const SELECT = `${FIELD} select-pill pr-7`;

/**
 * Brands and series in one place: names, Displate links, release dates and
 * prices. Codes are read-only, since they're part of every item code.
 */
export function BrandsSeries() {
  const [data, setData] = useState<{ brands: BrandRow[]; series: SeriesEditRow[]; dropTypes: Lookup[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    loadBrandsAndSeries()
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-600">Couldn&apos;t load brands and series: {error}</p>;
  if (!data) return <p className="text-muted">Loading…</p>;

  const needle = q.trim().toLowerCase();
  const hit = (...v: (string | null)[]) => !needle || v.some((x) => x?.toLowerCase().includes(needle));
  const dropName = new Map(data.dropTypes.map((d) => [d.id, d.name]));
  const brands = data.brands.filter((b) => hit(b.name, b.code, b.displate_brand_slug));
  const series = data.series.filter((s) => hit(s.name, s.code, dropName.get(s.drop_type_id) ?? null));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search brands and series"
          aria-label="Search brands and series"
          className="h-10 w-full rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent sm:w-96"
        />
        <p className="text-sm text-muted">
          {data.brands.length} brands · {data.series.length} series. Codes can&rsquo;t change here: they&rsquo;re part
          of every item code.
        </p>
      </div>

      <h2 className="font-display mt-8 text-xl font-bold">Brands</h2>
      <div className="mt-3 rounded-2xl border border-line bg-surface">
        <div className="grid grid-cols-[minmax(0,1.3fr)_5rem_8rem_minmax(0,1fr)_minmax(0,1.4fr)_7rem] gap-2 border-b border-line px-4 py-2 text-xs font-medium text-muted">
          <span>Name</span>
          <span>Code</span>
          <span>Kind</span>
          <span title="displate.com/licensed/<slug>">Displate brand slug</span>
          <span>Displate link</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          {brands.map((b) => (
            <BrandEditRow key={b.id} brand={b} />
          ))}
          {brands.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No brands match.</li>}
        </ul>
      </div>

      <h2 className="font-display mt-10 text-xl font-bold">Series</h2>
      <p className="mt-1 text-sm text-muted">
        A series&rsquo; status, date and price cover every set in it. Newest first; undated ones at the top.
      </p>
      <div className="mt-3 rounded-2xl border border-line bg-surface">
        <div className="grid grid-cols-[8rem_4.5rem_minmax(0,1.3fr)_8.5rem_9.5rem_6rem_minmax(0,1fr)_7rem] gap-2 border-b border-line px-4 py-2 text-xs font-medium text-muted">
          <span>Drop type</span>
          <span>Code</span>
          <span>Name</span>
          <span>Status</span>
          <span>Release date</span>
          <span>Price ($)</span>
          <span>Notes</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          {series.map((s) => (
            <SeriesRowEditor key={s.id} row={s} dropType={dropName.get(s.drop_type_id) ?? ""} />
          ))}
          {series.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No series match.</li>}
        </ul>
      </div>
    </div>
  );
}

/** Save button and result for one row. */
function SaveCell({
  dirty,
  busy,
  result,
  onSave,
}: {
  dirty: boolean;
  busy: boolean;
  result: { ok: boolean; text: string } | null;
  onSave: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      {result && !dirty && (
        <span className={`text-xs ${result.ok ? "text-emerald-700" : "text-red-600"}`} title={result.text}>
          {result.ok ? "Saved" : "Error"}
        </span>
      )}
      <button
        type="button"
        disabled={!dirty || busy}
        onClick={onSave}
        className="h-8 rounded-full bg-ink px-3 text-xs font-semibold text-white hover:bg-accent disabled:opacity-40"
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </div>
  );
}

function useRowDraft<T>(initial: T, save: (row: T) => Promise<string | null>) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  return {
    draft,
    dirty,
    busy,
    result,
    edit: (patch: Partial<T>) => {
      setDraft({ ...draft, ...patch });
      setResult(null);
    },
    save: async () => {
      setBusy(true);
      const err = await save(draft);
      setBusy(false);
      if (err) setResult({ ok: false, text: err });
      else {
        setSaved(draft);
        setResult({ ok: true, text: "Saved" });
      }
    },
  };
}

function BrandEditRow({ brand }: { brand: BrandRow }) {
  const r = useRowDraft(brand, saveBrand);
  const b = r.draft;
  return (
    <li className="px-4 py-2">
      <div className="grid grid-cols-[minmax(0,1.3fr)_5rem_8rem_minmax(0,1fr)_minmax(0,1.4fr)_7rem] items-center gap-2">
        <input value={b.name} onChange={(e) => r.edit({ name: e.target.value })} aria-label="Brand name" className={FIELD} />
        <span className="font-mono text-xs text-muted">{b.code}</span>
        <select
          value={b.kind}
          onChange={(e) => r.edit({ kind: e.target.value as BrandRow["kind"] })}
          aria-label={`Kind of ${b.name}`}
          className={SELECT}
        >
          <option value="licensed">Licensed</option>
          <option value="artist">Artist</option>
        </select>
        <input
          value={b.displate_brand_slug ?? ""}
          placeholder="—"
          onChange={(e) => r.edit({ displate_brand_slug: e.target.value || null })}
          aria-label={`Displate brand slug for ${b.name}`}
          className={`${FIELD} font-mono text-xs`}
        />
        <input
          value={b.displate_url ?? ""}
          placeholder="https://displate.com/…"
          onChange={(e) => r.edit({ displate_url: e.target.value || null })}
          aria-label={`Displate link for ${b.name}`}
          className={FIELD}
        />
        <SaveCell dirty={r.dirty} busy={r.busy} result={r.result} onSave={r.save} />
      </div>
      {r.result && !r.result.ok && <p className="mt-1 text-xs text-red-600">{r.result.text}</p>}
    </li>
  );
}

function SeriesRowEditor({ row, dropType }: { row: SeriesEditRow; dropType: string }) {
  const r = useRowDraft(row, saveSeries);
  const s = r.draft;
  return (
    <li className="px-4 py-2">
      <div className="grid grid-cols-[8rem_4.5rem_minmax(0,1.3fr)_8.5rem_9.5rem_6rem_minmax(0,1fr)_7rem] items-center gap-2">
        <span className="truncate text-sm text-muted">{dropType}</span>
        <span className="font-mono text-xs text-muted">{s.code}</span>
        <input value={s.name} onChange={(e) => r.edit({ name: e.target.value })} aria-label="Series name" className={FIELD} />
        <select
          value={s.status}
          onChange={(e) => r.edit({ status: e.target.value as CatalogStatus })}
          aria-label={`Status of ${s.name}`}
          className={SELECT}
        >
          {STATUSES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={s.release_date ?? ""}
          onChange={(e) => r.edit({ release_date: e.target.value || null })}
          aria-label={`Release date of ${s.name}`}
          className={FIELD}
        />
        <input
          type="number"
          min="0"
          step="0.01"
          value={s.store_price ?? ""}
          placeholder="—"
          onChange={(e) => r.edit({ store_price: e.target.value === "" ? null : Number(e.target.value) })}
          aria-label={`Store price of ${s.name}`}
          className={FIELD}
        />
        <input
          value={s.notes ?? ""}
          placeholder="—"
          onChange={(e) => r.edit({ notes: e.target.value || null })}
          aria-label={`Notes on ${s.name}`}
          className={FIELD}
        />
        <SaveCell dirty={r.dirty} busy={r.busy} result={r.result} onSave={r.save} />
      </div>
      {r.result && !r.result.ok && <p className="mt-1 text-xs text-red-600">{r.result.text}</p>}
    </li>
  );
}
