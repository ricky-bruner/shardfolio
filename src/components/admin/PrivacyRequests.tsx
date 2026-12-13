"use client";

import { useCallback, useEffect, useState } from "react";
import { exportCollector, loadExportHistory, shortDate, type CollectorRow, type ExportRecord } from "@/lib/moderation";
import { CONTACT_EMAIL } from "@/lib/site";
import { CollectorSearch } from "./CollectorSearch";

/** Answer privacy requests: export a collector's data, and keep a record of it. */
export function PrivacyRequests({ onOpenCollector }: { onOpenCollector: (id: string) => void }) {
  const [picked, setPicked] = useState<CollectorRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<ExportRecord[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const reloadHistory = useCallback(() => {
    loadExportHistory()
      .then(setHistory)
      .catch((e) => setHistoryError(e.message));
  }, []);
  useEffect(reloadHistory, [reloadHistory]);

  async function runExport() {
    if (!picked) return;
    setBusy(true);
    setMessage(null);
    const err = await exportCollector(picked.id, picked.username);
    setBusy(false);
    if (err) setMessage({ ok: false, text: `Couldn't export: ${err}` });
    else {
      setMessage({
        ok: true,
        text: `Downloaded. Reply to their request from ${CONTACT_EMAIL} with the ZIP attached, then delete your copy.`,
      });
      reloadHistory();
    }
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <CollectorSearch
          selected={picked?.id ?? null}
          onSelect={(r) => {
            setPicked(r);
            setMessage(null);
          }}
        />

        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-surface p-5">
            {picked ? (
              <>
                <h2 className="font-display text-2xl font-bold">
                  {picked.username ? `@${picked.username}` : <span className="text-muted">No username yet</span>}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {picked.email} · joined {shortDate(picked.created_at)}
                </p>
                <p className="mt-3 max-w-2xl text-sm">
                  Check the request came from <strong>{picked.email}</strong> before sending anything. If it came from
                  another address, ask them to write from the one on their account.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void runExport()}
                    disabled={busy}
                    className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/85 disabled:opacity-50"
                  >
                    {busy ? "Exporting…" : "Export their data (.zip)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCollector(picked.id)}
                    className="h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink"
                  >
                    Open in Collectors
                  </button>
                </div>
                {message && (
                  <p className={`mt-3 text-sm ${message.ok ? "text-muted" : "text-red-600"}`} role="status">
                    {message.text}
                  </p>
                )}
              </>
            ) : (
              <>
                <h2 className="font-display text-2xl font-bold">Privacy requests</h2>
                <p className="mt-1 text-sm text-muted">Pick the collector who wrote in.</p>
              </>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 text-sm">
            <h3 className="font-display text-lg font-bold">Answering a request</h3>
            <p className="mt-1 text-muted">
              The Privacy Policy promises an answer within 30 days. Requests arrive with the subject
              &ldquo;Privacy request&rdquo;.
            </p>
            <dl className="mt-3 grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <dt className="font-semibold">A copy of their data</dt>
              <dd>
                Export it here and email the ZIP. It holds <span className="font-mono">data.json</span> (everything, for
                programs), a CSV per kind of data (for spreadsheets) and a README saying what each file is.
              </dd>
              <dt className="font-semibold">A correction</dt>
              <dd>
                Most things they can change themselves on their account page; point them there. For anything else, use
                Open in Collectors.
              </dd>
              <dt className="font-semibold">Deletion</dt>
              <dd>
                They can delete their own account from the account page. If they ask you to, use Open in Collectors →
                Delete account.
              </dd>
              <dt className="font-semibold">Under 13</dt>
              <dd>Delete the account (Open in Collectors → Delete account).</dd>
            </dl>
          </section>
        </div>
      </div>

      <section>
        <h2 className="font-display text-2xl font-bold">Export history</h2>
        <p className="mt-1 text-sm text-muted">
          Every export, so there&rsquo;s a record of when each request was answered. Kept after an account is deleted.
        </p>
        {historyError && <p className="mt-3 text-sm text-red-600">Couldn&apos;t load the history: {historyError}</p>}
        {!history && !historyError && <p className="mt-3 text-sm text-muted">Loading…</p>}
        {history && history.length === 0 && (
          <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">No exports yet.</p>
        )}
        {history && history.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-semibold">Collector</th>
                  <th className="px-4 py-2 font-semibold">Exported</th>
                  <th className="px-4 py-2 font-semibold">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2">
                      {h.username ? `@${h.username}` : "No username"}
                      {!h.user_id && <span className="text-muted"> · account deleted</span>}
                    </td>
                    <td className="px-4 py-2">{shortDate(h.created_at)}</td>
                    <td className="px-4 py-2 text-muted">{h.admin ? `@${h.admin}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
