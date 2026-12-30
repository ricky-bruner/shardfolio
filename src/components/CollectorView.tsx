"use client";

import Link from "next/link";
import { CHIPS_FROM_SM, PhoneSelect } from "./Filters";
import { useSearchParams } from "next/navigation";
import { AchievementsPanel } from "./AchievementsPanel";
import { FollowButton } from "./FollowButton";
import { ReportCollectorLink } from "./interest/ReportCollectorLink";
import { useAchievements } from "@/lib/useAchievements";
import { ACHIEVEMENT_BY_CODE } from "@/lib/achievements";
import { accentVars, pageBackgroundCss } from "@/lib/pageStyle";
import { DocumentTitle, ShareButton } from "./ShareButton";
import { collectorPath } from "@/lib/share";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { onlyMisprints, unreleased, type CatalogSet, type CatalogShard } from "@/lib/catalog";
import { byFavoriteRank, EMPTY_HOLDING, type Holding, useCollection } from "@/lib/collection";
import { collectionStats, pickShowcase } from "@/lib/collectionStats";
import { type Collector, joinedLabel, loadCollector } from "@/lib/collector";
import { loadSlots, type IdeaCard, type SlotArt } from "@/lib/ideas";
import { supabase } from "@/lib/supabase";
import { editionSpares, matchCounts, tradeLists, tradeMatch } from "@/lib/trades";
import { byPrice, type EditionOffer } from "@/lib/editionOffers";
import { useEditionsById, useMyEditions } from "@/lib/myEditions";
import { formatUsd, OFFER_LABEL } from "@/lib/market";
import { loadPublicSetOffers, setGroups, type PublicSetOffer } from "@/lib/setOffers";
import { SetOfferTile } from "./market/MarketBrowser";
import { type ListView, SetList, ShardGrid, TabButton, ViewableShards } from "./CollectionView";
import { IdeaGrid } from "./ideas/IdeasBrowser";
import { MisprintIcon, MisprintTile } from "./Misprints";
import { BandStat, PageBand } from "./PageBand";
import { CollectorContacts } from "./CollectorContacts";
import { CollectorArtist } from "./CollectorArtist";
import { Showcase } from "./Showcase";
import { ListingLink, MarketArtButton, ShardMarket } from "./market/ShardMarket";
import { ShardArt } from "./ShardTile";
import { CollectorEditionsTab } from "./editions/CollectorEditionsTab";
import { EditionSpotlight } from "./editions/EditionSpotlight";
import { centerpiece, wallPlates, wallSettings } from "@/lib/editionWall";
import { EditionGrid, newestFirst } from "./editions/EditionCollection";
import { EditionOfferTile } from "./editions/EditionOffers";
import { TradeIcon } from "./TradeIcon";
import { Avatar } from "./UserMenu";

type Tab = "owned" | "editions" | "sets" | "favorites" | "wishlist" | "offering" | "trades" | "misprints" | "ideas" | "achievements";

const NONE: Holding = EMPTY_HOLDING;

function Progress({ label, have, of }: { label: string; have: number; of: number }) {
  const pct = of ? Math.min(100, Math.round((have / of) * 100)) : 0;
  return (
    <div className="mt-5 max-w-xl sm:mt-8">
      <div className="flex justify-between text-xs font-medium uppercase tracking-[0.14em] text-white/50">
        <span>{label}</span>
        <span className="tabular-nums">{pct}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full bg-gradient-to-r from-[#9fdcff] via-[#c7b4ff] to-[#ffd98a]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** One of two things sharing a place, which keeps the larger's size so that the page doesn't jump between them. */
function Side({ on, className = "", children }: { on: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div
      inert={!on}
      className={`min-w-0 [grid-area:1/1] transition-[opacity,visibility] duration-300 motion-reduce:transition-none ${on ? "" : "invisible opacity-0"} ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * A collector's public page (/collector/?u=name): their collection, read
 * only, laid out like My Collection. Signed-in visitors see which of the
 * shards they own too.
 */
export function CollectorView({ sets, editionTotal }: { sets: CatalogSet[]; editionTotal: number }) {
  const username = (useSearchParams().get("u") ?? "").trim().toLowerCase();
  const { ready, user } = useAuth();
  const mine = useCollection();
  const [found, setFound] = useState<{ username: string; collector: Collector | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The tab picked here (or by a link); until then, the one they chose.
  const [picked, setTab] = useState<Tab | null>(null);
  // A link can open a tab directly, e.g. /collector/?u=name#achievements.
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (["owned", "editions", "sets", "favorites", "wishlist", "offering", "trades", "misprints", "ideas", "achievements"].includes(h)) {
        setTab(h as Tab);
      }
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const [listView, setListView] = useState<ListView>("all");
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  // Their whole-set offers (shard offers come with their holdings).
  const [setOffers, setSetOffers] = useState<{ username: string; list: PublicSetOffer[] } | null>(null);
  useEffect(() => {
    if (!username) return;
    loadPublicSetOffers({ username }).then((list) => setSetOffers({ username, list }));
  }, [username]);

  useEffect(() => {
    if (!ready || !username) return;
    let cancelled = false;
    loadCollector(username)
      .then((collector) => {
        if (cancelled) return;
        setFound({ username, collector });
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load this collection. Try refreshing the page.");
      });
    return () => {
      cancelled = true;
    };
  }, [ready, username, user?.id]);

  // Only trust what was loaded for the username in the address.
  const collector = found?.username === username ? found.collector : undefined;
  const holdings = collector?.holdings;
  const get = useCallback((id: number) => holdings?.get(id) ?? NONE, [holdings]);

  const allShards = useMemo(() => sets.flatMap((s) => s.shards), [sets]);
  const groups = useMemo(() => setGroups(allShards), [allShards]);
  const theirSets = (setOffers?.username === username ? setOffers.list : []).filter((o) => groups.has(o.key));
  const releasedSets = useMemo(() => sets.filter((s) => !s.unreleased && !s.single), [sets]);
  const releasedShards = useMemo(() => allShards.filter((s) => !unreleased(s)), [allShards]);
  // For achievements: prototypes aren't misprints.
  const ownedMisprintCount = useMemo(
    () => allShards.flatMap((s) => onlyMisprints(s.misprints)).filter((m) => collector?.misprints.has(m.id)).length,
    [allShards, collector],
  );
  const stats = useMemo(() => collectionStats(allShards, releasedSets, get), [allShards, releasedSets, get]);
  const showcase = useMemo(() => pickShowcase(allShards, get, seed), [allShards, get, seed]);
  const { copies: myCopies, wishes: myEditionWishes } = useMyEditions();
  const theirEditions = collector?.editions;
  const trades = useMemo(
    () =>
      holdings && mine.signedIn && mine.loaded
        ? tradeMatch(
            tradeLists(holdings),
            {
              spares: new Set(tradeLists(mine.holdings).spares),
              get: mine.get,
            },
            { spares: editionSpares(theirEditions?.copies ?? []), wishes: theirEditions?.wishes ?? [] },
            { spares: editionSpares(myCopies), wishes: myEditionWishes },
          )
        : null,
    [holdings, mine.signedIn, mine.loaded, mine.get, mine.holdings, theirEditions, myCopies, myEditionWishes],
  );
  // All of theirs, for the display up top, and the ones the Wishlist and Trades tabs show.
  const noShards = !!holdings && showcase.shards.length === 0;
  const editionIds = useMemo(
    () => [
      ...(theirEditions?.copies.map((c) => c.displate_id) ?? []),
      ...(theirEditions?.wishes ?? []),
      ...(trades?.editionsFromYou ?? []),
    ],
    [theirEditions, trades],
  );
  const { editions: editionsById } = useEditionsById(editionIds);

  const collectorProfile = collector?.profile;
  const achievementProfile = useMemo(
    () =>
      collectorProfile
        ? { createdAt: collectorProfile.created_at, bio: collectorProfile.bio, isPublic: collectorProfile.is_public }
        : null,
    [collectorProfile],
  );
  const achievements = useAchievements({
    userId: collectorProfile?.id ?? null,
    username: collectorProfile?.username ?? null,
    own: false,
    shards: allShards,
    sets,
    holdings: holdings ?? null,
    misprints: ownedMisprintCount,
    profile: achievementProfile,
  });

  if (!username || collector === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="font-display text-3xl font-bold">Collector not found</h1>
        <p className="mt-2 text-muted">
          {username ? (
            <>
              There&apos;s no public collection called <strong>@{username}</strong>. It may be private.
            </>
          ) : (
            "This link is missing a collector's name."
          )}
        </p>
        <Link href="/community/" className="mt-6 inline-block font-medium text-accent hover:underline">
          Browse collectors
        </Link>
      </div>
    );
  }
  if (!collector) {
    return (
      <PageBand className="py-10 sm:py-16">
        <p className="text-white/60">{error ?? "Loading collection…"}</p>
      </PageBand>
    );
  }

  const { profile, editions } = collector;
  const editionCount = new Set(editions.copies.map((c) => c.displate_id)).size;
  const isMe = user?.id === profile.id;
  const hidden = new Set<string>(profile.page_hidden_tabs ?? []);
  // No Limited Editions tab for collectors who only have shards.
  const shows = (t: Tab) => !hidden.has(t) && (t !== "editions" || editionCount > 0);
  const landing: Tab =
    profile.page_default_tab && shows(profile.page_default_tab)
      ? profile.page_default_tab
      : stats.unique === 0 && shows("editions")
        ? "editions"
        : "owned";
  const tab: Tab = picked && shows(picked) ? picked : landing;
  const title = profile.page_title ? ACHIEVEMENT_BY_CODE.get(profile.page_title)?.name : undefined;
  const name = profile.display_name || `@${profile.username}`;
  const favoritesFirst = (list: CatalogShard[]) =>
    [...list].sort((a, b) => byFavoriteRank(get(a.shard_id), get(b.shard_id)));
  const owned = favoritesFirst(allShards.filter((s) => get(s.shard_id).qty_owned > 0));
  const favorites = favoritesFirst(allShards.filter((s) => get(s.shard_id).is_favorite));
  const wishlist = favoritesFirst(allShards.filter((s) => get(s.shard_id).on_wishlist));
  // Hiding the Limited Editions tab keeps their edition wishes off the page too.
  const editionWishes = hidden.has("editions") ? [] : editions.wishes;
  const wishCount = wishlist.length + editionWishes.length;
  // The header follows the tab: shards, or Limited Editions while on theirs.
  const onEditions = tab === "editions";
  const wall = wallSettings(profile);
  const top = shows("editions") && editionsById ? centerpiece(wallPlates(editionsById, editions.copies, wall.picks), wall) : undefined;
  // Once their editions have loaded, if one is to be shown.
  const plateOnTop = (onEditions || noShards) && (!editionsById || !!top);
  const theirPlates = [...new Set(editions.copies.map((c) => c.displate_id))].flatMap((id) => editionsById?.get(id) ?? []);
  const ofTier = (tier: string) => theirPlates.filter((e) => e.tier === tier).length;
  const editionsHeld = theirPlates.filter((e) => e.tier !== "lumino" && e.status !== "upcoming").length;
  // What they're offering, cheapest first; prices for trade-only offers go last.
  const offering = allShards
    .filter((s) => get(s.shard_id).offer && get(s.shard_id).qty_owned > 0)
    .sort((a, b) => (get(a.shard_id).asking_price ?? Infinity) - (get(b.shard_id).asking_price ?? Infinity));
  const misprints = allShards.flatMap((s) =>
    s.misprints.filter((m) => (collector.misprints.get(m.id) ?? 0) > 0).map((m) => ({ m, s })),
  );
  const tile = (s: CatalogShard) => <CollectorTile shard={s} theirs={get(s.shard_id)} isMe={isMe} />;
  const shardsFor = (ids: number[]) => favoritesFirst(allShards.filter((s) => ids.includes(s.shard_id)));
  const tradeCounts = trades ? matchCounts(trades) : { forYou: 0, fromYou: 0 };
  const tradeCount = tradeCounts.forYou + tradeCounts.fromYou;
  const editionOffers: EditionOffer[] = editions.copies
    .flatMap((c) =>
      c.offer
        ? {
            ...c,
            offer: c.offer,
            username: profile.username,
            display_name: profile.display_name,
            ships_from: null,
            updated_at: "",
            is_mine: isMe,
          }
        : [],
    )
    .sort(byPrice);
  const offeringCount = offering.length + theirSets.length + editionOffers.length;
  const offerTiles = (list: EditionOffer[]) => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
      {list.flatMap((o) => {
        const e = editionsById?.get(o.displate_id);
        return e ? <EditionOfferTile key={o.id} offer={o} edition={e} showCollector={false} wanted={!isMe && myEditionWishes.has(o.displate_id)} /> : [];
      })}
    </div>
  );

  return (
    <div style={accentVars(profile.page_accent)}>
      <PageBand
        background={pageBackgroundCss(profile.page_background)}
        className="grid items-center gap-6 py-6 sm:gap-10 sm:py-10 md:py-14 xl:grid-cols-[minmax(0,1fr)_36rem]"
      >
        <div className="min-w-0">
          {isMe && (
            <p className="mb-6 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white/10 px-3.5 py-2 text-sm text-white/80">
              {profile.is_public
                ? "This is how other collectors see your collection."
                : "Your collection is private: only you can see this page."}
              <Link href="/collection/" className="font-semibold text-[var(--band-accent)] hover:underline">
                Go to My Collection
              </Link>
            </p>
          )}
          <div className="flex items-center gap-x-4 gap-y-4 sm:flex-wrap sm:gap-x-6">
            <span className="avatar-phone rounded-full p-0.5 ring-2 ring-white/20 sm:p-1">
              <Avatar name={profile.display_name || profile.username} size={84} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--band-accent)]">{title ?? "Collector"}</p>
              <h1 className="font-display mt-1 truncate text-3xl font-extrabold tracking-tight sm:text-5xl">
                {name}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/60">
                {profile.display_name && <span>@{profile.username}</span>}
                <span>Collecting since {joinedLabel(profile.created_at)}</span>
              </p>
              <DocumentTitle title={`${name}’s collection`} />
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {!isMe && profile.is_public && <FollowButton username={profile.username} tone="dark" signInPrompt />}
                <ShareButton
                  path={collectorPath(profile.username)}
                  title={`${name}’s collection on Shardfolio`}
                  tone="dark"
                  label={isMe ? "Share my page" : "Share"}
                />
                {!isMe && (
                  <ReportCollectorLink
                    username={profile.username}
                    className="text-xs font-medium text-white/50 hover:text-white hover:underline"
                  />
                )}
              </div>
            </div>
          </div>
          {profile.bio && <p className="mt-5 max-w-xl whitespace-pre-line text-white/75">{profile.bio}</p>}
          <CollectorArtist userId={profile.id} />
          <CollectorContacts userId={profile.id} name={name} isMe={isMe} />
          {!isMe && trades && tradeCount > 0 && (
            <button
              type="button"
              onClick={() => setTab("trades")}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-emerald-400/15 px-3.5 py-1.5 text-sm font-semibold text-emerald-200 ring-1 ring-emerald-300/30 hover:bg-emerald-400/25"
            >
              <TradeIcon />
              You could trade: {tradeCounts.forYou} for you · {tradeCounts.fromYou} for them
            </button>
          )}

          <div className="grid grid-cols-1">
            <Side on={!onEditions}>
              <dl className="stats-phone mt-5 flex flex-wrap gap-x-10 gap-y-5 sm:mt-8">
                <BandStat value={stats.unique} of={releasedShards.length} label="Shards owned" short="Shards" />
                <BandStat value={stats.complete} of={releasedSets.length} label="Sets complete" short="Sets done" />
                <BandStat value={stats.byRarity.U} label="Ultra-Rares" short="Ultras" />
                <BandStat value={stats.byRarity.R} label="Rares" />
                <BandStat value={stats.byRarity.C} label="Commons" />
                {editionCount > 0 && shows("editions") && (
                  <BandStat value={editionCount} label="Limited Editions" short="LE & ULE" />
                )}
                <BandStat value={offeringCount} label="Offering" />
                <BandStat value={wishCount} label="Wishlist" />
              </dl>
              <Progress label="Catalog progress" have={stats.unique} of={releasedShards.length} />
            </Side>
            {shows("editions") && (
              <Side on={onEditions}>
                <dl className="stats-phone mt-5 flex flex-wrap gap-x-10 gap-y-5 sm:mt-8">
                  <BandStat value={editionsById ? editionsHeld : "–"} of={editionTotal} label="Editions owned" short="Editions" />
                  <BandStat value={editionsById ? ofTier("standard") : "–"} label="Limited" />
                  <BandStat value={editionsById ? ofTier("ultra") : "–"} label="Ultra Limited" short="Ultra" />
                  {ofTier("lumino") > 0 && <BandStat value={ofTier("lumino")} label="Luminos" />}
                  {editions.copies.length > editionCount && <BandStat value={editions.copies.length} label="Copies" />}
                  <BandStat value={editionOffers.length} label="Offering" />
                  <BandStat value={editionWishes.length} label="Wishlist" />
                </dl>
                <Progress label="Limited Editions progress" have={editionsHeld} of={editionTotal} />
              </Side>
            )}
          </div>
        </div>

        {(showcase.shards.length > 0 || top) && (
          <div className="order-first grid grid-cols-1 items-center sm:order-none">
            {top && (
              <Side on={plateOnTop} className="showcase-phone">
                <EditionSpotlight plate={top} />
              </Side>
            )}
            {showcase.shards.length > 0 && (
              <Side on={!plateOnTop} className="showcase-phone">
                <Showcase shards={showcase.shards} style={profile.showcase_style} seed={seed} />
                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/45">
                    {showcase.favorites ? "Favorites" : "From the collection"}
                  </p>
                  {profile.showcase_style === "chaos" && (
                    <button
                      type="button"
                      onClick={() => setSeed((n) => (n + 1) % 2 ** 31)}
                      className="h-8 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      Throw again
                    </button>
                  )}
                </div>
              </Side>
            )}
          </div>
        )}
      </PageBand>

      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        <div className="z-10 -mx-4 flex border-b border-line bg-paper/92 px-4 py-3 backdrop-blur sm:sticky sm:top-14 sm:-mx-6 sm:block sm:px-6">
          <PhoneSelect
            label="Show"
            value={tab}
            onChange={setTab}
            options={[
              { value: "owned" as Tab, label: `Shards (${owned.length})` },
              { value: "editions" as const, label: `Limited Editions (${editionCount})` },
              { value: "sets" as const, label: "Sets" },
              { value: "favorites" as const, label: `Favorites (${favorites.length})` },
              { value: "wishlist" as const, label: `Wishlist (${wishCount})` },
              { value: "offering" as const, label: `Offering (${offeringCount})` },
              ...(!isMe ? [{ value: "trades" as const, label: trades ? `Trades (${tradeCount})` : "Trades" }] : []),
              { value: "misprints" as const, label: `Oddities (${misprints.length})` },
              { value: "ideas" as const, label: "Set ideas" },
              { value: "achievements" as const, label: `Achievements (${achievements.count})` },
            ].filter((o) => shows(o.value as Tab))}
          />
          <div className={`${CHIPS_FROM_SM} max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-0.5 [scrollbar-width:none] sm:inline-flex`}>
            <TabButton active={tab === "owned"} onClick={() => setTab("owned")} count={owned.length}>
              Shards
            </TabButton>
            {shows("editions") && (
              <TabButton active={tab === "editions"} onClick={() => setTab("editions")} count={editionCount}>
                Limited Editions
              </TabButton>
            )}
            {shows("sets") && (
              <TabButton active={tab === "sets"} onClick={() => setTab("sets")}>
                Sets
              </TabButton>
            )}
            {shows("favorites") && (
              <TabButton active={tab === "favorites"} onClick={() => setTab("favorites")} count={favorites.length}>
                Favorites
              </TabButton>
            )}
            {shows("wishlist") && (
              <TabButton active={tab === "wishlist"} onClick={() => setTab("wishlist")} count={wishCount}>
                Wishlist
              </TabButton>
            )}
            {shows("offering") && (
              <TabButton
                active={tab === "offering"}
                onClick={() => setTab("offering")}
                count={offeringCount}
              >
                Offering
              </TabButton>
            )}
            {!isMe && (
              <TabButton active={tab === "trades"} onClick={() => setTab("trades")} count={trades ? tradeCount : undefined}>
                Trades
              </TabButton>
            )}
            {shows("misprints") && (
              <TabButton active={tab === "misprints"} onClick={() => setTab("misprints")} count={misprints.length}>
                Oddities
              </TabButton>
            )}
            {shows("ideas") && (
              <TabButton active={tab === "ideas"} onClick={() => setTab("ideas")}>
                Set ideas
              </TabButton>
            )}
            {shows("achievements") && (
              <TabButton
                active={tab === "achievements"}
                onClick={() => setTab("achievements")}
                count={achievements.loading ? undefined : achievements.count}
              >
                Achievements
              </TabButton>
            )}
          </div>
        </div>

        <div className="mt-5 sm:mt-8">
          {tab === "owned" && <ShardGrid shards={owned} empty="No shards marked as owned yet." tile={tile} />}
          {tab === "editions" && <CollectorEditionsTab theirs={editions} name={name} wall={profile} />}
          {tab === "favorites" && <ShardGrid shards={favorites} empty="No favorites yet." tile={tile} />}
          {tab === "wishlist" && (
            <div className="space-y-12">
              {(wishlist.length > 0 || editionWishes.length === 0) && (
                <ViewableShards
                  shards={wishlist}
                  sets={sets}
                  view={listView}
                  onView={setListView}
                  empty="Nothing on the wishlist."
                  tile={tile}
                />
              )}
              {editionWishes.length > 0 && (
                <section>
                  <h2 className="font-display mb-5 text-2xl font-bold">Limited Editions</h2>
                  <EditionGrid editions={newestFirst(editionsById, editionWishes)} empty="Loading…" />
                </section>
              )}
            </div>
          )}
          {tab === "offering" &&
            (offeringCount === 0 ? (
              <p className="py-16 text-center text-muted">
                {isMe
                  ? "You're not offering anything yet. Open a shard you own, or use Offer your duplicates on My Collection."
                  : `${name} isn't offering anything for trade or sale right now.`}
              </p>
            ) : (
              <div className="space-y-12">
                {theirSets.length > 0 && (
                  <section>
                    <h2 className="font-display text-2xl font-bold">Whole sets</h2>
                    <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                      {theirSets.map((o) => (
                        <SetOfferTile key={o.id} offer={o} group={groups.get(o.key)!} />
                      ))}
                    </div>
                  </section>
                )}
                {offering.length > 0 && (
                  <section>
                    {(theirSets.length > 0 || editionOffers.length > 0) && (
                      <h2 className="font-display mb-5 text-2xl font-bold">Single shards</h2>
                    )}
                    <ShardGrid
                      shards={offering}
                      empty=""
                      tile={(s) => <CollectorTile shard={s} theirs={get(s.shard_id)} isMe={isMe} showOffer />}
                    />
                  </section>
                )}
                {editionOffers.length > 0 && (
                  <section>
                    <h2 className="font-display mb-5 text-2xl font-bold">Limited Editions</h2>
                    {offerTiles(editionOffers)}
                  </section>
                )}
                <p className="text-sm text-muted">
                  {isMe ? (
                    "This is how your offers look to other collectors."
                  ) : (
                    <>
                      Interested? See{" "}
                      <a href="#contact" className="font-medium text-accent hover:underline">
                        how to reach {name}
                      </a>
                      . Shardfolio doesn&rsquo;t handle deals.
                    </>
                  )}
                </p>
              </div>
            ))}
          {tab === "trades" && !isMe && (
            <TradesTab
              name={name}
              signedIn={mine.signedIn}
              loaded={mine.loaded}
              counts={tradeCounts}
              forYou={trades ? shardsFor(trades.forYou) : []}
              fromYou={trades ? shardsFor(trades.fromYou) : []}
              editionsForYou={
                trades?.editionsForYou.length
                  ? offerTiles(editionOffers.filter((o) => o.offer !== "sale" && trades.editionsForYou.includes(o.displate_id)))
                  : null
              }
              editionsFromYou={
                trades?.editionsFromYou.length ? (
                  <EditionGrid
                    editions={newestFirst(editionsById, trades.editionsFromYou)}
                    copies={myCopies.filter((c) => c.offer === "trade" || c.offer === "either")}
                    empty="Loading…"
                  />
                ) : null
              }
              tile={tile}
            />
          )}
          {tab === "sets" && (
            <SetList sets={releasedSets} hasAny={collector.holdings.size > 0} get={get} self={false} />
          )}
          {tab === "misprints" &&
            (misprints.length ? (
              <div className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {misprints.map(({ m, s }) => (
                  <MisprintTile key={m.id} misprint={m} shard={s} showSet ownerQty={collector.misprints.get(m.id) ?? 0} />
                ))}
              </div>
            ) : (
              <p className="py-16 text-center text-muted">No misprints or prototypes.</p>
            ))}
          {tab === "achievements" && <AchievementsPanel view={achievements} own={isMe} />}
          {tab === "ideas" && <CollectorIdeas username={profile.username} shards={allShards} />}
        </div>
      </section>
    </div>
  );
}

/**
 * A shard on someone's page: the art, their count, and (for signed-in
 * visitors) whether you have it too, or a spare of something they want.
 */
function CollectorTile({
  shard,
  theirs,
  isMe,
  showOffer = false,
}: {
  shard: CatalogShard;
  theirs: Holding;
  isMe: boolean;
  showOffer?: boolean;
}) {
  const { signedIn, loaded, get } = useCollection();
  const mine = signedIn && loaded && !isMe ? get(shard.shard_id).qty_owned : 0;
  return (
    <figure className="group relative min-w-0">
      <MarketArtButton shard={shard}>
        <ShardArt shard={shard} width={400} tag />
      </MarketArtButton>
      <figcaption className="mt-3 px-0.5">
        <p className="flex items-center gap-1 text-sm font-semibold leading-tight" title={shard.display_name}>
          <span className="truncate">{shard.display_name}</span>
          <MisprintIcon misprints={shard.misprints} />
        </p>
        <p className="mt-0.5 font-mono text-[10.5px] tracking-wide text-muted">{shard.item_code}</p>
        {showOffer && theirs.offer && (
          <p className="mt-1 text-sm">
            <span className="font-medium">{OFFER_LABEL[theirs.offer]}</span>
            {theirs.asking_price != null && (
              <span className="font-semibold tabular-nums"> · {formatUsd(theirs.asking_price)}</span>
            )}
            {theirs.qty_for_trade > 1 && <span className="text-muted"> · ×{theirs.qty_for_trade}</span>}
          </p>
        )}
        {showOffer && theirs.listing_url && (
          <p className="text-xs">
            <ListingLink url={theirs.listing_url} />
          </p>
        )}
        <div className="mt-1">
          <ShardMarket shard={shard} />
        </div>
        {mine > 0 && (
          <p
            className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              theirs.on_wishlist && theirs.qty_owned === 0 && mine > 1
                ? "bg-emerald-50 text-emerald-700"
                : "bg-accent-soft text-accent"
            }`}
          >
            {mine > 1 ? `You have ${mine - 1} spare${mine > 2 ? "s" : ""}` : "You have this"}
          </p>
        )}
      </figcaption>
    </figure>
  );
}

/**
 * What you and this collector could swap: their spares on your wishlist, and
 * your spares on theirs. Shardfolio only finds matches; collectors arrange
 * the trade themselves.
 */
function TradesTab({
  name,
  signedIn,
  loaded,
  counts,
  forYou,
  fromYou,
  editionsForYou,
  editionsFromYou,
  tile,
}: {
  name: string;
  signedIn: boolean;
  loaded: boolean;
  counts: { forYou: number; fromYou: number };
  forYou: CatalogShard[];
  fromYou: CatalogShard[];
  /** Limited Editions that match, drawn; null for none. */
  editionsForYou: React.ReactNode;
  editionsFromYou: React.ReactNode;
  tile: (s: CatalogShard) => React.ReactNode;
}) {
  if (!signedIn) {
    return (
      <div className="py-16 text-center">
        <p className="font-medium">See what you could trade with {name}.</p>
        <p className="mt-1 text-sm text-muted">
          <Link href="/signin/" className="font-medium text-accent hover:underline">
            Sign in
          </Link>{" "}
          and we&apos;ll match your wishlist against what they offer for trade, and theirs against yours.
        </p>
      </div>
    );
  }
  if (!loaded) return <p className="py-16 text-center text-muted">Loading your collection…</p>;
  return (
    <div className="space-y-12">
      <TradeSection
        title="They have what you want"
        note="On your wishlist, and theirs to trade."
        count={counts.forYou}
        shards={forYou}
        editions={editionsForYou}
        empty="Nothing they'd trade is on your wishlist."
        tile={tile}
      />
      <TradeSection
        title="You have what they want"
        note="On their wishlist, and yours to trade."
        count={counts.fromYou}
        shards={fromYou}
        editions={editionsFromYou}
        empty="Nothing you'd trade is on their wishlist."
        tile={tile}
      />
      <p className="text-sm text-muted">
        Matches come from wishlists and trade offers (for collectors who haven&apos;t offered anything
        yet, any shard owned more than once). Shards and Limited Editions can go in the same trade. Shardfolio doesn&apos;t handle trades: reach out however you usually would.
      </p>
    </div>
  );
}

function TradeSection({
  title,
  note,
  count,
  shards,
  editions,
  empty,
  tile,
}: {
  title: string;
  note: string;
  count: number;
  shards: CatalogShard[];
  /** Limited Editions, drawn; null for none. */
  editions: React.ReactNode;
  empty: string;
  tile: (s: CatalogShard) => React.ReactNode;
}) {
  return (
    <section>
      <h2 className="font-display flex items-baseline gap-2 text-xl font-bold tracking-tight">
        {title}
        <span className="text-base font-semibold text-muted tabular-nums">{count}</span>
      </h2>
      <p className="mt-1 text-sm text-muted">{note}</p>
      {count > 0 ? (
        <div className="mt-5 space-y-8">
          {shards.length > 0 && <ShardGrid shards={shards} empty="" tile={tile} />}
          {editions}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{empty}</p>
      )}
    </section>
  );
}

/** A collector's published set ideas. */
function CollectorIdeas({ username, shards }: { username: string; shards: CatalogShard[] }) {
  const shardsById = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const [data, setData] = useState<{ cards: IdeaCard[]; slots: Map<number, Map<number, SlotArt>> } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: rows, error } = await supabase
          .from("set_idea_cards")
          .select("*")
          .eq("author_username", username)
          .eq("status", "published")
          .eq("hidden", false)
          .order("published_at", { ascending: false })
          .returns<IdeaCard[]>();
        if (error) throw error;
        const cards = rows ?? [];
        const slots = await loadSlots(cards.map((c) => c.id), shardsById);
        if (!cancelled) setData({ cards, slots });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username, shardsById]);

  if (failed) return <p className="py-16 text-center text-muted">Couldn&apos;t load set ideas.</p>;
  if (!data) return <p className="py-16 text-center text-muted">Loading set ideas…</p>;
  if (!data.cards.length) return <p className="py-16 text-center text-muted">No set ideas yet.</p>;
  return <IdeaGrid cards={data.cards} slots={data.slots} />;
}

