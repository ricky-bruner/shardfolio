"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { type CatalogShard, type RarityCode } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import {
  buildListing,
  CONDITION_LABEL,
  SELLER_NOTES_MAX,
  STARTER_DEFAULTS,
  TITLE_MAX,
  type Condition,
  type ListingDefaults,
} from "@/lib/listing";
import { supabase } from "@/lib/supabase";

type Facts = {
  brand: { ebay_category: string | null; ebay_specifics: Record<string, string> };
  storePrice: number | null;
  /** The series' release date, read live so admin edits show without a rebuild. */
  releaseDate: string | null;
  setRarities: RarityCode[];
  defaults: ListingDefaults;
  /** The collector has saved their own wording before. */
  saved: boolean;
};

/** What the listing needs beyond the static catalog, read live. Brand
 *  details and saved wording are optional: without them the listing still
 *  works, with starter wording and no category. */
async function loadFacts(shard: CatalogShard, userId: string): Promise<Facts> {
  const [brand, series, set, mine] = await Promise.all([
    supabase.from("creators").select("ebay_category, ebay_specifics").eq("id", shard.creator_id).maybeSingle(),
    supabase.from("series").select("store_price, release_date").eq("id", shard.series_id).maybeSingle(),
    supabase.from("shard_catalog").select("rarity_code").eq("set_id", shard.set_id),
    supabase.from("listing_defaults").select("seller_notes, condition, shipping, closing").eq("user_id", userId).maybeSingle(),
  ]);
  const d = mine.data as Partial<ListingDefaults> | null;
  return {
    brand: {
      ebay_category: (brand.data?.ebay_category as string | null) ?? null,
      ebay_specifics: (brand.data?.ebay_specifics as Record<string, string> | null) ?? {},
    },
    storePrice: series.data?.store_price != null ? Number(series.data.store_price) : null,
    releaseDate: (series.data?.release_date as string | null | undefined) ?? shard.release_date,
    setRarities: ((set.data ?? []) as { rarity_code: RarityCode }[]).map((r) => r.rarity_code),
    defaults: d
      ? {
          seller_notes: d.seller_notes ?? "",
          condition: d.condition ?? "",
          shipping: d.shipping ?? "",
          closing: d.closing ?? "",
        }
      : STARTER_DEFAULTS,
    saved: !!d,
  };
}

/** Copy text (and, for the description, a formatted version eBay's editor
 *  keeps the bold headings from). */
async function copy(text: string, html?: string) {
  try {
    if (html && typeof ClipboardItem !== "undefined") {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([text], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    return true;
  } catch {
    return false;
  }
}

function CopyButton({ text, html, label = "Copy" }: { text: string; html?: string; label?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        setState((await copy(text, html)) ? "done" : "failed");
        setTimeout(() => setState("idle"), 1600);
      }}
      className="h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink"
    >
      {state === "done" ? "Copied" : state === "failed" ? "Couldn't copy" : label}
    </button>
  );
}

/** Writes an eBay listing for a shard you own, for you to paste into eBay. */
export function ListingHelper({ shard }: { shard: CatalogShard }) {
  const { user } = useAuth();
  const { signedIn, loaded, get } = useCollection();
  const [open, setOpen] = useState(false);
  if (!signedIn || !loaded || !user || get(shard.shard_id).qty_owned === 0) return null;

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-8 items-center rounded-full border border-ink/15 bg-surface px-3.5 text-sm font-medium hover:border-ink"
        >
          Write my eBay listing
        </button>
        <span className="text-xs text-muted">Title, item specifics and description, ready to paste.</span>
      </div>
    );
  }
  return <Helper shard={shard} userId={user.id} onClose={() => setOpen(false)} />;
}

function Helper({ shard, userId, onClose }: { shard: CatalogShard; userId: string; onClose: () => void }) {
  const [facts, setFacts] = useState<Facts | null>(null);
  const [failed, setFailed] = useState(false);
  const [condition, setCondition] = useState<Condition>("open_box");
  const [words, setWords] = useState<ListingDefaults | null>(null);
  const [editing, setEditing] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  useEffect(() => {
    let live = true;
    loadFacts(shard, userId)
      .then((f) => {
        if (!live) return;
        setFacts(f);
        setWords(f.defaults);
        if (!f.saved) setEditing(true);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [shard, userId]);

  const frame = "mt-4 rounded-xl border border-line bg-surface p-4";
  if (failed) return <p className={`${frame} text-sm text-muted`}>Couldn&rsquo;t load the listing details. Try again later.</p>;
  if (!facts || !words) return <p className={`${frame} text-sm text-muted`}>Writing your listing…</p>;

  const l = buildListing({
    shard: { ...shard, release_date: facts.releaseDate },
    setRarities: facts.setRarities,
    brand: facts.brand,
    storePrice: facts.storePrice,
    condition,
    defaults: words,
  });

  const field =
    "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent";
  const row = "flex items-start justify-between gap-3 border-t border-line py-2.5 first:border-t-0";
  const saveWords = async () => {
    setSaveState("saving");
    const { error } = await supabase.from("listing_defaults").upsert(words, { onConflict: "user_id" });
    setSaveState(error ? "failed" : "saved");
    if (!error) setEditing(false);
  };

  return (
    <section className={frame}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">Your eBay listing</h3>
        <button type="button" onClick={onClose} className="text-xs font-medium text-muted hover:text-ink">
          Close
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">
        Copy each part into eBay&rsquo;s listing form. Once it&rsquo;s live, paste its link into your offer above so
        collectors here can find it.
      </p>

      <label className="mt-3 block text-xs font-medium text-muted">
        Condition
        <select
          value={condition}
          onChange={(e) => setCondition(e.target.value as Condition)}
          className="select-pill mt-1 h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent sm:w-56"
        >
          {(Object.keys(CONDITION_LABEL) as Condition[]).map((c) => (
            <option key={c} value={c}>
              {CONDITION_LABEL[c]}
            </option>
          ))}
        </select>
      </label>

      <dl className="mt-3 text-sm">
        <div className={row}>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted">
              Title <span className="font-normal">({l.title.length}/{TITLE_MAX})</span>
            </dt>
            <dd className="mt-0.5 font-medium">{l.title}</dd>
          </div>
          <CopyButton text={l.title} />
        </div>
        <div className={row}>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted">Category</dt>
            <dd className="mt-0.5">
              {l.category ?? <span className="text-muted">Pick the closest category eBay suggests for the title.</span>}
            </dd>
          </div>
          {l.category && <CopyButton text={l.category} />}
        </div>
        <div className={row}>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted">Condition</dt>
            <dd className="mt-0.5">{l.condition}</dd>
          </div>
        </div>
        {l.sellerNotes && (
          <div className={row}>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-muted">Seller notes</dt>
              <dd className="mt-0.5">{l.sellerNotes}</dd>
            </div>
            <CopyButton text={l.sellerNotes} />
          </div>
        )}
      </dl>

      <h4 className="mt-3 text-xs font-medium text-muted">Item specifics</h4>
      <dl className="mt-1 divide-y divide-line rounded-lg border border-line text-sm">
        {l.specifics.map(([k, v]) => (
          <div key={k} className="flex items-center gap-3 px-3 py-1.5">
            <dt className="w-36 shrink-0 text-xs text-muted">{k}</dt>
            <dd className="min-w-0 flex-1 truncate">{v}</dd>
            <CopyButton text={v} />
          </div>
        ))}
      </dl>

      <div className="mt-4 flex items-baseline justify-between gap-3">
        <h4 className="text-xs font-medium text-muted">Description</h4>
        <span className="flex gap-1.5">
          <CopyButton text={l.description} html={l.descriptionHtml} label="Copy description" />
        </span>
      </div>
      <pre className="mt-1 max-h-80 overflow-y-auto rounded-lg border border-line bg-paper/60 p-3 font-sans text-sm whitespace-pre-wrap">
        {l.description}
      </pre>

      <div className="mt-4 rounded-lg bg-paper/70 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-sm font-semibold">Your own wording</h4>
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="text-xs font-medium text-accent hover:underline">
              Edit
            </button>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted">
          {facts.saved || saveState === "saved"
            ? "Your seller notes, condition, shipping and sign-off, used in every listing you write here."
            : "Starter wording for the personal parts. Make it yours and save it, and every listing you write here uses it."}
        </p>
        {editing && (
          <div className="mt-3 space-y-3">
            {(
              [
                ["seller_notes", "Seller notes (eBay's short condition note)", 3, SELLER_NOTES_MAX],
                ["condition", "Condition", 3, 2000],
                ["shipping", "Shipping", 2, 2000],
                ["closing", "Sign-off", 3, 2000],
              ] as const
            ).map(([key, label, rows, max]) => (
              <label key={key} className="block text-xs font-medium text-muted">
                {label}
                <textarea
                  rows={rows}
                  maxLength={max}
                  value={words[key]}
                  onChange={(e) => {
                    setWords({ ...words, [key]: e.target.value });
                    setSaveState("idle");
                  }}
                  className={field}
                />
              </label>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={saveState === "saving"}
                onClick={saveWords}
                className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
              >
                {saveState === "saving" ? "Saving…" : "Save as my wording"}
              </button>
              {saveState === "failed" && <span className="text-sm text-red-600">Couldn&rsquo;t save. Try again.</span>}
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-xs text-muted">Want it reworded? Paste this into your own AI tool.</p>
        <CopyButton text={l.aiPrompt} label="Copy AI prompt" />
      </div>
    </section>
  );
}
