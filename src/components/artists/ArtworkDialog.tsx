"use client";

/* eslint-disable @next/next/no-img-element -- linked from Displate's CDN; the static export has no image optimizer */
import { useEffect, useRef, useState } from "react";
import { ShareButton } from "@/components/ShareButton";
import { type Artist, artistPath, type Artwork, artworkImage, artworkMonth, type Collection, loadArtworkCollections } from "@/lib/artists";
import { displateDesignUrl } from "@/lib/plates";
import { AiFreeTag } from "./AiFreeSeal";
import { StayLink } from "./StayLink";

const ROUND =
  "grid size-10 place-items-center rounded-full border border-line bg-surface text-lg leading-none hover:border-ink disabled:opacity-35 disabled:hover:border-line";

/** One artwork: its art large, what we know about it, and where to buy it. */
export function ArtworkDialog({
  artist,
  artwork,
  onClose,
  onCollection,
  onPrevious,
  onNext,
}: {
  artist: Artist;
  artwork: Artwork | null;
  onClose: () => void;
  /** A link to one of its collections was followed. */
  onCollection: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const buy = useRef<HTMLAnchorElement>(null);
  const isOpen = !!artwork;
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (isOpen && !d.open) {
      d.showModal();
      buy.current?.focus({ preventScroll: true });
    }
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  // Which collections it's in; another artwork's are ignored while its own load.
  const id = artwork?.displate_id ?? null;
  const [inside, setInside] = useState<{ id: number; list: Pick<Collection, "slug" | "name">[] } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    loadArtworkCollections(artist.author_id, id)
      .then((list) => live && setInside({ id, list }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [artist.author_id, id]);
  const collections = inside?.id === id ? inside!.list : [];

  const month = artwork && artworkMonth(artwork);
  const facts: [string, string | null | undefined][] = artwork
    ? [
        ["Artist", artist.display_name],
        ["Shape", artwork.wide ? "Landscape" : "Portrait"],
        ["Textra", artwork.textra ? "Available" : null],
        ["Uploaded", month],
        ["Displate number", String(artwork.displate_id)],
      ]
    : [];

  return (
    <dialog
      ref={dialog}
      aria-labelledby="artwork-title"
      // Escape: close through the address, like the button.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A click on the backdrop lands on the dialog itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onPrevious?.();
        if (e.key === "ArrowRight") onNext?.();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(64rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-paper p-0 text-left text-ink shadow-2xl backdrop:bg-black/70"
    >
      {artwork && (
        <div className={artwork.wide ? "" : "md:grid md:grid-cols-[auto_1fr]"}>
          <div className="flex justify-center bg-night p-4 sm:p-6">
            {/* The small copy, already loaded, shows until the large one is in. */}
            <img
              key={artwork.displate_id}
              src={artworkImage(artwork, "large")}
              alt={artwork.title}
              style={{ backgroundImage: `url(${artworkImage(artwork, "tile")})` }}
              className={`bg-cover shadow-[0_10px_30px_rgb(0_0_0/0.5)] ${
                artwork.wide
                  ? "aspect-[1200/857] max-h-[44dvh] w-auto max-w-full"
                  : "aspect-[857/1200] h-[min(55dvh,130vw)] w-auto max-w-full md:h-[min(80dvh,44rem)]"
              }`}
            />
          </div>
          <div className="flex min-w-0 flex-col p-5 sm:p-7">
            <div className="order-first mb-5 flex items-center gap-2">
              <button type="button" onClick={onPrevious} disabled={!onPrevious} aria-label="Previous artwork" className={ROUND}>
                <span aria-hidden="true">←</span>
              </button>
              <button type="button" onClick={onNext} disabled={!onNext} aria-label="Next artwork" className={ROUND}>
                <span aria-hidden="true">→</span>
              </button>
              <ShareButton path={artistPath(artist.nick, null, artwork.displate_id)} title={artwork.title} />
              <button type="button" onClick={onClose} aria-label="Close" className={`${ROUND} ml-auto`}>
                ×
              </button>
            </div>
            <h2 id="artwork-title" className="font-display text-2xl leading-tight font-bold tracking-tight break-words sm:text-3xl">
              {artwork.title}
            </h2>
            <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              {facts
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd>
                      {v}
                      {k === "Artist" && artist.ai_free && <AiFreeTag className="ml-2" />}
                    </dd>
                  </div>
                ))}
              {collections.length > 0 && (
                <div className="contents">
                  <dt className="text-muted">{collections.length === 1 ? "Collection" : "Collections"}</dt>
                  <dd className="flex flex-wrap gap-x-4 gap-y-1">
                    {collections.map((c) => (
                      <StayLink
                        key={c.slug}
                        href={artistPath(artist.nick, c.slug)}
                        onStay={onCollection}
                        className="font-medium text-accent hover:underline"
                      >
                        {c.name}
                      </StayLink>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
            <div className="mt-7 md:mt-auto md:pt-7">
              <a
                ref={buy}
                href={displateDesignUrl(artwork.displate_id)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-14 items-center justify-center rounded-full bg-accent px-6 text-lg font-semibold text-white hover:bg-accent/90"
              >
                Buy it on Displate&nbsp;<span aria-hidden="true">↗</span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              <p className="mt-3 text-sm text-muted">
                Like it? Get the real thing: Displate makes and sells it as a metal poster, and has the sizes, finishes and
                today&rsquo;s price.
              </p>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
