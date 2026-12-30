"use client";

import Link from "next/link";
import { displateIdFrom } from "@/lib/aiReports";
import { RecordLine } from "../ai/RecordLine";
import { InterestButton } from "../interest/InterestButton";
import { ShareButton } from "../ShareButton";
import { shardPath } from "@/lib/share";
import { contactHref, SUBJECTS } from "@/lib/site";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { type Offer, useCollection } from "@/lib/collection";
import { collectorHref } from "@/lib/collector";
import { RARITY_LABEL, unreleased, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { OwnControls } from "../OwnControls";
import {
  countryName,
  deleteSale,
  formatUsd,
  listingSite,
  loadOffers,
  loadSales,
  OFFER_LABEL,
  marketSearches,
  reportSale,
  tidyListingUrl,
  today,
  useShardValues,
  VENUE_LABEL,
  type ShardOffer,
  type ShardSale,
  type Venue,
} from "@/lib/market";
import { ago, ebayRange, formatMoney, loadEbayListings, type EbayListing, type ShardEbayListing } from "@/lib/ebay";
import { loadPublicSetOffers, type PublicSetOffer } from "@/lib/setOffers";
import { ShardArt } from "../ShardTile";
import { ListingHelper } from "./ListingHelper";
import { Avatar } from "../UserMenu";

// --- one market dialog for the whole site -------------------------------------

let current: CatalogShard | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Open the market panel for a shard (from its art or value line). */
export function openMarket(shard: CatalogShard) {
  current = shard;
  listeners.forEach((l) => l());
}

function closeMarket() {
  current = null;
  listeners.forEach((l) => l());
}

/** Mounted once (in Providers): the dialog every market trigger opens. */
export function MarketHost() {
  const shard = useSyncExternalStore(subscribe, () => current, () => null);
  const dialog = useRef<HTMLDialogElement>(null);
  // Following a link out of the panel (a collector, the set) closes it.
  const pathname = usePathname();
  useEffect(() => {
    if (current) closeMarket();
  }, [pathname]);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (shard && !d.open) {
      d.showModal();
      // Start on the close button, not the first link (the set link wore a
      // focus box every time the panel opened).
      d.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.focus();
    }
    if (!shard && d.open) d.close();
  }, [shard]);
  return (
    <dialog
      ref={dialog}
      onClose={closeMarket}
      onClick={(e) => {
        // A click on the backdrop (the dialog itself, not its content) closes it.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(44rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/50 lg:w-[min(58rem,calc(100vw-2rem))]"
    >
      {shard && <MarketPanel key={shard.shard_id} shard={shard} onClose={() => dialog.current?.close()} />}
    </dialog>
  );
}

/** A shard's art as a button that opens its market panel. */
export function MarketArtButton({
  shard,
  children,
}: {
  shard: CatalogShard;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => openMarket(shard)}
      className="block w-full cursor-pointer text-left"
      aria-label={`Open ${shard.display_name}: value, sales and who has it`}
    >
      {children}
    </button>
  );
}

/** A shard's value under its card; opens the market panel. */
export function ShardMarket({ shard }: { shard: CatalogShard }) {
  const values = useShardValues();
  const v = values?.get(shard.shard_id);
  return (
    <button
      type="button"
      onClick={() => openMarket(shard)}
      className="group/value flex items-baseline gap-1.5 text-left text-xs"
      aria-label={`Market for ${shard.display_name}`}
    >
      {v ? (
        <>
          <span className="font-semibold text-emerald-700 tabular-nums">{formatUsd(v.value)}</span>
          <span className="text-muted group-hover/value:text-accent">
            {v.sales} {v.sales === 1 ? "sale" : "sales"} ›
          </span>
        </>
      ) : (
        <span className="text-muted group-hover/value:text-accent">
          {values ? "No sales yet ›" : "Market ›"}
        </span>
      )}
    </button>
  );
}

function MarketPanel({ shard, onClose }: { shard: CatalogShard; onClose: () => void }) {
  const values = useShardValues();
  const v = values?.get(shard.shard_id);
  const [sales, setSales] = useState<ShardSale[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => {
    loadSales(shard.shard_id)
      .then(setSales)
      .catch(() => setFailed(true));
  }, [shard.shard_id]);
  useEffect(reload, [reload]);

  const [offers, setOffers] = useState<ShardOffer[] | null>(null);
  const [bundles, setBundles] = useState<PublicSetOffer[]>([]);
  const reloadOffers = useCallback(() => {
    loadOffers(shard.shard_id).then(setOffers);
    // Whole-set offers that include this shard.
    loadPublicSetOffers({ setId: shard.set_id }).then((list) =>
      setBundles(list.filter((o) => !o.rarity_code || o.rarity_code === shard.rarity_code)),
    );
  }, [shard.shard_id, shard.set_id, shard.rarity_code]);
  useEffect(reloadOffers, [reloadOffers]);

  return (
    <div className="grid gap-6 p-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:p-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8 lg:p-8">
      <div className="hidden self-start sm:sticky sm:top-6 sm:block">
        <SheenArt key={shard.shard_id} shard={shard} width={600} />
      </div>
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{shard.creator}</p>
            <h2 className="font-display mt-1 text-xl leading-tight font-bold sm:text-2xl">{shard.display_name}</h2>
            <p className="mt-1 font-mono text-[11px] tracking-wide text-muted">
              {shard.item_code} · {shard.rarity}
            </p>
            <Link
              href={`/sets/${shard.set_slug}/#${shard.item_code}`}
              onClick={onClose}
              className="mt-1 inline-block text-xs font-medium text-accent hover:underline"
            >
              {shard.set_name} set ›
            </Link>
            <span className="mx-2 text-xs text-muted">·</span>
            <ShareButton
              path={shardPath(shard)}
              title={`${shard.display_name} on Shardfolio`}
              tone="link"
              label="Share this shard"
            />
            <RecordLine
              displateId={shard.displate_art_url ? displateIdFrom(shard.displate_art_url) : null}
              onFollow={onClose}
              className="mt-2"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 -mt-2 grid h-9 w-9 shrink-0 place-items-center rounded-full text-xl text-muted hover:bg-black/5 hover:text-ink"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {/* Phones: the art under the details, with your controls beside it
            (desktop has the art in its own column, and the controls on the cards). */}
        <div className="mt-4 flex items-start gap-4 sm:hidden">
          <div className="w-[58%] shrink-0">
            <SheenArt key={shard.shard_id} shard={shard} width={400} />
          </div>
          <div className="min-w-0 flex-1">
            <OwnControls shardId={shard.shard_id} name={shard.display_name} size="md" canOwn={!unreleased(shard)} stacked />
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-line bg-surface p-4">
          {v ? (
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Value</p>
                <p className="font-display text-3xl font-bold text-emerald-700 tabular-nums">{formatUsd(v.value)}</p>
              </div>
              <p className="text-sm text-muted">
                Median of the last {Math.min(5, v.reports)} of {v.reports}{" "}
                {v.reports === 1 ? "report" : "reports"} · {v.sales} {v.sales === 1 ? "copy" : "copies"} sold
                <br />
                {formatUsd(v.low)}–{formatUsd(v.high)} · last sold {shortDate(v.last_sold_on)}
              </p>
              {v.reports < 3 && (
                <p className="w-full text-xs text-amber-700">
                  Few sales so far: treat this as a rough guide.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted">
              No sales reported yet. If you&rsquo;ve sold or bought this shard, or seen it sell, report it
              and it becomes the first price on record.
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {marketSearches(shard).map((m) => (
            <a
              key={m.label}
              href={m.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center rounded-full border border-ink/15 bg-surface px-3.5 text-sm font-medium hover:border-ink"
            >
              {m.label} ↗
            </a>
          ))}
        </div>

        <OnEbay shard={shard} />
        <WhoHasThis offers={offers} bundles={bundles} setName={shard.set_name} shard={shard} />
        <YourCopies shard={shard} onSaved={reloadOffers} />
        <ListingHelper shard={shard} />

        <section className="mt-6">
          <h3 className="text-sm font-semibold">Recent sales</h3>
          {failed ? (
            <p className="mt-2 text-sm text-muted">Couldn&rsquo;t load sales. Try again later.</p>
          ) : !sales ? (
            <p className="mt-2 text-sm text-muted">Loading…</p>
          ) : sales.length === 0 ? (
            <p className="mt-2 text-sm text-muted">None yet.</p>
          ) : (
            <ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface">
              {sales.map((s) => (
                <SaleRow key={s.id} sale={s} onDeleted={reload} />
              ))}
            </ul>
          )}
        </section>

        <ReportForm shard={shard} onReported={reload} />

        <p className="mt-5 text-[11px] leading-relaxed text-muted">
          Values come from sales collectors report: the median of the last five, so one odd sale
          never sets the price. Shardfolio doesn&rsquo;t buy or sell anything.
        </p>
        <a
          href={contactHref(
            `${SUBJECTS.catalog}: ${shard.item_code}`,
            `Shard: ${shard.display_name} (${shard.item_code})\nSet: ${shard.creator} ${shard.set_name}\n\nWhat's wrong or missing:\n\n`,
          )}
          className="mt-2 inline-block text-[11px] font-medium text-accent hover:underline"
        >
          Spot a mistake? Tell us
        </a>
      </div>
    </div>
  );
}

/** "On Mercari ↗": where a collector has their offer listed. */
export function ListingLink({ url, className = "" }: { url: string | null; className?: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className={`font-medium text-accent hover:underline ${className}`}
    >
      On {listingSite(url)} ↗
    </a>
  );
}

const EBAY_SHOWN = 5;

/** Live eBay listings matched to this shard. */
/** An eBay listing's price in its own currency, with shipping, and the
 *  dollar equivalent when it isn't in dollars. */
export function EbayPrice({ listing: l, stacked }: { listing: EbayListing; stacked?: boolean }) {
  const ship =
    l.shipping === null
      ? "+ shipping"
      : l.shipping === 0
        ? "free shipping"
        : `+ ${formatMoney(l.shipping, l.currency)}${stacked ? " ship" : ""}`;
  const usd =
    l.currency !== "USD" && l.price_usd !== null
      ? `≈ ${formatUsd(l.price_usd + (l.shipping_usd ?? 0))}`
      : null;
  if (stacked) {
    return (
      <>
        <span className="block text-sm font-semibold tabular-nums">{formatMoney(l.price, l.currency)}</span>
        <span className="block text-[11px] text-muted tabular-nums">{ship}</span>
        {usd && <span className="block text-[11px] text-muted tabular-nums">{usd}</span>}
      </>
    );
  }
  return (
    <>
      <span className="font-semibold tabular-nums">{formatMoney(l.price, l.currency)}</span>
      <span className="text-xs text-muted tabular-nums">
        {" "}
        {ship}
        {usd && ` · ${usd}`}
      </span>
    </>
  );
}

function OnEbay({ shard }: { shard: CatalogShard }) {
  const shardId = shard.shard_id;
  const [state, setState] = useState<{ id: number; list: ShardEbayListing[] | null }>({ id: shardId, list: null });
  useEffect(() => {
    let live = true;
    loadEbayListings(shard)
      .then((list) => live && setState({ id: shardId, list }))
      .catch(() => live && setState({ id: shardId, list: [] }));
    return () => {
      live = false;
    };
  }, [shard, shardId]);
  return <EbayListings list={(state.id === shardId && state.list) || []} />;
}

/** Live eBay listings for one shard or Limited Edition. Nothing when there are none. */
export function EbayListings({ list, className = "mt-6" }: { list: ShardEbayListing[]; className?: string }) {
  const [all, setAll] = useState(false);
  if (list.length === 0) return null;

  const shown = all ? list : list.slice(0, EBAY_SHOWN);
  const checked = list.reduce((a, l) => (l.last_seen_at > a ? l.last_seen_at : a), "");
  const range = ebayRange(list);
  return (
    <section className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">On eBay now</h3>
        <p className="text-xs text-muted">Checked {ago(checked)}</p>
      </div>
      <p className="mt-0.5 text-sm text-muted">
        {list.length} {list.length === 1 ? "listing" : "listings"}
        {range && (
          <>
            {" · "}
            <span className="font-semibold text-ink tabular-nums">
              {range.low === range.high ? formatUsd(range.low) : `${formatUsd(range.low)}–${formatUsd(range.high)}`}
            </span>{" "}
            to buy now, plus shipping
            {range.count < list.length && ` (${range.count === 1 ? "1 single listing" : `${range.count} single listings`})`}
          </>
        )}
      </p>
      <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
        {shown.map((l) => (
          <li key={l.item_id}>
            <a
              href={l.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="flex items-center gap-3 px-3 py-2 hover:bg-black/[0.03]"
            >
              {l.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={l.image_url}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 shrink-0 rounded-md bg-paper object-cover"
                />
              ) : (
                <span className="h-11 w-11 shrink-0 rounded-md bg-paper" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm" title={l.title}>
                  {l.title}
                </span>
                <span className="block text-xs text-muted">
                  {l.lot_shard_ids && (
                    <span className="font-medium text-ink" title="One price for the whole lot">
                      In a lot of {l.lot_shard_ids.length}
                      {l.lot.length > 0 && ` with ${andList(l.lot.map((s) => s.display_name))}`} ·{" "}
                    </span>
                  )}
                  {l.set_id != null && (
                    <span className="font-medium text-ink">
                      {l.set_rarity ? `Whole ${RARITY_LABEL[l.set_rarity as RarityCode]} set` : "Whole set, finish not stated"} ·{" "}
                    </span>
                  )}
                  {l.auction
                    ? `Auction${l.ends_at ? ` · ends ${new Date(l.ends_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}`
                    : l.best_offer
                      ? "Buy now or offer"
                      : "Buy now"}
                  {l.country && l.country !== "US" && ` · from ${countryName(l.country)}`}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <EbayPrice listing={l} stacked />
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-muted">
        <span>Matched by listing title, so check the photos before you buy.</span>
        {list.length > EBAY_SHOWN && (
          <button type="button" onClick={() => setAll(!all)} className="font-medium text-accent hover:underline">
            {all ? "Show fewer" : `Show all ${list.length}`}
          </button>
        )}
      </p>
    </section>
  );
}

function WhoHasThis({
  offers,
  bundles,
  setName,
  shard,
}: {
  offers: ShardOffer[] | null;
  bundles: PublicSetOffer[];
  setName: string;
  shard: CatalogShard;
}) {
  return (
    <section className="mt-6">
      <h3 className="text-sm font-semibold">Who has this</h3>
      {!offers ? (
        <p className="mt-2 text-sm text-muted">Loading…</p>
      ) : offers.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          {bundles.length ? "Nobody is offering this one on its own yet." : "Nobody is offering this one yet."}
        </p>
      ) : (
        <ul className="mt-2 max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface">
          {offers.map((o) => (
            <li key={o.username} className="flex items-center gap-3 px-3 py-2 text-sm">
              <Avatar name={o.display_name || o.username} size={26} />
              <div className="min-w-0 flex-1">
                <Link href={`${collectorHref(o.username)}#contact`} className="font-medium hover:text-accent hover:underline">
                  {o.display_name || `@${o.username}`}
                </Link>
                {o.is_mine && <span className="text-muted"> (you)</span>}
                <p className="truncate text-xs text-muted">
                  {OFFER_LABEL[o.offer]}
                  {o.quantity > 1 && ` · ${o.quantity} copies`}
                  {o.ships_from && ` · ships from ${countryName(o.ships_from)}`}
                  {o.listing_url && " · "}
                  <ListingLink url={o.listing_url} />
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                {o.asking_price != null && (
                  <span className="font-semibold tabular-nums">
                    {formatUsd(o.asking_price)}
                    {o.quantity > 1 && <span className="font-normal text-muted"> each</span>}
                  </span>
                )}
                <InterestButton
                  username={o.username}
                  name={`${shard.display_name} (${shard.item_code})`}
                  target={{ shardId: shard.shard_id }}
                  offer={o.offer}
                  isMine={o.is_mine}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {bundles.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-medium text-muted">Also offered as part of a whole set</p>
          <ul className="mt-1.5 divide-y divide-line rounded-xl border border-line bg-surface">
            {bundles.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <Avatar name={o.display_name || o.username} size={26} />
                <div className="min-w-0 flex-1">
                  <Link href={`${collectorHref(o.username)}#contact`} className="font-medium hover:text-accent hover:underline">
                    {o.display_name || `@${o.username}`}
                  </Link>
                  {o.is_mine && <span className="text-muted"> (you)</span>}
                  <p className="truncate text-xs text-muted">
                    {OFFER_LABEL[o.offer]} · {setName}
                    {o.rarity_code ? ` (${o.rarity_code === "C" ? "Common" : o.rarity_code === "R" ? "Rare" : "Ultra-Rare"} set)` : " (whole set)"}
                    {o.quantity > 1 && ` · ${o.quantity} sets`}
                    {o.ships_from && ` · ships from ${countryName(o.ships_from)}`}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  {o.price != null && (
                    <span className="font-semibold tabular-nums">
                      {formatUsd(o.price)}
                      <span className="font-normal text-muted"> the set</span>
                    </span>
                  )}
                  <InterestButton
                    username={o.username}
                    name={`${setName} ${o.rarity_code ? `(${o.rarity_code === "C" ? "Common" : o.rarity_code === "R" ? "Rare" : "Ultra-Rare"} set)` : "(whole set)"}`}
                    target={{ setId: o.set_id, rarityCode: o.rarity_code }}
                    offer={o.offer}
                    isMine={o.is_mine}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-1.5 text-[11px] text-muted">
        Signed-in collectors can press &ldquo;I&rsquo;m interested&rdquo; to send the collector their Discord username, so they can reach out. Shardfolio doesn&rsquo;t handle deals.
      </p>
    </section>
  );
}

/** Put your own copies up for trade or sale. Shown once you own the shard. */
function YourCopies({ shard, onSaved }: { shard: CatalogShard; onSaved: () => void }) {
  const { profile } = useAuth();
  const { signedIn, loaded, get, update } = useCollection();
  const h = get(shard.shard_id);
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState<Offer | "">(h.offer ?? "");
  const [copies, setCopies] = useState(String(h.qty_for_trade || Math.max(1, h.qty_owned - 1)));
  const [price, setPrice] = useState(h.asking_price != null ? String(h.asking_price) : "");
  const [link, setLink] = useState(h.listing_url ?? "");
  const [busy, setBusy] = useState(false);

  if (!signedIn || !loaded || h.qty_owned === 0) return null;

  const field =
    "h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent";
  const hidden = !profile?.is_public || !profile?.username;
  const priced = offer === "sale" || offer === "either";
  const tidyLink = link.trim() ? tidyListingUrl(link) : null;
  const badLink = priced && !!link.trim() && !tidyLink;

  if (!open) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted">
          {h.offer
            ? `You're offering ${h.qty_for_trade} ${h.qty_for_trade === 1 ? "copy" : "copies"}: ${OFFER_LABEL[h.offer].toLowerCase()}${h.asking_price != null ? ` at ${formatUsd(h.asking_price)}` : ""}.`
            : `You own ${h.qty_owned === 1 ? "this" : `${h.qty_owned} of these`}.`}
        </span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-8 items-center rounded-full border border-ink/15 bg-surface px-3.5 text-sm font-medium hover:border-ink"
        >
          {h.offer ? "Change offer" : "Offer for trade or sale"}
        </button>
      </div>
    );
  }

  return (
    <form
      className="mt-4 rounded-xl border border-line bg-surface p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (badLink) return;
        setBusy(true);
        const n = Math.min(Math.max(1, Math.floor(Number(copies) || 1)), h.qty_owned);
        const p = Number(price);
        await update(shard.shard_id, {
          offer: offer || null,
          qty_for_trade: offer ? n : 0,
          asking_price: priced && p > 0 ? Math.round(p * 100) / 100 : null,
          listing_url: priced ? tidyLink : null,
        });
        setBusy(false);
        setOpen(false);
        onSaved();
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">Your copies</h3>
        <button type="button" onClick={() => setOpen(false)} className="text-xs font-medium text-muted hover:text-ink">
          Cancel
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_7rem]">
        <label className="col-span-2 text-xs font-medium text-muted sm:col-span-1">
          Offer
          <select value={offer} onChange={(e) => setOffer(e.target.value as Offer | "")} className={`${field} select-pill mt-1`}>
            <option value="">Not offered</option>
            <option value="trade">For trade</option>
            <option value="sale">For sale</option>
            <option value="either">For sale or trade</option>
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Copies
          <input
            type="number"
            min="1"
            max={h.qty_owned}
            step="1"
            disabled={!offer}
            value={copies}
            onChange={(e) => setCopies(e.target.value)}
            className={`${field} mt-1 disabled:opacity-50`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Asking each ($)
          <input
            type="number"
            min="1"
            max="99999"
            step="any"
            placeholder="optional"
            disabled={!priced}
            value={priced ? price : ""}
            onChange={(e) => setPrice(e.target.value)}
            className={`${field} mt-1 disabled:opacity-50`}
          />
        </label>
      </div>
      {priced && (
        <label className="mt-3 block text-xs font-medium text-muted">
          Listed on Mercari or eBay? <span className="font-normal">(optional)</span>
          <input
            type="url"
            inputMode="url"
            placeholder="https://www.mercari.com/us/item/…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            aria-invalid={badLink}
            className={`${field} mt-1 ${badLink ? "border-red-400" : ""}`}
          />
          {badLink && (
            <span className="mt-1 block font-normal text-red-700">
              Paste the link to the item page on Mercari or eBay.
            </span>
          )}
        </label>
      )}
      {hidden && offer && (
        <p className="mt-2 text-xs text-amber-700">
          Your collection is private, so nobody sees this offer until you make it public on your{" "}
          <Link href="/account/" className="underline">
            account page
          </Link>
          .
        </p>
      )}
      <button
        type="submit"
        disabled={busy || badLink}
        className="mt-3 h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

function SaleRow({ sale, onDeleted }: { sale: ShardSale; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex items-center gap-3 px-3 py-2 text-sm">
      <span className="w-24 shrink-0 text-muted tabular-nums">{shortDate(sale.sold_on, true)}</span>
      <span className="min-w-0 flex-1 truncate">
        {sale.listing_url ? (
          <a
            href={sale.listing_url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="hover:text-accent hover:underline"
          >
            {VENUE_LABEL[sale.venue]} ↗
          </a>
        ) : (
          VENUE_LABEL[sale.venue]
        )}
      </span>
      {sale.is_mine && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await deleteSale(sale.id);
              onDeleted();
            } catch {
              setBusy(false);
            }
          }}
          className="text-xs text-muted hover:text-red-600 disabled:opacity-50"
        >
          Remove
        </button>
      )}
      {sale.quantity > 1 && (
        <span className="shrink-0 text-xs text-muted tabular-nums" title={`${sale.quantity} copies at ${formatUsd(sale.price)} each`}>
          ×{sale.quantity}
        </span>
      )}
      <span className="w-20 shrink-0 text-right font-semibold tabular-nums">{formatUsd(sale.price)}</span>
    </li>
  );
}

function ReportForm({ shard, onReported }: { shard: CatalogShard; onReported: () => void }) {
  const { user } = useAuth();
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [soldOn, setSoldOn] = useState(today);
  const [venue, setVenue] = useState<Venue>("ebay");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Folded away until wanted: most visits are to look, not to report.
  const [open, setOpen] = useState(false);

  if (!user) {
    return (
      <p className="mt-6 text-sm text-muted">
        <Link href="/signin/" className="font-medium text-accent hover:underline">
          Sign in
        </Link>{" "}
        to report a sale.
      </p>
    );
  }

  const field =
    "h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";

  if (!open) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setMessage(null);
            setOpen(true);
          }}
          className="inline-flex h-8 items-center rounded-full border border-ink/15 bg-surface px-3.5 text-sm font-medium hover:border-ink"
        >
          + Report a sale
        </button>
        {message?.ok && (
          <p role="status" className="text-sm text-emerald-700">
            {message.text}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="mt-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const amount = Number(price);
        const copies = Number(quantity);
        if (!(amount > 0)) {
          setMessage({ ok: false, text: "Enter what the shard sold for." });
          return;
        }
        if (!Number.isInteger(copies) || copies < 1 || copies > 50) {
          setMessage({ ok: false, text: "Quantity is 1 to 50 copies." });
          return;
        }
        setBusy(true);
        setMessage(null);
        try {
          await reportSale(user.id, {
            shardId: shard.shard_id,
            price: Math.round(amount * 100) / 100,
            quantity: copies,
            soldOn,
            venue,
            listingUrl: url.trim() || null,
          });
          setPrice("");
          setQuantity("1");
          setUrl("");
          setMessage({ ok: true, text: "Thanks! The sale is on record." });
          setOpen(false);
          onReported();
        } catch (err) {
          setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't save that sale." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">Report a sale</h3>
        <button
          type="button"
          onClick={() => {
            setMessage(null);
            setOpen(false);
          }}
          className="text-xs font-medium text-muted hover:text-ink"
        >
          Cancel
        </button>
      </div>
      <p className="mt-0.5 text-xs text-muted">
        In US dollars, the price of one copy without shipping. Yours or one you saw sell.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[4.5rem_7rem_9.5rem_minmax(0,1fr)]">
        <label className="text-xs font-medium text-muted">
          Quantity
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="50"
            step="1"
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={`${field} mt-1 text-ink`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Price each ($)
          <input
            type="number"
            inputMode="decimal"
            min="1"
            max="99999"
            step="any"
            required
            autoFocus
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={`${field} mt-1 text-ink`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Sold on
          <input
            type="date"
            required
            min="2024-01-01"
            max={today()}
            value={soldOn}
            onChange={(e) => setSoldOn(e.target.value)}
            className={`${field} mt-1 text-ink`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Where
          <select
            value={venue}
            onChange={(e) => setVenue(e.target.value as Venue)}
            className={`${field} select-pill mt-1 text-ink`}
          >
            {(Object.keys(VENUE_LABEL) as Venue[]).map((k) => (
              <option key={k} value={k}>
                {VENUE_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 text-xs font-medium text-muted sm:col-span-4">
          Listing link <span className="font-normal">(optional, lets others check it)</span>
          <input
            type="url"
            placeholder="https://www.ebay.com/itm/…"
            pattern="https://.*"
            maxLength={500}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className={`${field} mt-1 text-ink`}
          />
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
        >
          {busy ? "Saving…" : "Report sale"}
        </button>
        {Number(quantity) > 1 && Number(price) > 0 && (
          <span className="text-xs text-muted tabular-nums">
            {quantity} × {formatUsd(Number(price))} = {formatUsd(Math.round(Number(quantity) * Number(price) * 100) / 100)}
          </span>
        )}
        {message && (
          <p role="status" className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}

export function shortDate(iso: string, withYear = false) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** "A", "A and B", "A, B and C". */
function andList(names: string[]) {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The panel's art, with the grid's sheen: it sweeps once as the panel opens
 *  and again each time you hover it (Rares and Ultra Rares only, by CSS). */
function SheenArt({ shard, width }: { shard: CatalogShard; width: number }) {
  const box = useRef<HTMLDivElement>(null);
  const replay = () => {
    const el = box.current;
    if (!el) return;
    el.classList.remove("sheen-play");
    void el.offsetWidth; // let the animation start over
    el.classList.add("sheen-play");
  };
  return (
    <div ref={box} className="sheen-play" onMouseEnter={replay}>
      <ShardArt shard={shard} width={width} priority tag />
    </div>
  );
}
