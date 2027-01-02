"use client";

import { useCallback, useEffect, useState } from "react";
import { type ArtistSync, displateArtistUrl, hideArtist, type ListedArtist, loadArtistSync, searchArtists } from "@/lib/artists";
import { type PendingAction, ReasonDialog } from "./ReasonDialog";

const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";

type Who = Pick<ListedArtist, "author_id" | "nick" | "display_name">;

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/** How reading Displate's verified artists is going, and taking one off the site. */
export function VerifiedArtists() {
  const [sync, setSync] = useState<ArtistSync | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Who[]>([]);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const reload = useCallback(() => {
    loadArtistSync()
      .then((s) => {
        setSync(s);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);

  async function search() {
    try {
      setFound((await searchArtists(q, "name")).artists);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const ask = (a: Who, hide: boolean) =>
    setPending({
      title: `${hide ? "Hide" : "Show"} ${a.display_name}`,
      blurb: hide
        ? "They'll no longer show in the artist search, straight away. You can put them back."
        : "They'll show in the artist search again while they're on Displate's verified list.",
      confirmLabel: hide ? "Hide" : "Show again",
      run: (why) => hideArtist(a.author_id, hide, why),
    });

  const row = (a: Who, hide: boolean) => (
    <li key={a.author_id} className="flex items-center gap-3 px-4 py-2 text-sm">
      <a
        href={displateArtistUrl(a.nick)}
        target="_blank"
        rel="noopener noreferrer"
        className="min-w-0 flex-1 truncate font-medium hover:underline"
      >
        {a.display_name} <span className="font-normal text-muted">{a.nick} ↗</span>
      </a>
      <button type="button" className={SMALL_BTN} onClick={() => ask(a, hide)}>
        {hide ? "Hide" : "Show again"}
      </button>
    </li>
  );
  const LIST = "mt-3 max-w-2xl divide-y divide-line rounded-2xl border border-line bg-surface";
  const s = sync?.sweep;

  return (
    <section>
      <ReasonDialog
        action={pending}
        onDone={(ok) => {
          setPending(null);
          if (ok) {
            setFound([]);
            reload();
          }
        }}
      />
      <h2 className="font-display text-2xl font-bold">Verified artists</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Read from Displate&rsquo;s own list once a week, over a few hours. New ones show in the artist search straight
        away. Their artworks and collections come from their own pages, about 40 pages an hour.
      </p>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {sync === null && <p className="mt-3 text-sm text-muted">Run the artists migration in Supabase first.</p>}
      {sync && (
        <>
          <p className="mt-3 text-sm">
            {sync.artists.toLocaleString("en-US")} artist{sync.artists === 1 ? "" : "s"}.{" "}
            <span className="text-muted">
              {!s
                ? "The list hasn't been read yet."
                : s.finished_at
                  ? `Last read in full ${when(s.finished_at)}, ${s.added.toLocaleString("en-US")} new.`
                  : `Reading the list now, up to page ${s.next_page}${s.total ? ` of about ${Math.ceil(s.total / 30)}` : ""}${s.last_run_at ? `; last run ${when(s.last_run_at)}` : ""}.`}
            </span>
          </p>
          {sync.works && (
            <p className="mt-1 text-sm">
              {sync.works.artworks.toLocaleString("en-US")} artworks, from {sync.works.read.toLocaleString("en-US")} of
              their pages ({sync.works.megabytes} MB).{" "}
              {sync.works.last_at && <span className="text-muted">Last one read {when(sync.works.last_at)}.</span>}
            </p>
          )}
          {sync.collections && (
            <p className="mt-1 text-sm">
              {sync.collections.read.toLocaleString("en-US")} of {sync.collections.known.toLocaleString("en-US")} collections
              read. <span className="text-muted">They wait until every artist&rsquo;s artworks are in.</span>
            </p>
          )}
          {sync.collections?.error && <p className="mt-1 text-sm text-red-700">{sync.collections.error}</p>}
          {s?.error && <p className="mt-1 text-sm text-red-700">{s.error}</p>}
          {!!sync.works?.failing.length && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium text-muted">
                {sync.works.failing.length} page{sync.works.failing.length === 1 ? "" : "s"} couldn&rsquo;t be read;
                tried again after a day
              </summary>
              <ul className="mt-2 space-y-1 text-muted">
                {sync.works.failing.map((f) => (
                  <li key={f.nick}>
                    <span className="font-medium text-ink">{f.nick}</span> {f.error}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <form
            className="mt-4 flex max-w-md gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) search();
            }}
          >
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find an artist to hide"
              aria-label="Find an artist to hide"
              className="h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-3.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
            />
            <button type="submit" className="h-9 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink">
              Find
            </button>
          </form>
          {found.length > 0 && <ul className={LIST}>{found.map((a) => row(a, true))}</ul>}
          {sync.hidden.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-semibold">Hidden</h3>
              <ul className={LIST}>{sync.hidden.map((a) => row(a, false))}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
