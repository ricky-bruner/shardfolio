import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { pickFeatured } from "@/components/ShardFan";
import { SetPageView } from "@/components/SetPageView";
import { getCatalog, groupIntoSets } from "@/lib/catalog";
import { previewImage, setDescription, shareMetadata } from "@/lib/share";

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
  // The preview shows the set's headline art (its Ultra Rare, where there's one).
  const lead = pickFeatured(set.shards, 1)[0];
  return shareMetadata(
    `${set.creator} · ${set.name}`,
    setDescription(set),
    lead ? previewImage(lead) : null,
    (await parent).openGraph?.images,
  );
}

export default async function SetPage(props: PageProps<"/sets/[slug]">) {
  const { slug } = await props.params;
  const set = (await getSets()).find((s) => s.slug === slug);
  if (!set) notFound();
  return <SetPageView set={set} />;
}
