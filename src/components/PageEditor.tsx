"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { ACHIEVEMENTS } from "@/lib/achievements";
import { CARD_BACKGROUNDS, CARD_BACKGROUND_GROUPS } from "@/lib/cardBackgrounds";
import { accentVars, PAGE_ACCENTS, PAGE_TABS, pageBackgroundCss, type PageSettings, type PageTab } from "@/lib/pageStyle";
import { collectorPath } from "@/lib/share";
import { supabase } from "@/lib/supabase";
import { Avatar } from "./UserMenu";

type Change = Partial<PageSettings>;

/**
 * The "Your page" tab in My Collection: how your public collector page looks
 * (header background, accent colour, title, tabs), with a preview. Changes
 * save straight away, like the card editor.
 */
export function PageEditor({ earned }: { earned: Set<string> }) {
  const { user, profile, refreshProfile } = useAuth();
  // Shown straight away while saving; null = as saved.
  const [pending, setPending] = useState<Change | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!profile || !user) return null;
  const saved: PageSettings = {
    page_background: profile.page_background ?? null,
    page_accent: profile.page_accent ?? null,
    page_title: profile.page_title ?? null,
    page_default_tab: profile.page_default_tab ?? null,
    page_hidden_tabs: profile.page_hidden_tabs ?? [],
  };
  const now = { ...saved, ...pending };
  const hidden = new Set<PageTab>(now.page_hidden_tabs ?? []);
  const landing: PageTab = now.page_default_tab ?? "owned";
  // As the page shows it: the display name, else @username.
  const name = profile.display_name || (profile.username ? `@${profile.username}` : "You");
  const titles = ACHIEVEMENTS.filter((a) => earned.has(a.code));
  const titleName = ACHIEVEMENTS.find((a) => a.code === now.page_title)?.name;

  async function save(change: Change) {
    if (!user) return;
    setPending((p) => ({ ...p, ...change }));
    setError(null);
    const { error: err } = await supabase.from("profiles").update(change).eq("id", user.id);
    if (err) {
      setPending(null);
      setError(
        err.code === "42703" || err.code === "PGRST204"
          ? "Page settings need a database update first (the page customization migration)."
          : /earned/.test(err.message)
            ? "That achievement isn't on record yet. Try again in a moment."
            : "Couldn't save that. Try again.",
      );
      return;
    }
    await refreshProfile();
    setPending(null);
  }

  const toggleTab = (t: PageTab) => {
    const next = new Set(hidden);
    if (next.has(t)) next.delete(t);
    else next.add(t);
    // Hiding the tab visitors land on sends them to Shards instead.
    save({
      page_hidden_tabs: PAGE_TABS.map((x) => x.value).filter((v) => next.has(v)),
      ...(next.has(landing) ? { page_default_tab: null } : {}),
    });
  };

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[26rem_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-32" style={accentVars(now.page_accent)}>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">Preview</p>
        <div className="overflow-hidden rounded-2xl border border-line">
          <div
            className="bg-night px-5 py-6 text-white"
            style={pageBackgroundCss(now.page_background) ? { background: pageBackgroundCss(now.page_background)! } : undefined}
          >
            <div className="flex items-center gap-4">
              <span className="rounded-full p-0.5 ring-2 ring-white/20">
                <Avatar name={name} size={56} />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--band-accent)]">
                  {titleName ?? "Collector"}
                </p>
                <p className="font-display truncate text-2xl font-extrabold tracking-tight">{name}</p>
                {profile.display_name && <p className="text-xs text-white/60">@{profile.username}</p>}
              </div>
            </div>
          </div>
          <div className="bg-paper px-4 py-3">
            <div className="flex flex-wrap gap-1">
              {PAGE_TABS.filter((t) => !hidden.has(t.value)).map((t) => (
                <span
                  key={t.value}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    t.value === landing ? "bg-ink text-white" : "text-muted"
                  }`}
                >
                  {t.label}
                </span>
              ))}
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full w-2/3 rounded-full bg-accent" />
            </div>
            <p className="mt-2 text-xs">
              <span className="font-medium text-accent">Links and progress bars</span>{" "}
              <span className="text-muted">use your accent.</span>
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm text-muted">
          {profile.username ? (
            <>
              <Link href={collectorPath(profile.username)} className="font-medium text-accent hover:underline">
                See your page
              </Link>
              {profile.is_public ? " as visitors do." : ". It's private, so only you can see it."}
            </>
          ) : (
            <>
              Your page needs a username.{" "}
              <Link href="/welcome/" className="font-medium text-accent hover:underline">
                Choose one
              </Link>
            </>
          )}
        </p>
      </div>

      <div className="space-y-10">
        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">Title</h2>
          <p className="mt-1 text-sm text-muted">One of your achievements, shown above your name instead of &ldquo;Collector&rdquo;.</p>
          <select
            value={now.page_title ?? ""}
            onChange={(e) => save({ page_title: e.target.value || null })}
            className="mt-3 h-9 w-full max-w-sm rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent"
          >
            <option value="">No title (Collector)</option>
            {titles.map((a) => (
              <option key={a.code} value={a.code}>
                {a.name}
              </option>
            ))}
          </select>
          {titles.length === 0 && <p className="mt-2 text-xs text-muted">Earn an achievement to use it as your title.</p>}
        </section>

        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">Accent colour</h2>
          <p className="mt-1 text-sm text-muted">For links, tabs and progress bars on your page, and here in My Collection.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {PAGE_ACCENTS.map((a) => {
              const active = (now.page_accent ?? "violet") === a.value;
              return (
                <button
                  key={a.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => save({ page_accent: a.value === "violet" ? null : a.value })}
                  className={`flex items-center gap-2 rounded-full border py-1 pr-3.5 pl-1 text-sm ${
                    active ? "border-ink font-semibold" : "border-line text-muted hover:border-ink/30"
                  }`}
                >
                  <span className="h-6 w-6 rounded-full" style={{ background: a.accent }} />
                  {a.label}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">Tabs</h2>
          <p className="mt-1 text-sm text-muted">
            Choose the tab visitors land on, and leave off ones you don&rsquo;t use. Hiding a tab only takes it off your
            page: what&rsquo;s in it stays as public as the rest of your collection.
          </p>
          <p className="mt-1 text-sm text-muted">
            The Limited Editions tab opens with your wall.{" "}
            <a href="#editions" className="font-medium text-accent hover:underline">
              Arrange it
            </a>{" "}
            on that side of My Collection.
          </p>
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {PAGE_TABS.map((t) => {
              const shown = !hidden.has(t.value);
              return (
                <li key={t.value} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <label className={`flex items-center gap-2.5 ${t.hideable ? "cursor-pointer" : ""}`}>
                    <input
                      type="checkbox"
                      checked={shown}
                      disabled={!t.hideable}
                      onChange={() => toggleTab(t.value)}
                      className="h-4 w-4 accent-[var(--color-accent)]"
                    />
                    <span className={shown ? "font-medium" : "text-muted line-through"}>{t.label}</span>
                    {!t.hideable && <span className="text-xs text-muted">always shown</span>}
                  </label>
                  {shown &&
                    (t.value === landing ? (
                      <span className="text-xs font-semibold">Visitors land here</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => save({ page_default_tab: t.value === "owned" ? null : t.value })}
                        className="text-xs font-medium text-muted hover:text-ink"
                      >
                        Land here
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">Header background</h2>
          <p className="mt-1 text-sm text-muted">Behind your name at the top of your page and of My Collection, darkened so your name stays readable.</p>
          <div className="mt-4">
            <button
              type="button"
              onClick={() => save({ page_background: null })}
              aria-pressed={!now.page_background}
              className="group text-left"
            >
              <span
                className={`block h-14 w-32 rounded-xl bg-night ring-offset-2 ring-offset-paper ${
                  !now.page_background ? "ring-2 ring-accent" : "ring-1 ring-line group-hover:ring-ink/30"
                }`}
                style={{
                  backgroundImage:
                    "radial-gradient(60% 80% at 80% 40%, rgb(91 60 245 / 0.35), transparent 70%), radial-gradient(40% 60% at 10% 100%, rgb(47 143 216 / 0.18), transparent 70%)",
                }}
              />
              <span className={`mt-1.5 block text-sm ${!now.page_background ? "font-semibold" : "text-muted"}`}>
                Standard
              </span>
            </button>
          </div>
          {CARD_BACKGROUND_GROUPS.map((g) => (
            <div key={g.value} className="mt-4">
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{g.label}</h3>
              <div className="mt-2 grid grid-cols-3 gap-3 sm:grid-cols-6">
                {CARD_BACKGROUNDS.filter((b) => b.group === g.value).map((b) => {
                  const active = now.page_background === b.value;
                  return (
                    <button
                      key={b.value}
                      type="button"
                      onClick={() => save({ page_background: b.value })}
                      aria-pressed={active}
                      className="group text-left"
                    >
                      <span
                        className={`block h-14 rounded-xl ring-offset-2 ring-offset-paper transition ${
                          active ? "ring-2 ring-accent" : "ring-1 ring-line group-hover:ring-ink/30"
                        }`}
                        style={{ background: pageBackgroundCss(b.value) ?? b.css }}
                      />
                      <span className={`mt-1.5 block text-sm ${active ? "font-semibold" : "text-muted"}`}>{b.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
