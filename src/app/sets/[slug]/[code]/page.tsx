import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { OpenShardPanel } from "@/components/market/OpenShardPanel";
import { SetPageView } from "@/components/SetPageView";
import { getCatalog, groupIntoSets, RARITY_LABEL } from "@/lib/catalog";
import { previewImage, shareMetadata } from "@/lib/share";

// A shard's share link: its set page with the shard's panel open, and link
// previews (Discord and the like) that show the shard itself. One static
// page per shard, made at build time.
export const dynamicParams = false;

async function find(slug: string, code: string) {
  const set = groupIntoSets(await getCatalog()).find((s) => s.slug === slug);
  const shard = set?.shards.find((s) => s.item_code.toLowerCase() === code);
  return set && shard ? { set, shard } : null;
}

// Both segments listed here: the set page's own list only reaches child
// routes through a layout, and [slug] has none.
export async function generateStaticParams() {
  return (await getCatalog()).map((s) => ({ slug: s.set_slug, code: s.item_code.toLowerCase() }));
}

export async function generateMetadata(
  props: PageProps<"/sets/[slug]/[code]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { slug, code } = await props.params;
  const found = await find(slug, code);
  if (!found) return {};
  const { set, shard: s } = found;
  const finish = s.finish ? `, ${s.finish}` : "";
  return shareMetadata(
    `${s.display_name} · ${s.creator}`,
    `${RARITY_LABEL[s.rarity_code]}${finish} · ${s.item_code} · from ${set.creator} ${set.name} (${set.dropType}). ` +
      "See what it sells for and which collectors have it for trade or sale.",
    previewImage(s),
    (await parent).openGraph?.images,
  );
}

export default async function ShardSharePage(props: PageProps<"/sets/[slug]/[code]">) {
  const { slug, code } = await props.params;
  const found = await find(slug, code);
  if (!found) notFound();
  return (
    <>
      <SetPageView set={found.set} />
      <OpenShardPanel shard={found.shard} />
    </>
  );
}
