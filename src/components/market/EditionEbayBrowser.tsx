"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { ago, totalUsd } from "@/lib/ebay";
import type { EditionListing } from "@/lib/editionListings";
import { type EditionTier, editionName, editionPath, TIER_LABEL, TIER_SHORT } from "@/lib/editions";
import { useEditionsById, useMyEditions } from "@/lib/myEditions";
import { Chip } from "../CatalogBrowser";
import { CHIPS_FROM_SM, HALF_ON_PHONE, PhoneSelect, SELECT } from "../Filters";
import { EbayCard } from "./EbayBrowser";
import { isFrom, ShipsFromSelect, useShipsFrom } from "./ShipsFrom";

type Sort = "newest" | "low" | "high" | "ending";
const TIERS: { value: EditionTier | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "standard", label: TIER_SHORT.standard },
  { value: "ultra", label: TIER_SHORT.ultra },
  { value: "lumino", label: TIER_SHORT.lumino },
];
const GROUP = `${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`;
const PAGE = 60;

/** Current eBay listings matched to a Limited Edition. */
export function EditionEbayBrowser({ list }: { list: EditionListing[] }) {
  const { user } = useAuth();
  const { wishes } = useMyEditions();
  const { editions, failed } = useEditionsById(useMemo(() => list.map((l) => l.displate_id), [list]));
  const [q, setQ] = useState("");
  const [tier, setTier] = useState<EditionTier | "all">("all");
  const [wishOnly, setWishOnly] = useState(false);
  const from = useShipsFrom();
  const [sort, setSort] = useState<Sort>("newest");
  const [limit, setLimit] = useState(PAGE);

  if (failed) return <p className="py-16 text-center text-muted">Couldn&rsquo;t load eBay listings. Please try again later.</p>;
  if (!editions) return <p className="py-16 text-center text-muted">Loading eBay listings…</p>;

  const needle = q.trim().toLowerCase();
  const all = list.flatMap((listing) => {
    const edition = editions.get(listing.displate_id);
    return edition ? [{ listing, edition }] : [];
  });
  const shown = all.filter(
    ({ listing: l, edition: e }) =>
      (tier === "all" || e.tier === tier) &&
      (!wishOnly || wishes.has(e.displate_id)) &&
      isFrom(l.country, from) &&
      (sort !== "ending" || l.auction) &&
      [l.title, editionName(e), e.maker_name].some((v) => v.toLowerCase().includes(needle)),
  );
  if (sort === "low") shown.sort((a, b) => totalUsd(a.listing) - totalUsd(b.listing) || 0);
  if (sort === "high") {
    // Listings without a dollar price go last either way.
    const usd = (l: EditionListing) => (l.price_usd === null ? -1 : totalUsd(l));
    shown.sort((a, b) => usd(b.listing) - usd(a.listing));
  }
  if (sort === "ending") shown.sort((a, b) => (a.listing.ends_at ?? "").localeCompare(b.listing.ends_at ?? ""));
  const checked = list.reduce((a, l) => (l.last_seen_at > a ? l.last_seen_at : a), "");

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search listing titles, edition or brand"
          aria-label="Search eBay listings"
          className="h-10 w-full max-w-sm rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
        />
        <PhoneSelect label="Tier" value={tier} onChange={setTier} options={TIERS} />
        <div className={GROUP}>
          {TIERS.map((t) => (
            <Chip key={t.value} ariaPressed active={tier === t.value} onClick={() => setTier(t.value)}>
              {t.value === "all" ? t.label : <span title={TIER_LABEL[t.value]}>{t.label}</span>}
            </Chip>
          ))}
        </div>
        {user && (
          <>
            <PhoneSelect
              label="Wishlist"
              value={wishOnly ? "wish" : "any"}
              onChange={(v) => setWishOnly(v === "wish")}
              options={[
                { value: "any", label: "Any edition" },
                { value: "wish", label: "On my wishlist" },
              ]}
            />
            <div className={GROUP}>
              <Chip active={wishOnly} onClick={() => setWishOnly(!wishOnly)} ariaPressed>
                On my wishlist
              </Chip>
            </div>
          </>
        )}
        {all.length > 0 && <ShipsFromSelect list={all.map((x) => x.listing)} onChange={() => setLimit(PAGE)} />}
        <div className={`${HALF_ON_PHONE} sm:ml-auto`}>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort eBay listings" className={SELECT}>
            <option value="newest">Newest</option>
            <option value="low">Lowest price</option>
            <option value="high">Highest price</option>
            <option value="ending">Auctions ending soon</option>
          </select>
        </div>
      </div>

      {all.length > 0 && (
        <p className="mt-4 text-xs text-muted">
          Listings on eBay US, UK and Europe, matched to an edition by title · checked {ago(checked)}. Shardfolio isn&rsquo;t
          connected to the sellers: check the photos before you buy.
        </p>
      )}
      {shown.length === 0 ? (
        <p className="py-16 text-center font-medium">
          {all.length === 0 ? "No Limited Editions on eBay right now." : "No listings match those filters."}
        </p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {shown.slice(0, limit).map(({ listing: l, edition: e }) => (
            <EbayCard key={l.item_id} listing={l}>
              <Link
                href={editionPath(e.displate_id)}
                className="block max-w-full truncate text-xs font-medium text-accent hover:underline"
                title={`${editionName(e)} · ${TIER_LABEL[e.tier]}`}
              >
                {editionName(e)} · {TIER_SHORT[e.tier]} ›
              </Link>
            </EbayCard>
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
