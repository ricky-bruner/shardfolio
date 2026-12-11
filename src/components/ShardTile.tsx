import { displateImage, RARITY_LABEL, unreleased, type CatalogShard } from "@/lib/catalog";
import { finishStyle } from "./FinishChips";
import { MarketArtButton, ShardMarket } from "./market/ShardMarket";
import { MisprintIcon } from "./Misprints";
import { OwnControls, OwnedMark } from "./OwnControls";

/** Portrait art inside its rarity frame. */
export function ShardArt({
  shard,
  width,
  priority = false,
  tag = false,
  children,
}: {
  shard: CatalogShard;
  width: number;
  priority?: boolean;
  /** Show the rarity label in the corner (off for tiny thumbnails). */
  tag?: boolean;
  /** Drawn over the art (misprint chip or stamp). */
  children?: React.ReactNode;
}) {
  const src =
    shard.image_status === "broken" ? null : displateImage(shard.image_url, width);
  return (
    <div className="shard-frame" data-rarity={shard.rarity_code} data-finish={finishStyle(shard.finish)}>
      {tag && (
        <span className="rarity-tag" data-rarity={shard.rarity_code} data-finish={finishStyle(shard.finish)}>
          {RARITY_LABEL[shard.rarity_code] ?? shard.rarity_code}
        </span>
      )}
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
      {children}
    </div>
  );
}

export function ShardTile({ shard }: { shard: CatalogShard }) {
  return (
    <figure className="group relative min-w-0">
      <div className="relative">
        {unreleased(shard) ? (
          <ShardArt shard={shard} width={400} tag />
        ) : (
          <MarketArtButton shard={shard}>
            <ShardArt shard={shard} width={400} tag />
          </MarketArtButton>
        )}
      </div>
      <OwnedMark shardId={shard.shard_id} />
      <figcaption className="mt-3 px-0.5">
        <p className="flex items-center gap-1 text-sm font-semibold leading-tight" title={shard.display_name}>
          <span className="truncate">{shard.display_name}</span>
          <MisprintIcon misprints={shard.misprints} />
        </p>
        <p className="mt-0.5 font-mono text-[10.5px] tracking-wide text-muted">
          {shard.item_code}
        </p>
        {!unreleased(shard) && (
          <div className="mt-1">
            <ShardMarket shard={shard} />
          </div>
        )}
        <div className="mt-2">
          <OwnControls shardId={shard.shard_id} name={shard.display_name} canOwn={!unreleased(shard)} />
        </div>
      </figcaption>
    </figure>
  );
}
