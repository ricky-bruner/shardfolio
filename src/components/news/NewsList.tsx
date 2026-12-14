import Link from "next/link";
import { type NewsPost, newsDate, newsPath } from "@/lib/news";

/** Post cards, newest first: date, title, summary. */
export function NewsList({ posts, compact = false }: { posts: NewsPost[]; compact?: boolean }) {
  return (
    <ul className={`grid gap-4 ${compact ? "md:grid-cols-3" : ""}`}>
      {posts.map((p) => (
        <li key={p.id}>
          <Link
            href={newsPath(p.slug)}
            className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-ink/40"
          >
            <time dateTime={p.published_at ?? undefined} className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
              {p.published_at ? newsDate(p.published_at) : "Draft"}
            </time>
            <span className={`font-display mt-2 font-bold tracking-tight group-hover:underline ${compact ? "text-lg" : "text-2xl"}`}>
              {p.title}
            </span>
            {p.summary && (
              <span className={`mt-2 text-muted ${compact ? "line-clamp-3 text-sm" : "text-[15px]"}`}>{p.summary}</span>
            )}
            <span className="mt-auto pt-3 text-sm font-semibold text-accent">Read more ›</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
