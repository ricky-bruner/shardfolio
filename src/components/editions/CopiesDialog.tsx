"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Edition, editionImage, editionName, editionPath, TIER_LABEL } from "@/lib/editions";
import { useAuth } from "@/lib/auth";
import type { Offer } from "@/lib/collection";
import { OFFER_LABEL, tidyListingUrl } from "@/lib/market";
import { type Condition, CONDITION_LABEL, type Copy, type CopyDetails, useMyEditions } from "@/lib/myEditions";

// --- one dialog for the whole site, like the shard panel ------------------------

let current: Edition | null = null;
// Opened to make an offer: start on that choice.
let toOffer = false;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const show = (e: Edition | null) => {
  current = e;
  listeners.forEach((l) => l());
};

/** Open your copies of an edition, to look at them or to offer one. */
export const openCopies = (e: Edition, offer = false) => {
  toOffer = offer;
  show(e);
};

/** Mounted once (in Providers). */
export function CopiesHost() {
  const edition = useSyncExternalStore(subscribe, () => current, () => null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  // Following a link out of it closes it.
  useEffect(() => {
    if (current) show(null);
  }, [pathname]);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (edition && !d.open) {
      d.showModal();
      // Start on the close button, not a focus box around the title link.
      const start = (toOffer && d.querySelector<HTMLElement>("[data-offer]")) || d.querySelector<HTMLElement>('button[aria-label="Close"]');
      start?.focus();
      if (toOffer) start?.scrollIntoView({ block: "center" });
    }
    if (!edition && d.open) d.close();
  }, [edition]);
  return (
    // No closing on a click outside: it could lose details not saved yet.
    <dialog
      ref={dialog}
      onClose={() => show(null)}
      aria-labelledby="copies-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-paper p-0 text-left text-ink shadow-2xl backdrop:bg-black/50"
    >
      {edition && <Copies key={edition.displate_id} edition={edition} onClose={() => dialog.current?.close()} />}
    </dialog>
  );
}

function Copies({ edition: e, onClose }: { edition: Edition; onClose: () => void }) {
  const { copiesOf, addCopy } = useMyEditions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copies = copiesOf(e.displate_id);
  return (
    <div className="p-5 sm:p-6">
      <div className="flex items-start gap-4">
        {/* Plain <img>: the art stays on Displate's CDN. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={editionImage(e, "small")} alt="" referrerPolicy="no-referrer" className="h-20 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 id="copies-title" className="font-display text-2xl font-bold tracking-tight">
            <Link href={editionPath(e.displate_id)} className="hover:text-accent">
              {editionName(e)}
            </Link>
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {e.maker_name} · {TIER_LABEL[e.tier]}, {e.run_size.toLocaleString("en-US")} made
          </p>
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

      {copies.length === 0 && <p className="mt-6 text-muted">You don&rsquo;t have a copy marked.</p>}
      <ul className="mt-5 space-y-4">
        {copies.map((c, i) => (
          <li key={c.id}>
            <CopyForm copy={c} edition={e} title={copies.length > 1 ? `Copy ${i + 1}` : "Your copy"} />
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(await addCopy(e.displate_id));
          setBusy(false);
        }}
        className="mt-4 h-9 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink disabled:opacity-60"
      >
        {copies.length ? "+ Add another copy" : "+ I own this"}
      </button>
      <p className="mt-4 text-xs text-muted">
        If your collection is public, others see that you have it, its condition, box and certificate, and any offer. Your
        number stays hidden unless you choose to show it, and what you paid is never shown to other collectors.
      </p>
    </div>
  );
}

const FIELD = "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";
const yesNo = (v: boolean | null) => (v === null ? "" : v ? "yes" : "no");
const fromYesNo = (v: string) => (v === "" ? null : v === "yes");

function CopyForm({ copy, edition: e, title }: { copy: Copy; edition: Edition; title: string }) {
  const { saveCopy, removeCopy, canOffer } = useMyEditions();
  const { profile } = useAuth();
  const saved = {
    no: copy.copy_no?.toString() ?? "",
    show: copy.show_number,
    condition: copy.condition ?? "",
    box: yesNo(copy.has_box),
    certificate: yesNo(copy.has_certificate),
    paid: copy.price_paid?.toString() ?? "",
    offer: copy.offer ?? "",
    asking: copy.asking_price?.toString() ?? "",
    listing: copy.listing_url ?? "",
  };
  const priced = (offer: string) => offer === "sale" || offer === "either";
  const dollars = (text: string) => (text.trim() ? Number(text.replace(/[$,\s]/g, "")) : null);
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = (Object.keys(saved) as (keyof typeof saved)[]).some((k) => form[k] !== saved[k]);
  const set = (change: Partial<typeof saved>) => {
    setForm({ ...form, ...change });
    setNote(null);
  };

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    const no = form.no.trim() ? Number(form.no) : null;
    const paid = dollars(form.paid);
    const asking = priced(form.offer) ? dollars(form.asking) : null;
    const listing = priced(form.offer) && form.listing.trim() ? tidyListingUrl(form.listing) : null;
    if (no !== null && !(Number.isInteger(no) && no >= 1 && no <= e.run_size)) {
      return setNote({ ok: false, text: `The number should be from 1 to ${e.run_size.toLocaleString("en-US")}.` });
    }
    if (paid !== null && !(paid >= 0 && paid <= 1_000_000)) {
      return setNote({ ok: false, text: "The price should be an amount in dollars, like 149 or 149.50." });
    }
    if (asking !== null && !(asking >= 0.01 && asking < 100_000)) {
      return setNote({ ok: false, text: "The asking price should be an amount in dollars, like 199 or 199.50." });
    }
    if (priced(form.offer) && form.listing.trim() && !listing) {
      return setNote({ ok: false, text: "The listing should be a link to the item page on eBay or Mercari." });
    }
    const details: Partial<CopyDetails> = {
      copy_no: no,
      show_number: form.show && no !== null,
      condition: (form.condition || null) as Condition | null,
      has_box: fromYesNo(form.box),
      has_certificate: fromYesNo(form.certificate),
      price_paid: paid === null ? null : Math.round(paid * 100) / 100,
      ...(canOffer && {
        offer: (form.offer || null) as Offer | null,
        asking_price: asking === null ? null : Math.round(asking * 100) / 100,
        listing_url: listing,
      }),
    };
    setBusy(true);
    const error = await saveCopy(copy.id, details);
    setBusy(false);
    if (error) return setNote({ ok: false, text: error });
    // As saved: "$1,200" becomes 1200, and nothing counts as changed.
    setForm({
      ...form,
      no: no?.toString() ?? "",
      show: !!details.show_number,
      paid: details.price_paid?.toString() ?? "",
      asking: details.asking_price?.toString() ?? "",
      listing: listing ?? "",
    });
    setNote({ ok: true, text: "Saved" });
  }

  return (
    <form onSubmit={save} aria-label={title} className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="font-semibold">{title}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={`Number (of ${e.run_size.toLocaleString("en-US")})`}>
          <input
            value={form.no}
            onChange={(ev) => set({ no: ev.target.value })}
            inputMode="numeric"
            autoComplete="off"
            placeholder="127"
            className={FIELD}
          />
        </Field>
        <Field label="Condition">
          <select value={form.condition} onChange={(ev) => set({ condition: ev.target.value })} className={FIELD}>
            <option value="">Not said</option>
            {Object.entries(CONDITION_LABEL).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Original box">
          <YesNo value={form.box} onChange={(box) => set({ box })} />
        </Field>
        <Field label="Certificate">
          <YesNo value={form.certificate} onChange={(certificate) => set({ certificate })} />
        </Field>
        <Field label="You paid, in US dollars (private)">
          <input
            value={form.paid}
            onChange={(ev) => set({ paid: ev.target.value })}
            inputMode="decimal"
            autoComplete="off"
            placeholder="149"
            className={FIELD}
          />
        </Field>
        <label className="flex items-center gap-2.5 self-end pb-2.5 text-sm">
          <input
            type="checkbox"
            checked={form.show}
            disabled={!form.no.trim()}
            onChange={(ev) => set({ show: ev.target.checked })}
            className="h-4 w-4 accent-[var(--color-accent)]"
          />
          <span className={form.no.trim() ? "" : "text-muted"}>Show my number to others</span>
        </label>
      </div>
      {canOffer && (
        <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
          <Field label="Offer this copy">
            <select data-offer value={form.offer} onChange={(ev) => set({ offer: ev.target.value })} className={FIELD}>
              <option value="">Not offered</option>
              {Object.entries(OFFER_LABEL).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {priced(form.offer) && (
            <>
              <Field label="Asking, in US dollars (optional)">
                <input
                  value={form.asking}
                  onChange={(ev) => set({ asking: ev.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="199"
                  className={FIELD}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Listed on eBay or Mercari? (optional)">
                  <input
                    value={form.listing}
                    onChange={(ev) => set({ listing: ev.target.value })}
                    inputMode="url"
                    autoComplete="off"
                    placeholder="https://www.ebay.com/itm/…"
                    className={FIELD}
                  />
                </Field>
              </div>
            </>
          )}
          {form.offer && !(profile?.is_public && profile.username) && (
            <p className="text-xs text-amber-700 sm:col-span-2">
              Your collection is private, so nobody sees this offer until you make it public on your{" "}
              <Link href="/account/" className="underline">
                account page
              </Link>
              .
            </p>
          )}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="submit"
          disabled={!changed || busy}
          className="h-9 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/85 disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save"}
        </button>
        <p role="status" className={`text-sm ${note?.ok ? "text-emerald-700" : "text-red-700"}`}>
          {note?.text}
        </p>
        {removing ? (
          <span className="ml-auto flex items-center gap-2 text-sm">
            Remove this copy?
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const error = await removeCopy(copy.id);
                if (!error) return;
                setBusy(false);
                setRemoving(false);
                setNote({ ok: false, text: error });
              }}
              className="h-8 rounded-full bg-red-700 px-3.5 font-semibold text-white hover:bg-red-800"
            >
              Remove
            </button>
            <button type="button" onClick={() => setRemoving(false)} className="h-8 px-2 font-medium text-muted hover:text-ink">
              Keep
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setRemoving(true)}
            className="ml-auto text-sm font-medium text-muted hover:text-red-700"
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}

function YesNo({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(ev) => onChange(ev.target.value)} className={FIELD}>
      <option value="">Not said</option>
      <option value="yes">Yes</option>
      <option value="no">No</option>
    </select>
  );
}
