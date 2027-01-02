"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Chip } from "@/components/CatalogBrowser";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { CHIPS_FROM_SM, PhoneSelect } from "@/components/Filters";
import { BandStat, PageBand } from "@/components/PageBand";
import { useAuth } from "@/lib/auth";
import type { CatalogShard } from "@/lib/catalog";
import {
  IDEA_DROP_TYPES,
  loadIdeaCards,
  loadSlots,
  stackArts,
  timeAgo,
  type IdeaCard,
  type SlotArt,
} from "@/lib/ideas";
import { IdeaStacks } from "./IdeaArt";

type Sort = "top" | "new";
type View = "community" | "mine";

/** One side of the Community / Your ideas toggle. */
function ViewTab({
  active,
  onClick,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  count: number | null;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-10 items-center gap-2 rounded-full px-5 font-display text-base font-bold tracking-tight transition-colors ${
        active ? "bg-ink text-white" : "text-ink hover:bg-paper"
      }`}
    >
      {children}
      {count != null && (
        <span className={`text-sm font-semibold ${active ? "text-white/60" : "text-muted"}`}>{count}</span>
      )}
    </button>
  );
}

export function IdeasBrowser({ shards }: { shards: CatalogShard[] }) {
  const { ready, user } = useAuth();
  const shardsById = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const [data, setData] = useState<{
    cards: IdeaCard[];
    slots: Map<number, Map<number, SlotArt>>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("top");
  const [drop, setDrop] = useState<string | null>(null);
  const [view, setView] = useState<View>("community");

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      try {
        const cards = await loadIdeaCards();
        const slots = await loadSlots(cards.map((c) => c.id), shardsById);
        if (!cancelled) {
          setData({ cards, slots });
          setError(null);
        }
      } catch {
        if (!cancelled) setError("Couldn't load set ideas. Try refreshing the page.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, user?.id, shardsById]);

  const community = useMemo(
    () => (data?.cards ?? []).filter((c) => c.status === "published" && !c.hidden),
    [data],
  );
  const mine = useMemo(() => (data?.cards ?? []).filter((c) => c.is_mine), [data]);
  // Signed out (or signed out since) there are no ideas of your own to show.
  const showing: View = user ? view : "community";

  const shown = useMemo(() => {
    const when = (c: IdeaCard) => c.published_at ?? c.updated_at;
    const list = (showing === "mine" ? mine : community).filter((c) => !drop || c.drop_type_code === drop);
    return list.sort((a, b) =>
      sort === "top"
        ? b.like_count - a.like_count || when(b).localeCompare(when(a))
        : when(b).localeCompare(when(a)),
    );
  }, [showing, mine, community, sort, drop]);
  const totalLikes = community.reduce((n, c) => n + c.like_count, 0);

  return (
    <>
      <PageBand className="flex flex-wrap items-end justify-between gap-5 py-6 sm:gap-8 sm:py-10 md:py-14">
        <div className="min-w-0 max-md:w-full">
          <CommunityTabs active="ideas" />
          <h1 className="font-display mt-6 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
            Set ideas
          </h1>
          <p className="mt-3 max-w-xl text-white/60">
            Shard sets collectors would love to see: fan-made
            <span className="max-sm:hidden">, built from real drop structures and art from Displate artists</span>. Mark the
            ones you want.
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-4 sm:mt-7 sm:gap-x-8">
            <BandStat value={data ? community.length : "–"} label="Ideas" />
            <BandStat value={data ? totalLikes : "–"} label="Wants" />
          </dl>
        </div>
        <Link
          href={user ? "/ideas/new/" : "/signin/"}
          className="inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
        >
          {user ? "New idea" : "Sign in to suggest a set"}
        </Link>
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-5 pb-12 sm:pt-10 sm:px-6">
        {error && <p className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {user ? (
              <div className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]" role="group" aria-label="Whose ideas">
                <ViewTab active={showing === "community"} onClick={() => setView("community")} count={data ? community.length : null}>
                  Community
                </ViewTab>
                <ViewTab active={showing === "mine"} onClick={() => setView("mine")} count={data ? mine.length : null}>
                  Your ideas
                </ViewTab>
              </div>
            ) : (
              <h2 className="font-display text-2xl font-bold tracking-tight">Community ideas</h2>
            )}
            <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto">
              <PhoneSelect
                label="Drop type"
                value={drop ?? "all"}
                onChange={(v) => setDrop(v === "all" ? null : v)}
                options={[{ value: "all", label: "All drops" }, ...IDEA_DROP_TYPES.map((d) => ({ value: d.code, label: d.name }))]}
              />
              <PhoneSelect
                label="Sort ideas"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "top", label: "Most wanted" },
                  { value: "new", label: "Newest" },
                ]}
              />
              <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
                <Chip active={drop === null} onClick={() => setDrop(null)}>
                  All drops
                </Chip>
                {IDEA_DROP_TYPES.map((d) => (
                  <Chip key={d.code} active={drop === d.code} onClick={() => setDrop(d.code)}>
                    {d.name}
                  </Chip>
                ))}
              </div>
              <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
                <Chip active={sort === "top"} onClick={() => setSort("top")}>
                  Most wanted
                </Chip>
                <Chip active={sort === "new"} onClick={() => setSort("new")}>
                  Newest
                </Chip>
              </div>
            </div>
          </div>
          {!data && !error && <p className="py-16 text-center text-muted">Loading ideas…</p>}
          {data && shown.length === 0 && (
            <div className="py-16 text-center">
              {showing === "mine" ? (
                <>
                  <p className="font-medium">
                    {drop ? "You have no ideas of this drop type." : "You haven't suggested a set yet."}
                  </p>
                  <Link href="/ideas/new/" className="mt-2 inline-block text-sm font-medium text-accent hover:underline">
                    Start a new idea
                  </Link>
                </>
              ) : (
                <>
                  <p className="font-medium">No set ideas {drop ? "of this drop type " : ""}yet.</p>
                  <p className="mt-1 text-sm text-muted">Pick six designs you&apos;d love as shards and be the first.</p>
                </>
              )}
            </div>
          )}
          {data && <IdeaGrid cards={shown} slots={data.slots} showStatus={showing === "mine"} />}
        </section>
      </div>
    </>
  );
}

export function IdeaGrid({
  cards,
  slots,
  showStatus = false,
}: {
  cards: IdeaCard[];
  slots: Map<number, Map<number, SlotArt>>;
  showStatus?: boolean;
}) {
  return (
    <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c) => (
        <IdeaTile key={c.id} card={c} slots={slots.get(c.id)} showStatus={showStatus} />
      ))}
    </div>
  );
}

function IdeaTile({
  card,
  slots,
  showStatus,
}: {
  card: IdeaCard;
  slots: Map<number, SlotArt> | undefined;
  showStatus: boolean;
}) {
  const cards = stackArts(slots, card.drop_type_code);
  const href = card.status === "draft" ? `/ideas/new/?id=${card.id}` : `/ideas/view/?id=${card.id}`;
  return (
    <Link
      href={href}
      className="group block overflow-hidden rounded-2xl border border-line bg-surface transition-shadow hover:shadow-lg"
    >
      <div className="relative h-60 overflow-hidden bg-night">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(70%_90%_at_50%_30%,rgb(91_60_245/0.4),transparent_70%)]"
        />
        {cards.length > 0 ? (
          <IdeaStacks cards={cards} className="h-full w-full" cardClass="w-20" />
        ) : (
          <p className="relative grid h-full place-items-center text-sm text-white/50">No art yet</p>
        )}
        {showStatus && (card.status === "draft" || card.hidden) && (
          <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-ink">
            {card.hidden ? "Hidden by a moderator" : "Draft"}
          </span>
        )}
      </div>
      <div className="p-4">
        <p className="truncate text-xs font-semibold uppercase tracking-[0.14em] text-accent">
          {card.maker_name ?? "No designs yet"}
        </p>
        <h3 className="mt-1 truncate font-semibold" title={card.title}>
          {card.title}
        </h3>
        <p className="mt-0.5 text-xs text-muted">
          {card.drop_type}
          {card.maker_kind === "artist" && card.maker_name ? ` by ${card.maker_name}` : ""}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
          <span className="truncate">
            {card.author_username ? `@${card.author_username}` : "You"}
            {card.published_at ? ` · ${timeAgo(card.published_at)}` : ""}
          </span>
          {card.status === "published" && (
            <span className={`flex shrink-0 items-center gap-1 ${card.liked_by_me ? "text-rose-600" : ""}`}>
              <HeartIcon filled={card.liked_by_me} /> {card.like_count}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function HeartIcon({ filled = false, size = 14 }: { filled?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
