"use client";

import Link from "next/link";
import { InterestButton } from "../interest/InterestButton";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { RARITY_LABEL, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { collectorHref } from "@/lib/collector";
import {
  countryName,
  formatUsd,
  loadAllOffers,
  OFFER_LABEL,
  useShardValues,
  type ShardOffer,
} from "@/lib/market";
import { Chip } from "../CatalogBrowser";
import { CHIPS_FROM_SM, HALF_ON_PHONE, PhoneSelect, SELECT } from "../Filters";
import { BandStat, PageBand } from "../PageBand";
import { SellGuideButton } from "./SellGuide";
import { ShardArt } from "../ShardTile";
import { ListingLink, MarketArtButton } from "./ShardMarket";
import { EbayBrowser } from "./EbayBrowser";
import { loadAllEbayListings, type EbayMarketListing } from "@/lib/ebay";
import { loadPublicSetOffers, setGroups, type PublicSetOffer, type SetGroup } from "@/lib/setOffers";
import { Tip } from "../guides/Tip";

type Listing = ShardOffer & { updated_at: string };
type Kind = "all" | "sale" | "trade";
type Sort = "newest" | "low" | "high";
type Tab = "collectors" | "ebay";

const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "sale", label: "For sale" },
  { value: "trade", label: "For trade" },
];
const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "low", label: "Lowest price" },
  { value: "high", label: "Highest price" },
];
const RARITIES: RarityCode[] = ["C", "R", "U"];

/**
 * The Shards side of the Marketplace: every shard public collectors have up for sale or trade.
 * Shardfolio only shows who has what; deals happen between collectors.
 */
export function MarketBrowser({ shards, switcher }: { shards: CatalogShard[]; switcher: React.ReactNode }) {
  const { user } = useAuth();
  const mine = useCollection();
  const values = useShardValues();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [setListings_, setSetListings] = useState<PublicSetOffer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [rarity, setRarity] = useState<RarityCode | null>(null);
  const [wishOnly, setWishOnly] = useState(false);
  const [country, setCountry] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [tab, setTab] = useState<Tab>("collectors");
  const [ebay, setEbay] = useState<EbayMarketListing[] | null>(null);
  const [ebayError, setEbayError] = useState(false);

  // The eBay tab can be linked to (/market/#ebay).
  useEffect(() => {
    const fromHash = () => setTab(window.location.hash === "#ebay" ? "ebay" : "collectors");
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const chooseTab = (t: Tab) => {
    setTab(t);
    history.replaceState(null, "", t === "ebay" ? "#ebay" : window.location.pathname + window.location.search);
  };

  useEffect(() => {
    loadAllEbayListings()
      .then(setEbay)
      .catch(() => setEbayError(true));
  }, []);

  useEffect(() => {
    loadAllOffers()
      .then(setListings)
      .catch(() => setError("Couldn't load the marketplace. Please try again later."));
    loadPublicSetOffers().then(setSetListings);
  }, []);
  const groups = useMemo(() => setGroups(shards), [shards]);
  const allSets = useMemo(() => setListings_.filter((o) => groups.has(o.key)), [setListings_, groups]);

  const byId = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const all = useMemo(
    () => (listings ?? []).filter((l) => byId.has(l.shard_id)),
    [listings, byId],
  );
  const countries = useMemo(
    () =>
      [...new Set([...all, ...allSets].map((l) => l.ships_from).filter((c): c is string => !!c))].sort(
        (a, b) => countryName(a).localeCompare(countryName(b)),
      ),
    [all, allSets],
  );

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = all.filter((l) => {
      const s = byId.get(l.shard_id)!;
      if (kind === "sale" && l.offer === "trade") return false;
      if (kind === "trade" && l.offer === "sale") return false;
      if (rarity && s.rarity_code !== rarity) return false;
      if (wishOnly && !mine.get(l.shard_id).on_wishlist) return false;
      if (country && l.ships_from !== country) return false;
      if (
        needle &&
        ![s.display_name, s.creator, s.set_name, s.item_code, l.username, l.display_name ?? ""].some((v) =>
          v.toLowerCase().includes(needle),
        )
      )
        return false;
      return true;
    });
    if (sort === "newest") return list;
    // Offers without a price (trade only, or "make an offer") go last.
    const price = (l: Listing) => l.asking_price ?? (sort === "low" ? Infinity : -Infinity);
    return [...list].sort((a, b) => (sort === "low" ? price(a) - price(b) : price(b) - price(a)));
  }, [all, byId, q, kind, rarity, wishOnly, country, sort, mine]);

  const shownSets = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = allSets.filter((o) => {
      const g = groups.get(o.key)!;
      if (kind === "sale" && o.offer === "trade") return false;
      if (kind === "trade" && o.offer === "sale") return false;
      // A whole set has every rarity; a Limited Drop finish set has one.
      if (rarity && o.rarity_code && o.rarity_code !== rarity) return false;
      if (wishOnly && !g.shards.some((s) => mine.get(s.shard_id).on_wishlist)) return false;
      if (country && o.ships_from !== country) return false;
      if (
        needle &&
        ![g.label, g.creator, o.username, o.display_name ?? "", ...g.shards.map((s) => s.display_name)].some((v) =>
          v.toLowerCase().includes(needle),
        )
      )
        return false;
      return true;
    });
    if (sort === "newest") return [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const price = (o: PublicSetOffer) => o.price ?? (sort === "low" ? Infinity : -Infinity);
    return [...list].sort((a, b) => (sort === "low" ? price(a) - price(b) : price(b) - price(a)));
  }, [allSets, groups, q, kind, rarity, wishOnly, country, sort, mine]);

  const collectors = new Set([...all, ...allSets].map((l) => l.username)).size;
  const forSale = all.filter((l) => l.offer !== "trade").length;
  const forTrade = all.filter((l) => l.offer !== "sale").length;

  return (
    <>
      <PageBand className="flex flex-wrap items-end justify-between gap-5 py-6 sm:gap-8 sm:py-10 md:py-14">
        <div className="max-md:w-full">
          {switcher}
          <h1 className="font-display text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
            Marketplace
          </h1>
          <p className="mt-3 max-w-xl text-white/60">
            Shards collectors have up for sale or trade. <span className="max-sm:hidden">Find what you&rsquo;re
            chasing, then reach out to the collector:</span> Shardfolio doesn&rsquo;t handle deals or payments.
          </p>
          {/* Phones leave out the two the tabs below show. */}
          <dl className="mt-5 flex flex-wrap gap-x-5 gap-y-4 min-[360px]:gap-x-6 sm:mt-7 sm:gap-x-8">
            <BandStat value={listings ? all.length : "–"} label="Offers" wide />
            <BandStat value={listings ? forSale : "–"} label="For sale" />
            <BandStat value={listings ? forTrade : "–"} label="For trade" />
            {allSets.length > 0 && <BandStat value={allSets.length} label="Whole sets" short="Sets" />}
            <BandStat value={listings ? collectors : "–"} label="Collectors" />
            {ebay && ebay.length > 0 && <BandStat value={ebay.length} label="On eBay" wide />}
          </dl>
        </div>
        <div className="max-w-xs text-sm text-white/60">
          {user ? (
            <div className="flex flex-col items-start gap-2.5">
              <SellGuideButton />
              <span className="max-sm:hidden">Offer your spares here, or get an eBay listing written for you.</span>
            </div>
          ) : (
            <>
              <Link href="/signin/" className="font-medium text-white underline-offset-2 hover:underline">
                Sign in
              </Link>{" "}
              to offer your own spares<span className="max-sm:hidden"> and see which offers are on your wishlist</span>.
            </>
          )}
        </div>
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-4 sm:pt-8 pb-12 sm:px-6">
        <Tip fold id="tip-interested" title="Found one you want?" signedIn={null} className="mb-4 sm:mb-6">
          Press <strong>I&rsquo;m interested</strong> on an offer. The collector gets a ping with your Discord username
          and can message you there, and you&rsquo;ll see in your bell when they have. Add your Discord under Contact on
          your account page first. Shardfolio doesn&rsquo;t handle the deal itself, so read the safety tips before you
          pay or ship.
        </Tip>
        <div className="mb-6 flex gap-1 border-b border-line" role="tablist" aria-label="Where offers come from">
          {(
            [
              ["collectors", "From collectors", listings ? all.length + allSets.length : null],
              ["ebay", "On eBay", ebay ? ebay.length : null],
            ] as const
          ).map(([t, label, n]) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => chooseTab(t)}
              className={`-mb-px border-b-2 px-4 pb-3 text-sm font-semibold ${tab === t ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {label}
              {n !== null && <span className="ml-1.5 font-normal text-muted tabular-nums">{n}</span>}
            </button>
          ))}
        </div>

        {tab === "ebay" ? (
          <EbayBrowser shards={shards} list={ebay} error={ebayError} />
        ) : (
        <>
        {error && <p className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="w-full sm:w-[calc(100%-12rem)]">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search shard, brand, item code or collector"
              aria-label="Search offers"
              className="h-10 w-full max-w-sm rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
            />
          </div>
          <div className={`${HALF_ON_PHONE} max-sm:order-last sm:ml-auto`}>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            aria-label="Sort offers"
            className={SELECT}
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          </div>
          <PhoneSelect label="Offer type" value={kind} onChange={setKind} options={KINDS} />
          <PhoneSelect
            label="Rarity"
            value={rarity ?? "all"}
            onChange={(v) => setRarity(v === "all" ? null : (v as RarityCode))}
            options={[{ value: "all", label: "All rarities" }, ...RARITIES.map((r) => ({ value: r, label: RARITY_LABEL[r] }))]}
          />
          {user && (
            <PhoneSelect
              label="Wishlist"
              value={wishOnly ? "wish" : "any"}
              onChange={(v) => setWishOnly(v === "wish")}
              options={[
                { value: "any", label: "Any shard" },
                { value: "wish", label: "On my wishlist" },
              ]}
            />
          )}
          <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
            {KINDS.map((k) => (
              <Chip key={k.value} active={kind === k.value} onClick={() => setKind(k.value)}>
                {k.label}
              </Chip>
            ))}
          </div>
          <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
            <Chip active={rarity === null} onClick={() => setRarity(null)}>
              All rarities
            </Chip>
            {RARITIES.map((r) => (
              <Chip key={r} active={rarity === r} onClick={() => setRarity(rarity === r ? null : r)}>
                {RARITY_LABEL[r]}
              </Chip>
            ))}
          </div>
          {user && (
            <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
              <Chip active={wishOnly} onClick={() => setWishOnly(!wishOnly)} ariaPressed>
                On my wishlist
              </Chip>
            </div>
          )}
          {countries.length > 0 && (
            <div className={HALF_ON_PHONE}>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              aria-label="Ships from"
              className={SELECT}
            >
              <option value="">From anywhere</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  From {countryName(c)}
                </option>
              ))}
            </select>
            </div>
          )}
        </div>

        {!listings && !error && <p className="py-16 text-center text-muted">Loading offers…</p>}
        {shownSets.length > 0 && (
          <section className="mt-8">
            <h2 className="font-display text-2xl font-bold">Whole sets</h2>
            <p className="mt-1 text-sm text-muted">Complete sets offered together, at one price for the set.</p>
            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {shownSets.map((o) => (
                <SetOfferTile key={o.id} offer={o} group={groups.get(o.key)!} />
              ))}
            </div>
            {shown.length > 0 && <h2 className="font-display mt-12 text-2xl font-bold">Single shards</h2>}
          </section>
        )}
        {listings && shown.length === 0 && shownSets.length === 0 && (
          <div className="py-16 text-center">
            <p className="font-medium">
              {all.length + allSets.length === 0 ? "Nothing on offer yet." : "No offers match those filters."}
            </p>
            {all.length + allSets.length === 0 && (
              <p className="mt-1 text-sm text-muted">
                Open any shard you own and choose <strong>Offer for trade or sale</strong> to be the
                first.
              </p>
            )}
          </div>
        )}
        {shown.length > 0 && (
          <div className="mt-8 tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {shown.map((l) => (
              <OfferTile
                key={`${l.username}-${l.shard_id}`}
                listing={l}
                shard={byId.get(l.shard_id)!}
                value={values?.get(l.shard_id)?.value ?? null}
                wanted={mine.get(l.shard_id).on_wishlist}
              />
            ))}
          </div>
        )}
        </>
        )}
      </div>
    </>
  );
}

/** A whole set on offer: a fan of its art, the price and who has it. */
export function SetOfferTile({ offer: o, group: g }: { offer: PublicSetOffer; group: SetGroup }) {
  const fan = g.shards.slice(0, 5);
  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <Link href={`/sets/${g.slug}/`} className="group block">
        <div className="flex h-36 items-end justify-center">
          {fan.map((s, i) => (
            <div
              key={s.shard_id}
              className="w-20 shrink-0 transition-transform group-hover:-translate-y-1"
              style={{
                marginLeft: i ? "-1.75rem" : 0,
                transform: `rotate(${(i - (fan.length - 1) / 2) * 6}deg)`,
                zIndex: i,
              }}
            >
              <ShardArt shard={s} width={160} />
            </div>
          ))}
        </div>
        <p className="mt-4 truncate font-semibold group-hover:text-accent" title={g.label}>
          {g.label}
        </p>
      </Link>
      <p className="truncate text-xs text-muted">
        {g.creator} · {g.shards.length} {g.shards.length === 1 ? "shard" : "shards"}
      </p>
      <p className="mt-2 text-sm">
        <span className="font-medium">{OFFER_LABEL[o.offer]}</span>
        {o.price != null && <span className="font-semibold tabular-nums"> · {formatUsd(o.price)} the set</span>}
        {o.quantity > 1 && <span className="text-muted"> · ×{o.quantity} sets</span>}
      </p>
      <p className="mt-1 truncate text-xs text-muted">
        <Link href={`${collectorHref(o.username)}#contact`} className="font-medium text-ink hover:text-accent hover:underline">
          {o.display_name || `@${o.username}`}
        </Link>
        {o.is_mine && " (you)"}
        {o.ships_from && ` · ${countryName(o.ships_from)}`}
      </p>
      <InterestButton
        username={o.username}
        name={g.label}
        target={{ setId: o.set_id, rarityCode: o.rarity_code }}
        offer={o.offer}
        isMine={o.is_mine}
        className="mt-2 inline-block"
      />
    </article>
  );
}

function OfferTile({
  listing: l,
  shard,
  value,
  wanted,
}: {
  listing: Listing;
  shard: CatalogShard;
  value: number | null;
  wanted: boolean;
}) {
  return (
    <figure className="group relative min-w-0">
      <MarketArtButton shard={shard}>
        <ShardArt shard={shard} width={400} tag />
      </MarketArtButton>
      <figcaption className="mt-3 space-y-1 px-0.5">
        <p className="truncate text-sm font-semibold leading-tight" title={shard.display_name}>
          {shard.display_name}
        </p>
        <p className="truncate text-xs text-muted" title={`${shard.creator} · ${shard.set_name}`}>
          {shard.creator} · {shard.item_code}
        </p>
        <p className="text-sm">
          <span className="font-medium">{OFFER_LABEL[l.offer]}</span>
          {l.asking_price != null && (
            <span className="font-semibold tabular-nums"> · {formatUsd(l.asking_price)}</span>
          )}
          {l.quantity > 1 && <span className="text-muted"> · ×{l.quantity}</span>}
        </p>
        {l.listing_url && (
          <p className="text-xs">
            <ListingLink url={l.listing_url} />
          </p>
        )}
        {value != null && <p className="text-xs text-muted tabular-nums">Value {formatUsd(value)}</p>}
        <p className="truncate text-xs text-muted">
          <Link href={`${collectorHref(l.username)}#contact`} className="font-medium text-ink hover:text-accent hover:underline">
            {l.display_name || `@${l.username}`}
          </Link>
          {l.is_mine && " (you)"}
          {l.ships_from && ` · ${countryName(l.ships_from)}`}
        </p>
        <InterestButton
          username={l.username}
          name={`${shard.display_name} (${shard.item_code})`}
          target={{ shardId: shard.shard_id }}
          offer={l.offer}
          isMine={l.is_mine}
        />
        {wanted && <p className="text-xs font-medium text-emerald-700">On your wishlist</p>}
      </figcaption>
    </figure>
  );
}
