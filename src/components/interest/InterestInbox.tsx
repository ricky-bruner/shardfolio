"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { unreleased, type CatalogShard } from "@/lib/catalog";
import { collectorHref } from "@/lib/collector";
import { type Edition, editionImage, editionName, editionPath, TIER_SHORT } from "@/lib/editions";
import { copySummary, useEditionsById, useMyEditions } from "@/lib/myEditions";
import { platePath } from "@/lib/plates";
import {
  answerPing,
  loadNotices,
  loadWarnings,
  markNoticesSeen,
  markWarningsSeen,
  blockPings,
  loadReceived,
  loadSent,
  markAnswersSeen,
  markSeen,
  withdrawPing,
  type InterestWarning,
  type Notice,
  type PingStatus,
  type ReceivedPing,
  type SentPing,
} from "@/lib/interest";
import { TabButton } from "../CollectionView";
import { PageBand } from "../PageBand";
import { MarketArtButton } from "../market/ShardMarket";
import { ShardArt } from "../ShardTile";
import { ReportDialog } from "./ReportDialog";
import { SafetyTips } from "./SafetyTips";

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
  const [warnings, setWarnings] = useState<InterestWarning[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [reporting, setReporting] = useState<{ username: string; pingId: number | null; about?: string } | null>(null);

  useEffect(() => {
    const fromHash = () => setTab(window.location.hash === "#sent" ? "sent" : "received");
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([loadReceived(), loadSent(), loadWarnings(), loadNotices()]).then(([r, s, w, n]) => {
      if (cancelled) return;
      setNotices(n);
      if (n.some((x) => !x.seen)) void markNoticesSeen();
      setReceived(r);
      setSent(s);
      setWarnings(w);
      if (w.some((x) => !x.seen)) void markWarningsSeen();
      if (r?.some((p) => !p.seen)) void markSeen();
      // Only answers to your pings are new: open the Sent tab.
      else if (s?.some((p) => p.news) && !window.location.hash) setTab("sent");
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Seeing the Sent tab clears its "messaged you" notices (rows keep their "new" mark until reload).
  const answersMarked = useRef(false);
  useEffect(() => {
    if (tab !== "sent" || answersMarked.current || !sent?.some((p) => p.news)) return;
    answersMarked.current = true;
    void markAnswersSeen();
  }, [tab, sent]);
  const newAnswers = sent?.filter((p) => p.news).length ?? 0;

  const byId = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);
  const setById = useMemo(() => {
    const m = new Map<number, CatalogShard[]>();
    for (const s of shards) {
      if (unreleased(s)) continue;
      m.set(s.set_id, [...(m.get(s.set_id) ?? []), s]);
    }
    return m;
  }, [shards]);

  // Limited Editions the pings are about, or that a trade puts in.
  const editionIds = useMemo(
    () => [
      ...[...(received ?? []), ...(sent ?? [])].flatMap((p) => [p.displate_id, ...(p.offering_editions ?? [])]),
      ...warnings.map((w) => w.displate_id),
    ].flatMap((id) => (id == null ? [] : [Number(id)])),
    [received, sent, warnings],
  );
  const { editions } = useEditionsById(editionIds);

  const about: About = (p) => {
    if (p.displate_id != null) {
      const e = editions?.get(Number(p.displate_id));
      return { label: e ? `${editionName(e)} (${TIER_SHORT[e.tier]})` : "a Limited Edition", art: [], edition: e };
    }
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
        {reporting && (
          <ReportDialog
            username={reporting.username}
            pingId={reporting.pingId}
            about={reporting.about}
            onClose={() => setReporting(null)}
          />
        )}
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
              <Notices list={notices} />
              <Warnings
                list={warnings}
                about={about}
                onReport={(w) => setReporting({ username: w.about_username, pingId: null })}
              />
              <div className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5">
                <TabButton active={tab === "received"} onClick={() => setTab("received")} count={received?.length}>
                  About your offers
                </TabButton>
                <TabButton active={tab === "sent"} onClick={() => setTab("sent")} count={sent?.length}>
                  You sent
                  {newAnswers > 0 && (
                    <span className="ml-1.5 h-2 w-2 rounded-full bg-accent" title={`${newAnswers} new`} aria-label={`${newAnswers} new`} />
                  )}
                </TabButton>
              </div>

              {tab === "received" ? (
                <Received
                  list={received}
                  byId={byId}
                  editions={editions}
                  about={about}
                  takingPings={profile?.accepts_interest !== false}
                  onStatus={async (p, s) => {
                    setStatus(p.id, s);
                    if (!(await answerPing(p.id, s))) setStatus(p.id, p.status);
                  }}
                  onReport={(p) => p.username && setReporting({ username: p.username, pingId: p.id, about: about(p).label })}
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
                  editions={editions}
                  about={about}
                  onReport={(p) => setReporting({ username: p.username, pingId: p.id, about: about(p).label })}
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

type About = (p: {
  shard_id: number | null;
  set_id: number | null;
  rarity_code: string | null;
  displate_id?: number | null;
}) => {
  label: string;
  art: CatalogShard[];
  /** For a Limited Edition, in place of `art`. */
  edition?: Edition;
};

/** An edition's art, linked to its page. */
function EditionThumb({ edition: e }: { edition: Edition }) {
  return (
    <Link href={editionPath(e.displate_id)} className="block transition hover:-translate-y-0.5" aria-label={editionName(e)}>
      {/* Plain <img>: the art stays on Displate's CDN. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={editionImage(e, "small")} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full" />
    </Link>
  );
}

/** The shard (or a set's first few) the ping is about; click for the big view. */
function Art({ art, edition }: { art: CatalogShard[]; edition?: Edition }) {
  if (edition) {
    return (
      <div className="w-28 shrink-0 self-start">
        <div className="w-20">
          <EditionThumb edition={edition} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex w-28 shrink-0 items-start self-start">
      {art.map((s, i) => (
        <div key={s.shard_id} className="w-20 shrink-0" style={{ marginLeft: i ? "-3.5rem" : 0, zIndex: i }}>
          <MarketArtButton shard={s}>
            <ShardArt shard={s} width={160} />
          </MarketArtButton>
        </div>
      ))}
    </div>
  );
}

const TONE: Record<PingStatus, string> = {
  open: "border-amber-200 bg-amber-50 text-amber-950",
  contacted: "border-emerald-200 bg-emerald-50 text-emerald-950",
  declined: "border-line bg-paper text-muted",
};
const DOT: Record<PingStatus, string> = { open: "bg-amber-500", contacted: "bg-emerald-500", declined: "bg-ink/25" };

/** Where a ping stands, as a tinted note so it reads at a glance. */
function StatusNote({
  status,
  action,
  className = "",
  children,
}: {
  status: PingStatus;
  /** A small link at the right (Undo, Take back). */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${TONE[status]} ${className}`}>
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[status]}`} />
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}

/** What a trade ping says the sender would put in. */
function Offering({
  ping,
  byId,
  editions,
  who,
}: {
  ping: Pick<SentPing, "offering" | "offering_editions">;
  byId: Map<number, CatalogShard>;
  editions: Map<number, Edition> | null;
  who: string;
}) {
  const list = (ping.offering ?? []).flatMap((id) => byId.get(Number(id)) ?? []);
  const theirEditions = (ping.offering_editions ?? []).flatMap((id) => editions?.get(Number(id)) ?? []);
  if (!list.length && !theirEditions.length) return null;
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{who} put in</p>
      <ul className="mt-2 flex flex-wrap gap-3">
        {list.map((s) => (
          <li key={s.shard_id} className="w-24">
            <MarketArtButton shard={s}>
              <span className="block transition hover:-translate-y-0.5">
                <ShardArt shard={s} width={192} />
              </span>
              <span className="mt-1.5 block truncate text-xs font-medium" title={s.display_name}>
                {s.display_name}
              </span>
              <span className="block truncate text-[11px] text-muted">{s.rarity}</span>
            </MarketArtButton>
          </li>
        ))}
        {theirEditions.map((e) => (
          <li key={`e${e.displate_id}`} className="w-24">
            <EditionThumb edition={e} />
            <span className="mt-1.5 block truncate text-xs font-medium" title={editionName(e)}>
              {editionName(e)}
            </span>
            <span className="block truncate text-[11px] text-muted">{TIER_SHORT[e.tier]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Notices from Shardfolio: removed and restored plates, artist link reviews. */
function Notices({ list }: { list: Notice[] }) {
  if (!list.length) return null;
  const quoted = (s: string | null) => (s ? `“${s}”` : "a design");
  return (
    <ul className="mb-6 space-y-3">
      {list.map((n) => {
        const plate = n.plate_id != null ? platePath(n.plate_id) : null;
        const [title, body]: [string, React.ReactNode] =
          n.kind === "plate_removed"
            ? [
                `Your backing plate idea ${quoted(n.subject)} was removed by Displate`,
                <>
                  The design is no longer on Displate, so your plate is hidden on Shardfolio. You can still see it
                  {plate && (
                    <>
                      {" "}
                      <Link href={plate} className="font-semibold text-accent hover:underline">
                        on its page
                      </Link>
                    </>
                  )}
                  . If it&rsquo;s back on Displate, tell us and we&rsquo;ll restore it.
                </>,
              ]
            : n.kind === "plate_restored"
              ? [
                  `Your backing plate idea ${quoted(n.subject)} is back`,
                  <>
                    We&rsquo;ve checked: the design is still on Displate, so your plate is showing again
                    {plate && (
                      <>
                        {" "}
                        (
                        <Link href={plate} className="font-semibold text-accent hover:underline">
                          see it
                        </Link>
                        )
                      </>
                    )}
                    .
                  </>,
                ]
              : n.kind === "artist_approved"
                ? [
                    `Your Displate artist page${n.subject ? ` (${n.subject})` : ""} is approved`,
                    <>Your collector page now links to it, and backing plates of your designs credit you.</>,
                  ]
                : [
                    `Your Displate artist page${n.subject ? ` (${n.subject})` : ""} wasn’t approved`,
                    <>
                      {n.note ? <>&ldquo;{n.note}&rdquo; </> : null}
                      You can change it or send it again in your{" "}
                      <Link href="/account/#displate-artist" className="font-semibold text-accent hover:underline">
                        account settings
                      </Link>
                      .
                    </>,
                  ];
        return (
          <li
            key={n.id}
            className={`rounded-2xl border p-4 text-sm ${n.seen ? "border-line bg-surface" : "border-accent/40 bg-accent-soft/40"}`}
          >
            <p className="font-semibold">
              {title}
              {!n.seen && <span className="font-normal text-muted"> · new</span>}
            </p>
            <p className="mt-1 text-ink/80">{body}</p>
            <p className="mt-2 text-xs text-muted">{when(n.created_at)}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** Notices that a collector you were in touch with has been suspended. */
function Warnings({
  list,
  about,
  onReport,
}: {
  list: InterestWarning[];
  about: About;
  onReport: (w: InterestWarning) => void;
}) {
  if (!list.length) return null;
  return (
    <ul className="mb-6 space-y-3">
      {list.map((w) => {
        const what = w.shard_id != null || w.set_id != null || w.displate_id != null ? about({ ...w, rarity_code: null }).label : null;
        return (
          <li
            key={w.id}
            className={`rounded-2xl border p-4 text-sm ${w.seen ? "border-red-200 bg-red-50/60" : "border-red-300 bg-red-50"}`}
          >
            <p className="font-semibold text-red-900">
              @{w.about_username}, a collector you were in touch with, has been suspended
              {!w.seen && <span className="font-normal text-red-800"> · new</span>}
            </p>
            <p className="mt-1 text-red-950/80">
              {what ? <>You exchanged a ping about {what}. </> : null}
              If a deal with them is still open, don&rsquo;t send anything more. If you&rsquo;ve already paid or shipped
              and lost out, open a claim with how you paid (PayPal Goods &amp; Services, your card) as soon as you can,
              and tell us what happened.
            </p>
            <div className="mt-2 flex items-center gap-4 text-xs">
              <span className="text-red-900/60">{when(w.created_at)}</span>
              <button type="button" onClick={() => onReport(w)} className="font-semibold text-red-800 hover:underline">
                Tell us what happened
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Received({
  list,
  byId,
  editions,
  about,
  takingPings,
  onStatus,
  onReport,
  onBlock,
}: {
  list: ReceivedPing[] | null | undefined;
  byId: Map<number, CatalogShard>;
  editions: Map<number, Edition> | null;
  about: About;
  takingPings: boolean;
  onStatus: (p: ReceivedPing, s: PingStatus) => void;
  onReport: (p: ReceivedPing) => void;
  onBlock: (p: ReceivedPing) => void;
}) {
  const { copies } = useMyEditions();
  const [copied, setCopied] = useState<number | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<number | null>(null);
  if (list === undefined) return <p className="mt-6 text-sm text-muted">Loading…</p>;
  if (list === null) return <p className="mt-6 text-sm text-muted">Pings need a database update first.</p>;
  if (!list.length) {
    return (
      <p className="mt-6 text-sm text-muted">
        {takingPings
          ? "No pings yet. When someone's interested in something you offer, it shows up here."
          : "You've turned pings off, so collectors can't ping you about your offers."}
      </p>
    );
  }
  return (
    <ul className="mt-6 space-y-3">
      {list.map((p) => {
        const a = about(p);
        const name = p.display_name || (p.username ? `@${p.username}` : "A collector");
        const copy = p.copy_id != null && copies.find((c) => c.id === Number(p.copy_id));
        const copyDetails = copy && a.edition ? copySummary(copy, a.edition.run_size) : "";
        return (
          <li
            key={p.id}
            className={`flex gap-4 rounded-2xl border bg-surface p-4 ${p.seen ? "border-line" : "border-accent"}`}
          >
            <Art art={a.art} edition={a.edition} />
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
              {copyDetails && <p className="mt-1 text-xs text-muted">Your copy: {copyDetails}</p>}
              <Offering ping={p} byId={byId} editions={editions} who="They'd" />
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
                requests, so mention Shardfolio and what it&rsquo;s about.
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
                  <StatusNote
                    status={p.status}
                    className="w-full"
                    action={
                      <button
                        type="button"
                        onClick={() => onStatus(p, "open")}
                        className="shrink-0 text-xs font-medium opacity-70 hover:underline hover:opacity-100"
                      >
                        Undo
                      </button>
                    }
                  >
                    {p.status === "contacted" ? "You messaged them on Discord." : "You passed on this one."}
                  </StatusNote>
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
                  <span className="ml-auto flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onReport(p)}
                      className="text-xs font-medium text-muted hover:text-red-700"
                    >
                      Report
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBlock(p.id)}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      Block pings from {name}
                    </button>
                  </span>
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
  editions,
  about,
  onReport,
  onWithdraw,
}: {
  list: SentPing[] | null | undefined;
  byId: Map<number, CatalogShard>;
  editions: Map<number, Edition> | null;
  about: About;
  onReport: (p: SentPing) => void;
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
          <li
            key={p.id}
            className={`flex gap-4 rounded-2xl border bg-surface p-4 ${p.news ? "border-accent" : "border-line"}`}
          >
            <Art art={a.art} edition={a.edition} />
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                You&rsquo;d like {WANT[p.want]} <span className="font-semibold">{a.label}</span> from{" "}
                <Link href={collectorHref(p.username)} className="font-semibold hover:text-accent hover:underline">
                  {p.display_name || `@${p.username}`}
                </Link>
              </p>
              <p className="mt-0.5 text-xs text-muted">Sent {when(p.created_at)}
                {p.news && " · new"}
              </p>
              <Offering ping={p} byId={byId} editions={editions} who="You'd" />
              <StatusNote
                status={p.status}
                className="mt-4"
                action={
                  p.status === "open" && (
                    <button
                      type="button"
                      onClick={() => onWithdraw(p)}
                      className="shrink-0 text-xs font-medium opacity-70 hover:underline hover:opacity-100"
                    >
                      Take back this ping
                    </button>
                  )
                }
              >
                {SENT_STATUS[p.status]}
              </StatusNote>
              <p className="mt-2 text-right">
                <button
                  type="button"
                  onClick={() => onReport(p)}
                  className="text-xs font-medium text-muted hover:text-red-700"
                >
                  Report @{p.username}
                </button>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
