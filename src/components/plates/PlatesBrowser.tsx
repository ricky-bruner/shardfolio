"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Chip } from "@/components/CatalogBrowser";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { CHIPS_FROM_SM, PhoneSelect, SELECT } from "@/components/Filters";
import { BandStat, PageBand } from "@/components/PageBand";
import { useAuth } from "@/lib/auth";
import type { CatalogShard } from "@/lib/catalog";
import {
  loadPlateCards,
  PLATE_SIZES,
  PLATE_TAGS,
  type PlateCard,
  type PlateSet,
  type PlateSize,
  type PlateTag,
} from "@/lib/plates";
import { PlateTile } from "./PlateTile";

type Sort = "top" | "new";
type View = "community" | "mine";

/** The Backing plates gallery: filters, sort, and yours or everyone's. */
export function PlatesBrowser({ sets, shards }: { sets: PlateSet[]; shards: CatalogShard[] }) {
  const { ready, user } = useAuth();
  const params = useSearchParams();
  const fromLink = sets.find((s) => s.slug === params.get("set")) ?? null;

  const [cards, setCards] = useState<PlateCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("community");
  const [sort, setSort] = useState<Sort>("top");
  const [brand, setBrand] = useState<string>(fromLink?.creator ?? "");
  const [setId, setSetId] = useState<number | null>(fromLink?.id ?? null);
  const [tag, setTag] = useState<PlateTag | null>(null);
  const [size, setSize] = useState<PlateSize | null>(null);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    loadPlateCards()
      .then((c) => {
        if (!live) return;
        setCards(c);
        setError(null);
      })
      .catch(() => live && setError("Couldn’t load backing plates. Try refreshing the page."));
    return () => {
      live = false;
    };
  }, [ready, user?.id]);

  const shardMap = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const setsById = useMemo(() => new Map(sets.map((s) => [s.id, s])), [sets]);
  const brands = useMemo(() => [...new Set(sets.map((s) => s.creator))], [sets]);
  const brandSets = useMemo(() => sets.filter((s) => !brand || s.creator === brand), [sets, brand]);

  const community = useMemo(() => (cards ?? []).filter((c) => !c.hidden), [cards]);
  const mine = useMemo(() => (cards ?? []).filter((c) => c.is_mine), [cards]);
  const showing: View = user ? view : "community";

  const shown = useMemo(() => {
    const list = (showing === "mine" ? mine : community).filter(
      (c) =>
        (!setId || c.set_ids.includes(setId)) &&
        (!brand || c.set_ids.some((id) => setsById.get(id)?.creator === brand)) &&
        (!tag || c.tags.includes(tag)) &&
        (!size || c.size === size),
    );
    return [...list].sort((a, b) =>
      sort === "top"
        ? b.like_count - a.like_count || b.created_at.localeCompare(a.created_at)
        : b.created_at.localeCompare(a.created_at),
    );
  }, [showing, mine, community, setId, brand, tag, size, sort, setsById]);

  const filtered = !!(setId || brand || tag || size);
  const clear = () => {
    setBrand("");
    setSetId(null);
    setTag(null);
    setSize(null);
  };

  return (
    <>
      <PageBand className="flex flex-wrap items-end justify-between gap-5 py-6 sm:gap-8 sm:py-10 md:py-14">
        <div className="min-w-0 max-md:w-full">
          <CommunityTabs active="plates" />
          <h1 className="font-display mt-6 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
            Backing plates
          </h1>
          <p className="mt-3 max-w-xl text-white/60">
            Displates that make great backdrops for your shards, suggested by collectors.
            <span className="max-sm:hidden"> Find one for your set, or share the one on your wall.</span>
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-4 sm:mt-7 sm:gap-x-8">
            <BandStat value={cards ? community.length : "–"} label="Plates" />
            <BandStat value={cards ? new Set(community.flatMap((c) => c.set_ids)).size : "–"} label="Sets covered" />
          </dl>
        </div>
        <Link
          href={user ? "/plates/add/" : "/signin/"}
          className="inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
        >
          {user ? "Suggest a backing plate" : "Sign in to suggest a plate"}
        </Link>
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-5 pb-12 sm:px-6 sm:pt-10">
        {error && <p className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {user ? (
            <div className="flex gap-1 rounded-full border border-line bg-surface p-1" role="group" aria-label="Whose plates">
              {(
                [
                  ["community", "Community", community.length],
                  ["mine", "Your plates", mine.length],
                ] as const
              ).map(([key, label, n]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setView(key)}
                  aria-pressed={showing === key}
                  className={`flex h-10 items-center gap-2 rounded-full px-5 font-display text-base font-bold tracking-tight transition-colors ${
                    showing === key ? "bg-ink text-white" : "text-ink hover:bg-paper"
                  }`}
                >
                  {label}
                  {cards && (
                    <span className={`text-sm font-semibold ${showing === key ? "text-white/60" : "text-muted"}`}>{n}</span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <h2 className="font-display text-2xl font-bold tracking-tight">Community plates</h2>
          )}
          <div className={`${CHIPS_FROM_SM} gap-1 rounded-full border border-line bg-surface p-1`}>
            <Chip active={sort === "top"} onClick={() => setSort("top")}>
              Most liked
            </Chip>
            <Chip active={sort === "new"} onClick={() => setSort("new")}>
              Newest
            </Chip>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <select
            aria-label="Brand"
            value={brand}
            onChange={(e) => {
              setBrand(e.target.value);
              setSetId(null);
            }}
            className={SELECT}
          >
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <select
            aria-label="Set"
            value={setId ?? ""}
            onChange={(e) => setSetId(e.target.value ? Number(e.target.value) : null)}
            className={SELECT}
          >
            <option value="">All sets</option>
            {brandSets.map((s) => (
              <option key={s.id} value={s.id}>
                {brand ? s.name : `${s.creator} · ${s.name}`}
              </option>
            ))}
          </select>
          <PhoneSelect
            label="Sort plates"
            value={sort}
            onChange={setSort}
            options={[
              { value: "top", label: "Most liked" },
              { value: "new", label: "Newest" },
            ]}
          />
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]">
            <Chip active={size === null} onClick={() => setSize(null)}>
              Any size
            </Chip>
            {(Object.keys(PLATE_SIZES) as PlateSize[]).map((s) => (
              <Chip key={s} active={size === s} onClick={() => setSize(size === s ? null : s)}>
                {s}
              </Chip>
            ))}
          </div>
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]">
            <Chip active={tag === null} onClick={() => setTag(null)}>
              Any style
            </Chip>
            {PLATE_TAGS.map((t) => (
              <Chip key={t.key} active={tag === t.key} onClick={() => setTag(tag === t.key ? null : t.key)}>
                {t.label}
              </Chip>
            ))}
          </div>
          {filtered && (
            <button type="button" onClick={clear} className="text-sm font-medium text-accent hover:underline">
              Clear filters
            </button>
          )}
        </div>

        {!cards && !error && <p className="py-16 text-center text-muted">Loading backing plates…</p>}
        {cards && shown.length === 0 && (
          <div className="py-16 text-center">
            <p className="font-medium">
              {showing === "mine"
                ? filtered
                  ? "None of your plates match these filters."
                  : "You haven’t suggested a backing plate yet."
                : filtered
                  ? "No backing plates match these filters yet."
                  : "No backing plates yet."}
            </p>
            {user ? (
              <Link href="/plates/add/" className="mt-2 inline-block text-sm font-medium text-accent hover:underline">
                Suggest one
              </Link>
            ) : (
              <p className="mt-1 text-sm text-muted">Sign in to suggest the first.</p>
            )}
          </div>
        )}
        {cards && shown.length > 0 && (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {shown.map((c) => (
              <PlateTile key={c.id} plate={c} shards={shardMap} showStatus={showing === "mine"} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
