"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LABEL_TEXT, loadAiLabels, loadAiStatement, statementText } from "@/lib/aiReports";
import { useAuth } from "@/lib/auth";
import { AI_RECORDS_OPEN } from "@/lib/site";

/**
 * What's on record about AI, in a line on a detail page, linking to the
 * record. Shows nothing at all when there's no record, so an empty one never
 * reads as a hint. Detail pages only: marks on cards, or a filter, would make
 * the list of labelled art we decided against.
 */
export function RecordLine({
  displateId,
  dark,
  className = "",
  onFollow,
}: {
  displateId: number | null;
  dark?: boolean;
  className?: string;
  /** Runs when the link is followed, to close the panel it's in. */
  onFollow?: () => void;
}) {
  const { profile } = useAuth();
  const allowed = AI_RECORDS_OPEN || profile?.role === "admin";
  const [record, setRecord] = useState<{ id: number; lines: string[] } | null>(null);

  useEffect(() => {
    if (!allowed || !displateId) return;
    let live = true;
    Promise.all([loadAiStatement(displateId), loadAiLabels(displateId)])
      .then(([s, labels]) => {
        if (!live) return;
        const lines = [...(s ? [statementText(s.about_design, s.uses_ai)] : []), ...labels.map((l) => (l.basis === "marker" ? `${LABEL_TEXT.marker}, but these tools can be wrong` : LABEL_TEXT[l.basis]))];
        setRecord({ id: displateId, lines: [...new Set(lines)] });
      })
      // Extra information: the page is fine without it.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [allowed, displateId]);

  if (!allowed || !record || record.id !== displateId || record.lines.length === 0) return null;
  return (
    <p className={`text-sm ${className}`}>
      {record.lines.join(" · ")}{" "}
      <Link
        href={`/ai-art/?d=${displateId}`}
        onClick={onFollow}
        className={`font-medium whitespace-nowrap hover:underline ${dark ? "text-[#c7b4ff]" : "text-accent"}`}
      >
        See the record ›
      </Link>
      {!AI_RECORDS_OPEN && <span className={dark ? "text-white/50" : "text-muted"}> (only admins see this line)</span>}
    </p>
  );
}
