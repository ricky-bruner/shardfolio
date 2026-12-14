"use client";

import { useEffect, useMemo, useState } from "react";
import { displateImage } from "@/lib/catalog";
import { useCollection } from "@/lib/collection";
import { loadOwnShards, MAX_OFFERING, type OwnShard } from "@/lib/interest";

/**
 * For a trade ping: search your own collection and pick the shards you'd
 * put in. Shards you've marked for trade come first.
 */
export function TradePicker({ picked, onChange }: { picked: number[]; onChange: (ids: number[]) => void }) {
  const { loaded, holdings } = useCollection();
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

  const forTrade = (id: number) => {
    const o = holdings.get(id)?.offer;
    return o === "trade" || o === "either";
  };
  const byId = useMemo(() => new Map((shards ?? []).map((s) => [s.shard_id, s])), [shards]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (shards ?? [])
    .filter((s) => !picked.includes(s.shard_id))
    .filter((s) =>
      words.length
        ? words.every((w) =>
            `${s.display_name} ${s.item_code} ${s.set_name} ${s.creator} ${s.rarity}`.toLowerCase().includes(w),
          )
        : forTrade(s.shard_id),
    )
    .sort(
      (a, b) =>
        Number(forTrade(b.shard_id)) - Number(forTrade(a.shard_id)) || a.display_name.localeCompare(b.display_name),
    );
  const full = picked.length >= MAX_OFFERING;

  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">What you&rsquo;d put in</p>
        <p className="text-xs text-muted">
          Optional{picked.length > 0 && ` · ${picked.length} of ${MAX_OFFERING}`}
        </p>
      </div>

      {picked.length > 0 && (
        <ul className="mt-2 space-y-1">
          {picked.map((id) => {
            const s = byId.get(id);
            return (
              <li key={id} className="flex items-center gap-2 text-sm">
                {s && <Thumb s={s} />}
                <span className="min-w-0 flex-1 truncate">
                  {s ? s.display_name : "Shard"}
                  {s && <span className="text-muted"> · {s.rarity}</span>}
                </span>
                <button
                  type="button"
                  onClick={() => onChange(picked.filter((x) => x !== id))}
                  className="text-xs font-medium text-muted hover:text-ink"
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {shards === undefined ? (
        <p className="mt-2 text-sm text-muted">Loading your collection…</p>
      ) : shards === null ? (
        <p className="mt-2 text-sm text-muted">Couldn&rsquo;t load your collection. You can still send the ping.</p>
      ) : shards.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          Add shards to your collection to offer them here. You can still send the ping.
        </p>
      ) : full ? (
        <p className="mt-2 text-xs text-muted">That&rsquo;s the most a ping can list. Remove one to add another.</p>
      ) : (
        <>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search your collection: name, set or item code"
            aria-label="Search your collection"
            className="mt-2 h-9 w-full rounded-lg border border-line bg-paper px-3 text-sm outline-none focus:border-ink/40"
          />
          {matches.length > 0 ? (
            <>
              {!words.length && <p className="mt-2 text-xs text-muted">Marked for trade in your collection</p>}
              <ul className="mt-1 max-h-48 overflow-y-auto">
                {matches.slice(0, 30).map((s) => (
                  <li key={s.shard_id}>
                    <button
                      type="button"
                      onClick={() => onChange([...picked, s.shard_id])}
                      className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-sm hover:bg-paper"
                    >
                      <Thumb s={s} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{s.display_name}</span>
                        <span className="block truncate text-xs text-muted">
                          {s.rarity} · {s.set_name}
                          {forTrade(s.shard_id) && " · marked for trade"}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-accent">Add</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            words.length > 0 && <p className="mt-2 text-sm text-muted">No shards in your collection match that.</p>
          )}
        </>
      )}
    </div>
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
