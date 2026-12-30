"use client";

import Link from "next/link";
import type { CatalogShard, Misprint } from "@/lib/catalog";
import { displateImage, onlyMisprints, onlyPrototypes, RARITY_LABEL } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { ShardArt } from "./ShardTile";

const KIND_LABEL = { box: "Box misprint", shard: "Shard misprint", prototype: "Prototype" } as const;

/** A package for box misprints, a warning triangle for plate misprints, a flask for prototypes. */
export function MisprintKindIcon({
  kind,
  size = 12,
  className = "",
}: {
  kind: Misprint["kind"];
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {kind === "box" ? (
        <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9M12 12 4 7.5" />
      ) : kind === "prototype" ? (
        <path d="M9 3h6M10 3v6L4.5 19a1.4 1.4 0 0 0 1.3 2h12.4a1.4 1.4 0 0 0 1.3-2L14 9V3M7.5 15h9" />
      ) : (
        <path d="M12 4 21.5 20h-19L12 4Zm0 6v4.5m0 3h.01" />
      )}
    </svg>
  );
}

/** Small icon next to a shard's name, for places with no room for a chip. */
export function MisprintIcon({ misprints }: { misprints: Misprint[] }) {
  if (!misprints.length) return null;
  const title = misprints.map((m) => `${KIND_LABEL[m.kind]}: ${m.label}`).join("\n");
  // A misprint matters more to a buyer, so it's the one shown.
  const shown = onlyMisprints(misprints)[0] ?? misprints[0];
  const proto = shown.kind === "prototype";
  return (
    <span className={`inline-flex ${proto ? "text-accent" : "text-amber-600"}`} title={title}>
      <MisprintKindIcon kind={shown.kind} />
      <span className="sr-only">{proto ? "Has a known prototype" : "Has a known misprint"}</span>
    </span>
  );
}

/** Amber chip along the bottom of the art; jumps to the misprint's card. A
 *  prototype gets a violet one, when there's no misprint. */
export function MisprintChip({ misprints: all }: { misprints: Misprint[] }) {
  if (!all.length) return null;
  const misprints = onlyMisprints(all);
  const first = misprints[0] ?? all[0];
  if (first.kind === "prototype") {
    return (
      <a href={`#misprint-${first.id}`} className="misprint-chip" data-kind="prototype" title="See the prototype">
        <MisprintKindIcon kind={first.kind} size={11} />
        Prototype
      </a>
    );
  }
  const text =
    misprints.length > 1
      ? `${misprints.length} misprints`
      : first.kind === "box"
        ? "Box misprint"
        : "Misprint";
  return (
    <a href={`#misprint-${first.id}`} className="misprint-chip" title="See what went wrong">
      <MisprintKindIcon kind={first.kind} size={11} />
      {text}
    </a>
  );
}

/** "Printed as TALIA YOUNG" stamped across the correct art; for a prototype, what it's marked. */
export function MisprintStamp({ misprint, short = false }: { misprint: Misprint; short?: boolean }) {
  return (
    <span aria-hidden="true" className="misprint-stamp" data-kind={misprint.kind}>
      {!short && misprint.kind !== "prototype" && (
        <>
          {misprint.kind === "box" ? "Box showed" : "Printed as"}
          <br />
        </>
      )}
      {short && misprint.kind === "box" ? "Box: " : ""}
      {misprint.label}
    </span>
  );
}

/** "I have this" for a misprint, then a − ×n + counter once owned. */
export function MisprintOwnControl({ misprint, name }: { misprint: Misprint; name: string }) {
  const { signedIn, loaded, misprintQty, setMisprintQty } = useCollection();
  if (!signedIn) {
    return (
      <Link href="/signin/" className="text-xs font-medium text-muted hover:text-accent">
        Sign in to track
      </Link>
    );
  }
  const qty = misprintQty(misprint.id);
  const what = `the ${misprint.label} ${misprint.kind === "prototype" ? "prototype" : "misprint"} of ${name}`;
  return (
    <div className={loaded ? "" : "pointer-events-none opacity-50"}>
      {qty === 0 ? (
        <button
          type="button"
          onClick={() => setMisprintQty(misprint.id, 1)}
          className="h-8 rounded-full border border-ink/15 bg-surface px-3 text-xs font-semibold hover:border-ink hover:bg-ink hover:text-white"
          aria-label={`I have this: mark ${what} as owned`}
        >
          I have this
        </button>
      ) : (
        <div
          className="inline-flex h-8 items-center overflow-hidden rounded-full bg-amber-100 text-xs font-semibold text-amber-900"
          role="group"
          aria-label={`${what}: ${qty} owned`}
        >
          <button
            type="button"
            onClick={() => setMisprintQty(misprint.id, qty - 1)}
            className="h-full px-2.5 hover:bg-amber-200"
            aria-label={qty === 1 ? `Remove ${what}` : `Own one fewer of ${what}`}
          >
            −
          </button>
          <span className="px-1 tabular-nums">You have {qty}</span>
          <button
            type="button"
            onClick={() => setMisprintQty(misprint.id, qty + 1)}
            className="h-full px-2.5 hover:bg-amber-200"
            aria-label={`Own one more of ${what}`}
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}

/** One known misprint or prototype: stamped art, what went wrong, and the owned toggle. */
function MisprintCard({ misprint: m, shard }: { misprint: Misprint; shard: CatalogShard }) {
  const proto = m.kind === "prototype";
  return (
    <article
      id={`misprint-${m.id}`}
      className={`flex scroll-mt-24 gap-4 rounded-2xl border border-line bg-surface p-4 target:ring-2 ${proto ? "target:ring-accent" : "target:ring-amber-400"}`}
    >
      <div className="w-24 shrink-0 sm:w-28">
        <ShardArt shard={shard} width={300}>
          <MisprintStamp misprint={m} />
        </ShardArt>
      </div>
      <div className="min-w-0 space-y-1.5">
        <span
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${proto ? "bg-accent-soft text-accent" : "bg-amber-100 text-amber-900"}`}
        >
          <MisprintKindIcon kind={m.kind} size={11} />
          {KIND_LABEL[m.kind]}
          {!proto && <> · {RARITY_LABEL[shard.rarity_code] ?? shard.rarity}</>}
        </span>
        <h3 className="text-base font-semibold leading-snug">{shard.display_name}</h3>
        <p className="text-sm">
          <span className="text-muted">{proto ? "Marked " : m.kind === "box" ? "Box showed " : "Printed as "}</span>
          {proto ? (
            <strong className="font-semibold">{m.label}</strong>
          ) : (
            <s className="font-semibold text-red-600 decoration-2">{m.label}</s>
          )}
        </p>
        {m.description && <p className="text-sm text-muted">{m.description}</p>}
        {m.pictures.length > 0 && (
          <div className="flex flex-wrap gap-3 py-1">
            {m.pictures.map((url) => {
              const recreation = url.endsWith("-recreation.jpg");
              const src = displateImage(url, 1000) ?? url;
              return (
                <figure key={url} className="w-40">
                  <a href={src} target="_blank" rel="noopener" className="block hover:opacity-90">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`The back of the ${m.label}${recreation ? ", recreated" : ""}`}
                      loading="lazy"
                      className="w-full"
                    />
                  </a>
                  <figcaption className="mt-1 text-xs text-muted">
                    The back{recreation && ". A recreation, not a photo"}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
        {!proto && (
          <p className={`text-xs font-medium ${m.replaced ? "text-emerald-700" : "text-muted"}`}>
            {m.replaced ? "✓ Replaced by Displate" : "Not replaced"}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <MisprintOwnControl misprint={m} name={shard.display_name} />
          {m.source_url && (
            <a
              href={m.source_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-xs font-medium text-accent hover:underline"
            >
              Source ↗
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/** What a prototype is, wherever they're listed. */
export const PROTOTYPE_NOTE = "Pieces from outside the regular drops, said to be from before shards took their final form.";

/** The "Known misprints" and "Prototypes" panels under a set's grid. Renders nothing if none. */
export function KnownMisprints({ shards }: { shards: CatalogShard[] }) {
  return (
    <>
      <OddityPanel
        id="known-misprints"
        title="Known misprints"
        note="Misprints are tracked on their own and don't count toward completing the set."
        items={shards.flatMap((s) => onlyMisprints(s.misprints).map((m) => ({ m, s })))}
      />
      <OddityPanel
        id="prototypes"
        title="Prototypes"
        note={`${PROTOTYPE_NOTE} They're tracked on their own and don't count toward completing the set.`}
        items={shards.flatMap((s) => onlyPrototypes(s.misprints).map((m) => ({ m, s })))}
      />
    </>
  );
}

function OddityPanel({
  id,
  title,
  note,
  items,
}: {
  id: string;
  title: string;
  note: string;
  items: { m: Misprint; s: CatalogShard }[];
}) {
  if (!items.length) return null;
  return (
    <section className="mt-16" aria-labelledby={id}>
      <h2 id={id} className="font-display text-2xl font-bold tracking-tight">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {items.map(({ m, s }) => (
          <MisprintCard key={m.id} misprint={m} shard={s} />
        ))}
      </div>
    </section>
  );
}

/**
 * A misprint as its own "ghost" tile: dashed amber outline and the stamp
 * (violet for a prototype). Used for the Oddities tab and page.
 */
export function MisprintTile({
  misprint: m,
  shard,
  showSet = false,
  ownerQty,
}: {
  misprint: Misprint;
  shard: CatalogShard;
  showSet?: boolean;
  /** Someone else's count, on their page: shown read-only, no controls. */
  ownerQty?: number;
}) {
  const { signedIn, misprintQty } = useCollection();
  const qty = ownerQty ?? (signedIn ? misprintQty(m.id) : 0);
  return (
    <figure className="group relative min-w-0">
      <Link href={`/sets/${shard.set_slug}/#misprint-${m.id}`} className="misprint-ghost block" data-kind={m.kind}>
        <ShardArt shard={shard} width={400} tag={m.kind !== "prototype"}>
          <MisprintStamp misprint={m} short />
        </ShardArt>
      </Link>
      {qty > 0 && (
        <span className="absolute top-2 right-2 z-[3] inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white shadow-md ring-2 ring-white">
          ×{qty}
        </span>
      )}
      <figcaption className="mt-3 px-0.5">
        <p className="truncate text-sm font-semibold leading-tight" title={shard.display_name}>
          {shard.display_name}
        </p>
        <p
          className={`mt-0.5 flex items-center gap-1 text-[11px] font-medium ${m.kind === "prototype" ? "text-accent" : "text-amber-700"}`}
        >
          <MisprintKindIcon kind={m.kind} size={11} />
          {m.kind === "prototype" ? (
            <>Prototype: {m.label}</>
          ) : (
            <>
              {m.kind === "box" ? "Box" : "Shard"}: <s>{m.label}</s>
            </>
          )}
        </p>
        {showSet && (
          <p className="mt-0.5 truncate text-[11px] text-muted">
            {shard.creator} · {shard.set_name}
          </p>
        )}
        {ownerQty === undefined && (
          <div className="mt-2">
            <MisprintOwnControl misprint={m} name={shard.display_name} />
          </div>
        )}
      </figcaption>
    </figure>
  );
}
