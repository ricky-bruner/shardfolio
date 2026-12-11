"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { OwnedMark } from "@/components/OwnControls";
import { PageBand } from "@/components/PageBand";
import { useAuth } from "@/lib/auth";
import type { CatalogShard } from "@/lib/catalog";
import { collectorHref, isPublicCollector } from "@/lib/collector";
import {
  artCredit,
  artistLink,
  artLink,
  artName,
  fanArts,
  loadIdeaCard,
  loadSlots,
  slotRarities,
  timeAgo,
  type IdeaCard,
  type SlotArt,
} from "@/lib/ideas";
import { supabase } from "@/lib/supabase";
import { EmptySlot, IdeaArt, IdeaFan } from "./IdeaArt";
import { HeartIcon } from "./IdeasBrowser";

export function IdeaView({ shards }: { shards: CatalogShard[] }) {
  const id = Number(useSearchParams().get("id"));
  const router = useRouter();
  const { ready, user, profile } = useAuth();
  const shardsById = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const [card, setCard] = useState<IdeaCard | null | undefined>(undefined);
  const [slots, setSlots] = useState<Map<number, SlotArt>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  // The author's name links to their page only if their collection is public.
  const [authorPublic, setAuthorPublic] = useState<{ name: string; ok: boolean } | null>(null);
  const author = card?.author_username ?? null;

  useEffect(() => {
    if (!author) return;
    let cancelled = false;
    isPublicCollector(author).then((ok) => {
      if (!cancelled) setAuthorPublic({ name: author, ok });
    });
    return () => {
      cancelled = true;
    };
  }, [author]);

  useEffect(() => {
    if (!ready || !Number.isInteger(id) || id <= 0) return;
    let cancelled = false;
    (async () => {
      try {
        const c = await loadIdeaCard(id);
        const s = c ? (await loadSlots([id], shardsById)).get(id) : undefined;
        if (cancelled) return;
        setCard(c);
        setSlots(s ?? new Map());
      } catch {
        if (!cancelled) setError("Couldn't load this idea. Try refreshing the page.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, id, user?.id, shardsById]);

  const validId = Number.isInteger(id) && id > 0;
  if (!validId || card === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="font-display text-3xl font-bold">Idea not found</h1>
        <p className="mt-2 text-muted">It may have been removed, or it&apos;s still a draft.</p>
        <Link href="/ideas/" className="mt-6 inline-block font-medium text-accent hover:underline">
          See all set ideas
        </Link>
      </div>
    );
  }
  if (!card) {
    return (
      <p className="py-24 text-center text-muted">{error ?? "Loading idea…"}</p>
    );
  }

  const rarities = slotRarities(card.drop_type_code);
  const isAdmin = profile?.role === "admin";
  const canLike = !!user && !card.is_mine && card.status === "published";

  async function toggleLike() {
    if (!user || !card) return;
    if (!canLike) return;
    const liked = !card.liked_by_me;
    setCard({ ...card, liked_by_me: liked, like_count: card.like_count + (liked ? 1 : -1) });
    const { error: err } = liked
      ? await supabase.from("set_idea_likes").insert({ user_id: user.id, idea_id: card.id })
      : await supabase.from("set_idea_likes").delete().eq("user_id", user.id).eq("idea_id", card.id);
    if (err) {
      setCard(card);
      setError("Couldn't save that. Try again.");
    }
  }

  async function report() {
    if (!user || !card || !reason.trim()) return;
    setBusy(true);
    const { error: err } = await supabase
      .from("set_idea_reports")
      .insert({ idea_id: card.id, reporter_id: user.id, reason: reason.trim().slice(0, 500) });
    setBusy(false);
    if (err && err.code !== "23505") {
      setError("Couldn't send your report. Try again.");
      return;
    }
    setReported(true);
    setReporting(false);
  }

  async function setHidden(hide: boolean) {
    if (!card) return;
    setBusy(true);
    const { error: err } = await supabase.rpc("set_idea_hidden", { idea: card.id, hide });
    setBusy(false);
    if (err) setError("Couldn't change that. Try again.");
    else setCard({ ...card, hidden: hide });
  }

  async function remove() {
    if (!card || !confirm(`Delete “${card.title}”? This can't be undone.`)) return;
    setBusy(true);
    const { error: err } = await supabase.from("set_ideas").delete().eq("id", card.id);
    setBusy(false);
    if (err) setError("Couldn't delete this idea. Try again.");
    else router.push("/ideas/");
  }

  return (
    <>
      <PageBand className="grid items-center gap-5 py-6 sm:gap-8 sm:py-10 md:grid-cols-[1.2fr_1fr] md:py-14">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">
            {card.maker_name ? `${card.maker_name} · ` : ""}Set idea · {card.drop_type}
          </p>
          <h1 className="font-display mt-2 text-4xl leading-[0.95] font-extrabold tracking-tight break-words sm:text-5xl">
            {card.title}
          </h1>
          {card.theme && <p className="mt-3 max-w-xl text-white/70">{card.theme}</p>}
          <p className="mt-4 text-sm text-white/60">
            by{" "}
            {author && authorPublic?.name === author && authorPublic.ok ? (
              <Link href={collectorHref(author)} className="font-semibold text-white hover:underline">
                @{author}
              </Link>
            ) : (
              <span className="font-semibold text-white">@{author ?? "unknown"}</span>
            )}
            {card.published_at && ` · ${timeAgo(card.published_at)}`}
          </p>

          {(card.status === "draft" || card.hidden) && (
            <p className="mt-4 inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm text-white/80">
              {card.hidden
                ? "Hidden by a moderator: only you and admins can see it."
                : "Draft: only you can see it."}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {card.status === "published" && (
              <button
                type="button"
                onClick={user ? toggleLike : () => router.push("/signin/")}
                disabled={!!user && !canLike}
                aria-pressed={card.liked_by_me}
                title={card.is_mine ? "Your own idea" : undefined}
                className={`inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors ${
                  card.liked_by_me
                    ? "bg-rose-500 text-white hover:bg-rose-600"
                    : "bg-white text-ink hover:bg-white/90 disabled:bg-white/15 disabled:text-white/70"
                }`}
              >
                <HeartIcon filled={card.liked_by_me} size={16} />
                {card.like_count} {card.liked_by_me ? "· You want this" : card.like_count === 1 ? "wants this" : "want this"}
              </button>
            )}
            {card.is_mine && (
              <>
                <Link
                  href={`/ideas/new/?id=${card.id}`}
                  className="inline-flex h-10 items-center rounded-full border border-white/25 px-5 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={remove}
                  disabled={busy}
                  className="inline-flex h-10 items-center rounded-full px-4 text-sm font-medium text-white/60 hover:text-white"
                >
                  Delete
                </button>
              </>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setHidden(!card.hidden)}
                disabled={busy}
                className="inline-flex h-10 items-center rounded-full border border-amber-300/40 px-4 text-sm font-medium text-amber-200 hover:bg-amber-300/10"
              >
                {card.hidden ? "Unhide" : "Hide (admin)"}
              </button>
            )}
          </div>
        </div>
        <IdeaFan
          cards={fanArts(slots, card.drop_type_code)}
          className="mx-auto hidden h-72 w-full max-w-sm sm:block"
          cardClass="w-36 md:w-40"
        />
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-5 pb-12 sm:pt-10 sm:px-6">
        {error && <p className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        <ol className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
          {rarities.map((r, i) => {
            const art = slots.get(i + 1);
            return (
              <li key={i} className="group relative min-w-0">
                {art ? (
                  <a
                    href={artLink(art)}
                    {...(art.kind === "design" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className="block"
                  >
                    <IdeaArt art={art} rarity={r} tag />
                  </a>
                ) : (
                  <EmptySlot rarity={r} />
                )}
                {art?.kind === "shard" && <OwnedMark shardId={art.shard.shard_id} />}
                {art && <SlotCaption art={art} />}
              </li>
            );
          })}
        </ol>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 text-sm text-muted">
          <p className="max-w-2xl">
            A fan idea, not a real or announced Displate set. Each design links to its
            page on Displate, where the artist sells it.
          </p>
          {user && !card.is_mine && card.status === "published" && !reported && !reporting && (
            <button type="button" onClick={() => setReporting(true)} className="font-medium hover:text-ink">
              Report this idea
            </button>
          )}
          {reported && <p>Thanks, a moderator will take a look.</p>}
        </div>
        {reporting && (
          <form
            className="mt-4 max-w-xl space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void report();
            }}
          >
            <label className="block text-sm">
              <span className="font-medium">What&apos;s wrong with it?</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                rows={3}
                required
                className="mt-1 block w-full rounded-xl border border-line bg-surface px-3 py-2 outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy || !reason.trim()}
                className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Send report
              </button>
              <button type="button" onClick={() => setReporting(false)} className="h-9 px-3 text-sm text-muted">
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

export function SlotCaption({ art }: { art: SlotArt }) {
  const artist = artistLink(art);
  return (
    <div className="mt-3 px-0.5">
      <p className="truncate text-sm font-semibold leading-tight" title={artName(art)}>
        {artName(art)}
      </p>
      <p className="mt-0.5 truncate text-xs text-muted">
        {artist ? (
          <a href={artist} target="_blank" rel="noopener noreferrer" className="hover:text-accent hover:underline">
            {artCredit(art)}
          </a>
        ) : (
          artCredit(art)
        )}
        {art.kind === "shard" ? " · in the catalog" : " · on Displate ↗"}
      </p>
    </div>
  );
}
