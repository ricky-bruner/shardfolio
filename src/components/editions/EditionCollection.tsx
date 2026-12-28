"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { collectorHref } from "@/lib/collector";
import { type Edition, EDITIONS_PATH } from "@/lib/editions";
import { formatUsd } from "@/lib/market";
import { copySummary, type SharedCopy, useEditionsById, useMyEditions } from "@/lib/myEditions";
import { accentVars, pageBackgroundCss } from "@/lib/pageStyle";
import { TabButton } from "../CollectionView";
import { copiesWorth, useEditionValues } from "@/lib/editionSales";
import { Tip } from "../guides/Tip";
import { BandStat, PageBand } from "../PageBand";
import { Avatar } from "../UserMenu";
import { EditionFan, pickEditions } from "./EditionFan";
import { offerText } from "./EditionOffers";
import { EditionTile } from "./EditionTile";
import { OfferSeveral } from "./OfferSeveral";

/** The Limited Editions side of My Collection. */
export function EditionCollection({ switcher }: { switcher: React.ReactNode }) {
  const { user, profile } = useAuth();
  const { copies, wishes, canOffer } = useMyEditions();
  const [tab, setTab] = useState<"owned" | "offering" | "wishlist">("owned");
  const ids = useMemo(() => [...copies.map((c) => c.displate_id), ...wishes], [copies, wishes]);
  const { editions, failed } = useEditionsById(ids);

  const owned = newestFirst(editions, copies.map((c) => c.displate_id));
  const wished = newestFirst(editions, [...wishes]);
  const offered = copies.filter((c) => c.offer);
  const values = useEditionValues();
  const worth = values ? copiesWorth(copies, values) : 0;
  const paid = copies.reduce((sum, c) => sum + (c.price_paid ?? 0), 0);
  const name = profile?.username ?? user?.email ?? "You";
  const loading = <p className="py-16 text-center text-muted">{failed ? "Couldn't load your editions. Try refreshing the page." : "Loading…"}</p>;

  return (
    <div style={accentVars(profile?.page_accent)}>
      <PageBand
        background={pageBackgroundCss(profile?.page_background)}
        className="grid items-center gap-6 py-6 sm:gap-10 sm:py-10 md:py-14 lg:grid-cols-[minmax(0,1fr)_26rem]"
      >
        <div className="min-w-0">
          {switcher}
          <div className="flex items-center gap-x-4 sm:gap-x-6">
            <span className="avatar-phone rounded-full p-0.5 ring-2 ring-white/20 sm:p-1">
              <Avatar name={name} size={84} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--band-accent)]">My Collection</p>
              <h1 className="font-display mt-1 truncate text-3xl font-extrabold tracking-tight sm:text-5xl">Limited Editions</h1>
              <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-[var(--band-accent)]">
                {profile?.is_public && profile.username && (
                  <Link href={`${collectorHref(profile.username)}#editions`} className="hover:underline">
                    See them on your public page →
                  </Link>
                )}
                {profile && (
                  <a href="#achievements" className="hover:underline">
                    Achievements →
                  </a>
                )}
              </p>
            </div>
          </div>
          <dl className="stats-phone mt-5 flex flex-wrap gap-x-10 gap-y-5 sm:mt-8">
            <BandStat value={editions ? owned.length : "–"} label="Editions owned" short="Owned" />
            <BandStat value={copies.length} label="Copies" />
            <BandStat value={editions ? owned.filter((e) => e.tier === "ultra").length : "–"} label="Ultra Limited" short="Ultra" />
            <BandStat value={wishes.size} label="Wishlist" />
            {worth > 0 && <BandStat value={formatUsd(worth)} label="Est. value" short="Value" />}
            {paid > 0 && <BandStat value={formatUsd(paid)} label="Paid (only you see this)" short="You paid" />}
          </dl>
        </div>
        <EditionFan editions={pickEditions(owned)} className="hidden h-72 lg:block" />
      </PageBand>

      <section className="mx-auto max-w-7xl px-4 pt-4 pb-12 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-surface p-0.5">
            <TabButton active={tab === "owned"} onClick={() => setTab("owned")} count={editions ? owned.length : undefined}>
              Owned
            </TabButton>
            {canOffer && (
              <TabButton active={tab === "offering"} onClick={() => setTab("offering")} count={offered.length}>
                Offering
              </TabButton>
            )}
            <TabButton active={tab === "wishlist"} onClick={() => setTab("wishlist")} count={editions ? wished.length : undefined}>
              Wishlist
            </TabButton>
          </div>
          {canOffer && editions && copies.length > 1 && tab !== "wishlist" && <OfferSeveral editions={editions} />}
        </div>
        <div className="mt-5 sm:mt-8">
          <h2 className="sr-only">{tab === "owned" ? "Owned" : tab === "offering" ? "Offering" : "Wishlist"}</h2>
          {tab === "owned" && canOffer && owned.length > 0 && (
            <Tip id="tip-edition-copies" title="Each copy is its own entry" className="mb-6">
              Press <strong>✓ Owned</strong> to add a copy&rsquo;s number, condition, box and certificate, or{" "}
              <strong>Offer</strong> to put it up for trade or sale on the Marketplace. Others only see its number if you
              choose to show it, and never what you paid.
            </Tip>
          )}
          {!editions ? (
            loading
          ) : tab === "owned" ? (
            <EditionGrid
              editions={owned}
              copies={copies}
              empty={
                <>
                  Nothing marked yet. Open{" "}
                  <Link href={EDITIONS_PATH} className="font-medium text-accent hover:underline">
                    Limited Editions
                  </Link>{" "}
                  and press <strong>+ Own</strong> on the ones you have. Press <strong>✓ Owned</strong> after that to add
                  a copy&rsquo;s number and condition.
                </>
              }
            />
          ) : tab === "offering" ? (
            <>
              {offered.length > 0 && !(profile?.is_public && profile.username) && (
                <p className="mb-5 text-sm text-amber-700">
                  Your collection is private, so nobody sees these offers until you make it public on your{" "}
                  <Link href="/account/" className="underline">
                    account page
                  </Link>
                  .
                </p>
              )}
              <EditionGrid
                editions={newestFirst(editions, offered.map((c) => c.displate_id))}
                copies={offered}
                empty={
                  <>
                    You&rsquo;re not offering any yet. Press <strong>Offer</strong> on one you own to put it up for trade or
                    sale{copies.length > 1 && <>, or <strong>Offer several</strong> to do them together</>}.
                  </>
                }
              />
            </>
          ) : (
            <EditionGrid editions={wished} empty="Nothing on your wishlist yet. The list button on any Limited Edition adds it." />
          )}
        </div>
      </section>
    </div>
  );
}

/** Those editions, each once, newest release first. Hidden ones aren't loaded, so they drop out. */
export function newestFirst(editions: Map<number, Edition> | null, ids: number[]): Edition[] {
  return [...new Set(ids)]
    .map((id) => editions?.get(id))
    .filter((e) => !!e)
    .sort((a, b) => b.released_at.localeCompare(a.released_at));
}

/** Edition cards, with what's known about each copy under its name. */
export function EditionGrid({ editions, copies = [], empty }: { editions: Edition[]; copies?: SharedCopy[]; empty: React.ReactNode }) {
  if (!editions.length) return <p className="mx-auto max-w-xl py-16 text-center text-muted">{empty}</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
      {editions.map((e) => {
        const its = copies.filter((c) => c.displate_id === e.displate_id);
        const known = its
          .map((c) => ({ id: c.id, text: copySummary(c, e.run_size), offer: offerText(c) }))
          .filter((c) => c.text || c.offer);
        return (
          <EditionTile key={e.displate_id} edition={e}>
            {(its.length > 1 || known.length > 0) && (
              <ul className="mt-2 space-y-1 border-t border-line pt-2 text-xs">
                {its.length > 1 && <li className="font-semibold">{its.length} copies</li>}
                {known.map((c) => (
                  <li key={c.id}>
                    {c.text}
                    {c.offer && <span className="block font-medium text-accent">{c.offer}</span>}
                  </li>
                ))}
              </ul>
            )}
          </EditionTile>
        );
      })}
    </div>
  );
}
