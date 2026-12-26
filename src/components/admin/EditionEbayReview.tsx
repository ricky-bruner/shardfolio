"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/ebay";
import {
  addEditionAlias,
  clearEditionMatch,
  type EditionAlias,
  type EditionReviewListing,
  loadEditionReview,
  matchEditionListing,
  removeEditionAlias,
} from "@/lib/editionListings";
import { type Edition, editionName, getEditions } from "@/lib/editions";
import { EbayReview } from "./EbayReview";
import { SyncStatusPanel } from "./SyncStatusPanel";

type View = "unmatched" | "matched" | "ignored" | "nicknames";

const FIELD = "h-9 w-full min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none focus:border-accent";
const SMALL_BTN = "h-8 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";
const pill = (on: boolean) =>
  `h-9 rounded-full px-4 text-sm font-semibold ${on ? "bg-ink text-white" : "border border-line bg-surface hover:border-ink"}`;

const viewOf = (l: EditionReviewListing): Exclude<View, "nicknames"> =>
  l.displate_id !== null ? "matched" : l.decided ? "ignored" : "unmatched";
const label = (e: Edition) => `${e.maker_name} · ${editionName(e)} (${e.run_size.toLocaleString("en-US")} made)`;

/** The admin page's eBay tab: how the sync is doing, then its matches for shards or for Limited Editions. */
export function EbayAdmin() {
  const [side, setSide] = useState<"shards" | "editions">("shards");
  return (
    <div>
      <SyncStatusPanel />
      <div className="mb-5 flex gap-6 border-b border-line" role="group" aria-label="Which listings to check">
        {(
          [
            ["shards", "Shards"],
            ["editions", "Limited Editions"],
          ] as const
        ).map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={side === value}
            onClick={() => setSide(value)}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${side === value ? "border-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {text}
          </button>
        ))}
      </div>
      {side === "shards" ? <EbayReview /> : <EditionEbayReview />}
    </div>
  );
}

function EditionEbayReview() {
  const [data, setData] = useState<{ listings: EditionReviewListing[]; aliases: EditionAlias[]; editions: Edition[] } | null | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("unmatched");
  const [q, setQ] = useState("");

  useEffect(() => {
    Promise.all([loadEditionReview(), getEditions()])
      .then(([review, editions]) => setData(review && { ...review, editions }))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-600">Couldn&apos;t load listings: {error}</p>;
  if (data === undefined) return <p className="text-muted">Loading listings…</p>;
  if (data === null) return <p className="text-muted">Limited Edition listings need a database update first.</p>;

  const counts = { unmatched: 0, matched: 0, ignored: 0 };
  for (const l of data.listings) counts[viewOf(l)]++;
  const byId = new Map(data.editions.map((e) => [e.displate_id, e]));
  const needle = q.trim().toLowerCase();
  const shown = data.listings.filter((l) => viewOf(l) === view && l.title.toLowerCase().includes(needle));

  const change = (itemId: string, next: Partial<EditionReviewListing>) =>
    setData((d) => d && { ...d, listings: d.listings.map((l) => (l.item_id === itemId ? { ...l, ...next } : l)) });
  const setAliases = (fn: (list: EditionAlias[]) => EditionAlias[]) => setData((d) => d && { ...d, aliases: fn(d.aliases) });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["unmatched", `Unmatched (${counts.unmatched})`],
            ["matched", `Matched (${counts.matched})`],
            ["ignored", `Ignored (${counts.ignored})`],
            ["nicknames", `Nicknames (${data.aliases.length})`],
          ] as const
        ).map(([v, text]) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={pill(view === v)}>
            {text}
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
        {
          {
            unmatched: "Listings the sync couldn't place. Only admins see these. Lots can't be matched, so ignore them.",
            matched: "What the sync matched by name, and your own matches. Fix any that are wrong.",
            ignored: "Listings you've marked as not one Limited Edition. They stay off the site until they end.",
            nicknames: "Names sellers use that aren't the edition's own. The sync matches on these too, from its next run.",
          }[view]
        }
      </p>

      {view === "nicknames" ? (
        <Nicknames editions={data.editions} aliases={data.aliases} setAliases={setAliases} />
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface">
          {shown.map((l) => (
            <ListingRow
              key={l.item_id}
              listing={l}
              edition={l.displate_id === null ? undefined : byId.get(l.displate_id)}
              editions={data.editions}
              onChange={(next) => change(l.item_id, next)}
            />
          ))}
          {shown.length === 0 && <li className="px-4 py-10 text-center text-muted">Nothing here.</li>}
        </ul>
      )}
    </div>
  );
}

function ListingRow({
  listing: l,
  edition,
  editions,
  onChange,
}: {
  listing: EditionReviewListing;
  edition: Edition | undefined;
  editions: Edition[];
  onChange: (next: Partial<EditionReviewListing>) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (save: () => Promise<string | null>, next: Partial<EditionReviewListing>) => {
    setBusy(true);
    const err = await save();
    setBusy(false);
    setError(err);
    if (err) return;
    setPicking(false);
    onChange(next);
  };
  const decide = (id: number | null) =>
    run(() => matchEditionListing(l.item_id, id), { displate_id: id, matched_by: id === null ? null : "manual", decided: true });

  return (
    <li className="px-4 py-3">
      <div className="flex gap-3">
        {l.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={l.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-12 shrink-0 rounded-md object-cover" />
        ) : (
          <span className="size-12 shrink-0 rounded-md bg-line" />
        )}
        <div className="min-w-0 flex-1">
          <a href={l.url} target="_blank" rel="noreferrer" className="font-medium hover:text-accent hover:underline">
            {l.title} ↗
          </a>
          <p className="mt-0.5 text-xs text-muted">
            {formatMoney(l.price, l.currency)}
            {l.country && ` · ${l.country}`}
            {l.displate_id !== null && (
              <>
                {" "}
                · <span className="font-medium text-ink">{edition ? label(edition) : `Edition ${l.displate_id}`}</span>{" "}
                {l.matched_by === "manual" ? "by you" : "by name"}
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start justify-end gap-1.5">
          <button type="button" disabled={busy} onClick={() => setPicking(!picking)} className={SMALL_BTN}>
            {l.displate_id !== null ? "Change" : "Match"}
          </button>
          {!(l.decided && l.displate_id === null) && (
            <button type="button" disabled={busy} onClick={() => decide(null)} className={SMALL_BTN}>
              Ignore
            </button>
          )}
          {l.decided && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => clearEditionMatch(l.item_id), { displate_id: null, matched_by: null, decided: false })}
              title="Forget your decision; the next sync matches it on its own"
              className={SMALL_BTN}
            >
              Undo
            </button>
          )}
        </div>
      </div>
      {picking && (
        <div className="mt-3 sm:pl-[3.75rem]">
          <EditionPicker editions={editions} onPick={(e) => decide(e.displate_id)} />
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-600 sm:pl-[3.75rem]">{error}</p>}
    </li>
  );
}

/** Find an edition by brand, name or run. */
function EditionPicker({ editions, onPick }: { editions: Edition[]; onPick: (e: Edition) => void }) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? editions.filter((e) => words.every((w) => `${e.title} ${label(e)}`.toLowerCase().includes(w))).slice(0, 40)
    : [];
  return (
    <div className="rounded-xl border border-line bg-paper/70 p-3">
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search editions by brand or name"
        aria-label="Search Limited Editions"
        className={FIELD}
      />
      {hits.length > 0 && (
        <ul className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface">
          {hits.map((e) => (
            <li key={e.displate_id}>
              <button type="button" onClick={() => onPick(e)} className="w-full truncate px-3 py-2 text-left text-sm hover:bg-paper">
                {label(e)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {words.length > 0 && hits.length === 0 && <p className="mt-2 text-sm text-muted">No editions match.</p>}
    </div>
  );
}

function Nicknames({
  editions,
  aliases,
  setAliases,
}: {
  editions: Edition[];
  aliases: EditionAlias[];
  setAliases: (fn: (list: EditionAlias[]) => EditionAlias[]) => void;
}) {
  const [picked, setPicked] = useState<Edition | null>(null);
  const [alias, setAlias] = useState("");
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(editions.map((e) => [e.displate_id, e]));
  return (
    <div className="mt-4 space-y-4">
      {picked ? (
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            const res = await addEditionAlias(picked.displate_id, alias);
            if ("error" in res) return setError(res.error);
            setAliases((list) => [...list, res]);
            setPicked(null);
            setAlias("");
            setError(null);
          }}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-sm"
        >
          <span className="font-medium">{label(picked)}</span>
          <input
            autoFocus
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            maxLength={80}
            placeholder="Nickname"
            aria-label={`Nickname for ${editionName(picked)}`}
            className={`${FIELD} sm:w-56`}
          />
          <button type="submit" disabled={alias.trim().length < 3} className={SMALL_BTN}>
            Add nickname
          </button>
          <button type="button" onClick={() => setPicked(null)} className="text-xs font-medium text-muted hover:text-ink">
            Cancel
          </button>
        </form>
      ) : (
        <EditionPicker editions={editions} onPick={setPicked} />
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
        {aliases.map((a) => {
          const e = byId.get(a.displate_id);
          return (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="font-medium">{a.alias}</span>
                <span className="text-muted"> for {e ? label(e) : `edition ${a.displate_id}`}</span>
              </span>
              <button
                type="button"
                onClick={async () => {
                  const err = await removeEditionAlias(a.id);
                  setError(err);
                  if (!err) setAliases((list) => list.filter((x) => x.id !== a.id));
                }}
                className={SMALL_BTN}
              >
                Remove
              </button>
            </li>
          );
        })}
        {aliases.length === 0 && <li className="px-4 py-10 text-center text-muted">No nicknames yet.</li>}
      </ul>
    </div>
  );
}
