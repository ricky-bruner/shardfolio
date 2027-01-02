"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SELECT } from "@/components/Filters";
import { BrowseTabs } from "@/components/BandTabs";
import { PageBand } from "@/components/PageBand";
import {
  ARTISTS_PATH,
  ARTISTS_PER_PAGE,
  type ArtistSort,
  type ListedArtist,
  searchArtists,
} from "@/lib/artists";
import { ArtistCard } from "./ArtistCard";

type Found = { q: string; sort: ArtistSort; free: boolean; artists: ListedArtist[]; total: number };

/** Search Displate's verified artists by name. */
export function ArtistsBrowser() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [sort, setSort] = useState<ArtistSort>("displate");
  const [free, setFree] = useState(params.get("free") === "1");
  const [found, setFound] = useState<Found | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const term = q.trim();

  useEffect(() => {
    let live = true;
    // Wait for a pause in typing.
    const timer = setTimeout(() => {
      const query = [term && `q=${encodeURIComponent(term)}`, free && "free=1"].filter(Boolean).join("&");
      window.history.replaceState(null, "", query ? `${ARTISTS_PATH}?${query}` : ARTISTS_PATH);
      searchArtists(term, sort, 0, free)
        .then((r) => {
          if (!live) return;
          setFound({ q: term, sort, free, ...r });
          setFailed(false);
        })
        .catch(() => live && setFailed(true));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [term, sort, free]);

  const more = found ? found.total - found.artists.length : 0;

  async function showMore() {
    if (!found) return;
    setLoadingMore(true);
    try {
      const r = await searchArtists(found.q, found.sort, found.artists.length, found.free);
      // Drop it if the search changed meanwhile.
      setFound((now) => (now === found ? { ...found, artists: [...found.artists, ...r.artists] } : now));
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setLoadingMore(false);
  }

  return (
    <>
      <PageBand className="py-6 sm:py-10 md:py-14">
        <BrowseTabs active="artists" />
        <h1 className="font-display text-4xl leading-[0.95] font-extrabold tracking-tight max-md:mt-6 sm:text-5xl">Artists</h1>
        <p className="mt-3 max-w-xl text-white/60">
          Find Displate&rsquo;s verified artists by name, browse their work, and buy it on Displate.
        </p>
        <div role="search" className="mt-7 max-w-xl">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={100}
            placeholder="Search by artist name"
            aria-label="Search verified artists by name"
            className="h-12 w-full rounded-full bg-white px-5 text-base text-ink outline-none placeholder:text-muted focus:ring-4 focus:ring-[#7c5cff]/60"
          />
        </div>
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pt-5 pb-12 sm:px-6 sm:pt-8">
        {failed && (
          <p role="alert" className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
            Couldn&rsquo;t load artists. Try again in a moment.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm text-muted">
            {found
              ? `${found.total.toLocaleString("en-US")} verified artist${found.total === 1 ? "" : "s"}${found.free ? " with the AI Free seal" : ""}${found.q ? ` matching “${found.q}”` : ""}`
              : failed
                ? ""
                : "Loading artists…"}
          </p>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label className="flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:border-ink">
            <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />
            AI Free seal
          </label>
          <label className="flex-1 sm:flex-none">
            <span className="sr-only">Sort artists</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as ArtistSort)} className={SELECT}>
              <option value="displate">Displate&rsquo;s order</option>
              <option value="name">Name, A to Z</option>
              <option value="works">Most artworks</option>
            </select>
          </label>
          </div>
        </div>

        {found && found.total === 0 && (
          <p className="mt-6 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
            {found.free
              ? "Nothing found with the AI Free filter on. Most artists haven’t been asked, so not having the seal says nothing about how someone works."
              : found.q
              ? "No verified artist by that name. Try part of it, or their Displate page name."
              : "The artist list is still being put together. Check back soon."}
          </p>
        )}
        {found && found.artists.length > 0 && (
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
            {found.artists.map((a) => (
              <li key={a.author_id}>
                <ArtistCard artist={a} />
              </li>
            ))}
          </ul>
        )}
        {more > 0 && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={showMore}
              disabled={loadingMore}
              className="h-11 rounded-full border border-line bg-surface px-6 font-semibold hover:border-ink disabled:opacity-50"
            >
              {loadingMore ? "Loading…" : `Show ${Math.min(more, ARTISTS_PER_PAGE)} more`}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
