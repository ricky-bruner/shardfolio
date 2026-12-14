"use client";

import { useEffect, useState } from "react";
import { RARITY_LABEL, type CatalogShard, type RarityCode } from "@/lib/catalog";
import { formatMoney } from "@/lib/ebay";
import { SyncStatusPanel } from "./SyncStatusPanel";
import {
  addAlias,
  clearListingMatch,
  loadAliases,
  loadLiveCatalog,
  loadReviewListings,
  matchListing,
  removeAlias,
  type Alias,
  type MatchChoice,
  type ReviewListing,
} from "@/lib/admin";

type View = "unmatched" | "matched" | "ignored" | "nicknames";

const FIELD =
  "h-9 w-full min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none focus:border-accent";
const SMALL_BTN = "h-8 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";

const viewOf = (l: ReviewListing): Exclude<View, "nicknames"> =>
  l.decision?.ignored ? "ignored" : l.matched_by ? "matched" : "unmatched";

/** Listings the sync couldn't place, what it did place, and the nicknames it matches on. */
export function EbayReview() {
  const [listings, setListings] = useState<ReviewListing[] | null>(null);
  const [catalog, setCatalog] = useState<CatalogShard[]>([]);
  const [aliases, setAliases] = useState<Alias[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("unmatched");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([loadReviewListings(), loadLiveCatalog(), loadAliases()])
      .then(([l, c, a]) => {
        setListings(l);
        setCatalog(c);
        setAliases(a);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-600">Couldn&apos;t load listings: {error}</p>;
  if (!listings) return <p className="text-muted">Loading listings…</p>;

  const counts = { unmatched: 0, matched: 0, ignored: 0 };
  for (const l of listings) counts[viewOf(l)]++;
  const needle = q.trim().toLowerCase();
  const shown =
    view === "nicknames"
      ? []
      : listings.filter((l) => viewOf(l) === view && (!needle || l.title.toLowerCase().includes(needle)));

  const update = (itemId: string, change: Partial<ReviewListing>) =>
    setListings((list) => list!.map((l) => (l.item_id === itemId ? { ...l, ...change } : l)));
  const decide = async (l: ReviewListing, choice: MatchChoice) => {
    const err = await matchListing(l.item_id, choice);
    if (err) return err;
    update(l.item_id, {
      shard_id: "shard_id" in choice ? choice.shard_id : null,
      set_id: "set_id" in choice ? choice.set_id : null,
      set_rarity: "set_id" in choice ? choice.set_rarity : null,
      lot_shard_ids: "lot" in choice ? choice.lot : null,
      matched_by: "ignore" in choice ? null : "manual",
      decision: { ignored: "ignore" in choice },
    });
    return null;
  };
  const undo = async (l: ReviewListing) => {
    const err = await clearListingMatch(l.item_id);
    if (err) return err;
    update(l.item_id, { shard_id: null, set_id: null, set_rarity: null, lot_shard_ids: null, matched_by: null, decision: null });
    return null;
  };

  return (
    <div>
      <SyncStatusPanel />
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["unmatched", `Unmatched (${counts.unmatched})`],
            ["matched", `Matched (${counts.matched})`],
            ["ignored", `Ignored (${counts.ignored})`],
            ["nicknames", `Nicknames (${aliases.length})`],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => {
              setView(v);
              setSelected(new Set());
            }}
            className={`h-9 rounded-full px-4 text-sm font-semibold ${
              view === v ? "bg-ink text-white" : "border border-line bg-surface hover:border-ink"
            }`}
          >
            {label}
          </button>
        ))}
        {view !== "nicknames" && (
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter titles"
            aria-label="Filter listing titles"
            className="h-9 w-full rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent sm:ml-auto sm:w-72"
          />
        )}
      </div>
      <p className="mt-3 text-sm text-muted">
        {view === "unmatched" && "Listings the sync couldn't place. Match them to a shard or set, or ignore ones that aren't shard listings."}
        {view === "matched" && "What the sync matched, and your own matches. Fix any that are wrong."}
        {view === "ignored" && "Listings you've marked as not shard listings. They stay off the site until they end."}
        {view === "nicknames" && "Names sellers use for a design. The sync matches titles on these as well as the real names."}{" "}
        {view !== "nicknames" && "Your decisions stick: the sync keeps them on every run."}
      </p>

      {view === "nicknames" ? (
        <Nicknames catalog={catalog} aliases={aliases} setAliases={setAliases} />
      ) : (
        <>
          {view === "unmatched" && shown.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.size > 0 && selected.size === shown.length}
                  onChange={(e) => setSelected(e.target.checked ? new Set(shown.map((l) => l.item_id)) : new Set())}
                />
                Select all {shown.length}
              </label>
              <button
                type="button"
                disabled={selected.size === 0 || busy}
                onClick={async () => {
                  setBusy(true);
                  for (const l of shown.filter((x) => selected.has(x.item_id))) {
                    const err = await decide(l, { ignore: true });
                    if (err) {
                      alert(`Stopped: ${err}`);
                      break;
                    }
                  }
                  setSelected(new Set());
                  setBusy(false);
                }}
                className={SMALL_BTN}
              >
                {busy ? "Ignoring…" : `Ignore selected (${selected.size})`}
              </button>
            </div>
          )}
          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface">
            {shown.map((l) => (
              <ListingRow
                key={l.item_id}
                listing={l}
                catalog={catalog}
                selectable={view === "unmatched"}
                selected={selected.has(l.item_id)}
                onSelect={(on) =>
                  setSelected((s) => {
                    const n = new Set(s);
                    if (on) n.add(l.item_id);
                    else n.delete(l.item_id);
                    return n;
                  })
                }
                decide={(c) => decide(l, c)}
                undo={() => undo(l)}
                onAlias={(a) => setAliases((list) => [...list, a])}
              />
            ))}
            {shown.length === 0 && <li className="px-4 py-10 text-center text-muted">Nothing here.</li>}
          </ul>
        </>
      )}
    </div>
  );
}

function ListingRow({
  listing: l,
  catalog,
  selectable,
  selected,
  onSelect,
  decide,
  undo,
  onAlias,
}: {
  listing: ReviewListing;
  catalog: CatalogShard[];
  selectable: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  decide: (c: MatchChoice) => Promise<string | null>;
  undo: () => Promise<string | null>;
  onAlias: (a: Alias) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** After matching to a shard: offer to save the seller's wording as a nickname. */
  const [nicknameFor, setNicknameFor] = useState<CatalogShard | null>(null);

  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const err = await fn();
    setBusy(false);
    if (err) setError(err);
    return !err;
  };

  const shard = l.shard_id ? catalog.find((s) => s.shard_id === l.shard_id) : null;
  const set = l.set_id ? catalog.find((s) => s.set_id === l.set_id) : null;
  const lot = (l.lot_shard_ids ?? []).map((id) => catalog.find((s) => s.shard_id === id)).filter((s) => !!s);
  const how = { code: "by item code", name: "by name", set: "as a set", manual: "by you" }[l.matched_by ?? "manual"];

  return (
    <li className="px-4 py-3">
      <div className="flex gap-3">
        {selectable && (
          <input
            type="checkbox"
            checked={selected}
            onChange={(e) => onSelect(e.target.checked)}
            aria-label={`Select ${l.title}`}
            className="mt-1 shrink-0"
          />
        )}
        <div className="w-12 shrink-0">
          {l.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.image_url} alt="" referrerPolicy="no-referrer" className="aspect-square w-12 rounded-md object-cover" />
          ) : (
            <div className="aspect-square w-12 rounded-md bg-line" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <a href={l.url} target="_blank" rel="noreferrer" className="font-medium hover:text-accent hover:underline">
            {l.title} ↗
          </a>
          <p className="mt-0.5 text-xs text-muted">
            {formatMoney(l.price, l.currency)}
            {l.country && ` · ${l.country}`}
            {shard && (
              <>
                {" "}
                · <span className="font-medium text-ink">{shard.creator} · {shard.display_name}</span> ({RARITY_LABEL[shard.rarity_code]},{" "}
                {shard.item_code}) {how}
              </>
            )}
            {!shard && set && (
              <>
                {" "}
                · <span className="font-medium text-ink">{set.creator} · {set.set_name}</span>,{" "}
                {l.set_rarity ? `whole ${RARITY_LABEL[l.set_rarity]} set` : "whole set"} {how}
              </>
            )}
            {lot.length > 0 && (
              <>
                {" "}
                · lot of {lot.length} {how}:{" "}
                <span className="font-medium text-ink">
                  {lot.map((s) => `${s.display_name} (${RARITY_LABEL[s.rarity_code]})`).join(", ")}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start justify-end gap-1.5">
          <button type="button" disabled={busy} onClick={() => setPicking((p) => !p)} className={SMALL_BTN}>
            {l.matched_by ? "Change" : "Match"}
          </button>
          {!l.decision?.ignored && (
            <button type="button" disabled={busy} onClick={() => run(() => decide({ ignore: true }))} className={SMALL_BTN}>
              Ignore
            </button>
          )}
          {l.decision && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(undo)}
              title="Forget your decision; the next sync matches it on its own"
              className={SMALL_BTN}
            >
              Undo
            </button>
          )}
        </div>
      </div>

      {picking && (
        <div className="mt-3 sm:pl-[4.25rem]">
          <MatchPicker
            catalog={catalog}
            onPick={async (choice, picked) => {
              if (await run(() => decide(choice))) {
                setPicking(false);
                if ("shard_id" in choice && picked) setNicknameFor(picked);
              }
            }}
          />
        </div>
      )}
      {nicknameFor && (
        <div className="mt-3 sm:pl-[4.25rem]">
          <NicknamePrompt shard={nicknameFor} onDone={() => setNicknameFor(null)} onAdded={onAlias} />
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-600 sm:pl-[4.25rem]">{error}</p>}
    </li>
  );
}

type Option =
  | { kind: "shard"; key: string; label: string; detail: string; shard: CatalogShard }
  | { kind: "set"; key: string; label: string; detail: string; set_id: number; rarity: RarityCode | null };

/** Search the catalog for a shard, a whole set (any finish or one rarity), or
 *  pick several shards for a lot. */
function MatchPicker({
  catalog,
  onPick,
}: {
  catalog: CatalogShard[];
  onPick: (choice: MatchChoice, shard?: CatalogShard) => void;
}) {
  const [q, setQ] = useState("");
  /** Several-shards mode: the shards picked so far. */
  const [lot, setLot] = useState<CatalogShard[] | null>(null);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const options: Option[] = [];
  if (words.length) {
    const hit = (text: string) => words.every((w) => text.toLowerCase().includes(w));
    for (const s of catalog) {
      if (hit(`${s.creator} ${s.set_name} ${s.display_name} ${s.design_name} ${s.item_code} ${s.rarity}`)) {
        options.push({
          kind: "shard",
          key: `s${s.shard_id}`,
          label: `${s.creator} · ${s.display_name}`,
          detail: `${RARITY_LABEL[s.rarity_code]} · ${s.item_code}`,
          shard: s,
        });
      }
    }
    const sets = new Map<number, CatalogShard[]>();
    for (const s of lot ? [] : catalog) sets.set(s.set_id, [...(sets.get(s.set_id) ?? []), s]);
    for (const [id, shards] of sets) {
      const s = shards[0];
      if (!hit(`${s.creator} ${s.set_name} set`)) continue;
      const rarities = [...new Set(shards.map((x) => x.rarity_code))];
      options.push({ kind: "set", key: `t${id}`, label: `${s.creator} · ${s.set_name}`, detail: "Whole set, any finish", set_id: id, rarity: null });
      if (rarities.length > 1) {
        for (const r of rarities) {
          options.push({
            kind: "set",
            key: `t${id}${r}`,
            label: `${s.creator} · ${s.set_name}`,
            detail: `Whole ${RARITY_LABEL[r]} set`,
            set_id: id,
            rarity: r,
          });
        }
      }
    }
  }

  return (
    <div className="rounded-xl border border-line bg-paper/70 p-3">
      <div className="flex gap-2">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={lot ? "Search shards to add to the lot" : "Search shards or sets: brand, name or item code"}
          aria-label="Search the catalog to match this listing"
          className={FIELD}
        />
        <button
          type="button"
          aria-pressed={lot !== null}
          onClick={() => setLot(lot ? null : [])}
          title="A listing selling several named shards together"
          className={`h-9 shrink-0 rounded-full border px-3 text-xs font-semibold ${lot ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink"}`}
        >
          Several shards
        </button>
      </div>
      {lot && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
          {lot.length === 0 && <span className="text-muted">Search and click each shard in the listing.</span>}
          {lot.map((s) => (
            <span key={s.shard_id} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface py-0.5 pr-1 pl-2.5">
              {s.display_name} · {RARITY_LABEL[s.rarity_code]}
              <button
                type="button"
                onClick={() => setLot(lot.filter((x) => x.shard_id !== s.shard_id))}
                aria-label={`Take ${s.display_name} out of the lot`}
                className="grid h-5 w-5 place-items-center rounded-full text-muted hover:bg-line hover:text-red-600"
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            disabled={lot.length < 2}
            onClick={() => onPick({ lot: lot.map((s) => s.shard_id) })}
            className={`${SMALL_BTN} ml-auto`}
          >
            Save lot{lot.length >= 2 ? ` of ${lot.length}` : ""}
          </button>
        </div>
      )}
      {options.length > 0 && (
        <ul className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface">
          {options.slice(0, 40).map((o) => (
            <li key={o.key}>
              <button
                type="button"
                onClick={() => {
                  if (o.kind === "shard" && lot) {
                    if (!lot.some((x) => x.shard_id === o.shard.shard_id)) setLot([...lot, o.shard]);
                    setQ("");
                  } else if (o.kind === "shard") onPick({ shard_id: o.shard.shard_id }, o.shard);
                  else onPick({ set_id: o.set_id, set_rarity: o.rarity });
                }}
                className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-paper"
              >
                <span className="truncate font-medium">{o.label}</span>
                <span className="shrink-0 text-xs text-muted">{o.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {words.length > 0 && options.length === 0 && <p className="mt-2 text-sm text-muted">No shards or sets match.</p>}
    </div>
  );
}

/** "Sellers call it…": save the words from the title the matcher missed. */
function NicknamePrompt({
  shard,
  onDone,
  onAdded,
}: {
  shard: CatalogShard;
  onDone: () => void;
  onAdded: (a: Alias) => void;
}) {
  const [alias, setAlias] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (alias.trim().length < 2) return;
        const res = await addAlias(shard.design_id, alias);
        if ("error" in res) setError(res.error);
        else {
          onAdded(res);
          onDone();
        }
      }}
      className="flex flex-wrap items-center gap-2 rounded-xl bg-accent-soft/40 p-3 text-sm"
    >
      <span>
        Matched. Do sellers call <span className="font-semibold">{shard.display_name}</span> something else? Add it so
        the sync finds it next time:
      </span>
      <input
        value={alias}
        onChange={(e) => setAlias(e.target.value)}
        placeholder="Nickname"
        aria-label={`Nickname for ${shard.display_name}`}
        className={`${FIELD} w-48`}
      />
      <button type="submit" disabled={alias.trim().length < 2} className={SMALL_BTN}>
        Add nickname
      </button>
      <button type="button" onClick={onDone} className="text-xs font-medium text-muted hover:text-ink">
        No thanks
      </button>
      {error && <span className="w-full text-red-600">{error}</span>}
    </form>
  );
}

function Nicknames({
  catalog,
  aliases,
  setAliases,
}: {
  catalog: CatalogShard[];
  aliases: Alias[];
  setAliases: (fn: (a: Alias[]) => Alias[]) => void;
}) {
  const [q, setQ] = useState("");
  const [design, setDesign] = useState<number | "">("");
  const [alias, setAlias] = useState("");
  const [error, setError] = useState<string | null>(null);

  // One entry per design, named as the site shows it.
  const designs = new Map<number, { id: number; label: string; set: string }>();
  for (const s of catalog) {
    if (!designs.has(s.design_id)) {
      designs.set(s.design_id, { id: s.design_id, label: `${s.creator} · ${s.display_name}`, set: s.set_name });
    }
  }
  const sortedDesigns = [...designs.values()].sort((a, b) => a.label.localeCompare(b.label));
  const needle = q.trim().toLowerCase();
  const byDesign = new Map<number, Alias[]>();
  for (const a of aliases) byDesign.set(a.design_id, [...(byDesign.get(a.design_id) ?? []), a]);
  const groups = [...byDesign]
    .map(([id, list]) => ({ d: designs.get(id), list }))
    .filter(
      (g) =>
        !needle ||
        g.d?.label.toLowerCase().includes(needle) ||
        g.list.some((a) => a.alias.toLowerCase().includes(needle)),
    )
    .sort((a, b) => (a.d?.label ?? "").localeCompare(b.d?.label ?? ""));

  return (
    <div className="mt-4 space-y-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!design || alias.trim().length < 2) return;
          setError(null);
          const res = await addAlias(design, alias);
          if ("error" in res) setError(res.error);
          else {
            setAliases((list) => [...list, res]);
            setAlias("");
          }
        }}
        className="grid gap-2 rounded-2xl border border-line bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto]"
      >
        <select
          value={design}
          onChange={(e) => setDesign(e.target.value ? Number(e.target.value) : "")}
          aria-label="Design"
          className={`${FIELD} select-pill pr-7`}
        >
          <option value="">Pick a design…</option>
          {sortedDesigns.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label} ({d.set})
            </option>
          ))}
        </select>
        <input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="Nickname" aria-label="Nickname" className={FIELD} />
        <button
          type="submit"
          disabled={!design || alias.trim().length < 2}
          className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
        >
          Add nickname
        </button>
        {error && <p className="text-sm text-red-600 sm:col-span-3">{error}</p>}
      </form>

      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Filter designs or nicknames"
        aria-label="Filter nicknames"
        className="h-9 w-full rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-accent sm:w-72"
      />

      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {groups.map(({ d, list }) => (
          <li key={list[0].design_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <span className="min-w-0 font-medium">
              {d?.label ?? `Design ${list[0].design_id}`}
              {d && <span className="ml-2 text-xs font-normal text-muted">{d.set}</span>}
            </span>
            <span className="flex flex-wrap gap-1.5">
              {list.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 rounded-full border border-line bg-paper py-0.5 pr-1 pl-2.5 text-sm">
                  {a.alias}
                  <button
                    type="button"
                    onClick={async () => {
                      const err = await removeAlias(a.id);
                      if (err) setError(err);
                      else setAliases((all) => all.filter((x) => x.id !== a.id));
                    }}
                    aria-label={`Remove nickname ${a.alias}`}
                    className="grid h-5 w-5 place-items-center rounded-full text-muted hover:bg-line hover:text-red-600"
                  >
                    ×
                  </button>
                </span>
              ))}
            </span>
          </li>
        ))}
        {groups.length === 0 && <li className="px-4 py-10 text-center text-muted">No nicknames match.</li>}
      </ul>
    </div>
  );
}
