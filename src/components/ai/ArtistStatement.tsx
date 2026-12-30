"use client";

import { useState } from "react";
import {
  type AiStatement,
  type AiUse,
  MAX_AI_NOTE,
  type MyAiStatement,
  saveAiStatement,
  statementText,
} from "@/lib/aiReports";
import { displateArtistUrl } from "@/lib/artists";
import { CONTACT_EMAIL } from "@/lib/site";

const day = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** The artist's own words on a design's record. */
export function StatementCard({ statement: s }: { statement: AiStatement }) {
  return (
    <li className="rounded-xl border border-line p-4">
      <h3 className="text-lg font-semibold">{statementText(s.about_design, s.uses_ai)}</h3>
      {s.note && <p className="mt-1 text-sm break-words whitespace-pre-line">{s.note}</p>}
      <p className="mt-2 text-sm text-muted">
        {s.about_design ? "Said here" : "Said here about all their work, not this design in particular,"} by{" "}
        <a
          href={displateArtistUrl(s.artist_nick)}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent hover:underline"
        >
          {s.artist_nick} ↗
        </a>
        , whose Displate artist page we&rsquo;ve checked · {day(s.updated_at)}
      </p>
    </li>
  );
}

/** Your statement about one design, or about all your work when displateId is null. */
export function MyStatement({
  displateId,
  current,
  onSaved,
}: {
  displateId: number | null;
  current: MyAiStatement | undefined;
  onSaved: () => void;
}) {
  const about = displateId !== null;
  const [open, setOpen] = useState(false);
  const [use, setUse] = useState<AiUse | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options: { value: AiUse; label: string }[] = about
    ? [
        { value: "none", label: "No AI was used" },
        { value: "yes", label: "AI was used" },
      ]
    : [
        { value: "none", label: "I don’t use AI in any of my work" },
        { value: "some", label: "I use AI in some of my work" },
        { value: "yes", label: "I use AI in all of my work" },
      ];

  async function save(answer: AiUse | null) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const err = await saveAiStatement(displateId, answer, note);
    setBusy(false);
    if (err) return setError(err);
    setOpen(false);
    onSaved();
  }

  if (!open) {
    return (
      <div className="text-sm">
        {current && <p className="font-semibold">{options.find((o) => o.value === current.uses_ai)?.label}</p>}
        {current?.note && <p className="mt-0.5 break-words whitespace-pre-line">{current.note}</p>}
        {current?.hidden && (
          <p className="mt-1 text-red-700">
            An admin has hidden this, so it isn&rsquo;t showing. Email {CONTACT_EMAIL} if that&rsquo;s wrong.
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setUse(current?.uses_ai ?? null);
            setNote(current?.note ?? "");
            setError(null);
            setOpen(true);
          }}
          className={`h-9 rounded-full border border-line px-4 font-semibold hover:border-ink ${current ? "mt-3" : ""}`}
        >
          {current ? "Change" : about ? "Say how you made this one" : "Say whether you use AI"}
        </button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (use) save(use);
      }}
      className="space-y-4"
    >
      <fieldset>
        <legend className="text-sm font-semibold">{about ? "Was AI used to make this design?" : "Do you use AI in your work?"}</legend>
        <div className="mt-2 space-y-2">
          {options.map((o) => (
            <label
              key={o.value}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-sm font-medium ${use === o.value ? "border-ink" : "border-line hover:border-ink"}`}
            >
              <input
                type="radio"
                name={`ai-use-${displateId ?? "all"}`}
                checked={use === o.value}
                onChange={() => setUse(o.value)}
              />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-semibold">
        In your own words (optional)
        <textarea
          value={note}
          rows={3}
          maxLength={MAX_AI_NOTE}
          onChange={(e) => setNote(e.target.value)}
          placeholder="How you work, or which part AI played."
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-normal outline-none focus:border-accent"
        />
      </label>
      <p className="text-sm text-muted">
        It shows with your artist name on {about ? "this design’s record" : "the record of each of your designs, unless you’ve said something about that one"}
        . You can change it or take it back.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!use || busy}
          className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save"}
        </button>
        {current && !current.hidden && (
          <button
            type="button"
            disabled={busy}
            onClick={() => save(null)}
            className="h-9 rounded-full border border-line px-4 text-sm font-semibold hover:border-ink disabled:opacity-40"
          >
            Take it back
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="h-9 rounded-full px-3 text-sm font-semibold text-muted hover:text-ink"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
