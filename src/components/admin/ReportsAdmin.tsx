"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "@/lib/ebay";
import {
  dismissIdeaReports,
  dismissPlateReports,
  isOutlier,
  loadIdeaReports,
  loadPlateReports,
  loadRecentSales,
  removeContent,
  setPlateHidden,
  shortDate,
  type IdeaReport,
  type PlateReport,
  type RecentSale,
} from "@/lib/moderation";
import { platePath, plateImage } from "@/lib/plates";
import { CollectorReports } from "./CollectorReports";
import { ReasonDialog, type PendingAction } from "./ReasonDialog";
import { RemovedPlates } from "./RemovedPlates";

const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";

/** What needs a moderator: reported collectors, set ideas and backing plates, sale reports that look off, and plates Displate removed. */
export function ReportsAdmin({ onOpenCollector }: { onOpenCollector: (id: string) => void }) {
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [ideas, setIdeas] = useState<IdeaReport[] | null>(null);
  const [sales, setSales] = useState<RecentSale[] | null>(null);
  const [plates, setPlates] = useState<PlateReport[] | null>(null);
  const [days, setDays] = useState(30);
  const [onlyOdd, setOnlyOdd] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    Promise.all([loadIdeaReports(), loadRecentSales(days), loadPlateReports()])
      .then(([i, s, p]) => {
        setIdeas(i);
        setSales(s);
        setPlates(p);
      })
      .catch((e) => setError(e.message));
  }, [days]);

  useEffect(reload, [reload]);

  const collectors = <CollectorReports onOpenCollector={onOpenCollector} />;
  if (error || !ideas || !sales || !plates) {
    return (
      <div className="space-y-8">
        {collectors}
        {error ? (
          <p className="text-red-600">Couldn&apos;t load reports: {error}</p>
        ) : (
          <p className="text-muted">Loading reports…</p>
        )}
      </div>
    );
  }

  const odd = sales.filter(isOutlier);
  const shownSales = onlyOdd ? odd : sales;

  return (
    <div className="space-y-8">
      {collectors}
      <ReasonDialog
        action={pending}
        onDone={(ok) => {
          setPending(null);
          if (ok) reload();
        }}
      />

      <section>
        <h2 className="font-display text-2xl font-bold">Reported set ideas</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Collectors report ideas from the idea page. Hide one that breaks the Terms, or dismiss the reports if it&rsquo;s
          fine.
        </p>
        {ideas.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">No open reports.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {ideas.map((r) => (
              <li key={r.idea_id} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p>
                      <Link href={`/ideas/view/?id=${r.idea_id}`} className="font-semibold hover:underline">
                        {r.title}
                      </Link>
                      <span className="text-sm text-muted">
                        {" "}
                        by{" "}
                        <button
                          type="button"
                          onClick={() => onOpenCollector(r.author_id)}
                          className="font-medium text-accent hover:underline"
                        >
                          {r.author_username ? `@${r.author_username}` : "a collector"}
                        </button>
                        {r.hidden && " · already hidden"}
                      </span>
                    </p>
                    <ul className="mt-2 space-y-1 text-sm">
                      {r.reports.map((rep, n) => (
                        <li key={n}>
                          &ldquo;{rep.reason}&rdquo;
                          <span className="text-muted">
                            {" "}
                            · {rep.reporter ? `@${rep.reporter}` : "a collector"} · {shortDate(rep.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex gap-2">
                    {!r.hidden && (
                      <button
                        type="button"
                        className={`${SMALL_BTN} border-red-300 text-red-700 hover:border-red-600`}
                        onClick={() =>
                          setPending({
                            title: `Hide “${r.title}”`,
                            blurb:
                              "Only its author and admins will see it, and its reports are cleared. You can unhide it from the idea page.",
                            confirmLabel: "Hide idea",
                            danger: true,
                            run: (why) => removeContent(r.author_id, "idea", r.idea_id, why),
                          })
                        }
                      >
                        Hide
                      </button>
                    )}
                    <button
                      type="button"
                      className={SMALL_BTN}
                      onClick={() =>
                        setPending({
                          title: "Dismiss these reports",
                          blurb: "The idea stays up and its reports are cleared.",
                          confirmLabel: "Dismiss",
                          reasonOptional: true,
                          run: (why) => dismissIdeaReports(r.idea_id, why),
                        })
                      }
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">Reported backing plates</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Collectors report plates from the plate&rsquo;s page. Hide one that breaks the Terms or isn&rsquo;t a real
          Displate, or dismiss the reports if it&rsquo;s fine.
        </p>
        {plates.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">No open reports.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {plates.map((r) => (
              <li key={r.plate_id} className="flex gap-4 rounded-2xl border border-line bg-surface p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={plateImage(r.image_url, 160)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-20 w-20 shrink-0 rounded-lg bg-night object-contain"
                />
                <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p>
                      <Link href={platePath(r.plate_id)} className="font-semibold hover:underline">
                        {r.design_name}
                      </Link>
                      <span className="text-sm text-muted">
                        {" "}
                        suggested by{" "}
                        <button
                          type="button"
                          onClick={() => onOpenCollector(r.author_id)}
                          className="font-medium text-accent hover:underline"
                        >
                          {r.author_username ? `@${r.author_username}` : "a collector"}
                        </button>
                        {r.hidden && " · already hidden"}
                      </span>
                    </p>
                    <ul className="mt-2 space-y-1 text-sm">
                      {r.reports.map((rep, n) => (
                        <li key={n}>
                          &ldquo;{rep.reason}&rdquo;
                          <span className="text-muted">
                            {" "}
                            · {rep.reporter ? `@${rep.reporter}` : "a collector"} · {shortDate(rep.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex gap-2">
                    {!r.hidden && (
                      <button
                        type="button"
                        className={`${SMALL_BTN} border-red-300 text-red-700 hover:border-red-600`}
                        onClick={() =>
                          setPending({
                            title: `Hide “${r.design_name}”`,
                            blurb:
                              "Only its author and admins will see it, and its reports are cleared. You can unhide it from the plate's page.",
                            confirmLabel: "Hide plate",
                            danger: true,
                            run: (why) => setPlateHidden(r.plate_id, true, why),
                          })
                        }
                      >
                        Hide
                      </button>
                    )}
                    <button
                      type="button"
                      className={SMALL_BTN}
                      onClick={() =>
                        setPending({
                          title: "Dismiss these reports",
                          blurb: "The plate stays up and its reports are cleared.",
                          confirmLabel: "Dismiss",
                          reasonOptional: true,
                          run: (why) => dismissPlateReports(r.plate_id, why),
                        })
                      }
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold">Sale reports</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Reports from the last {days} days. A price at least double or half the shard&rsquo;s usual (from two or more
              other reports) is flagged. Removing a report takes it out of the shard&rsquo;s value.
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              aria-label="How far back"
              className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last year</option>
            </select>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={onlyOdd} onChange={(e) => setOnlyOdd(e.target.checked)} />
              Flagged only ({odd.length})
            </label>
          </div>
        </div>
        {shownSales.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
            {onlyOdd ? "Nothing flagged." : "No sale reports in this window."}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-semibold">Shard</th>
                  <th className="px-4 py-2 text-right font-semibold">Price</th>
                  <th className="px-4 py-2 text-right font-semibold">Usual</th>
                  <th className="px-4 py-2 font-semibold">Sold</th>
                  <th className="px-4 py-2 font-semibold">Reported by</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shownSales.map((s) => (
                  <tr key={s.id} className={s.hidden ? "text-muted" : ""}>
                    <td className="px-4 py-2">
                      <span className="font-mono text-xs text-muted">{s.item_code}</span> {s.name}
                    </td>
                    <td className={`px-4 py-2 text-right tabular-nums ${isOutlier(s) ? "font-semibold text-red-700" : ""}`}>
                      {formatMoney(s.price, "USD")}
                      {s.quantity > 1 && <span className="text-muted"> ×{s.quantity}</span>}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted">
                      {s.typical != null ? formatMoney(s.typical, "USD") : "—"}
                      <span className="text-xs"> ({s.others})</span>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {shortDate(s.sold_on)} · {s.venue}
                      {s.listing_url && (
                        <>
                          {" · "}
                          <a href={s.listing_url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">
                            link ↗
                          </a>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenCollector(s.reporter_id)}
                        className="font-medium text-accent hover:underline"
                      >
                        {s.reporter_username ? `@${s.reporter_username}` : "a collector"}
                      </button>
                      {s.reporter_suspended && <span className="text-red-600"> · suspended</span>}
                      {s.hidden && " · hidden"}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        className={SMALL_BTN}
                        onClick={() =>
                          setPending({
                            title: `Remove the ${s.item_code} report`,
                            blurb: `Deletes this ${formatMoney(s.price, "USD")} report and takes it out of the shard's value. It's kept in the reporter's moderation log.`,
                            confirmLabel: "Remove report",
                            danger: true,
                            placeholder: "For example: price is a typo, or not a real sale.",
                            run: (why) => removeContent(s.reporter_id, "sale", s.id, why),
                          })
                        }
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RemovedPlates onOpenCollector={onOpenCollector} />
    </div>
  );
}
