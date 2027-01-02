"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Chip } from "@/components/CatalogBrowser";
import { BandStat, PageBand } from "@/components/PageBand";
import { Showcase } from "@/components/Showcase";
import { Avatar } from "@/components/UserMenu";
import { type ShowcaseStyle, useAuth } from "@/lib/auth";
import type { CatalogShard } from "@/lib/catalog";
import { cardBackgroundCss } from "@/lib/cardBackgrounds";
import { type CollectorCard, collectorHref, loadCollectorCards } from "@/lib/collector";
import { useCollection } from "@/lib/collection";
import { timeAgo } from "@/lib/ideas";
import { EditionImg } from "@/components/editions/EditionImg";
import { type Edition } from "@/lib/editions";
import { useEditionsById, useMyEditions } from "@/lib/myEditions";
import { editionSpares, matchCounts, NO_MATCH, type TradeMatch, tradeLists, tradeMatch, tradeScore } from "@/lib/trades";
import { TradeIcon } from "../TradeIcon";
import { ActivityFeed } from "./ActivityFeed";
import { useFollowing } from "@/lib/follows";
import { FollowButton } from "../FollowButton";
import { CommunityTabs } from "./CommunityTabs";
import { CHIPS_FROM_SM, PhoneSelect } from "../Filters";

type Sort = "shards" | "editions" | "sets" | "active" | "new" | "trades";

const SORTS: { value: Sort; label: string }[] = [
  { value: "shards", label: "Most shards" },
  { value: "editions", label: "Most LE & ULE" },
  { value: "sets", label: "Most sets complete" },
  { value: "active", label: "Recently active" },
  { value: "new", label: "Newest" },
  { value: "trades", label: "Best trades" },
];

export function CommunityBrowser({ shards }: { shards: CatalogShard[] }) {
  const { ready, user, profile } = useAuth();
  const shardsById = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const [cards, setCards] = useState<CollectorCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("shards");
  const follows = useFollowing();
  const [onlyFollowing, setOnlyFollowing] = useState(false);
  const showFollowing = onlyFollowing && follows.signedIn;
  const mine = useCollection();
  const canTrade = mine.signedIn && mine.loaded;
  const { copies: myCopies, wishes: myEditionWishes } = useMyEditions();

  // What you could swap with each collector (signed in, not yourself).
  const matches = useMemo(() => {
    const m = new Map<string, TradeMatch>();
    if (!canTrade || !cards) return m;
    const me = { spares: new Set(tradeLists(mine.holdings).spares), get: mine.get };
    const myEditions = { spares: editionSpares(myCopies), wishes: myEditionWishes };
    for (const c of cards) {
      if (profile?.username === c.username) continue;
      m.set(
        c.username,
        tradeMatch(
          { spares: c.spare_ids ?? [], wishes: c.wish_ids ?? [] },
          me,
          { spares: c.edition_spare_ids ?? [], wishes: c.edition_wish_ids ?? [] },
          myEditions,
        ),
      );
    }
    return m;
  }, [canTrade, cards, profile?.username, mine.get, mine.holdings, myCopies, myEditionWishes]);
  const activeSort: Sort = sort === "trades" && !canTrade ? "shards" : sort;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    loadCollectorCards()
      .then((c) => {
        if (!cancelled) {
          setCards(c);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load collectors. Try refreshing the page.");
      });
    return () => {
      cancelled = true;
    };
  }, [ready, user?.id, profile?.is_public]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase().replace(/^@/, "");
    const list = (cards ?? []).filter(
      (c) =>
        (!showFollowing || follows.usernames.has(c.username)) &&
        (!term || c.username.includes(term) || (c.display_name ?? "").toLowerCase().includes(term)),
    );
    const by: Record<Sort, (a: CollectorCard, b: CollectorCard) => number> = {
      shards: (a, b) => b.unique_owned - a.unique_owned || b.sets_complete - a.sets_complete,
      editions: (a, b) => (b.edition_count ?? 0) - (a.edition_count ?? 0) || b.unique_owned - a.unique_owned,
      sets: (a, b) => b.sets_complete - a.sets_complete || b.unique_owned - a.unique_owned,
      active: (a, b) => b.last_active_at.localeCompare(a.last_active_at),
      new: (a, b) => b.joined_at.localeCompare(a.joined_at),
      trades: (a, b) =>
        tradeScore(matches.get(b.username) ?? NO_MATCH) - tradeScore(matches.get(a.username) ?? NO_MATCH) ||
        b.unique_owned - a.unique_owned,
    };
    return [...list].sort(by[activeSort]);
  }, [cards, q, activeSort, matches, showFollowing, follows.usernames]);

  const tracked = (cards ?? []).reduce((n, c) => n + c.unique_owned, 0);
  const trackedEditions = (cards ?? []).reduce((n, c) => n + (c.edition_count ?? 0), 0);
  // Art for collectors with Limited Editions but no shards to show.
  const { editions } = useEditionsById(
    useMemo(() => (cards ?? []).flatMap((c) => (c.showcase_ids.length ? [] : (c.edition_showcase_ids ?? []))), [cards]),
  );

  return (
    <>
      <PageBand className="flex flex-wrap items-end justify-between gap-5 py-6 sm:gap-8 sm:py-10 md:py-14">
        <div className="min-w-0 max-md:w-full">
          <CommunityTabs active="collectors" />
          <h1 className="font-display mt-6 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
            Collectors
          </h1>
          <p className="mt-3 max-w-xl text-white/60">
            <span className="sm:hidden">See what others own, want and have spare.</span>
            <span className="max-sm:hidden">
              Browse other collectors&apos; shelves: what they own, what they&apos;re still chasing and what they have
              spare.
            </span>
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-4 sm:mt-7 sm:gap-x-8">
            <BandStat value={cards ? cards.length : "–"} label="Public collections" short="Collections" />
            <BandStat value={cards ? tracked : "–"} label="Shards shown" short="Shards" />
            {trackedEditions > 0 && <BandStat value={trackedEditions} label="Limited Editions shown" short="LE & ULE" />}
          </dl>
        </div>
        <YourPageLink />
      </PageBand>

      <div className="mx-auto grid max-w-7xl gap-8 px-4 pt-5 pb-12 sm:pt-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {error && <p className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
          {/* Signed in there are three controls: search gets its own row. */}
          <div className={`flex items-center gap-2 sm:flex-wrap sm:justify-between sm:gap-3 ${follows.signedIn ? "flex-wrap" : ""}`}>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find a collector"
              aria-label="Find a collector by name"
              className={`h-10 min-w-0 rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft ${
                follows.signedIn ? "w-full" : "flex-1 sm:w-full sm:max-w-xs sm:flex-none"
              }`}
            />
            {follows.signedIn && (
              <div role="group" aria-label="Whose collections" className="flex shrink-0 gap-1 rounded-full border border-line bg-surface p-1 sm:order-last">
                <Chip active={!showFollowing} onClick={() => setOnlyFollowing(false)}>
                  Everyone
                </Chip>
                <Chip active={showFollowing} onClick={() => setOnlyFollowing(true)}>
                  Following{follows.loaded ? ` (${follows.usernames.size})` : ""}
                </Chip>
              </div>
            )}
            <PhoneSelect
              className={follows.signedIn ? "min-w-0 flex-1" : "w-40 shrink-0"}
              label="Sort collectors"
              value={activeSort}
              onChange={setSort}
              options={SORTS.filter((s) => s.value !== "trades" || canTrade)}
            />
            <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
              {SORTS.filter((s) => s.value !== "trades" || canTrade).map((s) => (
                <Chip key={s.value} active={activeSort === s.value} onClick={() => setSort(s.value)}>
                  {s.label}
                </Chip>
              ))}
            </div>
          </div>

          {!cards && !error && <p className="py-16 text-center text-muted">Loading collectors…</p>}
          {cards && shown.length === 0 && showFollowing && !q.trim() && (
            <div className="py-16 text-center">
              <p className="font-medium">You&rsquo;re not following anyone yet.</p>
              <p className="mt-1 text-sm text-muted">
                Use Follow on a collector&rsquo;s tile or page. Only you can see who you follow.
              </p>
            </div>
          )}
          {cards && shown.length === 0 && !(showFollowing && !q.trim()) && (
            <div className="py-16 text-center">
              <p className="font-medium">
                {q.trim()
                  ? showFollowing
                    ? "Nobody you follow matches that name."
                    : "No public collector matches that name."
                  : "No public collections yet."}
              </p>
              {!q.trim() && (
                <p className="mt-1 text-sm text-muted">
                  Make yours public on the{" "}
                  <Link href="/account/" className="font-medium text-accent hover:underline">
                    account page
                  </Link>{" "}
                  to be the first.
                </p>
              )}
            </div>
          )}
          {cards && shown.length > 0 && (
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((c) => (
                <CollectorTile
                  key={c.username}
                  card={c}
                  shardsById={shardsById}
                  editionsById={editions}
                  isMe={!!profile && profile.username === c.username}
                  match={matches.get(c.username)}
                />
              ))}
            </div>
          )}
        </div>
        <div className="lg:sticky lg:top-20 lg:self-start">
          <ActivityFeed shardsById={shardsById} />
        </div>
      </div>
    </>
  );
}

/** Your own way in: your page if public, else how to get listed. */
function YourPageLink() {
  const { user, profile } = useAuth();
  const pill =
    "inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90";
  if (!user) {
    return (
      <Link href="/signin/" className={pill}>
        Sign in to share yours
      </Link>
    );
  }
  if (!profile?.username) {
    return (
      <Link href="/welcome/" className={pill}>
        Choose a username to join
      </Link>
    );
  }
  if (!profile.is_public) {
    return (
      <div className="max-w-xs text-right">
        <Link href="/account/" className={pill}>
          Make your collection public
        </Link>
        <p className="mt-2 text-xs text-white/50">Yours is private, so it isn&apos;t listed here.</p>
      </div>
    );
  }
  return (
    <Link href={collectorHref(profile.username)} className={pill}>
      View your page
    </Link>
  );
}

/**
 * A collector's card in the directory: their showcase in the layout and on
 * the background they picked. `preview` draws it without a link (for the
 * Card tab in My Collection).
 */
export function CollectorTile({
  card,
  shardsById,
  editionsById,
  isMe,
  match,
  preview = false,
}: {
  card: CollectorCard;
  shardsById: Map<number, CatalogShard>;
  /** For cards that show Limited Editions. */
  editionsById?: Map<number, Edition> | null;
  isMe: boolean;
  /** What the signed-in visitor could swap with this collector. */
  match?: TradeMatch;
  preview?: boolean;
}) {
  const plates = card.showcase_ids
    .map((id) => shardsById.get(id))
    .filter((s): s is CatalogShard => !!s && !!s.image_url && s.image_status !== "broken");
  const name = card.display_name || `@${card.username}`;
  const trades = matchCounts(match ?? NO_MATCH);
  const editionCount = card.edition_count ?? 0;
  const editions = (card.edition_showcase_ids ?? []).flatMap((id) => editionsById?.get(id) ?? []);
  return (
    <div
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface ${
        preview ? "shadow-lg" : "transition-shadow hover:shadow-lg"
      }`}
    >
      <div className="relative h-56 shrink-0 overflow-hidden" style={{ background: cardBackgroundCss(card.card_background) }}>
        {plates.length > 0 ? (
          <MiniShowcase
            shards={plates}
            style={card.card_style ?? card.showcase_style}
            seed={hash(card.username)}
          />
        ) : editionCount > 0 ? (
          <MiniEditions editions={editions} />
        ) : (
          <p className="relative grid h-full place-items-center text-sm text-white/50">Just getting started</p>
        )}
        {isMe && (
          <span className="absolute top-3 left-3 z-[1] rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-ink">
            You
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-3">
          <Avatar name={card.display_name || card.username} size={38} />
          <div className="min-w-0 flex-1">
            <h3 className={`truncate font-semibold ${preview ? "" : "group-hover:text-accent"}`} title={name}>
              {name}
            </h3>
            {card.display_name && <p className="truncate text-xs text-muted">@{card.username}</p>}
          </div>
        </div>
        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
          {/* Someone who only collects Limited Editions isn't shown as having no shards. */}
          {(card.unique_owned > 0 || editionCount === 0) && (
            <>
              <span>
                <strong className="tabular-nums">{card.unique_owned}</strong> shard{card.unique_owned === 1 ? "" : "s"}
              </span>
              <span>
                <strong className="tabular-nums">{card.sets_complete}</strong> set{card.sets_complete === 1 ? "" : "s"} complete
              </span>
            </>
          )}
          {editionCount > 0 && (
            <span>
              <strong className="tabular-nums">{editionCount}</strong> Limited Edition{editionCount === 1 ? "" : "s"}
            </span>
          )}
          {card.idea_count > 0 && (
            <span>
              <strong className="tabular-nums">{card.idea_count}</strong> idea{card.idea_count === 1 ? "" : "s"}
            </span>
          )}
        </p>
        {(trades.forYou > 0 || trades.fromYou > 0) && (
          <p
            className="mt-2.5 inline-flex items-center gap-1.5 self-start rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-emerald-700"
            title="What they'd trade that's on your wishlist · what you'd trade that's on theirs"
          >
            <TradeIcon className="size-3.5 shrink-0" />
            {trades.forYou} for you · {trades.fromYou} for them
          </p>
        )}
        {/* Pinned to the bottom, so buttons line up across a row of cards. */}
        <div className="mt-auto pt-3">
          <div className="flex min-h-8 items-center justify-between gap-3">
            <p className="min-w-0 truncate text-xs text-muted">Active {timeAgo(card.last_active_at)}</p>
            {!isMe && !preview && <FollowButton username={card.username} className="relative z-[3] shrink-0" />}
          </div>
        </div>
      </div>
      {/* One link over the whole tile; the showcase's own plate links are inert. */}
      {!preview && (
        <Link href={collectorHref(card.username)} aria-label={name} className="absolute inset-0 z-[2] rounded-2xl" />
      )}
    </div>
  );
}

/** Up to three Limited Editions, overlapping, on a collector's card. */
function MiniEditions({ editions }: { editions: Edition[] }) {
  return (
    <div className="relative flex h-full items-center justify-center" aria-hidden="true">
      {editions.map((e, i) => (
        <span
          key={e.displate_id}
          className="shadow-[0_6px_18px_rgb(0_0_0/0.45)]"
          style={{
            marginLeft: i ? "-1.75rem" : 0,
            transform: `rotate(${(i - (editions.length - 1) / 2) * 7}deg)`,
          }}
        >
          <EditionImg edition={e} size="small" className="block h-36" />
        </span>
      ))}
    </div>
  );
}

/** The width the full-size showcase is laid out at before scaling down. */
const SHOWCASE_WIDTH = 576;

/**
 * The collector's own showcase, in the layout they picked, drawn at full
 * size and scaled down to fit the tile.
 */
function MiniShowcase({ shards, style, seed }: { shards: CatalogShard[]; style: ShowcaseStyle; seed: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const fit = () => {
      const pad = 0.9; // a little breathing room around the plates
      setScale(Math.min(o.clientWidth / SHOWCASE_WIDTH, o.clientHeight / Math.max(1, i.offsetHeight)) * pad);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={outer} className="absolute inset-0">
      <div
        ref={inner}
        inert
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2"
        style={{
          width: SHOWCASE_WIDTH,
          transform: `translate(-50%, -50%) scale(${scale})`,
          opacity: scale ? 1 : 0,
        }}
      >
        <Showcase shards={shards} style={style} seed={seed} />
      </div>
    </div>
  );
}

/** A steady number from a username, so each collector's Chaos pile stays put. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
