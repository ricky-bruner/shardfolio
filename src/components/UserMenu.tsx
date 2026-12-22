"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useIsSalesLogger } from "@/lib/salesLog";
import { useInterest } from "@/lib/interest";
import { openTour } from "@/lib/guides";

export function UserMenu() {
  const { ready, user, profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const logger = useIsSalesLogger(user?.id);
  const { unread } = useInterest(user?.id);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!ready) return <div className="h-8 w-20" aria-hidden="true" />;

  if (!user) {
    return (
      <Link
        href="/signin/"
        className="rounded-full bg-ink px-4 py-1.5 text-sm font-medium whitespace-nowrap text-white hover:bg-ink/85"
      >
        Sign in
      </Link>
    );
  }

  const name = profile?.username ?? user.email ?? "Account";

  return (
    <div ref={ref} className="relative flex items-center gap-1">
      <Link
        href="/interest/"
        aria-label={unread ? `Interest: ${unread} new` : "Interest"}
        title="Interest in your offers"
        className="relative grid h-8 w-8 place-items-center rounded-full text-ink/70 hover:bg-surface hover:text-ink"
      >
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" strokeLinejoin="round" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" />
        </svg>
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Link>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm font-medium hover:bg-surface"
      >
        <Avatar name={name} />
        <span className="max-w-32 truncate sm:max-lg:sr-only">{name}</span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 mt-2 w-48 overflow-hidden rounded-xl border border-line bg-surface py-1 text-sm shadow-lg"
        >
          <Link
            role="menuitem"
            href="/collection/"
            onClick={() => setOpen(false)}
            className="block px-4 py-2 hover:bg-paper"
          >
            My Collection
          </Link>
          <Link
            role="menuitem"
            href="/account/"
            onClick={() => setOpen(false)}
            className="block px-4 py-2 hover:bg-paper"
          >
            Account settings
          </Link>
          <Link
            role="menuitem"
            href="/interest/"
            onClick={() => setOpen(false)}
            className="block px-4 py-2 hover:bg-paper"
          >
            Interest{unread > 0 && <span className="text-muted"> ({unread} new)</span>}
          </Link>
          {logger && (
            <Link
              role="menuitem"
              href="/log-sales/"
              onClick={() => setOpen(false)}
              className="block px-4 py-2 hover:bg-paper"
            >
              Log sales
            </Link>
          )}
          {profile?.role === "admin" && (
            <Link
              role="menuitem"
              href="/admin/"
              onClick={() => setOpen(false)}
              className="block px-4 py-2 hover:bg-paper"
            >
              Admin
            </Link>
          )}
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setOpen(false);
              openTour();
            }}
            className="block w-full px-4 py-2 text-left hover:bg-paper"
          >
            Getting started
          </button>
          {!profile?.username && (
            <Link
              role="menuitem"
              href="/welcome/"
              onClick={() => setOpen(false)}
              className="block px-4 py-2 hover:bg-paper"
            >
              Choose a username
            </Link>
          )}
          <button
            role="menuitem"
            type="button"
            onClick={async () => {
              setOpen(false);
              await signOut();
            }}
            className="block w-full px-4 py-2 text-left hover:bg-paper"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7c5cff] via-[#5b3cf5] to-[#2f8fd8] font-display font-bold text-white uppercase"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {name.slice(0, 1)}
    </span>
  );
}
