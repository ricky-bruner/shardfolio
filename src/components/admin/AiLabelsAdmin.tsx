"use client";

import { useState } from "react";
import {
  type AdminAiLabel,
  type AiBasis,
  type AiFinding,
  type AiTool,
  LABEL_TEXT,
  saveAiLabel,
  settleAiAnswer,
  toolLabel,
  withdrawAiLabel,
} from "@/lib/aiReports";
import { shortDate } from "@/lib/moderation";
import { FindingDetails, FindingFields, useFinding } from "../ai/MarkerFinding";
import type { PendingAction } from "./ReasonDialog";

const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";
const FIELD = "w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";

const ROLE = { artist: "the artist", representative: "someone acting for the artist", other: "someone else" } as const;

/** Labels written so far, with any answers waiting on them. */
export function AiLabelsAdmin({
  labels,
  onAct,
  onSaved,
}: {
  labels: AdminAiLabel[];
  onAct: (a: PendingAction) => void;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  if (labels.length === 0) {
    return (
      <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
        No labels yet. Write one from a report whose source holds up (tick &ldquo;Show reviewed ones&rdquo; below).
      </p>
    );
  }
  return (
    <ul className="mt-4 space-y-3">
      {labels.map((l) => (
        <li
          key={l.id}
          className={`rounded-2xl border bg-surface p-4 text-sm ${l.answers.length ? "border-accent" : "border-line"}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p>
              <a
                href={`https://displate.com/displate/${l.displate_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold hover:underline"
              >
                {l.design_name} ↗
              </a>
              <span className="text-muted"> by {l.artist ?? "unknown"}</span>
            </p>
            <div className="flex gap-2">
              <button type="button" className={SMALL_BTN} onClick={() => setEditing(editing === l.id ? null : l.id)}>
                {editing === l.id ? "Cancel" : "Edit"}
              </button>
              <button
                type="button"
                className={`${SMALL_BTN} border-red-300 text-red-700 hover:border-red-600`}
                onClick={() =>
                  onAct({
                    title: "Withdraw this label",
                    blurb: "It goes for good, and any answers waiting on it are settled. Email anyone waiting first: their address is removed.",
                    confirmLabel: "Withdraw",
                    danger: true,
                    run: (why) => withdrawAiLabel(l.id, why),
                  })
                }
              >
                Withdraw
              </button>
            </div>
          </div>
          <p className="mt-2 font-medium">
            {LABEL_TEXT[l.basis]}
            {l.tool && <span className="text-muted"> · {toolLabel(l.tool)}</span>}
            {l.status === "paused" && <span className="text-red-700"> · disputed, so not showing</span>}
          </p>
          {editing === l.id ? (
            <LabelForm
              reportId={l.report_id}
              basis={l.basis}
              tool={l.tool}
              finding={l.finding}
              source={l.source_url}
              summary={l.summary}
              onSaved={() => {
                setEditing(null);
                onSaved();
              }}
            />
          ) : (
            <>
              <p className="mt-0.5">{l.summary}</p>
              {l.finding && <FindingDetails tool={l.tool} finding={l.finding} />}
              <p className="mt-1 text-xs text-muted">
                <a
                  href={l.source_url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="break-all text-accent hover:underline"
                >
                  {l.source_url} ↗
                </a>{" "}
                · checked {shortDate(l.checked_at)}
              </p>
              {l.reply && <p className="mt-2 border-l-2 border-line pl-3 whitespace-pre-line">Reply shown: {l.reply}</p>}
            </>
          )}
          {l.answers.map((a) => {
            const settle = (keep: boolean, show: boolean) =>
              onAct({
                title: !keep ? "Withdraw the label" : show ? "Show this reply" : a.kind === "reply" ? "Don’t show this reply" : "Keep the label",
                blurb: `${
                  !keep
                    ? "The label goes for good."
                    : show
                      ? "Only once you’re sure it’s from the artist. It’s shown exactly as written."
                      : a.kind === "reply"
                        ? "The label stays as it is."
                        : "The label can show again, and later disputes won’t hide it by themselves."
                } Email them first: their address is removed when you confirm.`,
                confirmLabel: !keep ? "Withdraw" : show ? "Show reply" : a.kind === "reply" ? "Don’t show" : "Keep label",
                danger: !keep,
                run: (why) => settleAiAnswer(a.id, keep, show, why),
              });
            return (
              <div key={a.id} className="mt-3 border-l-2 border-accent pl-3">
                <p className="font-medium">
                  {a.kind === "reply" ? "Reply" : "Dispute"} from {ROLE[a.role]}
                  <span className="font-normal text-muted">
                    {" "}
                    · {a.contact} · {shortDate(a.created_at)}
                  </span>
                </p>
                <p className="mt-0.5 break-words whitespace-pre-line">{a.message}</p>
                {a.link && (
                  <a
                    href={a.link}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="mt-1 block break-all text-accent hover:underline"
                  >
                    {a.link} ↗
                  </a>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {a.kind === "reply" && (
                    <button type="button" className={SMALL_BTN} onClick={() => settle(true, true)}>
                      Show reply
                    </button>
                  )}
                  <button type="button" className={SMALL_BTN} onClick={() => settle(true, false)}>
                    {a.kind === "reply" ? "Don’t show" : "Keep label"}
                  </button>
                  <button type="button" className={SMALL_BTN} onClick={() => settle(false, false)}>
                    Withdraw label
                  </button>
                </div>
              </div>
            );
          })}
        </li>
      ))}
    </ul>
  );
}

/** The link and the words that go with a label. */
export function LabelForm({
  reportId,
  basis,
  tool,
  finding: startFinding,
  source: startSource,
  summary: startSummary = "",
  onSaved,
}: {
  reportId: number;
  basis: AiBasis;
  tool: AiTool | null;
  finding: AiFinding | null;
  source: string | null;
  summary?: string;
  onSaved: () => void;
}) {
  const [source, setSource] = useState(startSource ?? "");
  const [summary, setSummary] = useState(startSummary);
  const { draft, setDraft, finding } = useFinding(startFinding, tool);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await saveAiLabel(reportId, source, summary, basis === "marker" ? finding : null);
        setBusy(false);
        if (err) setError(err);
        else onSaved();
      }}
      className="mt-3 max-w-xl space-y-3 rounded-xl bg-paper p-3"
    >
      {basis !== "artist_says_no_ai" && (
        <p className="text-xs">
          <strong>Before you save:</strong>{" "}
          {basis === "marker"
            ? "run the tool again yourself on the best copy you can find, and message the artist first. If your result differs, don’t write a label."
            : "make sure the account is one their Displate page or own website links to, and message the artist first."}
        </p>
      )}
      {basis === "marker" && <FindingFields tool={tool} draft={draft} onChange={setDraft} />}
      <label className="block text-xs font-semibold">
        Link to the source (shown)
        <input
          type="url"
          required
          pattern="https://.*"
          title="A link starting with https://"
          maxLength={500}
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className={`${FIELD} mt-1 h-9 font-normal`}
        />
      </label>
      <label className="block text-xs font-semibold">
        What it says (shown)
        <textarea
          required
          minLength={10}
          maxLength={300}
          rows={3}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Only what the source says, in neutral words. No opinions about the artist."
          className={`${FIELD} mt-1 py-2 font-normal`}
        />
      </label>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="h-8 rounded-full bg-ink px-4 text-xs font-semibold text-white hover:bg-accent disabled:opacity-40"
      >
        {busy ? "Saving…" : "Save label"}
      </button>
    </form>
  );
}
