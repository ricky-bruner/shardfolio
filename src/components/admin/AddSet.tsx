"use client";

import { useEffect, useState } from "react";
import { RARITY_LABEL, type CatalogStatus, type RarityCode } from "@/lib/catalog";
import {
  addSet,
  DEPLOY_URL,
  itemCodes,
  loadLiveCatalog,
  loadLookups,
  RARITY_CODES,
  setSlug as makeSetSlug,
  STATUSES,
  type Lookups,
  type NewSetPayload,
} from "@/lib/admin";

const FIELD =
  "h-9 w-full min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none focus:border-accent";
const SELECT = `${FIELD} select-pill pr-7`;
const CODE_FIELD = `${FIELD} font-mono uppercase`;

type Design = { name: string; art: string; images: Partial<Record<RarityCode, string>> };
const blank = (rarities: RarityCode[]): Design => ({
  name: "",
  art: "",
  images: Object.fromEntries(rarities.map((r) => [r, ""])),
});

/** Layouts to start from; any design can still be changed afterwards. */
const LAYOUTS: { key: string; label: string; designs: () => Design[] }[] = [
  {
    key: "secret",
    label: "Secret Drop: 3 Commons, 2 Rares, 1 Ultra-Rare",
    designs: () => [...["C", "C", "C", "R", "R", "U"]].map((r) => blank([r as RarityCode])),
  },
  {
    key: "all",
    label: "6 designs, each in all three rarities",
    designs: () => Array.from({ length: 6 }, () => blank(["C", "R", "U"])),
  },
  {
    key: "one",
    label: "6 designs, one rarity each (pick below)",
    designs: () => Array.from({ length: 6 }, () => blank(["R"])),
  },
];

export function AddSet({ onAdded }: { onAdded: () => void }) {
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [codes, setCodes] = useState<Set<string>>(new Set());
  const [slugs, setSlugs] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dropType, setDropType] = useState("SD");
  const [creatorId, setCreatorId] = useState<string>(""); // "" none, "new", or an id
  const [newCreator, setNewCreator] = useState({ name: "", code: "", kind: "licensed" as "licensed" | "artist" });
  const [seriesId, setSeriesId] = useState<string>("");
  const [newSeries, setNewSeries] = useState({ name: "", code: "", release_date: "" });
  const [setName, setSetName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [status, setStatus] = useState<CatalogStatus>("announced");
  const [inStock, setInStock] = useState(false);
  const [designs, setDesigns] = useState<Design[]>(LAYOUTS[0].designs());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadLookups(), loadLiveCatalog()])
      .then(([l, rows]) => {
        setLookups(l);
        setCodes(new Set(rows.map((r) => r.item_code)));
        setSlugs(new Set(rows.map((r) => r.set_slug)));
      })
      .catch((e) => setLoadError(e.message));
  }, []);

  const dropTypeRow = lookups?.dropTypes.find((d) => d.code === dropType);
  const creator = creatorId === "new" ? newCreator : lookups?.creators.find((c) => String(c.id) === creatorId);
  const seriesOptions = (lookups?.series ?? []).filter((s) => s.drop_type_id === dropTypeRow?.id);
  const series = seriesId === "new" ? newSeries : seriesOptions.find((s) => String(s.id) === seriesId);

  // The set's name defaults to the series name; its slug follows unless edited.
  const effectiveName = setName || series?.name || "";
  const autoSlug = creator?.name && effectiveName ? makeSetSlug(creator.name, effectiveName) : "";
  const effectiveSlug = slugTouched ? slug : autoSlug;

  const generated =
    creator?.code && series?.code
      ? itemCodes(
          { brand: creator.code.toUpperCase(), series: series.code.toUpperCase(), dropType },
          designs.map((d) => RARITY_CODES.filter((r) => r in d.images)),
          codes,
        )
      : null;

  const problems: string[] = [];
  if (!creator?.name || !creator.code) problems.push("Pick a brand, or name a new one with its code.");
  if (creator?.code && !/^[A-Z0-9]+$/i.test(creator.code)) problems.push("Brand codes are letters and digits only.");
  if (creatorId === "new" && lookups?.creators.some((c) => c.code === newCreator.code.toUpperCase()))
    problems.push(`Brand code ${newCreator.code.toUpperCase()} is taken.`);
  if (!series?.name || !series.code) problems.push("Pick a series, or name a new one with its code.");
  if (series?.code && !/^[A-Z0-9]+$/i.test(series.code)) problems.push("Series codes are letters and digits only.");
  if (!effectiveSlug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(effectiveSlug)) problems.push("The page address needs letters, digits and dashes.");
  if (slugs.has(effectiveSlug)) problems.push(`Another set already uses /sets/${effectiveSlug}/.`);
  if (designs.length === 0) problems.push("Add at least one design.");
  designs.forEach((d, i) => {
    if (!d.name.trim()) problems.push(`Design ${i + 1} needs a name.`);
    if (Object.keys(d.images).length === 0) problems.push(`Design ${i + 1} needs at least one rarity.`);
  });
  const clashes = (generated ?? []).flat().filter((g) => codes.has(g.code));
  if (clashes.length) problems.push(`Already in use: ${clashes.map((c) => c.code).join(", ")}.`);

  const editDesign = (i: number, fn: (d: Design) => void) =>
    setDesigns((list) =>
      list.map((d, j) => {
        if (j !== i) return d;
        const next = { ...d, images: { ...d.images } };
        fn(next);
        return next;
      }),
    );

  if (loadError) return <p className="text-red-600">Couldn&apos;t load the catalog: {loadError}</p>;
  if (!lookups) return <p className="text-muted">Loading…</p>;

  if (done) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6">
        <p className="font-display text-xl font-bold">Added {done}</p>
        <p className="mt-2 text-sm text-muted">
          It&apos;s in the database now and shows on the site after the next rebuild.{" "}
          <a href={DEPLOY_URL} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
            Rebuild the site ↗
          </a>
        </p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onAdded} className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent">
            Back to the catalog
          </button>
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setDesigns(LAYOUTS[0].designs());
              setSetName("");
              setSlugTouched(false);
              setSeriesId("");
              Promise.all([loadLookups(), loadLiveCatalog()]).then(([l, rows]) => {
                setLookups(l);
                setCodes(new Set(rows.map((r) => r.item_code)));
                setSlugs(new Set(rows.map((r) => r.set_slug)));
              });
            }}
            className="h-9 rounded-full px-4 text-sm font-medium text-muted hover:text-ink"
          >
            Add another
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (problems.length || !generated || !creator || !series) return;
        setBusy(true);
        setError(null);
        const payload: NewSetPayload = {
          drop_type_code: dropType,
          status,
          creator:
            creatorId === "new"
              ? { name: newCreator.name.trim(), code: newCreator.code.toUpperCase(), kind: newCreator.kind }
              : { id: Number(creatorId) },
          series:
            seriesId === "new"
              ? { name: newSeries.name.trim(), code: newSeries.code.toUpperCase(), release_date: newSeries.release_date || null }
              : { id: Number(seriesId) },
          set: { name: effectiveName.trim(), slug: effectiveSlug },
          designs: designs.map((d, i) => ({
            design_no: i + 1,
            name: d.name.trim(),
            displate_art_url: d.art.trim() || null,
            shards: generated[i].map((g) => ({
              rarity_code: g.rarity,
              item_code: g.code,
              variant_no: g.variant,
              image_url: d.images[g.rarity]?.trim() || null,
              in_stock: inStock,
            })),
          })),
        };
        const res = await addSet(payload);
        setBusy(false);
        if ("error" in res) setError(res.error);
        else setDone(effectiveName.trim());
      }}
    >
      <Section title="Where it belongs">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Drop type">
            <select
              value={dropType}
              onChange={(e) => {
                setDropType(e.target.value);
                setSeriesId("");
              }}
              className={SELECT}
            >
              {lookups.dropTypes.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Brand or artist">
            <select value={creatorId} onChange={(e) => setCreatorId(e.target.value)} className={SELECT}>
              <option value="" disabled>
                Pick one
              </option>
              <option value="new">+ New brand or artist</option>
              {lookups.creators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Series">
            <select value={seriesId} onChange={(e) => setSeriesId(e.target.value)} className={SELECT}>
              <option value="" disabled>
                Pick one
              </option>
              <option value="new">+ New series</option>
              {seriesOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </Field>
        </div>

        {creatorId === "new" && (
          <div className="mt-4 grid gap-4 rounded-xl bg-paper/70 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_10rem]">
            <Field label="New brand or artist name">
              <input value={newCreator.name} onChange={(e) => setNewCreator({ ...newCreator, name: e.target.value })} className={FIELD} />
            </Field>
            <Field label="Code (in item codes)">
              <input
                value={newCreator.code}
                placeholder="HALO"
                onChange={(e) => setNewCreator({ ...newCreator, code: e.target.value.toUpperCase() })}
                className={CODE_FIELD}
              />
            </Field>
            <Field label="Kind">
              <select
                value={newCreator.kind}
                onChange={(e) => setNewCreator({ ...newCreator, kind: e.target.value as "licensed" | "artist" })}
                className={SELECT}
              >
                <option value="licensed">Licensed brand</option>
                <option value="artist">Artist</option>
              </select>
            </Field>
          </div>
        )}
        {seriesId === "new" && (
          <div className="mt-4 grid gap-4 rounded-xl bg-paper/70 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_10rem]">
            <Field label="New series name">
              <input value={newSeries.name} onChange={(e) => setNewSeries({ ...newSeries, name: e.target.value })} className={FIELD} />
            </Field>
            <Field label="Code (in item codes)">
              <input
                value={newSeries.code}
                placeholder="S02"
                onChange={(e) => setNewSeries({ ...newSeries, code: e.target.value.toUpperCase() })}
                className={CODE_FIELD}
              />
            </Field>
            <Field label="Release date">
              <input
                type="date"
                value={newSeries.release_date}
                onChange={(e) => setNewSeries({ ...newSeries, release_date: e.target.value })}
                className={FIELD}
              />
            </Field>
          </div>
        )}
      </Section>

      <Section title="The set">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem_8rem]">
          <Field label="Set name">
            <input value={setName} placeholder={series?.name || "Defaults to the series name"} onChange={(e) => setSetName(e.target.value)} className={FIELD} />
          </Field>
          <Field label="Page address">
            <div className="flex items-center gap-1">
              <span className="text-sm text-muted">/sets/</span>
              <input
                value={effectiveSlug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                className={`${FIELD} font-mono`}
              />
            </div>
          </Field>
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value as CatalogStatus)} className={SELECT}>
              {STATUSES.filter((s) => s.value !== "retired").map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex items-center gap-2 pt-6 text-sm">
            <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />
            In stock
          </label>
        </div>
      </Section>

      <Section
        title="Designs"
        aside={
          <select
            value=""
            onChange={(e) => {
              const l = LAYOUTS.find((x) => x.key === e.target.value);
              if (l) setDesigns(l.designs());
            }}
            aria-label="Start from a layout"
            className="select-pill h-9 rounded-lg border border-line bg-surface pr-7 pl-2.5 text-sm outline-none focus:border-accent"
          >
            <option value="" disabled>
              Start from a layout…
            </option>
            {LAYOUTS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        }
      >
        <p className="-mt-2 mb-4 text-sm text-muted">
          Names exactly as Displate writes them. Item codes fill in from the brand and series codes. Image URLs are the
          card art on cdn.displate.com.
        </p>
        <div className="space-y-3">
          {designs.map((d, i) => (
            <div key={i} className="rounded-xl border border-line bg-surface p-3">
              <div className="grid gap-3 sm:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_auto]">
                <span className="pt-7 text-sm font-semibold text-muted tabular-nums">#{i + 1}</span>
                <Field label="Name on Displate">
                  <input value={d.name} onChange={(e) => editDesign(i, (x) => (x.name = e.target.value))} className={FIELD} />
                </Field>
                <Field label="Displate art page (optional)">
                  <input
                    value={d.art}
                    placeholder="https://displate.com/…"
                    onChange={(e) => editDesign(i, (x) => (x.art = e.target.value))}
                    className={FIELD}
                  />
                </Field>
                <div className="flex items-end gap-1 pb-0.5">
                  {RARITY_CODES.map((r) => {
                    const on = r in d.images;
                    return (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={on}
                        title={`${on ? "Remove" : "Add"} the ${RARITY_LABEL[r]}`}
                        onClick={() =>
                          editDesign(i, (x) => {
                            if (on) delete x.images[r];
                            else x.images[r] = "";
                          })
                        }
                        className={`h-9 w-9 rounded-lg border text-sm font-bold ${
                          on ? "border-ink bg-ink text-white" : "border-line bg-surface text-muted hover:border-ink"
                        }`}
                      >
                        {r}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setDesigns((list) => list.filter((_, j) => j !== i))}
                    aria-label={`Remove design ${i + 1}`}
                    className="ml-1 grid h-9 w-9 place-items-center rounded-lg text-lg text-muted hover:bg-paper hover:text-red-600"
                  >
                    ×
                  </button>
                </div>
              </div>
              <div className="mt-2 space-y-2 sm:pl-[2.75rem]">
                {RARITY_CODES.filter((r) => r in d.images).map((r) => {
                  const g = generated?.[i]?.find((x) => x.rarity === r);
                  return (
                    <div key={r} className="grid items-center gap-2 sm:grid-cols-[9rem_minmax(0,1fr)]">
                      <span className={`font-mono text-xs ${g && codes.has(g.code) ? "text-red-600" : ""}`}>
                        {g?.code ?? `…-${r}?-${dropType}`}
                        <span className="block font-sans text-muted">{RARITY_LABEL[r]}</span>
                      </span>
                      <input
                        value={d.images[r] ?? ""}
                        placeholder="Image URL (https://cdn.displate.com/…)"
                        onChange={(e) => editDesign(i, (x) => (x.images[r] = e.target.value))}
                        aria-label={`Image for design ${i + 1}, ${RARITY_LABEL[r]}`}
                        className={FIELD}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            setDesigns((list) => [...list, blank(list.length ? (Object.keys(list[list.length - 1].images) as RarityCode[]) : ["C"])])
          }
          className="mt-3 h-9 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:border-ink"
        >
          + Add a design
        </button>
      </Section>

      <div className="sticky bottom-14 z-10 -mx-4 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:bottom-0 sm:-mx-6 sm:px-6">
        {problems.length > 0 && <p className="mb-2 text-sm text-amber-700">{problems[0]}</p>}
        {error && <p className="mb-2 text-sm text-red-600">Couldn&apos;t add the set: {error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy || problems.length > 0}
            className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
          >
            {busy ? "Adding…" : `Add set · ${(generated ?? []).flat().length || designs.reduce((n, d) => n + Object.keys(d.images).length, 0)} shards`}
          </button>
          <span className="text-sm text-muted">Everything is saved together, or nothing is.</span>
        </div>
      </div>
    </form>
  );
}

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface/60 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}
