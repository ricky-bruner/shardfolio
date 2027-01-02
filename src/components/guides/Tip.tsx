"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { markGuideSeen, useGuides, type GuideId } from "@/lib/guides";

/**
 * A one-time note where a feature is used. Once dismissed it stays gone,
 * on this browser and (signed in) on the account.
 */
export function Tip({
  id,
  title,
  children,
  signedIn = true,
  fold = false,
  className = "",
}: {
  id: GuideId;
  title: string;
  children: React.ReactNode;
  /** true: only signed-in collectors; false: only visitors; null: everyone. */
  signedIn?: boolean | null;
  /** Phones show just the title until it's tapped, where a tip would push the page's own content down. */
  fold?: boolean;
  className?: string;
}) {
  const { ready, user } = useAuth();
  const { loaded, seen } = useGuides();
  const [open, setOpen] = useState(false);
  if (!ready || !loaded || seen(id)) return null;
  if (signedIn !== null && signedIn !== !!user) return null;

  return (
    <aside
      aria-label={title}
      className={`flex items-start gap-3 rounded-xl border border-accent/25 bg-accent-soft/50 px-4 text-sm ${
        fold && !open ? "py-3 max-sm:items-center max-sm:py-2" : "py-3"
      } ${className}`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 text-accent ${fold && !open ? "sm:mt-0.5" : "mt-0.5"}`}>
        <path
          d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="min-w-0 flex-1">
        {fold && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex w-full items-center gap-1.5 py-0.5 text-left font-semibold sm:hidden"
          >
            {title}
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        )}
        <p className={`font-semibold ${fold ? "max-sm:hidden" : ""}`}>{title}</p>
        <div className={`mt-0.5 text-muted ${fold && !open ? "max-sm:hidden" : ""}`}>{children}</div>
      </div>
      <button
        type="button"
        onClick={() => void markGuideSeen(id)}
        className="shrink-0 rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold hover:border-ink"
      >
        Got it
      </button>
    </aside>
  );
}
