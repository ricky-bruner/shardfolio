import Link from "next/link";
import { type Edition, editionImage, editionName, editionPath, editionStatus, editionYear } from "@/lib/editions";

/** An edition in the gallery: its art, who made it, its run and its sale. */
export function EditionTile({ edition: e }: { edition: Edition }) {
  const name = editionName(e);
  return (
    <Link
      href={editionPath(e.displate_id)}
      className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-shadow hover:shadow-lg"
    >
      <div className="relative aspect-[5/7] overflow-hidden bg-night">
        {/* Plain <img>: the art stays on Displate's CDN. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={editionImage(e)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full object-cover transition-transform group-hover:scale-[1.02]"
        />
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="truncate text-xs font-semibold uppercase tracking-[0.14em] text-accent">{e.maker_name}</p>
        <h3 className="mt-1 line-clamp-2 font-semibold" title={name}>
          {name}
        </h3>
        <p className="mt-auto pt-1.5 text-xs text-muted">
          {editionYear(e.released_at)} · {e.tier === "ultra" ? "Ultra · " : ""}{e.run_size.toLocaleString("en-US")} made
        </p>
        <p className={`mt-0.5 text-xs font-medium ${e.status === "active" ? "text-emerald-700" : "text-muted"}`}>
          {editionStatus(e)}
        </p>
      </div>
    </Link>
  );
}
