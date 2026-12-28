"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { type ShowcaseStyle, useAuth } from "@/lib/auth";
import { CARD_BACKGROUNDS, CARD_BACKGROUND_GROUPS } from "@/lib/cardBackgrounds";
import type { CatalogShard } from "@/lib/catalog";
import { byFavoriteRank, type Holding } from "@/lib/collection";
import { SHOWCASE_SIZE } from "@/lib/collectionStats";
import type { CollectorCard } from "@/lib/collector";
import { runOrder } from "@/lib/editions";
import { useEditionsById, useMyEditions } from "@/lib/myEditions";
import { supabase } from "@/lib/supabase";
import { CollectorTile } from "./community/CommunityBrowser";
import { SHOWCASE_STYLES } from "./Showcase";

const RARITY_RANK: Record<string, number> = { U: 0, R: 1, C: 2 };

/**
 * The Card tab in My Collection: how your card looks in Community, with a
 * live preview. Changes save straight away, like the showcase layout.
 */
export function CollectorCardEditor({
  allShards,
  get,
  stats,
}: {
  allShards: CatalogShard[];
  get: (shardId: number) => Holding;
  stats: { unique: number; spares: number; complete: number; wish: number };
}) {
  const { user, profile, refreshProfile } = useAuth();
  const [ideaCount, setIdeaCount] = useState(0);
  // Shown straight away; null = as saved on the profile.
  const [choice, setChoice] = useState<{ style?: ShowcaseStyle | null; background?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase
      .from("set_ideas")
      .select("id", { count: "exact", head: true })
      .eq("author_id", user.id)
      .eq("status", "published")
      .eq("hidden", false)
      .then(({ count }) => {
        if (!cancelled) setIdeaCount(count ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // The same six the directory picks: favorites in order, else rarest owned.
  const showcaseIds = useMemo(() => {
    const favorites = allShards
      .filter((s) => get(s.shard_id).is_favorite)
      .sort((a, b) => byFavoriteRank(get(a.shard_id), get(b.shard_id)) || a.shard_id - b.shard_id);
    const list = favorites.length
      ? favorites
      : allShards
          .filter((s) => get(s.shard_id).qty_owned > 0)
          .sort(
            (a, b) =>
              (RARITY_RANK[a.rarity_code] ?? 3) - (RARITY_RANK[b.rarity_code] ?? 3) || a.shard_id - b.shard_id,
          );
    return list.slice(0, SHOWCASE_SIZE).map((s) => s.shard_id);
  }, [allShards, get]);
  const shardsById = useMemo(() => new Map(allShards.map((s) => [s.shard_id, s])), [allShards]);

  const { copies } = useMyEditions();
  const hidesEditions = !!profile?.page_hidden_tabs?.includes("editions");
  const { editions: editionsById } = useEditionsById(copies.map((c) => c.displate_id));

  if (!profile) return null;
  const showcaseStyle = profile.showcase_style ?? "fan";
  const savedStyle = profile.card_style ?? null;
  const savedBackground = profile.card_background ?? "night";
  const style = choice && "style" in choice ? (choice.style ?? null) : savedStyle;
  const background = choice?.background ?? savedBackground;
  const username = profile.username ?? "you";
  const editions = hidesEditions ? [] : [...new Set(copies.map((c) => c.displate_id))];

  const card: CollectorCard = {
    username,
    display_name: profile.display_name,
    bio: profile.bio,
    showcase_style: showcaseStyle,
    joined_at: profile.created_at,
    unique_owned: stats.unique,
    duplicates: stats.spares,
    sets_complete: stats.complete,
    wishlist_count: stats.wish,
    idea_count: ideaCount,
    last_active_at: new Date().toISOString(),
    showcase_ids: showcaseIds,
    card_style: style ?? showcaseStyle,
    card_background: background,
    edition_count: editions.length,
    edition_showcase_ids: editions
      .flatMap((id) => editionsById?.get(id) ?? [])
      .sort((a, b) => Number(b.tier === "ultra") - Number(a.tier === "ultra") || runOrder(a) - runOrder(b))
      .slice(0, 3)
      .map((e) => e.displate_id),
  };

  async function save(change: { card_style?: ShowcaseStyle | null; card_background?: string }) {
    if (!user) return;
    setChoice((c) => ({
      ...c,
      ...("card_style" in change ? { style: change.card_style } : {}),
      ...(change.card_background ? { background: change.card_background } : {}),
    }));
    setError(null);
    const { error: err } = await supabase.from("profiles").update(change).eq("id", user.id);
    if (err) {
      setChoice(null);
      setError(
        err.code === "42703" || err.code === "PGRST204"
          ? "Card styles need a database update first (the collector card migration)."
          : err.code === "23514"
            ? "That background needs a database update first (the card backgrounds migration)."
            : "Couldn't save that. Try again.",
      );
      return;
    }
    await refreshProfile();
    setChoice(null);
  }

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-32">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">Preview</p>
        <CollectorTile card={card} shardsById={shardsById} editionsById={editionsById} isMe={false} preview />
        <p className="mt-4 text-sm text-muted">
          {!profile.username ? (
            <>
              Your card needs a username.{" "}
              <Link href="/welcome/" className="font-medium text-accent hover:underline">
                Choose one
              </Link>
            </>
          ) : profile.is_public ? (
            <>
              This is your card in{" "}
              <Link href="/community/" className="font-medium text-accent hover:underline">
                Community
              </Link>
              .
            </>
          ) : (
            <>
              Your collection is private, so your card isn&apos;t listed in Community yet. Make it
              public on the{" "}
              <Link href="/account/" className="font-medium text-accent hover:underline">
                account page
              </Link>
              .
            </>
          )}
        </p>
      </div>

      <div className="space-y-10">
        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">Layout</h2>
          <p className="mt-1 text-sm text-muted">
            How your top six favorites sit on the card. With no favorites, it shows your rarest shards.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <StyleOption active={style === null} onClick={() => save({ card_style: null })}>
              Same as my showcase
              <span className="ml-1.5 opacity-60">
                ({SHOWCASE_STYLES.find((s) => s.value === showcaseStyle)?.label})
              </span>
            </StyleOption>
            {SHOWCASE_STYLES.map((s) => (
              <StyleOption key={s.value} active={style === s.value} onClick={() => save({ card_style: s.value })}>
                {s.label}
              </StyleOption>
            ))}
          </div>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">Background</h2>
          {CARD_BACKGROUND_GROUPS.map((g) => (
            <div key={g.value} className="mt-4">
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{g.label}</h3>
              <div className="mt-2 grid grid-cols-3 gap-3 sm:grid-cols-6">
                {CARD_BACKGROUNDS.filter((b) => b.group === g.value).map((b) => {
                  const active = background === b.value;
                  return (
                    <button
                      key={b.value}
                      type="button"
                      onClick={() => save({ card_background: b.value })}
                      aria-pressed={active}
                      className="group text-left"
                    >
                      <span
                        className={`block h-14 rounded-xl ring-offset-2 ring-offset-paper transition ${
                          active ? "ring-2 ring-accent" : "ring-1 ring-line group-hover:ring-ink/30"
                        }`}
                        style={{ background: b.css }}
                      />
                      <span className={`mt-1.5 block text-sm ${active ? "font-semibold" : "text-muted"}`}>
                        {b.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function StyleOption({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-9 rounded-full border px-4 text-sm font-medium transition-colors ${
        active ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink hover:border-ink/30"
      }`}
    >
      {children}
    </button>
  );
}
