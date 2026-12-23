"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { collectorHref } from "@/lib/collector";
import { byPrice, type EditionOffer, loadEditionOffers } from "@/lib/editionOffers";
import { type Edition, editionName, TIER_SHORT } from "@/lib/editions";
import { countryName, formatUsd, OFFER_LABEL } from "@/lib/market";
import { copySummary, type SharedCopy, useMyEditions } from "@/lib/myEditions";
import { InterestButton } from "../interest/InterestButton";
import { ListingLink } from "../market/ShardMarket";
import { Avatar } from "../UserMenu";
import { openCopies } from "./CopiesDialog";
import { EditionTile } from "./EditionTile";

/** "For sale · $199", or null for a copy that isn't on offer. */
export function offerText(c: Pick<SharedCopy, "offer" | "asking_price">): string | null {
  if (!c.offer) return null;
  return OFFER_LABEL[c.offer] + (c.asking_price != null ? ` · ${formatUsd(c.asking_price)}` : "");
}

function Interested({ offer: o, edition: e }: { offer: EditionOffer; edition: Edition }) {
  return (
    <InterestButton
      username={o.username}
      name={`${editionName(e)} (${TIER_SHORT[e.tier]})`}
      target={{ copyId: o.id, editionId: o.displate_id }}
      offer={o.offer}
      isMine={o.is_mine}
    />
  );
}

/** A copy on offer: the edition's card, with the terms and who has it in place of your own controls. */
export function EditionOfferTile({
  offer: o,
  edition: e,
  wanted = false,
  showCollector = true,
}: {
  offer: EditionOffer;
  edition: Edition;
  /** On your wishlist. */
  wanted?: boolean;
  showCollector?: boolean;
}) {
  const details = copySummary(o, e.run_size);
  return (
    <EditionTile
      edition={e}
      footer={
        <div className="space-y-1 border-t border-line px-3 pt-3 pb-3 text-xs sm:px-4 sm:pb-4">
          <p className="text-sm">
            <span className="font-medium">{OFFER_LABEL[o.offer]}</span>
            {o.asking_price != null && <span className="font-semibold tabular-nums"> · {formatUsd(o.asking_price)}</span>}
          </p>
          {details && <p>{details}</p>}
          {o.listing_url && (
            <p>
              <ListingLink url={o.listing_url} />
            </p>
          )}
          {showCollector && (
            <p className="truncate text-muted">
              <Link
                href={`${collectorHref(o.username)}#contact`}
                className="font-medium text-ink hover:text-accent hover:underline"
              >
                {o.display_name || `@${o.username}`}
              </Link>
              {o.is_mine && " (you)"}
              {o.ships_from && ` · ${countryName(o.ships_from)}`}
            </p>
          )}
          {o.is_mine ? (
            <button type="button" onClick={() => openCopies(e, true)} className="font-semibold text-accent hover:underline">
              Change offer
            </button>
          ) : (
            <Interested offer={o} edition={e} />
          )}
          {wanted && <p className="font-medium text-emerald-700">On your wishlist</p>}
        </div>
      }
    />
  );
}

/** On an edition's page: collectors with a copy for trade or sale. */
export function EditionOffers({ edition: e }: { edition: Edition }) {
  const { copies, copiesOf, canOffer } = useMyEditions();
  // Undefined while loading, null when it can't be shown.
  const [offers, setOffers] = useState<EditionOffer[] | null | undefined>(undefined);
  // Asked again when your own copies change, since your offers are listed too.
  useEffect(() => {
    let live = true;
    loadEditionOffers(e.displate_id)
      .then((list) => live && setOffers(list && [...list].sort(byPrice)))
      .catch(() => live && setOffers(null));
    return () => {
      live = false;
    };
  }, [e.displate_id, copies]);
  const mine = copiesOf(e.displate_id);
  if (!offers || e.status === "upcoming") return null;
  return (
    <section className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold tracking-tight">Collectors offering this</h2>
        {canOffer && mine.length > 0 && (
          <button
            type="button"
            onClick={() => openCopies(e, true)}
            className="h-9 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink"
          >
            {mine.some((c) => c.offer) ? "Change your offer" : "Offer your copy"}
          </button>
        )}
      </div>
      {offers.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nobody has one up for trade or sale right now.</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface">
            {offers.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <Avatar name={o.display_name || o.username} size={32} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`${collectorHref(o.username)}#contact`}
                    className="font-medium hover:text-accent hover:underline"
                  >
                    {o.display_name || `@${o.username}`}
                  </Link>
                  {o.is_mine && <span className="text-muted"> (you)</span>}
                  <p className="text-xs text-muted">
                    {[OFFER_LABEL[o.offer], copySummary(o, e.run_size), o.ships_from && `ships from ${countryName(o.ships_from)}`]
                      .filter(Boolean)
                      .join(" · ")}
                    {o.listing_url && " · "}
                    <ListingLink url={o.listing_url} />
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  {o.asking_price != null && <span className="font-semibold tabular-nums">{formatUsd(o.asking_price)}</span>}
                  <Interested offer={o} edition={e} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            Signed-in collectors can press &ldquo;I&rsquo;m interested&rdquo; to send the collector their Discord username,
            so they can reach out. Shardfolio doesn&rsquo;t handle deals.
          </p>
        </>
      )}
    </section>
  );
}
