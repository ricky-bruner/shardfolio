"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CHIPS_FROM_SM, HALF_ON_PHONE, PhoneSelect } from "./Filters";
import {
  dropAnchor,
  RARITY_LABEL,
  type CatalogSet,
  type RarityCode,
} from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { matchesOwnership, rarityTiers, type OwnershipFilter } from "@/lib/progress";
import { SetProgressBadge } from "./SetProgressBadge";
import { UnreleasedBadge } from "./UnreleasedBadge";
import { ShardTile } from "./ShardTile";
import { TierHeading } from "./TierHeading";

/** "3 sets": a shard sold on its own isn't one. */
const setCount = (list: { set: CatalogSet }[]) => {
  const n = list.filter((v) => !v.set.single).length;
  return `${n} set${n === 1 ? "" : "s"}`;
};

type Props = { sets: CatalogSet[] };

const ALL = "all";

export function CatalogBrowser({ sets }: Props) {
  const [query, setQuery] = useState("");
  const [dropType, setDropType] = useState<string>(ALL);
  const [creator, setCreator] = useState<string>(ALL);
  const [rarities, setRarities] = useState<Set<RarityCode>>(new Set());
  const [ownership, setOwnership] = useState<OwnershipFilter>("all");
  const { signedIn, get } = useCollection();
  // Ignore the ownership filter while signed out.
  const own: OwnershipFilter = signedIn ? ownership : "all";

  const dropTypes = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of sets) seen.set(s.dropTypeCode, s.dropType);
    return [...seen].map(([code, name]) => ({ code, name }));
  }, [sets]);

  const creators = useMemo(
    () => [...new Set(sets.map((s) => s.creator))].sort((a, b) => a.localeCompare(b)),
    [sets],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sets
      .filter((s) => dropType === ALL || s.dropTypeCode === dropType)
      .filter((s) => creator === ALL || s.creator === creator)
      .map((s) => {
        const setText = `${s.creator} ${s.name} ${s.seriesName}`.toLowerCase();
        const shards = s.shards.filter(
          (sh) =>
            (rarities.size === 0 || rarities.has(sh.rarity_code)) &&
            matchesOwnership(sh, own, get) &&
            (!q ||
              setText.includes(q) ||
              sh.display_name.toLowerCase().includes(q) ||
              sh.design_name.toLowerCase().includes(q) ||
              sh.item_code.toLowerCase().includes(q)),
        );
        return { set: s, shards };
      })
      .filter((v) => v.shards.length > 0);
  }, [sets, query, dropType, creator, rarities, own, get]);

  const shardCount = visible.reduce((n, v) => n + v.shards.length, 0);
  const filtered =
    query !== "" ||
    dropType !== ALL ||
    creator !== ALL ||
    rarities.size > 0 ||
    own !== "all";

  const toggleRarity = (code: RarityCode) =>
    setRarities((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });

  const reset = () => {
    setQuery("");
    setDropType(ALL);
    setCreator(ALL);
    setRarities(new Set());
    setOwnership("all");
  };

  // Group visible sets under their drop type headings.
  const sections = dropTypes
    .map((dt) => ({ ...dt, sets: visible.filter((v) => v.set.dropTypeCode === dt.code) }))
    .filter((sec) => sec.sets.length > 0);

  return (
    <div>
      {/* ---------- Filters ---------- */}
      <div className="z-10 -mx-4 sm:sticky sm:top-14 border-b border-line bg-paper/92 px-4 py-3 shadow-[0_8px_16px_-14px_rgb(23_21_28/0.35)] backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative basis-full sm:min-w-52 sm:flex-1 sm:basis-auto sm:max-w-xs">
            <span className="sr-only">Search shards</span>
            <svg
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, set or item code"
              className="h-10 w-full rounded-full border border-line bg-surface pr-4 pl-9 text-sm outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent-soft sm:h-9"
            />
          </label>

          <PhoneSelect
            label="Drop type"
            value={dropType}
            onChange={setDropType}
            options={[{ value: ALL, label: "All drops" }, ...dropTypes.map((dt) => ({ value: dt.code, label: dt.name }))]}
          />
          <PhoneSelect
            label="Rarity"
            value={rarities.size === 0 ? ALL : rarities.size === 1 ? [...rarities][0] : "some"}
            onChange={(v) => setRarities(v === ALL || v === "some" ? new Set() : new Set([v as RarityCode]))}
            options={[
              { value: ALL, label: "All rarities" },
              ...(["C", "R", "U"] as RarityCode[]).map((c) => ({ value: c, label: RARITY_LABEL[c] })),
              { value: "some", label: "Several rarities", hidden: true },
            ]}
          />
          <div className={`${CHIPS_FROM_SM} max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-0.5 [scrollbar-width:none]`}>
            <Chip active={dropType === ALL} onClick={() => setDropType(ALL)}>
              All drops
            </Chip>
            {dropTypes.map((dt) => (
              <Chip
                key={dt.code}
                active={dropType === dt.code}
                onClick={() => setDropType(dt.code)}
              >
                {dt.name}
              </Chip>
            ))}
          </div>

          <div className={`${CHIPS_FROM_SM} max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-0.5 [scrollbar-width:none]`}>
            {(["C", "R", "U"] as RarityCode[]).map((code) => (
              <Chip
                key={code}
                active={rarities.has(code)}
                onClick={() => toggleRarity(code)}
                ariaPressed
              >
                <span
                  className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                    code === "U" ? "bg-ultra" : code === "R" ? "bg-rare" : "bg-common"
                  }`}
                  aria-hidden="true"
                />
                {RARITY_LABEL[code]}
              </Chip>
            ))}
          </div>

          <label className={HALF_ON_PHONE}>
            <span className="sr-only">Brand</span>
            <select
              value={creator}
              onChange={(e) => setCreator(e.target.value)}
              className="select-pill h-10 w-full rounded-full border border-line bg-surface pl-3.5 text-sm outline-none focus:border-accent sm:h-9 sm:w-auto"
            >
              <option value={ALL}>All brands</option>
              {creators.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {signedIn && (
            <label className={HALF_ON_PHONE}>
              <span className="sr-only">Show</span>
              <select
                value={ownership}
                onChange={(e) => setOwnership(e.target.value as OwnershipFilter)}
                className="select-pill h-10 w-full rounded-full border border-line bg-surface pl-3.5 text-sm outline-none focus:border-accent sm:h-9 sm:w-auto"
              >
                <option value="all">All shards</option>
                <option value="owned">Owned</option>
                <option value="missing">Missing</option>
                <option value="favorites">Favorites</option>
                <option value="wishlist">Wishlist</option>
                <option value="trade">Duplicates</option>
              </select>
            </label>
          )}

          <div className="ml-auto flex items-center gap-3 text-xs text-muted sm:text-sm">
            <span>
              {shardCount} shard{shardCount === 1 ? "" : "s"} · {setCount(visible)}
            </span>
            {filtered && (
              <button
                type="button"
                onClick={reset}
                className="font-medium text-accent hover:underline"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ---------- Results ---------- */}
      {sections.length === 0 ? (
        <p className="py-24 text-center text-muted">
          No shards match those filters.{" "}
          <button type="button" onClick={reset} className="font-medium text-accent hover:underline">
            Clear filters
          </button>
        </p>
      ) : (
        sections.map((sec) => (
          <section key={sec.code} id={dropAnchor(sec.name)} className="mt-14 max-sm:first-of-type:mt-6 scroll-mt-20 sm:scroll-mt-48">
            <div className="flex items-end gap-4 border-b-2 border-ink pb-3">
              <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                {sec.name}s
              </h2>
              <span className="mb-1 text-sm text-muted">
                {setCount(sec.sets)}
              </span>
            </div>
            <div className="mt-5 space-y-14 sm:mt-8">
              {sec.sets.map((v) => (
                <SetSection key={v.set.slug} set={v.set} shards={v.shards} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function SetSection({ set, shards }: { set: CatalogSet; shards: CatalogSet["shards"] }) {
  return (
    <article>
      <header className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            {set.creator}
          </p>
          <h3 className="font-display mt-1 text-2xl font-bold tracking-tight">
            <Link href={`/sets/${set.slug}/`} className="hover:text-accent">
              {set.name}
            </Link>
          </h3>
        </div>
        <span className="mb-1 text-sm text-muted">
          {set.multiFinish
            ? `${set.designCount} designs · ${rarityTiers(set.shards).length} rarity sets`
            : `${set.shards.length} shards`}
          {shards.length < set.shards.length && ` · ${shards.length} shown`}
        </span>
        {set.unreleased && <UnreleasedBadge status={set.unreleased} />}
        <div className="mb-0.5 ml-auto flex items-center gap-5">
          <SetProgressBadge set={set} />
          <Link
            href={`/sets/${set.slug}/`}
            className="inline-flex h-8 items-center rounded-full border border-ink/15 px-3.5 text-sm font-semibold hover:border-ink hover:bg-ink hover:text-white"
          >
            View set →
          </Link>
        </div>
      </header>
      {set.multiFinish ? (
        <div className="space-y-8">
          {rarityTiers(shards).map((t) => {
            const full = set.shards.filter((s) => s.rarity_code === t.code);
            return (
              <div key={t.code}>
                <TierHeading code={t.code} label={t.label} finish={t.finish} shards={full} size="sm" />
                <TileGrid shards={t.shards} />
              </div>
            );
          })}
        </div>
      ) : (
        <TileGrid shards={shards} />
      )}
    </article>
  );
}

function TileGrid({ shards }: { shards: CatalogSet["shards"] }) {
  return (
    <div className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {shards.map((shard) => (
        <ShardTile key={shard.shard_id} shard={shard} />
      ))}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  ariaPressed = false,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  ariaPressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ariaPressed ? active : undefined}
      className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors ${
        active ? "bg-ink text-white" : "text-ink hover:bg-paper"
      }`}
    >
      {children}
    </button>
  );
}
