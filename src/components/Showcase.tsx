import Link from "next/link";
import type { ShowcaseStyle } from "@/lib/auth";
import type { CatalogShard } from "@/lib/catalog";
import { centerFirst, ShardFan, ShardStacks } from "./ShardFan";
import { ShardArt } from "./ShardTile";

export const SHOWCASE_STYLES: { value: ShowcaseStyle; label: string }[] = [
  { value: "fan", label: "Fan" },
  { value: "stacked", label: "Stacked" },
  { value: "chaos", label: "Chaos" },
  { value: "sleeved", label: "Sleeved" },
  { value: "binder", label: "Binder" },
];

const SLOTS = 6;

/**
 * The showcase at the top of My Collection. `shards` come in priority order
 * (#1 first); each layout decides where they go. `seed` reshuffles the
 * Chaos layout on each visit.
 */
export function Showcase({
  shards,
  style,
  seed,
}: {
  shards: CatalogShard[];
  style: ShowcaseStyle;
  seed: number;
}) {
  const shown = shards.slice(0, SLOTS);
  const box = "mx-auto w-full max-w-[36rem]";
  switch (style) {
    case "stacked":
      return (
        <ShardStacks
          shards={shown}
          className={`${box} h-80 md:h-96 xl:h-[26rem]`}
          cardClass="w-32 md:w-36 xl:w-40"
        />
      );
    case "chaos":
      return <Chaos shards={shown} seed={seed} className={`${box} h-80 md:h-96 xl:h-[26rem]`} />;
    case "sleeved":
      return <Sleeved shards={shown} className={box} />;
    case "binder":
      return <Binder shards={shown} className="mx-auto w-full max-w-[28rem]" />;
    default:
      return (
        <ShardFan
          shards={centerFirst(shown)}
          className={`${box} h-80 md:h-96 xl:h-[26rem]`}
          cardClass="w-32 md:w-40 xl:w-44"
        />
      );
  }
}

function PlateLink({
  shard,
  className = "",
  style,
  chip,
  children,
}: {
  shard: CatalogShard;
  className?: string;
  style?: React.CSSProperties;
  /** Chaos only: which corner has its print worn through, if any. */
  chip?: Corner | null;
  children?: React.ReactNode;
}) {
  return (
    <Link
      href={`/sets/${shard.set_slug}/#${shard.item_code}`}
      className={`group block ${className}`}
      style={style}
      title={`${shard.creator} · ${shard.display_name}`}
      data-chip={chip ?? undefined}
    >
      <ShardArt shard={shard} width={400} priority />
      {children}
    </Link>
  );
}

type Corner = "tl" | "tr" | "br" | "bl";
const CORNERS: Corner[] = ["tl", "tr", "br", "bl"];

/**
 * How beaten up a Chaos plate looks: scratches, scuffs, grime and maybe a
 * corner worn down to bare steel. Tied to the shard, not the throw, so each plate keeps its
 * own damage.
 */
function wearFor(shardId: number) {
  const w = (k: number) => noise(shardId * 104729 + k); // 0…1
  return {
    chip: w(1) < 0.55 ? CORNERS[Math.floor(w(2) * 4)] : null,
    vars: {
      "--wear": (0.55 + w(3) * 0.45).toFixed(2),
      "--grime": (0.06 + w(4) * 0.16).toFixed(2),
      "--a1": `${Math.round(w(5) * 180)}deg`,
      "--p1": `${Math.round(20 + w(6) * 60)}%`,
      "--a2": `${Math.round(w(7) * 180)}deg`,
      "--p2": `${Math.round(15 + w(8) * 70)}%`,
      "--a3": `${Math.round(w(9) * 180)}deg`,
      "--p3": `${Math.round(25 + w(10) * 50)}%`,
      "--scuff-x": `${Math.round(w(11) * 100)}%`,
      "--scuff-y": `${Math.round(w(12) * 100)}%`,
    } as React.CSSProperties,
  };
}

/** A repeatable 0–1 value from a number, for steady "random" placement. */
function noise(n: number) {
  let h = n >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// Rough spots for Chaos, spread over the area. x and y are in card
// widths/heights from the centre. #1 always lands near the middle; the
// others are dealt to the remaining spots in a new order each visit.
const CHAOS_SPOTS = [
  { x: 4, y: -2 },
  { x: -150, y: -34 },
  { x: 150, y: 30 },
  { x: 122, y: -44 },
  { x: -128, y: 42 },
  { x: -18, y: 50 },
];

/**
 * Plates tossed down in a heap: wild angles, a few nearly upside down,
 * different sizes, random stacking, #1 on top. Hovering one picks it up
 * (straightens it and brings it to the top). `seed` changes the throw.
 */
function Chaos({
  shards,
  seed,
  className,
}: {
  shards: CatalogShard[];
  seed: number;
  className: string;
}) {
  const r = (k: number) => noise(seed * 7919 + k) * 2 - 1; // -1…1
  // Deal spots 1…5 to the other plates in a shuffled order.
  const others = CHAOS_SPOTS.slice(1)
    .map((spot, i) => ({ spot, key: r(1000 + i) }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.spot);
  // And stack the others in a random order under #1.
  const stacking = shards
    .slice(1)
    .map((s, i) => ({ i: i + 1, key: r(2000 + i) }))
    .sort((a, b) => a.key - b.key);
  const zOf = new Map(stacking.map((x, z) => [x.i, z + 1]));

  return (
    <div className={`relative ${className}`}>
      {shards.map((s, i) => {
        const first = i === 0;
        const spot = first ? CHAOS_SPOTS[0] : others[i - 1];
        const k = s.shard_id * 31;
        const x = spot.x + r(k + 1) * (first ? 14 : 45);
        const y = spot.y + r(k + 2) * (first ? 8 : 26);
        let rotate = r(k + 3) * (first ? 18 : 62);
        // Now and then one lands almost upside down.
        if (!first && r(k + 4) > 0.55) rotate += r(k + 5) > 0 ? 120 : -120;
        const scale = first ? 1.08 : 0.82 + (r(k + 6) + 1) * 0.15;
        const wear = wearFor(s.shard_id);
        return (
          <PlateLink
            key={s.shard_id}
            shard={s}
            className="chaos-card absolute top-1/2 left-1/2 w-28 md:w-32 xl:w-36"
            chip={wear.chip}
            style={
              {
                zIndex: first ? 10 : zOf.get(i),
                "--x": `${x}%`,
                "--y": `${y}%`,
                "--r": `${rotate}deg`,
                "--s": scale,
                ...wear.vars,
              } as React.CSSProperties
            }
          >
            <span aria-hidden="true" className="chaos-wear" />
            {wear.chip && <span aria-hidden="true" className="chaos-chip" />}
          </PlateLink>
        );
      })}
    </div>
  );
}

/** A tidy 3 × 2 grid, each plate in a clear protective sleeve. */
function Sleeved({ shards, className }: { shards: CatalogShard[]; className: string }) {
  return (
    <div
      className={`grid grid-cols-[repeat(3,minmax(0,9.5rem))] justify-center gap-2 px-2 py-2 ${className}`}
    >
      {shards.map((s) => (
        <div key={s.shard_id} className="sleeve relative">
          <PlateLink shard={s} />
        </div>
      ))}
    </div>
  );
}

/** A nine-pocket style binder sheet, cut down to two rows of three. */
function Binder({ shards, className }: { shards: CatalogShard[]; className: string }) {
  const pockets = Array.from({ length: SLOTS }, (_, i) => shards[i] ?? null);
  return (
    <div className={`binder-sheet relative rounded-xl py-4 pr-4 pl-11 sm:pl-12 ${className}`}>
      {/* Punched holes for the binder rings. */}
      <div aria-hidden="true" className="absolute inset-y-0 left-3 flex flex-col justify-around py-8">
        {[0, 1, 2].map((i) => (
          <span key={i} className="binder-hole block h-4 w-4 rounded-full" />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {pockets.map((s, i) => (
          <div key={s?.shard_id ?? `empty-${i}`} className="binder-pocket relative rounded-md p-1.5">
            {s ? (
              <PlateLink shard={s} />
            ) : (
              <div className="aspect-[5/7] rounded-[0.6rem] border border-dashed border-white/15" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
