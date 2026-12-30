"use client";

import { type Edition, editionDate, editionOpens, editionStatus } from "@/lib/editions";
import { timeAgo } from "@/lib/ideas";
import { useLiveEditions, useLocalTime } from "./useLiveEditions";

/** Where an edition's sale stands today, on its page. Pass a stable `editions`
 *  array holding just this one. */
export function EditionSale({ editions }: { editions: Edition[] }) {
  const e = useLiveEditions(editions)[0];
  const local = useLocalTime();
  const selling = e.status === "active" || e.status === "early";
  return (
    <div>
      <p className={`text-lg font-semibold ${selling ? "text-emerald-300" : "text-white"}`}>{editionStatus(e, local)}</p>
      {selling && (
        <p className="mt-0.5 text-sm text-white/60" suppressHydrationWarning>
          Checked {timeAgo(e.checked_at)}.
          {e.status === "early"
            ? ` Opens to everyone ${editionOpens(e.released_at, local)}.`
            : e.ends_at && ` On sale until ${editionDate(e.ends_at, "day", local)}, or until it's gone.`}
        </p>
      )}
    </div>
  );
}

/** Its release date in the reader's own time, with the hour until it opens to
 *  everyone. Typed-in dates and conventions' stay as they are: only the day is known. */
export function EditionReleased({ editions }: { editions: Edition[] }) {
  const e = useLiveEditions(editions)[0];
  const local = useLocalTime();
  if (e.status === "upcoming" || e.status === "early") return editionOpens(e.released_at, local);
  return editionDate(e.released_at, e.released_to, local && e.released_to === "day" && !e.by_hand && !e.event);
}
