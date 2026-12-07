import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OwnControls } from "@/components/OwnControls";
import { SetProgressBadge } from "@/components/SetProgressBadge";
import { RarityBadge, ShardArt } from "@/components/ShardTile";
import {
  getCatalog,
  groupIntoSets,
  type CatalogSet,
  type CatalogShard,
} from "@/lib/catalog";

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
): Promise<Metadata> {
  const { slug } = await props.params;
  const set = (await getSets()).find((s) => s.slug === slug);
  if (!set) return {};
  return {
    title: `${set.creator} · ${set.name}`,
    description: `All ${set.shards.length} shards in the ${set.creator} ${set.name} ${set.dropType}.`,
  };
}

export default async function SetPage(props: PageProps<"/sets/[slug]">) {
  const { slug } = await props.params;
  const set = (await getSets()).find((s) => s.slug === slug);
  if (!set) notFound();

  return (
    <main className="mx-auto max-w-7xl px-4 pb-8 sm:px-6">
      <nav className="pt-6 text-sm text-muted">
        <Link href="/" className="hover:text-accent">
          Catalog
        </Link>
        <span className="mx-2">/</span>
        <span>{set.dropType}s</span>
      </nav>

      <header className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-line pb-6">
        <div>
          <p className="text-sm font-medium text-accent">{set.creator}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            {set.name}
          </h1>
          <p className="mt-2 text-muted">
            {set.dropType}
            {set.seriesName !== set.name && <> · {set.seriesName}</>}
          </p>
        </div>
        <dl className="flex gap-6 text-sm">
          <Stat label="Designs" value={set.designCount} />
          <Stat label={set.multiFinish ? "Finishes" : "Shards"} value={set.shards.length} />
          <Stat label="Ultra-Rare" value={set.shards.filter((s) => s.rarity_code === "U").length} />
        </dl>
        <SetProgressBadge set={set} large />
        {set.collections.length > 0 && (
          <div className="ml-auto text-sm">
            <p className="text-muted">Full-size plates on Displate</p>
            <ul className="mt-1 space-y-0.5">
              {set.collections.map((c) => (
                <li key={c.url}>
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-accent hover:underline"
                  >
                    {c.name} ↗
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {set.multiFinish ? <DesignRows set={set} /> : <ShardGrid shards={set.shards} />}
    </main>
  );
}

/** Secret Drops / Event Exclusives: one shard per design. */
function ShardGrid({ shards }: { shards: CatalogShard[] }) {
  return (
    <div className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
      {shards.map((s, i) => (
        <ShardCard key={s.shard_id} shard={s} priority={i < 6} />
      ))}
    </div>
  );
}

/** Limited Drops: each design shown with all its finishes side by side. */
function DesignRows({ set }: { set: CatalogSet }) {
  const designs = new Map<number, CatalogShard[]>();
  for (const s of set.shards) {
    designs.set(s.design_no, [...(designs.get(s.design_no) ?? []), s]);
  }
  return (
    <div className="mt-8 space-y-10">
      {[...designs].map(([no, finishes], i) => (
        <section key={no}>
          <h2 className="mb-3 flex items-baseline gap-3">
            <span className="font-mono text-xs text-muted">#{no}</span>
            <span className="text-lg font-semibold tracking-tight">
              {finishes[0].display_name}
            </span>
            <span className="text-sm text-muted">
              {finishes.length} finish{finishes.length === 1 ? "" : "es"}
            </span>
          </h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
            {finishes.map((s) => (
              <ShardCard key={s.shard_id} shard={s} priority={i === 0} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ShardCard({ shard, priority }: { shard: CatalogShard; priority?: boolean }) {
  return (
    <figure className="group" id={shard.item_code}>
      <ShardArt shard={shard} width={600} priority={priority} />
      <figcaption className="mt-2.5 space-y-1.5 px-0.5">
        <p className="text-sm font-medium leading-snug">{shard.display_name}</p>
        <div className="flex flex-wrap items-center gap-2">
          <RarityBadge code={shard.rarity_code} />
          <span className="font-mono text-[11px] text-muted">{shard.item_code}</span>
        </div>
        {shard.finish && <p className="text-xs text-muted">{shard.finish}</p>}
        <OwnControls shardId={shard.shard_id} name={shard.display_name} size="md" />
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
