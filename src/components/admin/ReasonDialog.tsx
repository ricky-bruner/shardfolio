"use client";

import { useEffect, useRef, useState } from "react";

/** A moderation action waiting for its reason (and, for the big ones, a typed confirmation). */
export type PendingAction = {
  title: string;
  /** What will happen, in a sentence or two. */
  blurb: string;
  confirmLabel: string;
  /** The reason is optional for this action (dismissing reports). */
  reasonOptional?: boolean;
  /** Placeholder for the reason box. */
  placeholder?: string;
  /** Must be typed exactly to enable the button (deleting an account). */
  typeToConfirm?: string;
  danger?: boolean;
  /** Runs the action; resolves to an error message, or null when it worked. */
  run: (reason: string) => Promise<string | null>;
};

export function ReasonDialog({ action, onDone }: { action: PendingAction | null; onDone: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (action && !d.open) d.showModal();
    if (!action && d.open) d.close();
  }, [action]);

  const reset = () => {
    setReason("");
    setTyped("");
    setError(null);
    setBusy(false);
  };

  if (!action) return <dialog ref={ref} className="hidden" />;

  const ready =
    !busy &&
    (action.reasonOptional || reason.trim().length > 0) &&
    (!action.typeToConfirm || typed.trim() === action.typeToConfirm);

  async function submit() {
    if (!action || !ready) return;
    setBusy(true);
    setError(null);
    const err = await action.run(reason.trim());
    if (err) {
      setError(err);
      setBusy(false);
      return;
    }
    reset();
    onDone(true);
  }

  return (
    <dialog
      ref={ref}
      onClose={() => {
        reset();
        onDone(false);
      }}
      className="m-auto h-fit w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/50"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="p-6"
      >
        <h2 className="font-display text-xl font-bold">{action.title}</h2>
        <p className="mt-2 text-sm text-muted">{action.blurb}</p>
        <label className="mt-4 block text-sm font-semibold">
          Reason{action.reasonOptional ? " (optional)" : ""}
          <textarea
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder={action.placeholder ?? "Kept in the moderation log. The collector doesn't see it."}
            className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-normal outline-none focus:border-accent"
          />
        </label>
        {action.typeToConfirm && (
          <label className="mt-3 block text-sm font-semibold">
            Type <span className="font-mono">{action.typeToConfirm}</span> to confirm
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="mt-1 block h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm font-normal outline-none focus:border-accent"
            />
          </label>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="h-9 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!ready}
            className={`h-9 rounded-full px-4 text-sm font-semibold text-white disabled:opacity-40 ${
              action.danger ? "bg-red-600 hover:bg-red-700" : "bg-ink hover:bg-ink/85"
            }`}
          >
            {busy ? "Working…" : action.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
