"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { unreleased, type CatalogShard } from "@/lib/catalog";
import { collectorHref } from "@/lib/collector";
import {
  answerPing,
  blockPings,
  loadReceived,
  loadSent,
  markSeen,
  withdrawPing,
  type PingStatus,
  type ReceivedPing,
  type SentPing,
} from "@/lib/interest";
import { TabButton } from "../CollectionView";
import { PageBand } from "../PageBand";
import { ShardArt } from "../ShardTile";
import { SafetyTips } from "./SafetyTips";
import { Thumb } from "./TradePicker";

type Tab = "received" | "sent";
const RARITY: Record<string, string> = { C: "Common", R: "Rare", U: "Ultra-Rare" };
const WANT: Record<string, string> = { buy: "to buy", trade: "to trade for" };

const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/**
 * The Interest page: pings about your offers (with the sender's Discord
 * username and what to watch for), and pings you've sent.
 */
export function InterestInbox({ shards }: { shards: CatalogShard[] }) {
  const { ready, user, profile } = useAuth();
  const [tab, setTab] = useState<Tab>("received");
  const [received, setReceived] = useState<ReceivedPing[] | null | undefined>(undefined);
  const [sent, setSent] = useState<SentPing[] | null | undefined>(undefined);

  useEffect(() => {
    const fromHash = () => setTab(window.location.hash === "#sent" ? "sent" : "received");
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([loadReceived(), loadSent()]).then(([r, s]) => {
      if (cancelled) return;
      setReceived(r);
      setSent(s);
      if (r?.some((p) => !p.seen)) void markSeen();
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const byId = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const setById = useMemo(() => {
    const m = new Map<number, CatalogShard[]>();
    for (const s of shards) {
      if (unreleased(s)) continue;
      m.set(s.set_id, [...(m.get(s.set_id) ?? []), s]);
    }
    return m;
  }, [shards]);

  const about = (p: { shard_id: number | null; set_id: number | null; rarity_code: string | null }) => {
    if (p.shard_id != null) {
      const s = byId.get(Number(p.shard_id));
      return { label: s ? `${s.display_name} (${s.item_code})` : "A shard", art: s ? [s] : [] };
    }
    const list = (setById.get(Number(p.set_id)) ?? []).filter((s) => !p.rarity_code || s.rarity_code === p.rarity_code);
    const name = list[0]?.set_name ?? "A set";
    return {
      label: `${name} (${p.rarity_code ? `${RARITY[p.rarity_code] ?? p.rarity_code} set` : "whole set"})`,
      art: list.slice(0, 3),
    };
  };

  const setStatus = (id: number, status: PingStatus) =>
    setReceived((list) => list?.map((p) => (p.id === id ? { ...p, status } : p)));

  return (
    <>
      <PageBand className="py-8 sm:py-12">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">Interest</p>
          <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight sm:text-5xl">Who wants what</h1>
          <p className="mt-3 max-w-2xl text-white/70">
            When a collector is interested in something you offer, it shows up here with their Discord username,
            so you can reach out if you&rsquo;d like to. Shardfolio doesn&rsquo;t carry messages or handle deals.
          </p>
        </div>
      </PageBand>

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {!ready ? null : !user ? (
          <p className="text-sm text-muted">
            <Link href="/signin/" className="font-medium text-accent hover:underline">
              Sign in
            </Link>{" "}
            to see who&rsquo;s interested in your offers.
          </p>
        ) : (
          <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div>
              <div className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5">
                <TabButton active={tab === "received"} onClick={() => setTab("received")} count={received?.length}>
                  About your offers
                </TabButton>
                <TabButton active={tab === "sent"} onClick={() => setTab("sent")} count={sent?.length}>
                  You sent
                </TabButton>
              </div>

              {tab === "received" ? (
                <Received
                  list={received}
                  byId={byId}
                  about={about}
                  takingPings={profile?.accepts_interest !== false}
                  onStatus={async (p, s) => {
                    setStatus(p.id, s);
                    if (!(await answerPing(p.id, s))) setStatus(p.id, p.status);
                  }}
                  onBlock={async (p) => {
                    if (await blockPings(p.username, true)) {
                      setReceived((list) => list?.filter((x) => x.username !== p.username));
                    }
                  }}
                />
              ) : (
                <Sent
                  list={sent}
                  byId={byId}
                  about={about}
                  onWithdraw={async (p) => {
                    if (await withdrawPing(p)) setSent((list) => list?.filter((x) => x.id !== p.id));
                  }}
                />
              )}
            </div>
            <aside className="lg:sticky lg:top-24">
              <SafetyTips />
              <p className="mt-3 text-xs text-muted">
                Turn pings off, or see who you&rsquo;ve blocked, on your{" "}
                <Link href="/account/" className="font-medium text-accent hover:underline">
                  account page
                </Link>
                .
              </p>
            </aside>
          </div>
        )}
      </section>
    </>
  );
}

type About = (p: { shard_id: number | null; set_id: number | null; rarity_code: string | null }) => {
  label: string;
  art: CatalogShard[];
};

function Art({ art }: { art: CatalogShard[] }) {
  return (
    <div className="flex w-16 shrink-0 items-start self-start">
      {art.map((s, i) => (
        <div key={s.shard_id} className="w-12 shrink-0" style={{ marginLeft: i ? "-2rem" : 0, zIndex: i }}>
          <ShardArt shard={s} width={96} />
        </div>
      ))}
    </div>
  );
}

/** The shards a trade ping says the sender would put in. */
function Offering({
  ids,
  byId,
  who,
}: {
  ids: number[] | undefined;
  byId: Map<number, CatalogShard>;
  who: string;
}) {
  const list = (ids ?? []).flatMap((id) => byId.get(Number(id)) ?? []);
  if (!list.length) return null;
  return (
    <div className="mt-3">
      <p className="text-xs text-muted">{who} put in</p>
      <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-2">
        {list.map((s) => (
          <li key={s.shard_id} className="flex items-center gap-2 text-sm">
            <Thumb s={s} />
            <span>
              <span className="block">{s.display_name}</span>
              <span className="block text-xs text-muted">
                {s.rarity} · {s.set_name}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Received({
  list,
  byId,
  about,
  takingPings,
  onStatus,
  onBlock,
}: {
  list: ReceivedPing[] | null | undefined;
  byId: Map<number, CatalogShard>;
  about: About;
  takingPings: boolean;
  onStatus: (p: ReceivedPing, s: PingStatus) => void;
  onBlock: (p: ReceivedPing) => void;
}) {
  const [copied, setCopied] = useState<number | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<number | null>(null);
  if (list === undefined) return <p className="mt-6 text-sm text-muted">Loading…</p>;
  if (list === null) return <p className="mt-6 text-sm text-muted">Pings need a database update first.</p>;
  if (!list.length) {
    return (
      <p className="mt-6 text-sm text-muted">
        {takingPings
          ? "No pings yet. When someone's interested in a shard or set you offer, it shows up here."
          : "You've turned pings off, so collectors can't ping you about your offers."}
      </p>
    );
  }
  return (
    <ul className="mt-6 space-y-3">
      {list.map((p) => {
        const a = about(p);
        const name = p.display_name || (p.username ? `@${p.username}` : "A collector");
        return (
          <li
            key={p.id}
            className={`flex gap-4 rounded-2xl border bg-surface p-4 ${p.seen ? "border-line" : "border-accent"}`}
          >
            <Art art={a.art} />
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                {p.sender_public === false || !p.username ? (
                  <span className="font-semibold">{name}</span>
                ) : (
                  <Link href={collectorHref(p.username)} className="font-semibold hover:text-accent hover:underline">
                    {name}
                  </Link>
                )}{" "}
                would like {WANT[p.want]} <span className="font-semibold">{a.label}</span>
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {when(p.created_at)}
                {!p.seen && " · new"}
              </p>
              <Offering ids={p.offering} byId={byId} who="They'd" />
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">Discord</span>
                <code className="rounded-md bg-paper px-2 py-0.5 font-mono text-sm">{p.discord}</code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(p.discord);
                    setCopied(p.id);
                  }}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  {copied === p.id ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-1 text-xs text-muted">
                Search for this exact username in Discord. Your first message may land in their message
                requests, so mention Shardfolio and the shard.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                {p.status === "open" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onStatus(p, "contacted")}
                      className="h-8 rounded-full bg-ink px-3.5 text-sm font-semibold text-white hover:bg-ink/85"
                    >
                      I&rsquo;ve messaged them
                    </button>
                    <button
                      type="button"
                      onClick={() => onStatus(p, "declined")}
                      className="h-8 rounded-full border border-line px-3.5 text-sm font-medium hover:border-ink/30"
                    >
                      Not this time
                    </button>
                  </>
                ) : (
                  <span className="text-muted">
                    {p.status === "contacted" ? "You messaged them." : "You passed on this one."}{" "}
                    <button
                      type="button"
                      onClick={() => onStatus(p, "open")}
                      className="font-medium text-ink hover:underline"
                    >
                      Undo
                    </button>
                  </span>
                )}
                {!p.username ? null : confirmBlock === p.id ? (
                  <span className="text-xs">
                    Hide all pings from {name} and stop new ones?{" "}
                    <button type="button" onClick={() => onBlock(p)} className="font-semibold text-red-700 hover:underline">
                      Block
                    </button>{" "}
                    <button type="button" onClick={() => setConfirmBlock(null)} className="font-medium hover:underline">
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBlock(p.id)}
                    className="ml-auto text-xs font-medium text-muted hover:text-ink"
                  >
                    Block pings from {name}
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const SENT_STATUS: Record<PingStatus, string> = {
  open: "Waiting to hear back",
  contacted: "They say they've messaged you on Discord. Check your message requests.",
  declined: "They passed on this one.",
};

function Sent({
  list,
  byId,
  about,
  onWithdraw,
}: {
  list: SentPing[] | null | undefined;
  byId: Map<number, CatalogShard>;
  about: About;
  onWithdraw: (p: SentPing) => void;
}) {
  if (list === undefined) return <p className="mt-6 text-sm text-muted">Loading…</p>;
  if (list === null) return <p className="mt-6 text-sm text-muted">Pings need a database update first.</p>;
  if (!list.length) {
    return (
      <p className="mt-6 text-sm text-muted">
        You haven&rsquo;t pinged anyone yet. Press &ldquo;I&rsquo;m interested&rdquo; on an offer in the{" "}
        <Link href="/market/" className="font-medium text-accent hover:underline">
          Marketplace
        </Link>{" "}
        to let the collector know.
      </p>
    );
  }
  return (
    <ul className="mt-6 space-y-3">
      {list.map((p) => {
        const a = about(p);
        return (
          <li key={p.id} className="flex gap-4 rounded-2xl border border-line bg-surface p-4">
            <Art art={a.art} />
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                You&rsquo;d like {WANT[p.want]} <span className="font-semibold">{a.label}</span> from{" "}
                <Link href={collectorHref(p.username)} className="font-semibold hover:text-accent hover:underline">
                  {p.display_name || `@${p.username}`}
                </Link>
              </p>
              <p className="mt-0.5 text-xs text-muted">Sent {when(p.created_at)}</p>
              <Offering ids={p.offering} byId={byId} who="You'd" />
              <p className={`mt-2 text-sm ${p.status === "contacted" ? "font-medium" : "text-muted"}`}>
                {SENT_STATUS[p.status]}
              </p>
              {p.status === "open" && (
                <button
                  type="button"
                  onClick={() => onWithdraw(p)}
                  className="mt-2 text-xs font-medium text-muted hover:text-ink"
                >
                  Take back this ping
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
