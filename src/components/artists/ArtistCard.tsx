"use client";

/* eslint-disable @next/next/no-img-element -- linked from Displate's CDN; the static export has no image optimizer */
import { useState } from "react";
import { displateArtistUrl, type ListedArtist } from "@/lib/artists";

/** An artist: who they are, three of their artworks, and the way to their Displate page. */
export function ArtistCard({ artist }: { artist: ListedArtist }) {
  const n = artist.artworks_count;
  return (
    <a
      href={displateArtistUrl(artist.nick)}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-ink"
    >
      <span className="flex items-center gap-3">
        <Avatar key={artist.avatar_url} artist={artist} />
        <span className="min-w-0">
          <span className="font-display block truncate text-lg leading-tight font-bold">{artist.display_name}</span>
          <span className="block text-sm text-muted">
            {n.toLocaleString("en-US")} artwork{n === 1 ? "" : "s"}
          </span>
        </span>
      </span>
      <span className="mt-4 grid grid-cols-3 gap-2">
        {artist.samples.map((s) => (
          <img
            key={s.id}
            src={s.image_url}
            alt={s.title}
            loading="lazy"
            className="aspect-[27/38] w-full rounded-lg bg-paper object-cover"
          />
        ))}
      </span>
      <span className="mt-auto pt-4 text-sm font-semibold text-accent group-hover:underline">
        See their work on Displate <span aria-hidden="true">↗</span>
        <span className="sr-only">(opens in a new tab)</span>
      </span>
    </a>
  );
}

/** Their Displate picture, or their initial without one. */
function Avatar({ artist }: { artist: ListedArtist }) {
  const [broken, setBroken] = useState(false);
  if (!artist.avatar_url || broken) {
    return (
      <span
        aria-hidden="true"
        className="font-display flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-lg font-bold text-accent"
      >
        {[...artist.display_name][0].toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={`${artist.avatar_url}?speedsize=w_80`}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className="size-12 shrink-0 rounded-full bg-paper object-cover"
    />
  );
}
