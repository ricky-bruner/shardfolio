"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RARITY_LABEL, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { ago, listedOn, totalUsd, type EbayMarketListing } from "@/lib/ebay";
import { EbayPrice } from "./ShardMarket";
import { countryName } from "@/lib/market";
import { useAuth } from "@/lib/auth";
import { Chip } from "../CatalogBrowser";
import { CHIPS_FROM_SM, HALF_ON_PHONE, PhoneSelect, SELECT } from "../Filters";
import { openMarket } from "./ShardMarket";
import { isFrom, ShipsFromSelect, useShipsFrom } from "./ShipsFrom";

type Sort = "newest" | "low" | "high" | "ending";
const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "low", label: "Lowest price" },
  { value: "high", label: "Highest price" },
  { value: "ending", label: "Auctions ending soon" },
];
const RARITIES: RarityCode[] = ["C", "R", "U"];
const PAGE = 60;

const total = totalUsd;

/** A set a whole-set listing matched: its name, page and shards. */
type SetInfo = { name: string; slug: string; creator: string; shards: CatalogShard[] };

/** Current eBay listings for shards, from the ebay-sync job. */
export function EbayBrowser({
  shards,
  list,
  error,
}: {
  shards: CatalogShard[];
  list: EbayMarketListing[] | null;
  error: boolean;
}) {
  const { user } = useAuth();
  const mine = useCollection();
  const [q, setQ] = useState("");
  const [matchedOnly, setMatchedOnly] = useState(false);
  const [rarity, setRarity] = useState<RarityCode | null>(null);
  const [wishOnly, setWishOnly] = useState(false);
  const from = useShipsFrom();
  const [sort, setSort] = useState<Sort>("newest");
  const [limit, setLimit] = useState(PAGE);

  const byId = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const bySet = useMemo(() => {
    const m = new Map<number, SetInfo>();
    for (const s of shards) {
      const i = m.get(s.set_id) ?? { name: s.set_name, slug: s.set_slug, creator: s.creator, shards: [] };
      i.shards.push(s);
      m.set(s.set_id, i);
    }
    return m;
  }, [shards]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = (list ?? []).filter((l) => {
      const s = l.shard_id ? byId.get(l.shard_id) : undefined;
      const set = l.set_id ? bySet.get(l.set_id) : undefined;
      const lot = lotOf(l, byId);
      if ((matchedOnly || rarity || wishOnly) && !s && !set && !lot.length) return false;
      if (rarity && (lot.length ? !lot.some((x) => x.rarity_code === rarity) : (s?.rarity_code ?? l.set_rarity) !== rarity)) {
        return false;
      }
      if (wishOnly) {
        const covered = lot.length
          ? lot
          : s
            ? [s]
            : (set?.shards ?? []).filter((x) => !l.set_rarity || x.rarity_code === l.set_rarity);
        if (!covered.some((x) => mine.get(x.shard_id).on_wishlist)) return false;
      }
      if (!isFrom(l.country, from)) return false;
      if (sort === "ending" && !l.auction) return false;
      if (
        needle &&
        ![
          l.title,
          s?.display_name ?? "",
          s?.creator ?? set?.creator ?? "",
          s?.item_code ?? "",
          set?.name ?? "",
          ...lot.flatMap((x) => [x.display_name, x.creator, x.item_code]),
        ].some(
          (v) => v.toLowerCase().includes(needle),
        )
      )
        return false;
      return true;
    });
    if (sort === "low") return [...out].sort((a, b) => total(a) - total(b));
    if (sort === "high") return [...out].sort((a, b) => (total(b) === Infinity ? -1 : total(b)) - (total(a) === Infinity ? -1 : total(a)));
    if (sort === "ending") return [...out].sort((a, b) => (a.ends_at ?? "").localeCompare(b.ends_at ?? ""));
    return out; // already newest first
  }, [list, byId, bySet, q, matchedOnly, rarity, wishOnly, from, sort, mine]);

  const checked = (list ?? []).reduce((a, l) => (l.last_seen_at > a ? l.last_seen_at : a), "");
  const matched = (list ?? []).filter(
    (l) => (l.shard_id && byId.has(l.shard_id)) || (l.set_id && bySet.has(l.set_id)) || lotOf(l, byId).length > 0,
  ).length;
  const reset = () => setLimit(PAGE);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            reset();
          }}
          placeholder="Search listing titles, shard or brand"
          aria-label="Search eBay listings"
          className="h-10 w-full max-w-sm rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
        />
        <PhoneSelect
          label="Show"
          value={wishOnly ? "wish" : matchedOnly ? "matched" : "all"}
          onChange={(v) => {
            setMatchedOnly(v !== "all");
            setWishOnly(v === "wish");
            reset();
          }}
          options={[
            { value: "all", label: "All listings" },
            { value: "matched", label: "Matched only" },
            ...(user ? [{ value: "wish", label: "On my wishlist" }] : []),
          ]}
        />
        <PhoneSelect
          label="Rarity"
          value={rarity ?? "all"}
          onChange={(v) => {
            setRarity(v === "all" ? null : (v as RarityCode));
            reset();
          }}
          options={[{ value: "all", label: "All rarities" }, ...RARITIES.map((r) => ({ value: r, label: RARITY_LABEL[r] }))]}
        />
        <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
          <Chip
            active={matchedOnly}
            onClick={() => {
              setMatchedOnly(!matchedOnly);
              reset();
            }}
            ariaPressed
          >
            Matched
          </Chip>
        </div>
        <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
          <Chip active={rarity === null} onClick={() => setRarity(null)}>
            All rarities
          </Chip>
          {RARITIES.map((r) => (
            <Chip
              key={r}
              active={rarity === r}
              onClick={() => {
                setRarity(rarity === r ? null : r);
                reset();
              }}
            >
              {RARITY_LABEL[r]}
            </Chip>
          ))}
        </div>
        {user && (
          <div className={`${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`}>
            <Chip
              active={wishOnly}
              onClick={() => {
                setWishOnly(!wishOnly);
                reset();
              }}
              ariaPressed
            >
              On my wishlist
            </Chip>
          </div>
        )}
        {list && list.length > 0 && <ShipsFromSelect list={list} onChange={reset} />}
        <div className={`${HALF_ON_PHONE} sm:ml-auto`}>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as Sort);
            reset();
          }}
          aria-label="Sort eBay listings"
          className={SELECT}
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        </div>
      </div>

      {list && (
        <p className="mt-4 text-xs text-muted">
          {list.length} listings on eBay US, UK and Europe, {matched} matched to a shard or set by title · checked {ago(checked)}.
          Rarity and wishlist filters only cover matched listings. Shardfolio isn&rsquo;t connected to the
          sellers: check the photos before you buy.
        </p>
      )}

      {error && <p className="py-16 text-center text-muted">Couldn&rsquo;t load eBay listings. Please try again later.</p>}
      {!list && !error && <p className="py-16 text-center text-muted">Loading eBay listings…</p>}
      {list && shown.length === 0 && (
        <p className="py-16 text-center font-medium">
          {list.length === 0 ? "No eBay listings yet." : "No listings match those filters."}
        </p>
      )}

      {shown.length > 0 && (
        <div className="mt-6 tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {shown.slice(0, limit).map((l) => (
            <EbayTile
              key={l.item_id}
              listing={l}
              shard={l.shard_id ? byId.get(l.shard_id) : undefined}
              set={l.set_id ? bySet.get(l.set_id) : undefined}
              lot={lotOf(l, byId)}
            />
          ))}
        </div>
      )}
      {shown.length > limit && (
        <div className="mt-10 text-center">
          <button
            type="button"
            onClick={() => setLimit(limit + PAGE)}
            className="h-10 rounded-full border border-ink/15 bg-surface px-5 text-sm font-medium hover:border-ink"
          >
            Show more ({shown.length - limit} left)
          </button>
        </div>
      )}
    </>
  );
}

function shortDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The catalog shards a lot listing covers (none for other listings). */
function lotOf(l: EbayMarketListing, byId: Map<number, CatalogShard>) {
  return (l.lot_shard_ids ?? []).flatMap((id) => byId.get(id) ?? []);
}

function EbayTile({
  listing: l,
  shard,
  set,
  lot,
}: {
  listing: EbayMarketListing;
  shard?: CatalogShard;
  set?: SetInfo;
  lot: CatalogShard[];
}) {
  const mine = useCollection();
  const { user } = useAuth();
  const missing = user ? lot.filter((x) => mine.get(x.shard_id).qty_owned === 0).length : 0;
  return (
    <EbayCard listing={l}>
      {shard && (
        <button
          type="button"
          onClick={() => openMarket(shard)}
          className="max-w-full truncate text-left text-xs font-medium text-accent hover:underline"
          title={`${shard.display_name} · ${shard.rarity}`}
        >
          {shard.display_name} · {RARITY_LABEL[shard.rarity_code as RarityCode]} ›
        </button>
      )}
      {set && (
        <Link
          href={`/sets/${set.slug}/`}
          className="block max-w-full truncate text-xs font-medium text-accent hover:underline"
          title={set.name}
        >
          {set.name} · {l.set_rarity ? `${RARITY_LABEL[l.set_rarity as RarityCode]} set` : "whole set"} ›
        </Link>
      )}
      {lot.length > 0 && (
        <>
          <p className="text-xs font-medium">
            Lot of {lot.length}
            {missing > 0 && <span className="font-normal text-muted"> · {missing === lot.length ? "you have none" : `${missing} you don’t have`}</span>}
          </p>
          {lot.map((x) => (
            <button
              key={x.shard_id}
              type="button"
              onClick={() => openMarket(x)}
              className="block max-w-full truncate text-left text-xs font-medium text-accent hover:underline"
              title={`${x.display_name} · ${x.rarity}`}
            >
              {x.display_name} · {RARITY_LABEL[x.rarity_code as RarityCode]} ›
            </button>
          ))}
        </>
      )}
    </EbayCard>
  );
}

/** One listing as a card, linking to eBay; then `children`: what it was matched to. */
export function EbayCard({ listing: l, children }: { listing: EbayMarketListing; children?: React.ReactNode }) {
  return (
    <figure className="min-w-0">
      <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="group block">
        <div className="aspect-square overflow-hidden rounded-xl border border-line bg-paper">
          {l.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={l.image_url}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
            />
          )}
        </div>
        <p className="mt-2.5 line-clamp-2 text-sm leading-snug group-hover:text-accent" title={l.title}>
          {l.title}
        </p>
      </a>
      <figcaption className="mt-1 space-y-0.5 px-0.5">
        <p className="text-sm">
          <EbayPrice listing={l} />
        </p>
        <p className="truncate text-xs text-muted">
          {l.auction ? `Auction${l.ends_at ? ` · ends ${shortDay(l.ends_at)}` : ""}` : l.best_offer ? "Buy now or offer" : "Buy now"}
          {l.country && l.country !== "US" && ` · ${countryName(l.country)}`}
        </p>
        <p className="text-xs text-muted">Listed {shortDay(listedOn(l))}</p>
        {children}
      </figcaption>
    </figure>
  );
}
