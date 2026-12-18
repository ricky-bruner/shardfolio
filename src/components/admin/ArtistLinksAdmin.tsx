"use client";

import { useCallback, useEffect, useState } from "react";
import { type AdminArtistLink, displateArtistUrl, loadArtistLinks, reviewArtistLink } from "@/lib/artists";
import { shortDate } from "@/lib/moderation";
import { type PendingAction, ReasonDialog } from "./ReasonDialog";

const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";

const STATUS_LABEL = { pending: "Waiting", approved: "Approved", rejected: "Turned down" } as const;

/**
 * Collectors who say they're Displate artists. Check the artist page is
 * theirs (their Shardfolio name or a link back on Displate, or ask them),
 * then approve it: their collector page links to it and backing plates of
 * their designs credit them. Turning one down shows them your note.
 */
export function ArtistLinksAdmin({ onOpenCollector }: { onOpenCollector: (id: string) => void }) {
  const [links, setLinks] = useState<AdminArtistLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const reload = useCallback(() => {
    loadArtistLinks()
      .then((l) => {
        setLinks(l);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!links) return <p className="text-sm text-muted">Loading…</p>;

  const waiting = links.filter((l) => l.status === "pending").length;

  return (
    <div className="space-y-4">
      <ReasonDialog
        action={pending}
        onDone={(ok) => {
          setPending(null);
          if (ok) reload();
        }}
      />
      <div>
        <h2 className="font-display text-2xl font-bold">Displate artist links</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Collectors who sell their own designs on Displate. Open the artist page and check it&rsquo;s theirs before
          approving: then their collector page links to it and backing plates of their designs credit them.
          {waiting > 0 && ` ${waiting} waiting.`}
        </p>
      </div>
      {links.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-sm text-muted">No artist links yet.</p>
      ) : (
        <ul className="space-y-3">
          {links.map((l) => (
            <li
              key={l.user_id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
            >
              <div className="min-w-0">
                <p>
                  <a
                    href={displateArtistUrl(l.artist_nick)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold hover:underline"
                  >
                    displate.com/artist/{l.artist_nick} ↗
                  </a>
                  <span className="text-sm text-muted">
                    {" "}
                    from{" "}
                    <button
                      type="button"
                      onClick={() => onOpenCollector(l.user_id)}
                      className="font-medium text-accent hover:underline"
                    >
                      {l.username ? `@${l.username}` : "a collector"}
                    </button>
                    {" · "}
                    {shortDate(l.updated_at)}
                  </span>
                </p>
                <p className="mt-1 text-sm text-muted">
                  {STATUS_LABEL[l.status]}
                  {l.review_note && `: “${l.review_note}”`} · {l.designs} known design{l.designs === 1 ? "" : "s"},{" "}
                  {l.plates} backing plate{l.plates === 1 ? "" : "s"}
                </p>
                {l.taken_by && (
                  <p className="mt-1 text-sm text-amber-800">Already approved for @{l.taken_by}.</p>
                )}
              </div>
              <div className="flex gap-2">
                {l.status !== "approved" && (
                  <button
                    type="button"
                    disabled={!!l.taken_by}
                    className={SMALL_BTN}
                    onClick={() =>
                      setPending({
                        title: `Approve ${l.artist_nick}`,
                        blurb: `${l.username ? `@${l.username}` : "This collector"}'s page will link to this Displate artist page, and backing plates of its designs will credit them.`,
                        confirmLabel: "Approve",
                        reasonOptional: true,
                        placeholder: "How you checked (optional)",
                        run: (why) => reviewArtistLink(l.user_id, true, why),
                      })
                    }
                  >
                    Approve
                  </button>
                )}
                {l.status !== "rejected" && (
                  <button
                    type="button"
                    className={`${SMALL_BTN} border-red-300 text-red-700 hover:border-red-600`}
                    onClick={() =>
                      setPending({
                        title: l.status === "approved" ? `Withdraw ${l.artist_nick}` : `Turn down ${l.artist_nick}`,
                        blurb:
                          "The collector sees your note in their account settings, and can change the link or send it again.",
                        confirmLabel: l.status === "approved" ? "Withdraw" : "Turn down",
                        placeholder: "We couldn't confirm this artist page is yours…",
                        danger: true,
                        run: (why) => reviewArtistLink(l.user_id, false, why),
                      })
                    }
                  >
                    {l.status === "approved" ? "Withdraw" : "Turn down"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
