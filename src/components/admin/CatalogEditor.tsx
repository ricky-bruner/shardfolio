"use client";

import { useEffect, useMemo, useState } from "react";
import { RARITY_LABEL, type CatalogShard, type CatalogStatus } from "@/lib/catalog";
import { loadLiveCatalog, loadSetDetail, saveSetDetail, STATUSES, type SetDetail } from "@/lib/admin";
import { MisprintsEditor } from "./MisprintsEditor";

const FIELD =
  "h-8 w-full min-w-0 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-accent";
const SELECT = `${FIELD} select-pill pr-7`;

type SetRow = {
  id: number;
  name: string;
  slug: string;
  creator: string;
  dropType: string;
  series: string;
  count: number;
  status: CatalogStatus;
  inStock: number;
};

/** Find a set, then edit its designs and shards. */
export function CatalogEditor() {
  const [rows, setRows] = useState<CatalogShard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  const reload = () =>
    loadLiveCatalog()
      .then(setRows)
      .catch((e) => setError(e.message));
  useEffect(() => {
    reload();
  }, []);

  const sets = useMemo(() => {
    const m = new Map<number, SetRow>();
    for (const s of rows ?? []) {
      const r = m.get(s.set_id) ?? {
        id: s.set_id,
        name: s.set_name,
        slug: s.set_slug,
        creator: s.creator,
        dropType: s.drop_type,
        series: s.series_name,
        count: 0,
        status: s.series_status,
        inStock: 0,
      };
      r.count++;
      if (s.in_stock) r.inStock++;
      m.set(s.set_id, r);
    }
    return [...m.values()].sort((a, b) => a.creator.localeCompare(b.creator) || a.name.localeCompare(b.name));
  }, [rows]);

  const needle = q.trim().toLowerCase();
  const matchingSets = new Set(
    (rows ?? [])
      .filter(
        (s) =>
          !needle ||
          [s.set_name, s.creator, s.series_name, s.item_code, s.display_name, s.design_name].some((v) =>
            v.toLowerCase().includes(needle),
          ),
      )
      .map((s) => s.set_id),
  );
  const visible = sets.filter((s) => matchingSets.has(s.id));

  if (error) return <p className="text-red-600">Couldn&apos;t load the catalog: {error}</p>;
  if (!rows) return <p className="text-muted">Loading the catalog…</p>;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search sets, shards or item codes"
          aria-label="Search the catalog"
          className="h-10 w-full rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent sm:w-96"
        />
        <p className="text-sm text-muted">
          {visible.length} of {sets.length} sets · {rows.length} shards
        </p>
      </div>

      <ul className="mt-5 divide-y divide-line rounded-2xl border border-line bg-surface">
        {visible.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => setOpen(open === s.id ? null : s.id)}
              aria-expanded={open === s.id}
              className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-3 text-left hover:bg-paper"
            >
              <span className="font-semibold">{s.creator}</span>
              <span>{s.name}</span>
              <span className="text-sm text-muted">
                {s.dropType} · {s.count} shards
              </span>
              <span className="ml-auto text-xs text-muted">
                {STATUSES.find((x) => x.value === s.status)?.label} · {s.inStock} in stock
              </span>
            </button>
            {open === s.id && (
              <SetEditor
                setId={s.id}
                slug={s.slug}
                onSaved={() => {
                  reload();
                }}
              />
            )}
          </li>
        ))}
        {visible.length === 0 && <li className="px-4 py-8 text-center text-muted">Nothing matches.</li>}
      </ul>
    </div>
  );
}

function SetEditor({ setId, slug, onSaved }: { setId: number; slug: string; onSaved: () => void }) {
  const [saved, setSaved] = useState<SetDetail | null>(null);
  const [draft, setDraft] = useState<SetDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    loadSetDetail(setId)
      .then((d) => {
        setSaved(d);
        setDraft(structuredClone(d));
      })
      .catch((e) => setMessage({ ok: false, text: e.message }));
  }, [setId]);

  if (!draft || !saved) {
    return <div className="border-t border-line px-4 py-4 text-sm text-muted">{message?.text ?? "Loading…"}</div>;
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const edit = (fn: (d: SetDetail) => void) => {
    const next = structuredClone(draft);
    fn(next);
    setDraft(next);
    setMessage(null);
  };
  const allShards = draft.designs.flatMap((d) => d.shards);

  return (
    <div className="border-t border-line bg-paper/60 px-4 py-5">
      <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_16rem_11rem]">
        <label className="block">
          <span className="text-xs font-medium text-muted">Set name</span>
          <input
            value={draft.set.name}
            onChange={(e) => edit((d) => (d.set.name = e.target.value))}
            className={`${FIELD} mt-1`}
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-muted">
            Release status{draft.series.sets > 1 ? ` (all ${draft.series.sets} sets in ${draft.series.name})` : ""}
          </span>
          <select
            value={draft.series.status}
            onChange={(e) => edit((d) => (d.series.status = e.target.value as CatalogStatus))}
            className={`${SELECT} mt-1`}
          >
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-muted" title={draft.series.sets > 1 ? `Covers all ${draft.series.sets} sets in ${draft.series.name}` : undefined}>
            Release date{draft.series.sets > 1 ? " (series)" : ""}
          </span>
          <input
            type="date"
            value={draft.series.release_date ?? ""}
            onChange={(e) => edit((d) => (d.series.release_date = e.target.value || null))}
            className={`${FIELD} mt-1`}
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">In stock:</span>
        <button
          type="button"
          onClick={() => edit((d) => d.designs.forEach((x) => x.shards.forEach((s) => (s.in_stock = true))))}
          className="h-8 rounded-full border border-line bg-surface px-3 font-medium hover:border-ink"
        >
          All
        </button>
        <button
          type="button"
          onClick={() => edit((d) => d.designs.forEach((x) => x.shards.forEach((s) => (s.in_stock = false))))}
          className="h-8 rounded-full border border-line bg-surface px-3 font-medium hover:border-ink"
        >
          None
        </button>
        <span className="text-muted">
          · {allShards.filter((s) => s.in_stock).length} of {allShards.length}
        </span>
      </div>

      {draft.brand && (
        <div className="mt-5 rounded-xl border border-line bg-surface p-3">
          <h4 className="text-sm font-semibold">eBay listing details</h4>
          <p className="mt-0.5 text-xs text-muted">
            Used by the listing helper when collectors write an eBay listing. The price covers every set in{" "}
            {draft.series.name}; the category and specifics cover every {draft.brand.name} set. These show straight
            away, with no rebuild.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <label className="block">
              <span className="text-xs font-medium text-muted">Retail price ($)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.series.store_price ?? ""}
                placeholder="—"
                title="A Secret Drop box, or a whole set for other drops"
                onChange={(e) => edit((d) => (d.series.store_price = e.target.value === "" ? null : Number(e.target.value)))}
                className={`${FIELD} mt-1`}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-muted">eBay category for {draft.brand.name}</span>
              <input
                value={draft.brand.ebay_category ?? ""}
                placeholder="e.g. Video Game Merchandise"
                onChange={(e) => edit((d) => (d.brand!.ebay_category = e.target.value || null))}
                className={`${FIELD} mt-1`}
              />
            </label>
          </div>
          <span className="mt-3 block text-xs font-medium text-muted">Item specifics for {draft.brand.name}</span>
          <div className="mt-1 space-y-2">
            {draft.brand.ebay_specifics.map(([k, v], i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] gap-2">
                <input
                  value={k}
                  placeholder="Name, e.g. Video Game Series"
                  aria-label="Item specific name"
                  onChange={(e) => edit((d) => (d.brand!.ebay_specifics[i][0] = e.target.value))}
                  className={FIELD}
                />
                <input
                  value={v}
                  placeholder="Value, e.g. The Witcher"
                  aria-label="Item specific value"
                  onChange={(e) => edit((d) => (d.brand!.ebay_specifics[i][1] = e.target.value))}
                  className={FIELD}
                />
                <button
                  type="button"
                  onClick={() => edit((d) => d.brand!.ebay_specifics.splice(i, 1))}
                  aria-label={`Remove ${k || "this item specific"}`}
                  className="h-9 rounded-full text-muted hover:bg-line hover:text-red-600"
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => edit((d) => d.brand!.ebay_specifics.push(["", ""]))}
              className="h-8 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink"
            >
              Add an item specific
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 space-y-4">
        {draft.designs.map((d, di) => (
          <div key={d.id} className="rounded-xl border border-line bg-surface p-3">
            <div className="grid gap-3 sm:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <span className="pt-6 text-sm font-semibold text-muted tabular-nums">#{d.design_no}</span>
              <label className="block">
                <span className="text-xs font-medium text-muted">Name on Displate</span>
                <input value={d.name} readOnly title="Kept as Displate writes it" className={`${FIELD} mt-1 bg-paper text-muted`} />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-muted">Display name (corrections)</span>
                <input
                  value={d.display_name ?? ""}
                  placeholder="Same as Displate"
                  onChange={(e) => edit((x) => (x.designs[di].display_name = e.target.value || null))}
                  className={`${FIELD} mt-1`}
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-muted">Displate art page</span>
                <input
                  value={d.displate_art_url ?? ""}
                  placeholder="https://displate.com/…"
                  onChange={(e) => edit((x) => (x.designs[di].displate_art_url = e.target.value || null))}
                  className={`${FIELD} mt-1`}
                />
              </label>
            </div>

            <div className="mt-3 space-y-2">
              {d.shards.map((s, si) => {
                const set = (fn: (x: SetDetail["designs"][number]["shards"][number]) => void) =>
                  edit((x) => fn(x.designs[di].shards[si]));
                return (
                  <div
                    key={s.id}
                    className="grid items-center gap-2 rounded-lg bg-paper/70 p-2 sm:grid-cols-[2.5rem_9rem_5rem_8rem_8rem_minmax(0,1fr)_7rem]"
                  >
                    <div className="w-10">
                      {s.image?.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.image.url} alt="" referrerPolicy="no-referrer" className="aspect-[5/7] w-10 rounded object-cover" />
                      ) : (
                        <div className="aspect-[5/7] w-10 rounded bg-line" />
                      )}
                    </div>
                    <span className="font-mono text-xs">
                      {s.item_code}
                      <span className="block font-sans text-muted">{RARITY_LABEL[s.rarity_code]}</span>
                    </span>
                    <label className="flex items-center gap-1.5 text-sm">
                      <input type="checkbox" checked={s.in_stock} onChange={(e) => set((x) => (x.in_stock = e.target.checked))} />
                      In stock
                    </label>
                    <select
                      value={s.status}
                      onChange={(e) => set((x) => (x.status = e.target.value as CatalogStatus))}
                      aria-label={`Status of ${s.item_code}`}
                      className={SELECT}
                    >
                      {STATUSES.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={s.finish ?? ""}
                      placeholder="Usual finish"
                      onChange={(e) => set((x) => (x.finish = e.target.value || null))}
                      aria-label={`Finish of ${s.item_code}, if not the rarity's usual one`}
                      title="Only when this shard's finish isn't its rarity's usual one"
                      className={FIELD}
                    />
                    <input
                      value={s.image?.url ?? ""}
                      placeholder="Image URL (cdn.displate.com)"
                      onChange={(e) =>
                        set((x) => (x.image = { id: x.image?.id ?? 0, status: x.image?.status ?? "active", url: e.target.value || null }))
                      }
                      aria-label={`Image of ${s.item_code}`}
                      className={FIELD}
                    />
                    <select
                      value={s.image?.status ?? "active"}
                      disabled={!s.image}
                      onChange={(e) =>
                        set((x) => x.image && (x.image.status = e.target.value as "active" | "broken" | "removed"))
                      }
                      aria-label={`Image status of ${s.item_code}`}
                      className={SELECT}
                    >
                      <option value="active">Image OK</option>
                      <option value="broken">Broken</option>
                      <option value="removed">Removed</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <MisprintsEditor shards={saved.designs.flatMap((d) => d.shards.map((s) => ({ ...s, name: d.display_name || d.name })))} />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!dirty || busy}
          onClick={async () => {
            setBusy(true);
            const err = await saveSetDetail(saved, draft);
            setBusy(false);
            if (err) {
              setMessage({ ok: false, text: `Couldn't save everything: ${err}. Reload the set to see what's stored.` });
              return;
            }
            setSaved(structuredClone(draft));
            setMessage({ ok: true, text: "Saved. It shows on the site after the next rebuild." });
            onSaved();
          }}
          className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save changes"}
        </button>
        <button
          type="button"
          disabled={!dirty || busy}
          onClick={() => {
            setDraft(structuredClone(saved));
            setMessage(null);
          }}
          className="h-9 rounded-full px-4 text-sm font-medium text-muted hover:text-ink disabled:opacity-50"
        >
          Undo changes
        </button>
        <a href={`/sets/${slug}/`} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent hover:underline">
          View set page ↗
        </a>
        {message && <p className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}
      </div>
    </div>
  );
}
