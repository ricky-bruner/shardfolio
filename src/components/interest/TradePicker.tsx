"use client";

import { useEffect, useMemo, useState } from "react";
import { displateImage } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { type Edition, editionImage, editionName, TIER_SHORT } from "@/lib/editions";
import { loadOwnShards, MAX_OFFERING, type Offering, type OwnShard } from "@/lib/interest";
import { useEditionsById, useMyEditions } from "@/lib/myEditions";

/** Something you own that could go into the trade. */
type Item = {
  key: string;
  kind: keyof Offering;
  id: number;
  name: string;
  /** "Rare", or "LE". */
  tag: string;
  from: string;
  search: string;
  /** Marked for trade in your collection. */
  forTrade: boolean;
  thumb: React.ReactNode;
};

/**
 * For a trade ping: search your own collection and pick the shards and
 * Limited Editions you'd put in. Ones you've marked for trade come first.
 */
export function TradePicker({ picked, onChange }: { picked: Offering; onChange: (next: Offering) => void }) {
  const { loaded, holdings } = useCollection();
  const mine = useMyEditions();
  const ownedIds = useMemo(
    () => [...holdings].filter(([, h]) => h.qty_owned > 0).map(([id]) => id),
    [holdings],
  );
  // undefined while loading, null if it failed.
  const [shards, setShards] = useState<OwnShard[] | null | undefined>(undefined);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!loaded) return;
    let live = true;
    loadOwnShards(ownedIds).then((s) => {
      if (live) setShards(s);
    });
    return () => {
      live = false;
    };
  }, [loaded, ownedIds]);

  // Pings can carry editions once the database can hold offers on them.
  const copies = useMemo(() => (mine.canOffer ? mine.copies : []), [mine.canOffer, mine.copies]);
  const { editions, failed } = useEditionsById(useMemo(() => copies.map((c) => c.displate_id), [copies]));

  const tradeable = (offer: string | null | undefined) => offer === "trade" || offer === "either";
  const items: Item[] = [
    ...(shards ?? []).map((s) => ({
      key: `s${s.shard_id}`,
      kind: "shards" as const,
      id: s.shard_id,
      name: s.display_name,
      tag: s.rarity,
      from: s.set_name,
      search: `${s.display_name} ${s.item_code} ${s.set_name} ${s.creator} ${s.rarity}`,
      forTrade: tradeable(holdings.get(s.shard_id)?.offer),
      thumb: <Thumb s={s} />,
    })),
    // Each edition once, however many copies: a ping doesn't say which copy.
    ...[...new Set(copies.map((c) => c.displate_id))].flatMap((id) => {
      const e = editions?.get(id);
      if (!e) return [];
      return {
        key: `e${id}`,
        kind: "editions" as const,
        id,
        name: editionName(e),
        tag: TIER_SHORT[e.tier],
        from: e.maker_name,
        search: `${editionName(e)} ${e.title} ${e.maker_name} ${TIER_SHORT[e.tier]} limited edition`,
        forTrade: mine.copiesOf(id).some((c) => tradeable(c.offer)),
        thumb: <EditionThumb e={e} />,
      };
    }),
  ];
  const byKey = new Map(items.map((i) => [i.key, i]));
  const pickedKeys = [...picked.shards.map((id) => `s${id}`), ...picked.editions.map((id) => `e${id}`)];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = items
    .filter((i) => !pickedKeys.includes(i.key))
    .filter((i) => (words.length ? words.every((w) => i.search.toLowerCase().includes(w)) : i.forTrade))
    .sort((a, b) => Number(b.forTrade) - Number(a.forTrade) || a.name.localeCompare(b.name));
  const full = pickedKeys.length >= MAX_OFFERING;
  const loading = shards === undefined || (copies.length > 0 && !editions && !failed);

  const add = (i: Item) => onChange({ ...picked, [i.kind]: [...picked[i.kind], i.id] });
  const remove = (key: string) =>
    onChange({
      shards: picked.shards.filter((id) => `s${id}` !== key),
      editions: picked.editions.filter((id) => `e${id}` !== key),
    });

  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">What you&rsquo;d put in</p>
        <p className="text-xs text-muted">
          Optional{pickedKeys.length > 0 && ` · ${pickedKeys.length} of ${MAX_OFFERING}`}
        </p>
      </div>

      {pickedKeys.length > 0 && (
        <ul className="mt-2 space-y-1">
          {pickedKeys.map((key) => {
            const i = byKey.get(key);
            return (
              <li key={key} className="flex items-center gap-2 text-sm">
                {i?.thumb}
                <span className="min-w-0 flex-1 truncate">
                  {i ? i.name : key.startsWith("e") ? "Limited Edition" : "Shard"}
                  {i && <span className="text-muted"> · {i.tag}</span>}
                </span>
                <button type="button" onClick={() => remove(key)} className="text-xs font-medium text-muted hover:text-ink">
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {loading ? (
        <p className="mt-2 text-sm text-muted">Loading your collection…</p>
      ) : shards === null && items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Couldn&rsquo;t load your collection. You can still send the ping.</p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          Mark what you own in your collection to offer it here. You can still send the ping.
        </p>
      ) : full ? (
        <p className="mt-2 text-xs text-muted">That&rsquo;s the most a ping can list. Remove one to add another.</p>
      ) : (
        <>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={copies.length ? "Search your shards and Limited Editions" : "Search your collection: name, set or item code"}
            aria-label="Search your collection"
            className="mt-2 h-9 w-full rounded-lg border border-line bg-paper px-3 text-sm outline-none focus:border-ink/40"
          />
          {matches.length > 0 ? (
            <>
              {!words.length && <p className="mt-2 text-xs text-muted">Marked for trade in your collection</p>}
              <ul className="mt-1 max-h-48 overflow-y-auto">
                {matches.slice(0, 30).map((i) => (
                  <li key={i.key}>
                    <button
                      type="button"
                      onClick={() => add(i)}
                      className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-sm hover:bg-paper"
                    >
                      {i.thumb}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{i.name}</span>
                        <span className="block truncate text-xs text-muted">
                          {i.tag} · {i.from}
                          {i.forTrade && " · marked for trade"}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-accent">Add</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            words.length > 0 && <p className="mt-2 text-sm text-muted">Nothing in your collection matches that.</p>
          )}
        </>
      )}
    </div>
  );
}

/** A small thumbnail of an edition, in the same box as a shard's. */
function EditionThumb({ e }: { e: Edition }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={editionImage(e, "small")}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="h-[45px] w-8 shrink-0 object-cover"
    />
  );
}

/** A small thumbnail of a shard's art (plain <img>: the CDN resizes it). */
export function Thumb({ s }: { s: Pick<OwnShard, "display_name" | "image_url" | "image_status"> }) {
  const src = s.image_status === "broken" ? null : displateImage(s.image_url, 64);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="h-[45px] w-8 shrink-0 rounded object-cover"
    />
  ) : (
    <span className="h-[45px] w-8 shrink-0 rounded bg-line" />
  );
}
