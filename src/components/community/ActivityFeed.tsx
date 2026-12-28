"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ShardArt } from "@/components/ShardTile";
import { Avatar } from "@/components/UserMenu";
import { ACHIEVEMENT_BY_CODE } from "@/lib/achievements";
import { type ActivityItem, loadActivity } from "@/lib/activity";
import { useFollowing } from "@/lib/follows";
import type { CatalogShard } from "@/lib/catalog";
import { collectorHref } from "@/lib/collector";
import { type Edition, editionImage, editionName, editionPath, TIER_LABEL } from "@/lib/editions";
import { timeAgo } from "@/lib/ideas";
import { useEditionsById } from "@/lib/myEditions";

const PAGE = 12;
const THUMBS = 5;

/**
 * What's been happening lately: shards and Limited Editions added, sets completed, collectors
 * joining and set ideas published, newest first.
 */
export function ActivityFeed({ shardsById }: { shardsById: Map<number, CatalogShard> }) {
  const follows = useFollowing();
  const [scope, setScope] = useState<"everyone" | "following">("everyone");
  const following = scope === "following" && follows.signedIn;
  // Who to ask for: everyone, or (once they've loaded) the people you follow.
  const key = following ? (follows.loaded ? [...follows.usernames].sort().join(",") : null) : "*";
  const [loaded, setLoaded] = useState<{ key: string; items: ActivityItem[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    loadActivity(key === "*" ? undefined : key ? key.split(",") : [])
      .then((a) => !cancelled && setLoaded({ key, items: a }))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [key]);

  const items = loaded && loaded.key === key ? loaded.items : null;

  const editionIds = useMemo(
    () => (items ?? []).slice(0, shown).flatMap((i) => (i.kind === "edition" ? i.editionIds.slice(0, THUMBS) : [])),
    [items, shown],
  );
  const { editions } = useEditionsById(editionIds);

  const setsById = useMemo(() => {
    const m = new Map<number, { name: string; slug: string }>();
    for (const s of shardsById.values()) m.set(s.set_id, { name: s.set_name, slug: s.set_slug });
    return m;
  }, [shardsById]);

  return (
    <aside className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="font-display text-lg font-bold tracking-tight whitespace-nowrap">Recent activity</h2>
        {follows.signedIn && (
          <div role="group" aria-label="Whose activity" className="flex gap-0.5 rounded-full bg-ink/5 p-0.5 text-xs font-semibold">
            {(["everyone", "following"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={scope === v}
                onClick={() => {
                  setScope(v);
                  setShown(PAGE);
                }}
                className={`rounded-full px-2.5 py-1 ${scope === v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                {v === "everyone" ? "Everyone" : "Following"}
              </button>
            ))}
          </div>
        )}
      </div>
      {failed && <p className="mt-4 text-sm text-muted">Couldn&apos;t load recent activity.</p>}
      {!failed && !items && <p className="mt-4 text-sm text-muted">Loading…</p>}
      {items && items.length === 0 && (
        <p className="mt-4 text-sm text-muted">
          {following
            ? follows.usernames.size === 0
              ? "Follow collectors to see what they add, complete and publish here."
              : "Nothing lately from the collectors you follow."
            : "Nothing yet. Activity from public collections shows up here."}
        </p>
      )}
      {items && items.length > 0 && (
        <>
          <ol className="mt-4 space-y-4">
            {items.slice(0, shown).map((item, i) => (
              <li key={`${item.kind}-${item.username}-${item.at}-${i}`} className="flex gap-3">
                <Avatar name={item.name.replace(/^@/, "")} size={32} />
                <div className="min-w-0 flex-1 text-sm leading-snug">
                  <Line item={item} shardsById={shardsById} setsById={setsById} editions={editions} />
                  <p className="mt-0.5 text-xs text-muted">{timeAgo(item.at)}</p>
                </div>
              </li>
            ))}
          </ol>
          {shown < items.length && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="mt-5 h-9 w-full rounded-full border border-line text-sm font-semibold hover:border-ink/30"
            >
              Show more
            </button>
          )}
        </>
      )}
    </aside>
  );
}

function Line({
  item,
  shardsById,
  setsById,
  editions,
}: {
  item: ActivityItem;
  shardsById: Map<number, CatalogShard>;
  setsById: Map<number, { name: string; slug: string }>;
  editions: Map<number, Edition> | null;
}) {
  const who = (
    <Link href={collectorHref(item.username)} className="font-semibold hover:text-accent">
      {item.name}
    </Link>
  );
  const strong = "font-semibold hover:text-accent";

  switch (item.kind) {
    case "added": {
      const shards = item.shardIds.map((id) => shardsById.get(id)).filter((s): s is CatalogShard => !!s);
      if (!shards.length) return <p>{who} added to their collection</p>;
      const one = shards.length === 1 ? shards[0] : null;
      return (
        <>
          <p>
            {who} added{" "}
            {one ? (
              <Link href={`/sets/${one.set_slug}/#${one.item_code}`} className={strong}>
                {one.display_name}
              </Link>
            ) : (
              `${shards.length} shards`
            )}
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            {shards.slice(0, THUMBS).map((s) => (
              <Link key={s.shard_id} href={`/sets/${s.set_slug}/#${s.item_code}`} className="w-9 shrink-0" title={s.display_name}>
                <ShardArt shard={s} width={80} />
              </Link>
            ))}
            {shards.length > THUMBS && (
              <span className="text-xs font-semibold text-muted">+{shards.length - THUMBS}</span>
            )}
          </div>
        </>
      );
    }
    case "edition": {
      const n = item.editionIds.length;
      const art = item.editionIds.slice(0, THUMBS).flatMap((id) => editions?.get(id) ?? []);
      const one = n === 1 ? art[0] : null;
      return (
        <>
          <p>
            {who} added{" "}
            {one ? (
              <>
                the {TIER_LABEL[one.tier]}{" "}
                <Link href={editionPath(one.displate_id)} className={strong}>
                  {editionName(one)}
                </Link>
              </>
            ) : n === 1 ? (
              "a Limited Edition"
            ) : (
              `${n} Limited Editions`
            )}
          </p>
          {art.length > 0 && (
            <div className="mt-2 flex items-center gap-1.5">
              {art.map((e) => (
                <Link key={e.displate_id} href={editionPath(e.displate_id)} className="w-9 shrink-0" title={editionName(e)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={editionImage(e, "small")} alt={editionName(e)} loading="lazy" className="aspect-[5/7] w-full object-cover" />
                </Link>
              ))}
              {n > THUMBS && <span className="text-xs font-semibold text-muted">+{n - THUMBS}</span>}
            </div>
          )}
        </>
      );
    }
    case "completed": {
      const set = setsById.get(item.setId);
      return (
        <p>
          {who} completed{" "}
          {set ? (
            <Link href={`/sets/${set.slug}/`} className={strong}>
              {set.name}
            </Link>
          ) : (
            "a set"
          )}
        </p>
      );
    }
    case "joined":
      return <p>{who} joined Shardfolio</p>;
    case "achievement": {
      // Codes the site no longer knows (renamed or dropped) are skipped.
      const names = item.codes.map((c) => ACHIEVEMENT_BY_CODE.get(c)?.name).filter((x): x is string => !!x);
      if (!names.length) return <p>{who} earned an achievement</p>;
      return (
        <p>
          {who} earned{" "}
          <Link href={`${collectorHref(item.username)}#achievements`} className={strong}>
            {listNames(names)}
          </Link>
        </p>
      );
    }
    case "idea":
      return (
        <p>
          {who} published a set idea:{" "}
          <Link href={`/ideas/view/?id=${item.ideaId}`} className={strong}>
            {item.title}
          </Link>
        </p>
      );
  }
}

/** "A", "A and B", "A, B and C", or "A, B and 3 more". */
function listNames(names: string[]) {
  if (names.length === 1) return names[0];
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}
