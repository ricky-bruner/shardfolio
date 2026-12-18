"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { PageBand } from "@/components/PageBand";
import type { CatalogShard } from "@/lib/catalog";
import { useAuth } from "@/lib/auth";
import { type DesignRef, resolveDisplateLink } from "@/lib/ideas";
import {
  FINISH_LABEL,
  loadPlateCard,
  MAX_PLATE_NOTE,
  MAX_PLATE_SETS,
  MAX_PLATE_TAGS,
  ORIENTATION_LABEL,
  PLATE_SIZES,
  PLATE_TAGS,
  type PlateCard,
  type PlateFinish,
  type PlateOrientation,
  platePath,
  plateImage,
  PLATES_PATH,
  type PlateSet,
  type PlateSize,
  platesWithDesign,
  type Placement,
  type PlateTag,
  savePlate,
} from "@/lib/plates";
import { PlateMockup } from "./PlateMockup";

type Design = Pick<DesignRef, "id" | "displate_id" | "name" | "artist_name" | "artist_nick" | "image_url" | "brand_name">;

const FIELD = "w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";

/** Option buttons in a row (size, finish, orientation). */
function Options<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T | null;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={value === o.value}
            className={`rounded-xl border px-4 py-2 text-left text-sm transition-colors ${
              value === o.value ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Suggest a backing plate, or edit one of yours (?id=). */
export function PlateForm({ sets, shards }: { sets: PlateSet[]; shards: CatalogShard[] }) {
  const { ready, user, profile } = useAuth();
  const router = useRouter();
  const editId = Number(useSearchParams().get("id")) || null;

  const [editing, setEditing] = useState<PlateCard | null | undefined>(editId ? undefined : null);
  const [link, setLink] = useState("");
  const [looking, setLooking] = useState(false);
  const [design, setDesign] = useState<Design | null>(null);
  const [already, setAlready] = useState<PlateCard[]>([]);
  const [size, setSize] = useState<PlateSize | null>(null);
  const [finish, setFinish] = useState<PlateFinish | null>(null);
  const [orientation, setOrientation] = useState<PlateOrientation | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [tags, setTags] = useState<PlateTag[]>([]);
  const [note, setNote] = useState("");
  const [layout, setLayout] = useState<Placement[]>([]);
  const [find, setFind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Editing: load the plate and fill the form.
  useEffect(() => {
    if (!ready || !editId) return;
    let live = true;
    loadPlateCard(editId)
      .then((p) => {
        if (!live) return;
        setEditing(p && p.is_mine ? p : null);
        if (p && p.is_mine) {
          setDesign({
            id: p.design_ref_id,
            displate_id: p.displate_id,
            name: p.design_name,
            artist_name: p.artist_name,
            artist_nick: p.artist_nick,
            image_url: p.image_url,
            brand_name: p.brand_name,
          });
          setSize(p.size);
          setFinish(p.finish);
          setOrientation(p.orientation);
          setChosen(p.set_ids);
          setTags(p.tags);
          setNote(p.note);
          setLayout(p.layout ?? []);
        }
      })
      .catch(() => live && setError("Couldn’t load this plate. Try refreshing the page."));
    return () => {
      live = false;
    };
  }, [ready, editId]);

  const setsById = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  // The chosen sets' shards: the mockup's tray, and the only ones a layout keeps.
  const tray = useMemo(
    () =>
      chosen.map((id) => {
        const s = setsById.get(id);
        return { label: s ? `${s.creator} · ${s.name}` : "Set", shards: shards.filter((x) => x.set_id === id) };
      }),
    [chosen, setsById, shards],
  );
  const trayShards = useMemo(() => new Map(tray.flatMap((g) => g.shards).map((s) => [s.shard_id, s])), [tray]);
  const matches = useMemo(() => {
    const term = find.trim().toLowerCase();
    const brand = design?.brand_name?.toLowerCase();
    return sets
      .filter((s) => !chosen.includes(s.id))
      .filter((s) => (term ? `${s.creator} ${s.name}`.toLowerCase().includes(term) : true))
      // A licensed design's own brand first.
      .sort((a, b) => Number(b.creator.toLowerCase() === brand) - Number(a.creator.toLowerCase() === brand));
  }, [sets, chosen, find, design?.brand_name]);

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    if (!link.trim()) return;
    setLooking(true);
    setError(null);
    const res = await resolveDisplateLink(link.trim());
    setLooking(false);
    if (!res.design) return setError(res.error ?? "Couldn’t look up that link.");
    setDesign(res.design);
    setAlready(await platesWithDesign(res.design.id));
    setOrientation(null);
  }

  function toggleTag(t: PlateTag) {
    setTags((list) => (list.includes(t) ? list.filter((x) => x !== t) : list.length >= MAX_PLATE_TAGS ? list : [...list, t]));
  }

  async function save() {
    if (!design) return;
    if (!size || !finish || !orientation) return setError("Pick the plate’s size, finish and orientation.");
    if (!chosen.length) return setError("Pick at least one set it suits.");
    setSaving(true);
    setError(null);
    const res = await savePlate(editing?.id ?? null, {
      design_ref_id: design.id,
      size,
      finish,
      orientation,
      tags,
      note: note.trim(),
      set_ids: chosen,
      layout: layout.filter((p) => trayShards.has(p.s)),
    });
    if ("error" in res) {
      setSaving(false);
      return setError(res.error);
    }
    router.push(platePath(res.id));
  }

  const band = (
    <PageBand className="py-6 sm:py-10">
      <CommunityTabs active="plates" />
      <h1 className="font-display mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl">
        {editId ? "Edit backing plate" : "Suggest a backing plate"}
      </h1>
      <p className="mt-3 max-w-2xl text-white/60">
        A Displate that makes a great backdrop for shards. Paste its link, say how it&rsquo;s hung and which sets it
        suits.
      </p>
    </PageBand>
  );

  if (!ready || editing === undefined) {
    return (
      <>
        {band}
        <p className="py-16 text-center text-muted">Loading…</p>
      </>
    );
  }
  if (!user) {
    return (
      <>
        {band}
        <p className="py-16 text-center">
          <Link href="/signin/" className="font-medium text-accent hover:underline">
            Sign in
          </Link>{" "}
          to suggest a backing plate.
        </p>
      </>
    );
  }
  if (editId && !editing) {
    return (
      <>
        {band}
        <p className="py-16 text-center text-muted">
          That plate isn&rsquo;t yours to edit, or it no longer exists.{" "}
          <Link href={PLATES_PATH} className="font-medium text-accent hover:underline">
            Back to backing plates
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      {band}
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          {!profile?.username && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Your username is shown on plates you suggest, so{" "}
              <Link href="/account/" className="font-semibold underline">
                pick one on your account page
              </Link>{" "}
              first.
            </p>
          )}

          {!editing && (
            <form onSubmit={lookUp}>
              <label htmlFor="plate-link" className="text-sm font-semibold">
                Displate link
              </label>
              <p className="text-sm text-muted">
                The design&rsquo;s page on displate.com, like displate.com/displate/1234567. Custom designs can&rsquo;t
                be linked, since Displate doesn&rsquo;t keep them.
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  id="plate-link"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://displate.com/displate/…"
                  className={`${FIELD} h-10`}
                />
                <button
                  type="submit"
                  disabled={looking || !link.trim()}
                  className="h-10 shrink-0 rounded-full bg-ink px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {looking ? "Looking…" : design ? "Look up another" : "Look up"}
                </button>
              </div>
            </form>
          )}

          {design && (
            <>
              {already.length > 0 && !editing && (
                <div className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
                  This design is already suggested for{" "}
                  {already
                    .flatMap((p) => p.set_ids)
                    .map((id) => setsById.get(id))
                    .filter(Boolean)
                    .map((s) => `${s!.creator} · ${s!.name}`)
                    .join(", ")}
                  .{" "}
                  <Link href={platePath(already[0].id)} className="font-medium text-accent hover:underline">
                    See it
                  </Link>
                  . You can still suggest it for other sets.
                </div>
              )}

              <Options
                label="Size"
                value={size}
                onChange={setSize}
                options={(Object.keys(PLATE_SIZES) as PlateSize[]).map((s) => ({
                  value: s,
                  label: (
                    <>
                      <span className="font-semibold">{s}</span>{" "}
                      <span className="opacity-70">
                        {PLATE_SIZES[s].inches.join(" × ")} in
                        {PLATE_SIZES[s].panels > 1 ? " · 4 panels" : ""}
                      </span>
                    </>
                  ),
                }))}
              />
              <Options
                label="Finish"
                value={finish}
                onChange={setFinish}
                options={(["matte", "gloss"] as const).map((f) => ({ value: f, label: FINISH_LABEL[f] }))}
              />
              <Options
                label="Orientation"
                value={orientation}
                onChange={setOrientation}
                options={(["portrait", "landscape"] as const).map((o) => ({ value: o, label: ORIENTATION_LABEL[o] }))}
              />

              <fieldset>
                <legend className="text-sm font-semibold">
                  Sets it suits <span className="font-normal text-muted">(up to {MAX_PLATE_SETS})</span>
                </legend>
                {chosen.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {chosen.map((id) => {
                      const s = setsById.get(id);
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            onClick={() => setChosen((c) => c.filter((x) => x !== id))}
                            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-white hover:bg-ink/85"
                            aria-label={`Remove ${s ? `${s.creator} ${s.name}` : "set"}`}
                          >
                            {s ? `${s.creator} · ${s.name}` : `Set ${id}`} <span aria-hidden>×</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {chosen.length < MAX_PLATE_SETS && (
                  <>
                    <input
                      value={find}
                      onChange={(e) => setFind(e.target.value)}
                      placeholder="Find a set by brand or name"
                      aria-label="Find a set"
                      className={`${FIELD} mt-3 h-10`}
                    />
                    <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-line bg-surface">
                      {matches.length === 0 && <li className="px-4 py-3 text-sm text-muted">No sets match.</li>}
                      {matches.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setChosen((c) => [...c, s.id]);
                              setFind("");
                            }}
                            className="flex w-full items-baseline gap-2 px-4 py-2 text-left text-sm hover:bg-paper"
                          >
                            <span className="font-medium">{s.creator}</span>
                            <span className="text-muted">{s.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </fieldset>

              <section aria-labelledby="arrange">
                <h2 id="arrange" className="text-sm font-semibold">
                  Arrange your shards <span className="font-normal text-muted">(optional)</span>
                </h2>
                <p className="text-sm text-muted">
                  Show how it looks on the wall: everyone sees your layout first, and can play with their own.
                </p>
                {size && orientation ? (
                  <PlateMockup
                    className="mt-3"
                    imageUrl={design.image_url}
                    size={size}
                    orientation={orientation}
                    shards={trayShards}
                    layout={layout}
                    onChange={setLayout}
                    tray={tray}
                  />
                ) : (
                  <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                    Pick the plate&rsquo;s size and orientation to arrange shards on it.
                  </p>
                )}
              </section>

              <fieldset>
                <legend className="text-sm font-semibold">
                  Style <span className="font-normal text-muted">(up to {MAX_PLATE_TAGS}, optional)</span>
                </legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {PLATE_TAGS.map((t) => {
                    const on = tags.includes(t.key);
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => toggleTag(t.key)}
                        aria-pressed={on}
                        disabled={!on && tags.length >= MAX_PLATE_TAGS}
                        className={`h-8 rounded-full border px-3 text-sm font-medium transition-colors disabled:opacity-40 ${
                          on ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink"
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <label className="block">
                <span className="text-sm font-semibold">Why it works</span>{" "}
                <span className="text-xs text-muted">
                  Optional. {note.length}/{MAX_PLATE_NOTE}
                </span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={MAX_PLATE_NOTE}
                  rows={3}
                  placeholder="The purple sky makes the holo Rares pop."
                  className={`${FIELD} mt-1 py-2`}
                />
              </label>

              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
                <button
                  type="button"
                  onClick={save}
                  disabled={saving || !profile?.username}
                  className="h-11 rounded-full bg-ink px-6 font-semibold text-white hover:bg-ink/85 disabled:opacity-50"
                >
                  {saving ? "Saving…" : editing ? "Save changes" : "Suggest this plate"}
                </button>
                <Link
                  href={editing ? platePath(editing.id) : PLATES_PATH}
                  className="text-sm font-medium text-muted hover:text-ink"
                >
                  Cancel
                </Link>
              </div>
            </>
          )}
          {!design && error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <aside className="h-fit lg:sticky lg:top-20">
          {design ? (
            <div className="rounded-2xl border border-line bg-surface p-4">
              <div className="grid place-items-center rounded-xl bg-night p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={plateImage(design.image_url, 600)}
                  alt={design.name}
                  referrerPolicy="no-referrer"
                  onLoad={(e) => {
                    // Start from the art's own shape; they can change it.
                    const img = e.currentTarget;
                    if (!orientation && img.naturalWidth && img.naturalHeight) {
                      setOrientation(img.naturalWidth > img.naturalHeight ? "landscape" : "portrait");
                    }
                  }}
                  className="max-h-80 max-w-full rounded-sm object-contain shadow-[0_10px_30px_rgb(0_0_0/0.45)]"
                />
              </div>
              <p className="mt-3 font-semibold">{design.name}</p>
              <p className="text-sm text-muted">
                {design.brand_name ?? design.artist_name ?? design.artist_nick ?? "Displate artist"}
              </p>
            </div>
          ) : (
            <div className="grid h-64 place-items-center rounded-2xl border border-dashed border-line text-sm text-muted">
              The design shows here
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
