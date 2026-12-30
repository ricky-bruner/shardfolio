"use client";

import { useState } from "react";
import {
  type AiLabel,
  answerAiLabel,
  type AnswerKind,
  type AnswerRole,
  LABEL_TEXT,
  toolLabel,
} from "@/lib/aiReports";
import { CONTACT_EMAIL } from "@/lib/site";

const FIELD = "w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";

/** One sourced label: what it says, where it comes from, and a way to answer it. */
export function LabelCard({ label: l }: { label: AiLabel }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<"hidden" | "waiting" | null>(null);

  if (result === "hidden") {
    return (
      <li role="status" className="rounded-xl border border-line p-4 text-sm">
        Thanks. This label is off the site while an admin checks. We&rsquo;ll write to the email you gave.
      </li>
    );
  }
  return (
    <li className="rounded-xl border border-line p-4">
      <h3 className="text-lg font-semibold">{LABEL_TEXT[l.basis]}</h3>
      <p className="mt-1 text-sm">{l.summary}</p>
      {l.basis === "marker" && (
        <p className="mt-1 text-sm text-muted">
          Found by {l.tool && l.tool !== "other" ? toolLabel(l.tool) : "the tool linked below"}. A marker means an AI
          service handled the image. It doesn&rsquo;t show how much of the work was AI, and tools can be wrong.
        </p>
      )}
      <p className="mt-2 text-sm text-muted">
        <a
          href={l.source_url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="font-medium text-accent hover:underline"
        >
          {l.basis === "marker" ? "See the result" : "See where they said it"} ↗
        </a>{" "}
        · checked {new Date(l.checked_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
      </p>
      {l.reply && (
        <blockquote className="mt-3 border-l-2 border-line pl-3 text-sm">
          <p className="font-semibold">The artist&rsquo;s reply</p>
          <p className="mt-0.5 whitespace-pre-line">{l.reply}</p>
        </blockquote>
      )}
      <div className="mt-3">
        {result ? (
          <p role="status" className="text-sm">
            Thanks. An admin will read it and write to the email you gave.
          </p>
        ) : open ? (
          <AnswerForm id={l.id} onCancel={() => setOpen(false)} onSent={setResult} />
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-accent hover:underline">
            Is this your work, or is this wrong?
          </button>
        )}
      </div>
    </li>
  );
}

function AnswerForm({
  id,
  onCancel,
  onSent,
}: {
  id: number;
  onCancel: () => void;
  onSent: (r: "hidden" | "waiting") => void;
}) {
  const [kind, setKind] = useState<AnswerKind>("dispute");
  const [role, setRole] = useState<AnswerRole>("artist");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await answerAiLabel(id, { kind, role, contact, message, link });
    setBusy(false);
    if ("error" in res) setError(res.error);
    else onSent(res.result);
  }

  return (
    <form onSubmit={submit} className="space-y-4 border-t border-line pt-4">
      <p className="text-sm text-muted">
        You don&rsquo;t need an account. You can also email{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-accent hover:underline">
          {CONTACT_EMAIL}
        </a>
        .
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          What would you like?
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as AnswerKind)}
            className={`${FIELD} select-pill mt-1 h-11 font-normal`}
          >
            <option value="dispute">This label is wrong</option>
            <option value="reply">Add my reply beside it</option>
          </select>
        </label>
        <label className="block text-sm font-semibold">
          Who are you?
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as AnswerRole)}
            className={`${FIELD} select-pill mt-1 h-11 font-normal`}
          >
            <option value="artist">The artist</option>
            <option value="representative">Someone acting for the artist</option>
            <option value="other">Someone else</option>
          </select>
        </label>
      </div>
      <label className="block text-sm font-semibold">
        {kind === "reply" ? "Your reply" : "What’s wrong?"}
        <textarea
          value={message}
          required
          minLength={10}
          maxLength={kind === "reply" ? 500 : 2000}
          rows={4}
          onChange={(e) => setMessage(e.target.value)}
          className={`${FIELD} mt-1 py-2 font-normal`}
        />
        <span className="mt-1 block font-normal text-muted">
          {kind === "reply"
            ? "Once we’ve checked it’s from the artist, it can be shown as you wrote it."
            : role === "other"
              ? "Only admins read this."
              : "Only admins read this. The label comes off the site while we check, unless it’s been checked after a dispute before."}
        </span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          Your email
          <input
            type="email"
            value={contact}
            required
            maxLength={200}
            autoComplete="email"
            onChange={(e) => setContact(e.target.value)}
            className={`${FIELD} mt-1 h-11 font-normal`}
          />
          <span className="mt-1 block font-normal text-muted">Only to answer you. Never shown, and deleted from here afterwards.</span>
        </label>
        <label className="block text-sm font-semibold">
          A link that helps (optional)
          <input
            type="url"
            value={link}
            maxLength={500}
            pattern="https://.*"
            title="A link starting with https://"
            placeholder="https://…"
            onChange={(e) => setLink(e.target.value)}
            className={`${FIELD} mt-1 h-11 font-normal`}
          />
          <span className="mt-1 block font-normal text-muted">Your own site or profile helps us see it&rsquo;s you.</span>
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-40"
        >
          {busy ? "Sending…" : "Send"}
        </button>
        <button type="button" onClick={onCancel} className="h-9 rounded-full px-3 text-sm font-semibold text-muted hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}
