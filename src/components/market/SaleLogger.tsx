"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { RARITY_LABEL, type CatalogShard } from "@/lib/catalog";
import { deleteSale, formatUsd, loadSales, tidyListingUrl, today, VENUE_LABEL, type ShardSale, type Venue } from "@/lib/market";
import {
  FORMAT_LABEL,
  findLogged,
  LOGGER_DAILY_CAP,
  loadMyLogged,
  logSale,
  toUsd,
  useIsSalesLogger,
  type LoggedSale,
  type SaleFormat,
} from "@/lib/salesLog";
import { PageBand } from "../PageBand";

const FIELD = "h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";
const LABEL = "text-xs font-medium text-muted";
const CURRENCIES = ["USD", "GBP", "EUR", "CAD", "AUD"] as const;

const shardLabel = (s: CatalogShard) => `${s.creator} · ${s.display_name}`;
const yesterday = () => {
  const d = new Date(Date.now() - 86_400_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** The sale-logging screen, for sales loggers and admins. */
export function SaleLogger({ shards }: { shards: CatalogShard[] }) {
  const { ready, user } = useAuth();
  const allowed = useIsSalesLogger(user?.id);

  if (!ready || (user && allowed === null)) {
    return (
      <PageBand className="py-10 sm:py-16">
        <p className="text-white/60">Loading…</p>
      </PageBand>
    );
  }
  if (!user || !allowed) {
    return (
      <PageBand className="py-10 sm:py-16">
        <h1 className="font-display text-3xl font-bold">Log sales</h1>
        <p className="mt-2 max-w-2xl text-white/60">
          This page is for sales loggers: collectors who help fill in shard values by recording sales they see on eBay.
          To report a sale of your own, open the shard and use &ldquo;Report a sale&rdquo;.{" "}
          <Link href="/" className="font-medium text-[#c7b4ff] hover:underline">
            Back to the home page
          </Link>
        </p>
      </PageBand>
    );
  }
  return <Logger userId={user.id} shards={shards} />;
}

function Logger({ userId, shards }: { userId: string; shards: CatalogShard[] }) {
  const byId = useMemo(() => new Map(shards.map((s) => [s.shard_id, s])), [shards]);

  const [link, setLink] = useState("");
  const [shard, setShard] = useState<CatalogShard | null>(null);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<(typeof CURRENCIES)[number]>("USD");
  const [quantity, setQuantity] = useState("1");
  const [soldOn, setSoldOn] = useState(today);
  const [format, setFormat] = useState<SaleFormat | null>(null);
  const [venue, setVenue] = useState<Venue>("ebay");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [usd, setUsd] = useState<number | null>(null);

  const [mine, setMine] = useState<{ recent: LoggedSale[]; today: number } | null>(null);
  const [already, setAlready] = useState<{ shard_id: number; price: number; sold_on: string } | null>(null);
  const linkRef = useRef<HTMLInputElement>(null);

  const reloadMine = useCallback(() => {
    loadMyLogged(userId)
      .then(setMine)
      .catch(() => setMine({ recent: [], today: 0 }));
  }, [userId]);
  useEffect(reloadMine, [reloadMine]);

  const tidy = link.trim() ? tidyListingUrl(link) : null;
  const badLink = !!link.trim() && !tidy;

  // Warn when this listing is already on record.
  useEffect(() => {
    let live = true;
    if (!tidy) return;
    findLogged(tidy).then((hit) => live && setAlready(hit));
    return () => {
      live = false;
      setAlready(null);
    };
  }, [tidy]);

  // The dollar price, for sales in another currency.
  const amount = Number(price);
  useEffect(() => {
    let live = true;
    if (currency === "USD" || !(amount > 0)) return;
    toUsd(amount, currency, soldOn).then((v) => live && setUsd(v));
    return () => {
      live = false;
      setUsd(null);
    };
  }, [amount, currency, soldOn]);

  const submit = async () => {
    setMessage(null);
    const copies = Number(quantity);
    if (!shard) return setMessage({ ok: false, text: "Pick the shard that sold." });
    if (!(amount > 0)) return setMessage({ ok: false, text: "Enter what one copy sold for." });
    if (!Number.isInteger(copies) || copies < 1 || copies > 50) return setMessage({ ok: false, text: "Quantity is 1 to 50 copies." });
    if (badLink) return setMessage({ ok: false, text: "That isn't an eBay or Mercari item link." });
    const dollars = currency === "USD" ? Math.round(amount * 100) / 100 : await toUsd(amount, currency, soldOn);
    if (dollars === null) return setMessage({ ok: false, text: `Couldn't get the ${currency} rate for that day. Enter it in dollars.` });
    setBusy(true);
    try {
      await logSale(userId, {
        shardId: shard.shard_id,
        price: dollars,
        quantity: copies,
        soldOn,
        venue,
        format: venue === "ebay" ? format : null,
        listingUrl: tidy,
      });
      setMessage({ ok: true, text: `Logged ${shardLabel(shard)} at ${formatUsd(dollars)}.` });
      // Keep the shard, date and format: logging runs of one shard is common.
      setLink("");
      setPrice("");
      setQuantity("1");
      reloadMine();
      linkRef.current?.focus();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Couldn't log that sale." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageBand className="py-6 sm:py-10">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Log sales</h1>
        <p className="mt-2 max-w-3xl text-sm text-white/60">
          Work through eBay&rsquo;s sold listings and record what each shard sold for: one copy&rsquo;s price, without
          shipping, on the day it sold. Lots, sealed boxes and &ldquo;pick one&rdquo; listings don&rsquo;t count. Every
          sale you log goes into the shard&rsquo;s value straight away, so when unsure, skip it.
        </p>
      </PageBand>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <form
          className="rounded-2xl border border-line bg-surface/60 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className={LABEL}>
            Listing link
            <input
              ref={linkRef}
              autoFocus
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                // Pasting a Mercari link means a Mercari sale, an eBay one eBay.
                const t = tidyListingUrl(e.target.value);
                if (t) setVenue(t.includes("mercari.com") ? "mercari" : "ebay");
              }}
              placeholder="https://www.ebay.com/itm/…"
              className={`${FIELD} mt-1 text-ink`}
            />
          </label>
          {badLink && <p className="mt-1 text-xs text-red-600">That isn&rsquo;t an eBay or Mercari item link.</p>}
          {already && (
            <p className="mt-1 text-xs text-amber-700">
              Already logged: {byId.get(already.shard_id) ? shardLabel(byId.get(already.shard_id)!) : "a shard"} at{" "}
              {formatUsd(already.price)} on {already.sold_on}.
            </p>
          )}

          <div className="mt-4">
            <span className={LABEL}>Shard</span>
            {shard ? (
              <div className="mt-1 flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{shardLabel(shard)}</span>
                  <span className="text-muted">
                    {" "}
                    · {RARITY_LABEL[shard.rarity_code]} · {shard.set_name} · {shard.item_code}
                  </span>
                </span>
                <button type="button" onClick={() => setShard(null)} className="shrink-0 text-xs font-medium text-muted hover:text-ink">
                  Change
                </button>
              </div>
            ) : (
              <ShardSearch shards={shards} onPick={setShard} />
            )}
          </div>

          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_6rem_5rem] gap-3">
            <label className={LABEL}>
              Price each
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className={`${FIELD} mt-1 text-ink`}
              />
            </label>
            <label className={LABEL}>
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as (typeof CURRENCIES)[number])}
                className={`${FIELD} mt-1 text-ink`}
              >
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className={LABEL}>
              Copies
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="50"
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className={`${FIELD} mt-1 text-ink`}
              />
            </label>
          </div>
          {currency !== "USD" && amount > 0 && (
            <p className="mt-1 text-xs text-muted">
              {usd === null ? "Getting that day's rate…" : `Saved as ${formatUsd(usd)}, at the rate on the day it sold.`}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className={LABEL}>
              Sold on
              <input
                type="date"
                max={today()}
                min="2024-01-01"
                value={soldOn}
                onChange={(e) => setSoldOn(e.target.value)}
                className={`${FIELD} mt-1 w-40 text-ink`}
              />
            </label>
            <Chip on={soldOn === today()} onClick={() => setSoldOn(today())}>
              Today
            </Chip>
            <Chip on={soldOn === yesterday()} onClick={() => setSoldOn(yesterday())}>
              Yesterday
            </Chip>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <span className={LABEL}>Where</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {(["ebay", "mercari", "other"] as const).map((v) => (
                  <Chip key={v} on={venue === v} onClick={() => setVenue(v)}>
                    {VENUE_LABEL[v]}
                  </Chip>
                ))}
              </div>
            </div>
            {venue === "ebay" && (
              <div>
                <span className={LABEL}>How it sold</span>
                <div className="mt-1 flex flex-wrap gap-2">
                  {(Object.keys(FORMAT_LABEL) as SaleFormat[]).map((f) => (
                    <Chip key={f} on={format === f} onClick={() => setFormat(format === f ? null : f)}>
                      {FORMAT_LABEL[f]}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
          </div>
          {venue === "ebay" && format === "offer" && (
            <p className="mt-2 text-xs text-muted">
              eBay often hides an accepted offer&rsquo;s price. Log it only if the price shown is what was paid.
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/85 disabled:opacity-50"
            >
              {busy ? "Logging…" : "Log sale"}
            </button>
            {message && (
              <p role="status" className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>
                {message.text}
              </p>
            )}
            {mine && (
              <span className="ml-auto text-xs text-muted tabular-nums">
                {mine.today} of {LOGGER_DAILY_CAP} today
              </span>
            )}
          </div>
        </form>

        <aside className="flex flex-col gap-6">
          {shard && <ShardHistory shard={shard} refreshKey={mine?.recent[0]?.id ?? 0} />}
          <section className="rounded-2xl border border-line bg-surface/60 p-5">
            <h2 className="text-sm font-semibold">You logged</h2>
            {!mine ? (
              <p className="mt-2 text-sm text-muted">Loading…</p>
            ) : mine.recent.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Nothing yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line text-sm">
                {mine.recent.map((s) => {
                  const sh = byId.get(s.shard_id);
                  return (
                    <li key={s.id} className="flex items-baseline justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {sh ? `${shardLabel(sh)} · ${RARITY_LABEL[sh.rarity_code]}` : `Shard ${s.shard_id}`}
                        </span>
                        <span className="text-xs text-muted">
                          {s.sold_on}
                          {s.sale_format && ` · ${FORMAT_LABEL[s.sale_format]}`}
                          {s.quantity > 1 && ` · ×${s.quantity}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-baseline gap-3">
                        <span className="font-semibold tabular-nums">{formatUsd(s.price)}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteSale(s.id).catch(() => undefined);
                            reloadMine();
                          }}
                          className="text-xs font-medium text-muted hover:text-red-600"
                        >
                          Undo
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </section>
    </>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-8 rounded-full border px-3 text-xs font-semibold ${
        on ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink"
      }`}
    >
      {children}
    </button>
  );
}

/** Find a shard by brand, name, set, rarity or item code; arrows and Enter pick. */
function ShardSearch({ shards, onPick }: { shards: CatalogShard[]; onPick: (s: CatalogShard) => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = useMemo(() => {
    if (!words.length) return [];
    // "rare" means Rares, not Ultra-Rares too, unless "ultra" is typed.
    const rareOnly = words.includes("rare") && !words.some((w) => w.startsWith("ultra"));
    return shards
      .filter((s) => {
        if (rareOnly && s.rarity_code === "U") return false;
        const t = `${s.creator} ${s.set_name} ${s.series_name} ${s.display_name} ${s.item_code} ${s.rarity} ${RARITY_LABEL[s.rarity_code]}`.toLowerCase();
        return words.every((w) => t.includes(w));
      })
      .slice(0, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shards, q]);
  const pick = (s: CatalogShard) => {
    onPick(s);
    setQ("");
    setAt(0);
  };

  return (
    <div className="mt-1">
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setAt((i) => Math.min(i + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAt((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && hits[at]) {
            e.preventDefault();
            pick(hits[at]);
          }
        }}
        placeholder="Brand, design, set, rarity or item code, e.g. fallout nuka rare"
        aria-label="Find the shard"
        className={`${FIELD} text-ink`}
      />
      {hits.length > 0 && (
        <ul role="listbox" className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface">
          {hits.map((s, i) => (
            <li key={s.shard_id} role="option" aria-selected={i === at}>
              <button
                type="button"
                onMouseEnter={() => setAt(i)}
                onClick={() => pick(s)}
                className={`flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm ${i === at ? "bg-paper" : ""}`}
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium">{shardLabel(s)}</span>
                  <span className="text-muted"> · {s.set_name}</span>
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {RARITY_LABEL[s.rarity_code]} · {s.item_code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {words.length > 0 && hits.length === 0 && <p className="mt-2 text-sm text-muted">No shard matches.</p>}
    </div>
  );
}

/** The picked shard's latest sales, to spot one that's already on record. */
function ShardHistory({ shard, refreshKey }: { shard: CatalogShard; refreshKey: number }) {
  const [sales, setSales] = useState<ShardSale[] | null>(null);
  useEffect(() => {
    let live = true;
    loadSales(shard.shard_id)
      .then((s) => live && setSales(s.slice(0, 8)))
      .catch(() => live && setSales([]));
    return () => {
      live = false;
    };
  }, [shard.shard_id, refreshKey]);

  return (
    <section className="rounded-2xl border border-line bg-surface/60 p-5">
      <h2 className="text-sm font-semibold">Already on record</h2>
      <p className="text-xs text-muted">
        {shardLabel(shard)} · {RARITY_LABEL[shard.rarity_code]}
      </p>
      {!sales ? (
        <p className="mt-2 text-sm text-muted">Loading…</p>
      ) : sales.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No sales yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line text-sm">
          {sales.map((s) => (
            <li key={s.id} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="text-muted">
                {s.sold_on} · {VENUE_LABEL[s.venue]}
                {s.quantity > 1 && ` · ×${s.quantity}`}
                {s.listing_url && (
                  <>
                    {" · "}
                    <a href={s.listing_url} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">
                      listing ↗
                    </a>
                  </>
                )}
              </span>
              <span className="font-semibold tabular-nums">{formatUsd(s.price)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
