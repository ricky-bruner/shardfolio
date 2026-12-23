"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { loadContacts } from "@/lib/contacts";
import { useFollowing } from "@/lib/follows";
import { markGuideSeen, openTour, useGuides } from "@/lib/guides";

type Item = {
  label: string;
  why: string;
  done: boolean;
  /** A page to go to, or a tab of My Collection to open. */
  href: string;
  action: string;
};

/**
 * First steps for a new collector, on My Collection. Each ticks itself off
 * from what they've actually done; the list goes once it's all done or
 * they hide it.
 */
export function GettingStarted({
  owned,
  offered,
  onTab,
}: {
  owned: number;
  offered: number;
  onTab: (tab: "duplicates" | "page") => void;
}) {
  const { user, profile } = useAuth();
  const { loaded, seen } = useGuides();
  const following = useFollowing();
  const [discord, setDiscord] = useState<boolean | null>(null);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let live = true;
    loadContacts(userId).then((c) => {
      if (live) setDiscord(!!c?.discord);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  if (!profile || !loaded || seen("checklist") || discord === null || !following.loaded) return null;

  const items: Item[] = [
    {
      label: "Choose a username",
      why: "It's how other collectors see you.",
      done: !!profile.username,
      href: "/welcome/",
      action: "Choose one",
    },
    {
      label: "Mark something you own",
      why: "Press + Own on the shards and Limited Editions you have.",
      done: owned > 0,
      href: "/shards/",
      action: "Open Shards",
    },
    {
      label: "Add your Discord username",
      why: "Pings need it, so collectors can message you about a deal.",
      done: discord,
      href: "/account/#contact",
      action: "Add it",
    },
    {
      label: "Make your collection public",
      why: "Show up in Community and get your own page.",
      done: profile.is_public,
      href: "/account/#collection-visibility",
      action: "Choose who sees it",
    },
    {
      label: "Offer a spare",
      why: "Put duplicates up for trade or sale on the Marketplace.",
      done: offered > 0,
      href: "#duplicates",
      action: "See your duplicates",
    },
    {
      label: "Follow a collector",
      why: "See their latest finds in Community.",
      done: following.usernames.size > 0,
      href: "/community/",
      action: "Browse Community",
    },
    {
      label: "Make your page yours",
      why: "Pick a header, an accent colour and a title.",
      done: !!(profile.page_background || profile.page_accent || profile.page_title),
      href: "#page",
      action: "Style your page",
    },
  ];
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;

  return (
    <section aria-labelledby="getting-started" className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="getting-started" className="font-display text-xl font-bold tracking-tight">
          Getting started
        </h2>
        <p className="text-sm text-muted">
          {done} of {items.length} done
        </p>
        <span className="ml-auto flex gap-4 text-sm">
          <button type="button" onClick={openTour} className="font-semibold text-accent hover:underline">
            Take the tour
          </button>
          <button
            type="button"
            onClick={() => void markGuideSeen("checklist")}
            className="font-semibold text-muted hover:text-ink"
          >
            Hide this
          </button>
        </span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-accent" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      <ol className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => (
          <li key={it.label} className="flex gap-3">
            <span
              aria-hidden="true"
              className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] font-bold ${
                it.done ? "border-accent bg-accent text-white" : "border-line text-transparent"
              }`}
            >
              ✓
            </span>
            <span className="min-w-0 text-sm">
              <span className={`font-semibold ${it.done ? "text-muted line-through decoration-1" : ""}`}>
                {it.label}
              </span>
              <span className="sr-only">{it.done ? " (done)" : " (to do)"}</span>
              {!it.done && (
                <>
                  <span className="block text-muted">{it.why}</span>
                  {it.href.startsWith("#") ? (
                    <button
                      type="button"
                      onClick={() => onTab(it.href.slice(1) as "duplicates" | "page")}
                      className="font-semibold text-accent hover:underline"
                    >
                      {it.action} ›
                    </button>
                  ) : (
                    <Link href={it.href} className="font-semibold text-accent hover:underline">
                      {it.action} ›
                    </Link>
                  )}
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
