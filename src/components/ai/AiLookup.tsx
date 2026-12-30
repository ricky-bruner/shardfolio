"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageBand } from "@/components/PageBand";
import {
  AI_BASES,
  AI_TOOLS,
  type AiBasis,
  type AiLabel,
  type AiStatement,
  type AiTool,
  basisLabel,
  displateIdFrom,
  editionDesign,
  knownDesign,
  loadAiLabels,
  loadAiStatement,
  loadMyAiStatements,
  loadMyAiReports,
  MAX_AI_DETAILS,
  type MyAiReport,
  type MyAiStatement,
  sendAiReport,
} from "@/lib/aiReports";
import { loadApprovedArtist } from "@/lib/artists";
import { useAuth } from "@/lib/auth";
import { type DesignRef, resolveDisplateLink } from "@/lib/ideas";
import { plateImage } from "@/lib/plates";
import { AI_RECORDS_OPEN } from "@/lib/site";
import { MyStatement, StatementCard } from "./ArtistStatement";
import { LabelCard } from "./LabelCard";
import { FindingFields, useFinding } from "./MarkerFinding";

type Found = { displateId: number; design: DesignRef | null; labels: AiLabel[]; statement: AiStatement | null };

const FIELD = "w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** The page, for admins only until AI art records open. */
export function AiLookup() {
  const { ready, profile } = useAuth();
  if (!AI_RECORDS_OPEN && profile?.role !== "admin") {
    return (
      <PageBand className="py-10 sm:py-16">
        {ready ? (
          <>
            <h1 className="font-display text-3xl font-bold">Not open yet</h1>
            <p className="mt-2 text-white/60">
              There&rsquo;s nothing to see on this page yet.{" "}
              <Link href="/" className="font-medium text-[#c7b4ff] hover:underline">
                Back to the home page
              </Link>
            </p>
          </>
        ) : (
          <p className="text-white/60">Loading…</p>
        )}
      </PageBand>
    );
  }
  return <Lookup />;
}

/** Look up a Displate link: what's on record about AI, and a private way to add to it. */
function Lookup() {
  const { ready, user } = useAuth();
  const [link, setLink] = useState("");
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<MyAiReport[]>([]);
  const [sent, setSent] = useState(0);
  // Set when an admin has approved your Displate artist page.
  const [artist, setArtist] = useState<string | null>(null);
  const [said, setSaid] = useState<MyAiStatement[]>([]);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let live = true;
    loadMyAiReports().then((r) => live && setMine(r));
    loadApprovedArtist(userId).then((n) => live && setArtist(n));
    loadMyAiStatements().then((s) => live && setSaid(s));
    return () => {
      live = false;
    };
  }, [userId, sent]);

  // A link to one design's record: /ai-art/?d=7297157
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("d"));
    if (!Number.isSafeInteger(id) || id <= 0) return;
    let live = true;
    Promise.all([knownDesign(id), loadAiLabels(id), loadAiStatement(id)])
      .then(([design, labels, statement]) => {
        if (!live) return;
        setLink(`https://displate.com/displate/${id}`);
        setFound({ displateId: id, design, labels, statement });
      })
      .catch(() => live && setError("Couldn’t load that record. Try refreshing the page."));
    return () => {
      live = false;
    };
  }, []);

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    if (!link.trim() || looking) return;
    const id = displateIdFrom(link);
    if (!id) return setError("That isn’t a link to a design or Limited Edition on Displate (displate.com/displate/…).");
    setLooking(true);
    setError(null);
    setFound(null);
    try {
      // Asking Displate about a new design takes an account; the record doesn't.
      // Editions come from Shardfolio's own list, so they never need Displate.
      const [edition, labels] = await Promise.all([user ? editionDesign(id) : null, loadAiLabels(id)]);
      let design = edition ?? (await knownDesign(id));
      if (user && !design) {
        const res = await resolveDisplateLink(`https://displate.com/displate/${id}`);
        if (!res.design) return setError(res.error ?? "Couldn’t look up that link.");
        design = res.design;
      }
      // After the look-up: a design that's new here has only just been added.
      const statement = await loadAiStatement(id);
      setFound({ displateId: id, design, labels, statement });
      window.history.replaceState(null, "", `?d=${id}`);
    } catch {
      setError("Couldn’t look that up. Try again in a moment.");
    } finally {
      setLooking(false);
    }
  }

  /** Your statements changed: show them again, on the open record too. */
  async function onSaid() {
    setSent((n) => n + 1);
    if (!found) return;
    const id = found.displateId;
    const statement = await loadAiStatement(id).catch(() => null);
    setFound((f) => (f?.displateId === id ? { ...f, statement } : f));
  }

  return (
    <>
      <PageBand className="py-6 sm:py-10">
        <h1 className="font-display text-4xl font-extrabold tracking-tight sm:text-5xl">AI art records</h1>
        <p className="mt-3 max-w-2xl text-white/60">
          Look up a Displate design to see what&rsquo;s on record about AI, and where it comes from. Shardfolio records
          sources. It doesn&rsquo;t judge art by how it looks.
        </p>
        {!AI_RECORDS_OPEN && (
          <p className="mt-3 text-sm font-medium text-[#c7b4ff]">Hidden: only admins can open this page.</p>
        )}
      </PageBand>
      <div className="mx-auto max-w-3xl space-y-10 px-4 py-10 sm:px-6">
        <form onSubmit={lookUp}>
          <label htmlFor="ai-link" className="text-sm font-semibold">
            Displate link
          </label>
          <p className="text-sm text-muted">The page of a design or Limited Edition on displate.com, like displate.com/displate/1234567.</p>
          <div className="mt-2 flex gap-2">
            <input
              id="ai-link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://displate.com/displate/…"
              className={`${FIELD} h-11`}
            />
            <button
              type="submit"
              disabled={!ready || looking || !link.trim()}
              className="h-11 shrink-0 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-40"
            >
              {looking ? "Looking…" : "Look up"}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {error}
            </p>
          )}
        </form>

        {found && (
          <DesignRecord
            key={found.displateId}
            found={found}
            signedIn={!!user}
            onSent={() => setSent((n) => n + 1)}
            mine={
              artist && found.design?.id && found.design.artist_nick?.toLowerCase() === artist.toLowerCase() ? (
                <MyStatement
                  displateId={found.displateId}
                  current={said.find((s) => s.displate_id === found.displateId)}
                  onSaved={onSaid}
                />
              ) : null
            }
          />
        )}

        {user && artist && (
          <section>
            <h2 className="font-display text-xl font-bold">About your own work</h2>
            <p className="mt-1 text-sm text-muted">
              You&rsquo;re the approved artist for {artist}. Look up one of your designs above to say how you made that
              one.
            </p>
            <div className="mt-3 rounded-2xl border border-line bg-surface p-4">
              <MyStatement displateId={null} current={said.find((s) => s.displate_id === null)} onSaved={onSaid} />
            </div>
            {said.some((s) => s.displate_id !== null) && (
              <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
                {said
                  .filter((s) => s.displate_id !== null)
                  .map((s) => (
                    <li key={s.displate_id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                      <a href={`/ai-art/?d=${s.displate_id}`} className="font-semibold hover:underline">
                        {s.design_name}
                      </a>
                      <span>
                        {s.uses_ai === "none" ? "No AI was used" : "AI was used"}
                        {s.hidden && <span className="text-red-700"> · hidden by an admin</span>}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </section>
        )}

        {user && mine.length > 0 && (
          <section>
            <h2 className="font-display text-xl font-bold">Your reports</h2>
            <p className="mt-1 text-sm text-muted">Only you and Shardfolio&rsquo;s admins can see these.</p>
            <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
              {mine.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span>
                    <a
                      href={`https://displate.com/displate/${r.displate_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold hover:underline"
                    >
                      {r.design_name}
                    </a>
                    <span className="text-muted">
                      {" "}
                      · {basisLabel(r.basis)} · {day(r.created_at)}
                    </span>
                  </span>
                  <span className="font-medium">
                    {r.decision === "sourced" ? "Source checked" : r.decision ? "Not enough to go on" : "Waiting for review"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function DesignRecord({
  found,
  signedIn,
  onSent,
  mine,
}: {
  found: Found;
  signedIn: boolean;
  onSent: () => void;
  /** The artist's own form, when this is their design. */
  mine: React.ReactNode;
}) {
  const { design, displateId, labels, statement } = found;
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex gap-4 sm:gap-6">
        {design?.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={plateImage(design.image_url, 400)}
            alt=""
            referrerPolicy="no-referrer"
            className="h-36 w-28 shrink-0 rounded-lg bg-night object-contain sm:h-48 sm:w-36"
          />
        )}
        <div className="min-w-0">
          <h2 className="font-display text-xl leading-tight font-bold sm:text-2xl">
            {design?.name ?? `Displate design ${displateId}`}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {design && <>{design.brand_name ?? design.artist_name ?? design.artist_nick ?? "Displate artist"} · </>}
            <a
              href={`https://displate.com/displate/${displateId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent hover:underline"
            >
              View on Displate ↗
            </a>
          </p>
          {labels.length === 0 && !statement && (
            <>
              <p className="mt-4 text-lg font-semibold">Nothing on record</p>
              <p className="mt-1 text-sm text-muted">
                That doesn&rsquo;t mean AI was used, or that it wasn&rsquo;t. Shardfolio just has no source to show.
              </p>
            </>
          )}
        </div>
      </div>
      {(labels.length > 0 || statement) && (
        <ul className="mt-5 space-y-3">
          {statement && <StatementCard statement={statement} />}
          {labels.map((l) => (
            <LabelCard key={l.id} label={l} />
          ))}
        </ul>
      )}
      {mine && (
        <div className="mt-5 border-t border-line pt-4">
          <h3 className="mb-2 text-sm font-semibold">This is your design</h3>
          {mine}
        </div>
      )}
      <div className="mt-5 border-t border-line pt-4">
        {done ? (
          <p role="status" className="text-sm">
            Thanks. An admin will check the source. Your report stays private either way.
          </p>
        ) : !signedIn ? (
          <p className="text-sm text-muted">
            Have a source to add?{" "}
            <Link href="/signin/" className="font-medium text-accent hover:underline">
              Sign in
            </Link>{" "}
            and look the design up again.
          </p>
        ) : !design?.id ? (
          <p className="text-sm text-muted">Have a source to add? Choose Look up first.</p>
        ) : open ? (
          <ReportForm
            design={design}
            onCancel={() => setOpen(false)}
            onSent={() => {
              setDone(true);
              onSent();
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="h-9 rounded-full border border-line px-4 text-sm font-semibold hover:border-ink"
          >
            I have a source
          </button>
        )}
      </div>
    </section>
  );
}

function ReportForm({ design, onCancel, onSent }: { design: DesignRef; onCancel: () => void; onSent: () => void }) {
  const [basis, setBasis] = useState<AiBasis | null>(null);
  const [tool, setTool] = useState<AiTool | "">("");
  const [source, setSource] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const marker = basis === "marker";
  const { draft, setDraft, finding } = useFinding(null, tool || null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!basis || busy) return;
    setBusy(true);
    setError(null);
    const err = await sendAiReport({ design_ref_id: design.id, basis, source_url: source, tool: tool || null, details, finding });
    setBusy(false);
    if (err) setError(err);
    else onSent();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset>
        <legend className="text-sm font-semibold">What did you find?</legend>
        <div className="mt-2 space-y-2">
          {AI_BASES.map((b) => (
            <label
              key={b.value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-2.5 text-sm ${basis === b.value ? "border-ink" : "border-line hover:border-ink"}`}
            >
              <input
                type="radio"
                name="ai-basis"
                checked={basis === b.value}
                onChange={() => setBasis(b.value)}
                className="mt-1"
              />
              <span>
                <span className="font-semibold">{b.label}</span>
                <span className="block text-muted">{b.hint}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">
          Thinking it looks like AI isn&rsquo;t enough: people often get that wrong, and it can hurt a real artist.
        </p>
      </fieldset>
      {basis && (
        <>
          {marker && (
            <label className="block text-sm font-semibold">
              Which tool?
              <select
                value={tool}
                required
                onChange={(e) => setTool(e.target.value as AiTool | "")}
                className={`${FIELD} select-pill mt-1 h-11 font-normal`}
              >
                <option value="">Pick a tool</option>
                {AI_TOOLS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block font-normal text-muted">
                It has to find an actual watermark or label. A score, like &ldquo;87% likely AI&rdquo;, is a guess, not a marker.
              </span>
            </label>
          )}
          {marker && tool && <FindingFields tool={tool} draft={draft} onChange={setDraft} />}
          <label className="block text-sm font-semibold">
            {marker ? "Link to the result (optional)" : "Link to where they say it"}
            <input
              type="url"
              value={source}
              required={!marker}
              maxLength={500}
              pattern="https://.*"
              title="A link starting with https://"
              onChange={(e) => setSource(e.target.value)}
              placeholder="https://…"
              className={`${FIELD} mt-1 h-11 font-normal`}
            />
          </label>
          <label className="block text-sm font-semibold">
            {marker ? "How did you check it?" : "What do they say?"}
            <textarea
              value={details}
              required
              minLength={10}
              maxLength={MAX_AI_DETAILS}
              rows={4}
              onChange={(e) => setDetails(e.target.value)}
              className={`${FIELD} mt-1 py-2 font-normal`}
            />
            <span className="mt-1 block font-normal text-muted">
              Stick to what the source shows. Leave out anyone&rsquo;s personal details.
            </span>
          </label>
          <p className="text-sm text-muted">
            Only Shardfolio&rsquo;s admins see your report. The artist isn&rsquo;t told who sent it.
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!basis || busy}
          className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-40"
        >
          {busy ? "Sending…" : "Send privately"}
        </button>
        <button type="button" onClick={onCancel} className="h-9 rounded-full px-3 text-sm font-semibold text-muted hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}
