"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import type { CatalogSet, CatalogShard } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { progressLabel, setProgress } from "@/lib/progress";
import { ShardArt, ShardTile } from "./ShardTile";
import { Avatar } from "./UserMenu";

type Tab = "owned" | "sets" | "wishlist" | "duplicates";

export function CollectionView({ sets }: { sets: CatalogSet[] }) {
  const { ready, user, profile } = useAuth();
  const { loaded, get, holdings, error } = useCollection();
  const [tab, setTab] = useState<Tab>("owned");

  const allShards = useMemo(() => sets.flatMap((s) => s.shards), [sets]);

  const stats = useMemo(() => {
    let total = 0;
    let unique = 0;
    let spares = 0;
    let wish = 0;
    const byRarity = { C: 0, R: 0, U: 0 } as Record<string, number>;
    for (const s of allShards) {
      const h = get(s.shard_id);
      if (h.qty_owned > 0) {
        unique++;
        total += h.qty_owned;
        spares += h.qty_owned - 1;
        byRarity[s.rarity_code] = (byRarity[s.rarity_code] ?? 0) + 1;
      }
      if (h.on_wishlist) wish++;
    }
    const complete = sets.filter((set) => setProgress(set, get).complete).length;
    return { total, unique, spares, wish, byRarity, complete };
  }, [allShards, sets, get]);

  if (!ready || (user && !loaded)) {
    return <p className="py-24 text-center text-muted">Loading your collection…</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">My Collection</h1>
        <p className="mt-3 text-muted">
          Sign in to mark the shards you own, keep a wishlist and track your
          progress on every set.
        </p>
        <Link
          href="/signin/"
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-ink px-6 font-medium text-white hover:bg-ink/85"
        >
          Sign in
        </Link>
      </div>
    );
  }

  const name = profile?.username ?? user.email ?? "You";
  const owned = allShards.filter((s) => get(s.shard_id).qty_owned > 0);
  const wishlist = allShards.filter((s) => get(s.shard_id).on_wishlist);
  const duplicates = allShards.filter((s) => get(s.shard_id).qty_owned > 1);

  return (
    <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
      {/* ---------- Profile card ---------- */}
      <aside className="self-start rounded-2xl border border-line bg-surface p-5 shadow-sm lg:sticky lg:top-20">
        <div className="flex flex-col items-center text-center">
          <Avatar name={name} size={72} />
          <p className="mt-3 text-lg font-semibold">
            {profile?.username ? `@${profile.username}` : name}
          </p>
          {!profile?.username && (
            <Link href="/welcome/" className="mt-1 text-sm font-medium text-accent hover:underline">
              Choose a username
            </Link>
          )}
        </div>
        <dl className="mt-5 divide-y divide-line border-t border-line text-sm">
          <StatRow label="Shards owned" value={stats.unique} of={allShards.length} />
          <StatRow label="Commons" value={stats.byRarity.C} dot="bg-common" />
          <StatRow label="Rares" value={stats.byRarity.R} dot="bg-rare" />
          <StatRow label="Ultra-Rares" value={stats.byRarity.U} dot="bg-ultra" />
          <StatRow label="Sets complete" value={stats.complete} of={sets.length} />
          <StatRow label="Duplicates" value={stats.spares} />
          <StatRow label="Wishlist" value={stats.wish} />
        </dl>
      </aside>

      {/* ---------- Tabs ---------- */}
      <section>
        <div className="flex flex-wrap items-center gap-1 border-b border-line">
          <TabButton active={tab === "owned"} onClick={() => setTab("owned")} count={owned.length}>
            Owned
          </TabButton>
          <TabButton active={tab === "sets"} onClick={() => setTab("sets")}>
            Sets
          </TabButton>
          <TabButton active={tab === "wishlist"} onClick={() => setTab("wishlist")} count={wishlist.length}>
            Wishlist
          </TabButton>
          <TabButton active={tab === "duplicates"} onClick={() => setTab("duplicates")} count={duplicates.length}>
            Duplicates
          </TabButton>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="mt-6">
          {tab === "owned" && (
            <ShardGrid
              shards={owned}
              empty={
                <>
                  You haven&apos;t marked any shards yet. Open the{" "}
                  <Link href="/" className="font-medium text-accent hover:underline">
                    catalog
                  </Link>{" "}
                  and press <strong>+ Own</strong> on the ones you have.
                </>
              }
            />
          )}
          {tab === "wishlist" && (
            <ShardGrid
              shards={wishlist}
              empty="Your wishlist is empty. Tap the heart on any shard to add it."
            />
          )}
          {tab === "duplicates" && (
            <ShardGrid
              shards={duplicates}
              empty="No duplicates yet. Use + on an owned shard to record extra copies."
            />
          )}
          {tab === "sets" && <SetList sets={sets} hasAny={holdings.size > 0} />}
        </div>
      </section>
    </div>
  );
}

function ShardGrid({ shards, empty }: { shards: CatalogShard[]; empty: React.ReactNode }) {
  if (shards.length === 0) {
    return <p className="py-16 text-center text-muted">{empty}</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
      {shards.map((s) => (
        <ShardTile key={s.shard_id} shard={s} />
      ))}
    </div>
  );
}

function SetList({ sets, hasAny }: { sets: CatalogSet[]; hasAny: boolean }) {
  const { get } = useCollection();
  const [showAll, setShowAll] = useState(false);

  const rows = sets
    .map((set) => ({ set, p: setProgress(set, get) }))
    .sort((a, b) => b.p.owned / b.p.total - a.p.owned / a.p.total);
  const started = rows.filter((r) => r.p.owned > 0);
  const shown = showAll || !hasAny ? rows : started;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between text-sm text-muted">
        <span>
          {started.length} of {sets.length} sets started
        </span>
        {hasAny && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="font-medium text-accent hover:underline"
          >
            {showAll ? "Only sets I've started" : "Show all sets"}
          </button>
        )}
      </div>
      <ul className="space-y-4">
        {shown.map(({ set, p }) => {
          const pct = Math.round((p.owned / p.total) * 100);
          return (
            <li key={set.slug} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Link href={`/sets/${set.slug}/`} className="font-semibold hover:text-accent">
                  {set.creator} <span className="text-muted">·</span> {set.name}
                </Link>
                <span className="text-xs text-muted">{set.dropType}</span>
                <span className={`ml-auto text-sm font-medium ${p.complete ? "text-emerald-700" : ""}`}>
                  {p.complete ? "Complete ✓" : progressLabel(set, p)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                <div
                  className={`h-full rounded-full ${p.complete ? "bg-emerald-500" : "bg-accent"}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
                {set.shards.map((s) => {
                  const have = get(s.shard_id).qty_owned > 0;
                  return (
                    <div
                      key={s.shard_id}
                      className={`w-12 shrink-0 ${have ? "" : "opacity-35 grayscale"}`}
                      title={`${s.display_name} (${s.rarity})${have ? "" : " · missing"}`}
                    >
                      <ShardArt shard={s} width={120} />
                    </div>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function StatRow({
  label,
  value,
  of,
  dot,
}: {
  label: string;
  value: number;
  of?: number;
  dot?: string;
}) {
  return (
    <div className="flex items-center justify-between py-2">
      <dt className="flex items-center gap-2 text-muted">
        {dot && <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />}
        {label}
      </dt>
      <dd className="font-semibold tabular-nums">
        {value}
        {of !== undefined && <span className="font-normal text-muted"> / {of}</span>}
      </dd>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${
        active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
      }`}
    >
      {children}
      {count !== undefined && (
        <span className="ml-1.5 rounded-full bg-paper px-1.5 text-xs tabular-nums text-muted">
          {count}
        </span>
      )}
    </button>
  );
}
