"use client";

import { useState } from "react";
import { type Edition, type EditionByHandFacts, editionDay, parseEditionArt, parseEditionLink, saveEditionByHand } from "@/lib/editions";

const INPUT =
  "h-9 w-full min-w-0 rounded-full border border-line bg-surface px-3.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";
const SELECT = `${INPUT} select-pill`;

/**
 * An edition Displate has taken down, typed in by an admin: a new one, or
 * (with `edition`) one added this way before.
 */
export function EditionByHand({
  edition: e,
  makers,
  onSaved,
  onCancel,
}: {
  edition?: Edition;
  /** Names already in use, so the same maker isn't spelled two ways. */
  makers: string[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState<EditionByHandFacts>({
    title: e?.title ?? "",
    maker_name: e?.maker_name ?? "",
    licensed: e?.licensed ?? false,
    tier: e?.tier ?? "standard",
    run_size: e?.run_size ?? null,
    released: e ? editionDay(e.released_at) : "",
    released_to: e?.released_to ?? "day",
    orientation: e?.orientation ?? "portrait",
    image_url: e?.image_url ?? null,
    sold_out: e ? e.status === "sold_out" : true,
  });
  const [link, setLink] = useState("");
  const [art, setArt] = useState(e?.image_url ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<EditionByHandFacts>) => setF((x) => ({ ...x, ...change }));

  return (
    <form
      className="mt-3 w-full max-w-3xl rounded-2xl border border-line bg-surface p-4"
      onSubmit={async (ev) => {
        ev.preventDefault();
        const number = link.trim() ? parseEditionLink(link) : null;
        if (link.trim() && !number) return setError("That isn't a Displate edition link or number. Leave it empty if you don't know it.");
        const image_url = art.trim() ? parseEditionArt(art) : null;
        if (art.trim() && !image_url) return setError("The picture has to be a static.displate.com/…/limited/… or …/lumino/… link. We don't use copies from anywhere else.");
        setBusy(true);
        const err = await saveEditionByHand({ ...f, image_url, displate_id: number }, e?.displate_id);
        setBusy(false);
        setError(err);
        if (!err) onSaved();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <input required maxLength={200} value={f.title} onChange={(ev) => set({ title: ev.target.value })} className={INPUT} />
        </Field>
        <Field label="Artist or brand">
          <input
            required
            maxLength={160}
            list="edition-makers"
            value={f.maker_name}
            onChange={(ev) => set({ maker_name: ev.target.value })}
            className={INPUT}
          />
          <datalist id="edition-makers">
            {makers.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Field>
        <Field label="Which is it?">
          <select value={f.licensed ? "brand" : "artist"} onChange={(ev) => set({ licensed: ev.target.value === "brand" })} className={SELECT}>
            <option value="artist">An artist</option>
            <option value="brand">A licensed brand</option>
          </select>
        </Field>
        <Field label="Tier">
          <select value={f.tier} onChange={(ev) => set({ tier: ev.target.value as Edition["tier"] })} className={SELECT}>
            <option value="standard">Limited Edition (LE)</option>
            <option value="ultra">Ultra Limited Edition (ULE)</option>
            <option value="lumino">Lumino</option>
          </select>
        </Field>
        <Field label={f.tier === "lumino" ? "How many were made, if known" : "How many were made"}>
          <input
            required={f.tier !== "lumino"}
            type="number"
            min={1}
            max={100000}
            value={f.run_size ?? ""}
            onChange={(ev) => set({ run_size: ev.target.value ? Number(ev.target.value) : null })}
            className={INPUT}
          />
        </Field>
        <Field label="Released">
          <input required type="date" value={f.released} onChange={(ev) => set({ released: ev.target.value })} className={INPUT} />
        </Field>
        <Field label="How sure is that date?">
          <select
            value={f.released_to}
            onChange={(ev) => set({ released_to: ev.target.value as Edition["released_to"] })}
            className={SELECT}
          >
            <option value="day">The exact day</option>
            <option value="month">Only the month</option>
            <option value="year">Only the year</option>
          </select>
        </Field>
        <Field label="Shape">
          <select
            value={f.orientation}
            onChange={(ev) => set({ orientation: ev.target.value as Edition["orientation"] })}
            className={SELECT}
          >
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </Field>
        {!e && (
          <Field label="Old Displate link or number, if you know it">
            <input value={link} onChange={(ev) => setLink(ev.target.value)} className={INPUT} />
          </Field>
        )}
        <Field label="Picture link on Displate's CDN, if you have it">
          <input value={art} onChange={(ev) => setArt(ev.target.value)} className={INPUT} />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input
            type="checkbox"
            checked={f.sold_out}
            onChange={(ev) => set({ sold_out: ev.target.checked })}
            className="h-4 w-4 accent-[var(--color-accent)]"
          />
          It sold out
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50">
          {e ? "Save" : "Add edition"}
        </button>
        <button type="button" onClick={onCancel} className="h-9 rounded-full border border-line px-4 text-sm font-semibold hover:border-ink">
          Cancel
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}
