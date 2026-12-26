"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import {
  deleteEditionSale,
  type EditionSaleReport,
  firstSaleDay,
  loadEditionSales,
  reportEditionSale,
  useEditionValues,
} from "@/lib/editionSales";
import { type Edition, editionName } from "@/lib/editions";
import { formatUsd, today, type Venue, VENUE_LABEL } from "@/lib/market";
import { type Condition, CONDITION_LABEL } from "@/lib/myEditions";
import { FORMAT_LABEL, type SaleFormat } from "@/lib/salesLog";
import { shortDate } from "../market/ShardMarket";

const PILL =
  "inline-flex h-8 items-center rounded-full border border-ink/15 bg-surface px-3.5 text-sm font-medium hover:border-ink";
const FIELD =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent";

/** On an edition's page: what it sells for, its latest sales, and reporting one. */
export function EditionMarket({ edition: e }: { edition: Edition }) {
  const v = useEditionValues()?.get(e.displate_id);
  // Undefined while loading, null before the migration has run.
  const [sales, setSales] = useState<EditionSaleReport[] | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    loadEditionSales(e.displate_id)
      .then((list) => {
        setSales(list);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [e.displate_id]);
  useEffect(reload, [reload]);

  if (e.status === "upcoming" || sales === null) return null;
  // Sellers leave out Displate's "(3 out of 3)".
  const q = encodeURIComponent(`displate limited edition ${editionName(e).replace(/\s*\([^)]*\)/g, "")}`);
  return (
    <section>
      <h2 className="font-display flex min-h-9 items-center text-2xl font-bold tracking-tight">Value and sales</h2>
      <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
        {v ? (
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <p className="font-display text-3xl font-bold text-emerald-700 tabular-nums">{formatUsd(v.value)}</p>
            <p className="text-sm text-muted">
              {v.sales === 1 ? "From 1 reported sale" : `Median of ${v.sales > 5 ? "the last 5 of " : ""}${v.sales} reported sales`}
              <br />
              {v.low !== v.high && `${formatUsd(v.low)}–${formatUsd(v.high)} · `}last sold {shortDate(v.last_sold_on, true)}
            </p>
            {v.sales < 3 && (
              <p className="w-full text-xs text-amber-700">Few sales so far: treat this as a rough guide.</p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted">
            {failed
              ? "Couldn't load sales. Try again later."
              : sales
                ? "No sales reported yet. If you've sold or bought one from another collector, or seen one sell, report it and it becomes the first price on record."
                : "Loading…"}
          </p>
        )}
        {sales && sales.length > 0 && (
          <ul className="mt-4 max-h-56 divide-y divide-line overflow-y-auto border-t border-line">
            {sales.map((s) => (
              <SaleRow key={s.id} sale={s} onDeleted={reload} />
            ))}
          </ul>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[
          ["eBay listings", `https://www.ebay.com/sch/i.html?_nkw=${q}`],
          ["eBay sold", `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1`],
          ["Mercari", `https://www.mercari.com/search/?keyword=${q}`],
        ].map(([label, href]) => (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer" className={PILL}>
            {label} ↗
          </a>
        ))}
      </div>
      {sales && <ReportForm edition={e} onReported={reload} />}
    </section>
  );
}

function SaleRow({ sale: s, onDeleted }: { sale: EditionSaleReport; onDeleted: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <li className="flex items-center gap-3 py-2 text-sm">
      <span className="w-24 shrink-0 text-muted tabular-nums">{shortDate(s.sold_on, true)}</span>
      <span className="min-w-0 flex-1">
        {s.listing_url ? (
          <a
            href={s.listing_url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="hover:text-accent hover:underline"
          >
            {VENUE_LABEL[s.venue]} ↗
          </a>
        ) : (
          VENUE_LABEL[s.venue]
        )}
        <span className="text-muted">
          {s.sale_format && ` · ${FORMAT_LABEL[s.sale_format]}`}
          {s.condition && ` · ${CONDITION_LABEL[s.condition]}`}
        </span>
      </span>
      {s.is_mine && (
        <button
          type="button"
          disabled={state === "busy"}
          onClick={async () => {
            setState("busy");
            try {
              await deleteEditionSale(s.id);
              onDeleted();
            } catch {
              setState("failed");
            }
          }}
          className="text-xs text-muted hover:text-red-600 disabled:opacity-50"
        >
          {state === "failed" ? "Couldn't remove. Try again" : "Remove"}
        </button>
      )}
      <span className="shrink-0 text-right font-semibold tabular-nums">{formatUsd(s.price)}</span>
    </li>
  );
}

function ReportForm({ edition: e, onReported }: { edition: Edition; onReported: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [soldOn, setSoldOn] = useState(today);
  const [venue, setVenue] = useState<Venue>("ebay");
  const [format, setFormat] = useState<SaleFormat | "">("");
  const [condition, setCondition] = useState<Condition | "">("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) {
    return (
      <p className="mt-4 text-sm text-muted">
        <Link href="/signin/" className="font-medium text-accent hover:underline">
          Sign in
        </Link>{" "}
        to report a sale.
      </p>
    );
  }

  const toggle = (to: boolean) => {
    setMessage(null);
    setOpen(to);
  };

  if (!open) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => toggle(true)} className={PILL}>
          + Report a sale
        </button>
        {message && (
          <p role="status" className="text-sm text-emerald-700">
            {message.text}
          </p>
        )}
      </div>
    );
  }

  const label = "text-xs font-medium text-muted";
  return (
    <form
      className="mt-4 rounded-2xl border border-line bg-surface p-4"
      onSubmit={async (ev) => {
        ev.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
          await reportEditionSale(user.id, {
            displate_id: e.displate_id,
            price: Math.round(Number(price) * 100) / 100,
            sold_on: soldOn,
            venue,
            sale_format: venue === "ebay" ? format || null : null,
            condition: condition || null,
            listing_url: url.trim() || null,
          });
          setPrice("");
          setUrl("");
          setFormat("");
          setCondition("");
          setMessage({ ok: true, text: "Thanks! The sale is on record." });
          setOpen(false);
          onReported();
        } catch (err) {
          setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't save that sale." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">Report a sale</h3>
        <button type="button" onClick={() => toggle(false)} className="text-xs font-medium text-muted hover:text-ink">
          Cancel
        </button>
      </div>
      <p className="mt-0.5 text-xs text-muted">
        One copy, in US dollars, without shipping. Yours or one you saw sell, between collectors: buying it new from
        Displate doesn&rsquo;t count.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className={label}>
          Price ($)
          <input
            type="number"
            inputMode="decimal"
            min="1"
            max="99999"
            step="any"
            required
            autoFocus
            value={price}
            onChange={(ev) => setPrice(ev.target.value)}
            className={FIELD}
          />
        </label>
        <label className={label}>
          Sold on
          <input
            type="date"
            required
            min={firstSaleDay(e)}
            max={today()}
            value={soldOn}
            onChange={(ev) => setSoldOn(ev.target.value)}
            className={FIELD}
          />
        </label>
        <label className={label}>
          Condition <span className="font-normal">(optional)</span>
          <select
            value={condition}
            onChange={(ev) => setCondition(ev.target.value as Condition | "")}
            className={`${FIELD} select-pill`}
          >
            <option value="">Not sure</option>
            {(Object.keys(CONDITION_LABEL) as Condition[]).map((k) => (
              <option key={k} value={k}>
                {CONDITION_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Where
          <select value={venue} onChange={(ev) => setVenue(ev.target.value as Venue)} className={`${FIELD} select-pill`}>
            {(Object.keys(VENUE_LABEL) as Venue[]).map((k) => (
              <option key={k} value={k}>
                {VENUE_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        {venue === "ebay" && (
          <label className={label}>
            How it sold <span className="font-normal">(optional)</span>
            <select
              value={format}
              onChange={(ev) => setFormat(ev.target.value as SaleFormat | "")}
              className={`${FIELD} select-pill`}
            >
              <option value="">Not sure</option>
              {(Object.keys(FORMAT_LABEL) as SaleFormat[]).map((k) => (
                <option key={k} value={k}>
                  {FORMAT_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={`col-span-2 sm:col-span-3 ${label}`}>
          Listing link <span className="font-normal">(optional, lets others check it)</span>
          <input
            type="url"
            placeholder="https://www.ebay.com/itm/…"
            pattern="https://.*"
            maxLength={500}
            value={url}
            onChange={(ev) => setUrl(ev.target.value)}
            className={FIELD}
          />
        </label>
      </div>
      {venue === "ebay" && format === "offer" && (
        <p className="mt-2 text-xs text-muted">
          eBay often hides an accepted offer&rsquo;s price. Report it only if the price shown is what was paid.
        </p>
      )}
      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
        >
          {busy ? "Saving…" : "Report sale"}
        </button>
        {message && (
          <p role="status" className="text-sm text-red-600">
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
