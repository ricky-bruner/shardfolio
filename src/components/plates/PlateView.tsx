"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { type PendingAction, ReasonDialog } from "@/components/admin/ReasonDialog";
import { RecordLine } from "@/components/ai/RecordLine";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { HeartIcon } from "@/components/ideas/IdeasBrowser";
import { PageBand } from "@/components/PageBand";
import { useAuth } from "@/lib/auth";
import type { CatalogShard } from "@/lib/catalog";
import { restorePlate, setPlateHidden } from "@/lib/moderation";
import {
  deletePlate,
  displateArtistUrl,
  displateDesignUrl,
  FINISH_LABEL,
  loadPlateCard,
  ORIENTATION_LABEL,
  type PlateCard,
  plateEditPath,
  plateImage,
  PLATES_PATH,
  type Placement,
  type PlateSet,
  reportPlate,
  setPlateLike,
  sizeLabel,
  TAG_LABEL,
} from "@/lib/plates";
import { collectorPath, setPath } from "@/lib/share";
import { PlateMockup } from "./PlateMockup";

/** One backing plate: its art, details, the sets it suits, likes and reports. */
export function PlateView({ sets, shards }: { sets: PlateSet[]; shards: CatalogShard[] }) {
  const { ready, user, profile } = useAuth();
  const router = useRouter();
  const id = Number(useSearchParams().get("id"));
  const [plate, setPlate] = useState<PlateCard | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  // A visitor's own layout while they play with it (never saved); null shows the saved one.
  const [trying, setTrying] = useState<Placement[] | null>(null);

  useEffect(() => {
    if (!ready || !id) return;
    let live = true;
    loadPlateCard(id)
      .then((p) => live && setPlate(p))
      .catch(() => live && setError("Couldn’t load this plate. Try refreshing the page."));
    return () => {
      live = false;
    };
  }, [ready, id, user?.id]);

  if (!id || plate === null) {
    return (
      <PageBand className="py-10 sm:py-16">
        <h1 className="font-display text-3xl font-bold">Backing plate not found</h1>
        <p className="mt-2 text-white/60">
          It may have been removed.{" "}
          <Link href={PLATES_PATH} className="font-medium text-[#c7b4ff] hover:underline">
            See all backing plates
          </Link>
        </p>
      </PageBand>
    );
  }
  if (!plate) {
    return (
      <PageBand className="py-10 sm:py-16">
        <p className="text-white/60">{error ?? "Loading backing plate…"}</p>
      </PageBand>
    );
  }

  const p = plate;
  const plateSets = p.set_ids.map((sid) => sets.find((s) => s.id === sid)).filter((s): s is PlateSet => !!s);
  const canLike = !!user && !p.is_mine && !p.hidden && !p.removed_at;
  const tray = plateSets.map((s) => ({ label: `${s.creator} · ${s.name}`, shards: shards.filter((x) => x.set_id === s.id) }));
  // The saved layout can only show shards the site knows; trying adds the plate's sets' shards.
  const shardMap = new Map(shards.map((s) => [s.shard_id, s]));

  async function toggleLike() {
    if (!user || !canLike) return;
    const like = !p.liked_by_me;
    setPlate({ ...p, liked_by_me: like, like_count: p.like_count + (like ? 1 : -1) });
    if (!(await setPlateLike(user.id, p.id, like))) {
      setPlate(p);
      setError("Couldn’t save that. Try again.");
    }
  }

  async function sendReport() {
    if (!user || !reason.trim()) return;
    setBusy(true);
    const okay = await reportPlate(user.id, p.id, reason);
    setBusy(false);
    if (!okay) return setError("Couldn’t send your report. Try again.");
    setReported(true);
    setReporting(false);
  }

  async function remove() {
    if (!window.confirm(`Delete your backing plate “${p.design_name}”? This can’t be undone.`)) return;
    setBusy(true);
    const err = await deletePlate(p.id);
    if (err) {
      setBusy(false);
      return setError(err);
    }
    router.push(PLATES_PATH);
  }

  return (
    <>
      <PageBand className="py-6 sm:py-10">
        <CommunityTabs active="plates" />
        <div className="mt-6 grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
          <div className="grid min-h-72 place-items-center rounded-2xl bg-black/20 p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={plateImage(p.image_url, 900)}
              alt={p.design_name}
              decoding="async"
              referrerPolicy="no-referrer"
              className="max-h-[32rem] max-w-full rounded-sm object-contain shadow-[0_20px_60px_rgb(0_0_0/0.5)]"
            />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">Backing plate idea</p>
            <h1 className="font-display mt-3 text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">
              {p.design_name}
            </h1>
            <p className="mt-3 text-white/70">
              {p.brand_name ? (
                <>Licensed {p.brand_name} design</>
              ) : p.artist_nick ? (
                <>
                  By{" "}
                  <a
                    href={displateArtistUrl(p.artist_nick)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#c7b4ff] hover:underline"
                  >
                    {p.artist_name ?? p.artist_nick}
                  </a>{" "}
                  on Displate
                </>
              ) : (
                <>A Displate design</>
              )}
            </p>
            {p.artist_username && (
              <p className="mt-1 text-sm text-white/60">
                {p.author_username === p.artist_username ? "Suggested by the artist, " : "The artist collects here too: "}
                <Link href={collectorPath(p.artist_username)} className="font-medium text-[#c7b4ff] hover:underline">
                  @{p.artist_username}
                </Link>
              </p>
            )}
            <RecordLine displateId={p.displate_id} dark className="mt-3" />
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href={displateDesignUrl(p.displate_id)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
              >
                View on Displate ↗
              </a>
              <button
                type="button"
                onClick={toggleLike}
                disabled={!canLike}
                aria-pressed={p.liked_by_me}
                title={!user ? "Sign in to like plates" : p.is_mine ? "Your own plate" : undefined}
                className={`inline-flex h-11 items-center gap-2 rounded-full border px-5 font-semibold transition-colors disabled:cursor-default ${
                  p.liked_by_me ? "border-rose-400 bg-rose-500/15 text-rose-200" : "border-white/25 text-white hover:border-white/60"
                }`}
              >
                <HeartIcon filled={p.liked_by_me} size={16} />
                {p.like_count} {p.like_count === 1 ? "like" : "likes"}
              </button>
            </div>
          </div>
        </div>
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <section aria-labelledby="on-the-wall">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 id="on-the-wall" className="font-display text-xl font-bold tracking-tight">
                {trying ? "Your layout" : "On the wall"}
              </h2>
              <p className="text-sm text-muted">
                {trying
                  ? "Play with it as much as you like: it isn’t saved."
                  : p.layout.length
                    ? `@${p.author_username ?? "the suggester"}’s layout, at true scale.`
                    : "At true scale. No shards laid out yet."}
              </p>
              <span className="ml-auto flex gap-3 text-sm font-semibold">
                {trying ? (
                  <>
                    <button type="button" onClick={() => setTrying(p.layout)} className="text-accent hover:underline">
                      Reset
                    </button>
                    <button type="button" onClick={() => setTrying(null)} className="text-accent hover:underline">
                      Done
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setTrying(p.layout)} className="text-accent hover:underline">
                    Try your own layout
                  </button>
                )}
              </span>
            </div>
            <PlateMockup
              className="mt-3"
              imageUrl={p.image_url}
              size={p.size}
              orientation={p.orientation}
              shards={shardMap}
              layout={trying ?? p.layout}
              onChange={trying ? setTrying : undefined}
              tray={trying ? tray : undefined}
            />
          </section>
      </div>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">

          {p.removed_at && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {p.is_mine
                ? "Displate has removed this design, so this plate is hidden on Shardfolio and only you can see it. If it's back on Displate, tell us and we'll restore it."
                : "Removed by Displate: the daily link check found the design gone, so the plate is hidden."}
            </p>
          )}
          {p.hidden && !p.is_mine && profile?.role === "admin" && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Hidden by a moderator.</p>
          )}
          {p.hidden && p.is_mine && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              A moderator has hidden this plate, so only you can see it.
            </p>
          )}
          {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

          {p.note && (
            <blockquote className="rounded-2xl border border-line bg-surface p-5">
              <p className="text-[15px] leading-relaxed">“{p.note}”</p>
              {p.author_username && (
                <footer className="mt-2 text-sm text-muted">
                  <Link href={collectorPath(p.author_username)} className="hover:underline">
                    @{p.author_username}
                  </Link>
                </footer>
              )}
            </blockquote>
          )}

          <section>
            <h2 className="font-display text-xl font-bold tracking-tight">Suggested for</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {plateSets.map((s) => (
                <li key={s.id}>
                  <Link
                    href={setPath(s.slug)}
                    className="inline-block rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:border-ink"
                  >
                    {s.creator} · {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-6">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-2xl border border-line bg-surface p-5 text-sm">
            <dt className="text-muted">Size</dt>
            <dd className="font-medium">{sizeLabel(p.size)}</dd>
            <dt className="text-muted">Finish</dt>
            <dd className="font-medium">{FINISH_LABEL[p.finish]}</dd>
            <dt className="text-muted">Orientation</dt>
            <dd className="font-medium">{ORIENTATION_LABEL[p.orientation]}</dd>
            {p.tags.length > 0 && (
              <>
                <dt className="text-muted">Style</dt>
                <dd className="font-medium">{p.tags.map((t) => TAG_LABEL[t]).join(", ")}</dd>
              </>
            )}
            <dt className="text-muted">Suggested by</dt>
            <dd className="font-medium">
              {p.author_username ? (
                <Link href={collectorPath(p.author_username)} className="hover:underline">
                  @{p.author_username}
                </Link>
              ) : (
                "You"
              )}
            </dd>
          </dl>

          {profile?.role === "admin" && (
            <div>
              <ReasonDialog
                action={pending}
                onDone={(ok) => {
                  setPending(null);
                  if (ok) void loadPlateCard(p.id).then((fresh) => fresh && setPlate(fresh));
                }}
              />
              <button
                type="button"
                onClick={() =>
                  setPending(
                    p.removed_at
                      ? {
                          title: `Restore “${p.design_name}”`,
                          blurb:
                            "Only if the design is still on Displate. Every plate of this design comes back, its suggesters are told, and the design isn't checked again.",
                          confirmLabel: "Restore plate",
                          placeholder: "How you checked it's still on Displate",
                          run: (why) => restorePlate(p.id, why),
                        }
                      : p.hidden
                      ? {
                          title: `Unhide “${p.design_name}”`,
                          blurb: "It goes back in the gallery and on set pages.",
                          confirmLabel: "Unhide plate",
                          run: (why) => setPlateHidden(p.id, false, why),
                        }
                      : {
                          title: `Hide “${p.design_name}”`,
                          blurb: "Only its author and admins will see it, and its reports are cleared.",
                          confirmLabel: "Hide plate",
                          danger: true,
                          run: (why) => setPlateHidden(p.id, true, why),
                        },
                  )
                }
                className="h-9 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink"
              >
                {p.removed_at ? "Restore (admin)" : p.hidden ? "Unhide (admin)" : "Hide (admin)"}
              </button>
            </div>
          )}

          {p.is_mine && (
            <div className="flex flex-wrap gap-2">
              <Link
                href={plateEditPath(p.id)}
                className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/85"
              >
                Edit
              </Link>
              <button
                type="button"
                disabled={busy}
                onClick={remove}
                className="h-9 rounded-full px-4 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          )}

          <div className="text-sm text-muted">
            {user && !p.is_mine && !p.hidden && !p.removed_at && !reported && !reporting && (
              <button type="button" onClick={() => setReporting(true)} className="font-medium hover:text-ink">
                Report this plate
              </button>
            )}
            {reported && <p>Thanks, a moderator will take a look.</p>}
            {reporting && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendReport();
                }}
                className="space-y-2"
              >
                <label className="block font-medium text-ink" htmlFor="plate-report">
                  What&rsquo;s wrong with it?
                </label>
                <textarea
                  id="plate-report"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  rows={3}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink outline-none focus:border-accent"
                  placeholder="For example: not a real Displate, or offensive art"
                />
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
          <p className="text-xs text-muted">
            Art shown from Displate. Shardfolio is a fan project, not affiliated with Displate.
          </p>
        </aside>
      </div>
    </>
  );
}
