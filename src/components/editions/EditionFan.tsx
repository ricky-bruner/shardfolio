import Link from "next/link";
import { type Edition, editionImage, editionName, editionPath, TIER_LABEL } from "@/lib/editions";

const LAYOUT = [
  "-translate-x-[106%] -translate-y-[46%] -rotate-8 z-1",
  "-translate-x-1/2 -translate-y-[52%] z-3",
  "translate-x-[6%] -translate-y-[46%] rotate-8 z-2",
];

/** Three editions fanned out, like ShardFan. Square corners: they're full-size Displates. */
export function EditionFan({ editions, className = "" }: { editions: Edition[]; className?: string }) {
  if (editions.length < 3) return null;
  return (
    <div className={`relative ${className}`}>
      {LAYOUT.map((place, i) => {
        const e = editions[i];
        return (
          <Link
            key={e.displate_id}
            href={editionPath(e.displate_id)}
            title={`${e.maker_name} · ${editionName(e)}`}
            className={`absolute top-1/2 left-1/2 aspect-[5/7] w-28 bg-night shadow-[0_10px_30px_rgb(0_0_0/0.5)] sm:w-36 ${place}`}
          >
            {/* Plain <img>: the art stays on Displate's CDN. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={editionImage(e)}
              alt={`${editionName(e)} (${TIER_LABEL[e.tier]})`}
              decoding="async"
              referrerPolicy="no-referrer"
              className="size-full object-cover"
            />
          </Link>
        );
      })}
    </div>
  );
}

/** Three to show off: the newest Ultra Limited ones, each by someone else. */
export function pickEditions(editions: Edition[]): Edition[] {
  const makers = new Set<string>();
  return [...editions]
    .sort((a, b) => Number(b.tier === "ultra") - Number(a.tier === "ultra"))
    .filter((e) => e.orientation === "portrait" && !makers.has(e.maker_name) && makers.add(e.maker_name))
    .slice(0, 3);
}
