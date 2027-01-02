"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { type EditionListing, loadEditionListings } from "@/lib/editionListings";
import { byPrice, type EditionOffer, loadEditionOffers } from "@/lib/editionOffers";
import { type EditionTier, editionName, EDITIONS_PATH, TIER_LABEL, TIER_SHORT } from "@/lib/editions";
import { countryName } from "@/lib/market";
import { useEditionsById, useMyEditions } from "@/lib/myEditions";
import { Chip } from "../CatalogBrowser";
import { EditionOfferTile } from "../editions/EditionOffers";
import { CHIPS_FROM_SM, HALF_ON_PHONE, PhoneSelect, SELECT } from "../Filters";
import { BandStat, PageBand } from "../PageBand";
import { EditionEbayBrowser } from "./EditionEbayBrowser";

type Kind = "all" | "sale" | "trade";
type Sort = "newest" | "low" | "high";
const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "sale", label: "For sale" },
  { value: "trade", label: "For trade" },
];
const TIERS: { value: EditionTier | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "standard", label: TIER_SHORT.standard },
  { value: "ultra", label: TIER_SHORT.ultra },
  { value: "lumino", label: TIER_SHORT.lumino },
];
const EBAY_HASH = "#editions-ebay";
const GROUP = `${CHIPS_FROM_SM} max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none]`;

/** The Limited Editions side of the Marketplace: every copy public collectors have up for sale or trade. */
export function EditionMarket({ switcher }: { switcher: React.ReactNode }) {
  const { user } = useAuth();
  const { wishes } = useMyEditions();
  const [offers, setOffers] = useState<EditionOffer[] | null>(null);
  const [error, setError] = useState(false);
  // Null while loading, if it fails, or before the listings migration has run.
  const [ebay, setEbay] = useState<EditionListing[] | null>(null);
  const [tab, setTab] = useState<"collectors" | "ebay">("collectors");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [tier, setTier] = useState<EditionTier | "all">("all");
  const [wishOnly, setWishOnly] = useState(false);
  const [country, setCountry] = useState("");
  const [sort, setSort] = useState<Sort>("newest");

  useEffect(() => {
    loadEditionOffers()
      .then((list) => setOffers(list ?? []))
      .catch(() => setError(true));
    loadEditionListings()
      .then(setEbay)
      .catch(() => undefined);
  }, []);
  // The eBay tab can be linked to (/market/#editions-ebay).
  useEffect(() => {
    const fromHash = () => setTab(window.location.hash === EBAY_HASH ? "ebay" : "collectors");
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const { editions, failed } = useEditionsById(useMemo(() => (offers ?? []).map((o) => o.displate_id), [offers]));

  const loaded = offers !== null && editions !== null;
  const all = useMemo(
    () =>
      (offers ?? []).flatMap((offer) => {
        const edition = editions?.get(offer.displate_id);
        return edition ? [{ offer, edition }] : [];
      }),
    [offers, editions],
  );
  const countries = [...new Set(all.map((x) => x.offer.ships_from).filter((c) => c !== null))].sort((a, b) =>
    countryName(a).localeCompare(countryName(b)),
  );

  const needle = q.trim().toLowerCase();
  const shown = all.filter(
    ({ offer: o, edition: e }) =>
      !(kind === "sale" && o.offer === "trade") &&
      !(kind === "trade" && o.offer === "sale") &&
      (tier === "all" || e.tier === tier) &&
      (!wishOnly || wishes.has(e.displate_id)) &&
      (!country || o.ships_from === country) &&
      [editionName(e), e.title, e.maker_name, o.username, o.display_name ?? ""].some((v) => v.toLowerCase().includes(needle)),
  );
  if (sort === "low") shown.sort((a, b) => byPrice(a.offer, b.offer));
  // Offers without a price go last either way.
  if (sort === "high") shown.sort((a, b) => (b.offer.asking_price ?? -1) - (a.offer.asking_price ?? -1));

  const stat = (n: number) => (loaded ? n : "–");
  return (
    <>
      <PageBand className="flex flex-wrap items-end justify-between gap-5 py-6 sm:gap-8 sm:py-10 md:py-14">
        <div className="max-md:w-full">
          {switcher}
          <h1 className="font-display text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">Marketplace</h1>
          <p className="mt-3 max-w-xl text-white/60">
            Limited Editions collectors have up for sale or trade.{" "}
            <span className="max-sm:hidden">Find what you&rsquo;re chasing, then reach out to the collector:</span> Shardfolio
            doesn&rsquo;t handle deals or payments.
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-5 gap-y-4 min-[360px]:gap-x-6 sm:mt-7 sm:gap-x-8">
            <BandStat value={stat(all.length)} label="Offers" wide={!!ebay} />
            <BandStat value={stat(all.filter((x) => x.offer.offer !== "trade").length)} label="For sale" />
            <BandStat value={stat(all.filter((x) => x.offer.offer !== "sale").length)} label="For trade" />
            <BandStat value={stat(new Set(all.map((x) => x.offer.username)).size)} label="Collectors" />
            {ebay && ebay.length > 0 && <BandStat value={ebay.length} label="On eBay" wide />}
          </dl>
        </div>
        <div className="max-w-xs text-sm text-white/60">
          {user ? (
            <div className="flex flex-col items-start gap-2.5">
              <Link
                href="/collection/#editions"
                className="inline-flex h-10 items-center rounded-full bg-white px-5 text-sm font-semibold text-ink hover:bg-white/90"
              >
                Offer one of yours
              </Link>
              <span className="max-sm:hidden">
                Press <strong className="text-white">Offer</strong> on any you own in My Collection.
              </span>
            </div>
          ) : (
            <>
              <Link href="/signin/" className="font-medium text-white underline-offset-2 hover:underline">
                Sign in
              </Link>{" "}
              to offer your own<span className="max-sm:hidden"> and see which offers are on your wishlist</span>.
            </>
          )}
        </div>
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-4 pb-12 sm:px-6 sm:pt-8">
        {ebay && (
          <div className="mb-6 flex gap-1 border-b border-line" role="tablist" aria-label="Where offers come from">
            {(
              [
                ["collectors", "From collectors", loaded ? all.length : null],
                ["ebay", "On eBay", ebay.length],
              ] as const
            ).map(([t, label, n]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => {
                  setTab(t);
                  history.replaceState(null, "", t === "ebay" ? EBAY_HASH : "#editions");
                }}
                className={`-mb-px border-b-2 px-4 pb-3 text-sm font-semibold ${tab === t ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {label}
                {n !== null && <span className="ml-1.5 font-normal text-muted tabular-nums">{n}</span>}
              </button>
            ))}
          </div>
        )}
        {ebay && tab === "ebay" ? (
          <EditionEbayBrowser list={ebay} />
        ) : (
        <>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="w-full xl:w-60">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search edition or collector"
              aria-label="Search offers"
              className="h-10 w-full max-w-sm rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
            />
          </div>
          <PhoneSelect label="Offer type" value={kind} onChange={setKind} options={KINDS} />
          <PhoneSelect label="Tier" value={tier} onChange={setTier} options={TIERS} />
          {user && (
            <PhoneSelect
              label="Wishlist"
              value={wishOnly ? "wish" : "any"}
              onChange={(v) => setWishOnly(v === "wish")}
              options={[
                { value: "any", label: "Any edition" },
                { value: "wish", label: "On my wishlist" },
              ]}
            />
          )}
          <div className={GROUP}>
            {KINDS.map((k) => (
              <Chip key={k.value} active={kind === k.value} onClick={() => setKind(k.value)}>
                {k.label}
              </Chip>
            ))}
          </div>
          <div className={GROUP}>
            {TIERS.map((t) => (
              <Chip key={t.value} ariaPressed active={tier === t.value} onClick={() => setTier(t.value)}>
                {t.value === "all" ? t.label : <span title={TIER_LABEL[t.value]}>{t.label}</span>}
              </Chip>
            ))}
          </div>
          {user && (
            <div className={GROUP}>
              <Chip active={wishOnly} onClick={() => setWishOnly(!wishOnly)} ariaPressed>
                On my wishlist
              </Chip>
            </div>
          )}
          {countries.length > 0 && (
            <div className={HALF_ON_PHONE}>
              <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Ships from" className={SELECT}>
                <option value="">From anywhere</option>
                {countries.map((c) => (
                  <option key={c} value={c}>
                    From {countryName(c)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={`${HALF_ON_PHONE} sm:ml-auto`}>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort offers" className={SELECT}>
              <option value="newest">Newest</option>
              <option value="low">Lowest price</option>
              <option value="high">Highest price</option>
            </select>
          </div>
        </div>

        {error || failed ? (
          <p className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
            Couldn&rsquo;t load the marketplace. Please try again later.
          </p>
        ) : !loaded ? (
          <p className="py-16 text-center text-muted">Loading offers…</p>
        ) : shown.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-medium">{all.length === 0 ? "No Limited Editions on offer yet." : "No offers match those filters."}</p>
            {all.length === 0 && (
              <p className="mt-1 text-sm text-muted">
                Have one to part with? Mark it as owned in{" "}
                <Link href={EDITIONS_PATH} className="font-medium text-accent hover:underline">
                  Limited Editions
                </Link>
                , then press <strong>Offer</strong>.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
            {shown.map(({ offer, edition }) => (
              <EditionOfferTile key={offer.id} offer={offer} edition={edition} wanted={wishes.has(edition.displate_id)} />
            ))}
          </div>
        )}
        </>
        )}
      </div>
    </>
  );
}
