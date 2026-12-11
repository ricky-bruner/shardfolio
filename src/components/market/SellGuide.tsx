"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { openListing } from "./ListingHelper";

/** Remembered per browser once read, so the tips don't block every visit
 *  (they stay one click away). */
const READ_KEY = "shardfolio:sell-guide-read";

const TIPS: [string, string][] = [
  [
    "Shardfolio isn't part of the deal",
    "We don't handle payments, shipping or messages, and can't step in if a deal goes wrong. Shardfolio is a fan site, not affiliated with Displate.",
  ],
  [
    "On eBay or Mercari, keep it all there",
    "Take payment only through their checkout and keep messages on the site. A buyer who wants to pay or talk somewhere else is a warning sign, and you'd lose the site's seller protection.",
  ],
  [
    "Selling straight to a collector",
    "Ask for PayPal Goods and Services, which has buyer and seller protection; Friends and Family doesn't. Check the payment in your PayPal account itself, never from an email or screenshot, and ship to the address on the payment.",
  ],
  [
    "Trading",
    "Agree exactly what each side sends, ship with tracking, and swap tracking numbers. With someone new, look at their trade history first, or start with a smaller trade.",
  ],
  [
    "Show what you're selling, see what you're getting",
    "Selling: photograph your actual shard, front and back, and show any flaws. Use its item code, and say if it's a misprint. Buying or trading: ask for real photos of the exact shard, not stock or catalog images, and if you're unsure, ask for one with today's date or the seller's name on a note beside it.",
  ],
  [
    "Pack it to arrive flawless",
    "A sleeve, bubble wrap and a box keep the plate from scratching or bending. Always use tracking; for pricier shards, consider signature on delivery.",
  ],
  [
    "Watch for common scams",
    "Overpaying and asking for the difference back, asking you to ship to a different address, fake payment emails, and pressure to hurry.",
  ],
  ["Keep personal details private", "Share your address only once a deal is agreed, and only what the deal needs."],
];

/** "Sell or trade a shard": safety tips first, then where to go. */
export function SellGuideButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        className="inline-flex h-10 items-center rounded-full bg-white px-5 text-sm font-semibold text-ink hover:bg-white/90"
      >
        Sell or trade a shard
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/50"
      >
        {open && <SellGuide onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function SellGuide({ onClose }: { onClose: () => void }) {
  const [read] = useState(() => typeof window !== "undefined" && localStorage.getItem(READ_KEY) === "1");
  const [step, setStep] = useState<"tips" | "choose">(read ? "choose" : "tips");
  const [agreed, setAgreed] = useState(false);

  const head = (title: string) => (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-2xl font-bold">{title}</h2>
      <button type="button" onClick={onClose} className="text-sm font-medium text-muted hover:text-ink">
        Close
      </button>
    </div>
  );

  if (step === "tips") {
    return (
      <div className="p-5 sm:p-6">
        {head("Before you sell or trade")}
        <p className="mt-1 text-sm text-muted">A few things that keep collectors safe. Worth a minute.</p>
        <ol className="mt-4 space-y-3">
          {TIPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white tabular-nums">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-0.5 text-sm text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <label className="mt-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface p-3 text-sm">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
          I&rsquo;ve read these, and I understand Shardfolio isn&rsquo;t part of any deal I make.
        </label>
        <button
          type="button"
          disabled={!agreed}
          onClick={() => {
            localStorage.setItem(READ_KEY, "1");
            setStep("choose");
          }}
          className="mt-4 h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-40"
        >
          Continue
        </button>
      </div>
    );
  }

  const choice =
    "block w-full rounded-xl border border-line bg-surface p-4 text-left hover:border-ink focus-visible:border-ink";
  return (
    <div className="p-5 sm:p-6">
      {head("Sell or trade a shard")}
      <button
        type="button"
        onClick={() => setStep("tips")}
        className="group mt-4 flex w-full items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent-soft/50 px-4 py-3 text-left hover:border-accent hover:bg-accent-soft"
      >
        <span>
          <span className="block text-sm font-semibold text-accent">Read the safety tips again</span>
          <span className="mt-0.5 block text-xs text-muted">Payments, trades, photos, shipping and common scams.</span>
        </span>
        <span aria-hidden className="text-lg font-semibold text-accent transition-transform group-hover:translate-x-0.5">
          ›
        </span>
      </button>
      <div className="mt-3 space-y-3">
        <Link href="/collection/#offer" onClick={onClose} className={choice}>
          <span className="font-semibold">Offer it on Shardfolio</span>
          <span className="mt-1 block text-sm text-muted">
            Put spares up for trade or sale, alone or as whole sets. Collectors browsing the Marketplace see them and reach
            out to you.
          </span>
        </Link>
        <button
          type="button"
          onClick={() => {
            onClose();
            openListing([]);
          }}
          className={choice}
        >
          <span className="font-semibold">Write an eBay listing</span>
          <span className="mt-1 block text-sm text-muted">
            Pick a shard, a lot or a whole set you own, and get the title, item specifics and description ready to paste
            into eBay.
          </span>
        </button>
      </div>
    </div>
  );
}
