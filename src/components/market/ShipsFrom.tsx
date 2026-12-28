"use client";

import { useSyncExternalStore } from "react";
import { countryName } from "@/lib/market";
import { HALF_ON_PHONE, SELECT } from "../Filters";

/** eBay item locations counted as "From Europe". */
const EUROPE = new Set(
  (
    "AD AL AT BA BE BG CH CY CZ DE DK EE ES FI FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO " +
    "PL PT RO RS SE SI SK SM UA VA XK"
  ).split(" "),
);
const IN_EUROPE = "europe";

// One choice for both eBay tabs, remembered on this device.
const KEY = "shardfolio-ebay-from";
const listeners = new Set<() => void>();
let current: string | null = null;

function read(): string {
  if (current === null) {
    try {
      current = localStorage.getItem(KEY) ?? "";
    } catch {
      current = "";
    }
    if (current !== IN_EUROPE && !/^[A-Z]{2}$/.test(current)) current = "";
  }
  return current;
}
function choose(value: string) {
  current = value;
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  for (const l of listeners) l();
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Where eBay listings should ship from: "" for anywhere, "europe", or a country code. */
export function useShipsFrom() {
  return useSyncExternalStore(subscribe, read, () => "");
}

export function isFrom(country: string | null, from: string): boolean {
  if (!from) return true;
  return country !== null && (from === IN_EUROPE ? EUROPE.has(country) : country === from);
}

/** The "From anywhere" dropdown on the eBay tabs, with how many listings each place has. */
export function ShipsFromSelect({ list, onChange }: { list: { country: string | null }[]; onChange?: () => void }) {
  const from = useShipsFrom();
  const counts = new Map<string, number>();
  for (const l of list) if (l.country) counts.set(l.country, (counts.get(l.country) ?? 0) + 1);
  const countries = [...counts].sort((a, b) => b[1] - a[1] || countryName(a[0]).localeCompare(countryName(b[0])));
  const europe = countries.filter(([c]) => EUROPE.has(c));
  const inEurope = europe.reduce((n, [, count]) => n + count, 0);
  // A remembered choice stays listed even when nothing here ships from it.
  if (from && from !== IN_EUROPE && !counts.has(from)) countries.push([from, 0]);
  return (
    <div className={HALF_ON_PHONE}>
      <select
        value={from}
        onChange={(e) => {
          choose(e.target.value);
          onChange?.();
        }}
        aria-label="Ships from"
        className={SELECT}
      >
        <option value="">From anywhere</option>
        {(europe.length > 1 || from === IN_EUROPE) && (
          <option value={IN_EUROPE}>From Europe ({inEurope})</option>
        )}
        {countries.map(([c, n]) => (
          <option key={c} value={c}>
            From {countryName(c)} ({n})
          </option>
        ))}
      </select>
    </div>
  );
}
