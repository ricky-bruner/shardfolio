"use client";

import { useEffect, useState } from "react";

/** "Share": copies a clean link to the page (phones get their share sheet).
 *  Pasted into Discord or a chat app, the link shows its own preview. */
export function ShareButton({
  path,
  title,
  tone = "light",
  label = "Share",
  className = "",
}: {
  /** Site path, e.g. /sets/the-witcher-fantasy-collection/. */
  path: string;
  /** What the phone share sheet calls it. */
  title: string;
  tone?: "light" | "dark" | "link";
  label?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const share = async () => {
    const url = new URL(path, window.location.origin).toString();
    // Phones: the system share sheet (Discord, Messages…). Desktops copy.
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      // Some browsers refuse the clipboard API: the older copy still works there.
      const box = document.createElement("textarea");
      box.value = url;
      box.style.position = "fixed";
      box.style.opacity = "0";
      (document.querySelector("dialog[open]") ?? document.body).appendChild(box);
      box.select();
      const ok = document.execCommand("copy");
      box.remove();
      setState(ok ? "copied" : "failed");
    }
    setTimeout(() => setState("idle"), 1800);
  };
  const look =
    tone === "dark"
      ? "inline-flex h-8 items-center rounded-full border border-white/20 px-3.5 text-sm font-medium text-white/90 hover:border-white/60 hover:bg-white/5"
      : tone === "link"
        ? "text-xs font-medium text-accent hover:underline"
        : "inline-flex h-8 items-center rounded-full border border-ink/15 bg-surface px-3.5 text-sm font-medium hover:border-ink";
  return (
    <button type="button" onClick={share} className={`${look} ${className}`}>
      {state === "copied" ? "Link copied" : state === "failed" ? "Couldn’t copy" : label}
    </button>
  );
}

/** Sets the browser tab's title for pages that only know it once loaded. */
export function DocumentTitle({ title }: { title: string }) {
  useEffect(() => {
    const before = document.title;
    document.title = `${title} · Shardfolio`;
    return () => {
      document.title = before;
    };
  }, [title]);
  return null;
}
