"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { DROP_TYPE_ORDER, RARITY_LABEL, unreleased, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { type Offer, type OfferChange, useCollection } from "@/lib/collection";
import { formatUsd, useShardValues } from "@/lib/market";
import {
  loadMySetOffers,
  saveSetOffers,
  setGroups,
  type MySetOffer,
  type SetOfferDraft,
} from "@/lib/setOffers";
import { ShardArt } from "../ShardTile";
import { openListing } from "./ListingHelper";

type Draft = { offer: Offer | ""; copies: string; price: string };
/** A whole-set offer being edited (one per set group). */
type Bundle = { offer: Offer | ""; quantity: string; price: string };
const NO_BUNDLE: Bundle = { offer: "", quantity: "1", price: "" };

/**
 * "Offer your duplicates": one table to put spares up for trade or sale, or
 * change what's already offered, saved in one go. Lists every duplicate
 * plus any single copy that's already on offer.
 */
export function BulkOffersButton({ shards, openNow = false }: { shards: CatalogShard[]; openNow?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // Opened from a link (the Marketplace’s "Offer it on Shardfolio").
  useEffect(() => {
    const show = () => {
      setOpen(true);
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    if (openNow) show();
  }, [openNow]);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent"
      >
        Offer your duplicates
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/50 sm:m-auto sm:h-fit sm:max-h-[calc(100dvh-2rem)] sm:w-[min(64rem,calc(100vw-2rem))] sm:max-w-[calc(100%-6px-2em)] sm:rounded-2xl"
      >
        {open && <BulkOffers shards={shards} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function BulkOffers({ shards, onClose }: { shards: CatalogShard[]; onClose: () => void }) {
  const { user, profile } = useAuth();
  const { get, setOffers } = useCollection();
  const values = useShardValues();

  // Fixed when the modal opens, so rows don't jump around while editing.
  // By shard lists duplicates and what's already offered; by set lists
  // every copy you own, grouped into its set, so whole sets can be offered.
  const [owned] = useState(() => shards.filter((s) => !unreleased(s) && get(s.shard_id).qty_owned > 0));
  const [rows] = useState(() =>
    owned.filter((s) => {
      const h = get(s.shard_id);
      return h.qty_owned > 1 || !!h.offer;
    }),
  );
  // Set groups: a whole set, or one rarity of a Limited Drop (see setGroups).
  const allGroups = useMemo(() => setGroups(shards), [shards]);
  const sets = useMemo(() => {
    const out = [];
    for (const g of allGroups.values()) {
      const qty = g.shards.map((s) => get(s.shard_id).qty_owned);
      const have = qty.filter((n) => n > 0).length;
      if (!have) continue;
      out.push({
        ...g,
        have,
        spares: qty.filter((n) => n > 1).length,
        total: g.shards.length,
        maxSets: Math.min(...qty),
      });
    }
    return out.sort(
      (a, b) =>
        a.creator.localeCompare(b.creator) ||
        a.name.localeCompare(b.name) ||
        (a.shards[0]?.rarity_sort ?? 0) - (b.shards[0]?.rarity_sort ?? 0),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fixed when the modal opens, like owned
  }, [allGroups]);
  const groupOf = useMemo(() => {
    const m = new Map<number, string>();
    for (const g of allGroups.values()) for (const s of g.shards) m.set(s.shard_id, g.key);
    return m;
  }, [allGroups]);

  // Your set offers: undefined while loading, null before the migration has run.
  const [mine, setMine] = useState<Map<string, MySetOffer> | null | undefined>(undefined);
  const [bundles, setBundles] = useState(() => new Map<string, Bundle>());
  useEffect(() => {
    if (!user) return;
    loadMySetOffers(user.id).then((m) => {
      setMine(m);
      if (m)
        setBundles(
          new Map(
            [...m].map(([k, o]) => [
              k,
              { offer: o.offer, quantity: String(o.quantity), price: o.price != null ? String(o.price) : "" },
            ]),
          ),
        );
    });
  }, [user]);
  const bundle = (key: string) => bundles.get(key) ?? NO_BUNDLE;
  const setBundle = (key: string, change: Partial<Bundle>) =>
    setBundles((prev) => new Map(prev).set(key, { ...(prev.get(key) ?? NO_BUNDLE), ...change }));

  const [drafts, setDrafts] = useState(() => {
    const m = new Map<number, Draft>();
    for (const s of owned) {
      const h = get(s.shard_id);
      m.set(s.shard_id, {
        offer: h.offer ?? "",
        copies: String(h.qty_for_trade || Math.max(1, h.qty_owned - 1)),
        price: h.asking_price != null ? String(h.asking_price) : "",
      });
    }
    return m;
  });
  const [q, setQ] = useState("");
  const [rarity, setRarity] = useState<RarityCode | "">("");
  // Drop types you own, in catalog order; Secret Drops first and by default.
  const [dropTypes] = useState(() => {
    const m = new Map<string, string>();
    for (const s of owned) m.set(s.drop_type_code, s.drop_type);
    const rank = (c: string) => (DROP_TYPE_ORDER.indexOf(c) + 1 || 99);
    return [...m].sort((a, b) => rank(a[0]) - rank(b[0]));
  });
  const [dropType, setDropType] = useState(() => (dropTypes.some(([c]) => c === "SD") ? "SD" : ""));
  const [mode, setMode] = useState<"shard" | "set">("shard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needle = q.trim().toLowerCase();
  const pool = mode === "set" ? owned : rows;
  const visible = pool.filter(
    (s) =>
      (!rarity || s.rarity_code === rarity) &&
      (!dropType || s.drop_type_code === dropType) &&
      (!needle ||
        [s.display_name, s.creator, s.set_name, s.item_code].some((v) => v.toLowerCase().includes(needle))),
  );
  const filtered = !!needle || !!rarity || !!dropType;
  const groups = sets
    .map((x) => ({ ...x, items: visible.filter((s) => groupOf.get(s.shard_id) === x.key) }))
    .filter((g) => g.items.length > 0);

  const setDraft = (id: number, change: Partial<Draft>) =>
    setDrafts((prev) => new Map(prev).set(id, { ...prev.get(id)!, ...change }));
  const setAll = (fn: (s: CatalogShard, d: Draft) => Partial<Draft> | null, list = visible) =>
    setDrafts((prev) => {
      const m = new Map(prev);
      for (const s of list) {
        const change = fn(s, m.get(s.shard_id)!);
        if (change) m.set(s.shard_id, { ...m.get(s.shard_id)!, ...change });
      }
      return m;
    });

  /** What each row would save as, and which rows differ from now. */
  const changes = useMemo(() => {
    const out = new Map<number, OfferChange>();
    for (const s of owned) {
      const h = get(s.shard_id);
      const d = drafts.get(s.shard_id)!;
      const offer = d.offer || null;
      const copies = offer ? Math.min(Math.max(1, Math.floor(Number(d.copies) || 1)), h.qty_owned) : 0;
      const p = Number(d.price);
      const price = (offer === "sale" || offer === "either") && p > 0 ? Math.round(p * 100) / 100 : null;
      if (offer !== h.offer || copies !== h.qty_for_trade || price !== h.asking_price) {
        out.set(s.shard_id, { offer, qty_for_trade: copies, asking_price: price });
      }
    }
    return out;
  }, [owned, drafts, get]);

  /** Set offers to save: a draft to offer, null to withdraw. */
  const bundleChanges = useMemo(() => {
    const out = new Map<string, SetOfferDraft | null>();
    if (!mine) return out;
    for (const g of sets) {
      const d = bundles.get(g.key) ?? NO_BUNDLE;
      const existing = mine.get(g.key);
      if (!d.offer) {
        if (existing) out.set(g.key, null);
        continue;
      }
      if (g.have < g.total) continue; // only full sets can be offered
      const quantity = Math.min(Math.max(1, Math.floor(Number(d.quantity) || 1)), g.maxSets);
      const p = Number(d.price);
      const price = (d.offer === "sale" || d.offer === "either") && p > 0 ? Math.round(p * 100) / 100 : null;
      if (!existing || existing.offer !== d.offer || existing.quantity !== quantity || existing.price !== price) {
        out.set(g.key, { offer: d.offer, quantity, price });
      }
    }
    return out;
  }, [mine, sets, bundles]);
  const setsOffered = [...bundles.values()].filter((b) => b.offer).length;
  const changeCount = changes.size + bundleChanges.size;

  const offered = [...drafts.values()].filter((d) => d.offer).length;
  const hidden = !profile?.is_public || !profile?.username;
  const field =
    "h-8 w-full rounded-lg border border-line bg-transparent px-2 text-sm text-ink outline-none focus:border-accent disabled:border-transparent disabled:text-muted/60";

  /** The offer every one of these rows shares ("none" if none offered), or "" if they differ. */
  const commonOffer = (list: CatalogShard[]) => {
    const kinds = new Set(list.map((s) => drafts.get(s.shard_id)!.offer || "none"));
    return kinds.size === 1 ? [...kinds][0] : "";
  };
  /** The asking prices of these rows, one copy each, for sale offers that have one. */
  const askingTotal = (list: CatalogShard[]) => {
    let sum = 0;
    let priced = 0;
    for (const s of list) {
      const d = drafts.get(s.shard_id)!;
      const p = Number(d.price);
      if ((d.offer === "sale" || d.offer === "either") && p > 0) {
        sum += p;
        priced++;
      }
    }
    return { sum, priced };
  };

  const bundleControls = (g: (typeof sets)[number]) => {
    const b = bundle(g.key);
    const priced = b.offer === "sale" || b.offer === "either";
    return (
      <div
        className={`flex flex-wrap items-center gap-2 sm:border-l sm:border-line sm:pl-4 ${bundleChanges.has(g.key) ? "rounded-r-full bg-accent-soft/50 py-0.5 pr-1" : ""}`}
      >
        <span className="text-xs text-muted">Whole set</span>
        <select
          value={b.offer}
          onChange={(e) => setBundle(g.key, { offer: e.target.value as Offer | "" })}
          aria-label={`Offer ${g.label} as a whole set`}
          className="select-pill h-8 rounded-full border border-line bg-transparent pl-3 text-sm outline-none focus:border-accent"
        >
          <option value="">Not offered</option>
          <option value="trade">For trade</option>
          <option value="sale">For sale</option>
          <option value="either">For sale or trade</option>
        </select>
        {g.maxSets > 1 && b.offer && (
          <label className="flex items-center gap-1 text-xs text-muted">
            <input
              type="number"
              min="1"
              max={g.maxSets}
              step="1"
              value={b.quantity}
              onChange={(e) => setBundle(g.key, { quantity: e.target.value })}
              aria-label={`How many ${g.label} sets to offer`}
              className="h-8 w-14 rounded-lg border border-line bg-transparent px-2 text-sm text-ink outline-none focus:border-accent"
            />
            sets
          </label>
        )}
        {priced && (
        <input
          type="number"
          min="1"
          max="99999"
          step="any"
          placeholder="Set price ($)"
          value={b.price}
          onChange={(e) => setBundle(g.key, { price: e.target.value })}
          aria-label={`Price for the whole ${g.label} set`}
          className="h-8 w-28 rounded-lg border border-line bg-transparent px-2 text-sm text-ink outline-none focus:border-accent"
        />
        )}
      </div>
    );
  };

  const row = (s: CatalogShard) => {
    const h = get(s.shard_id);
    const d = drafts.get(s.shard_id)!;
    const v = values?.get(s.shard_id)?.value;
    const priced = d.offer === "sale" || d.offer === "either";
    return (
      <tr
        key={s.shard_id}
        className={`grid grid-cols-[minmax(0,1fr)_3rem_4.5rem] items-end gap-x-2 gap-y-2 px-1 py-3 sm:table-row sm:p-0 ${changes.has(s.shard_id) ? "bg-accent-soft/30" : ""}`}
      >
        <td className="min-w-0 sm:table-cell self-center sm:py-2 sm:pr-3 sm:pl-1">
          <div className="flex min-w-0 items-center gap-3">
            <div className="shard-thumb w-10 shrink-0">
              <ShardArt shard={s} width={100} />
            </div>
            <div className="min-w-0">
              <p className="truncate font-medium" title={s.display_name}>
                {s.display_name}
              </p>
              {/* Phones: brand, then the item code on its own line, so neither is cut off. */}
              <p className="truncate text-xs text-muted sm:hidden">{s.creator}</p>
              <p className="mt-0.5 truncate font-mono text-[8.5px] text-muted sm:mt-0 sm:text-[10.5px]">
                {s.item_code}
                <span className="hidden sm:inline"> · {s.creator}</span>
              </p>
            </div>
          </div>
        </td>
        <td className="min-w-0 self-start text-right tabular-nums sm:table-cell sm:py-2 sm:pr-3">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted sm:hidden">Own</span>
          {h.qty_owned}
          {h.qty_owned === 1 && (
            <span className="block text-[10.5px] font-medium whitespace-nowrap text-amber-700">
              only copy
            </span>
          )}
        </td>
        <td className="min-w-0 sm:table-cell self-start text-right text-muted tabular-nums sm:py-2 sm:pr-5">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted sm:hidden">Value</span>
          {v ? formatUsd(v) : "–"}
        </td>
        <td className="min-w-0 sm:table-cell sm:py-2 sm:pr-3">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted sm:hidden">Offer</span>
          <select
            value={d.offer}
            onChange={(e) => setDraft(s.shard_id, { offer: e.target.value as Offer | "" })}
            aria-label={`Offer for ${s.display_name}`}
            className={`${field} select-pill`}
          >
            <option value="">Not offered</option>
            <option value="trade">For trade</option>
            <option value="sale">For sale</option>
            <option value="either">For sale or trade</option>
          </select>
        </td>
        <td className="min-w-0 sm:table-cell sm:py-2 sm:pr-3">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted sm:hidden">Copies</span>
          <input
            type="number"
            min="1"
            max={h.qty_owned}
            step="1"
            disabled={!d.offer}
            value={d.copies}
            onChange={(e) => setDraft(s.shard_id, { copies: e.target.value })}
            aria-label={`Copies of ${s.display_name} to offer`}
            className={field}
          />
        </td>
        <td className="min-w-0 sm:table-cell sm:py-2 sm:pr-3">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted sm:hidden">Asking $</span>
          <input
            type="number"
            min="1"
            max="99999"
            step="any"
            disabled={!priced}
            placeholder={priced ? "optional" : ""}
            value={priced ? d.price : ""}
            onChange={(e) => setDraft(s.shard_id, { price: e.target.value })}
            aria-label={`Asking price for ${s.display_name}`}
            className={field}
          />
        </td>
      </tr>
    );
  };

  return (
    <form
      className="flex h-dvh flex-col overflow-y-auto sm:h-[min(48rem,calc(100dvh-2rem))] sm:overflow-visible"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const ok = await setOffers(changes);
        if (!ok) {
          setBusy(false);
          setError("Couldn't save your offers. Please try again.");
          return;
        }
        const failed = mine ? await saveSetOffers(allGroups, mine, bundleChanges) : null;
        setBusy(false);
        if (!failed) onClose();
        else {
          setError(failed);
          // Some set offers may have saved: start again from what's stored.
          if (user) loadMySetOffers(user.id).then(setMine);
        }
      }}
    >
      <div className="border-b border-line px-4 pt-4 pb-3 sm:px-6 sm:pt-6 sm:pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold sm:text-2xl">Offer your duplicates</h2>
            <p className="mt-1 text-xs text-muted sm:text-sm">
              Put spares up for trade or sale on the{" "}
              <Link href="/market/" className="font-medium text-accent hover:underline">
                Marketplace
              </Link>
              . Prices are for one copy, in US dollars.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-xl text-muted hover:bg-black/5 hover:text-ink"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="mt-3 space-y-2 text-sm sm:mt-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden w-16 shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted sm:inline">Show</span>
            <div className="flex gap-0.5 rounded-full border border-line p-0.5" role="group" aria-label="View">
              {(
                [
                  ["shard", "By shard"],
                  ["set", "By set"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`h-7 rounded-full px-3 text-sm font-medium ${mode === m ? "bg-ink text-white" : "text-ink hover:bg-ink/5"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter shards"
              aria-label="Filter shards"
              className="h-8 min-w-0 flex-1 rounded-full border border-line bg-transparent px-3 text-sm outline-none focus:border-accent sm:w-52 sm:flex-none"
            />
            {dropTypes.length > 1 && (
              <select
                value={dropType}
                onChange={(e) => setDropType(e.target.value)}
                aria-label="Filter by drop type"
                className="select-pill h-8 min-w-0 flex-1 basis-[calc(50%-0.25rem)] rounded-full sm:flex-none sm:basis-auto border border-line bg-transparent pl-3 text-sm outline-none focus:border-accent"
              >
                <option value="">All drop types</option>
                {dropTypes.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}s
                  </option>
                ))}
              </select>
            )}
            <select
              value={rarity}
              onChange={(e) => setRarity(e.target.value as RarityCode | "")}
              aria-label="Filter by rarity"
              className="select-pill h-8 min-w-0 flex-1 basis-[calc(50%-0.25rem)] rounded-full sm:flex-none sm:basis-auto border border-line bg-transparent pl-3 text-sm outline-none focus:border-accent"
            >
              <option value="">All rarities</option>
              {(["C", "R", "U"] as const)
                .filter((r) => pool.some((s) => s.rarity_code === r))
                .map((r) => (
                  <option key={r} value={r}>
                    {RARITY_LABEL[r]}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden w-16 shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted sm:inline">Change</span>
            <span className="text-muted">
              {filtered ? `The ${visible.length} shown` : `All ${visible.length}`} to
            </span>
            <select
              value={commonOffer(visible)}
              onChange={(e) => {
                const offer = e.target.value as Offer | "none";
                if (offer) setAll(() => ({ offer: offer === "none" ? "" : offer }));
              }}
              aria-label="Set every offer shown"
              className="select-pill h-8 rounded-full border border-line bg-transparent pl-3 text-sm outline-none focus:border-accent"
            >
              <option value="" disabled>
                Mixed offers
              </option>
              <option value="trade">For trade</option>
              <option value="sale">For sale</option>
              <option value="either">For sale or trade</option>
              <option value="none">Not offered</option>
            </select>
            <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-line sm:block" />
            <button
              type="button"
              onClick={() =>
                setAll((s) => {
                  const h = get(s.shard_id);
                  return { copies: String(Math.max(1, h.qty_owned - 1)) };
                })
              }
              className="h-8 rounded-full border border-line px-3 font-medium text-ink hover:bg-ink/5 sm:border-0"
            >
              Copies: all spares
            </button>
            <button
              type="button"
              disabled={!values}
              onClick={() =>
                setAll((s, d) => {
                  const v = values?.get(s.shard_id)?.value;
                  return d.offer === "sale" || d.offer === "either" ? (v ? { price: String(v) } : null) : null;
                })
              }
              title="Fill asking prices from each shard's value (for sale offers with sales on record)"
              className="h-8 rounded-full border border-line px-3 font-medium text-ink hover:bg-ink/5 disabled:opacity-50 sm:border-0"
            >
              Prices from values
            </button>
          </div>
        </div>
        {mode === "set" && (
          <p className="mt-3 text-xs text-muted">
            Every shard you own, by set. Offer a set&apos;s shards one by one, or a set you own in full as one
            bundle. <span className="font-medium text-amber-700">Only copy</span> rows would offer the one you have.
          </p>
        )}
      </div>

      <div className="flex-none px-4 sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:px-6">
        {owned.length === 0 ? (
          <p className="py-12 text-center text-muted">
            You haven&apos;t marked any shards as owned yet.
          </p>
        ) : (
          <table className="block w-full text-sm sm:table">
            <thead className="sticky top-0 z-[1] hidden border-b border-line bg-paper text-left text-xs font-medium text-muted sm:table-header-group">
              <tr>
                <th className="py-2 pr-3 pl-1 font-medium">Shard</th>
                <th className="w-16 py-2 pr-3 text-right font-medium">Own</th>
                <th className="w-20 py-2 pr-5 text-right font-medium">Value</th>
                <th className="w-44 py-2 pr-3 font-medium">Offer</th>
                <th className="w-20 py-2 pr-3 font-medium">Copies</th>
                <th className="w-28 py-2 pr-3 font-medium">Asking ($)</th>
              </tr>
            </thead>
            {mode === "shard" ? (
              <tbody className="block divide-y divide-line sm:table-row-group">{visible.map(row)}</tbody>
            ) : (
              groups.map((g) => (
                <tbody key={g.key} className="block divide-y divide-line sm:table-row-group">
                  <tr className="block sm:table-row">
                    <td colSpan={6} className="block pt-6 pb-3 pl-1 sm:table-cell sm:pt-8">
                      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                        <div className="min-w-0">
                          <p className="font-display text-lg font-bold leading-tight">{g.label}</p>
                          <p className="mt-0.5 text-xs text-muted">
                            {g.creator} · you own {g.have} of {g.total}
                            {g.spares === g.total && <span className="font-medium text-emerald-700"> · full spare set</span>}
                            {(() => {
                              const { sum, priced } = askingTotal(g.items);
                              if (!priced) return null;
                              return (
                                <>
                                  {" "}
                                  · asking <span className="font-semibold text-ink tabular-nums">{formatUsd(sum)}</span>
                                  {priced < g.items.length && ` for ${priced} of ${g.items.length}`}
                                </>
                              );
                            })()}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:justify-end">
                          <label className="flex items-center gap-2">
                            <span className="text-xs text-muted">
                              {g.items.length === g.have ? "Each shard" : `These ${g.items.length}`}
                            </span>
                            <select
                              value={commonOffer(g.items)}
                              onChange={(e) => {
                                const offer = e.target.value as Offer | "none";
                                if (offer) setAll(() => ({ offer: offer === "none" ? "" : offer }), g.items);
                              }}
                              aria-label={`Offer every shard in ${g.label}`}
                              className="select-pill h-8 rounded-full border border-line bg-transparent pl-3 text-sm outline-none focus:border-accent"
                            >
                              <option value="" disabled>
                                Mixed
                              </option>
                              <option value="trade">For trade</option>
                              <option value="sale">For sale</option>
                              <option value="either">For sale or trade</option>
                              <option value="none">Not offered</option>
                            </select>
                          </label>
                          {mine && g.have === g.total && bundleControls(g)}
                          {(g.have === g.total || g.items.length > 1) && (
                            <button
                              type="button"
                              onClick={() =>
                                openListing((g.have === g.total ? g.shards : g.items).map((s) => s.shard_id))
                              }
                              className="text-xs font-semibold text-accent hover:underline"
                            >
                              {g.have === g.total ? "List the set on eBay" : `List these ${g.items.length} on eBay`}
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                  {g.items.map(row)}
                </tbody>
              ))
            )}
          </table>
        )}
        {owned.length > 0 && visible.length === 0 && (
          <p className="py-12 text-center text-muted">
            {filtered
              ? "Nothing matches those filters."
              : "No duplicates yet. Switch to By set to offer shards you own."}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sticky bottom-0 mt-auto border-t border-line bg-paper px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:static sm:mt-0 sm:px-6 sm:py-4">
        <p className="text-sm text-muted">
          {offered} {offered === 1 ? "shard" : "shards"} offered
          {setsOffered > 0 && ` · ${setsOffered} ${setsOffered === 1 ? "set" : "sets"}`}
          {changeCount > 0 && (
            <span className="font-medium text-ink">
              {" "}
              · {changeCount} {changeCount === 1 ? "change" : "changes"}
            </span>
          )}
        </p>
        {hidden && offered + setsOffered > 0 && (
          <p className="text-xs text-amber-700">
            Your collection is private: nobody sees these until you make it public on your{" "}
            <Link href="/account/" className="underline">
              account page
            </Link>
            .
          </p>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full px-4 text-sm font-medium text-muted hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || changeCount === 0}
            className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save offers"}
          </button>
        </div>
      </div>
    </form>
  );
}
