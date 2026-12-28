"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { closeTour, markGuideSeen, useGuides } from "@/lib/guides";

type Step = {
  title: string;
  body: React.ReactNode;
  icon: React.ReactNode;
  link: { href: string; label: string };
};

const icon = (d: string) => (
  <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const STEPS: Step[] = [
  {
    title: "Mark what you own",
    icon: icon("M5 3h11l3 3v15H5zM9 12l2.5 2.5L16 10"),
    body: (
      <>
        On the <strong>Shards</strong> page, press <strong>+ Own</strong> on each shard you have, then <strong>+</strong> and{" "}
        <strong>−</strong> to count duplicates. The heart makes a favorite (they lead your showcase) and the
        list button adds it to your wishlist. Click any shard&rsquo;s art for its values, eBay listings and who
        has one on offer.
      </>
    ),
    link: { href: "/shards/", label: "Open Shards" },
  },
  {
    title: "Track every set",
    icon: icon("M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"),
    body: (
      <>
        The <strong>Sets</strong> tab of My Collection shows how close you are to finishing each set, and set
        pages show exactly which shards you&rsquo;re missing. Your collection&rsquo;s estimated value comes from
        sales collectors report.
      </>
    ),
    link: { href: "/collection/#sets", label: "See your sets" },
  },
  {
    title: "Log your Limited Editions",
    icon: icon("M5 3h14v18H5zM8 6h8v8H8zM8 17.5h5"),
    body: (
      <>
        The numbered, full-size Displates have their own page, <strong>Limited Editions</strong>. Press{" "}
        <strong>+ Own</strong> on yours, then <strong>✓ Owned</strong> to add each copy&rsquo;s number, condition, box and
        certificate. Others only see your number if you choose to show it, and never what you paid.
      </>
    ),
    link: { href: "/editions/", label: "Open Limited Editions" },
  },
  {
    title: "Offer spares and get pinged",
    icon: icon("M7 7h10l-3-3M17 17H7l3 3"),
    body: (
      <>
        Put duplicates or Limited Editions up for trade or sale and they appear on the <strong>Marketplace</strong>. When someone
        presses <strong>I&rsquo;m interested</strong>, you get a ping in the bell with their Discord username,
        so add yours under Contact on your account page first. You can ping other collectors the same way.
      </>
    ),
    link: { href: "/market/", label: "Visit the Marketplace" },
  },
  {
    title: "Find other collectors",
    icon: icon("M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20a6 6 0 0 1 12 0M12 20a6 6 0 0 1 10 0"),
    body: (
      <>
        Make your collection public to show up in <strong>Community</strong>. Follow collectors to see their
        latest finds, and see who has what you&rsquo;re after and wants what you have spare. Collections start
        private, and you choose on your account page.
      </>
    ),
    link: { href: "/community/", label: "Browse Community" },
  },
  {
    title: "Make it yours",
    icon: icon("M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"),
    body: (
      <>
        Style your public page and your Community card from the <strong>Your page</strong> and{" "}
        <strong>Your card</strong> tabs, earn achievements as your collection grows, and dream up sets of your
        own in <strong>Set ideas</strong>.
      </>
    ),
    link: { href: "/collection/#page", label: "Style your page" },
  },
];

/**
 * A short tour of what Shardfolio does. Opens once on My Collection for a
 * collector who hasn't seen it, and again from "Getting started" in the
 * account menu.
 */
export function WelcomeTour() {
  const { ready, user, profile } = useAuth();
  const { loaded, seen, tourOpen } = useGuides();
  const pathname = usePathname();
  const auto =
    ready && !!user && !!profile?.username && loaded && !seen("tour") && pathname.startsWith("/collection");
  if (!tourOpen && !auto) return null;
  return <TourDialog />;
}

function TourDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  function finish() {
    closeTour();
    void markGuideSeen("tour");
  }

  return (
    <dialog
      ref={ref}
      onClose={finish}
      // No closing on a click outside: it's easy to do by accident mid-tour.
      // Skip, "Start collecting" and Escape still close it.
      aria-labelledby="tour-title"
      className="m-auto max-h-[calc(100vh-2rem)] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-paper p-0 text-left text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="bg-night px-6 pt-6 pb-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">
          Welcome to Shardfolio · {step + 1} of {STEPS.length}
        </p>
        {/* Every step sits in the same grid cell, with only the current one
            visible, so the box is always as tall as the tallest step. */}
        <div className="mt-4 grid">
          {STEPS.map((t, i) => (
            <div
              key={t.title}
              aria-hidden={i !== step}
              className={`col-start-1 row-start-1 flex items-center gap-4 ${i === step ? "" : "invisible"}`}
            >
              <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/10 text-[#c7b4ff]">
                {t.icon}
              </span>
              <h2
                id={i === step ? "tour-title" : undefined}
                className="font-display text-2xl font-extrabold tracking-tight"
              >
                {t.title}
              </h2>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4 p-6">
        <div className="grid">
          {STEPS.map((t, i) => (
            <div
              key={t.title}
              aria-hidden={i !== step}
              className={`col-start-1 row-start-1 space-y-4 ${i === step ? "" : "invisible"}`}
            >
              <p className="text-[15px] leading-relaxed">{t.body}</p>
              <Link
                href={t.link.href}
                onClick={() => ref.current?.close()}
                className="inline-block text-sm font-semibold text-accent hover:underline"
              >
                {t.link.label} ›
              </Link>
              {i === STEPS.length - 1 && (
                <p className="text-sm text-muted">
                  The <strong>Getting started</strong> list on My Collection walks you through the first steps,
                  and you can open this tour again from your account menu.
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 border-t border-line pt-4">
          <span className="flex gap-1.5" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span key={i} className={`h-1.5 w-5 rounded-full ${i === step ? "bg-accent" : "bg-line"}`} />
            ))}
          </span>
          <span className="ml-auto flex gap-2">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="h-9 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink"
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={() => ref.current?.close()}
                className="h-9 rounded-full px-3 text-sm font-semibold text-muted hover:text-ink"
              >
                Skip
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? ref.current?.close() : setStep(step + 1))}
              className="h-9 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/85"
            >
              {last ? "Start collecting" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </dialog>
  );
}
