"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { contactHref, SUBJECTS } from "@/lib/site";
import { ReportDialog } from "./ReportDialog";

/**
 * "Report this collector": the report form when signed in, otherwise an
 * email to Shardfolio (visitors can't file reports on the site).
 */
export function ReportCollectorLink({ username, className = "" }: { username: string; className?: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) {
    return (
      <a
        href={contactHref(
          `${SUBJECTS.collector}: @${username}`,
          `Collector: @${username}\n\nWhat happened (offers, messages, a deal that went wrong):\n\n`,
        )}
        className={className}
      >
        Report this collector
      </a>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Report this collector
      </button>
      {open && <ReportDialog username={username} onClose={() => setOpen(false)} />}
    </>
  );
}
