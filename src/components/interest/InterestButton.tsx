"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { NO_OFFERING, type Offering, pingKey, sendPing, useInterest, wantsFor, type PingTarget, type Want } from "@/lib/interest";
import { SafetyTips } from "./SafetyTips";
import { TradePicker } from "./TradePicker";

const WANT_LABEL: Record<Want, string> = { buy: "Buy it", trade: "Trade for it" };

/**
 * "I'm interested" on someone else's offer: tells them, with your Discord
 * username, so they can reach out. Nothing for your own offers.
 */
export function InterestButton({
  username,
  name,
  target,
  offer,
  isMine,
  className = "",
}: {
  username: string;
  /** What it's for, in words: "Scarecrow (Rare)" or "Neo Futures (whole set)". */
  name: string;
  target: PingTarget;
  offer: "trade" | "sale" | "either";
  isMine: boolean;
  className?: string;
}) {
  const { ready, user, profile } = useAuth();
  const interest = useInterest(user?.id);
  const [open, setOpen] = useState(false);
  if (isMine || !ready) return null;

  const base = `text-xs font-semibold ${className}`;
  // Signed out: nothing on each offer (the market panel says how pings work).
  if (!user) return null;
  // The dialog stays open after sending, to say what happens next.
  return (
    <>
      {interest.sent?.has(pingKey(username, target)) ? (
        <span className={`${base} text-muted`}>Pinged</span>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={`${base} text-accent hover:underline`}>
          I&rsquo;m interested
        </button>
      )}
      {open && (
        <PingDialog
          username={username}
          name={name}
          target={target}
          offer={offer}
          discord={interest.discord}
          noUsername={!!profile && !profile.username}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function PingDialog({
  username,
  name,
  target,
  offer,
  discord,
  noUsername,
  onClose,
}: {
  username: string;
  name: string;
  target: PingTarget;
  offer: "trade" | "sale" | "either";
  discord: string | null | undefined;
  /** They have no username yet: pings need one, so the collector knows who it is. */
  noUsername: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const wants = wantsFor(offer);
  const [want, setWant] = useState<Want>(wants[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [offering, setOffering] = useState<Offering>(NO_OFFERING);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function send() {
    setBusy(true);
    setError(null);
    const err = await sendPing(username, target, want, offering);
    setBusy(false);
    if (err) setError(err);
    else setDone(true);
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto max-h-[calc(100vh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-paper p-0 text-left text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="space-y-4 p-6">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">
            {done ? "Sent" : `Let @${username} know you're interested`}
          </h2>
          <p className="mt-1 text-sm text-muted">{name}</p>
        </div>

        {done ? (
          <p className="text-sm">
            @{username} will see your ping and your Discord username next time they visit. If they want to go
            ahead, they&rsquo;ll message you on Discord. You can follow it on your{" "}
            <Link href="/interest/#sent" className="font-medium text-accent hover:underline">
              Interest page
            </Link>
            .
          </p>
        ) : noUsername ? (
          <p className="text-sm">
            Pings show the collector who you are, so pick a username on your{" "}
            <Link href="/account/" className="font-medium text-accent hover:underline">
              account page
            </Link>{" "}
            first.
          </p>
        ) : discord === null ? (
          <p className="text-sm">
            Pings share your Discord username so the collector can reach you there. Add it under contacts on your{" "}
            <Link href="/account/" className="font-medium text-accent hover:underline">
              account page
            </Link>{" "}
            first.
          </p>
        ) : (
          <>
            {wants.length > 1 && (
              <div className="flex gap-2">
                {wants.map((w) => (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={want === w}
                    onClick={() => setWant(w)}
                    className={`h-9 rounded-full border px-4 text-sm font-medium ${
                      want === w ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink/30"
                    }`}
                  >
                    {WANT_LABEL[w]}
                  </button>
                ))}
              </div>
            )}
            {want === "trade" && <TradePicker picked={offering} onChange={setOffering} />}
            <p className="text-sm">
              They&rsquo;ll get your Discord username{discord ? <> (<strong>{discord}</strong>)</> : null} and can
              message you there. Shardfolio doesn&rsquo;t carry messages. You&rsquo;ll see here whether they&rsquo;ve
              reached out.
            </p>
            <SafetyTips short />
          </>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="h-9 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:border-ink/30"
          >
            {done || noUsername || discord === null ? "Close" : "Cancel"}
          </button>
          {!done && !noUsername && discord && (
            <button
              type="button"
              disabled={busy}
              onClick={send}
              className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/85 disabled:opacity-50"
            >
              {busy ? "Sending…" : "Send ping"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
