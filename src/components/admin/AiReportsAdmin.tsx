"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  type AdminAiLabel,
  type AdminAiStatement,
  type AiDecision,
  type AiReport,
  basisLabel,
  loadAdminAiLabels,
  loadAdminAiStatements,
  loadAiReports,
  type ReportedDesign,
  reviewAiReport,
  toolLabel,
} from "@/lib/aiReports";
import { shortDate } from "@/lib/moderation";
import { plateImage } from "@/lib/plates";
import { FindingDetails } from "../ai/MarkerFinding";
import { AiLabelsAdmin, LabelForm } from "./AiLabelsAdmin";
import { AiStatementsAdmin } from "./AiStatementsAdmin";
import { ReasonDialog, type PendingAction } from "./ReasonDialog";

const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";

const DECISION_LABEL: Record<AiDecision, string> = { sourced: "Source holds up", not_enough: "Not enough" };

/** AI labels and the answers to them, then reports by design. Deciding a report only checks its source. */
export function AiReportsAdmin({ onOpenCollector }: { onOpenCollector: (id: string) => void }) {
  const [list, setList] = useState<ReportedDesign[] | null>(null);
  const [labels, setLabels] = useState<AdminAiLabel[]>([]);
  const [statements, setStatements] = useState<AdminAiStatement[]>([]);
  const [writing, setWriting] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showReviewed, setShowReviewed] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const reload = useCallback(() => {
    Promise.all([loadAiReports(showReviewed), loadAdminAiLabels(), loadAdminAiStatements()])
      .then(([l, written, own]) => {
        setStatements(own);
        setList(l);
        setLabels(written);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [showReviewed]);
  useEffect(reload, [reload]);

  const decide = (r: AiReport, decision: AiDecision) =>
    setPending(
      decision === "sourced"
        ? {
            title: "The source holds up",
            blurb:
              "Only if you opened it yourself, it’s really the artist (or the tool’s own result), and it’s about this design. Nothing is published.",
            confirmLabel: "Source holds up",
            placeholder: "What you checked, e.g. posted from the account their Displate page links to",
            run: (why) => reviewAiReport(r.id, "sourced", why),
          }
        : {
            title: "Not enough to go on",
            blurb: "The report leaves the queue and stays in the private record. A label written from it is withdrawn. Its sender sees “Not enough to go on”, not your note.",
            confirmLabel: "Not enough",
            placeholder: "Why, e.g. dead link, someone else’s account, or about a different design",
            run: (why) => reviewAiReport(r.id, "not_enough", why),
          },
    );

  return (
    <section>
      <ReasonDialog
        action={pending}
        onDone={(ok) => {
          setPending(null);
          if (ok) reload();
        }}
      />
      <h2 className="font-display text-2xl font-bold">AI labels</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        {labels.some((l) => l.is_open) ? (
          "Visitors see these on the design’s record."
        ) : (
          <>
            <strong className="text-ink">Hidden from visitors.</strong> Only admins can see these, on the{" "}
            <Link href="/ai-art/" className="font-medium text-accent hover:underline">
              records page
            </Link>
            .
          </>
        )}{" "}
        Artists can dispute a label or reply to it without an account.
      </p>
      {list && <AiLabelsAdmin labels={labels} onAct={setPending} onSaved={reload} />}

      <h2 className="mt-10 font-display text-2xl font-bold">Artists&rsquo; statements</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        What artists with an approved Displate page say about their own work. These don&rsquo;t need a review, so check
        artist pages with care before approving them.
      </p>
      {list && <AiStatementsAdmin statements={statements} onAct={setPending} onOpenCollector={onOpenCollector} />}

      <div className="mt-10 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl font-bold">AI art reports</h2>
        <label className="flex items-center gap-1.5 text-sm text-muted">
          <input type="checkbox" checked={showReviewed} onChange={(e) => setShowReviewed(e.target.checked)} />
          Show reviewed ones
        </label>
      </div>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Check whether each source is real and says what the report claims. How the art looks doesn&rsquo;t count, and
        neither does how many people reported it. Nothing here is public.
      </p>
      {error ? (
        <p className="mt-4 text-sm text-red-600">Couldn&apos;t load AI art reports: {error}</p>
      ) : !list ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : list.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
          {showReviewed ? "No AI art reports yet." : "Nothing waiting."}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {list.map((d) => (
            <li key={d.design_ref_id} className="flex gap-4 rounded-2xl border border-line bg-surface p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={plateImage(d.image_url, 160)}
                alt=""
                referrerPolicy="no-referrer"
                className="h-24 w-20 shrink-0 rounded-lg bg-night object-contain"
              />
              <div className="min-w-0 flex-1">
                <p>
                  <a
                    href={`https://displate.com/displate/${d.displate_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold hover:underline"
                  >
                    {d.design_name} ↗
                  </a>
                  <span className="text-sm text-muted"> by {d.brand_name ?? d.artist_name ?? d.artist_nick ?? "unknown"}</span>
                </p>
                <ul className="mt-3 space-y-4">
                  {d.reports.map((r) => (
                    <li key={r.id} className={`border-l-2 pl-3 text-sm ${r.decision ? "border-line" : "border-accent"}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="font-medium">
                          {basisLabel(r.basis)}
                          {r.tool && <span className="text-muted"> · {toolLabel(r.tool)}</span>}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {r.decision === "sourced" && !labels.some((l) => l.report_id === r.id) && (
                            <button
                              type="button"
                              className={SMALL_BTN}
                              onClick={() => setWriting(writing === r.id ? null : r.id)}
                            >
                              {writing === r.id ? "Cancel" : "Write a label"}
                            </button>
                          )}
                          {r.decision !== "sourced" && (
                            <button type="button" className={SMALL_BTN} onClick={() => decide(r, "sourced")}>
                              Source holds up
                            </button>
                          )}
                          {r.decision !== "not_enough" && (
                            <button type="button" className={SMALL_BTN} onClick={() => decide(r, "not_enough")}>
                              Not enough
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-0.5 break-words whitespace-pre-line">{r.details}</p>
                      {r.finding && <FindingDetails tool={r.tool} finding={r.finding} />}
                      {r.source_url && (
                        <a
                          href={r.source_url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="mt-1 block break-all text-accent hover:underline"
                        >
                          {r.source_url} ↗
                        </a>
                      )}
                      {writing === r.id && (
                        <LabelForm
                          reportId={r.id}
                          basis={r.basis}
                          tool={r.tool}
                          finding={r.finding}
                          source={r.source_url}
                          onSaved={() => {
                            setWriting(null);
                            reload();
                          }}
                        />
                      )}
                      <p className="mt-1 text-xs text-muted">
                        {r.reporter_id ? (
                          <button
                            type="button"
                            onClick={() => onOpenCollector(r.reporter_id!)}
                            className="font-medium text-accent hover:underline"
                          >
                            {r.reporter ? `@${r.reporter}` : "a collector"}
                          </button>
                        ) : (
                          "a deleted account"
                        )}{" "}
                        · {shortDate(r.created_at)}
                      </p>
                      {r.decision && (
                        <p className="mt-1 text-xs">
                          <strong>{DECISION_LABEL[r.decision]}</strong>
                          <span className="text-muted">
                            {" "}
                            · {r.decision_note}
                            {r.reviewed_by && ` · @${r.reviewed_by}`}
                            {r.reviewed_at && ` · ${shortDate(r.reviewed_at)}`}
                          </span>
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
