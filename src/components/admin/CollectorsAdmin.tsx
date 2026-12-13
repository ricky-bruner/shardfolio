"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { formatMoney } from "@/lib/ebay";
import {
  ACTION_LABEL,
  addNote,
  deleteCollector,
  exportCollector,
  findCollectors,
  loadCollector,
  removeContent,
  setSuspended,
  shortDate,
  type CollectorDetail,
  type CollectorRow,
  type LogEntry,
  type RemoveKind,
} from "@/lib/moderation";
import { collectorPath } from "@/lib/share";
import { ReasonDialog, type PendingAction } from "./ReasonDialog";

const FIELD =
  "h-9 w-full min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none focus:border-accent";
const SMALL_BTN =
  "h-7 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-ink disabled:opacity-50";
const OFFER_LABEL = { trade: "Trade", sale: "Sale", either: "Trade or sale" } as const;

/** Look up a collector, see what others can see of theirs, and act on it. */
export function CollectorsAdmin({ initial }: { initial?: string | null }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<CollectorRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(initial ?? null);

  const search = useCallback((term: string) => {
    findCollectors(term)
      .then((r) => {
        setRows(r);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => search(q), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, search]);

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
      <div className="lg:sticky lg:top-20">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Username, name or email"
          aria-label="Find a collector"
          className={FIELD}
        />
        <p className="mt-2 text-xs text-muted">
          {q ? "Matches" : "Newest accounts"}, up to 50. Email addresses only show here.
        </p>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {!rows && !error && <p className="mt-3 text-sm text-muted">Loading…</p>}
        {rows && rows.length === 0 && <p className="mt-3 text-sm text-muted">No collectors match.</p>}
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {rows?.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setSelected(r.id)}
                aria-current={selected === r.id}
                className={`block w-full px-3 py-2.5 text-left hover:bg-ink/5 ${selected === r.id ? "bg-accent/10" : ""}`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold">{r.username ? `@${r.username}` : "No username yet"}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {r.suspended_at ? (
                      <span className="font-semibold text-red-600">Suspended</span>
                    ) : r.role === "admin" ? (
                      "Admin"
                    ) : r.is_public ? (
                      "Public"
                    ) : (
                      "Private"
                    )}
                  </span>
                </span>
                <span className="block truncate text-xs text-muted">{r.email}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div>
        {selected ? (
          <CollectorPanel
            key={selected}
            id={selected}
            onChanged={() => search(q)}
            onDeleted={() => {
              setSelected(null);
              search(q);
            }}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-line p-8 text-sm text-muted">
            <p className="font-semibold text-ink">Pick a collector to review.</p>
            <p className="mt-2 max-w-xl">
              From here you can remove anything that breaks the Terms, suspend or delete an account, record a warning,
              and download a collector&rsquo;s data for a privacy request. Every action goes in the collector&rsquo;s
              moderation log with your reason.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function CollectorPanel({ id, onChanged, onDeleted }: { id: string; onChanged: () => void; onDeleted: () => void }) {
  const [d, setD] = useState<CollectorDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(() => {
    loadCollector(id)
      .then(setD)
      .catch((e) => setError(e.message));
  }, [id]);

  useEffect(reload, [reload]);

  if (error) return <p className="text-red-600">Couldn&apos;t load this collector: {error}</p>;
  if (!d) return <p className="text-muted">Loading…</p>;

  const p = d.profile;
  const name = p.username ? `@${p.username}` : "this collector";
  const isAdmin = p.role === "admin";
  const suspended = !!p.suspended_at;

  const remove = (kind: RemoveKind, item: number | null, what: string) =>
    setPending({
      title: `Remove ${what}`,
      blurb: `This removes ${what} from ${name}. What was there is kept in the moderation log.`,
      confirmLabel: "Remove",
      danger: true,
      run: (why) => removeContent(id, kind, item, why),
    });

  const done = (ok: boolean) => {
    setPending(null);
    if (ok) {
      reload();
      onChanged();
    }
  };

  return (
    <div className="space-y-5">
      <ReasonDialog action={pending} onDone={done} />

      {/* Who */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-bold">
              {p.username ? `@${p.username}` : <span className="text-muted">No username yet</span>}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {p.email} · joined {shortDate(p.created_at)} · last signed in {shortDate(p.last_sign_in_at)}
            </p>
            <p className="mt-1 text-sm">
              {suspended ? (
                <span className="font-semibold text-red-600">
                  Suspended {shortDate(p.suspended_at)}. Can&rsquo;t sign in; their collection, ideas and sales are
                  hidden{p.was_public ? " (their collection was public and will be again)" : ""}.
                </span>
              ) : isAdmin ? (
                "Admin account. Admins can't be moderated here."
              ) : p.is_public ? (
                <>
                  Public collection.{" "}
                  {p.username && (
                    <Link href={collectorPath(p.username)} className="font-medium text-accent hover:underline">
                      View their page
                    </Link>
                  )}
                </>
              ) : (
                "Private collection: only they see it."
              )}
            </p>
            <p className="mt-1 text-sm text-muted">
              {d.counts.shards} shards ({d.counts.copies} copies) · {d.counts.misprints} misprints ·{" "}
              {d.counts.reports_made} {d.counts.reports_made === 1 ? "idea report" : "idea reports"} sent
            </p>
          </div>
          {!isAdmin && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={SMALL_BTN}
                onClick={() =>
                  setPending({
                    title: "Record a warning",
                    blurb: `Adds a warning to ${name}'s moderation log. Nothing is sent to them: email them yourself if they should know.`,
                    confirmLabel: "Record warning",
                    placeholder: "What they did, and what you told them.",
                    run: (body) => addNote(id, "warning", body),
                  })
                }
              >
                Warn
              </button>
              <button
                type="button"
                className={SMALL_BTN}
                onClick={() =>
                  setPending({
                    title: "Add a note",
                    blurb: `A private note on ${name}'s moderation log.`,
                    confirmLabel: "Add note",
                    placeholder: "Anything worth remembering.",
                    run: (body) => addNote(id, "note", body),
                  })
                }
              >
                Note
              </button>
              <button
                type="button"
                className={SMALL_BTN}
                onClick={async () => {
                  setNotice(null);
                  const err = await exportCollector(id, p.username);
                  if (err) setNotice(`Couldn't export: ${err}`);
                  else {
                    setNotice("Downloaded. Email the file to the address on the account, then delete your copy.");
                    reload();
                  }
                }}
              >
                Download their data
              </button>
              {suspended ? (
                <button
                  type="button"
                  className={SMALL_BTN}
                  onClick={() =>
                    setPending({
                      title: `Unsuspend ${name}`,
                      blurb: "They can sign in again, and their collection, ideas and sales come back as they were.",
                      confirmLabel: "Unsuspend",
                      run: (why) => setSuspended(id, false, why),
                    })
                  }
                >
                  Unsuspend
                </button>
              ) : (
                <button
                  type="button"
                  className={`${SMALL_BTN} border-red-300 text-red-700 hover:border-red-600`}
                  onClick={() =>
                    setPending({
                      title: `Suspend ${name}`,
                      blurb:
                        "They're signed out and can't sign in. Their collection goes private and their set ideas and sale reports stop showing. A session that's already open can last up to an hour. You can unsuspend later.",
                      confirmLabel: "Suspend",
                      danger: true,
                      run: (why) => setSuspended(id, true, why),
                    })
                  }
                >
                  Suspend
                </button>
              )}
              <button
                type="button"
                className={`${SMALL_BTN} border-red-300 text-red-700 hover:border-red-600`}
                onClick={() =>
                  setPending({
                    title: `Delete ${name}'s account`,
                    blurb:
                      "Deletes the account and everything in it, the same as them deleting it themselves. This can't be undone. The moderation log keeps their username and your reason.",
                    confirmLabel: "Delete account",
                    danger: true,
                    typeToConfirm: p.username ?? p.email ?? "delete",
                    run: async (why) => {
                      const err = await deleteCollector(id, why);
                      if (!err) onDeleted();
                      return err;
                    },
                  })
                }
              >
                Delete account
              </button>
            </div>
          )}
        </div>
        {notice && <p className="mt-3 text-sm text-muted">{notice}</p>}
      </section>

      {/* Profile fields */}
      <Section title="Profile">
        <FieldRow label="Username" value={p.username} onRemove={!isAdmin ? () => remove("username", null, "their username") : undefined}
          hint="They'll be asked to pick a new one." />
        <FieldRow label="Display name" value={p.display_name} onRemove={!isAdmin ? () => remove("display_name", null, "their display name") : undefined} />
        <FieldRow label="Bio" value={p.bio} onRemove={!isAdmin ? () => remove("bio", null, "their bio") : undefined} />
        <FieldRow label="Avatar" value={p.avatar_url} onRemove={!isAdmin ? () => remove("avatar_url", null, "their avatar") : undefined} />
        <FieldRow label="Ships from" value={p.ships_from} />
      </Section>

      <Section
        title="Contact handles"
        action={
          d.contacts && !isAdmin ? (
            <button type="button" className={SMALL_BTN} onClick={() => remove("contacts", null, "their contact handles")}>
              Remove all
            </button>
          ) : null
        }
      >
        {d.contacts ? (
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
            {(["ebay", "mercari", "reddit", "discord", "instagram", "note"] as const)
              .filter((k) => d.contacts?.[k])
              .map((k) => (
                <div key={k} className="contents">
                  <dt className="capitalize text-muted">{k}</dt>
                  <dd className="break-words">{d.contacts?.[k]}</dd>
                </div>
              ))}
          </dl>
        ) : (
          <Empty>None.</Empty>
        )}
      </Section>

      <Section title={`Shard offers (${d.offers.length})`}>
        {d.offers.length ? (
          <ul className="divide-y divide-line text-sm">
            {d.offers.map((o) => (
              <Row key={o.shard_id} onRemove={!isAdmin ? () => remove("offer", o.shard_id, `the offer of ${o.item_code}`) : undefined}>
                <span className="font-mono text-xs text-muted">{o.item_code}</span> {o.name} · {OFFER_LABEL[o.offer]} ·{" "}
                {o.copies} {o.copies === 1 ? "copy" : "copies"}
                {o.asking_price != null && ` · ${formatMoney(Number(o.asking_price), "USD")}`}
                {o.listing_url && (
                  <>
                    {" · "}
                    <a href={o.listing_url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">
                      listing ↗
                    </a>
                  </>
                )}
              </Row>
            ))}
          </ul>
        ) : (
          <Empty>None.</Empty>
        )}
      </Section>

      <Section title={`Set offers (${d.set_offers.length})`}>
        {d.set_offers.length ? (
          <ul className="divide-y divide-line text-sm">
            {d.set_offers.map((o) => (
              <Row key={o.id} onRemove={!isAdmin ? () => remove("set_offer", o.id, `the offer of ${o.set}`) : undefined}>
                {o.set}
                {o.rarity && ` (${o.rarity})`} · {OFFER_LABEL[o.offer]} · ×{o.quantity}
                {o.price != null && ` · ${formatMoney(Number(o.price), "USD")}`}
              </Row>
            ))}
          </ul>
        ) : (
          <Empty>None.</Empty>
        )}
      </Section>

      <Section title={`Sale reports (${d.sales.length})`}>
        {d.sales.length ? (
          <ul className="divide-y divide-line text-sm">
            {d.sales.map((s) => (
              <Row key={s.id} onRemove={!isAdmin ? () => remove("sale", s.id, `the ${s.item_code} sale report`) : undefined}>
                <span className="font-mono text-xs text-muted">{s.item_code}</span> {s.name} ·{" "}
                <strong>{formatMoney(Number(s.price), "USD")}</strong>
                {s.quantity > 1 && ` ×${s.quantity}`} · {s.venue} · sold {shortDate(s.sold_on)}
                {s.hidden && <span className="text-muted"> · hidden</span>}
                {s.listing_url && (
                  <>
                    {" · "}
                    <a href={s.listing_url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">
                      link ↗
                    </a>
                  </>
                )}
              </Row>
            ))}
          </ul>
        ) : (
          <Empty>None.</Empty>
        )}
      </Section>

      <Section title={`Set ideas (${d.ideas.length})`}>
        {d.ideas.length ? (
          <ul className="divide-y divide-line text-sm">
            {d.ideas.map((i) => (
              <Row
                key={i.id}
                onRemove={!isAdmin && !i.hidden ? () => remove("idea", i.id, `the idea “${i.title}”`) : undefined}
                removeLabel="Hide"
              >
                <Link href={`/ideas/view/?id=${i.id}`} className="font-medium hover:underline">
                  {i.title}
                </Link>{" "}
                · {i.status}
                {i.hidden && <span className="text-muted"> · hidden</span>}
                {i.reports > 0 && <span className="text-red-600"> · {i.reports} reports</span>}
              </Row>
            ))}
          </ul>
        ) : (
          <Empty>None.</Empty>
        )}
      </Section>

      <Section title="Moderation log">
        {d.log.length ? (
          <ol className="space-y-3 text-sm">
            {d.log.map((l) => (
              <LogItem key={l.id} entry={l} />
            ))}
          </ol>
        ) : (
          <Empty>Nothing yet.</Empty>
        )}
      </Section>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="font-display text-lg font-bold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

function Row({ children, onRemove, removeLabel = "Remove" }: { children: ReactNode; onRemove?: () => void; removeLabel?: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0">{children}</span>
      {onRemove && (
        <button type="button" className={SMALL_BTN} onClick={onRemove}>
          {removeLabel}
        </button>
      )}
    </li>
  );
}

function FieldRow({ label, value, onRemove, hint }: { label: string; value: string | null; onRemove?: () => void; hint?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line py-2 text-sm last:border-0">
      <div className="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] gap-x-4">
        <span className="text-muted">{label}</span>
        <span className="break-words">
          {value ?? <span className="text-muted">—</span>}
          {value && hint && <span className="block text-xs text-muted">{hint}</span>}
        </span>
      </div>
      {onRemove && value && (
        <button type="button" className={SMALL_BTN} onClick={onRemove}>
          Clear
        </button>
      )}
    </div>
  );
}

function LogItem({ entry }: { entry: LogEntry }) {
  const tone =
    entry.action === "warning" || entry.action === "suspend" || entry.action === "delete_account"
      ? "text-red-700"
      : "text-ink";
  const was = entry.details && Object.keys(entry.details).length ? entry.details : null;
  return (
    <li className="border-l-2 border-line pl-3">
      <p>
        <span className={`font-semibold ${tone}`}>{ACTION_LABEL[entry.action]}</span>
        <span className="text-muted">
          {" "}
          · {shortDate(entry.created_at)}
          {entry.admin && ` · by @${entry.admin}`}
        </span>
      </p>
      {entry.reason && <p className="mt-0.5">{entry.reason}</p>}
      {was && (
        <details className="mt-1 text-xs text-muted">
          <summary className="cursor-pointer">What was there</summary>
          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-ink/5 p-2">
            {JSON.stringify(was, null, 2)}
          </pre>
        </details>
      )}
    </li>
  );
}
