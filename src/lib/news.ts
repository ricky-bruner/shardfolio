import { supabase } from "./supabase";

/** A post in News. A null published_at is a draft only admins can see. */
export type NewsPost = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  body: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

const COLUMNS = "id, slug, title, summary, body, published_at, created_at, updated_at";

/** The base path for News, under Community. */
export const NEWS_PATH = "/community/news/";
export const newsPath = (slug: string) => `${NEWS_PATH}${slug}/`;

/**
 * Every published post, newest first. Runs at build time, with the public
 * key, so drafts never reach the static site. Builds without News if the
 * migration hasn't been run yet.
 */
export async function getPublishedNews(): Promise<NewsPost[]> {
  const { data, error } = await supabase.from("news_posts").select(COLUMNS).order("published_at", { ascending: false });
  if (error) {
    if (error.code === "PGRST205") return [];
    throw new Error(`Couldn't load News: ${error.message}`);
  }
  // An admin's key would also see drafts; the build uses the public one, but be sure.
  const now = Date.now();
  return (data as NewsPost[]).filter((p) => p.published_at && Date.parse(p.published_at) <= now);
}

/** "December 14, 2026". */
export const newsDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/** A link-friendly name from a title: "Welcome to Shardfolio!" → "welcome-to-shardfolio". */
export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

/** The item codes a post embeds with [[CODE]], uppercased. */
export function embeddedCodes(body: string): string[] {
  return [...new Set([...body.matchAll(/\[\[([A-Za-z0-9-]+)\]\]/g)].map((m) => m[1].toUpperCase()))];
}

// --- Admin -------------------------------------------------------------------

/** Every post, drafts included (the database only shows drafts to admins). */
export async function loadAllNews(): Promise<NewsPost[] | { error: string }> {
  const { data, error } = await supabase
    .from("news_posts")
    .select(COLUMNS)
    .order("published_at", { ascending: false, nullsFirst: true })
    .order("created_at", { ascending: false });
  if (error) {
    return {
      error: error.code === "PGRST205" ? "Run the news_posts migration in Supabase first." : error.message,
    };
  }
  return data as NewsPost[];
}

export type NewsDraft = Pick<NewsPost, "slug" | "title" | "summary" | "body" | "published_at">;

const explain = (e: { code?: string; message: string }) =>
  e.code === "23505"
    ? "Another post already uses that link. Change the link name."
    : e.code === "23514"
      ? "Check the post: it needs a title, and the link name can only use lowercase letters, numbers and dashes."
      : e.message;

/** Adds a post (no id) or saves changes to one. Returns the saved post. */
export async function saveNews(id: number | null, post: NewsDraft): Promise<NewsPost | { error: string }> {
  const row = { ...post, title: post.title.trim(), summary: post.summary.trim() };
  const res = id
    ? await supabase.from("news_posts").update(row).eq("id", id).select(COLUMNS).single()
    : await supabase.from("news_posts").insert(row).select(COLUMNS).single();
  if (res.error) return { error: explain(res.error) };
  return res.data as NewsPost;
}

export async function deleteNews(id: number): Promise<string | null> {
  const { error } = await supabase.from("news_posts").delete().eq("id", id);
  return error ? explain(error) : null;
}
