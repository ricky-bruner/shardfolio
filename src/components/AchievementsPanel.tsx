"use client";

import { ACHIEVEMENTS, type AchievementDef, type AchievementGroup } from "@/lib/achievements";
import type { AchievementView } from "@/lib/useAchievements";

const GROUPS: AchievementGroup[] = [
  "Collecting",
  "Sets",
  "Brands",
  "Rarity and variety",
  "Drops",
  "Limited Editions",
  "Oddities",
  "Community",
  "Special",
];

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** A collector's achievements, earned first within each group. */
export function AchievementsPanel({ view, own }: { view: AchievementView; own: boolean }) {
  if (view.loading) return <p className="py-10 text-center text-muted">Loading achievements…</p>;

  const total = ACHIEVEMENTS.length;
  return (
    <div>
      <p className="text-sm text-muted">
        <strong className="text-ink tabular-nums">{view.count}</strong> of {total} earned.{" "}
        {own
          ? "They're worked out from your collection, so they update as it changes."
          : "Worked out from their collection."}
      </p>
      <div className="mt-6 space-y-8">
        {GROUPS.map((g) => {
          const list = ACHIEVEMENTS.filter((a) => a.group === g).sort(
            (a, b) => Number(view.has(b.code)) - Number(view.has(a.code)),
          );
          return (
            <section key={g}>
              <h3 className="font-display text-lg font-bold">{g}</h3>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {list.map((a) => (
                  <Tile key={a.code} def={a} view={view} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Tile({ def, view }: { def: AchievementDef; view: AchievementView }) {
  const has = view.has(def.code);
  const stored = view.earned.get(def.code);
  const status = view.status.get(def.code);
  const secret = def.hidden && !has;

  let line: string;
  if (has) {
    if (stored?.awarded) line = stored.note ? `Awarded · ${stored.note}` : "Awarded";
    else if (stored && !stored.at_launch) line = `Earned ${day(stored.earned_at)}`;
    else line = "Earned";
  } else if (def.awarded) {
    line = "Awarded by Shardfolio";
  } else if (secret) {
    line = "Keep collecting to find out.";
  } else if (status?.have != null && status.need != null && status.need > 1) {
    line = `${Math.min(status.have, status.need).toLocaleString("en-US")} of ${status.need.toLocaleString("en-US")}`;
  } else {
    line = "Not yet";
  }

  const pct =
    !has && !secret && status?.have != null && status.need ? Math.min(100, (status.have / status.need) * 100) : null;

  return (
    <li
      className={`rounded-xl border p-4 ${
        has ? "border-accent/40 bg-surface shadow-sm" : "border-line bg-surface/60 text-muted"
      }`}
    >
      <p className={`font-semibold ${has ? "text-ink" : ""}`}>{secret ? "???" : def.name}</p>
      <p className="mt-0.5 text-sm">{secret ? "A hidden achievement." : def.description}</p>
      <p className={`mt-2 text-xs ${has ? "font-semibold text-accent" : ""}`}>{line}</p>
      {pct != null && pct > 0 && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-ink/10" aria-hidden>
          <div className="h-full rounded-full bg-accent/60" style={{ width: `${pct}%` }} />
        </div>
      )}
    </li>
  );
}
