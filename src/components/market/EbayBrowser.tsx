"use client";

import { useMemo, useState } from "react";
import { RARITY_LABEL, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { ago, listedOn, type EbayMarketListing } from "@/lib/ebay";
import { countryName, formatUsd } from "@/lib/market";
import { useAuth } from "@/lib/auth";
import { Chip } from "../CatalogBrowser";
import { openMarket } from "./ShardMarket";

type Sort = "newest" | "low" | "high" | "ending";
const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "low", label: "Lowest price" },
  { value: "high", label: "Highest price" },
  { value: "ending", label: "Auctions ending soon" },
];
const RARITIES: RarityCode[] = ["C", "R", "U"];
const PAGE = 60;

const total = (l: EbayMarketListing) => l.price + (l.shipping ?? 0);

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
  const [sort, setSort] = useState<Sort>("newest");
  const [limit, setLimit] = useState(PAGE);

  const byId = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = (list ?? []).filter((l) => {
      const s = l.shard_id ? byId.get(l.shard_id) : undefined;
      if ((matchedOnly || rarity || wishOnly) && !s) return false;
      if (rarity && s?.rarity_code !== rarity) return false;
      if (wishOnly && s && !mine.get(s.shard_id).on_wishlist) return false;
      if (sort === "ending" && !l.auction) return false;
      if (
        needle &&
        ![l.title, s?.display_name ?? "", s?.creator ?? "", s?.item_code ?? ""].some((v) =>
          v.toLowerCase().includes(needle),
        )
      )
        return false;
      return true;
    });
    if (sort === "low") return [...out].sort((a, b) => total(a) - total(b));
    if (sort === "high") return [...out].sort((a, b) => total(b) - total(a));
    if (sort === "ending") return [...out].sort((a, b) => (a.ends_at ?? "").localeCompare(b.ends_at ?? ""));
    return out; // already newest first
  }, [list, byId, q, matchedOnly, rarity, wishOnly, sort, mine]);

  const checked = (list ?? []).reduce((a, l) => (l.last_seen_at > a ? l.last_seen_at : a), "");
  const matched = (list ?? []).filter((l) => l.shard_id && byId.has(l.shard_id)).length;
  const reset = () => setLimit(PAGE);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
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
        <div className="flex gap-1 rounded-full border border-line bg-surface p-1">
          <Chip
            active={matchedOnly}
            onClick={() => {
              setMatchedOnly(!matchedOnly);
              reset();
            }}
            ariaPressed
          >
            Matched to a shard
          </Chip>
        </div>
        <div className="flex gap-1 rounded-full border border-line bg-surface p-1">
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
          <div className="flex gap-1 rounded-full border border-line bg-surface p-1">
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
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as Sort);
            reset();
          }}
          aria-label="Sort eBay listings"
          className="select-pill ml-auto h-10 rounded-full border border-line bg-surface pl-3.5 text-sm outline-none focus:border-accent"
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {list && (
        <p className="mt-4 text-xs text-muted">
          {list.length} listings on eBay US, {matched} matched to a shard by title · checked {ago(checked)}.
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
        <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {shown.slice(0, limit).map((l) => (
            <EbayTile key={l.item_id} listing={l} shard={l.shard_id ? byId.get(l.shard_id) : undefined} />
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

function EbayTile({ listing: l, shard }: { listing: EbayMarketListing; shard?: CatalogShard }) {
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
          <span className="font-semibold tabular-nums">{formatUsd(l.price)}</span>
          <span className="text-xs text-muted">
            {" "}
            {l.shipping === null ? "+ shipping" : l.shipping === 0 ? "free shipping" : `+ ${formatUsd(l.shipping)}`}
          </span>
        </p>
        <p className="truncate text-xs text-muted">
          {l.auction ? `Auction${l.ends_at ? ` · ends ${shortDay(l.ends_at)}` : ""}` : l.best_offer ? "Buy now or offer" : "Buy now"}
          {l.country && l.country !== "US" && ` · ${countryName(l.country)}`}
        </p>
        <p className="text-xs text-muted">Listed {shortDay(listedOn(l))}</p>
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
      </figcaption>
    </figure>
  );
}
