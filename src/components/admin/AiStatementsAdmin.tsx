"use client";

import { type AdminAiStatement, hideAiStatement, statementText } from "@/lib/aiReports";
import { shortDate } from "@/lib/moderation";
import type { PendingAction } from "./ReasonDialog";

/** What approved artists say about their own work. Admins can hide one, never reword it. */
export function AiStatementsAdmin({
  statements,
  onAct,
  onOpenCollector,
}: {
  statements: AdminAiStatement[];
  onAct: (a: PendingAction) => void;
  onOpenCollector: (id: string) => void;
}) {
  if (statements.length === 0) {
    return <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">No statements yet.</p>;
  }
  return (
    <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface">
      {statements.map((s) => (
        <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
          <div className="min-w-0">
            <p className="font-medium">
              {statementText(s.displate_id !== null, s.uses_ai)}
              {s.hidden ? (
                <span className="text-red-700"> · hidden</span>
              ) : (
                !s.stands && <span className="text-red-700"> · not showing: their artist page isn&rsquo;t approved now</span>
              )}
            </p>
            {s.note && <p className="mt-0.5 break-words whitespace-pre-line">{s.note}</p>}
            <p className="mt-1 text-xs text-muted">
              {s.displate_id !== null && (
                <>
                  <a
                    href={`https://displate.com/displate/${s.displate_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                  >
                    {s.design_name} ↗
                  </a>{" "}
                  ·{" "}
                </>
              )}
              {s.artist_nick} on Displate ·{" "}
              <button type="button" onClick={() => onOpenCollector(s.user_id)} className="text-accent hover:underline">
                {s.username ? `@${s.username}` : "No username"}
              </button>{" "}
              · {shortDate(s.updated_at)}
            </p>
          </div>
          <button
            type="button"
            className="h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink"
            onClick={() =>
              onAct({
                title: s.hidden ? "Show this statement again" : "Hide this statement",
                blurb: s.hidden
                  ? "It goes back on their designs’ records."
                  : "For spam, abuse or a page that isn’t theirs, not because you doubt it. They’ll see it’s hidden, and editing it doesn’t bring it back.",
                confirmLabel: s.hidden ? "Show" : "Hide",
                danger: !s.hidden,
                run: (why) => hideAiStatement(s.id, !s.hidden, why),
              })
            }
          >
            {s.hidden ? "Show" : "Hide"}
          </button>
        </li>
      ))}
    </ul>
  );
}
