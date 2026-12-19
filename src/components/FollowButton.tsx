"use client";

import Link from "next/link";
import { useState } from "react";
import { useFollowing } from "@/lib/follows";

/**
 * Follow or unfollow a collector. Follows are private, so the button says
 * nothing about who else follows them. Signed out, it offers sign-in where
 * asked (`signInPrompt`) and otherwise shows nothing.
 */
export function FollowButton({
  username,
  tone = "light",
  signInPrompt = false,
  className = "",
}: {
  username: string;
  tone?: "light" | "dark";
  signInPrompt?: boolean;
  className?: string;
}) {
  const { signedIn, loaded, isFollowing, setFollowing } = useFollowing();
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState(false);

  if (!signedIn) {
    if (!signInPrompt) return null;
    return (
      <Link
        href="/signin/"
        className={
          tone === "dark"
            ? `text-xs font-medium text-white/60 hover:text-white hover:underline ${className}`
            : `text-xs font-medium text-accent hover:underline ${className}`
        }
      >
        Sign in to follow
      </Link>
    );
  }

  const on = isFollowing(username);
  const look = on
    ? tone === "dark"
      ? "border-white/20 bg-white/10 text-white hover:border-red-300/60 hover:text-red-100"
      : "border-ink/15 bg-ink/5 text-ink hover:border-red-300 hover:text-red-700"
    : tone === "dark"
      ? "border-white bg-white text-ink hover:bg-white/90"
      : "border-ink bg-ink text-white hover:bg-ink/85";

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <button
        type="button"
        disabled={!loaded}
        aria-pressed={on}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          setError(null);
          setHover(false); // say what just changed; "Unfollow" waits for the next hover
          const err = await setFollowing(username, !on);
          if (err) setError(err);
        }}
        className={`inline-flex h-8 min-w-[5.5rem] items-center justify-center rounded-full border px-3.5 text-sm font-semibold transition-colors disabled:opacity-50 ${look}`}
      >
        {on ? (hover ? "Unfollow" : "Following") : "Follow"}
      </button>
      {error && (
        <span role="status" className={`text-xs ${tone === "dark" ? "text-red-200" : "text-red-600"}`}>
          {error}
        </span>
      )}
    </span>
  );
}
