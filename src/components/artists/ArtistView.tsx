"use client";

/* eslint-disable @next/next/no-img-element -- linked from Displate's CDN; the static export has no image optimizer */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { EditionTile } from "@/components/editions/EditionTile";
import { SELECT } from "@/components/Filters";
import { PageBand } from "@/components/PageBand";
import { DocumentTitle, ShareButton } from "@/components/ShareButton";
import { ShardTile } from "@/components/ShardTile";
import {
  type Artist,
  artistPath,
  ARTISTS_PATH,
  type Artwork,
  artworkImage,
  ARTWORKS_PER_PAGE,
  type ArtworkSearch,
  type ArtworkSort,
  type Collection,
  displateArtistUrl,
  displateCollectionUrl,
  loadArtist,
  loadArtwork,
  loadArtworks,
  loadCollections,
} from "@/lib/artists";
import type { CatalogShard } from "@/lib/catalog";
import type { Edition } from "@/lib/editions";
import { AiFreePanel } from "./AiFreeSeal";
import { Avatar } from "./ArtistCard";
import { ArtworkDialog } from "./ArtworkDialog";
import { StayLink } from "./StayLink";

const H2 = "font-display text-2xl font-bold tracking-tight sm:text-3xl";

/** One artist: their artworks, what they have here, and the way to buy on Displate. */
export function ArtistView({ editions, shards }: { editions: Edition[]; shards: CatalogShard[] }) {
  const nick = useSearchParams().get("a") ?? "";
  // The answer for a page name; another artist's is ignored while theirs loads.
  const [got, setGot] = useState<{ nick: string; artist: Artist | null | "failed" } | null>(null);

  useEffect(() => {
    if (!nick) return;
    let live = true;
    loadArtist(nick)
      .then((artist) => live && setGot({ nick, artist }))
      .catch(() => live && setGot({ nick, artist: "failed" }));
    return () => {
      live = false;
    };
  }, [nick]);

  const artist = !nick ? null : got?.nick === nick ? got.artist : undefined;

  if (!artist || artist === "failed") {
    return (
      <PageBand>
        <AllArtists />
        <h1 className="font-display mt-5 text-3xl font-bold">
          {artist === undefined ? "Loading artist…" : artist ? "Couldn’t load this artist" : "Artist not found"}
        </h1>
        {artist !== undefined && (
          <p className="mt-2 text-white/60">
            {artist ? "Try refreshing the page." : "Only Displate’s verified artists are here, and a page name can change."}
          </p>
        )}
      </PageBand>
    );
  }

  const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();
  const theirEditions = editions.filter((e) => same(e.maker_nick, artist.nick));
  // Shards only carry the artist's name.
  const theirShards = shards.filter((s) => same(s.artist, artist.display_name));
  const n = artist.artworks_count;

  return (
    <>
      <DocumentTitle title={artist.display_name} />
      <PageBand className="py-6 sm:py-10">
        <AllArtists />
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-5">
          <Avatar key={artist.avatar_url} artist={artist} large />
          <div className="min-w-0 flex-1 basis-60">
            <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight break-words sm:text-5xl">
              {artist.display_name}
            </h1>
            <p className="mt-3 text-white/60">
              {artist.verified && "Verified artist on Displate · "}
              {n.toLocaleString("en-US")} artwork{n === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={displateArtistUrl(artist.nick)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
            >
              Shop their work on Displate&nbsp;<span aria-hidden="true">↗</span>
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <ShareButton path={artistPath(artist.nick)} title={artist.display_name} tone="dark" />
          </div>
        </div>
        <AiFreePanel artist={artist} />
      </PageBand>

      <div className="mx-auto max-w-7xl space-y-14 px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
        {theirEditions.length > 0 && (
          <section>
            <h2 className={H2}>Limited Editions</h2>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
              {theirEditions.map((e) => (
                <EditionTile key={e.displate_id} edition={e} />
              ))}
            </div>
          </section>
        )}
        {theirShards.length > 0 && (
          <section>
            <h2 className={H2}>Shards</h2>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-6">
              {theirShards.map((s) => (
                <ShardTile key={s.shard_id} shard={s} />
              ))}
            </div>
          </section>
        )}
        <Work key={artist.author_id} artist={artist} heading={theirEditions.length + theirShards.length > 0} />
        {artist.verified && artist.ai_free !== "artist" && (
          <p className="text-sm text-muted">
            Are you {artist.display_name}?{" "}
            <Link href="/account/" className="font-medium text-accent hover:underline">
              Link this page to your account
            </Link>
            . If you don&rsquo;t use AI, you can add the AI Free seal to it yourself.
          </p>
        )}
      </div>
    </>
  );
}

function AllArtists() {
  return (
    <Link href={ARTISTS_PATH} className="text-sm font-medium text-white/60 hover:text-white">
      ← Artists
    </Link>
  );
}

const COLLECTIONS_SHOWN = 5;

/** Their collections and artworks; ?c= shows one collection's. */
function Work({ artist, heading }: { artist: Artist; heading: boolean }) {
  const slug = useSearchParams().get("c");
  // Null while loading; none is also what a failure looks like, since the artworks don't need them.
  const [collections, setCollections] = useState<Collection[] | null>(null);
  const [all, setAll] = useState(false);
  const artworks = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    loadCollections(artist.author_id)
      .then((c) => live && setCollections(c))
      .catch(() => live && setCollections([]));
    return () => {
      live = false;
    };
  }, [artist.author_id]);

  const chosen = collections?.find((c) => c.slug === slug) ?? null;
  const shown = all ? collections : collections?.slice(0, COLLECTIONS_SHOWN);
  const toArtworks = () => artworks.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <>
      {!!collections?.length && (
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 className={H2}>Collections</h2>
            {collections.length > COLLECTIONS_SHOWN && (
              <button
                type="button"
                onClick={() => setAll(!all)}
                aria-expanded={all}
                className="text-sm font-semibold text-accent hover:underline"
              >
                {all ? "Show fewer" : `Show all ${collections.length}`}
              </button>
            )}
          </div>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
            {shown!.map((c) => (
              <li key={c.slug}>
                <StayLink
                  href={artistPath(artist.nick, c === chosen ? null : c.slug)}
                  onStay={toArtworks}
                  aria-current={c === chosen ? "true" : undefined}
                  className={`group flex h-full flex-col rounded-2xl border bg-surface p-3 transition-colors hover:border-ink ${
                    c === chosen ? "border-accent ring-2 ring-accent-soft" : "border-line"
                  }`}
                >
                  <span className="grid aspect-square grid-cols-2 grid-rows-2 gap-1.5 overflow-hidden rounded-lg">
                    {[0, 1, 2, 3].map((i) => {
                      const s = c.samples[i];
                      return s ? (
                        <img
                          key={i}
                          src={artworkImage(s, "tile")}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="size-full min-h-0 bg-line object-cover"
                        />
                      ) : (
                        <span key={i} className="bg-paper" />
                      );
                    })}
                  </span>
                  <span className="mt-3 line-clamp-2 font-semibold group-hover:text-accent">{c.name}</span>
                  <span className="text-sm text-muted">{count(c.artworks_count)}</span>
                </StayLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div ref={artworks} className="scroll-mt-20">
        <Artworks
          artist={artist}
          // A collection that isn't here (yet, or any more) shows them all.
          collection={collections ? (chosen?.slug ?? null) : slug}
          chosen={chosen}
          onCollection={toArtworks}
          heading={heading || !!collections?.length}
        />
      </div>
    </>
  );
}

const count = (n: number) => `${n.toLocaleString("en-US")} artwork${n === 1 ? "" : "s"}`;

type Found = { s: ArtworkSearch; works: Artwork[]; total: number };

/** Their artworks, searchable by title; one opens over the page (?art=). */
function Artworks({
  artist,
  collection,
  chosen,
  onCollection,
  heading,
}: {
  artist: Artist;
  /** Only this collection's. */
  collection: string | null;
  /** The same, once its name is known. */
  chosen: Collection | null;
  /** One was picked from an artwork's details. */
  onCollection: () => void;
  heading: boolean;
}) {
  const params = useSearchParams();
  const openId = Number(params.get("art")) || null;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<ArtworkSort>("displate");
  const [textra, setTextra] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // One opened from a link, which may not be among those loaded.
  const [linked, setLinked] = useState<Artwork | null>(null);
  // Whether opening one added a step to the history, for closing to take back.
  const pushed = useRef(false);
  const term = q.trim();

  useEffect(() => {
    let live = true;
    const s = { q: term, sort, textra, collection };
    // Wait for a pause in typing.
    const timer = setTimeout(
      () => {
        loadArtworks(artist.author_id, s)
          .then((r) => {
            if (!live) return;
            setFound({ s, ...r });
            setFailed(false);
          })
          .catch(() => live && setFailed(true));
      },
      term ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [artist.author_id, term, sort, textra, collection]);

  const works = found?.works ?? [];
  const at = works.findIndex((w) => w.displate_id === openId);
  const open = at >= 0 ? works[at] : linked?.displate_id === openId ? linked : null;
  const missing = openId !== null && found !== null && at < 0;
  useEffect(() => {
    if (!missing || !openId) return;
    let live = true;
    loadArtwork(artist.author_id, openId)
      .then((w) => live && setLinked(w))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [missing, openId, artist.author_id]);

  // The address keeps which one is open, so it can be shared and Back closes it.
  const show = (w: Artwork) => {
    const url = artistPath(artist.nick, collection, w.displate_id);
    if (openId) window.history.replaceState(null, "", url);
    else {
      window.history.pushState(null, "", url);
      pushed.current = true;
    }
  };
  const close = () => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else window.history.replaceState(null, "", artistPath(artist.nick, collection));
  };

  async function showMore() {
    if (!found) return;
    setLoadingMore(true);
    try {
      const r = await loadArtworks(artist.author_id, found.s, found.works.length);
      // Drop it if the search changed meanwhile.
      setFound((now) => (now === found ? { ...found, works: [...found.works, ...r.works] } : now));
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setLoadingMore(false);
  }

  const filtered = !!found && (!!found.s.q || found.s.textra || !!found.s.collection);
  const more = found ? found.total - works.length : 0;
  // None in yet: the three from Displate's list stand in, leading there.
  const waiting = !!found && !filtered && works.length === 0 && !artist.works_read;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h2 className={heading ? H2 : "sr-only"}>{chosen ? chosen.name : "Artworks"}</h2>
          <p role="status" className={`text-sm text-muted ${heading ? "mt-1" : ""}`}>
            {!found
              ? failed
                ? ""
                : "Loading artworks…"
              : waiting
                ? "A few of their artworks. The rest are on their way here; see them all on Displate."
                : `${count(found.total)}${found.s.q ? ` matching “${found.s.q}”` : ""}${artist.works_read || chosen ? "" : " so far, with more on the way"}`}
          </p>
          {chosen && (
            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-accent">
              <a
                href={displateCollectionUrl(artist.nick, chosen.slug)}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                Shop this collection on Displate <span aria-hidden="true">↗</span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              <StayLink href={artistPath(artist.nick)} className="hover:underline">
                Show all their artworks
              </StayLink>
              <ShareButton path={artistPath(artist.nick, chosen.slug)} title={chosen.name} tone="link" className="!text-sm !font-semibold" />
            </p>
          )}
        </div>
        {!waiting && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              maxLength={100}
              placeholder="Search their artworks"
              aria-label="Search this artist’s artworks by title"
              className="h-10 w-full rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft sm:w-60"
            />
            <label className="min-w-0 flex-1 sm:flex-none">
              <span className="sr-only">Sort artworks</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as ArtworkSort)} className={SELECT}>
                <option value="displate">Displate&rsquo;s order</option>
                <option value="new">Newest</option>
                <option value="name">Title, A to Z</option>
              </select>
            </label>
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm whitespace-nowrap">
              <input type="checkbox" checked={textra} onChange={(e) => setTextra(e.target.checked)} className="accent-accent" />
              In Textra
            </label>
          </div>
        )}
      </div>

      {failed && (
        <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Couldn&rsquo;t load their artworks. Try again in a moment.
        </p>
      )}
      {found && filtered && works.length === 0 && (
        <p className="mt-5 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
          Nothing of theirs matches. Try another word from the title.
        </p>
      )}
      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-5">
        {waiting
          ? artist.samples.map((s) => (
              <li key={s.id}>
                <a
                  href={`https://displate.com/displate/${s.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block"
                >
                  <Tile src={s.image_url} title={s.title} wide={s.wide} note="On Displate ↗" />
                </a>
              </li>
            ))
          : works.map((w) => (
              <li key={w.displate_id}>
                {/* A link, so it can be opened in a new tab or copied. */}
                <a
                  href={artistPath(artist.nick, collection, w.displate_id)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    show(w);
                  }}
                  className="group block"
                >
                  <Tile src={artworkImage(w, "tile")} title={w.title} wide={w.wide} note={w.textra ? "In Textra" : undefined} />
                </a>
              </li>
            ))}
      </ul>
      {more > 0 && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={showMore}
            disabled={loadingMore}
            className="h-11 rounded-full border border-line bg-surface px-6 font-semibold hover:border-ink disabled:opacity-50"
          >
            {loadingMore ? "Loading…" : `Show ${Math.min(more, ARTWORKS_PER_PAGE)} more`}
          </button>
        </div>
      )}

      <ArtworkDialog
        artist={artist}
        artwork={open}
        onClose={close}
        // Its link moves on from the step that opened this one.
        onCollection={() => {
          pushed.current = false;
          onCollection();
        }}
        onPrevious={at > 0 ? () => show(works[at - 1]) : undefined}
        onNext={at >= 0 && at < works.length - 1 ? () => show(works[at + 1]) : undefined}
      />
    </section>
  );
}

/** Art on a portrait mat, so titles line up; the few wide ones sit in its middle. */
function Tile({ src, title, wide, note }: { src: string; title: string; wide: boolean; note?: string }) {
  return (
    <>
      <span className="flex aspect-[27/38] items-center">
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={`w-full bg-line object-cover shadow-[0_4px_14px_rgb(23_21_28/0.2)] transition-transform motion-safe:group-hover:scale-[1.03] ${
            wide ? "aspect-[38/27]" : "aspect-[27/38]"
          }`}
        />
      </span>
      <span className="mt-2.5 line-clamp-2 text-sm font-medium group-hover:text-accent">{title}</span>
      {note && <span className="block text-xs text-muted">{note}</span>}
    </>
  );
}
