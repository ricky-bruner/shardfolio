"use client";

import Link from "next/link";
import { editionLights } from "@/lib/edition-finishes";
import { useEditionValues } from "@/lib/editionSales";
import { type Edition, editionImage, editionName, editionPath, editionStatus, editionYear, TIER_LABEL, TIER_SHORT } from "@/lib/editions";
import { formatUsd } from "@/lib/market";
import { EditionTileControls } from "./EditionControls";
import { PLATE_LEAN, PlateLights, plateTilt } from "./PlateLight";

/** An edition in the gallery: its art, who made it, its run and its sale; then
 *  `children` (a collector's copies), and your own controls when signed in, or `footer` in their place
 *  (a collector's offer, where what Displate has left doesn't matter). */
export function EditionTile({
  edition: e,
  children,
  footer,
  note,
}: {
  edition: Edition;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** A line under its sale, like "2 on offer". */
  note?: string;
}) {
  const name = editionName(e);
  const value = useEditionValues()?.get(e.displate_id)?.value;
  return (
    <div className="flex flex-col rounded-2xl border border-line bg-surface transition-shadow hover:shadow-lg">
      <Link href={editionPath(e.displate_id)} className={`group flex flex-col ${footer ? "" : "flex-1"}`} {...plateTilt}>
        {/* Set in from the card's rounded edge: plates have square corners. Every
            card keeps a portrait plate's space, so the names line up; the few
            landscape plates sit in the middle of it. */}
        <div className="mx-3 mt-3 flex aspect-[5/7] items-center sm:mx-4 sm:mt-4">
          <div
            className={`relative w-full ${e.orientation === "landscape" ? "aspect-[7/5]" : "aspect-[5/7]"} bg-night shadow-[0_4px_14px_rgb(23_21_28/0.25)] group-hover:shadow-[0_10px_24px_rgb(23_21_28/0.35)] motion-safe:group-hover:scale-[1.07] ${PLATE_LEAN}`}
          >
            {/* Plain <img>: the art stays on Displate's CDN. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={editionImage(e)}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="size-full object-cover"
            />
            <PlateLights lights={editionLights(e.features)} />
            {/* The shards' rarity tag: dark like a common, gold like an ultra-rare. */}
            <span className="rarity-tag" data-rarity={e.tier === "ultra" ? "U" : "C"} title={TIER_LABEL[e.tier]}>
              <span aria-hidden="true">{TIER_SHORT[e.tier]}</span>
              <span className="sr-only">{TIER_LABEL[e.tier]}</span>
            </span>
          </div>
        </div>
        <div className="flex flex-1 flex-col p-3 sm:p-4">
          <p className="truncate text-xs font-semibold uppercase tracking-[0.14em] text-accent">{e.maker_name}</p>
          <h3 className={`mt-1 line-clamp-2 font-semibold ${footer ? "min-h-12" : ""}`} title={name}>
            {name}
          </h3>
          {/* Lined up along the bottom, unless copies are listed under it. */}
          <p className={`pt-1.5 text-xs text-muted ${children === undefined ? "mt-auto" : ""}`}>
            {editionYear(e.released_at)} · {e.run_size.toLocaleString("en-US")} made
          </p>
          {!footer && (
            <p className={`mt-0.5 text-xs font-medium ${e.status === "active" ? "text-emerald-700" : "text-muted"}`}>
              {editionStatus(e)}
              {value !== undefined && (
                <span className="text-muted">
                  {" · "}
                  <span title="Median of its last five reported sales">sells for {formatUsd(value)}</span>
                </span>
              )}
            </p>
          )}
          {note && <p className="mt-0.5 text-xs font-medium text-accent">{note}</p>}
          {children}
        </div>
      </Link>
      {footer ?? <EditionTileControls edition={e} />}
    </div>
  );
}
