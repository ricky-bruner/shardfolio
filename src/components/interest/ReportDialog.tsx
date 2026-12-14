"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { REPORT_REASONS, reportCollector, type ReportReason } from "@/lib/interest";

/**
 * Report a collector to Shardfolio's admins, optionally about one ping.
 * Reports are private: nothing is published, and the collector isn't told
 * who reported them.
 */
export function ReportDialog({
  username,
  pingId = null,
  about,
  onClose,
}: {
  username: string;
  pingId?: number | null;
  /** What the ping was about, shown for context. */
  about?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const ready = !!reason && details.trim().length >= 10 && !busy;

  async function send() {
    if (!reason || !ready) return;
    setBusy(true);
    setError(null);
    const err = await reportCollector(username, reason, details.trim(), pingId);
    setBusy(false);
    if (err) setError(err);
    else setDone(true);
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto max-h-[calc(100vh-2rem)] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-paper p-0 text-left text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="space-y-4 p-6">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">
            {done ? "Report sent" : `Report @${username}`}
          </h2>
          {about && !done && <p className="mt-1 text-sm text-muted">About the ping for {about}</p>}
        </div>

        {done ? (
          <div className="space-y-3 text-sm">
            <p>
              Thanks. An admin will look into it, and may suspend the account and warn the collectors they&rsquo;ve been
              in touch with. We don&rsquo;t publish reports, and @{username} isn&rsquo;t told who sent it.
            </p>
            <p className="text-muted">
              If you&rsquo;ve lost money, open a claim with how you paid (PayPal Goods &amp; Services, your card) as
              soon as you can: they can get it back, Shardfolio can&rsquo;t. Keep your Discord messages and tracking
              details.
            </p>
          </div>
        ) : (
          <>
            <fieldset>
              <legend className="text-sm font-semibold">What happened?</legend>
              <div className="mt-2 space-y-1.5">
                {REPORT_REASONS.map((r) => (
                  <label key={r.value} className="flex items-start gap-2 text-sm">
                    <input
                      type="radio"
                      name="report-reason"
                      value={r.value}
                      checked={reason === r.value}
                      onChange={() => setReason(r.value)}
                      className="mt-0.5"
                    />
                    {r.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="text-sm font-semibold">Tell us more</span>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={2000}
                rows={5}
                placeholder="What was agreed, what happened, dates, and any tracking numbers. Don't include card or bank details."
                className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-ink/40"
              />
              <span className="text-xs text-muted">
                {details.trim().length < 10 ? "A sentence or two, at least." : `${details.length} / 2,000`}
              </span>
            </label>
            <p className="text-xs text-muted">
              Only Shardfolio&rsquo;s admins see reports. We may ask you for screenshots by email. See{" "}
              <Link href="/about/#safety" className="font-medium text-accent hover:underline">
                Trading safely
              </Link>
              .
            </p>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="h-9 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:border-ink/30"
          >
            {done ? "Close" : "Cancel"}
          </button>
          {!done && (
            <button
              type="button"
              disabled={!ready}
              onClick={send}
              className="h-9 rounded-full bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {busy ? "Sending…" : "Send report"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
