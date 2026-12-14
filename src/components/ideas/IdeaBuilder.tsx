"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowButton } from "@/components/FavoritesTab";
import { PageBand } from "@/components/PageBand";
import { Tip } from "@/components/guides/Tip";
import { useAuth } from "@/lib/auth";
import { displateImage, type CatalogShard, type DropTypeCode } from "@/lib/catalog";
import {
  artCredit,
  artName,
  IDEA_DROP_TYPES,
  ideaMakerKind,
  loadCreators,
  loadDropTypeIds,
  loadIdeaCard,
  loadSlots,
  makerOf,
  resolveDisplateLink,
  searchDesigns,
  SLOT_RARITY_LABEL,
  slotRarities,
  type CreatorInfo,
  type DesignRef,
  type Maker,
  type SlotArt,
} from "@/lib/ideas";
import { supabase } from "@/lib/supabase";
import { EmptySlot, IdeaArt } from "./IdeaArt";

type Source = "link" | "search" | "catalog";

const field =
  "block w-full rounded-xl border border-line bg-surface px-3.5 outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";

function sameArt(a: SlotArt, b: SlotArt) {
  if (a.kind === "shard" && b.kind === "shard") return a.shard.design_id === b.shard.design_id;
  if (a.kind === "design" && b.kind === "design") return a.design.id === b.design.id;
  return false;
}

export function IdeaBuilder({ shards }: { shards: CatalogShard[] }) {
  const editId = Number(useSearchParams().get("id")) || null;
  const router = useRouter();
  const { ready, user, profile } = useAuth();
  const shardsById = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);

  const [loaded, setLoaded] = useState(editId === null);
  const [wasPublished, setWasPublished] = useState(false);
  const [title, setTitle] = useState("");
  const [theme, setTheme] = useState("");
  const [drop, setDrop] = useState<DropTypeCode>("SD");
  const [slots, setSlots] = useState<Map<number, SlotArt>>(new Map());
  const [active, setActive] = useState<number | null>(1);
  const [source, setSource] = useState<Source>("link");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [creators, setCreators] = useState<Map<number, CreatorInfo> | null>(null);
  // Drag and drop between slots: where from, and the slot under the pointer.
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  // Catalog brands and artists, to tell who each slot's art is from.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    loadCreators()
      .then((c) => !cancelled && setCreators(c))
      .catch(() => !cancelled && setError("Couldn't load brands. Try refreshing the page."));
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Load the idea being edited.
  useEffect(() => {
    if (!ready || !user || editId === null) return;
    let cancelled = false;
    (async () => {
      try {
        const card = await loadIdeaCard(editId);
        if (cancelled) return;
        if (!card || !card.is_mine) {
          setError("You can only edit your own ideas.");
          setLoaded(true);
          return;
        }
        const s = (await loadSlots([editId], shardsById)).get(editId) ?? new Map();
        if (cancelled) return;
        setTitle(card.title);
        setTheme(card.theme ?? "");
        setDrop(card.drop_type_code);
        setSlots(s);
        setWasPublished(card.status === "published");
        setActive(null);
        setLoaded(true);
      } catch {
        if (!cancelled) {
          setError("Couldn't load this idea. Try refreshing the page.");
          setLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, user, editId, shardsById]);

  if (!ready) return null;

  if (!user) {
    return (
      <PageBand className="py-8 sm:py-14 md:py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">Set ideas</p>
        <h1 className="font-display mt-3 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
          Suggest a shard set
        </h1>
        <p className="mt-4 max-w-md text-white/70">
          Sign in to build a set from Displate designs and share it with other collectors.
        </p>
        <Link
          href="/signin/"
          className="mt-8 inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
        >
          Sign in to start
        </Link>
      </PageBand>
    );
  }

  const rarities = slotRarities(drop);
  const filled = rarities.filter((_, i) => slots.has(i + 1)).length;
  const complete = filled === rarities.length;
  const needsUsername = !profile?.username;
  const neededKind = ideaMakerKind(drop);
  // Who the idea is from: set by its first design.
  const maker: Maker | null = (() => {
    if (!creators) return null;
    for (let p = 1; p <= rarities.length; p++) {
      const art = slots.get(p);
      if (art) return makerOf(art, creators);
    }
    return null;
  })();

  /** Who the other slots are from (ignoring one, e.g. the slot being replaced). */
  function makerExcept(ignore: number | null): Maker | null {
    if (!creators) return null;
    for (let p = 1; p <= rarities.length; p++) {
      const a = slots.get(p);
      if (a && p !== ignore) return makerOf(a, creators);
    }
    return null;
  }
  // Pickers open on this brand or artist once it's set.
  const lockedMaker = makerExcept(active);

  /** Why this art can't go in this idea, or null if it can. */
  function refusal(art: SlotArt, ignore: number | null = active): string | null {
    if (!creators) return "Still loading brands. Try again in a moment.";
    const m = makerOf(art, creators);
    if (!m) return "Couldn't tell who made that design.";
    const dropName = IDEA_DROP_TYPES.find((d) => d.code === drop)?.name ?? "This drop";
    if (m.kind !== neededKind) {
      return neededKind === "artist"
        ? `${m.name} is a licensed brand. Artist Drop ideas use designs by one independent artist.`
        : `${m.name} is an independent artist. ${dropName} ideas use one licensed brand; try an Artist Drop.`;
    }
    // Compare with the other slots (not the one being replaced).
    const other = makerExcept(ignore);
    if (other && other.key !== m.key) {
      return `Every design in this idea must come from ${other.name}. That one is from ${m.name}.`;
    }
    return null;
  }

  function fill(art: SlotArt) {
    if (active === null) return;
    const why = refusal(art);
    if (why) {
      setSlotError(why);
      return;
    }
    const clash = [...slots.entries()].find(
      ([p, a]) => p !== active && p <= rarities.length && sameArt(a, art),
    );
    if (clash) {
      setSlotError(`That design is already in slot ${clash[0]}.`);
      return;
    }
    const next = new Map(slots);
    next.set(active, art);
    setSlots(next);
    setSlotError(null);
    setSaved(false);
    // Move on to the next empty slot.
    const nextEmpty = rarities.findIndex((_, i) => !next.has(i + 1));
    setActive(nextEmpty === -1 ? null : nextEmpty + 1);
  }

  /**
   * Move a slot's design to another slot, swapping with what's there (or
   * moving into it if empty). The slot decides the finish, so this is how a
   * design becomes, say, the Ultra-Rare.
   */
  function moveSlot(from: number, to: number) {
    if (from === to || to < 1 || to > rarities.length) return;
    const a = slots.get(from);
    if (!a) return;
    const b = slots.get(to);
    const next = new Map(slots);
    next.set(to, a);
    if (b) next.set(from, b);
    else next.delete(from);
    setSlots(next);
    if (active === from) setActive(to);
    else if (active === to) setActive(from);
    setSaved(false);
  }

  function clearSlot(p: number) {
    const next = new Map(slots);
    next.delete(p);
    setSlots(next);
    setActive(p);
    setSaved(false);
  }

  async function save(publish: boolean) {
    if (!user) return;
    if (!title.trim()) {
      setError("Give your set a name.");
      return;
    }
    if (publish && !complete) {
      setError("Fill every slot before publishing.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const ids = await loadDropTypeIds();
      const dropTypeId = ids.get(drop);
      if (!dropTypeId) throw new Error("drop type");
      const fields = {
        title: title.trim().slice(0, 80),
        theme: theme.trim().slice(0, 280) || null,
        drop_type_id: dropTypeId,
        // Slots can only change while an idea is a draft.
        status: "draft" as const,
      };
      let id = editId;
      if (id === null) {
        const { data, error: err } = await supabase
          .from("set_ideas")
          .insert({ ...fields, author_id: user.id })
          .select("id")
          .single();
        if (err) throw err;
        id = data.id as number;
      } else {
        const { error: err } = await supabase.from("set_ideas").update(fields).eq("id", id);
        if (err) throw err;
      }
      const { error: delErr } = await supabase.from("set_idea_slots").delete().eq("idea_id", id);
      if (delErr) throw delErr;
      const rows = [...slots.entries()]
        .filter(([p]) => p <= rarities.length)
        .map(([position, art]) => ({
          idea_id: id,
          position,
          shard_id: art.kind === "shard" ? art.shard.shard_id : null,
          design_ref_id: art.kind === "design" ? art.design.id : null,
        }));
      if (rows.length) {
        const { error: insErr } = await supabase.from("set_idea_slots").insert(rows);
        if (insErr) throw insErr;
      }
      if (publish) {
        const { error: pubErr } = await supabase
          .from("set_ideas")
          .update({ status: "published" })
          .eq("id", id);
        if (pubErr) throw pubErr;
        router.push(`/ideas/view/?id=${id}`);
        return;
      }
      setWasPublished(false);
      setSaved(true);
      if (editId === null) router.replace(`/ideas/new/?id=${id}`);
    } catch (e) {
      const msg = (e as { message?: string })?.message ?? "";
      setError(
        /same (brand|artist)|independent artists|licensed brand|who made/i.test(msg)
          ? msg
          : /too many/i.test(msg)
          ? "You've started a lot of ideas today. Try again tomorrow."
          : /username/i.test(msg)
            ? "Pick a username before publishing."
            : "Couldn't save your idea. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4 sm:pt-8 pb-16 sm:px-6">
      <Tip id="tip-idea-builder" title="Dream up a set" className="mb-6">
        Pick a drop type, then fill each slot with a Displate design. Every design has to come from the same
        brand, or for an Artist Drop the same artist. Publish it to share it in Set ideas, where collectors can
        like it.
      </Tip>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <Link href="/ideas/" className="text-sm text-muted hover:text-ink">
            ← Set ideas
          </Link>
          <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight">
            {editId ? "Edit set idea" : "Suggest a shard set"}
          </h1>
        </div>
        {wasPublished && (
          <p className="text-sm text-muted">
            Saving a draft takes it down until you publish again; likes are kept.
          </p>
        )}
      </div>

      {!loaded ? (
        <p className="py-16 text-center text-muted">Loading idea…</p>
      ) : (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-5 md:p-6">
          <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
            <label className="block">
              <span className="text-sm font-medium">Set name</span>
              <input
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setSaved(false);
                }}
                maxLength={80}
                placeholder="Neon Folklore"
                className={`${field} mt-1 h-11`}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Drop type</span>
              <select
                value={drop}
                onChange={(e) => {
                  const next = e.target.value;
                  // Brand and artist drops can't share designs.
                  if (ideaMakerKind(next) !== neededKind && filled > 0) {
                    if (!confirm(
                      next === "AD"
                        ? "Artist Drops use one independent artist, so this clears your slots. Switch anyway?"
                        : "This drop type uses one licensed brand, so this clears your slots. Switch anyway?",
                    )) return;
                    setSlots(new Map());
                    setActive(1);
                  }
                  setDrop(next);
                  setSlotError(null);
                  setSaved(false);
                }}
                className={`${field} select-pill mt-1 h-11`}
              >
                {IDEA_DROP_TYPES.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.name}: {d.shape}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-4 block">
            <span className="text-sm font-medium">Theme</span>
            <span className="ml-2 text-xs text-muted">optional</span>
            <input
              value={theme}
              onChange={(e) => {
                setTheme(e.target.value);
                setSaved(false);
              }}
              maxLength={280}
              placeholder="Old myths retold through cyberpunk city lights"
              className={`${field} mt-1 h-11`}
            />
          </label>

          <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
            {maker ? (
              <>
                <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent">
                  {maker.kind === "artist" ? "Artist" : "Brand"}: {maker.name}
                </span>
                <span className="text-muted">
                  Every design must be {maker.kind === "artist" ? "by this artist" : "from this brand"}.
                </span>
              </>
            ) : (
              <span className="text-muted">
                {neededKind === "artist"
                  ? "Artist Drop ideas use designs by one independent Displate artist. Your first design sets who."
                  : "This drop type uses designs from one licensed brand. Your first design sets which."}
              </span>
            )}
            {filled > 1 && (
              <span className="ml-auto text-muted">Drag designs, or use the arrows, to change their slot and finish.</span>
            )}
          </div>

          <ol className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-6">
            {rarities.map((r, i) => {
              const p = i + 1;
              const art = slots.get(p);
              const isActive = active === p;
              return (
                <li
                  key={p}
                  draggable={!!art}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(p));
                    setDragFrom(p);
                  }}
                  onDragOver={(e) => {
                    if (dragFrom === null) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOver !== p) setDragOver(p);
                  }}
                  onDragLeave={() => dragOver === p && setDragOver(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragFrom !== null) moveSlot(dragFrom, p);
                    setDragFrom(null);
                    setDragOver(null);
                  }}
                  onDragEnd={() => {
                    setDragFrom(null);
                    setDragOver(null);
                  }}
                  className={`relative min-w-0 rounded-[0.9rem] transition ${art ? "cursor-grab active:cursor-grabbing" : ""} ${
                    dragFrom === p ? "opacity-40" : ""
                  } ${dragOver === p && dragFrom !== p ? "ring-2 ring-accent ring-offset-4 ring-offset-surface" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActive(isActive ? null : p);
                      setSlotError(null);
                    }}
                    aria-pressed={isActive}
                    aria-label={`Slot ${p} (${SLOT_RARITY_LABEL[r]})${art ? `: ${artName(art)}` : ", empty"}`}
                    className={`block w-full rounded-[0.8rem] transition select-none [&_img]:pointer-events-none ${
                      isActive ? "ring-3 ring-accent ring-offset-2 ring-offset-surface" : ""
                    }`}
                  >
                    {art ? (
                      <IdeaArt art={art} rarity={r} width={300} tag />
                    ) : (
                      <EmptySlot rarity={r}>
                        <span className="text-2xl font-light">+</span>
                      </EmptySlot>
                    )}
                  </button>
                  {art && (
                    <>
                      <button
                        type="button"
                        onClick={() => clearSlot(p)}
                        aria-label={`Remove ${artName(art)}`}
                        className="absolute -top-2 -right-2 z-[2] grid h-6 w-6 place-items-center rounded-full bg-ink text-xs text-white ring-2 ring-surface hover:bg-red-600"
                      >
                        ✕
                      </button>
                      <p className="mt-2 truncate text-xs font-semibold" title={artName(art)}>
                        {artName(art)}
                      </p>
                      <p className="truncate text-[11px] text-muted">{artCredit(art)}</p>
                      <div className="mt-1.5 flex items-center justify-between">
                        <ArrowButton
                          label={`Move ${artName(art)} to slot ${p - 1}`}
                          disabled={p === 1}
                          onClick={() => moveSlot(p, p - 1)}
                          d="M15 6l-6 6 6 6"
                        />
                        <ArrowButton
                          label={`Move ${artName(art)} to slot ${p + 1}`}
                          disabled={p === rarities.length}
                          onClick={() => moveSlot(p, p + 1)}
                          d="M9 6l6 6-6 6"
                        />
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ol>

          {active !== null && active <= rarities.length && (
            <SlotPicker
              position={active}
              rarityLabel={SLOT_RARITY_LABEL[rarities[active - 1]]}
              source={source}
              onSource={setSource}
              shards={shards}
              onPick={fill}
              allowed={(art) => refusal(art) === null}
              maker={lockedMaker}
              error={slotError}
              setError={setSlotError}
            />
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
            <div className="text-sm text-muted">
              <p>
                {filled} of {rarities.length} filled
                {saved && " · saved as a draft"}
              </p>
              {needsUsername ? (
                <p className="mt-1">
                  <Link href="/welcome/" className="font-medium text-accent hover:underline">
                    Pick a username
                  </Link>{" "}
                  before publishing: it&apos;s shown on your idea.
                </p>
              ) : (
                <p className="mt-1">Published ideas show your username, @{profile?.username}, even if your profile is private.</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => save(false)}
                disabled={saving}
                className="h-10 rounded-full border border-line px-5 text-sm font-semibold hover:bg-paper disabled:opacity-50"
              >
                Save draft
              </button>
              <button
                type="button"
                onClick={() => save(true)}
                disabled={saving || needsUsername}
                className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/85 disabled:opacity-50"
              >
                {saving ? "Saving…" : wasPublished ? "Save and republish" : "Publish idea"}
              </button>
            </div>
          </div>
          {error && <p className="mt-3 text-right text-sm text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}

function SlotPicker({
  position,
  rarityLabel,
  source,
  onSource,
  shards,
  onPick,
  allowed,
  maker,
  error,
  setError,
}: {
  position: number;
  rarityLabel: string;
  source: Source;
  onSource: (s: Source) => void;
  shards: CatalogShard[];
  onPick: (art: SlotArt) => void;
  allowed: (art: SlotArt) => boolean;
  maker: Maker | null;
  error: string | null;
  setError: (e: string | null) => void;
}) {
  const tabs: { id: Source; label: string }[] = [
    { id: "link", label: "Paste a Displate link" },
    { id: "search", label: "Designs others added" },
    { id: "catalog", label: "From the catalog" },
  ];
  return (
    <div className="mt-6 rounded-xl bg-paper p-4">
      <p className="text-sm font-semibold">
        Fill slot {position} <span className="font-normal text-muted">({rarityLabel})</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              onSource(t.id);
              setError(null);
            }}
            aria-pressed={source === t.id}
            className={`h-8 rounded-full px-3 text-sm font-medium ${
              source === t.id ? "bg-ink text-white" : "border border-line bg-surface hover:bg-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {source === "link" && <LinkSource onPick={onPick} setError={setError} />}
        {source === "search" && <SearchSource onPick={onPick} allowed={allowed} maker={maker} />}
        {source === "catalog" && (
          <CatalogSource shards={shards} onPick={onPick} allowed={allowed} maker={maker} />
        )}
      </div>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}

function LinkSource({
  onPick,
  setError,
}: {
  onPick: (art: SlotArt) => void;
  setError: (e: string | null) => void;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!url.trim()) {
          setError("Paste a link to a design on displate.com.");
          return;
        }
        setBusy(true);
        setError(null);
        const res = await resolveDisplateLink(url.trim());
        setBusy(false);
        if (res.design) {
          setUrl("");
          onPick({ kind: "design", design: res.design });
        } else {
          setError(res.error ?? "Couldn't look up that link.");
        }
      }}
    >
      <input
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setError(null);
        }}
        placeholder="https://displate.com/displate/5756011"
        inputMode="url"
        autoFocus
        className={`${field} h-10 min-w-0 flex-1`}
      />
      <button
        type="submit"
        disabled={busy}
        className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Looking up…" : "Add"}
      </button>
      <p className="w-full text-xs text-muted">
        Open the design on Displate and copy its address. We keep its name, artist and a link to
        the image on Displate.
      </p>
    </form>
  );
}

function SearchSource({
  onPick,
  allowed,
  maker,
}: {
  onPick: (art: SlotArt) => void;
  allowed: (art: SlotArt) => boolean;
  maker: Maker | null;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<DesignRef[] | null>(null);
  const makerKind = maker?.kind ?? null;
  const makerKey = maker?.key ?? null;
  const browsing = q.trim().length < 2;
  useEffect(() => {
    // With a brand or artist set, list all of theirs before anything is typed.
    if (browsing && !makerKey) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const r = await searchDesigns(q, makerKind && makerKey ? { kind: makerKind, key: makerKey } : null);
        if (!cancelled) setResults(r);
      } catch {
        if (!cancelled) setResults([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, browsing, makerKind, makerKey]);
  // Only designs that fit this idea's brand or artist.
  const shown =
    (browsing && !maker) || !results
      ? null
      : results.filter((d) => allowed({ kind: "design", design: d }));
  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={maker ? `Search ${maker.name} designs` : "Search by design or artist"}
        autoFocus
        className={`${field} h-10`}
      />
      {maker && browsing && shown && shown.length > 0 && (
        <p className="mt-3 text-xs text-muted">
          Everything from {maker.name} that collectors have added. Type to narrow it down.
        </p>
      )}
      {shown && shown.length === 0 && (
        <p className="mt-3 text-sm text-muted">
          {maker && browsing
            ? `Nobody has added other ${maker.name} designs yet. Paste a Displate link instead.`
            : "No matching designs from this brand or artist. Paste its Displate link instead."}
        </p>
      )}
      {shown && shown.length > 0 && (
        <PickGrid
          items={shown.map((d) => ({
            key: `d${d.id}`,
            name: d.name,
            credit: d.artist_name ?? d.artist_nick ?? "",
            image: d.image_url,
            art: { kind: "design", design: d } as SlotArt,
          }))}
          onPick={onPick}
        />
      )}
    </div>
  );
}

function CatalogSource({
  shards,
  onPick,
  allowed,
  maker,
}: {
  shards: CatalogShard[];
  onPick: (art: SlotArt) => void;
  allowed: (art: SlotArt) => boolean;
  maker: Maker | null;
}) {
  const [q, setQ] = useState("");
  const browsing = q.trim().length < 2;
  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    // With a brand or artist set, list all of theirs before anything is typed.
    if (term.length < 2 && !maker) return [];
    const seen = new Set<number>();
    const out: CatalogShard[] = [];
    for (const s of shards) {
      if (seen.has(s.design_id) || !s.image_url) continue;
      const hay = `${s.display_name} ${s.creator} ${s.set_name} ${s.artist ?? ""}`.toLowerCase();
      if (term.length >= 2 && !hay.includes(term)) continue;
      if (!allowed({ kind: "shard", shard: s })) continue;
      seen.add(s.design_id);
      out.push(s);
      if (out.length === 48) break;
    }
    return out;
  }, [q, shards, allowed, maker]);
  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={maker ? `Search ${maker.name} shards` : "Search shards by name, brand or set"}
        autoFocus
        className={`${field} h-10`}
      />
      {(!browsing || maker) && matches.length === 0 && (
        <p className="mt-3 text-sm text-muted">
          {browsing && maker ? `The catalog has no ${maker.name} shards.` : "No shards from this brand or artist match."}
        </p>
      )}
      {matches.length > 0 && (
        <PickGrid
          items={matches.map((s) => ({
            key: `s${s.shard_id}`,
            name: s.display_name,
            credit: s.creator,
            image: s.image_url,
            art: { kind: "shard", shard: s } as SlotArt,
          }))}
          onPick={onPick}
        />
      )}
    </div>
  );
}

function PickGrid({
  items,
  onPick,
}: {
  items: { key: string; name: string; credit: string; image: string | null; art: SlotArt }[];
  onPick: (art: SlotArt) => void;
}) {
  return (
    <ul className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-8">
      {items.map((it) => (
        <li key={it.key} className="min-w-0">
          <button type="button" onClick={() => onPick(it.art)} className="group block w-full text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displateImage(it.image, 200) ?? ""}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="aspect-[5/7] w-full rounded-lg bg-line object-cover ring-accent transition group-hover:ring-2"
            />
            <span className="mt-1 block truncate text-xs font-medium">{it.name}</span>
            <span className="block truncate text-[11px] text-muted">{it.credit}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
