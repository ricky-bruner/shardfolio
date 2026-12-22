"use client";

import { type Edition, editionDate, editionStatus } from "@/lib/editions";
import { timeAgo } from "@/lib/ideas";
import { useLiveEditions } from "./useLiveEditions";

/** Where an edition's sale stands today, on its page. Pass a stable `editions`
 *  array holding just this one. */
export function EditionSale({ editions }: { editions: Edition[] }) {
  const e = useLiveEditions(editions)[0];
  return (
    <div>
      <p className={`text-lg font-semibold ${e.status === "active" ? "text-emerald-300" : "text-white"}`}>{editionStatus(e)}</p>
      {e.status === "active" && (
        <p className="mt-0.5 text-sm text-white/60" suppressHydrationWarning>
          Checked {timeAgo(e.checked_at)}.{e.ends_at && ` On sale until ${editionDate(e.ends_at)}, or until it's gone.`}
        </p>
      )}
    </div>
  );
}
