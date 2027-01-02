"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  correctEdition,
  deleteEditionSeries,
  displateEditionUrl,
  type Edition,
  type EditionCorrection,
  type EditionSeries,
  editionName,
  editionStatus,
  editionYear,
  loadEditionsAdmin,
  parseEditionLink,
  queueEdition,
  saveEditionSeries,
  seriesPart,
  suggestSeries,
  editionRun,
  TIER_SHORT,
} from "@/lib/editions";
import { shortDate } from "@/lib/moderation";
import { EditionImg } from "@/components/editions/EditionImg";
import { EditionByHand } from "./EditionByHand";
import { EditionPhotos } from "./EditionPhotos";
import { RunNow } from "./RunNow";

const SMALL_BTN =
  "h-8 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";
const INPUT =
  "h-9 min-w-0 rounded-full border border-line bg-surface px-3.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";
const SHOWN = 40;

type Data = Awaited<ReturnType<typeof loadEditionsAdmin>>;

/**
 * Limited Editions: how the sync with Displate is going, series waiting for a
 * name, and corrections to single editions. The facts themselves come from
 * Displate and aren't edited here, except for editions it has taken down.
 */
export function EditionsAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const reload = useCallback(() => {
    loadEditionsAdmin()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);

  const makers = useMemo(() => [...new Set((data?.editions ?? []).map((e) => e.maker_name))].sort(), [data]);
  const suggestions = useMemo(() => suggestSeries(data?.editions ?? []), [data]);
  const found = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data?.editions ?? []).filter(
      (e) =>
        !term ||
        String(e.displate_id) === term ||
        [editionName(e), e.title, e.maker_name].some((t) => t.toLowerCase().includes(term)),
    );
  }, [data, q]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const { sync, series } = data;
  const last = sync.runs[0];

  return (
    <div className="space-y-10">
      <section>
        <h2 className="font-display text-2xl font-bold">Limited Editions</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          New editions and current drops&rsquo; stock are read from Displate once a day, or when you press Run now.
          Displate adds new editions to its public list about once a day, in the evening in the US. New ones rebuild the
          site by themselves. Editions stay here when Displate takes their page down.
        </p>
        <RunNow job="editions" onDone={reload} />
        <p className="mt-3 text-sm">
          {data.editions.length} edition{data.editions.length === 1 ? "" : "s"}
          {sync.waiting > 0 && `, ${sync.waiting} waiting to be read`}.{" "}
          {last ? (
            <span className="text-muted">
              Last run {new Date(last.started_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}: read{" "}
              {last.read}, added {last.added}
              {last.failed > 0 && `, ${last.failed} couldn't be read`}
              {last.rebuilt && ", rebuilt the site"}.
            </span>
          ) : (
            <span className="text-muted">The sync hasn&rsquo;t run yet.</span>
          )}
        </p>
        {last?.error && <p className="mt-1 text-sm text-red-700">{last.error}</p>}
        {sync.runs.length > 1 && (
          <details className="mt-2 text-sm text-muted">
            <summary className="cursor-pointer font-medium">Earlier runs</summary>
            <ul className="mt-2 space-y-1">
              {sync.runs.slice(1).map((r) => (
                <li key={r.started_at}>
                  {new Date(r.started_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}: read {r.read},
                  added {r.added}, {r.failed} failed{r.rebuilt && ", rebuilt the site"}
                  {r.error && <span className="text-red-700"> · {r.error}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
        <AddEdition makers={makers} onDone={reload} />
        {sync.given_up.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-medium text-muted">
              {sync.given_up.length} couldn&rsquo;t be read after three tries
            </summary>
            <ul className="mt-2 space-y-1">
              {sync.given_up.map((g) => (
                <li key={g.displate_id} className="text-muted">
                  <a
                    href={displateEditionUrl(g.displate_id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-accent hover:underline"
                  >
                    {g.displate_id} ↗
                  </a>{" "}
                  {g.error}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {(suggestions.length > 0 || series.length > 0) && (
        <section>
          <h2 className="font-display text-2xl font-bold">Series</h2>
          {suggestions.length > 0 && (
            <>
              <p className="mt-1 max-w-2xl text-sm text-muted">
                These look like they belong together, from their titles. Give a series a name to link its editions.
              </p>
              <ul className="mt-4 space-y-3">
                {suggestions.map((s) => (
                  <SuggestedSeries key={s.editions.map((e) => e.displate_id).join()} {...s} onDone={reload} />
                ))}
              </ul>
            </>
          )}
          {series.length > 0 && (
            <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface">
              {series.map((s) => (
                <SeriesRow
                  key={s.id}
                  name={s.name}
                  parts={data.editions.filter((e) => e.series_id === s.id)}
                  onDelete={async () => {
                    const err = await deleteEditionSeries(s.id);
                    if (!err) reload();
                    return err;
                  }}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      <EditionPhotos
        editions={data.editions}
        onSaved={(id, change) =>
          setData((d) => d && { ...d, editions: d.editions.map((e) => (e.displate_id === id ? { ...e, ...change } : e)) })
        }
      />

      <section>
        <h2 className="font-display text-2xl font-bold">Editions</h2>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find by name, maker or Displate number"
          aria-label="Find an edition"
          className={`${INPUT} mt-3 w-full max-w-md`}
        />
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface">
          {found.slice(0, SHOWN).map((e) => (
            <EditionRow key={e.displate_id} edition={e} series={series} makers={makers} onDone={reload} />
          ))}
          {found.length === 0 && <li className="p-4 text-sm text-muted">No editions found.</li>}
        </ul>
        {found.length > SHOWN && (
          <p className="mt-3 text-sm text-muted">Showing {SHOWN} of {found.length}. Search to find the rest.</p>
        )}
      </section>
    </div>
  );
}

function AddEdition({ makers, onDone }: { makers: string[]; onDone: () => void }) {
  const [byHand, setByHand] = useState(false);
  const [link, setLink] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <form
        className="mt-4 flex flex-wrap items-center gap-2"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const id = parseEditionLink(link);
          if (/\/lumino\//i.test(link)) return setNote({ ok: false, text: "Displate has no pages for Luminos anymore. Add it by hand below." });
          if (!id) return setNote({ ok: false, text: "Paste a displate.com/limited-edition/displate/… link." });
          setBusy(true);
          const err = await queueEdition(id);
          setBusy(false);
          setNote(err ? { ok: false, text: err } : { ok: true, text: "Added to the list. The next hourly run reads it." });
          if (!err) {
            setLink("");
            onDone();
          }
        }}
      >
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="Missing one? Paste its Displate link"
          aria-label="Displate edition link"
          className={`${INPUT} w-full max-w-md`}
        />
        <button type="submit" disabled={busy || !link.trim()} className={SMALL_BTN}>
          Add
        </button>
        {note && (
          <p role="status" className={`w-full text-sm ${note.ok ? "text-emerald-700" : "text-red-700"}`}>
            {note.text}
          </p>
        )}
      </form>
      {byHand ? (
        <EditionByHand
          makers={makers}
          onCancel={() => setByHand(false)}
          onSaved={() => {
            setByHand(false);
            setNote({ ok: true, text: "Added. Its page appears after the next hourly run rebuilds the site." });
            onDone();
          }}
        />
      ) : (
        <button type="button" onClick={() => setByHand(true)} className="mt-2 text-sm font-medium text-accent hover:underline">
          Displate took its page down? Add it by hand
        </button>
      )}
    </>
  );
}

function SuggestedSeries({ of, editions, onDone }: { of: number; editions: Edition[]; onDone: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <li className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap gap-3">
        {editions.map((e) => (
          <div key={e.displate_id} className="flex w-44 items-center gap-2">
            <EditionImg edition={e} size="small" className="h-16 shrink-0" />
            <p className="min-w-0 text-xs">{e.title}</p>
          </div>
        ))}
      </div>
      <form
        className="mt-3 flex flex-wrap items-center gap-2"
        onSubmit={async (ev) => {
          ev.preventDefault();
          setBusy(true);
          const err = await saveEditionSeries(
            name,
            editions.map((e) => ({ id: e.displate_id, no: seriesPart(e.title)!.no })),
          );
          setBusy(false);
          setError(err);
          if (!err) onDone();
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          placeholder="Series name"
          aria-label={`Name for the series of ${editions.map((e) => e.title).join(", ")}`}
          className={`${INPUT} w-60`}
        />
        <button type="submit" disabled={busy || !name.trim()} className={SMALL_BTN}>
          Save series
        </button>
        <span className="text-xs text-muted">
          {editions[0].maker_name}, {editions.length} of {of} found
        </span>
        {error && <p className="w-full text-sm text-red-700">{error}</p>}
      </form>
    </li>
  );
}

function SeriesRow({ name, parts, onDelete }: { name: string; parts: Edition[]; onDelete: () => Promise<string | null> }) {
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const order = [...parts].sort((a, b) => (a.series_no ?? 99) - (b.series_no ?? 99));
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="font-semibold">{name}</p>
        <p className="text-xs text-muted">{order.map(editionName).join(" · ") || "No editions"}</p>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
      <button
        type="button"
        className={SMALL_BTN}
        onBlur={() => setSure(false)}
        onClick={async () => (sure ? setError(await onDelete()) : setSure(true))}
      >
        {sure ? "Delete? Editions stay" : "Delete"}
      </button>
    </li>
  );
}

function EditionRow({
  edition: e,
  series,
  makers,
  onDone,
}: {
  edition: Edition;
  series: EditionSeries[];
  makers: string[];
  onDone: () => void;
}) {
  const [facts, setFacts] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(e.display_name ?? "");
  const [seriesId, setSeriesId] = useState(e.series_id);
  const [no, setNo] = useState(String(e.series_no ?? seriesPart(e.title)?.no ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (change: EditionCorrection) => {
    setBusy(true);
    const err = await correctEdition(e.displate_id, change);
    setBusy(false);
    setError(err);
    if (!err) {
      setEditing(false);
      onDone();
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <EditionImg edition={e} size="small" className={`h-14 ${e.hidden ? "opacity-40" : ""}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {editionName(e)}
          {e.hidden && <span className="font-normal text-muted"> (hidden)</span>}
        </p>
        <p className="truncate text-xs text-muted">
          {e.maker_name} · {editionYear(e.released_at)} · {TIER_SHORT[e.tier]} ·{" "}
          {editionRun(e)} · {editionStatus(e, true)} ·{" "}
          {e.by_hand ? "added by hand" : `${e.page_gone ? "page gone from Displate" : "checked"} ${shortDate(e.checked_at)}`}
        </p>
        {e.display_name && <p className="truncate text-xs text-muted">{e.by_hand ? "Added as" : "On Displate"}: {e.title}</p>}
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
      {editing ? (
        <form
          className="flex w-full flex-wrap gap-2 sm:w-auto"
          onSubmit={(ev) => {
            ev.preventDefault();
            void save({
              display_name: name.trim() && name.trim() !== e.title ? name.trim() : null,
              series_id: seriesId,
              series_no: seriesId && no ? Number(no) : null,
            });
          }}
        >
          <input
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            maxLength={200}
            placeholder={e.title}
            aria-label={`Name shown for ${e.title}`}
            className={`${INPUT} w-64`}
          />
          {series.length > 0 && (
            <select
              aria-label="Series"
              value={seriesId ?? ""}
              onChange={(ev) => setSeriesId(ev.target.value ? Number(ev.target.value) : null)}
              className="select-pill h-9 rounded-full border border-line bg-surface pl-3.5 text-sm outline-none focus:border-accent"
            >
              <option value="">No series</option>
              {series.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {seriesId && (
            <input
              type="number"
              min={1}
              max={50}
              value={no}
              onChange={(ev) => setNo(ev.target.value)}
              placeholder="No."
              aria-label="Number in the series"
              className={`${INPUT} w-20`}
            />
          )}
          <button type="submit" disabled={busy} className={SMALL_BTN}>
            Save
          </button>
          <button type="button" className={SMALL_BTN} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex gap-2">
          {e.by_hand && (
            <button type="button" className={SMALL_BTN} aria-expanded={facts} onClick={() => setFacts(!facts)}>
              Details
            </button>
          )}
          <button type="button" className={SMALL_BTN} onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" disabled={busy} className={SMALL_BTN} onClick={() => save({ hidden: !e.hidden })}>
            {e.hidden ? "Show" : "Hide"}
          </button>
        </div>
      )}
      {facts && (
        <div className="w-full">
          <EditionByHand
            edition={e}
            makers={makers}
            onCancel={() => setFacts(false)}
            onSaved={() => {
              setFacts(false);
              onDone();
            }}
          />
        </div>
      )}
    </li>
  );
}
