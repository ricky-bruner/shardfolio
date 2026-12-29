// Hanging plates anywhere on a gallery wall: where one lands, what it lines up
// with, and how the wall makes room. All in centimetres. No imports, so
// supabase/tests/wall-placing.test.mjs can run it.

/** Where a plate hangs: its center, and how many times its real size it's shown. */
export type Spot = { id: number; x: number; y: number; size: number };
export type Placing = { w: number; h: number; spots: Spot[] };
/** A plate with its real size. */
export type Box = Spot & { w: number; h: number };
export type Guides = { x: number | null; y: number | null };

/** What fits the stage, wide or tall: height over width. */
export const WIDE_SHAPE = 488 / 1136;
export const TALL_SHAPE = 664 / 1136;
export const isTall = (p: { w: number; h: number }) => p.h / p.w > (WIDE_SHAPE + TALL_SHAPE) / 2;

const LEAST_W = 134;
const MOST_W = 2000;
/** Plates never hang closer than this. */
const APART = 1.5;
/** The gap a plate snaps to beside or below another. */
const GAP = 9;
const between = (n: number, least: number, most: number) => Math.min(Math.max(n, least), most);

const left = (b: Box) => b.x - b.w / 2;
const top = (b: Box) => b.y - b.h / 2;

/** Saved as whole numbers: the wall's width and height, then id, x, y and size for each. Millimetres and percent. */
export function packPlacing(p: Placing): number[] {
  const mm = (n: number) => Math.max(0, Math.round(n * 10));
  return [mm(p.w), mm(p.h), ...p.spots.flatMap((s) => [s.id, mm(s.x), mm(s.y), Math.round(s.size * 100)])];
}

/** Null for anything that isn't a sensible wall: people can write their own profile. */
export function unpackPlacing(saved: number[] | null | undefined): Placing | null {
  if (!saved || saved.length < 6 || saved.length % 4 !== 2) return null;
  const n = saved.map(Number);
  if (!n.every((x) => Number.isFinite(x) && x >= 0)) return null;
  const w = between(n[0] / 10, LEAST_W, MOST_W);
  const h = w * (isTall({ w: n[0] || 1, h: n[1] }) ? TALL_SHAPE : WIDE_SHAPE);
  const spots: Spot[] = [];
  for (let i = 2; i < n.length; i += 4) {
    if (spots.some((s) => s.id === n[i])) continue;
    spots.push({ id: n[i], x: between(n[i + 1] / 10, 0, w), y: between(n[i + 2] / 10, 0, h), size: between(n[i + 3] / 100, 1, 2) });
  }
  return { w, h, spots };
}

const overlaps = (l: number, t: number, box: Box, o: Box, label: number) =>
  l < left(o) + o.w + APART - 0.01 &&
  l + box.w > left(o) - APART + 0.01 &&
  t < top(o) + o.h + label + APART - 0.01 &&
  t + box.h + label > top(o) - APART + 0.01;

/** The nearest place to where it is that's on the wall and clear of the others, or null if there's none. */
export function clearPlace(box: Box, others: Box[], wall: { w: number; h: number }, label: number): { x: number; y: number } | null {
  const mostL = wall.w - box.w;
  const mostT = wall.h - box.h - label;
  if (mostL < 0 || mostT < 0) return null;
  const l = between(left(box), 0, mostL);
  const t = between(top(box), 0, mostT);
  if (!others.some((o) => overlaps(l, t, box, o, label))) return { x: l + box.w / 2, y: t + box.h / 2 };
  // The nearest is up against something, one way or both.
  const ls = [l, ...others.flatMap((o) => [left(o) - APART - box.w, left(o) + o.w + APART])].filter((x) => x >= 0 && x <= mostL);
  const ts = [t, ...others.flatMap((o) => [top(o) - APART - box.h - label, top(o) + o.h + label + APART])].filter((y) => y >= 0 && y <= mostT);
  let best: { x: number; y: number } | null = null;
  let nearest = Infinity;
  for (const x of ls) {
    for (const y of ts) {
      const far = (x - l) ** 2 + (y - t) ** 2;
      if (far >= nearest || others.some((o) => overlaps(x, y, box, o, label))) continue;
      nearest = far;
      best = { x: x + box.w / 2, y: y + box.h / 2 };
    }
  }
  return best;
}

/** Pulls a plate into line with its neighbors, or to an even gap from them, when it's within `reach`. */
export function snapPlace(box: Box, others: Box[], wall: { w: number }, label: number, reach: number): { x: number; y: number; guides: Guides } {
  type Pull = { to: number; guide: number | null };
  const nearest = (from: number, pulls: Pull[]) =>
    pulls.reduce<Pull | null>((best, p) => {
      const far = Math.abs(p.to - from);
      return far <= reach && (!best || far < Math.abs(best.to - from)) ? p : best;
    }, null);
  const beside = (o: Box) => top(box) < top(o) + o.h && top(box) + box.h > top(o);
  const above = (o: Box) => left(box) < left(o) + o.w && left(box) + box.w > left(o);
  const x = nearest(box.x, [
    { to: wall.w / 2, guide: wall.w / 2 },
    ...others.flatMap((o): Pull[] => [
      { to: o.x, guide: o.x },
      { to: left(o) + box.w / 2, guide: left(o) },
      { to: left(o) + o.w - box.w / 2, guide: left(o) + o.w },
      ...(beside(o)
        ? [
            { to: left(o) - GAP - box.w / 2, guide: null },
            { to: left(o) + o.w + GAP + box.w / 2, guide: null },
          ]
        : []),
    ]),
  ]);
  const y = nearest(box.y, others.flatMap((o): Pull[] => [
    { to: o.y, guide: o.y },
    { to: top(o) + box.h / 2, guide: top(o) },
    { to: top(o) + o.h - box.h / 2, guide: top(o) + o.h },
    ...(above(o)
      ? [
          { to: top(o) - GAP - label - box.h / 2, guide: null },
          { to: top(o) + o.h + label + GAP + box.h / 2, guide: null },
        ]
      : []),
  ]));
  return { x: x?.to ?? box.x, y: y?.to ?? box.y, guides: { x: x?.guide ?? null, y: y?.guide ?? null } };
}

type Sized = Omit<Placing, "spots"> & { boxes: Box[] };
const moved = (wall: Sized, w: number, h: number): Sized => ({
  w,
  h,
  boxes: wall.boxes.map((b) => ({ ...b, x: b.x + (w - wall.w) / 2, y: b.y + (h - wall.h) / 2 })),
});

/** More bare wall around everything: a taller one first, then a larger one. Null at the largest. */
export function largerWall(wall: Sized): Sized | null {
  if (!isTall(wall)) return moved(wall, wall.w, wall.w * TALL_SHAPE);
  const w = wall.w * 1.12;
  return w > MOST_W ? null : moved(wall, w, w * TALL_SHAPE);
}

/** Less bare wall, or null if what hangs there needs it. */
export function smallerWall(wall: Sized, label: number): Sized | null {
  const { boxes } = wall;
  if (!boxes.length) return null;
  const l = Math.min(...boxes.map(left));
  const t = Math.min(...boxes.map(top));
  const r = Math.max(...boxes.map((b) => left(b) + b.w));
  const b = Math.max(...boxes.map((x) => top(x) + x.h + label));
  const shape = isTall(wall) ? TALL_SHAPE : WIDE_SHAPE;
  const tries = [...(isTall(wall) ? [{ w: wall.w, h: wall.w * WIDE_SHAPE }] : []), { w: wall.w / 1.12, h: (wall.w / 1.12) * shape }];
  const fits = tries.find((s) => s.w >= LEAST_W && r - l <= s.w && b - t <= s.h);
  if (!fits) return null;
  const next = moved(wall, fits.w, fits.h);
  // Off-center ones move in together, so the arrangement stays as it was.
  const dx = (wall.w - fits.w) / 2;
  const dy = (wall.h - fits.h) / 2;
  const inX = between(0, dx - l, dx + fits.w - r);
  const inY = between(0, dy - t, dy + fits.h - b);
  return { ...next, boxes: next.boxes.map((x) => ({ ...x, x: x.x + inX, y: x.y + inY })) };
}

/**
 * Hangs each in turn where it asks to be, or as near as it can, on a larger
 * wall if it must. `labelOn` is the nameplates' room, which depends on the wall.
 */
export function settle(wall: Sized, labelOn: (w: number) => number): Sized {
  let now = wall;
  for (;;) {
    const label = labelOn(now.w);
    const done: Box[] = [];
    for (const box of now.boxes) {
      const at = clearPlace(box, done, now, label);
      if (!at) break;
      done.push({ ...box, ...at });
    }
    if (done.length === now.boxes.length) return { ...now, boxes: done };
    const larger = largerWall(now);
    if (!larger) return now;
    now = larger;
  }
}

// Rows: which plates are on which line, saved as their ids with a 0 between lines.

export const packLines = (lines: number[][]) => lines.flatMap((line, i) => (i ? [0, ...line] : line));

export function unpackLines(saved: number[] | null | undefined): number[][] | null {
  const lines: number[][] = [[]];
  const seen = new Set<number>();
  for (const id of (saved ?? []).map(Number)) {
    if (id === 0) lines.push([]);
    else if (id > 0 && !seen.has(id)) {
      seen.add(id);
      lines[lines.length - 1].push(id);
    }
  }
  const full = lines.filter((line) => line.length);
  return full.length ? full : null;
}

/** Puts one beside another, or on a line of its own above line `line`. The rest stay on their lines. */
export function putInLine(lines: number[][], id: number, to: { beside: number; after: boolean } | { line: number }): number[][] {
  const next = lines.map((line) => line.filter((x) => x !== id));
  if ("line" in to) next.splice(to.line, 0, [id]);
  else {
    const line = next.find((l) => l.includes(to.beside));
    line?.splice(line.indexOf(to.beside) + Number(to.after), 0, id);
  }
  return next.filter((line) => line.length);
}
