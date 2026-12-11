import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SellSetButtons } from "@/components/market/ListingHelper";
import { MarketArtButton, ShardMarket } from "@/components/market/ShardMarket";
import { FinishChips } from "@/components/FinishChips";
import { KnownMisprints, MisprintChip } from "@/components/Misprints";
import { OwnControls, OwnedMark } from "@/components/OwnControls";
import { BandStat, PageBand } from "@/components/PageBand";
import { SetProgressBadge } from "@/components/SetProgressBadge";
import { pickFeatured, ShardFan } from "@/components/ShardFan";
import { ShardArt } from "@/components/ShardTile";
import { TierHeading } from "@/components/TierHeading";
import {
  getCatalog,
  groupIntoSets,
  type CatalogSet,
  type CatalogShard,
  unreleased,
} from "@/lib/catalog";
import { UnreleasedBadge, unreleasedNote } from "@/components/UnreleasedBadge";
import { rarityTiers } from "@/lib/progress";

// Static export: every set page is generated at build time, nothing else.
export const dynamicParams = false;

async function getSets() {
  return groupIntoSets(await getCatalog());
}

export async function generateStaticParams() {
  const sets = await getSets();
  return sets.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata(
  props: PageProps<"/sets/[slug]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { slug } = await props.params;
  const set = (await getSets()).find((s) => s.slug === slug);
  if (!set) return {};
  const title = `${set.creator} · ${set.name}`;
  const description = `All ${set.shards.length} shards in the ${set.creator} ${set.name} ${set.dropType}.`;
  return {
    title,
    description,
    // Keep the site-wide share image (setting openGraph here would drop it).
    openGraph: {
      title,
      description,
      siteName: "Shardfolio",
      type: "website",
      images: (await parent).openGraph?.images ?? [],
    },
  };
}

export default async function SetPage(props: PageProps<"/sets/[slug]">) {
  const { slug } = await props.params;
  const set = (await getSets()).find((s) => s.slug === slug);
  if (!set) notFound();

  const ultra = set.shards.filter((s) => s.rarity_code === "U").length;
  const featured = pickFeatured(set.shards, 3);

  return (
    <main>
      <PageBand className="grid items-center gap-6 py-6 sm:gap-10 sm:py-10 md:grid-cols-[1.3fr_1fr] md:py-14">
        <div className="min-w-0">
          <nav className="text-sm text-white/50">
            <Link href="/" className="hover:text-white">
              Catalog
            </Link>
            <span className="mx-2">/</span>
            <span>{set.dropType}s</span>
          </nav>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">
            {set.creator}
          </p>
          <h1 className="font-display mt-2 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
            {set.name}
          </h1>
          <p className="mt-3 text-white/60">
            {set.dropType}
            {set.seriesName !== set.name && <> · {set.seriesName}</>}
          </p>
          <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-4">
            <BandStat value={set.designCount} label="Designs" />
            {set.multiFinish ? (
              <BandStat value={rarityTiers(set.shards).length} label="Rarity sets" />
            ) : (
              <BandStat value={set.shards.length} label="Shards" />
            )}
            <BandStat value={ultra} label="Ultra-Rare" />
          </dl>
          {set.unreleased ? (
            <div className="mt-7 max-w-md">
              <UnreleasedBadge status={set.unreleased} tone="dark" />
              <p className="mt-2 text-sm text-white/60">
                {unreleasedNote(set.unreleased)} You can wishlist these shards now.
              </p>
            </div>
          ) : (
            <div className="mt-7 max-w-xs">
              <SetProgressBadge set={set} large tone="dark" />
              <SellSetButtons shards={set.shards} />
            </div>
          )}
          {set.collections.length > 0 && (
            <div className="mt-7">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/50">
                Full-size plates on Displate
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {set.collections.map((c) => (
                  <li key={c.url}>
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center rounded-full border border-white/20 px-3.5 text-sm font-medium text-white/90 hover:border-white/60 hover:bg-white/5"
                    >
                      {c.name} ↗
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <ShardFan
          shards={featured}
          className="mx-auto hidden h-72 w-full max-w-sm sm:block md:h-80"
          cardClass="w-32 md:w-40"
        />
      </PageBand>

      <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        {set.multiFinish ? <RarityRows set={set} /> : <ShardGrid shards={set.shards} />}
        <KnownMisprints shards={set.shards} />
      </div>
    </main>
  );
}

/** Secret Drops / Event Exclusives: one shard per design. */
function ShardGrid({ shards }: { shards: CatalogShard[] }) {
  return (
    <div className="mt-10 tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
      {shards.map((s, i) => (
        <ShardCard key={s.shard_id} shard={s} priority={i < 6} />
      ))}
    </div>
  );
}

/**
 * Limited Drops: one row per rarity. Collectors chase a full run of designs
 * in one rarity, so each row is its own set (all six Commons, all six Rares…).
 */
function RarityRows({ set }: { set: CatalogSet }) {
  return (
    <div className="mt-10 space-y-14">
      {rarityTiers(set.shards).map((t, i) => (
        <section key={t.code}>
          <TierHeading code={t.code} label={t.label} finish={t.finish} shards={t.shards} />
          <div className="tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
            {t.shards.map((s, j) => (
              <ShardCard key={s.shard_id} shard={s} priority={i === 0 && j < 6} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ShardCard({ shard, priority }: { shard: CatalogShard; priority?: boolean }) {
  return (
    <figure className="group relative scroll-mt-20" id={shard.item_code}>
      <div className="relative">
        {unreleased(shard) ? (
          <ShardArt shard={shard} width={600} priority={priority} tag>
            <MisprintChip misprints={shard.misprints} />
          </ShardArt>
        ) : (
          <MarketArtButton shard={shard}>
            <ShardArt shard={shard} width={600} priority={priority} tag>
              <MisprintChip misprints={shard.misprints} />
            </ShardArt>
          </MarketArtButton>
        )}
      </div>
      <OwnedMark shardId={shard.shard_id} />
      <figcaption className="mt-3 space-y-1.5 px-0.5">
        <p className="line-clamp-2 min-h-[2lh] text-sm font-semibold leading-snug" title={shard.display_name}>
          {shard.display_name}
        </p>
        <p className="font-mono text-[10.5px] tracking-wide text-muted">{shard.item_code}</p>
        <FinishChips finish={shard.finish} />
        {!unreleased(shard) && <ShardMarket shard={shard} />}
        <OwnControls
          shardId={shard.shard_id}
          name={shard.display_name}
          size="md"
          canOwn={!unreleased(shard)}
        />
        {shard.displate_art_url && (
          <a
            href={shard.displate_art_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-xs font-medium text-accent hover:underline"
          >
            View art on Displate ↗
          </a>
        )}
      </figcaption>
    </figure>
  );
}
