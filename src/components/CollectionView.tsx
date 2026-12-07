"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { type ShowcaseStyle, useAuth } from "@/lib/auth";
import type { CatalogSet, CatalogShard } from "@/lib/catalog";
import { byFavoriteRank, useCollection } from "@/lib/collection";
import { progressLabel, setProgress } from "@/lib/progress";
import { supabase } from "@/lib/supabase";
import { FavoritesTab, SHOWCASE_SIZE } from "./FavoritesTab";
import { BandStat, PageBand } from "./PageBand";
import { centerFirst, pickFeatured, ShardFan, ShardStacks } from "./ShardFan";
import { ShardArt, ShardTile } from "./ShardTile";
import { Avatar } from "./UserMenu";

type Tab = "owned" | "sets" | "favorites" | "wishlist" | "duplicates";

const RARITY_ORDER: Record<string, number> = { U: 0, R: 1, C: 2 };

/** A repeatable shuffle key: the same shard and seed always rank the same. */
function shuffleRank(id: number, seed: number) {
  let h = (id ^ seed) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function CollectionView({ sets }: { sets: CatalogSet[] }) {
  const { ready, user, profile, refreshProfile } = useAuth();
  const { loaded, get, holdings, error } = useCollection();
  const [tab, setTab] = useState<Tab>("owned");

  const allShards = useMemo(() => sets.flatMap((s) => s.shards), [sets]);

  const stats = useMemo(() => {
    let total = 0;
    let unique = 0;
    let spares = 0;
    let wish = 0;
    const byRarity = { C: 0, R: 0, U: 0 } as Record<string, number>;
    for (const s of allShards) {
      const h = get(s.shard_id);
      if (h.qty_owned > 0) {
        unique++;
        total += h.qty_owned;
        spares += h.qty_owned - 1;
        byRarity[s.rarity_code] = (byRarity[s.rarity_code] ?? 0) + 1;
      }
      if (h.on_wishlist) wish++;
    }
    const complete = sets.filter((set) => setProgress(set, get).complete).length;
    return { total, unique, spares, wish, byRarity, complete };
  }, [allShards, sets, get]);

  // New random pick on each visit, but steady while you click around.
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const showcase = useMemo(() => {
    const usable = allShards.filter((s) => s.image_url && s.image_status !== "broken");
    // In priority order; each layout decides where #1, #2… go.
    // The user's first favorites come first.
    const favorites = usable
      .filter((s) => get(s.shard_id).is_favorite)
      .sort((a, b) => byFavoriteRank(get(a.shard_id), get(b.shard_id)));
    if (favorites.length) {
      return { shards: favorites.slice(0, SHOWCASE_SIZE), favorites: true };
    }
    // Otherwise a random pick from what they own, rarest first.
    const picked = usable
      .filter((s) => get(s.shard_id).qty_owned > 0)
      .sort(
        (a, b) =>
          (RARITY_ORDER[a.rarity_code] ?? 3) - (RARITY_ORDER[b.rarity_code] ?? 3) ||
          shuffleRank(a.shard_id, seed) - shuffleRank(b.shard_id, seed),
      )
      .slice(0, SHOWCASE_SIZE);
    return { shards: picked, favorites: false };
  }, [allShards, get, seed]);

  // Shown straight away when changed; saved to the profile in the background.
  const [styleChoice, setStyleChoice] = useState<ShowcaseStyle | null>(null);
  const showcaseStyle = styleChoice ?? profile?.showcase_style ?? "fan";
  async function chooseStyle(next: ShowcaseStyle) {
    if (!user || next === showcaseStyle) return;
    setStyleChoice(next);
    const { error: err } = await supabase
      .from("profiles")
      .update({ showcase_style: next })
      .eq("id", user.id);
    if (err) setStyleChoice(null);
    else await refreshProfile();
  }

  if (!ready || (user && !loaded)) {
    return (
      <PageBand className="py-16">
        <p className="text-white/60">Loading your collection…</p>
      </PageBand>
    );
  }

  if (!user) {
    return (
      <PageBand className="grid items-center gap-10 py-14 md:grid-cols-[1.1fr_1fr] md:py-20">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">
            My Collection
          </p>
          <h1 className="font-display mt-4 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
            Every shard you own,
            <br />
            every set you&apos;re chasing.
          </h1>
          <p className="mt-5 max-w-md text-white/70">
            Sign in to mark the shards you own, keep a wishlist, count your
            duplicates and track your progress on every set.
          </p>
          <Link
            href="/signin/"
            className="mt-8 inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
          >
            Sign in to start
          </Link>
        </div>
        <ShardFan
          shards={pickFeatured(allShards, 3, true)}
          className="mx-auto hidden h-72 w-full max-w-sm sm:block"
          cardClass="w-32 md:w-40"
        />
      </PageBand>
    );
  }

  const name = profile?.username ?? user.email ?? "You";
  // Favorites come first in every list, in the user's order; the rest keep
  // catalog order (sort is stable).
  const favoritesFirst = (list: CatalogShard[]) =>
    [...list].sort((a, b) => byFavoriteRank(get(a.shard_id), get(b.shard_id)));
  const owned = favoritesFirst(allShards.filter((s) => get(s.shard_id).qty_owned > 0));
  const favorites = favoritesFirst(allShards.filter((s) => get(s.shard_id).is_favorite));
  const wishlist = favoritesFirst(allShards.filter((s) => get(s.shard_id).on_wishlist));
  const duplicates = favoritesFirst(allShards.filter((s) => get(s.shard_id).qty_owned > 1));

  const pct = allShards.length ? Math.round((stats.unique / allShards.length) * 100) : 0;

  return (
    <>
      <PageBand className="grid items-center gap-10 py-10 md:py-14 xl:grid-cols-[minmax(0,1fr)_36rem]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <span className="rounded-full p-1 ring-2 ring-white/20">
              <Avatar name={name} size={84} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">
                My Collection
              </p>
              <h1 className="font-display mt-1 truncate text-4xl font-extrabold tracking-tight sm:text-5xl">
                {profile?.display_name || (profile?.username ? `@${profile.username}` : name)}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/60">
                {profile?.display_name && profile.username && <span>@{profile.username}</span>}
                {!profile?.username && (
                  <Link href="/welcome/" className="font-medium text-[#c7b4ff] hover:underline">
                    Choose a username →
                  </Link>
                )}
                {profile && (
                  <Link
                    href="/account/"
                    className="rounded-full border border-white/20 px-2.5 py-0.5 text-xs font-medium text-white/80 hover:bg-white/10"
                    title="Change who can see your collection"
                  >
                    {profile.is_public ? "Public collection" : "Private collection"}
                  </Link>
                )}
              </p>
            </div>
          </div>

          <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-5">
            <BandStat value={stats.unique} of={allShards.length} label="Shards owned" />
            <BandStat value={stats.complete} of={sets.length} label="Sets complete" />
            <BandStat value={stats.byRarity.U} label="Ultra-Rares" />
            <BandStat value={stats.byRarity.R} label="Rares" />
            <BandStat value={stats.byRarity.C} label="Commons" />
            <BandStat value={stats.spares} label="Duplicates" />
            <BandStat value={stats.wish} label="Wishlist" />
          </dl>

          <div className="mt-8 max-w-xl">
            <div className="flex justify-between text-xs font-medium uppercase tracking-[0.14em] text-white/50">
              <span>Catalog progress</span>
              <span className="tabular-nums">{pct}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#9fdcff] via-[#c7b4ff] to-[#ffd98a]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        {showcase.shards.length > 0 && (
          <div className="hidden sm:block">
            {showcaseStyle === "stacked" ? (
              <ShardStacks
                shards={showcase.shards}
                className="mx-auto h-80 w-full max-w-[36rem] md:h-96 xl:h-[26rem]"
                cardClass="w-32 md:w-36 xl:w-40"
              />
            ) : (
              <ShardFan
                shards={centerFirst(showcase.shards)}
                className="mx-auto h-80 w-full max-w-[36rem] md:h-96 xl:h-[26rem]"
                cardClass="w-32 md:w-40 xl:w-44"
              />
            )}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/45">
                {showcase.favorites ? "Your favorites" : "From your collection · tap ♥ to pick favorites"}
              </p>
              {profile && (
                <div
                  role="group"
                  aria-label="Showcase layout"
                  className="inline-flex rounded-full border border-white/15 p-0.5 text-xs font-medium"
                >
                  {(["fan", "stacked"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={showcaseStyle === v}
                      onClick={() => chooseStyle(v)}
                      className={`rounded-full px-3 py-1 ${
                        showcaseStyle === v ? "bg-white text-ink" : "text-white/70 hover:text-white"
                      }`}
                    >
                      {v === "fan" ? "Fan" : "Stacked"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </PageBand>

      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        <div className="sticky top-14 z-10 -mx-4 border-b border-line bg-paper/92 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-0.5 [scrollbar-width:none]">
            <TabButton active={tab === "owned"} onClick={() => setTab("owned")} count={owned.length}>
              Owned
            </TabButton>
            <TabButton active={tab === "sets"} onClick={() => setTab("sets")}>
              Sets
            </TabButton>
            <TabButton active={tab === "favorites"} onClick={() => setTab("favorites")} count={favorites.length}>
              Favorites
            </TabButton>
            <TabButton active={tab === "wishlist"} onClick={() => setTab("wishlist")} count={wishlist.length}>
              Wishlist
            </TabButton>
            <TabButton active={tab === "duplicates"} onClick={() => setTab("duplicates")} count={duplicates.length}>
              Duplicates
            </TabButton>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="mt-8">
          {tab === "owned" && (
            <ShardGrid
              shards={owned}
              empty={
                <>
                  You haven&apos;t marked any shards yet. Open the{" "}
                  <Link href="/" className="font-medium text-accent hover:underline">
                    catalog
                  </Link>{" "}
                  and press <strong>+ Own</strong> on the ones you have.
                </>
              }
            />
          )}
          {tab === "favorites" && <FavoritesTab shards={favorites} />}
          {tab === "wishlist" && (
            <ShardGrid
              shards={wishlist}
              empty="Your wishlist is empty. Tap the list button on any shard to add it."
            />
          )}
          {tab === "duplicates" && (
            <ShardGrid
              shards={duplicates}
              empty="No duplicates yet. Use + on an owned shard to record extra copies."
            />
          )}
          {tab === "sets" && <SetList sets={sets} hasAny={holdings.size > 0} />}
        </div>
      </section>
    </>
  );
}

function ShardGrid({ shards, empty }: { shards: CatalogShard[]; empty: React.ReactNode }) {
  if (shards.length === 0) {
    return <p className="py-16 text-center text-muted">{empty}</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {shards.map((s) => (
        <ShardTile key={s.shard_id} shard={s} />
      ))}
    </div>
  );
}

function SetList({ sets, hasAny }: { sets: CatalogSet[]; hasAny: boolean }) {
  const { get } = useCollection();
  const [showAll, setShowAll] = useState(false);

  const rows = sets
    .map((set) => ({ set, p: setProgress(set, get) }))
    .sort((a, b) => b.p.owned / b.p.total - a.p.owned / a.p.total);
  const started = rows.filter((r) => r.p.owned > 0);
  const shown = showAll || !hasAny ? rows : started;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between text-sm text-muted">
        <span>
          {started.length} of {sets.length} sets started
        </span>
        {hasAny && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="font-medium text-accent hover:underline"
          >
            {showAll ? "Only sets I've started" : "Show all sets"}
          </button>
        )}
      </div>
      <ul className="space-y-4">
        {shown.map(({ set, p }) => {
          const pct = Math.round((p.owned / p.total) * 100);
          return (
            <li key={set.slug} className="rounded-2xl border border-line bg-surface p-5 shadow-[0_6px_18px_-14px_rgb(23_21_28/0.35)]">
              <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                    {set.creator}
                  </p>
                  <Link
                    href={`/sets/${set.slug}/`}
                    className="font-display text-xl font-bold tracking-tight hover:text-accent"
                  >
                    {set.name}
                  </Link>
                </div>
                <span className="mb-0.5 text-xs text-muted">{set.dropType}</span>
                <span className={`mb-0.5 ml-auto text-sm font-semibold ${p.complete ? "text-emerald-700" : ""}`}>
                  {p.complete && !p.best ? "Complete ✓" : progressLabel(p)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                <div
                  className={`h-full rounded-full ${p.complete ? "bg-emerald-500" : "bg-accent"}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              {p.tiers.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {p.tiers.map((t) => (
                    <div key={t.code}>
                      <p className="flex items-center gap-2 text-xs font-medium text-muted">
                        <span className="rarity-tag !static !shadow-none" data-rarity={t.code}>
                          {t.label}
                        </span>
                        <span className={`tabular-nums ${t.complete ? "font-semibold text-emerald-700" : ""}`}>
                          {t.complete ? "Complete ✓" : `${t.owned}/${t.total}`}
                        </span>
                      </p>
                      <Thumbs shards={t.shards} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-4">
                  <Thumbs shards={set.shards} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A strip of mini plates; ones you don't own are greyed out. */
function Thumbs({ shards }: { shards: CatalogShard[] }) {
  const { get } = useCollection();
  return (
    <div className="flex gap-2 overflow-x-auto pt-1 pb-2">
      {shards.map((s) => {
        const have = get(s.shard_id).qty_owned > 0;
        return (
          <div
            key={s.shard_id}
            className={`w-14 shrink-0 ${have ? "" : "opacity-35 grayscale"}`}
            title={`${s.display_name} (${s.rarity})${have ? "" : " · missing"}`}
          >
            <ShardArt shard={s} width={120} />
          </div>
        );
      })}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
        active ? "bg-ink text-white" : "text-ink hover:bg-paper"
      }`}
    >
      {children}
      {count !== undefined && (
        <span className={`ml-1.5 rounded-full px-1.5 text-xs tabular-nums ${active ? "bg-white/20 text-white" : "bg-paper text-muted"}`}>
          {count}
        </span>
      )}
    </button>
  );
}
