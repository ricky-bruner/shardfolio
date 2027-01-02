"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AiFreeSeal } from "@/components/artists/AiFreeSeal";
import { artistPath, loadMyAiFree, type MyAiFree, saveAiFree } from "@/lib/artists";
import { CONTACT_EMAIL } from "@/lib/site";

/** For an artist whose page is approved: say you don't use AI, and wear the seal. */
export function AiFreeClaim() {
  // Undefined: loading, or not available; null: their page isn't on the verified list.
  const [mine, setMine] = useState<MyAiFree | null | undefined>(undefined);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadMyAiFree().then((m) => live && setMine(m));
    return () => {
      live = false;
    };
  }, []);

  async function save(say: boolean) {
    setBusy(true);
    setError(null);
    const failed = await saveAiFree(say);
    if (failed) setError(failed);
    else {
      setSure(false);
      setMine(await loadMyAiFree());
    }
    setBusy(false);
  }

  if (mine === undefined) return null;
  const said = !!mine?.said_at && !mine.removed;

  return (
    <section className="mt-6 flex gap-5 border-t border-line pt-6">
      <AiFreeSeal className={`hidden size-20 shrink-0 sm:block ${said || mine?.source ? "" : "opacity-60 grayscale"}`} />
      <div className="min-w-0 flex-1 text-sm">
        <h3 className="text-base font-semibold">AI Free seal</h3>
        {mine === null ? (
          <p className="mt-1 text-muted">
            Artists on Displate&rsquo;s verified list have a page here that can carry an AI Free seal. Yours isn&rsquo;t on
            that list yet.
          </p>
        ) : mine.removed ? (
          <p className="mt-1 text-red-700">
            An admin has removed your seal. If that&rsquo;s wrong, email {CONTACT_EMAIL}.
          </p>
        ) : said ? (
          <>
            <p className="mt-1">
              You&rsquo;ve said you don&rsquo;t use AI in any of your work.{" "}
              {mine.source === "artist" ? "Your page carries the seal." : "The seal isn’t showing right now."}{" "}
              <Link href={artistPath(mine.nick)} className="font-medium text-accent hover:underline">
                See your page
              </Link>
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => save(false)}
              className="mt-3 h-9 rounded-full border border-line px-4 font-semibold hover:border-ink disabled:opacity-40"
            >
              {busy ? "Saving…" : "Take it back"}
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-muted">
              {mine.source === "admin"
                ? "We’ve given your page the seal. Say it yourself and it shows as your own word."
                : "If you don’t use AI in your work, your page here can carry this seal."}{" "}
              It&rsquo;s public, and you can take it back any time.
            </p>
            <label className="mt-3 flex cursor-pointer items-start gap-3 font-medium">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5" />
              I don&rsquo;t use generative AI to make any part of any artwork I sell on Displate.
            </label>
            <button
              type="button"
              disabled={!sure || busy}
              onClick={() => save(true)}
              className="mt-3 h-9 rounded-full bg-ink px-4 font-semibold text-white hover:bg-accent disabled:opacity-40"
            >
              {busy ? "Saving…" : "Add the seal to my page"}
            </button>
          </>
        )}
        {error && (
          <p role="alert" className="mt-3 text-red-700">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
