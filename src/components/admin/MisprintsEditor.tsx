"use client";

import { useEffect, useState } from "react";
import { RARITY_LABEL, type Misprint, type RarityCode } from "@/lib/catalog";
import { deleteMisprint, loadMisprints, saveMisprint, type MisprintDraft } from "@/lib/admin";

const FIELD =
  "h-8 w-full min-w-0 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-accent";
const SELECT = `${FIELD} select-pill pr-7`;

type ShardOption = { id: number; item_code: string; rarity_code: RarityCode; name: string };

/**
 * A set's known misprints and prototypes: add, edit and remove them. Each one saves on its
 * own, straight away; the site shows them after the next rebuild.
 */
export function MisprintsEditor({ shards }: { shards: ShardOption[] }) {
  const [list, setList] = useState<Misprint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const key = shards.map((s) => s.id).join(",");

  useEffect(() => {
    let live = true;
    loadMisprints(key ? key.split(",").map(Number) : [])
      .then((m) => live && setList(m))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [key]);

  const blank: MisprintDraft = {
    id: null,
    shard_id: shards[0]?.id ?? 0,
    kind: "box",
    label: "",
    description: null,
    replaced: false,
    source_url: null,
    pictures: [],
  };

  return (
    <div className="mt-5 rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold">Misprints and prototypes</h4>
        <p className="text-xs text-muted">Each saves on its own. They show on the site after the next rebuild.</p>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">Couldn&apos;t load misprints: {error}</p>}
      {!list && !error && <p className="mt-2 text-sm text-muted">Loading…</p>}
      {list && (
        <div className="mt-2 space-y-2">
          {list.length === 0 && !adding && <p className="text-sm text-muted">None recorded for this set.</p>}
          {list.map((m) => (
            <MisprintRow
              key={m.id}
              initial={m}
              shards={shards}
              onSaved={(saved) => setList((l) => l?.map((x) => (x.id === saved.id ? saved : x)) ?? null)}
              onDeleted={() => setList((l) => l?.filter((x) => x.id !== m.id) ?? null)}
            />
          ))}
          {adding && (
            <MisprintRow
              initial={blank}
              shards={shards}
              onSaved={(saved) => {
                setList((l) => [...(l ?? []), saved]);
                setAdding(false);
              }}
              onDeleted={() => setAdding(false)}
            />
          )}
          {!adding && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="h-8 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink"
            >
              Add a misprint or prototype
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MisprintRow({
  initial,
  shards,
  onSaved,
  onDeleted,
}: {
  initial: MisprintDraft;
  shards: ShardOption[];
  onSaved: (m: Misprint) => void;
  onDeleted: () => void;
}) {
  const [saved, setSaved] = useState(initial);
  const [m, setM] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isNew = m.id === null;
  const dirty = isNew || JSON.stringify(m) !== JSON.stringify(saved);
  const edit = (patch: Partial<MisprintDraft>) => {
    setM({ ...m, ...patch });
    setMessage(null);
  };

  async function save() {
    setBusy(true);
    const res = await saveMisprint(m);
    setBusy(false);
    if ("error" in res) {
      setMessage({ ok: false, text: res.error });
      return;
    }
    setSaved(res);
    setM(res);
    setMessage({ ok: true, text: "Saved." });
    onSaved(res);
  }

  async function remove() {
    if (isNew) return onDeleted();
    setBusy(true);
    const err = await deleteMisprint(m.id!);
    setBusy(false);
    if (err) setMessage({ ok: false, text: err });
    else onDeleted();
  }

  return (
    <div className="rounded-lg bg-paper/70 p-2">
      <div className="grid items-center gap-2 sm:grid-cols-[18rem_9rem_minmax(0,1fr)_minmax(0,1fr)]">
        <select
          value={m.shard_id}
          onChange={(e) => edit({ shard_id: Number(e.target.value) })}
          aria-label="Which shard"
          className={SELECT}
        >
          {shards.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {RARITY_LABEL[s.rarity_code]} ({s.item_code})
            </option>
          ))}
        </select>
        <select
          value={m.kind}
          onChange={(e) => {
            const kind = e.target.value as Misprint["kind"];
            edit(kind === "prototype" ? { kind, label: m.label || "Textra XS", replaced: false } : { kind });
          }}
          aria-label="What it is"
          className={SELECT}
        >
          <option value="box">On the box</option>
          <option value="shard">On the plate</option>
          <option value="prototype">Prototype</option>
        </select>
        <input
          value={m.label}
          maxLength={80}
          placeholder={m.kind === "prototype" ? "What it's marked, e.g. Textra XS" : "Label, e.g. Talia Young"}
          onChange={(e) => edit({ label: e.target.value })}
          aria-label="Label"
          className={FIELD}
        />
        <input
          value={m.source_url ?? ""}
          placeholder="Source link (https://…)"
          onChange={(e) => edit({ source_url: e.target.value || null })}
          aria-label="Source link"
          className={FIELD}
        />
      </div>
      <textarea
        value={m.description ?? ""}
        maxLength={1000}
        rows={2}
        placeholder={m.kind === "prototype" ? "Its size, how it differs and how it surfaced" : "What collectors should know (optional)"}
        onChange={(e) => edit({ description: e.target.value || null })}
        aria-label="Description"
        className="mt-2 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm outline-none focus:border-accent"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm">
        {m.kind !== "prototype" && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={m.replaced} onChange={(e) => edit({ replaced: e.target.checked })} />
            Displate sent out corrected ones
          </label>
        )}
        <button
          type="button"
          disabled={!dirty || busy}
          onClick={save}
          className="ml-auto h-8 rounded-full bg-ink px-3 text-xs font-semibold text-white hover:bg-accent disabled:opacity-40"
        >
          {busy ? "Saving…" : isNew ? "Add" : "Save"}
        </button>
        {confirmDelete ? (
          <span className="text-xs">
            Remove it? Collectors who recorded owning it lose that record.{" "}
            <button type="button" onClick={remove} className="font-semibold text-red-700 hover:underline">
              Remove
            </button>{" "}
            <button type="button" onClick={() => setConfirmDelete(false)} className="font-medium hover:underline">
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => (isNew ? onDeleted() : setConfirmDelete(true))}
            className="text-xs font-medium text-muted hover:text-red-600"
          >
            {isNew ? "Cancel" : "Remove"}
          </button>
        )}
      </div>
      {message && <p className={`mt-1 text-xs ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}
    </div>
  );
}
