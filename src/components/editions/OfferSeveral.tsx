"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import type { Offer } from "@/lib/collection";
import { type Edition, editionImage, editionName } from "@/lib/editions";
import { OFFER_LABEL } from "@/lib/market";
import { type Copy, copySummary, useMyEditions } from "@/lib/myEditions";
import { newestFirst } from "./EditionCollection";
import { offerText } from "./EditionOffers";

type Choice = Offer | "none";
const isPriced = (c: Choice) => c === "sale" || c === "either";
/** Saved a few at a time, so a big collection doesn't send them all at once. */
const AT_ONCE = 5;

/** "Offer several": tick copies you own and put them up for trade or sale together. */
export function OfferSeveral({ editions }: { editions: Map<number, Edition> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // A fresh form each time it opens.
  const [opened, setOpened] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpened(opened + 1);
          setOpen(true);
          dialog.current?.showModal();
        }}
        className="h-10 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:border-ink"
      >
        Offer several
      </button>
      {/* No closing on a click outside: it could lose what's been ticked. */}
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="several-title"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(44rem,calc(100vw-2rem))] overflow-hidden rounded-2xl bg-paper p-0 text-left text-ink shadow-2xl backdrop:bg-black/50"
      >
        {open && <Several key={opened} editions={editions} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function Several({ editions, onClose }: { editions: Map<number, Edition>; onClose: () => void }) {
  const { copies, saveCopy } = useMyEditions();
  const { profile } = useAuth();
  const [choice, setChoice] = useState<Choice>("trade");
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  // Asking prices as typed; a copy without one here still has its saved price.
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [problems, setProblems] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const rows = newestFirst(editions, copies.map((c) => c.displate_id)).flatMap((edition) =>
    copies.filter((c) => c.displate_id === edition.displate_id).map((copy) => ({ copy, edition })),
  );
  const priceOf = (c: Copy) => prices[c.id] ?? c.asking_price?.toString() ?? "";
  const all = rows.length > 0 && rows.every((r) => ticked.has(r.copy.id));
  const tick = (ids: number[], on: boolean) => {
    const next = new Set(ticked);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setTicked(next);
    setNote(null);
  };

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    const wrong: Record<number, string> = {};
    const todo = rows
      .filter((r) => ticked.has(r.copy.id))
      .map(({ copy }) => {
        const text = isPriced(choice) ? priceOf(copy).trim() : "";
        const asking = text ? Number(text.replace(/[$,\s]/g, "")) : null;
        if (asking !== null && !(asking >= 0.01 && asking < 100_000)) wrong[copy.id] = "Use an amount in dollars, like 199.";
        return {
          id: copy.id,
          details: {
            offer: choice === "none" ? null : choice,
            asking_price: asking === null ? null : Math.round(asking * 100) / 100,
            // A listing link only goes with a sale.
            listing_url: isPriced(choice) ? copy.listing_url : null,
          },
        };
      });
    setProblems(wrong);
    if (Object.keys(wrong).length) return setNote({ ok: false, text: "Check the prices marked in red." });

    setBusy(true);
    setNote(null);
    const failed: Record<number, string> = {};
    for (let i = 0; i < todo.length; i += AT_ONCE) {
      await Promise.all(
        todo.slice(i, i + AT_ONCE).map(async ({ id, details }) => {
          const error = await saveCopy(id, details);
          if (error) failed[id] = error;
        }),
      );
    }
    setBusy(false);
    // Whatever didn't save stays ticked, ready to try again.
    setTicked(new Set(Object.keys(failed).map(Number)));
    setPrices(Object.fromEntries(Object.entries(prices).filter(([id]) => failed[Number(id)])));
    setProblems(failed);
    const bad = Object.keys(failed).length;
    const done = todo.length - bad;
    const what = `${done} ${done === 1 ? "copy" : "copies"}`;
    setNote(
      bad
        ? { ok: false, text: `Saved ${what}. ${bad} couldn't be saved and ${bad === 1 ? "is" : "are"} still ticked.` }
        : { ok: true, text: choice === "none" ? `${what} no longer offered` : `Offering ${what}` },
    );
  }

  const n = ticked.size;
  return (
    <form onSubmit={save} className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <div className="border-b border-line p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="several-title" className="font-display text-2xl font-bold tracking-tight">
              Offer several
            </h2>
            <p className="mt-0.5 text-sm text-muted">Tick the copies, choose what they&rsquo;re up for, and save them together.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-lg leading-none hover:border-ink"
          >
            ×
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            Up for
            <select
              value={choice}
              onChange={(ev) => {
                setChoice(ev.target.value as Choice);
                setProblems({});
                setNote(null);
              }}
              className="select-pill h-10 rounded-full border border-line bg-surface pl-3.5 text-sm font-normal outline-none focus:border-accent"
            >
              {Object.entries(OFFER_LABEL).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
              <option value="none">Not offered (take down)</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => tick(rows.map((r) => r.copy.id), !all)}
            className="text-sm font-medium text-accent hover:underline"
          >
            {all ? "Untick all" : "Tick all"}
          </button>
        </div>
      </div>

      <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain bg-surface">
        {rows.map(({ copy: c, edition: e }) => {
          const on = ticked.has(c.id);
          const now = offerText(c);
          const about = copySummary(c, e.run_size);
          const problem = problems[c.id];
          return (
            <li key={c.id} className={`px-5 py-3 sm:px-6 ${on ? "bg-accent-soft/50" : ""}`}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex min-w-0 flex-1 basis-56 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(ev) => tick([c.id], ev.target.checked)}
                    className="h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                  />
                  {/* Plain <img>: the art stays on Displate's CDN. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={editionImage(e, "small")}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 shrink-0 object-contain"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{editionName(e)}</span>
                    <span className="block text-xs text-muted">{about || e.maker_name}</span>
                    {now && <span className="block text-xs font-medium text-accent">Now: {now}</span>}
                  </span>
                </label>
                {on && isPriced(choice) && (
                  <label className="ml-7 flex items-center gap-2 text-sm sm:ml-0">
                    <span className="text-muted">Asking $</span>
                    <input
                      value={priceOf(c)}
                      onChange={(ev) => {
                        setPrices({ ...prices, [c.id]: ev.target.value });
                        setNote(null);
                      }}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="optional"
                      aria-label={`Asking price for ${editionName(e)}${c.copy_no ? ` number ${c.copy_no}` : ""}, in US dollars`}
                      aria-invalid={!!problem}
                      className={`h-9 w-28 rounded-xl border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft ${problem ? "border-red-400" : "border-line"}`}
                    />
                  </label>
                )}
              </div>
              {problem && <p className="mt-1 ml-7 text-xs text-red-700">{problem}</p>}
            </li>
          );
        })}
      </ul>

      <div className="border-t border-line p-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="submit"
            disabled={!n || busy}
            className="h-10 rounded-full bg-ink px-6 text-sm font-semibold text-white hover:bg-ink/85 disabled:opacity-40"
          >
            {busy ? "Saving…" : n ? `Save ${n} ${n === 1 ? "copy" : "copies"}` : "Save"}
          </button>
          <p role="status" className={`text-sm ${note?.ok ? "text-emerald-700" : "text-red-700"}`}>
            {note?.text}
          </p>
        </div>
        <p className="mt-3 text-xs text-muted">
          {profile?.is_public && profile.username ? (
            <>To add a listing link, press Offer on the copy itself.</>
          ) : (
            <span className="text-amber-700">
              Your collection is private, so nobody sees these offers until you make it public on your{" "}
              <Link href="/account/" className="underline">
                account page
              </Link>
              .
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
