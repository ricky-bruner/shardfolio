"use client";

import { AchievementsPanel } from "./AchievementsPanel";
import { useAchievements } from "@/lib/useAchievements";
import Link from "next/link";
import { BulkOffersButton } from "./market/BulkOffers";
import { GettingStarted } from "./guides/GettingStarted";
import { Tip } from "./guides/Tip";
import { WriteListingButton } from "./market/ListingHelper";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { type ShowcaseStyle, useAuth } from "@/lib/auth";
import { onlyMisprints, unreleased, type CatalogSet, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { byFavoriteRank, type Holding, useCollection } from "@/lib/collection";
import { collectionStats, pickShowcase } from "@/lib/collectionStats";
import { collectorHref } from "@/lib/collector";
import { ago, loadEbayRanges } from "@/lib/ebay";
import { collectionWorth, formatUsd, useShardValues } from "@/lib/market";
import { useMyEditions } from "@/lib/myEditions";
import { type RarityTier, setProgress } from "@/lib/progress";
import { supabase } from "@/lib/supabase";
import { Chip } from "./CatalogBrowser";
import { CHIPS_FROM_SM, PhoneSelect } from "./Filters";
import { CollectorCardEditor } from "./CollectorCardEditor";
import { PageEditor } from "./PageEditor";
import { accentVars, pageBackgroundCss } from "@/lib/pageStyle";
import { FavoritesTab } from "./FavoritesTab";
import { MisprintTile } from "./Misprints";
import { BandStat, PageBand } from "./PageBand";
import { pickFeatured, ShardFan } from "./ShardFan";
import { Showcase, SHOWCASE_STYLES } from "./Showcase";
import { ShardArt, ShardTile } from "./ShardTile";
import { Avatar } from "./UserMenu";

type Tab = "owned" | "sets" | "favorites" | "wishlist" | "duplicates" | "misprints" | "achievements" | "card" | "page";

/** The shards side of My Collection. `switcher` leads to the other side. */
export function CollectionView({ sets, switcher }: { sets: CatalogSet[]; switcher?: React.ReactNode }) {
  const { ready, user, profile, refreshProfile } = useAuth();
  const { loaded, get, holdings, misprintQty, ownedMisprints, error } = useCollection();
  const { copies: myCopies } = useMyEditions();
  const [tab, setTab] = useState<Tab>("owned");
  // "Offer your duplicates" opened straight from a link (/collection/#offer).
  const [offerNow, setOfferNow] = useState(false);
  // A link can open a tab directly, e.g. /collection/#duplicates.
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (h === "offer") {
        setTab("duplicates");
        setOfferNow(true);
        // Once is enough: a reload or Back shouldn't pop it open again.
        history.replaceState(null, "", "#duplicates");
      } else if (["owned", "sets", "favorites", "wishlist", "duplicates", "misprints", "achievements", "card", "page"].includes(h)) {
        setTab(h as Tab);
      }
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  // Wishlist and Duplicates: one grid, or split up by set. Shared, so the
  // choice carries over between the two tabs.
  const [listView, setListView] = useState<ListView>("all");
  // eBay asking prices under owned shards: off until asked for.
  const [ownedEbay, setOwnedEbay] = useState(false);

  const allShards = useMemo(() => sets.flatMap((s) => s.shards), [sets]);
  // Totals, progress and the Sets tab only count what's actually out;
  // teased / announced shards can still be wishlisted and favorited. A shard
  // sold on its own isn't a set.
  const releasedSets = useMemo(() => sets.filter((s) => !s.unreleased && !s.single), [sets]);
  const releasedShards = useMemo(() => allShards.filter((s) => !unreleased(s)), [allShards]);

  const stats = useMemo(() => collectionStats(allShards, releasedSets, get), [allShards, releasedSets, get]);
  // For achievements: prototypes aren't misprints.
  const ownedMisprintCount = useMemo(
    () => allShards.flatMap((s) => onlyMisprints(s.misprints)).filter((m) => ownedMisprints.has(m.id)).length,
    [allShards, ownedMisprints],
  );
  const values = useShardValues();
  const achievementProfile = useMemo(
    () =>
      profile
        ? { createdAt: profile.created_at, bio: profile.bio, cardStyle: profile.card_style, isPublic: profile.is_public }
        : null,
    [profile],
  );
  const achievements = useAchievements({
    userId: user?.id ?? null,
    username: profile?.username ?? null,
    own: true,
    shards: allShards,
    sets,
    holdings: loaded ? holdings : null,
    misprints: ownedMisprintCount,
    profile: achievementProfile,
  });
  const worth = useMemo(
    () => (values ? collectionWorth(holdings, values) : null),
    [holdings, values],
  );

  // New random pick on each visit, but steady while you click around.
  // In priority order; each layout decides where #1, #2… go.
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const showcase = useMemo(() => pickShowcase(allShards, get, seed), [allShards, get, seed]);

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
      <PageBand className="py-10 sm:py-16">
        <p className="text-white/60">Loading your collection…</p>
      </PageBand>
    );
  }

  if (!user) {
    return (
      <PageBand className="grid items-center gap-8 py-8 sm:gap-10 sm:py-14 md:grid-cols-[1.1fr_1fr] md:py-20">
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
            Sign in to mark the shards and Limited Editions you own, keep a wishlist, count your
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
          shards={pickFeatured(releasedShards, 3, true)}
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
  const offeredCount = allShards.filter((s) => get(s.shard_id).offer).length;
  const editionOffers = myCopies.filter((c) => c.offer).length;
  // Owned misprints and prototypes, in catalog order. Separate from set progress.
  const misprints = allShards.flatMap((s) =>
    s.misprints.filter((m) => misprintQty(m.id) > 0).map((m) => ({ m, s })),
  );

  const pct = releasedShards.length ? Math.round((stats.unique / releasedShards.length) * 100) : 0;

  return (
    // Your page look (header and accent) shows here too; which tabs
    // visitors see only applies to your public page.
    <div style={accentVars(profile?.page_accent)}>
      <PageBand
        background={pageBackgroundCss(profile?.page_background)}
        className="grid items-center gap-6 py-6 sm:gap-10 sm:py-10 md:py-14 xl:grid-cols-[minmax(0,1fr)_36rem]"
      >
        <div className="min-w-0">
          {switcher}
          <div className="flex items-center gap-x-4 gap-y-4 sm:flex-wrap sm:gap-x-6">
            <span className="avatar-phone rounded-full p-0.5 ring-2 ring-white/20 sm:p-1">
              <Avatar name={name} size={84} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--band-accent)]">
                My Collection
              </p>
              <h1 className="font-display mt-1 truncate text-3xl font-extrabold tracking-tight sm:text-5xl">
                {profile?.display_name || (profile?.username ? `@${profile.username}` : name)}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/60">
                {profile?.display_name && profile.username && <span>@{profile.username}</span>}
                {!profile?.username && (
                  <Link href="/welcome/" className="font-medium text-[var(--band-accent)] hover:underline">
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
                {profile?.is_public && profile.username && (
                  <Link href={collectorHref(profile.username)} className="font-medium text-[var(--band-accent)] hover:underline">
                    See your public page →
                  </Link>
                )}
              </p>
            </div>
          </div>

          <dl className="stats-phone mt-5 flex flex-wrap gap-x-10 gap-y-5 sm:mt-8">
            <BandStat value={stats.unique} of={releasedShards.length} label="Shards owned" short="Owned" />
            <BandStat value={stats.complete} of={releasedSets.length} label="Sets complete" short="Sets done" />
            <BandStat value={stats.byRarity.U} label="Ultra-Rares" short="Ultras" />
            <BandStat value={stats.byRarity.R} label="Rares" />
            <BandStat value={stats.byRarity.C} label="Commons" />
            <BandStat value={stats.spares} label="Duplicates" short="Dupes" />
            {worth && worth.value > 0 && <BandStat value={formatUsd(worth.value)} label="Est. value" short="Value" />}
            <BandStat value={stats.wish} label="Wishlist" />
          </dl>

          <div className="mt-5 max-w-xl sm:mt-8">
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
          <div className="showcase-phone order-first sm:order-none">
            <Showcase shards={showcase.shards} style={showcaseStyle} seed={seed} />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/45">
                {showcase.favorites ? "Your favorites" : "From your collection · tap ♥ to pick favorites"}
              </p>
              {profile && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-white/60">
                  Layout
                  <select
                    value={showcaseStyle}
                    onChange={(e) => chooseStyle(e.target.value as ShowcaseStyle)}
                    className="select-pill select-pill-light h-8 rounded-full border border-white/20 bg-white/10 pl-3.5 text-xs font-semibold text-white outline-none hover:bg-white/15 focus:border-white/50 [&>option]:text-ink"
                  >
                    {SHOWCASE_STYLES.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {showcaseStyle === "chaos" && (
                <button
                  type="button"
                  onClick={() => setSeed((n) => (n + 1) % 2 ** 31)}
                  className="h-8 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/15"
                >
                  Throw again
                </button>
              )}
            </div>
          </div>
        )}
      </PageBand>

      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        <GettingStarted owned={owned.length + myCopies.length} offered={offeredCount + editionOffers} onTab={setTab} />
        <div className="z-10 -mx-4 flex border-b border-line bg-paper/92 px-4 py-3 backdrop-blur sm:sticky sm:top-14 sm:-mx-6 sm:block sm:px-6">
          <PhoneSelect
            label="Show"
            value={tab}
            onChange={setTab}
            options={[
              { value: "owned", label: `Owned (${owned.length})` },
              { value: "sets", label: "Sets" },
              { value: "favorites", label: `Favorites (${favorites.length})` },
              { value: "wishlist", label: `Wishlist (${wishlist.length})` },
              { value: "duplicates", label: `Duplicates (${duplicates.length})` },
              { value: "misprints", label: `Oddities (${misprints.length})` },
              ...(profile ? [{ value: "achievements" as const, label: `Achievements (${achievements.count})` }] : []),
              ...(profile ? [{ value: "card" as const, label: "Your card" }] : []),
              ...(profile ? [{ value: "page" as const, label: "Your page" }] : []),
            ]}
          />
          <div className={`${CHIPS_FROM_SM} max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-0.5 [scrollbar-width:none] sm:inline-flex`}>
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
            <TabButton active={tab === "misprints"} onClick={() => setTab("misprints")} count={misprints.length}>
              Oddities
            </TabButton>
            {profile && (
              <TabButton
                active={tab === "achievements"}
                onClick={() => setTab("achievements")}
                count={achievements.loading ? undefined : achievements.count}
              >
                Achievements
              </TabButton>
            )}
            {profile && (
              <TabButton active={tab === "card"} onClick={() => setTab("card")}>
                Your card
              </TabButton>
            )}
            {profile && (
              <TabButton active={tab === "page"} onClick={() => setTab("page")}>
                Your page
              </TabButton>
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="mt-5 sm:mt-8">
          {tab === "owned" && owned.length > 0 && (
            <div className="mb-4 flex justify-end">
              <Chip active={ownedEbay} onClick={() => setOwnedEbay(!ownedEbay)} ariaPressed>
                eBay prices
              </Chip>
            </div>
          )}
          {tab === "owned" && ownedEbay && <EbayNote shards={owned} />}
          {tab === "owned" && (
            <ShardGrid
              shards={owned}
              tile={ownedEbay ? EbayTile : undefined}
              empty={
                <>
                  You haven&apos;t marked any shards yet. Open{" "}
                  <Link href="/shards/" className="font-medium text-accent hover:underline">
                    Shards
                  </Link>{" "}
                  and press <strong>+ Own</strong> on the ones you have.
                </>
              }
            />
          )}
          {tab === "favorites" && <FavoritesTab shards={favorites} />}
          {tab === "wishlist" && (
            <ViewableShards
              shards={wishlist}
              sets={sets}
              view={listView}
              onView={setListView}
              empty="Your wishlist is empty. Tap the list button on any shard to add it."
            />
          )}
          {tab === "duplicates" && (duplicates.length > 0 || offeredCount > 0) && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
              <p className="text-sm text-muted">
                {offeredCount > 0
                  ? `You're offering ${offeredCount} ${offeredCount === 1 ? "shard" : "shards"} on the Marketplace.`
                  : "Put your spares up for trade or sale on the Marketplace, all at once."}
              </p>
              <span className="flex flex-wrap gap-2">
                <WriteListingButton />
                <BulkOffersButton shards={allShards} openNow={offerNow} />
              </span>
            </div>
          )}
          {tab === "duplicates" && (
            <DuplicatesGrid shards={duplicates} sets={sets} view={listView} onView={setListView} />
          )}
          {tab === "achievements" && <AchievementsPanel view={achievements} own />}
          {tab === "card" && (
            <>
              <Tip id="tip-your-card" title="Your card in Community" className="mb-6">
                This is how you appear in Community when your collection is public. It shows your top six favorites
                (pick them with the heart), in the layout and background you choose here.
              </Tip>
              <CollectorCardEditor allShards={allShards} get={get} stats={stats} />
            </>
          )}
          {tab === "page" && (
            <>
              <Tip id="tip-your-page" title="Your public page" className="mb-6">
                Style the page other collectors see: a header background, an accent colour, a title you&rsquo;ve earned
                with achievements, and which tabs visitors see and land on. Your own My Collection page takes on the same look.
              </Tip>
              <PageEditor earned={new Set(achievements.earned.keys())} />
            </>
          )}
          {tab === "sets" && <SetList sets={releasedSets} hasAny={holdings.size > 0} get={get} />}
          {tab === "misprints" &&
            (misprints.length ? (
              <div className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {misprints.map(({ m, s }) => (
                  <MisprintTile key={m.id} misprint={m} shard={s} showSet />
                ))}
              </div>
            ) : (
              <p className="py-16 text-center text-muted">
                No oddities yet. See the{" "}
                <Link href="/oddities/" className="font-medium text-accent hover:underline">
                  known misprints and prototypes
                </Link>{" "}
                and press <strong>I have this</strong> on any you own. They don&apos;t count toward
                your sets.
              </p>
            ))}
        </div>
      </section>
    </div>
  );
}

/** Draws one shard in a grid: the full tile, with own controls, by default. */
export type TileRenderer = (shard: CatalogShard) => React.ReactNode;

// --- eBay asking prices under tiles (Duplicates always, Owned on request) ------
//
// What each shard is listed for on eBay right now: buy-now listings of that
// shard alone, item price before shipping. Shown as eBay's asking prices,
// apart from Shardfolio's sales-based value, and loaded once per visit.

type EbayRanges = Awaited<ReturnType<typeof loadEbayRanges>>;
let ebayCache: { key: string; data: EbayRanges } | null = null;
let ebayLoading: { key: string; p: Promise<EbayRanges> } | null = null;
const ebayListeners = new Set<() => void>();

const subscribeEbay = (l: () => void) => {
  ebayListeners.add(l);
  return () => {
    ebayListeners.delete(l);
  };
};
const useEbayCache = () =>
  useSyncExternalStore(
    subscribeEbay,
    () => ebayCache,
    () => null,
  );
const covers = (key: string, ids: string[]) => {
  const have = new Set(key.split(","));
  return ids.every((id) => have.has(id));
};

function ensureEbay(key: string) {
  // A wider list already loaded (Owned) covers a narrower one (Duplicates).
  if (!key || (ebayCache && covers(ebayCache.key, key.split(","))) || ebayLoading?.key === key) return;
  const p = loadEbayRanges(key.split(",").map(Number));
  ebayLoading = { key, p };
  p.then((data) => {
    ebayCache = { key, data };
    ebayListeners.forEach((f) => f());
  }).catch(() => {
    ebayLoading = null;
  });
}

function useEbayRanges(shards: CatalogShard[]): EbayRanges | null {
  const ids = shards.map((s) => String(s.shard_id));
  const key = [...ids].sort((x, y) => Number(x) - Number(y)).join(",");
  const cache = useEbayCache();
  useEffect(() => ensureEbay(key), [key]);
  return cache && covers(cache.key, ids) ? cache.data : null;
}

/** The line above the grid saying what the prices under each shard are. */
function EbayNote({ shards }: { shards: CatalogShard[] }) {
  const data = useEbayRanges(shards);
  if (!data) return <p className="mb-4 text-xs text-muted">Loading eBay prices…</p>;
  if (!data.checked || data.ranges.size === 0)
    return <p className="mb-4 text-xs text-muted">None of these are listed on eBay to buy now at the moment.</p>;
  return (
    <p className="mb-4 text-xs text-muted">
      Under each shard: what it&rsquo;s listed for on eBay now, buy-now listings of that shard alone, before shipping.
      Asking prices, not sales. Checked {ago(data.checked)}.
    </p>
  );
}

function EbayPriceLine({ shardId }: { shardId: number }) {
  const r = useEbayCache()?.data.ranges.get(shardId);
  if (!r) return null;
  return (
    <p className="mt-1 text-xs text-muted tabular-nums" title={`${r.count} buy-now ${r.count === 1 ? "listing" : "listings"} on eBay`}>
      eBay {r.low === r.high ? formatUsd(r.low) : `${formatUsd(r.low)}–${formatUsd(r.high)}`}
    </p>
  );
}

const EbayTile: TileRenderer = (s) => (
  <>
    <ShardTile key={s.shard_id} shard={s} />
    <EbayPriceLine shardId={s.shard_id} />
  </>
);

/** Your duplicates, each with its eBay asking prices. */
function DuplicatesGrid({
  shards,
  sets,
  view,
  onView,
}: {
  shards: CatalogShard[];
  sets: CatalogSet[];
  view: ListView;
  onView: (v: ListView) => void;
}) {
  return (
    <>
      {shards.length > 0 && <EbayNote shards={shards} />}
      <ViewableShards
        shards={shards}
        sets={sets}
        view={view}
        onView={onView}
        empty="No duplicates yet. Use + on an owned shard to record extra copies."
        tile={EbayTile}
      />
    </>
  );
}

const defaultTile: TileRenderer = (s) => <ShardTile key={s.shard_id} shard={s} />;

export function ShardGrid({
  shards,
  empty,
  tile = defaultTile,
}: {
  shards: CatalogShard[];
  empty: React.ReactNode;
  tile?: TileRenderer;
}) {
  if (shards.length === 0) {
    return <p className="py-16 text-center text-muted">{empty}</p>;
  }
  return (
    <div className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {shards.map((s) => (
        <div key={s.shard_id} className="min-w-0">
          {tile(s)}
        </div>
      ))}
    </div>
  );
}

export type ListView = "all" | "sets";

/** A shard list with a choice of one grid (All) or a section per set. */
export function ViewableShards({
  shards,
  sets,
  view,
  onView,
  empty,
  tile,
}: {
  shards: CatalogShard[];
  sets: CatalogSet[];
  view: ListView;
  onView: (v: ListView) => void;
  empty: React.ReactNode;
  tile?: TileRenderer;
}) {
  if (shards.length === 0) return <ShardGrid shards={shards} empty={empty} tile={tile} />;
  const ids = new Set(shards.map((s) => s.shard_id));
  // Sets in catalog order; inside each, the set page's order.
  const groups = sets
    .map((set) => ({ set, shards: set.shards.filter((s) => ids.has(s.shard_id)) }))
    .filter((g) => g.shards.length > 0);
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {shards.length} shard{shards.length === 1 ? "" : "s"}
          {" · "}
          {groups.length} set{groups.length === 1 ? "" : "s"}
        </p>
        <div
          className="flex items-center gap-1 rounded-full border border-line bg-surface p-0.5"
          role="group"
          aria-label="View"
        >
          <Chip active={view === "all"} onClick={() => onView("all")} ariaPressed>
            All
          </Chip>
          <Chip active={view === "sets"} onClick={() => onView("sets")} ariaPressed>
            By set
          </Chip>
        </div>
      </div>
      {view === "all" ? (
        <ShardGrid shards={shards} empty={empty} tile={tile} />
      ) : (
        <div className="space-y-12">
          {groups.map(({ set, shards: list }) => (
            <section key={set.slug}>
              <div className="mb-4 flex flex-wrap items-end gap-x-3 gap-y-1 border-b border-line pb-2">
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
                <span className="mb-0.5 ml-auto text-sm text-muted tabular-nums">
                  {list.length} shard{list.length === 1 ? "" : "s"}
                </span>
              </div>
              <ShardGrid shards={list} empty={empty} tile={tile} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Set progress as pocket rows. `get` reads the collection being shown (yours
 * in My Collection, someone else's on their page); `self` picks the wording.
 */
export function SetList({
  sets,
  hasAny,
  get,
  self = true,
}: {
  sets: CatalogSet[];
  hasAny: boolean;
  get: (shardId: number) => Holding;
  self?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const [status, setStatus] = useState<"all" | "complete" | "incomplete">("all");
  const [dropType, setDropType] = useState<string>("all");

  const rows = sets
    .map((set) => ({ set, p: setProgress(set, get) }))
    .sort((a, b) => b.p.owned / b.p.total - a.p.owned / a.p.total);
  const started = rows.filter((r) => r.p.owned > 0 || r.p.tiers.some((t) => t.owned > 0));
  const complete = started.filter((r) => r.p.complete).length;
  // Drop types in catalog order (sets arrive sorted by drop type).
  const dropTypes = [...new Map(sets.map((s) => [s.dropTypeCode, s.dropType]))];
  const shown = (showAll || !hasAny ? rows : started).filter(
    ({ set, p }) =>
      (status === "all" || (status === "complete") === p.complete) &&
      (dropType === "all" || set.dropTypeCode === dropType),
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2 sm:gap-3">
        <PhoneSelect
          label="Set status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: "All sets" },
            { value: "complete", label: "Complete" },
            { value: "incomplete", label: "Incomplete" },
          ]}
        />
        <PhoneSelect
          label="Drop type"
          value={dropType}
          onChange={setDropType}
          options={[{ value: "all", label: "All drops" }, ...dropTypes.map(([code, name]) => ({ value: code, label: name }))]}
        />
        <div className={`${CHIPS_FROM_SM} max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-0.5 [scrollbar-width:none]`}>
          {(
            [
              ["all", "All sets"],
              ["complete", "Complete"],
              ["incomplete", "Incomplete"],
            ] as const
          ).map(([value, label]) => (
            <Chip key={value} active={status === value} onClick={() => setStatus(value)}>
              {label}
            </Chip>
          ))}
        </div>
        <div className={`${CHIPS_FROM_SM} max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-0.5 [scrollbar-width:none]`}>
          <Chip active={dropType === "all"} onClick={() => setDropType("all")}>
            All drops
          </Chip>
          {dropTypes.map(([code, name]) => (
            <Chip key={code} active={dropType === code} onClick={() => setDropType(code)}>
              {name}
            </Chip>
          ))}
        </div>
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          {started.length} of {sets.length} sets started
          {complete > 0 && (
            <>
              {" · "}
              <span className="font-semibold text-emerald-700">{complete} complete</span>
            </>
          )}
        </span>
        {hasAny && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="font-medium text-accent hover:underline"
          >
            {showAll ? (self ? "Only sets I've started" : "Only sets they've started") : "Show all sets"}
          </button>
        )}
      </div>
      {shown.length ? (
        <ul className="space-y-4">
          {shown.map(({ set, p }) => (
            <SetPocketRow key={set.slug} set={set} p={p} get={get} self={self} />
          ))}
        </ul>
      ) : (
        <p className="py-16 text-center text-muted">
          No sets match these filters
          {!showAll && hasAny ? ` among the sets ${self ? "you've" : "they've"} started` : ""}.
        </p>
      )}
    </div>
  );
}

/**
 * One set as a checklist: who and how far along on the left, then a slot
 * for every design. Owned plates fill their pocket; missing ones leave an
 * empty dashed pocket with a ghost of the art. Limited Drops show one
 * rarity at a time, picked with the chips above the pockets.
 */
function SetPocketRow({
  set,
  p,
  get,
  self,
}: {
  set: CatalogSet;
  p: ReturnType<typeof setProgress>;
  get: (shardId: number) => Holding;
  self: boolean;
}) {
  // null = follow the default, so it updates once the collection loads.
  const [picked, setPicked] = useState<RarityCode | "all" | null>(null);
  const ownedShards = set.shards.filter((s) => get(s.shard_id).qty_owned > 0);
  const multi = p.tiers.length > 0;
  const showAll = multi && picked === "all";
  const tier = multi && !showAll
    ? (p.tiers.find((t) => t.code === picked) ?? defaultTier(p.tiers))
    : undefined;
  // Limited Drops: the ring and count follow the rarity on show; with All,
  // the rarity closest to done (as everywhere else).
  const owned = tier ? tier.owned : p.owned;
  const total = tier ? tier.total : p.total;
  const complete = tier ? tier.complete : showAll ? !!p.best?.complete : p.complete;
  const note = tier ? `${tier.label} set` : showAll && p.best ? `${p.best.label} is closest` : null;
  return (
    <li
      className={`grid gap-5 rounded-2xl border bg-surface p-4 shadow-[0_6px_18px_-14px_rgb(23_21_28/0.35)] sm:p-5 md:grid-cols-[14rem_minmax(0,1fr)] ${
        p.complete ? "border-emerald-300" : "border-line"
      }`}
    >
      <div className="flex gap-4 md:flex-col md:gap-3">
        <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-xl bg-night md:h-28 md:w-full">
          {ownedShards.length > 0 ? (
            <ShardFan
              shards={rarestInFront(pickFeatured(ownedShards, 3))}
              className="set-fan h-full w-full -translate-y-[9px]"
              cardClass="w-12 md:w-14"
              scale={0.45}
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-xs text-white/40">
              Not started
            </span>
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            {set.creator}
          </p>
          <Link
            href={`/sets/${set.slug}/`}
            className="font-display block text-lg leading-tight font-bold tracking-tight hover:text-accent"
          >
            {set.name}
          </Link>
          <p className="mt-0.5 text-xs text-muted">{set.dropType}</p>
          <div className="mt-2.5 flex items-center gap-2.5">
            <ProgressRing owned={owned} total={total} complete={complete} />
            <p className="text-sm leading-tight">
              {complete ? (
                <span className="font-semibold text-emerald-700">Complete</span>
              ) : (
                <span className="font-semibold">{total - owned} to go</span>
              )}
              {note && <span className="block text-xs text-muted">{note}</span>}
            </p>
          </div>
        </div>
      </div>

      <div className="min-w-0 self-center">
        {multi ? (
          <>
            <div
              className="mb-3 inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-paper p-0.5 [scrollbar-width:none]"
              role="group"
              aria-label={`Rarity to show for ${set.name}`}
            >
              <Chip active={showAll} onClick={() => setPicked("all")} ariaPressed>
                All
              </Chip>
              {p.tiers.map((t) => (
                <Chip key={t.code} active={t.code === tier?.code} onClick={() => setPicked(t.code)} ariaPressed>
                  <span
                    className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                      t.code === "U" ? "bg-ultra" : t.code === "R" ? "bg-rare" : "bg-common"
                    }`}
                    aria-hidden="true"
                  />
                  {t.label}
                  <span className={`ml-1.5 tabular-nums ${t.complete ? "font-semibold text-emerald-600" : "opacity-60"}`}>
                    {t.complete ? "✓" : `${t.owned}/${t.total}`}
                  </span>
                </Chip>
              ))}
            </div>
            {tier ? (
              <Pockets shards={tier.shards} get={get} self={self} />
            ) : (
              <div className="space-y-4">
                {p.tiers.map((t) => (
                  <div key={t.code}>
                    <p className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted">
                      <span className="rarity-tag !static !shadow-none" data-rarity={t.code}>
                        {t.label}
                      </span>
                      <span className={`tabular-nums ${t.complete ? "font-semibold text-emerald-700" : ""}`}>
                        {t.complete ? "Complete ✓" : `${t.owned}/${t.total}`}
                      </span>
                    </p>
                    <Pockets shards={t.shards} get={get} self={self} />
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <Pockets shards={set.shards} get={get} self={self} />
        )}
      </div>
    </li>
  );
}

/** A row of pockets, one per design. */
function Pockets({
  shards,
  get,
  self,
}: {
  shards: CatalogShard[];
  get: (shardId: number) => Holding;
  self: boolean;
}) {
  return (
    <div className="grid grid-cols-[repeat(6,minmax(0,8.25rem))] gap-1.5 sm:gap-2.5">
      {shards.map((s) => {
        const h = get(s.shard_id);
        const have = h.qty_owned > 0;
        return (
          <Link
            key={s.shard_id}
            href={`/sets/${s.set_slug}/#${s.item_code}`}
            className={`set-pocket group relative block ${have ? "" : "set-pocket-empty"}`}
            title={`${s.display_name} (${s.rarity})${have ? "" : " · missing"}${h.on_wishlist ? ` · on ${self ? "your" : "their"} wishlist` : ""}`}
          >
            <ShardArt shard={s} width={200} />
            {h.qty_owned > 1 && (
              <span className="absolute -top-1.5 -right-1.5 z-[3] rounded-full bg-accent px-1.5 text-[10px] font-bold text-white ring-2 ring-white">
                ×{h.qty_owned}
              </span>
            )}
            {!have && h.on_wishlist && (
              <span
                className="absolute -top-1.5 -right-1.5 z-[3] grid h-5 w-5 place-items-center rounded-full bg-accent-soft text-accent ring-2 ring-white"
                aria-hidden="true"
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                  <path d="M9 6h11M9 12h11M9 18h6M4 6h.01M4 12h.01M4 18h.01" />
                </svg>
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

/** Small ring showing owned / total, green when complete. */
function ProgressRing({ owned, total, complete }: { owned: number; total: number; complete: boolean }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = total ? owned / total : 0;
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" className="shrink-0" role="img" aria-label={`${owned} of ${total}`}>
      <circle cx="22" cy="22" r={r} fill="none" stroke="var(--color-line)" strokeWidth="5" />
      <circle
        cx="22"
        cy="22"
        r={r}
        fill="none"
        stroke={complete ? "#10b981" : "var(--color-accent)"}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${frac * c} ${c}`}
        transform="rotate(-90 22 22)"
      />
      <text x="22" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">
        {owned}/{total}
      </text>
    </svg>
  );
}

export function TabButton({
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

/**
 * pickFeatured already puts the rarest of three in the middle. With only two,
 * it comes first (left, underneath), so swap them to put it on top.
 */
function rarestInFront(cards: CatalogShard[]) {
  return cards.length === 2 ? [cards[1], cards[0]] : cards;
}

/**
 * Which rarity a Limited Drop card opens on: the one the user owns the most
 * of (ties go to the rarer one), or Ultra-Rare if they own none.
 */
function defaultTier(tiers: RarityTier[]): RarityTier | undefined {
  if (!tiers.length) return undefined;
  const rarestFirst = [...tiers].reverse(); // tiers come Common first
  const most = rarestFirst.reduce((top, t) => (t.owned > top.owned ? t : top));
  return most.owned > 0 ? most : rarestFirst[0];
}
