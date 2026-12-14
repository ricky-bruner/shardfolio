"use client";

import { useEffect, useMemo, useState } from "react";
import { startDeploy } from "@/lib/admin";
import { type CatalogShard, getCatalog } from "@/lib/catalog";
import {
  deleteNews,
  embeddedCodes,
  loadAllNews,
  type NewsDraft,
  type NewsPost,
  newsDate,
  newsPath,
  saveNews,
  slugify,
} from "@/lib/news";
import { NewsBody } from "../news/NewsBody";

const FIELD = "w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";

/** Tells the rebuild button a rebuild started, so it shows its progress. */
export const REBUILD_STARTED = "shardfolio:rebuild-started";

const blank: NewsDraft = { slug: "", title: "", summary: "", body: "", published_at: null };

function status(p: NewsPost) {
  if (!p.published_at) return "Draft";
  if (Date.parse(p.published_at) > Date.now()) return `Scheduled for ${newsDate(p.published_at)}`;
  return `Published ${newsDate(p.published_at)}`;
}

/**
 * News: write posts to the community. Drafts are only visible here;
 * publishing (or saving a published post) rebuilds the site, since each post
 * has its own page.
 */
export function NewsAdmin() {
  const [posts, setPosts] = useState<NewsPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // null: the list; "new": a new post; a number: that post.
  const [editing, setEditing] = useState<number | "new" | null>(null);

  useEffect(() => {
    let live = true;
    loadAllNews().then((res) => {
      if (!live) return;
      if ("error" in res) setError(res.error);
      else setPosts(res);
    });
    return () => {
      live = false;
    };
  }, []);

  if (error) return <p className="text-sm text-red-600">Couldn&rsquo;t load News: {error}</p>;
  if (!posts) return <p className="text-sm text-muted">Loading…</p>;

  if (editing !== null) {
    const post = editing === "new" ? null : (posts.find((p) => p.id === editing) ?? null);
    return (
      <NewsEditor
        key={editing}
        initial={post}
        onSaved={(saved) => {
          setPosts((l) => {
            const rest = (l ?? []).filter((p) => p.id !== saved.id);
            return [saved, ...rest];
          });
        }}
        onDeleted={(id) => {
          setPosts((l) => (l ?? []).filter((p) => p.id !== id));
          setEditing(null);
        }}
        onBack={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className="font-display text-2xl font-bold">News</h2>
        <p className="text-sm text-muted">Posts to the community, shown in Community › News and on the home page.</p>
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="ml-auto h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/85"
        >
          New post
        </button>
      </div>
      {posts.length === 0 ? (
        <p className="mt-6 text-sm text-muted">No posts yet. Start with a welcome.</p>
      ) : (
        <ul className="mt-5 divide-y divide-line rounded-xl border border-line bg-surface">
          {posts.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setEditing(p.id)}
                className="flex w-full items-baseline gap-4 px-4 py-3 text-left hover:bg-paper"
              >
                <span className="min-w-0 flex-1 truncate font-semibold">{p.title}</span>
                <span className={`shrink-0 text-sm ${p.published_at ? "text-muted" : "font-semibold text-amber-700"}`}>
                  {status(p)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewsEditor({
  initial,
  onSaved,
  onDeleted,
  onBack,
}: {
  initial: NewsPost | null;
  onSaved: (p: NewsPost) => void;
  onDeleted: (id: number) => void;
  onBack: () => void;
}) {
  // The post as last saved (null until a new one is first saved).
  const [post, setPost] = useState<NewsPost | null>(initial);
  const [draft, setDraft] = useState<NewsDraft>(initial ?? blank);
  // The link follows the title until it's edited, or the post has gone out.
  const [slugTouched, setSlugTouched] = useState(!!post?.published_at);
  const [view, setView] = useState<"write" | "preview">("write");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [catalog, setCatalog] = useState<CatalogShard[] | null>(null);
  const published = !!post?.published_at;
  const dirty =
    !post ||
    draft.title !== post.title ||
    draft.slug !== post.slug ||
    draft.summary !== post.summary ||
    draft.body !== post.body;

  // The catalog, for [[CODE]] shards in the preview.
  const wantsCatalog = embeddedCodes(draft.body).length > 0;
  useEffect(() => {
    if (!wantsCatalog || catalog) return;
    let live = true;
    getCatalog()
      .then((c) => live && setCatalog(c))
      .catch(() => live && setCatalog([]));
    return () => {
      live = false;
    };
  }, [wantsCatalog, catalog]);
  const shards = useMemo(() => new Map((catalog ?? []).map((s) => [s.item_code.toUpperCase(), s])), [catalog]);

  const set = (patch: Partial<NewsDraft>) => {
    setMessage(null);
    setDraft((d) => {
      const next = { ...d, ...patch };
      if (patch.title !== undefined && !slugTouched) next.slug = slugify(patch.title);
      return next;
    });
  };

  async function save(publishedAt: string | null, rebuild: boolean, done: string) {
    if (!draft.title.trim()) return setMessage({ ok: false, text: "Give the post a title first." });
    if (!draft.slug) return setMessage({ ok: false, text: "Give the post a link name." });
    setBusy(true);
    setMessage(null);
    const res = await saveNews(post?.id ?? null, { ...draft, published_at: publishedAt });
    if ("error" in res) {
      setBusy(false);
      return setMessage({ ok: false, text: res.error });
    }
    setPost(res);
    setDraft(res);
    if (rebuild) {
      const deploy = await startDeploy();
      if ("error" in deploy) {
        setBusy(false);
        onSaved(res);
        return setMessage({
          ok: false,
          text: `Saved, but the rebuild didn’t start: ${deploy.error} Use “Rebuild the site” above.`,
        });
      }
      window.dispatchEvent(new Event(REBUILD_STARTED));
    }
    setBusy(false);
    onSaved(res);
    setMessage({ ok: true, text: done });
  }

  async function remove() {
    if (!post) return onBack();
    const sure = window.confirm(
      published
        ? `Delete “${post.title}”? It comes off the site after the rebuild, and can’t be undone.`
        : `Delete the draft “${post.title}”? This can’t be undone.`,
    );
    if (!sure) return;
    setBusy(true);
    const err = await deleteNews(post.id);
    if (err) {
      setBusy(false);
      return setMessage({ ok: false, text: err });
    }
    if (published) {
      const deploy = await startDeploy();
      if (!("error" in deploy)) window.dispatchEvent(new Event(REBUILD_STARTED));
    }
    onDeleted(post.id);
  }

  const btn = "h-9 rounded-full px-4 text-sm font-semibold disabled:opacity-50";
  return (
    <div>
      <button type="button" onClick={onBack} className="text-sm font-semibold text-accent hover:underline">
        ‹ All posts
      </button>
      <div className="mt-3 flex flex-wrap items-baseline gap-3">
        <h2 className="font-display text-2xl font-bold">{post ? "Edit post" : "New post"}</h2>
        <span className="text-sm text-muted">{post ? status(post) : "Not saved yet"}</span>
        {published && post && (
          <a
            href={newsPath(post.slug)}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-medium text-accent hover:underline"
          >
            View on the site ↗
          </a>
        )}
      </div>

      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          <label className="block">
            <span className="text-sm font-semibold">Title</span>
            <input
              value={draft.title}
              onChange={(e) => set({ title: e.target.value })}
              maxLength={140}
              className={`${FIELD} mt-1 h-10 text-base font-semibold`}
              placeholder="Welcome to Shardfolio"
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Link</span>
            <span className="mt-1 flex items-center gap-1 text-sm text-muted">
              /community/news/
              <input
                value={draft.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 80) });
                }}
                className={`${FIELD} h-8 flex-1 font-mono text-ink`}
              />
              /
            </span>
            {published && (
              <span className="mt-1 block text-xs text-muted">
                This post is out, so changing its link breaks links people have shared.
              </span>
            )}
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Summary</span>
            <span className="ml-2 text-xs text-muted">
              Shown on the post cards and in link previews. {draft.summary.length}/300
            </span>
            <textarea
              value={draft.summary}
              onChange={(e) => set({ summary: e.target.value })}
              maxLength={300}
              rows={2}
              className={`${FIELD} mt-1 py-2`}
            />
          </label>

          <div>
            <div className="flex items-center gap-1">
              <span className="mr-auto text-sm font-semibold">Post</span>
              {(["write", "preview"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${
                    view === v ? "bg-ink text-white" : "text-muted hover:text-ink"
                  }`}
                >
                  {v === "write" ? "Write" : "Preview"}
                </button>
              ))}
            </div>
            {view === "write" ? (
              <textarea
                value={draft.body}
                onChange={(e) => set({ body: e.target.value })}
                maxLength={40000}
                rows={24}
                className={`${FIELD} mt-2 py-3 font-mono leading-relaxed`}
                placeholder={"Write here. A blank line starts a new paragraph."}
              />
            ) : (
              <div className="mt-2 min-h-[24rem] rounded-lg border border-line bg-paper p-6">
                <h1 className="font-display text-3xl font-extrabold tracking-tight">{draft.title || "Untitled"}</h1>
                {draft.summary && <p className="mt-3 text-lg text-muted">{draft.summary}</p>}
                <div className="mt-6">
                  {wantsCatalog && !catalog ? (
                    <p className="text-sm text-muted">Loading shards…</p>
                  ) : (
                    <NewsBody body={draft.body} shards={shards} showMissing />
                  )}
                </div>
              </div>
            )}
          </div>

          {message && <p className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {published ? (
              <>
                <button
                  type="button"
                  disabled={busy || !dirty}
                  onClick={() =>
                    save(post!.published_at, true, "Saved. The site is rebuilding: the change is live in a few minutes.")
                  }
                  className={`${btn} bg-ink text-white hover:bg-ink/85`}
                >
                  Save and rebuild
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => save(null, true, "Unpublished. It's a draft again, and comes off the site after the rebuild.")}
                  className={`${btn} border border-line bg-surface hover:border-ink`}
                >
                  Unpublish
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    save(new Date().toISOString(), true, "Published. The site is rebuilding: the post is live in a few minutes.")
                  }
                  className={`${btn} bg-ink text-white hover:bg-ink/85`}
                >
                  Publish
                </button>
                <button
                  type="button"
                  disabled={busy || !dirty}
                  onClick={() => save(null, false, "Draft saved. Only admins can see it.")}
                  className={`${btn} border border-line bg-surface hover:border-ink`}
                >
                  Save draft
                </button>
              </>
            )}
            {busy && <span className="text-sm text-muted">Working…</span>}
            <button
              type="button"
              disabled={busy}
              onClick={remove}
              className={`${btn} ml-auto text-red-600 hover:bg-red-50`}
            >
              {post ? "Delete" : "Discard"}
            </button>
          </div>
        </div>

        <aside className="h-fit rounded-xl border border-line bg-surface p-4 text-sm lg:sticky lg:top-20">
          <h3 className="font-semibold">Formatting</h3>
          <dl className="mt-3 space-y-2.5 text-muted">
            <FormatRow code="# Heading" what="A heading (## and ### for smaller)" />
            <FormatRow code="**bold**  *italic*" what="Bold and italic" />
            <FormatRow code="[text](https://…)" what="A link (or /sets/… for a page here)" />
            <FormatRow code="- item" what="A bulleted list (1. for numbered)" />
            <FormatRow code="> words" what="A quote" />
            <FormatRow code="---" what="A dividing line" />
            <FormatRow code="[[CP-NF-C1-SD]]" what="A shard's art and link, by its item code. Several on one line sit side by side." />
          </dl>
          <p className="mt-3 text-muted">A blank line starts a new paragraph.</p>
        </aside>
      </div>
    </div>
  );
}

function FormatRow({ code, what }: { code: string; what: string }) {
  return (
    <div>
      <dt className="font-mono text-xs text-ink">{code}</dt>
      <dd>{what}</dd>
    </div>
  );
}
