import { centerFirst } from "@/components/ShardFan";
import { displateImage } from "@/lib/catalog";
import {
  artImage,
  artName,
  SLOT_RARITY_LABEL,
  type SlotArt,
  type SlotRarity,
} from "@/lib/ideas";

/** The frame a slot is shown in. A Limited Drop design shows as Ultra-Rare. */
function frameRarity(r: SlotRarity) {
  return r === "all" ? "U" : r;
}

/** One idea slot's art in its rarity frame (the idea's finish, not the source's). */
export function IdeaArt({
  art,
  rarity,
  width = 400,
  tag = false,
  priority = false,
}: {
  art: SlotArt;
  rarity: SlotRarity;
  width?: number;
  tag?: boolean;
  priority?: boolean;
}) {
  const src = art.kind === "shard" && art.shard.image_status === "broken" ? null : displateImage(artImage(art), width);
  return (
    <div className="shard-frame" data-rarity={frameRarity(rarity)}>
      {tag && (
        <span className="rarity-tag" data-rarity={frameRarity(rarity)}>
          {SLOT_RARITY_LABEL[rarity]}
        </span>
      )}
      {src ? (
        // Plain <img>: static export, and Displate's CDN resizes for us.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={artName(art)}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="shard-placeholder flex items-center justify-center p-3 text-center text-sm font-medium">
          {artName(art)}
        </div>
      )}
    </div>
  );
}

/** An empty slot: a dashed pocket with its finish. */
export function EmptySlot({ rarity, children }: { rarity: SlotRarity; children?: React.ReactNode }) {
  return (
    <div className="idea-slot-empty" data-rarity={frameRarity(rarity)}>
      <span className="rarity-tag" data-rarity={frameRarity(rarity)}>
        {SLOT_RARITY_LABEL[rarity]}
      </span>
      {children}
    </div>
  );
}

const FAN = [
  { rotate: -10, x: -62, y: 14, z: 1 },
  { rotate: 0, x: 0, y: 0, z: 3 },
  { rotate: 10, x: 62, y: 14, z: 2 },
];

/** Up to three plates fanned out, the middle one on top. */
export function IdeaFan({
  cards,
  className = "",
  cardClass = "w-32 md:w-40",
  scale = 1,
}: {
  cards: { art: SlotArt; rarity: SlotRarity }[];
  className?: string;
  cardClass?: string;
  scale?: number;
}) {
  const layout = cards.length === 3 ? FAN : cards.length === 2 ? [FAN[0], FAN[2]] : [FAN[1]];
  return (
    <div className={`relative ${className}`}>
      {cards.map((c, i) => {
        const f = layout[i];
        return (
          <div
            key={i}
            className={`absolute top-1/2 left-1/2 ${cardClass}`}
            style={{
              zIndex: f.z,
              transform: `translate(calc(-50% + ${f.x * scale}%), calc(-50% + ${f.y * scale}px)) rotate(${f.rotate}deg)`,
            }}
          >
            <IdeaArt art={c.art} rarity={c.rarity} width={400} priority />
          </div>
        );
      })}
    </div>
  );
}

/**
 * All of an idea's plates in two rows of up to three, like the "stacked"
 * showcase: `cards` in priority order, the first three in front (#1 in the
 * middle), the rest peeking above. Offsets are in card sizes, so it scales.
 */
export function IdeaStacks({
  cards,
  className = "",
  cardClass = "w-24",
}: {
  cards: { art: SlotArt; rarity: SlotRarity }[];
  className?: string;
  cardClass?: string;
}) {
  const shown = cards.slice(0, 6);
  const rows = [shown.slice(0, 3), shown.slice(3)].filter((r) => r.length);
  const twoRows = rows.length === 2;
  const placed = rows.flatMap((row, r) => {
    const front = r === 0;
    // Rows well apart so the back row's art shows above the front.
    const rowY = twoRows ? (front ? 30 : -30) : 0;
    return centerFirst(row).map((c, slot) => {
      const offset = slot - (row.length - 1) / 2;
      return {
        c,
        key: `${r}-${slot}`,
        x: offset * 92,
        y: rowY + Math.abs(offset) * 4,
        rotate: offset * 5,
        z: (front ? 10 : 0) + 3 - Math.abs(offset) * 2,
      };
    });
  });
  return (
    <div className={`idea-stacks relative ${className}`}>
      {placed.map(({ c, key, x, y, rotate, z }) => (
        <div
          key={key}
          className={`absolute top-1/2 left-1/2 ${cardClass}`}
          style={{
            zIndex: z,
            transform: `translate(calc(-50% + ${x}%), calc(-50% + ${y}%)) rotate(${rotate}deg)`,
          }}
        >
          <IdeaArt art={c.art} rarity={c.rarity} width={300} />
        </div>
      ))}
    </div>
  );
}
