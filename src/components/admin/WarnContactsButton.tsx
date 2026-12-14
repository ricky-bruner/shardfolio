"use client";

import { useEffect, useState } from "react";
import { loadPingContacts, warnContacts } from "@/lib/moderation";
import type { PendingAction } from "./ReasonDialog";

/**
 * For a suspended collector: warn everyone they exchanged pings with in the
 * last 90 days. Each gets a notice on their Interest page and in the bell.
 */
export function WarnContactsButton({
  id,
  name,
  className,
  onAsk,
}: {
  id: string;
  name: string;
  className: string;
  onAsk: (a: PendingAction) => void;
}) {
  const [counts, setCounts] = useState<{ contacts: number; warned: number } | null>(null);

  useEffect(() => {
    let live = true;
    loadPingContacts(id).then((c) => live && setCounts(c));
    return () => {
      live = false;
    };
  }, [id]);

  if (!counts) return null;
  const toWarn = counts.contacts - counts.warned;
  if (counts.contacts === 0) return <span className="text-xs text-muted">No pings with anyone in 90 days.</span>;
  if (toWarn <= 0) {
    return (
      <span className="text-xs text-muted">
        {counts.warned === 1 ? "Their 1 ping contact was" : `All ${counts.warned} ping contacts were`} warned.
      </span>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        onAsk({
          title: `Warn ${toWarn === 1 ? "the collector" : `the ${toWarn} collectors`} ${name} was in touch with`,
          blurb: `Everyone who exchanged a ping with ${name} in the last 90 days gets a notice on their Interest page: ${name} has been suspended, don't send anything on an open deal, and how to get money back. The notice names ${name} but gives no reason. Nobody is warned twice.`,
          confirmLabel: "Send warnings",
          danger: true,
          placeholder: "For the log, e.g. reported for not shipping after payment",
          run: async (why) => {
            const err = await warnContacts(id, why);
            if (!err) setCounts({ contacts: counts.contacts, warned: counts.contacts });
            return err;
          },
        })
      }
    >
      Warn {toWarn === 1 ? "1 contact" : `${toWarn} contacts`}
    </button>
  );
}
