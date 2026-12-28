"use client";

import { useState } from "react";
import { type Edition, editionImage, editionName, photoArt } from "@/lib/editions";

/**
 * An edition's art, straight from Displate's CDN. Where there is none, because
 * Displate took its page down before we saw it or has since removed the
 * picture, a plain plate with its name stands in.
 */
export function EditionImg({
  edition: e,
  size,
  alt = "",
  className = "",
  eager = false,
  onMissing,
}: {
  edition: Pick<Edition, "displate_id" | "image_url" | "title" | "display_name" | "maker_name" | "orientation">;
  size?: "small" | "medium" | "full";
  alt?: string;
  /** Sizes both the picture and the stand-in, which keeps a plate's shape. */
  className?: string;
  eager?: boolean;
  onMissing?: () => void;
}) {
  const [broken, setBroken] = useState(false);
  const photo = e.image_url ? photoArt(e) : null;
  const src = photo?.url ?? editionImage(e, size);
  const fail = () => {
    setBroken(true);
    onMissing?.();
  };
  if (!src || broken) {
    return (
      <span
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        className={`edition-standin ${e.orientation === "landscape" ? "aspect-[7/5]" : "aspect-[5/7]"} ${className}`}
      >
        <span>
          <b>{editionName(e)}</b>
          <i>{e.maker_name}</i>
        </span>
      </span>
    );
  }
  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // A picture can fail before the page is interactive, when onError isn't listening yet.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) fail();
      }}
      src={src}
      alt={alt}
      loading={eager ? undefined : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={fail}
      className={photo ? "absolute max-w-none" : className}
      style={photo?.style}
    />
  );
  if (!photo) return img;
  return (
    <span className={`relative block overflow-hidden ${e.orientation === "landscape" ? "aspect-[7/5]" : "aspect-[5/7]"} ${className}`}>
      {img}
    </span>
  );
}
