import type { Metadata } from "next";
import { displateImage, RARITY_LABEL, type CatalogSet, type CatalogShard, type RarityCode } from "./catalog";

/** Where a set lives. */
export const setPath = (slug: string) => `/sets/${slug}/`;

/** A shard's own link: its set page, with the shard's panel open. Chat apps
 *  preview it with the shard's name and art. */
export const shardPath = (s: Pick<CatalogShard, "set_slug" | "item_code">) =>
  `/sets/${s.set_slug}/${s.item_code.toLowerCase()}/`;

/** A collector's page. */
export const collectorPath = (username: string) => `/collector/?u=${encodeURIComponent(username)}`;

/** The art for a link preview, straight from Displate's CDN (never re-hosted).
 *  Null when the shard has no working image. */
export function previewImage(s: CatalogShard): NonNullable<Metadata["openGraph"]>["images"] | null {
  if (!s.image_url || s.image_status === "broken" || s.image_status === "removed") return null;
  const url = displateImage(s.image_url, 600);
  if (!url) return null;
  // CDN art is resized to 600 wide; Limited Drop images come as they are.
  const sized = url.includes("cdn.displate.com/artwork/");
  return [
    {
      url,
      alt: `${s.display_name}, ${an(RARITY_LABEL[s.rarity_code])} ${s.creator} Displate Shard`,
      ...(sized ? { width: 600, height: 840 } : {}),
    },
  ];
}

/** "a Rare", "an Ultra Rare". */
const an = (w: string) => `${/^[aeiou]/i.test(w) ? "an" : "a"} ${w}`;

const plural =(n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 Commons, 2 Rares and 1 Ultra Rare". */
export function rarityCounts(shards: CatalogShard[]): string {
  const order: RarityCode[] = ["C", "R", "U"];
  const parts = order
    .map((c) => [c, shards.filter((s) => s.rarity_code === c).length] as const)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => plural(n, RARITY_LABEL[c]));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
}

/** Link-preview tags for a page: title, description and (when there is one)
 *  the art. Without art the site-wide share image stays. */
export function shareMetadata(
  title: string,
  description: string,
  images: NonNullable<Metadata["openGraph"]>["images"] | null,
  fallback: NonNullable<Metadata["openGraph"]>["images"] | undefined,
): Metadata {
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "Shardfolio",
      type: "website",
      images: images ?? fallback ?? [],
    },
  };
}

export const setDescription = (set: CatalogSet) =>
  `${set.creator} ${set.name}, ${an(set.dropType)}: ${rarityCounts(set.shards)}. Track your collection, see what they sell for and who has them for trade.`;
