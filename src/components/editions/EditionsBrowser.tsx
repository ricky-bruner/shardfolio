"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Chip } from "@/components/CatalogBrowser";
import { HALF_ON_PHONE, SELECT } from "@/components/Filters";
import { Tip } from "@/components/guides/Tip";
import { BrowseTabs } from "@/components/BandTabs";
import { BandStat, PageBand } from "@/components/PageBand";
import { type Edition, type EditionTier, editionName, editionYear, runOrder } from "@/lib/editions";
import { loadEditionOffers } from "@/lib/editionOffers";
import { timeAgo } from "@/lib/ideas";
import { formatUsd } from "@/lib/market";
import { EditionTile } from "./EditionTile";
import { TierGuide } from "./TierGuide";
import { useLiveEditions } from "./useLiveEditions";

type Sort = "new" | "old" | "small";
type Sale = "" | "open" | "closed" | "offered";

const GRID = "mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5";
const PAGE = 60;

export function EditionsBrowser({ editions: built }: { editions: Edition[] }) {
  const editions = useLiveEditions(built);
  const [q, setQ] = useState("");
  const [tier, setTier] = useState<EditionTier | null>(null);
  const [maker, setMaker] = useState("");
  const [year, setYear] = useState("");
  const [sale, setSale] = useState<Sale>("");
  const [sort, setSort] = useState<Sort>("new");
  const [limit, setLimit] = useState(PAGE);
  // What collectors have up for trade or sale: "2 on offer · from $95".
  const [offers, setOffers] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    loadEditionOffers()
      .then((list) => {
        const by = new Map<number, (number | null)[]>();
        for (const o of list ?? []) by.set(o.displate_id, [...(by.get(o.displate_id) ?? []), o.asking_price]);
        setOffers(
          new Map(
            [...by].map(([id, asking]) => {
              const prices = asking.filter((p) => p !== null);
              const low = prices.length ? ` · ${asking.length > 1 ? "from " : ""}${formatUsd(Math.min(...prices))}` : "";
              return [id, `${asking.length} on offer${low}`];
            }),
          ),
        );
      })
      // The gallery is fine without them.
      .catch(() => {});
  }, []);

  const active = useMemo(
    () =>
      editions
        .filter((e) => e.status === "active" || e.status === "early")
        .sort((a, b) => (a.ends_at ?? "9").localeCompare(b.ends_at ?? "9")),
    [editions],
  );
  const upcoming = useMemo(
    () => editions.filter((e) => e.status === "upcoming").sort((a, b) => a.released_at.localeCompare(b.released_at)),
    [editions],
  );
  const [brands, artists] = useMemo(() => {
    const names = (licensed: boolean) =>
      [...new Set(editions.filter((e) => e.licensed === licensed).map((e) => e.maker_name))].sort((a, b) => a.localeCompare(b));
    return [names(true), names(false)];
  }, [editions]);
  const years = useMemo(
    () => [...new Set(editions.map((e) => editionYear(e.released_at)))].sort().reverse(),
    [editions],
  );

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = editions.filter(
      (e) =>
        (!tier || e.tier === tier) &&
        (!maker || e.maker_name === maker) &&
        (!year || editionYear(e.released_at) === year) &&
        (!sale ||
          (sale === "offered"
            ? offers.has(e.displate_id)
            : (sale === "open") === ["active", "early", "upcoming"].includes(e.status))) &&
        (!term || [editionName(e), e.title, e.maker_name, e.series?.name ?? ""].some((t) => t.toLowerCase().includes(term))),
    );
    const by: Record<Sort, (a: Edition, b: Edition) => number> = {
      new: (a, b) => b.released_at.localeCompare(a.released_at),
      old: (a, b) => a.released_at.localeCompare(b.released_at),
      small: (a, b) => runOrder(a) - runOrder(b) || b.released_at.localeCompare(a.released_at),
    };
    return list.sort(by[sort]);
  }, [editions, q, tier, maker, year, sale, sort, offers]);

  const filtered = !!(q.trim() || tier || maker || year || sale);
  const clear = () => {
    setQ("");
    setTier(null);
    setMaker("");
    setYear("");
    setSale("");
  };
  // The oldest look among current drops, so the date holds for all of them.
  const checked = active.map((e) => e.checked_at).sort()[0];

  return (
    <>
      <PageBand className="py-6 sm:py-10 md:py-14">
        <BrowseTabs active="editions" />
        <h1 className="font-display text-4xl leading-[0.95] font-extrabold tracking-tight max-md:mt-6 sm:text-5xl">Limited Editions</h1>
        <p className="mt-3 max-w-xl text-white/60">
          Every Limited (LE) and Ultra Limited (ULE) Edition Displate we know of, and the light-up Luminos
          <span className="max-sm:hidden">, now discontinued. Each is a numbered run with special finishes</span>.
        </p>
        <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-4 sm:mt-7 sm:gap-x-8">
          <BandStat value={editions.length} label="Editions" />
          <BandStat value={editions.filter((e) => e.tier === "ultra").length} label="Ultra Limited" short="Ultra" />
          <BandStat value={brands.length + artists.length} label="Brands & artists" short="Makers" />
          <BandStat value={active.length} label="On sale now" short="On sale" />
        </dl>
        <p className="mt-5 text-sm text-white/60 sm:mt-6">
          Looking for Limited Drop<span className="max-sm:hidden"> Shard</span>s? They&rsquo;re with the{" "}
          <Link href="/shards/#limited-drops" className="font-medium text-[#c7b4ff] hover:underline">
            Shards
          </Link>
          .
        </p>
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
        <Tip fold id="tip-editions" title="Mark the ones you own" className="mb-5 sm:mb-8">
          Press <strong>+ Own</strong> on each one you have, then <strong>✓ Owned</strong> to add your copy&rsquo;s number,
          condition, box and certificate. The list button adds one to your wishlist, and clicking the art shows its
          finishes, values and who has one on offer.
        </Tip>
        {editions.length === 0 && (
          <p className="py-16 text-center text-muted">The list of editions is still being filled in. Check back soon.</p>
        )}

        {active.length > 0 && (
          <section aria-labelledby="on-sale" className="mb-10">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="on-sale" className="font-display text-2xl font-bold tracking-tight">
                On sale now
              </h2>
              {/* Worked out in the browser: "3 hours ago" would go stale in a built page. */}
              <p className="text-xs text-muted" suppressHydrationWarning>
                Copies left on Displate, checked {timeAgo(checked)}. Popular drops can go faster.
              </p>
            </div>
            <div className={GRID}>
              {active.map((e) => (
                <EditionTile key={e.displate_id} edition={e} note={offers.get(e.displate_id)} />
              ))}
            </div>
          </section>
        )}

        {upcoming.length > 0 && (
          <section aria-labelledby="coming-soon" className="mb-10">
            <h2 id="coming-soon" className="font-display text-2xl font-bold tracking-tight">
              Coming soon
            </h2>
            <div className={GRID}>
              {upcoming.map((e) => (
                <EditionTile key={e.displate_id} edition={e} />
              ))}
            </div>
          </section>
        )}

        {editions.length > 0 && (
          <section aria-labelledby="all-editions">
            <h2 id="all-editions" className="font-display text-2xl font-bold tracking-tight">
              All editions
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search editions"
                aria-label="Search editions by name, brand or artist"
                className="h-10 w-full rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft sm:w-60"
              />
              <div className={HALF_ON_PHONE}>
                <select
                  aria-label="Brand or artist"
                  value={maker}
                  onChange={(e) => setMaker(e.target.value)}
                  className={`${SELECT} sm:max-w-56`}
                >
                  <option value="">Brands & artists</option>
                  <optgroup label="Brands">
                    {brands.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Artists">
                    {artists.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <div className={HALF_ON_PHONE}>
                <select aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)} className={SELECT}>
                  <option value="">Any year</option>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </div>
              <div className={HALF_ON_PHONE}>
                <select
                  aria-label="Availability"
                  value={sale}
                  onChange={(e) => setSale(e.target.value as Sale)}
                  className={SELECT}
                >
                  <option value="">Any availability</option>
                  <option value="open">On sale or coming</option>
                  <option value="closed">Sold out or ended</option>
                  {offers.size > 0 && <option value="offered">Offered by collectors</option>}
                </select>
              </div>
              <div className={HALF_ON_PHONE}>
                <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={SELECT}>
                  <option value="new">Newest first</option>
                  <option value="old">Oldest first</option>
                  <option value="small">Smallest run</option>
                </select>
              </div>
              <div role="group" aria-label="Tier" className="flex gap-1 rounded-full border border-line bg-surface p-1">
                <Chip ariaPressed active={tier === null} onClick={() => setTier(null)}>
                  All
                </Chip>
                <Chip ariaPressed active={tier === "standard"} onClick={() => setTier("standard")}>
                  Limited
                </Chip>
                <Chip ariaPressed active={tier === "ultra"} onClick={() => setTier("ultra")}>
                  Ultra
                </Chip>
                <Chip ariaPressed active={tier === "lumino"} onClick={() => setTier("lumino")}>
                  Lumino
                </Chip>
              </div>
              {filtered && (
                <button type="button" onClick={clear} className="px-2 text-sm font-medium text-accent hover:underline">
                  Clear filters
                </button>
              )}
            </div>

            <div className="mt-4">
              <TierGuide />
            </div>
            <p className="mt-4 text-sm text-muted" aria-live="polite">
              {shown.length} edition{shown.length === 1 ? "" : "s"}
            </p>
            {shown.length === 0 ? (
              <p className="py-16 text-center font-medium">No editions match these filters.</p>
            ) : (
              <div className={GRID}>
                {shown.slice(0, limit).map((e) => (
                  <EditionTile key={e.displate_id} edition={e} note={offers.get(e.displate_id)} />
                ))}
              </div>
            )}
            {shown.length > limit && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={() => setLimit(limit + PAGE)}
                  className="h-11 rounded-full border border-line bg-surface px-6 font-semibold hover:border-ink"
                >
                  Show more ({shown.length - limit} left)
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
