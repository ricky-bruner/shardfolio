"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { RARITY_LABEL, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import {
  buildListing,
  buildLotListing,
  CONDITION_LABEL,
  SELLER_NOTES_MAX,
  STARTER_DEFAULTS,
  TITLE_MAX,
  type Condition,
  type Listing,
  type ListingDefaults,
  type ListingInput,
} from "@/lib/listing";
import { setGroups, type SetGroup } from "@/lib/setOffers";
import { supabase } from "@/lib/supabase";

// --- one listing window for the whole site ------------------------------------

let current: number[] | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Open the listing helper with these shards (one, a lot, or a whole set;
 *  none to start a lot from scratch). */
export function openListing(shardIds: number[]) {
  current = [...shardIds];
  listeners.forEach((l) => l());
}

function closeListing() {
  current = null;
  listeners.forEach((l) => l());
}

/** Mounted once (in Providers): the window every "Write a listing" opens. */
export function ListingHost() {
  const ids = useSyncExternalStore(subscribe, () => current, () => null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (current) closeListing();
  }, [pathname]);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (ids && !d.open) d.showModal();
    if (!ids && d.open) d.close();
  }, [ids]);
  return (
    <dialog
      ref={dialog}
      onClose={closeListing}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(46rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/50"
    >
      {ids && <ListingWindow initial={ids} onClose={() => dialog.current?.close()} />}
    </dialog>
  );
}

/** A "Write my eBay listing" button for one shard, shown when you own it. */
export function ListingHelper({ shard }: { shard: CatalogShard }) {
  const { user } = useAuth();
  const { signedIn, loaded, get } = useCollection();
  if (!signedIn || !loaded || !user || get(shard.shard_id).qty_owned === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <button
        type="button"
        onClick={() => openListing([shard.shard_id])}
        className="inline-flex h-8 items-center rounded-full border border-ink/15 bg-surface px-3.5 text-sm font-medium hover:border-ink"
      >
        Write my eBay listing
      </button>
      <span className="text-xs text-muted">Title, item specifics and description, ready to paste.</span>
    </div>
  );
}

// --- data ------------------------------------------------------------------------

type Brand = ListingInput["brand"];
type Facts = {
  catalog: CatalogShard[];
  brands: Map<number, Brand>;
  storePrices: Map<number, number | null>;
  defaults: ListingDefaults;
  /** The collector has saved their own wording before. */
  saved: boolean;
};

/** Read live, so admin edits (brand details, prices, dates) show at once.
 *  Brand details and saved wording are optional: without them the listing
 *  still works, with starter wording and no category. */
async function loadFacts(userId: string): Promise<Facts> {
  const [catalog, brands, series, mine] = await Promise.all([
    supabase.from("shard_catalog").select("*").range(0, 9999),
    supabase.from("creators").select("id, ebay_category, ebay_specifics"),
    supabase.from("series").select("id, store_price"),
    supabase.from("listing_defaults").select("seller_notes, condition, shipping, closing").eq("user_id", userId).maybeSingle(),
  ]);
  if (catalog.error) throw new Error(catalog.error.message);
  const d = mine.data as Partial<ListingDefaults> | null;
  return {
    catalog: (catalog.data as Omit<CatalogShard, "misprints">[]).map((s) => ({ ...s, misprints: [] })),
    brands: new Map(
      ((brands.data ?? []) as { id: number; ebay_category: string | null; ebay_specifics: Record<string, string> | null }[]).map(
        (b) => [b.id, { ebay_category: b.ebay_category, ebay_specifics: b.ebay_specifics ?? {} }],
      ),
    ),
    storePrices: new Map(
      ((series.data ?? []) as { id: number; store_price: number | null }[]).map((s) => [
        s.id,
        s.store_price == null ? null : Number(s.store_price),
      ]),
    ),
    defaults: d
      ? { seller_notes: d.seller_notes ?? "", condition: d.condition ?? "", shipping: d.shipping ?? "", closing: d.closing ?? "" }
      : STARTER_DEFAULTS,
    saved: !!d,
  };
}

const NO_BRAND: Brand = { ebay_category: null, ebay_specifics: {} };

function write(facts: Facts, picked: CatalogShard[], complete: SetGroup | null, condition: Condition, words: ListingDefaults): Listing {
  const raritiesOf = (setId: number) =>
    facts.catalog.filter((x) => x.set_id === setId).map((x) => x.rarity_code as RarityCode);
  if (picked.length === 1) {
    const s = picked[0];
    return buildListing({
      shard: s,
      setRarities: raritiesOf(s.set_id),
      brand: facts.brands.get(s.creator_id) ?? NO_BRAND,
      storePrice: facts.storePrices.get(s.series_id) ?? null,
      condition,
      defaults: words,
    });
  }
  return buildLotListing({
    shards: picked,
    completeSet: complete ? { name: complete.name, rarity: complete.rarity } : null,
    setRarities: Object.fromEntries(picked.map((s) => [s.set_slug, raritiesOf(s.set_id)])),
    brands: Object.fromEntries(picked.map((s) => [s.creator, facts.brands.get(s.creator_id) ?? NO_BRAND])),
    storePrices: Object.fromEntries(picked.map((s) => [s.series_name, facts.storePrices.get(s.series_id) ?? null])),
    condition,
    defaults: words,
  });
}

// --- the window -------------------------------------------------------------------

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

function ListingWindow({ initial, onClose }: { initial: number[]; onClose: () => void }) {
  const { user } = useAuth();
  const { get } = useCollection();
  const [facts, setFacts] = useState<Facts | null>(null);
  const [failed, setFailed] = useState(false);
  const [ids, setIds] = useState<number[]>(initial);
  const [condition, setCondition] = useState<Condition>("open_box");
  const [words, setWords] = useState<ListingDefaults | null>(null);
  const [editing, setEditing] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    loadFacts(userId)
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
  }, [userId]);

  const head = (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-xl font-bold">Write an eBay listing</h2>
      <button type="button" onClick={onClose} className="text-sm font-medium text-muted hover:text-ink">
        Close
      </button>
    </div>
  );
  if (!user) return <div className="p-5">{head}<p className="mt-3 text-sm text-muted">Sign in to write listings for shards you own.</p></div>;
  if (failed) return <div className="p-5">{head}<p className="mt-3 text-sm text-muted">Couldn&rsquo;t load the listing details. Try again later.</p></div>;
  if (!facts || !words) return <div className="p-5">{head}<p className="mt-3 text-sm text-muted">Loading…</p></div>;

  const byId = new Map(facts.catalog.map((s) => [s.shard_id, s]));
  const picked = ids.flatMap((id) => byId.get(id) ?? []);
  const owned = facts.catalog.filter((s) => get(s.shard_id).qty_owned > 0);
  // A pick that is exactly one whole set (or one rarity of a Limited Drop set) sells as that set.
  const groups = [...setGroups(facts.catalog).values()];
  const key = (xs: number[]) => [...xs].sort((a, b) => a - b).join(",");
  const complete = picked.length > 1 ? (groups.find((g) => key(g.shards.map((s) => s.shard_id)) === key(ids)) ?? null) : null;
  // Sets you could finish from what you own, to offer as one click.
  const finishable = picked.length
    ? groups.filter(
        (g) =>
          g !== complete &&
          g.shards.some((s) => ids.includes(s.shard_id)) &&
          g.shards.every((s) => get(s.shard_id).qty_owned > 0) &&
          g.shards.some((s) => !ids.includes(s.shard_id)),
      )
    : [];
  const listing = picked.length ? write(facts, picked, complete, condition, words) : null;

  const field = "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent";
  const row = "flex items-start justify-between gap-3 border-t border-line py-2.5 first:border-t-0";
  const saveWords = async () => {
    setSaveState("saving");
    const { error } = await supabase.from("listing_defaults").upsert(words, { onConflict: "user_id" });
    setSaveState(error ? "failed" : "saved");
    if (!error) setEditing(false);
  };

  return (
    <div className="p-5">
      {head}
      <p className="mt-1 text-sm text-muted">
        Pick one shard, a lot, or a whole set from what you own, then copy each part into eBay. Once it&rsquo;s live,
        paste its link into your offer so collectors here can find it.
      </p>

      <ShardPicker
        picked={picked}
        owned={owned}
        complete={complete}
        finishable={finishable}
        onChange={setIds}
        groups={groups}
        isOwned={(id) => get(id).qty_owned > 0}
      />

      {listing && (
        <section className="mt-4 rounded-xl border border-line bg-surface p-4">
          <label className="block text-xs font-medium text-muted">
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
                  Title <span className="font-normal">({listing.title.length}/{TITLE_MAX})</span>
                </dt>
                <dd className="mt-0.5 font-medium">{listing.title}</dd>
              </div>
              <CopyButton text={listing.title} />
            </div>
            <div className={row}>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-muted">Category</dt>
                <dd className="mt-0.5">
                  {listing.category ?? <span className="text-muted">Pick the closest category eBay suggests for the title.</span>}
                </dd>
              </div>
              {listing.category && <CopyButton text={listing.category} />}
            </div>
            <div className={row}>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-muted">Condition</dt>
                <dd className="mt-0.5">{listing.condition}</dd>
              </div>
            </div>
            {listing.sellerNotes && (
              <div className={row}>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-muted">Seller notes</dt>
                  <dd className="mt-0.5">{listing.sellerNotes}</dd>
                </div>
                <CopyButton text={listing.sellerNotes} />
              </div>
            )}
          </dl>

          <h4 className="mt-3 text-xs font-medium text-muted">Item specifics</h4>
          <dl className="mt-1 divide-y divide-line rounded-lg border border-line text-sm">
            {listing.specifics.map(([k, v]) => (
              <div key={k} className="flex items-center gap-3 px-3 py-1.5">
                <dt className="w-36 shrink-0 text-xs text-muted">{k}</dt>
                <dd className="min-w-0 flex-1 truncate">{v}</dd>
                <CopyButton text={v} />
              </div>
            ))}
          </dl>

          <div className="mt-4 flex items-baseline justify-between gap-3">
            <h4 className="text-xs font-medium text-muted">Description</h4>
            <CopyButton text={listing.description} html={listing.descriptionHtml} label="Copy description" />
          </div>
          <pre className="mt-1 max-h-80 overflow-y-auto rounded-lg border border-line bg-paper/60 p-3 font-sans text-sm whitespace-pre-wrap">
            {listing.description}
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
                ).map(([k, label, rows, max]) => (
                  <label key={k} className="block text-xs font-medium text-muted">
                    {label}
                    <textarea
                      rows={rows}
                      maxLength={max}
                      value={words[k]}
                      onChange={(e) => {
                        setWords({ ...words, [k]: e.target.value });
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
            <CopyButton text={listing.aiPrompt} label="Copy AI prompt" />
          </div>
        </section>
      )}
    </div>
  );
}

/** What's in the listing: add from what you own, take out, or fill in a whole set. */
function ShardPicker({
  picked,
  owned,
  complete,
  finishable,
  groups,
  isOwned,
  onChange,
}: {
  picked: CatalogShard[];
  owned: CatalogShard[];
  complete: SetGroup | null;
  finishable: SetGroup[];
  groups: SetGroup[];
  isOwned: (id: number) => boolean;
  onChange: (ids: number[]) => void;
}) {
  const [q, setQ] = useState("");
  const ids = picked.map((s) => s.shard_id);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (t: string) => words.every((w) => t.toLowerCase().includes(w));
  const shardHits = words.length
    ? owned.filter((s) => !ids.includes(s.shard_id) && hit(`${s.creator} ${s.set_name} ${s.display_name} ${s.item_code} ${s.rarity}`))
    : [];
  // Whole sets you own every shard of, for starting a set listing from the search.
  const setHits = words.length
    ? groups.filter((g) => g.shards.every((s) => isOwned(s.shard_id)) && hit(`${g.creator} ${g.label} set`))
    : [];
  const what = picked.length === 0 ? null : picked.length === 1 ? "One shard" : complete ? `The whole ${complete.label}` : `A lot of ${picked.length}`;

  return (
    <div className="mt-4 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{what ? `Listing: ${what}` : "What are you listing?"}</h3>
        {picked.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-xs font-medium text-muted hover:text-ink">
            Start over
          </button>
        )}
      </div>
      {picked.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {picked.map((s) => (
            <li key={s.shard_id} className="inline-flex items-center gap-1 rounded-full border border-line bg-paper py-0.5 pr-1 pl-2.5 text-sm">
              {s.display_name} · {RARITY_LABEL[s.rarity_code]}
              <button
                type="button"
                onClick={() => onChange(ids.filter((id) => id !== s.shard_id))}
                aria-label={`Take ${s.display_name} out`}
                className="grid h-5 w-5 place-items-center rounded-full text-muted hover:bg-line hover:text-red-600"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {finishable.map((g) => (
        <button
          key={g.key}
          type="button"
          onClick={() => onChange([...new Set([...ids, ...g.shards.map((s) => s.shard_id)])])}
          className="mt-2 mr-2 h-8 rounded-full border border-line bg-paper px-3 text-xs font-semibold hover:border-ink"
        >
          Add the rest of {g.label} ({g.shards.filter((s) => !ids.includes(s.shard_id)).length} more)
        </button>
      ))}
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={picked.length ? "Add more shards you own: name, set or item code" : "Search the shards you own, or a set"}
        aria-label="Search the shards you own"
        className="mt-3 h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent"
      />
      {(shardHits.length > 0 || setHits.length > 0) && (
        <ul className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-line">
          {setHits.slice(0, 6).map((g) => (
            <li key={g.key}>
              <button
                type="button"
                onClick={() => {
                  onChange(g.shards.map((s) => s.shard_id));
                  setQ("");
                }}
                className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-paper"
              >
                <span className="truncate font-medium">
                  {g.creator} · {g.label}
                </span>
                <span className="shrink-0 text-xs text-muted">Whole set of {g.shards.length}</span>
              </button>
            </li>
          ))}
          {shardHits.slice(0, 30).map((s) => (
            <li key={s.shard_id}>
              <button
                type="button"
                onClick={() => {
                  onChange([...ids, s.shard_id]);
                  setQ("");
                }}
                className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-paper"
              >
                <span className="truncate font-medium">
                  {s.creator} · {s.display_name}
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {RARITY_LABEL[s.rarity_code]} · {s.item_code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {words.length > 0 && shardHits.length === 0 && setHits.length === 0 && (
        <p className="mt-2 text-sm text-muted">None of the shards you own match.</p>
      )}
    </div>
  );
}

/** On a set page: "List the whole set on eBay" for each whole set you own
 *  (one per rarity for Limited Drops). Nothing otherwise. */
export function SellSetButtons({ shards }: { shards: CatalogShard[] }) {
  const { user } = useAuth();
  const { signedIn, loaded, get } = useCollection();
  if (!signedIn || !loaded || !user) return null;
  const whole = [...setGroups(shards).values()].filter((g) => g.shards.every((s) => get(s.shard_id).qty_owned > 0));
  if (!whole.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {whole.map((g) => (
        <button
          key={g.key}
          type="button"
          onClick={() => openListing(g.shards.map((s) => s.shard_id))}
          className="inline-flex h-8 items-center rounded-full border border-white/20 px-3.5 text-sm font-medium text-white/90 hover:border-white/60 hover:bg-white/5"
        >
          List the {g.rarity ? `${RARITY_LABEL[g.rarity]} set` : "whole set"} on eBay
        </button>
      ))}
    </div>
  );
}

/** "Write an eBay listing": opens the helper empty, to build a lot. */
export function WriteListingButton({ className = "" }: { className?: string }) {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <button
      type="button"
      onClick={() => openListing([])}
      className={`inline-flex h-9 items-center rounded-full border border-ink/15 bg-surface px-4 text-sm font-semibold hover:border-ink ${className}`}
    >
      Write an eBay listing
    </button>
  );
}
