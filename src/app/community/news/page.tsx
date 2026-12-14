import type { Metadata } from "next";
import { CommunityTabs } from "@/components/community/CommunityTabs";
import { NewsList } from "@/components/news/NewsList";
import { PageBand } from "@/components/PageBand";
import { getPublishedNews } from "@/lib/news";

export const metadata: Metadata = {
  title: "News",
  description: "News from Shardfolio: new Shard lines, updates from Displate and what's changing on the site.",
};

export default async function NewsPage() {
  // Baked in at build time; publishing a post rebuilds the site.
  const posts = await getPublishedNews();
  return (
    <main>
      <PageBand className="py-8 sm:py-12">
        <div className="mx-auto max-w-3xl">
          <CommunityTabs active="news" />
          <h1 className="font-display mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl">News</h1>
          <p className="mt-3 max-w-2xl text-white/70">
            New Shard lines, updates from Displate and what&rsquo;s changing on Shardfolio.
          </p>
        </div>
      </PageBand>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {posts.length ? <NewsList posts={posts} /> : <p className="text-muted">No news yet. Check back soon.</p>}
      </div>
    </main>
  );
}
