import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { NewsBody } from "@/components/news/NewsBody";
import { PageBand } from "@/components/PageBand";
import { getCatalog } from "@/lib/catalog";
import { embeddedCodes, getPublishedNews, NEWS_PATH, newsDate } from "@/lib/news";
import { previewImage, shareMetadata } from "@/lib/share";

// Static export: one page per published post, made at build time.
export const dynamicParams = false;

// The export needs at least one page here, so with no posts yet this makes a
// stand-in that is only ever a "not found".
const NO_POSTS = "no-posts-yet";

export async function generateStaticParams() {
  const posts = await getPublishedNews();
  return posts.length ? posts.map((p) => ({ slug: p.slug })) : [{ slug: NO_POSTS }];
}

async function find(slug: string) {
  return (await getPublishedNews()).find((p) => p.slug === slug) ?? null;
}

export async function generateMetadata(
  props: PageProps<"/community/news/[slug]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { slug } = await props.params;
  const post = await find(slug);
  if (!post) return {};
  // The preview shows the first shard the post embeds, if any.
  const first = embeddedCodes(post.body)[0];
  const shard = first ? (await getCatalog()).find((s) => s.item_code.toUpperCase() === first) : undefined;
  const meta = shareMetadata(
    post.title,
    post.summary || "News from Shardfolio, the fan-made Displate Shard tracker.",
    shard ? previewImage(shard) : null,
    (await parent).openGraph?.images,
  );
  return { ...meta, openGraph: { ...meta.openGraph, type: "article", publishedTime: post.published_at ?? undefined } };
}

export default async function NewsPostPage(props: PageProps<"/community/news/[slug]">) {
  const { slug } = await props.params;
  const post = await find(slug);
  if (!post) notFound();
  const codes = new Set(embeddedCodes(post.body));
  const shards = codes.size
    ? new Map((await getCatalog()).filter((s) => codes.has(s.item_code.toUpperCase())).map((s) => [s.item_code.toUpperCase(), s]))
    : new Map();

  return (
    <main>
      <PageBand className="py-8 sm:py-12">
        <div className="mx-auto max-w-3xl">
          <CommunityTabs active="news" />
          <time
            dateTime={post.published_at ?? undefined}
            className="mt-6 block text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]"
          >
            {post.published_at && newsDate(post.published_at)}
          </time>
          <h1 className="font-display mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">{post.title}</h1>
          {post.summary && <p className="mt-4 text-lg text-white/70">{post.summary}</p>}
        </div>
      </PageBand>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <NewsBody body={post.body} shards={shards} />
        <p className="mt-12 border-t border-line pt-6">
          <Link href={NEWS_PATH} className="text-sm font-semibold text-accent hover:underline">
            ‹ All news
          </Link>
        </p>
      </div>
    </main>
  );
}
