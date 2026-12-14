"use client";

import { useCallback, useEffect, useState } from "react";
import { REPORT_REASONS } from "@/lib/interest";
import { closeCollectorReports, loadCollectorReports, shortDate, type ReportedCollector } from "@/lib/moderation";
import { ReasonDialog, type PendingAction } from "./ReasonDialog";

const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";

const REASON_LABEL: Record<string, string> = Object.fromEntries(REPORT_REASONS.map((r) => [r.value, r.label]));

/** Reports about collectors (from pings and collector pages), grouped by who was reported. */
export function CollectorReports({ onOpenCollector }: { onOpenCollector: (id: string) => void }) {
  const [list, setList] = useState<ReportedCollector[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const reload = useCallback(() => {
    loadCollectorReports(showClosed)
      .then(setList)
      .catch((e) => setError(e.message));
  }, [showClosed]);
  useEffect(reload, [reload]);

  return (
    <section>
      <ReasonDialog
        action={pending}
        onDone={(ok) => {
          setPending(null);
          if (ok) reload();
        }}
      />
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl font-bold">Reported collectors</h2>
        <label className="flex items-center gap-1.5 text-sm text-muted">
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          Show closed reports
        </label>
      </div>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Collectors report each other from a ping or a collector&rsquo;s page. Nothing here is public. Open the collector
        to suspend them; once suspended, you can warn everyone they exchanged pings with. Close the reports when
        they&rsquo;re dealt with.
      </p>
      {error ? (
        <p className="mt-4 text-sm text-red-600">Couldn&apos;t load collector reports: {error}</p>
      ) : !list ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : list.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
          {showClosed ? "No collector reports yet." : "No open reports."}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {list.map((c) => {
            const name = c.reported_username ? `@${c.reported_username}` : "a collector";
            const reporters = new Set(c.reports.map((r) => r.reporter_id ?? r.id)).size;
            return (
              <li
                key={c.reported_id}
                className={`rounded-2xl border bg-surface p-4 ${c.open_reports > 0 ? "border-red-200" : "border-line"}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p>
                    <button
                      type="button"
                      onClick={() => onOpenCollector(c.reported_id)}
                      className="font-semibold text-accent hover:underline"
                    >
                      {name}
                    </button>
                    <span className="text-sm text-muted">
                      {" "}
                      · {c.open_reports} open{c.reports.length > c.open_reports && `, ${c.reports.length - c.open_reports} closed`}
                      {" "}from {reporters} {reporters === 1 ? "collector" : "collectors"}
                      {c.suspended && <span className="font-semibold text-red-700"> · suspended</span>}
                    </span>
                  </p>
                  <div className="flex gap-2">
                    <button type="button" className={SMALL_BTN} onClick={() => onOpenCollector(c.reported_id)}>
                      Open collector
                    </button>
                    {c.open_reports > 0 && (
                      <button
                        type="button"
                        className={SMALL_BTN}
                        onClick={() =>
                          setPending({
                            title: `Close the reports about ${name}`,
                            blurb: "Marks their open reports as dealt with. They stay in the record, and this goes in the moderation log.",
                            confirmLabel: "Close reports",
                            placeholder: "What you did, e.g. suspended, warned, or nothing to act on",
                            run: (why) => closeCollectorReports(c.reported_id, why),
                          })
                        }
                      >
                        Close reports
                      </button>
                    )}
                  </div>
                </div>
                <ul className="mt-3 space-y-3">
                  {c.reports.map((r) => (
                    <li key={r.id} className={`border-l-2 pl-3 text-sm ${r.closed_at ? "border-line opacity-60" : "border-red-300"}`}>
                      <p className="font-medium">{REASON_LABEL[r.reason] ?? r.reason}</p>
                      <p className="mt-0.5 whitespace-pre-line">{r.details}</p>
                      <p className="mt-1 text-xs text-muted">
                        {r.reporter ? `@${r.reporter}` : "a deleted account"} · {shortDate(r.created_at)}
                        {r.ping &&
                          ` · about ${r.ping.from_reporter ? "their ping" : "a ping from " + name} ${r.ping.want === "buy" ? "to buy" : "to trade for"} ${r.ping.item ?? "an item"} (${shortDate(r.ping.created_at)}, ${r.ping.status === "contacted" ? "marked messaged" : r.ping.status === "declined" ? "passed" : "no answer"})`}
                        {r.closed_at && ` · closed ${shortDate(r.closed_at)}`}
                      </p>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
