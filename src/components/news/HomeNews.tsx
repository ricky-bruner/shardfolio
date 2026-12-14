import Link from "next/link";
import { NEWS_PATH, type NewsPost } from "@/lib/news";
import { NewsList } from "./NewsList";

/** The latest few posts on the home page, linking on to News. */
export function HomeNews({ posts }: { posts: NewsPost[] }) {
  if (!posts.length) return null;
  return (
    <section aria-labelledby="home-news" className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-3 flex items-baseline gap-4">
        <h2 id="home-news" className="font-display text-xl font-bold tracking-tight">
          Latest news
        </h2>
        <Link href={NEWS_PATH} className="ml-auto text-sm font-semibold text-accent hover:underline">
          All news ›
        </Link>
      </div>
      <NewsList posts={posts.slice(0, 3)} compact />
    </section>
  );
}
