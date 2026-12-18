import Link from "next/link";
import { HeartIcon } from "@/components/ideas/IdeasBrowser";
import type { CatalogShard } from "@/lib/catalog";
import { FINISH_LABEL, type PlateCard, plateCm, platePath, plateCredit, plateImage } from "@/lib/plates";
import { PlateMockup } from "./PlateMockup";

/** A plate in the gallery or on a set page: its art (with its shards, when
 *  they're laid out and known here), what it is and its likes. */
export function PlateTile({
  plate,
  shards,
  showStatus = false,
}: {
  plate: PlateCard;
  /** Catalog shards by id, to draw the saved layout. */
  shards?: Map<number, CatalogShard>;
  showStatus?: boolean;
}) {
  const laid = !!shards && plate.layout?.length > 0 && plate.layout.every((p) => shards.has(p.s));
  const { w, h } = plateCm(plate.size, plate.orientation);
  return (
    <Link
      href={platePath(plate.id)}
      className="group block overflow-hidden rounded-2xl border border-line bg-surface transition-shadow hover:shadow-lg"
    >
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-night p-4">
        {laid ? (
          // Fit the plate in the 4:3 box: full width, or narrower when it's taller.
          <div className="w-full" style={{ maxWidth: `${Math.min(100, ((w / h) / (4 / 3)) * 100)}%` }}>
            <PlateMockup
              imageUrl={plate.image_url}
              size={plate.size}
              orientation={plate.orientation}
              shards={shards!}
              layout={plate.layout}
              cardImageWidth={100}
              plateImageWidth={500}
              compact
            />
          </div>
        ) : (
          // Plain <img>: the art stays on Displate's CDN, which resizes it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
          src={plateImage(plate.image_url, 500)}
          alt={plate.design_name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full rounded-sm object-contain shadow-[0_10px_30px_rgb(0_0_0/0.45)] transition-transform group-hover:scale-[1.02]"
        />
        )}
        {showStatus && (plate.removed_at || plate.hidden) && (
          <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-ink">
            {plate.removed_at ? "Removed by Displate" : "Hidden by a moderator"}
          </span>
        )}
      </div>
      <div className="p-4">
        <p className="truncate text-xs font-semibold uppercase tracking-[0.14em] text-accent">{plateCredit(plate)}</p>
        <h3 className="mt-1 truncate font-semibold" title={plate.design_name}>
          {plate.design_name}
        </h3>
        <p className="mt-0.5 text-xs text-muted">
          {plate.size} · {FINISH_LABEL[plate.finish]} · {plate.orientation === "portrait" ? "Portrait" : "Landscape"}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
          <span className="truncate">
            {plate.author_username ? `@${plate.author_username}` : "You"}
            {plate.artist_username && plate.artist_username === plate.author_username && " · the artist"}
          </span>
          <span className={`flex shrink-0 items-center gap-1 ${plate.liked_by_me ? "text-rose-600" : ""}`}>
            <HeartIcon filled={plate.liked_by_me} /> {plate.like_count}
          </span>
        </div>
      </div>
    </Link>
  );
}
