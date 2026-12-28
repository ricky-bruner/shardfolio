"use client";

import Link from "next/link";
import { useState } from "react";
import { type Edition, editionName } from "@/lib/editions";
import { useMyEditions } from "@/lib/myEditions";
import { openCopies } from "./CopiesDialog";

/** On a card: + Own, which becomes a way to your copies, and the wishlist. */
export function EditionTileControls({ edition: e }: { edition: Edition }) {
  const { ready, copiesOf, wishes } = useMyEditions();
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  if (!ready) return null;
  const copies = copiesOf(e.displate_id);
  const owned = copies.length;
  // Just marked here and nothing said about it yet.
  const bare = added && copies.some((c) => c.copy_no === null && !c.condition && c.has_box === null && c.has_certificate === null);
  return (
    <div className="px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {e.status !== "upcoming" && (
          <OwnButton
            edition={e}
            onError={setError}
            onAdded={() => setAdded(true)}
            className={`h-9 flex-1 rounded-full px-3 text-xs font-semibold sm:h-7 sm:flex-none ${
              owned
                ? "bg-accent text-white hover:brightness-110"
                : "border border-ink/15 bg-surface hover:border-ink hover:bg-ink hover:text-white"
            }`}
          />
        )}
        <OfferButton
          edition={e}
          className={`h-9 rounded-full border px-3 text-xs font-semibold sm:h-7 ${
            copiesOf(e.displate_id).some((c) => c.offer)
              ? "border-accent/40 bg-accent-soft text-accent hover:border-accent"
              : "border-ink/15 bg-surface hover:border-ink hover:bg-ink hover:text-white"
          }`}
        />
        {/* Once you own it, only to take it off; its page can still add it. */}
        {(!owned || wishes.has(e.displate_id)) && (
          <WishButton
            edition={e}
            onError={setError}
            className="h-9 min-w-9 justify-center text-xs sm:h-7 sm:min-w-7"
            onClass="border-accent/40 bg-accent-soft text-accent"
            offClass="border-line bg-surface text-muted hover:text-accent"
          />
        )}
      </div>
      {/* Always there, so screen readers announce what appears in it. */}
      <div role="status">
        {bare && (
          <p className="mt-1 text-xs text-muted sm:mt-2">
            Added.{" "}
            <button type="button" onClick={() => openCopies(e)} className="py-2 text-left font-semibold sm:py-0 text-accent hover:underline">
              Add its details ›
            </button>
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** On an edition's own page, on the dark band. */
export function EditionPageControls({ edition: e }: { edition: Edition }) {
  const { signedIn, ready, copiesOf } = useMyEditions();
  const [error, setError] = useState<string | null>(null);
  const light = "border border-white/25 text-white hover:border-white/60 hover:bg-white/5";
  if (!signedIn) {
    return (
      <Link href="/signin/" className={`inline-flex h-11 items-center rounded-full px-6 font-semibold ${light}`}>
        Sign in to track
      </Link>
    );
  }
  if (!ready) return null;
  return (
    <>
      {e.status !== "upcoming" && (
        <OwnButton
          edition={e}
          thenOpen
          onError={setError}
          className={`h-11 rounded-full px-6 font-semibold ${
            copiesOf(e.displate_id).length ? "bg-[#7c5cff] text-white hover:brightness-110" : light
          }`}
        />
      )}
      <OfferButton edition={e} labeled className={`h-11 rounded-full px-6 font-semibold ${light}`} />
      <WishButton
        edition={e}
        labeled
        onError={setError}
        className="h-11 gap-2 px-5 font-semibold"
        onClass="border-[#c7b4ff]/60 bg-white/10 text-[#c7b4ff]"
        offClass="border-white/25 text-white hover:border-white/60 hover:bg-white/5"
      />
      {error && (
        <p role="alert" className="w-full text-sm text-red-300">
          {error}
        </p>
      )}
    </>
  );
}

function OwnButton({
  edition: e,
  className,
  onError,
  onAdded,
  thenOpen = false,
}: {
  edition: Edition;
  className: string;
  onError: (error: string | null) => void;
  onAdded?: () => void;
  /** Open your copies after adding the first, to fill in its number. */
  thenOpen?: boolean;
}) {
  const { copiesOf, addCopy } = useMyEditions();
  const [busy, setBusy] = useState(false);
  const owned = copiesOf(e.displate_id).length;
  const name = editionName(e);
  if (owned) {
    return (
      <button
        type="button"
        onClick={() => openCopies(e)}
        aria-label={`${name}: ${owned} owned. Open your ${owned === 1 ? "copy" : "copies"}`}
        title="Number, condition and more"
        className={className}
      >
        ✓ Owned{owned > 1 && ` ×${owned}`}
      </button>
    );
  }
  return (
    <button
      type="button"
      // Not `disabled`: that would drop keyboard focus just as it turns into "Owned".
      aria-disabled={busy}
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        const error = await addCopy(e.displate_id);
        onError(error);
        setBusy(false);
        if (error) return;
        onAdded?.();
        if (thenOpen) openCopies(e);
      }}
      // Starts with what it says, so "click Own" works by voice.
      aria-label={`Own: mark ${name} as owned`}
      className={`${className} aria-disabled:opacity-60`}
    >
      + Own
    </button>
  );
}

/** Put a copy you own up for trade or sale. Nothing until you own one. */
function OfferButton({ edition: e, className, labeled = false }: { edition: Edition; className: string; labeled?: boolean }) {
  const { copiesOf, canOffer } = useMyEditions();
  const mine = copiesOf(e.displate_id);
  if (!canOffer || !mine.length) return null;
  const offered = mine.some((c) => c.offer);
  return (
    <button
      type="button"
      onClick={() => openCopies(e, true)}
      aria-label={`${offered ? "Change your offer of" : "Offer"} ${editionName(e)}${offered ? "" : " for trade or sale"}`}
      title={offered ? "Change your offer" : "Offer for trade or sale"}
      className={className}
    >
      {!labeled ? "Offer" : offered ? "Change offer" : "Offer for trade or sale"}
    </button>
  );
}

function WishButton({
  edition: e,
  className,
  onClass,
  offClass,
  onError,
  labeled = false,
}: {
  edition: Edition;
  className: string;
  onClass: string;
  offClass: string;
  onError: (error: string | null) => void;
  labeled?: boolean;
}) {
  const { wishes, toggleWish } = useMyEditions();
  const on = wishes.has(e.displate_id);
  const name = editionName(e);
  return (
    <button
      type="button"
      onClick={async () => onError(await toggleWish(e.displate_id))}
      aria-label={on ? `Wishlisted: remove ${name} from wishlist` : `Wishlist: add ${name}`}
      title={on ? "On your wishlist" : "Add to wishlist"}
      className={`inline-flex items-center rounded-full border ${className} ${on ? onClass : offClass}`}
    >
      {/* The same list mark as on shards. */}
      <svg
        width={labeled ? 18 : 14}
        height={labeled ? 18 : 14}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 6h11M9 12h11M9 18h6" />
        {on ? (
          <path d="M3.5 6h.01M3.5 12h.01M16.5 18.2l1.8 1.8 3.2-3.6" />
        ) : (
          <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01M19 15.5v5M16.5 18h5" />
        )}
      </svg>
      {labeled && <span>{on ? "Wishlisted" : "Wishlist"}</span>}
    </button>
  );
}
