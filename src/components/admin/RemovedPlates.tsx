"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { type LinkChecks, loadLinkChecks, restorePlate, shortDate } from "@/lib/moderation";
import { platePath, plateImage } from "@/lib/plates";
import { ReasonDialog, type PendingAction } from "./ReasonDialog";

const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";

/**
 * Plates the daily link check took down because Displate removed their
 * design, and how the check has been going. Restore one only after seeing
 * the design is still on Displate.
 */
export function RemovedPlates({ onOpenCollector }: { onOpenCollector: (id: string) => void }) {
  const [checks, setChecks] = useState<LinkChecks | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const reload = useCallback(() => {
    loadLinkChecks()
      .then(setChecks)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);

  if (checks === null) return null;
  const last = checks?.runs[0];

  return (
    <section>
      <ReasonDialog
        action={pending}
        onDone={(ok) => {
          setPending(null);
          if (ok) reload();
        }}
      />
      <h2 className="font-display text-2xl font-bold">Removed by Displate</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Once a day each plate&rsquo;s design is looked up on Displate. A design that&rsquo;s gone twice, a day apart,
        is hidden here and its suggesters get a notice. If one is actually still on Displate, restore it: its design
        won&rsquo;t be checked again.
      </p>
      {error ? (
        <p className="mt-4 text-sm text-red-700">{error}</p>
      ) : !checks ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : (
        <>
          <p className="mt-3 text-sm text-muted">
            {last ? (
              <>
                Last check {shortDate(last.started_at)}: {last.checked ?? 0} looked up, {last.removed ?? 0} removed
                {last.error && <span className="text-red-700"> · {last.error}</span>}.
              </>
            ) : (
              "The check hasn't run yet."
            )}
            {checks.missing > 0 && ` ${checks.missing} design${checks.missing === 1 ? "" : "s"} missing once, checked again tomorrow.`}
          </p>
          {checks.removed.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">No removed plates.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {checks.removed.map((r) => (
                <li key={r.plate_id} className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={plateImage(r.image_url, 160)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 shrink-0 rounded-lg bg-night object-contain"
                  />
                  <div className="min-w-0 flex-1">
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
                        {" · removed "}
                        {shortDate(r.removed_at)}
                      </span>
                    </p>
                    <a
                      href={`https://displate.com/displate/${r.displate_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-accent hover:underline"
                    >
                      Check it on Displate ↗
                    </a>
                  </div>
                  <button
                    type="button"
                    className={SMALL_BTN}
                    onClick={() =>
                      setPending({
                        title: `Restore “${r.design_name}”`,
                        blurb:
                          "Only if the design is still on Displate. Every plate of this design comes back, its suggesters are told, and the design isn't checked again.",
                        confirmLabel: "Restore plate",
                        placeholder: "How you checked it's still on Displate",
                        run: (why) => restorePlate(r.plate_id, why),
                      })
                    }
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
