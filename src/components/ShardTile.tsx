import { displateImage, RARITY_LABEL, type CatalogShard } from "@/lib/catalog";
import { OwnControls } from "./OwnControls";

export function RarityBadge({ code }: { code: CatalogShard["rarity_code"] }) {
  const styles = {
    C: "bg-surface text-common ring-line",
    R: "bg-sky-50 text-rare ring-sky-200",
    U: "bg-amber-50 text-ultra ring-amber-200",
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${styles[code] ?? styles.C}`}
    >
      {RARITY_LABEL[code] ?? code}
    </span>
  );
}

/** Portrait art inside its rarity frame. */
export function ShardArt({
  shard,
  width,
  priority = false,
}: {
  shard: CatalogShard;
  width: number;
  priority?: boolean;
}) {
  const src =
    shard.image_status === "broken" ? null : displateImage(shard.image_url, width);
  return (
    <div className="shard-frame" data-rarity={shard.rarity_code}>
      {src ? (
        // Plain <img>: the site is a static export, and Displate's CDN already
        // resizes to the width we ask for, so next/image adds nothing here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`${shard.display_name} (${shard.rarity})`}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="shard-placeholder flex flex-col items-center justify-center gap-1 p-3 text-center">
          <span className="text-sm font-medium">{shard.display_name}</span>
          <span className="font-mono text-[11px] text-muted">{shard.item_code}</span>
        </div>
      )}
    </div>
  );
}

export function ShardTile({ shard }: { shard: CatalogShard }) {
  return (
    <figure className="group min-w-0">
      <ShardArt shard={shard} width={400} />
      <figcaption className="mt-2 space-y-1 px-0.5">
        <p className="truncate text-[13px] font-medium leading-tight" title={shard.display_name}>
          {shard.display_name}
        </p>
        <div className="flex items-center justify-between gap-2">
          <RarityBadge code={shard.rarity_code} />
          <span className="font-mono text-[10.5px] text-muted">{shard.item_code}</span>
        </div>
        <OwnControls shardId={shard.shard_id} name={shard.display_name} />
      </figcaption>
    </figure>
  );
}
