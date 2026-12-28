"use client";

import { useState } from "react";
import { type Lamp, listedLamps } from "@/lib/edition-finishes";
import { correctEdition, displateEditionUrl, type Edition, editionImage, editionName } from "@/lib/editions";

const SHOWN = 5;
const COLUMN = { glow: "glow_photo", uv: "uv_photo" } as const;
const NAME: Record<Lamp, string> = { glow: "Glowing", uv: "Blacklight" };
const LAMPS: Lamp[] = ["glow", "uv"];

type View = "todo" | "done" | "other";
const VIEW: Record<View, string> = { todo: "To do", done: "Done", other: "Not listed as either" };

/**
 * To do: Displate lists an effect nobody has looked for in the photos yet.
 * Other: it lists neither, though now and then one does glow or react.
 */
function viewOf(e: Edition): View {
  const listed = listedLamps(e.features);
  if (LAMPS.some((l) => listed[l] && e[COLUMN[l]] === null)) return "todo";
  return LAMPS.some((l) => e[COLUMN[l]] !== null) ? "done" : "other";
}

/**
 * Displate doesn't say which of a plate's photos shows it glowing or under a
 * blacklight, and its lists of finishes aren't always right, so an admin
 * points out what the photos show. That overrules the list.
 */
export function EditionPhotos({ editions, onSaved }: { editions: Edition[]; onSaved: (id: number, change: Partial<Edition>) => void }) {
  const [view, setView] = useState<View>("todo");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(SHOWN);
  // The last plate touched stays put, so its second light can be set too.
  const [last, setLast] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = editions.filter((e) => e.photos?.length);
  const unread = editions.filter((e) => !e.photos).length;
  const count = (v: View) => ready.filter((e) => viewOf(e) === v).length;
  const term = q.trim().toLowerCase();
  const found = ready.filter((e) =>
    term
      ? [editionName(e), e.title, e.maker_name].some((t) => t.toLowerCase().includes(term))
      : viewOf(e) === view || e.displate_id === last,
  );

  const pick = async (e: Edition, lamp: Lamp, photo: string) => {
    // Pressing a choice again takes it back.
    const change = { [COLUMN[lamp]]: e[COLUMN[lamp]] === photo ? null : photo };
    const err = await correctEdition(e.displate_id, change);
    setError(err && `${editionName(e)}: ${err}`);
    if (!err) {
      setLast(e.displate_id);
      onSaved(e.displate_id, change);
    }
  };

  return (
    <section>
      <h2 className="font-display text-2xl font-bold">Glow and blacklight photos</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Press the button under the photo that shows each effect best, or say the edition doesn&rsquo;t have it. This
        overrules Displate&rsquo;s list, so an edition can be given a light it isn&rsquo;t listed with. It stays here
        until you touch the next one. Pages change with the next site rebuild.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(Object.keys(VIEW) as View[]).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={!term && view === v}
            onClick={() => {
              setView(v);
              setQ("");
              setLast(null);
              setLimit(SHOWN);
            }}
            className={`h-9 rounded-full border px-3.5 text-sm font-semibold ${
              !term && view === v ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink"
            }`}
          >
            {VIEW[v]} ({count(v)})
          </button>
        ))}
        <input
          type="search"
          value={q}
          onChange={(ev) => {
            setQ(ev.target.value);
            setLimit(SHOWN);
          }}
          placeholder="Find any edition"
          aria-label="Find an edition's photos"
          className="h-9 w-56 min-w-0 rounded-full border border-line bg-surface px-3.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
        />
        {unread > 0 && <span className="text-sm text-muted">{unread} waiting for the sync to read their photos</span>}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {found.slice(0, limit).map((e) => (
          <li key={e.displate_id} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={editionImage(e, "small") ?? undefined} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-14" />
              <div className="min-w-0">
                <a
                  href={displateEditionUrl(e.displate_id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold hover:underline"
                >
                  {editionName(e)} ↗
                </a>
                <p className="text-xs text-muted">{e.features.join(" · ")}</p>
              </div>
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {e.photos!.map((photo, i) => (
                <li key={photo}>
                  <a href={photo} target="_blank" rel="noopener noreferrer" aria-label={`Photo ${i + 1}, full size`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="aspect-square w-full bg-night object-cover"
                    />
                  </a>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {LAMPS.map((l) => (
                      <Pick
                        key={l}
                        label={NAME[l]}
                        describe={`${NAME[l]}: photo ${i + 1} of ${editionName(e)}`}
                        on={e[COLUMN[l]] === photo}
                        onClick={() => pick(e, l, photo)}
                      />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <Pick
                label="Doesn't glow"
                describe={`${editionName(e)} doesn't glow in the dark`}
                on={e.glow_photo === ""}
                onClick={() => pick(e, "glow", "")}
              />
              <Pick
                label="No blacklight effect"
                describe={`${editionName(e)} has no blacklight effect`}
                on={e.uv_photo === ""}
                onClick={() => pick(e, "uv", "")}
              />
            </div>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="text-sm text-muted">{term ? "No editions found." : "Nothing here."}</p>}
      {found.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + 20)}
          className="mt-3 h-9 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-ink"
        >
          Show more ({found.length - limit} left)
        </button>
      )}
    </section>
  );
}

function Pick({ label, describe, on, onClick }: { label: string; describe: string; on: boolean; onClick: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={describe}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await onClick();
        setBusy(false);
      }}
      className={`h-7 rounded-full border px-2.5 text-xs font-semibold disabled:opacity-50 ${
        on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink hover:border-ink"
      }`}
    >
      {label}
    </button>
  );
}
