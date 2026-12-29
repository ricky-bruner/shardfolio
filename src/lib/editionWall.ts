import { type Edition, editionRun, runOrder, TIER_LABEL } from "./editions";
import type { Copy, SharedCopy } from "./myEditions";
import { type Box, isTall, settle, unpackLines, unpackPlacing } from "./wallPlacing";

// The wall: a collector's Limited Editions hung in a room. Saved on profiles
// (wall_*). Plates are laid out in centimetres at their real sizes, and the
// whole scene is then scaled to fit. In a gallery people hang each plate where
// they like (wallPlacing.ts); the other styles have set places.

export const WALL_SIZE = 24;
/** How many of the rarest hang until they pick their own. */
const UNPICKED = 12;

/** `most`: how many a style shows, where that's fewer than a wall holds. */
export const WALL_STYLES: { value: "gallery" | "row" | "grid" | "shelf" | "spotlight"; label: string; most?: number }[] = [
  { value: "gallery", label: "Gallery" },
  { value: "row", label: "Row" },
  { value: "grid", label: "Grid" },
  { value: "shelf", label: "Shelf" },
  { value: "spotlight", label: "Spotlight", most: 1 },
];
export type WallStyle = (typeof WALL_STYLES)[number]["value"];

/** Each is drawn in globals.css (.wall-room). */
export const WALL_ROOMS = [
  { value: "plaster", label: "Plaster" },
  { value: "white", label: "White" },
  { value: "sage", label: "Sage" },
  { value: "navy", label: "Navy" },
  { value: "burgundy", label: "Burgundy" },
  { value: "concrete", label: "Concrete" },
  { value: "wood", label: "Wood panels" },
  { value: "brick", label: "Brick" },
  { value: "whitebrick", label: "White brick" },
  { value: "blackbrick", label: "Black brick" },
  { value: "dark", label: "Dark gallery" },
  { value: "neon", label: "Neon" },
] as const;
export type WallRoom = (typeof WALL_ROOMS)[number]["value"];

export type WallSettings = {
  wall_picks: number[] | null;
  wall_style: string | null;
  wall_room: string | null;
  wall_nameplates: boolean;
  /** Where each hangs in a gallery (packPlacing), or null for the tidy arrangement. */
  wall_spots: number[] | null;
  /** Centimetres between plates in a row, or null for ROW_GAP. */
  wall_gap: number | null;
  /** The lines of a row (packLines), or null for even ones. */
  wall_lines: number[] | null;
};
export const ROW_GAP = 12;
export const MOST_GAP = 40;

/** A profile's wall settings, with the standard ones where it has none. */
export function wallSettings(p: Partial<WallSettings> | null | undefined) {
  return {
    picks: p?.wall_picks?.map(Number) ?? null,
    style: WALL_STYLES.find((s) => s.value === p?.wall_style)?.value ?? "gallery",
    room: WALL_ROOMS.find((r) => r.value === p?.wall_room)?.value ?? "plaster",
    nameplates: p?.wall_nameplates ?? true,
    placing: unpackPlacing(p?.wall_spots),
    lines: unpackLines(p?.wall_lines),
    gap: Math.min(Math.max(Number(p?.wall_gap ?? ROW_GAP) || 0, 0), MOST_GAP),
  };
}
export type Wall = ReturnType<typeof wallSettings>;

export type WallPlate = { edition: Edition; copyNo: number | null };

/** What hangs: their picks that they still own, or else their rarest. */
export function wallPlates(editions: Map<number, Edition>, copies: (SharedCopy | Copy)[], picks: number[] | null): WallPlate[] {
  const owned = new Set(copies.map((c) => c.displate_id));
  const find = (ids: Iterable<number>) => [...new Set(ids)].flatMap((id) => (owned.has(id) ? (editions.get(id) ?? []) : []));
  let shown = find(picks ?? []);
  if (!shown.length) {
    shown = find(owned)
      // Ones without a picture make a poor wall, so they go last.
      .sort((a, b) => Number(!a.image_url) - Number(!b.image_url) || runOrder(a) - runOrder(b) || a.displate_id - b.displate_id)
      .slice(0, UNPICKED);
  }
  return shown.slice(0, WALL_SIZE).map((edition) => ({
    edition,
    // Your own copies come with numbers you don't show: leave those out, so
    // you see your wall as others do.
    copyNo:
      copies
        .filter((c) => c.displate_id === edition.displate_id && !("show_number" in c && !c.show_number))
        .flatMap((c) => c.copy_no ?? [])
        .sort((a, b) => a - b)[0] ?? null,
  }));
}

/** The one that stands out: the largest on a gallery its owner arranged, or else the first. */
export function centerpiece(plates: WallPlate[], wall: Wall): WallPlate | undefined {
  const pictured = plates.filter((p) => p.edition.image_url);
  const from = pictured.length ? pictured : plates;
  if (wall.style !== "gallery" || !wall.placing) return from[0];
  const sizes = new Map(wall.placing.spots.map((s) => [s.id, s.size]));
  const area = ({ edition: e }: WallPlate) => {
    const { w, h } = plateSize(e, sizes.get(e.displate_id) ?? 1);
    return w * h;
  };
  return from.reduce<WallPlate | undefined>((best, p) => (best && area(best) >= area(p) - 1 ? best : p), undefined);
}

/** The second line of a nameplate: "No. 127 of 1,000", "1,000 made" or "Lumino". */
export function nameplateLine({ edition: e, copyNo }: WallPlate): string {
  const n = (x: number) => x.toLocaleString("en-US");
  if (copyNo) return `No. ${n(copyNo)}${e.run_size ? ` of ${n(e.run_size)}` : ""}`;
  return e.run_size ? editionRun(e) : TIER_LABEL[e.tier];
}

export type Placed = { plate: WallPlate; x: number; y: number; w: number; h: number; z: number };
export type Scene = {
  w: number;
  h: number;
  placed: Placed[];
  shelves: { x: number; y: number; w: number }[];
  /** The most pixels a centimetre may take, so that a lone plate isn't huge. */
  most: number;
};

/** Ultra Limited ones are half as big again; landscape ones hang sideways. */
export function plateSize(e: Edition, scale = 1) {
  const long = (e.long_cm ?? (e.tier === "ultra" ? 67.5 : 45)) * scale;
  const short = (e.short_cm ?? (e.tier === "ultra" ? 48 : 32)) * scale;
  return e.orientation === "landscape" ? { w: long, h: short } : { w: short, h: long };
}

const chunk = <T,>(list: T[], n: number) =>
  Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
/** Fills each line in turn, no wider than it takes to need only `most` of them. */
function wrap<T extends { w: number }>(list: T[], gap: number, most: number): T[][] {
  const fill = (width: number) => {
    const lines: T[][] = [];
    let used = Infinity;
    for (const x of list) {
      if (used + gap + x.w > width + 0.01) {
        lines.push([]);
        used = -gap;
      }
      lines[lines.length - 1].push(x);
      used += gap + x.w;
    }
    return lines;
  };
  // The right width is that of some run of neighbors.
  const widths = list.flatMap((_, i) => {
    let w = -gap;
    return list.slice(i).map((x) => (w += gap + x.w));
  });
  const widest = Math.max(...list.map((x) => x.w));
  return widths.filter((w) => w >= widest).sort((a, b) => a - b).map(fill).find((lines) => lines.length <= most) ?? [list];
}
/** The first in the middle, the rest out to either side. */
const fromCenter = <T,>(list: T[]) => list.reduce<T[]>((out, x, i) => (i % 2 ? [x, ...out] : [...out, x]), []);

/** Pixels to a centimetre once the scene fits a stage with this much room. */
const scaleOf = (s: Scene, room: { w: number; h: number }) => Math.min(room.w / s.w, room.h / s.h, s.most);

/** The room inside .wall-stage at full width, and with a taller one. A phone's can be any height. */
const WIDE = { w: 1136, h: 488 };
const TALL = { w: 1136, h: 664 };
const PHONE = { w: 311, h: Infinity };
/** The longest line, in centimetres, before plates get small. */
const LINE = WIDE.w / 3;

/** The room a nameplate takes on a gallery wall this wide, so that it stays readable. */
export const labelRoom = (nameplates: boolean) => (w: number) => (nameplates ? Math.max(10, (46 * w) / WIDE.w) : 0);

export type Gallery = { w: number; h: number; boxes: Box[] };

/** A gallery as its owner hung it, or the tidy one. Any they haven't placed go near the middle. */
export function galleryWall(plates: WallPlate[], wall: Wall): Gallery {
  const saved = wall.placing;
  let hung: Gallery;
  if (saved) {
    const at = new Map(saved.spots.map((s) => [s.id, s]));
    const boxes = plates.map(({ edition: e }) => {
      const spot = at.get(e.displate_id) ?? { id: e.displate_id, x: saved.w / 2, y: saved.h / 2, size: 1 };
      return { ...spot, ...plateSize(e, spot.size) };
    });
    const placed = (b: Box) => Number(at.has(b.id));
    hung = { w: saved.w, h: saved.h, boxes: boxes.sort((a, b) => placed(b) - placed(a)) };
  } else {
    const tidy = arrange(plates, "gallery", wall.nameplates, false);
    const room = tidy.tall ? TALL : WIDE;
    const scale = scaleOf(tidy, room);
    const [w, h] = [room.w / scale, room.h / scale];
    hung = {
      w,
      h,
      boxes: tidy.placed.map((p) => ({
        id: p.plate.edition.displate_id,
        x: p.x + p.w / 2 + (w - tidy.w) / 2,
        y: p.y + p.h / 2 + (h - tidy.h) / 2,
        w: p.w,
        h: p.h,
        size: p.w / plateSize(p.plate.edition).w,
      })),
    };
  }
  return settle(hung, labelRoom(wall.nameplates));
}

/** A row's plates by line, as drawn: those on a line share a middle. */
export function drawnLines(scene: Scene): Placed[][] {
  const lines = new Map<number, Placed[]>();
  for (const p of scene.placed) {
    const middle = Math.round(p.y + p.h / 2);
    lines.set(middle, [...(lines.get(middle) ?? []), p]);
  }
  return [...lines.values()];
}

/** A row's lines as its owner set them, or even ones. Any they haven't placed go at the end. */
export function rowLines(plates: WallPlate[], wall: Wall): WallPlate[][] {
  if (!wall.lines) {
    return drawnLines(arrange(plates, "row", wall.nameplates, false, wall.gap)).map((line) => line.map((p) => p.plate));
  }
  const left = new Map(plates.map((p) => [p.edition.displate_id, p]));
  const take = (id: number) => {
    const p = left.get(id);
    left.delete(id);
    return p ?? [];
  };
  const lines = wall.lines.map((line) => line.flatMap(take)).filter((line) => line.length);
  const width = (line: WallPlate[]) => line.reduce((sum, p) => sum + plateSize(p.edition).w + wall.gap, -wall.gap);
  const most = Math.max(LINE, ...lines.map(width));
  for (const p of left.values()) {
    const last = lines[lines.length - 1];
    if (last && width([...last, p]) <= most) last.push(p);
    else lines.push([p]);
  }
  return lines;
}

/** Where everything goes. `narrow` is a phone, which has room only for rows. */
export function layOut(plates: WallPlate[], wall: Wall, narrow: boolean): Scene & { tall: boolean } {
  if (wall.style === "row") return arrange(plates, "row", wall.nameplates, narrow, wall.gap, rowLines(plates, wall));
  if (wall.style !== "gallery") return arrange(plates, wall.style, wall.nameplates, narrow);
  if (narrow) {
    const size = new Map(wall.placing?.spots.map((s) => [s.id, s.size]));
    const of = (p: WallPlate) => size.get(p.edition.displate_id) ?? 1;
    return arrange([...plates].sort((a, b) => of(b) - of(a)), "gallery", wall.nameplates, true);
  }
  const { w, h, boxes } = galleryWall(plates, wall);
  const at = new Map(boxes.map((b) => [b.id, b]));
  return {
    w,
    h,
    tall: isTall({ w, h }),
    shelves: [],
    // The wall fills the stage.
    most: 99,
    placed: plates.flatMap((plate) => {
      const b = at.get(plate.edition.displate_id);
      return b ? { plate, x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h, z: 1 } : [];
    }),
  };
}

/** Each style tries a few arrangements and keeps the one that shows the plates largest. */
function arrange(
  plates: WallPlate[],
  style: WallStyle,
  nameplates: boolean,
  narrow: boolean,
  gap = ROW_GAP,
  lines?: WallPlate[][],
): Scene & { tall: boolean } {
  const room = narrow ? PHONE : plates.length > 12 || (lines?.length ?? 0) > 2 ? TALL : WIDE;
  const shown = plates.slice(0, WALL_STYLES.find((s) => s.value === style)?.most ?? WALL_SIZE);
  const best = (label: number) =>
    arrangements(shown, style, label, narrow, gap, lines).reduce((a, b) => (scaleOf(b, room) > scaleOf(a, room) ? b : a));
  // Only as tall as the plates make use of.
  const done = (s: Scene) => ({ ...s, tall: room === TALL && s.h * scaleOf(s, room) > WIDE.h });
  if (!nameplates) return done(best(0));
  // Labels stay readable however small the plates get, so they need more
  // centimetres on a fuller wall.
  const first = best(14);
  return done(best(Math.max(10, 46 / scaleOf(first, room))));
}

function arrangements(
  plates: WallPlate[],
  style: WallStyle,
  label: number,
  narrow: boolean,
  rowGap: number,
  owners?: WallPlate[][],
): Scene[] {
  const items = plates.map((plate, i) => ({ plate, z: plates.length - i, ...plateSize(plate.edition) }));
  type Item = (typeof items)[number];
  const n = items.length;

  function rows(list: Item[][], gap: number, bottom = false, below = 9): Scene {
    const widths = list.map((r) => r.reduce((sum, p) => sum + p.w, 0) + gap * (r.length - 1));
    const w = Math.max(...widths);
    const placed: Placed[] = [];
    const shelves: Scene["shelves"] = [];
    let y = 0;
    list.forEach((r, i) => {
      const tall = Math.max(...r.map((p) => p.h));
      let x = (w - widths[i]) / 2;
      for (const p of r) {
        placed.push({ ...p, x, y: y + (tall - p.h) / (bottom ? 1 : 2) });
        x += p.w + gap;
      }
      if (bottom) shelves.push({ x: (w - widths[i]) / 2 - 9, y: y + tall, w: widths[i] + 18 });
      y += tall + label + (i < list.length - 1 ? below : 0);
    });
    return { w, h: y, placed, shelves, most: 5.5 };
  }
  // On a phone, three to a row once there are many.
  const phone = n > 8 ? 3 : 2;

  if (style === "spotlight") return [{ ...rows([items], 0), most: 8.5 }];
  if (style === "row") {
    // The space between lines goes with the space between plates.
    const gap = narrow ? Math.min(rowGap, 16) : rowGap;
    const lines = (list: Item[][]) => rows(list, gap, false, gap * 0.75);
    if (owners) {
      const at = new Map(items.map((p) => [p.plate, p]));
      const list = owners.map((line) => line.map((p) => at.get(p)!));
      return [lines(narrow ? list.flatMap((line) => chunk(line, phone)) : list)];
    }
    const one = lines([items]);
    // Another line starts once one would make the plates small.
    if (n < 2 || one.w <= LINE) return [one];
    return [2, 3, 4, 5].map((most) => lines(wrap(items, gap, most)));
  }

  if (style === "shelf") {
    const across = narrow ? [phone] : [1, 2, 3].map((shelves) => Math.ceil(n / shelves));
    return across.map((a) => {
      const scene = rows(chunk(items, a).map(fromCenter), -5, true);
      // Room for the shelves, which are wider than what's on them.
      return {
        ...scene,
        w: scene.w + 18,
        h: Math.max(scene.h, scene.shelves[scene.shelves.length - 1].y + 5),
        placed: scene.placed.map((p) => ({ ...p, x: p.x + 9 })),
        shelves: scene.shelves.map((s) => ({ ...s, x: s.x + 9 })),
      };
    });
  }

  if (style === "grid") {
    // Two rows at least from four up: one would be the row again.
    const across = narrow ? [phone] : n < 4 ? [n] : [2, 3, 4].map((r) => Math.ceil(n / r)).filter((a) => a > 1);
    // Every column as wide as the widest plate, so the grid lines up.
    const w = Math.max(...items.map((p) => p.w));
    return across.map((a) => {
      const scene = rows(chunk(items.map((p) => ({ ...p, w, real: p.w })), a), 10);
      return {
        ...scene,
        placed: scene.placed.map((p) => {
          const real = (p as Placed & { real: number }).real;
          return { ...p, w: real, x: p.x + (w - real) / 2 };
        }),
      };
    });
  }

  // Gallery: the centerpiece larger, the rest in columns around it, the
  // earliest picks nearest.
  const others = items.slice(1);
  const hero = (scale: number): Item => ({ ...items[0], ...plateSize(plates[0].edition, scale) });
  if (narrow) return [rows([[hero(1.35)], ...chunk(others, phone)], 9)];
  return (others.length <= 2 ? [1] : others.length <= 6 ? [2] : [2, 3]).map((deep) => {
    const left: Item[][] = [];
    const right: Item[][] = [];
    others.forEach((p, i) => {
      const side = i % 2 ? right : left;
      const at = Math.floor(i / (2 * deep));
      (side[at] ??= []).push(p);
    });
    const columns = [...left.reverse(), [hero(deep > 2 ? 1.8 : 1.35)], ...right];
    const placed: Placed[] = [];
    let x = 0;
    columns.forEach((col, i) => {
      const w = Math.max(...col.map((p) => p.w));
      // Neighbouring columns sit a touch high and low, as people hang them.
      const shift = col.length > 1 ? (i % 2 ? 4 : -4) : 0;
      let y = shift - (col.reduce((sum, p) => sum + p.h + label, 0) + 8 * (col.length - 1)) / 2;
      for (const p of col) {
        placed.push({ ...p, x: x + (w - p.w) / 2, y });
        y += p.h + label + 8;
      }
      x += w + 11;
    });
    const top = Math.min(...placed.map((p) => p.y));
    return {
      w: x - 11,
      h: Math.max(...placed.map((p) => p.y + p.h + label)) - top,
      placed: placed.map((p) => ({ ...p, y: p.y - top })),
      shelves: [],
      most: 5.5,
    };
  });
}
