"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth";

/** Explains a failed sign-in link (expired or already used). */
export function AuthNotice() {
  const { linkError, clearLinkError } = useAuth();
  if (!linkError) return null;
  return (
    <div role="alert" className="border-b border-amber-200 bg-amber-50">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm text-amber-900 sm:px-6">
        <span>{linkError}</span>
        <Link href="/signin/" onClick={clearLinkError} className="font-medium underline">
          Sign in again
        </Link>
        <button
          type="button"
          onClick={clearLinkError}
          aria-label="Dismiss"
          className="ml-auto text-amber-900/70 hover:text-amber-900"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
