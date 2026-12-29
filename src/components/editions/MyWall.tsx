"use client";

import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { type Edition, editionName } from "@/lib/editions";
import {
  drawnLines,
  type Gallery,
  galleryWall,
  labelRoom,
  layOut,
  MOST_GAP,
  plateSize,
  rowLines,
  type Scene,
  type Wall,
  WALL_ROOMS,
  WALL_SIZE,
  WALL_STYLES,
  type WallPlate,
  wallPlates,
  type WallSettings,
  wallSettings,
} from "@/lib/editionWall";
import { useMyEditions } from "@/lib/myEditions";
import { supabase } from "@/lib/supabase";
import { type Box, clearPlace, type Guides, largerWall, packLines, packPlacing, putInLine, settle, smallerWall, snapPlace } from "@/lib/wallPlacing";
import { Chip } from "../CatalogBrowser";
import { EditionImg } from "./EditionImg";
import { EditionWall, useWide } from "./EditionWall";

type Save = (change: Partial<WallSettings>, tag?: string) => void;

/** Your wall at the top of My Collection. "Arrange wall" lets you drag the plates about. Each change saves straight away. */
export function MyWall({ owned, editions }: { owned: Edition[]; editions: Map<number, Edition> }) {
  const { user, profile, refreshProfile } = useAuth();
  const { copies } = useMyEditions();
  const [editing, setEditing] = useState(false);
  // Shown while saving; null = as saved.
  const [pending, setPending] = useState<Partial<WallSettings> | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One save at a time. Changes made during one go together in the next.
  const queue = useRef(Promise.resolve());
  const unsaved = useRef<Partial<WallSettings>>({});

  if (!profile || !user || !owned.length) return null;
  const now = { ...profile, ...pending };
  const wall = wallSettings(now);
  const plates = wallPlates(editions, copies, wall.picks);
  // Before the migration there's nowhere to save to.
  const canEdit = profile.wall_lines !== undefined;

  function save(change: Partial<WallSettings>) {
    setPending((p) => ({ ...p, ...change }));
    setError(null);
    Object.assign(unsaved.current, change);
    queue.current = queue.current.then(async () => {
      const next = unsaved.current;
      if (!Object.keys(next).length) return;
      unsaved.current = {};
      const { error: failed } = await supabase.from("profiles").update(next).eq("id", user!.id);
      if (failed) setError("Couldn’t save that. Please try again.");
      if (Object.keys(unsaved.current).length) return;
      await refreshProfile();
      if (!Object.keys(unsaved.current).length) setPending(null);
    });
  }

  const button = (
    <button
      type="button"
      aria-expanded={editing}
      onClick={() => setEditing(!editing)}
      className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/85"
    >
      {editing ? "Done" : "Arrange wall"}
    </button>
  );

  return (
    <div className="mb-10">
      {editing ? (
        <WallEditor
          wall={wall}
          plates={plates}
          owned={owned}
          saved={{
            wall_picks: now.wall_picks ?? null,
            wall_spots: now.wall_spots ?? null,
            wall_style: now.wall_style ?? null,
            wall_room: now.wall_room ?? null,
            wall_nameplates: now.wall_nameplates ?? true,
            wall_gap: now.wall_gap ?? null,
            wall_lines: now.wall_lines ?? null,
          }}
          save={save}
          done={button}
        />
      ) : (
        <EditionWall title="Your wall" plates={plates} wall={wall} actions={canEdit && button} />
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** What letting go would do. */
type Act =
  | { do: "swap"; with: number }
  | { do: "place"; box: Box; guides: Guides }
  /** Into a row, leaving these lines. The rest is the mark that shows where. */
  | { do: "insert"; lines: number[][]; fresh: boolean; mark: { x: number; y: number; w: number; h: number } }
  | { do: "last" | "down" | "nothing"; why?: string };
type Held = { edition: Edition; from: "wall" | "tray"; x: number; y: number; w: number; h: number; act: Act };

const SIZES = [1, 1.35, 1.8];
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function WallEditor({
  wall,
  plates,
  owned,
  saved,
  save: saveNow,
  done,
}: {
  wall: Wall;
  plates: WallPlate[];
  owned: Edition[];
  saved: WallSettings;
  save: (change: Partial<WallSettings>) => void;
  done: React.ReactNode;
}) {
  const wide = useWide();
  const [selected, setSelected] = useState<number | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [said, setSaid] = useState("");
  const [past, setPast] = useState<WallSettings[]>([]);
  const lastTag = useRef<string | undefined>(undefined);
  const sceneBox = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  // The click that ends a drag isn't a press.
  const dragged = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  // Anywhere on a gallery wall; set places otherwise, and on a phone.
  const free = wall.style === "gallery" && wide;
  // Between any two in a row.
  const row = wall.style === "row";
  const scene = layOut(plates, wall, !wide);
  const label = labelRoom(wall.nameplates);
  const byId = new Map(owned.map((e) => [e.displate_id, e]));
  // Changes start from what's hanging, their rarest included.
  const ids = plates.map((p) => p.edition.displate_id);
  const up = new Set(scene.placed.map((p) => p.plate.edition.displate_id));
  const full = ids.length >= WALL_SIZE;
  const most = WALL_STYLES.find((s) => s.value === wall.style)?.most ?? WALL_SIZE;
  const chosen = selected !== null && up.has(selected) ? byId.get(selected) : undefined;
  const lines = row ? rowLines(plates, wall).map((line) => line.map((p) => p.edition.displate_id)) : [];
  const nameOf = (id: number) => editionName(byId.get(id)!);

  /** Changes with the same tag in a row, such as holding an arrow key, are undone together. */
  const save: Save = (change, tag) => {
    if (!tag || tag !== lastTag.current) setPast((p) => [...p.slice(-49), saved]);
    lastTag.current = tag;
    saveNow(change);
  };
  function undo() {
    const before = past[past.length - 1];
    if (!before) return;
    lastTag.current = undefined;
    setPast(past.slice(0, -1));
    saveNow(before);
    setSaid("Undone.");
  }

  const spotsOf = (g: Gallery) => packPlacing({ w: g.w, h: g.h, spots: g.boxes });
  /** The saved places with one edition standing in for another. */
  const renamed = (as: (id: number) => number) =>
    wall.placing && packPlacing({ ...wall.placing, spots: wall.placing.spots.map((s) => ({ ...s, id: as(s.id) })) });

  function swap(a: number, b: number, tag?: string) {
    const other = (id: number) => (id === a ? b : id === b ? a : id);
    if (row) save({ wall_picks: ids, wall_lines: packLines(lines.map((line) => line.map(other))) }, tag);
    else
    save({ wall_picks: ids.map(other), ...(wall.style === "gallery" && wall.placing ? { wall_spots: renamed(other) } : {}) }, tag);
    setSaid(`${nameOf(a)} and ${nameOf(b)} swapped places.`);
  }
  /** From the tray onto one that's hanging. */
  function putOn(id: number, target: number) {
    if (ids.includes(id)) return swap(id, target);
    const as = (x: number) => (x === target ? id : x);
    const next = ids.map(as);
    // A row or a spotlight shows only some of them: the other waits its turn.
    if (most < WALL_SIZE && !full) save({ wall_picks: [...next, target] });
    else save({ wall_picks: next, ...(wall.placing ? { wall_spots: renamed(as) } : {}), ...(wall.lines ? { wall_lines: packLines(wall.lines.map((l) => l.map(as))) } : {}) });
    setSaid(`${nameOf(id)} is up in place of ${nameOf(target)}.`);
  }
  function hang(id: number) {
    const rest = ids.filter((x) => x !== id);
    if (rest.length >= WALL_SIZE) return;
    const at = Math.min(rest.length, most - 1);
    save({ wall_picks: [...rest.slice(0, at), id, ...rest.slice(at)] });
    setSelected(id);
    setSaid(`${nameOf(id)} is up.`);
  }
  function insert(id: number, next: number[][]) {
    save({ wall_picks: ids.includes(id) ? ids : [...ids, id], wall_lines: packLines(next) });
    setSelected(id);
    const line = next.findIndex((l) => l.includes(id));
    setSaid(`${nameOf(id)} is number ${next[line].indexOf(id) + 1} on line ${line + 1}.`);
  }
  function takeDown(id: number) {
    // The last one stays: an empty wall would go back to the rarest.
    if (ids.length === 1) return;
    save({ wall_picks: ids.filter((x) => x !== id) });
    setSelected(null);
    setSaid(`${nameOf(id)} is down.`);
    // Its buttons go with it: keep keyboard users here.
    bar.current?.focus();
  }
  function place(box: Box, tag?: string) {
    const g = galleryWall(plates, wall);
    save(
      {
        wall_picks: ids.includes(box.id) ? ids : [...ids, box.id],
        wall_spots: spotsOf({ ...g, boxes: [...g.boxes.filter((b) => b.id !== box.id), box] }),
      },
      tag,
    );
  }

  /** A step that way on a gallery wall, past any in the way; otherwise into the next place. */
  function move(id: number, [dx, dy]: [number, number], far = false) {
    if (free) {
      const g = galleryWall(plates, wall);
      const box = g.boxes.find((b) => b.id === id)!;
      const others = g.boxes.filter((b) => b.id !== id);
      for (let by = far ? 10 : 2; by < Math.max(g.w, g.h); by += 1) {
        const x = box.x + dx * by;
        const y = box.y + dy * by;
        const at = clearPlace({ ...box, x, y }, others, g, label(g.w));
        if (!at || Math.abs(at.x - x) + Math.abs(at.y - y) > 0.01) continue;
        place({ ...box, ...at }, `move ${id}`);
        return;
      }
      setSaid("There’s no more room that way.");
      return;
    }
    if (row) {
      const flat = lines.flat();
      const beside = dx && flat[flat.indexOf(id) + dx];
      if (beside) return swap(id, beside);
      const on = lines.findIndex((line) => line.includes(id));
      const there = lines[on + dy];
      if (dy && there) {
        // Onto the next line, about as far along.
        const along = Math.round(((lines[on].indexOf(id) + 0.5) / lines[on].length) * there.length);
        insert(id, putInLine(lines, id, along ? { beside: there[along - 1], after: true } : { beside: there[0], after: false }));
      } else if (dy && lines[on].length > 1) insert(id, putInLine(lines, id, { line: dy < 0 ? 0 : lines.length }));
      else setSaid("There’s nothing that way.");
      return;
    }
    const middle = (p: Scene["placed"][number]) => [p.x + p.w / 2, p.y + p.h / 2];
    const from = middle(scene.placed.find((p) => p.plate.edition.displate_id === id)!);
    const [next] = scene.placed
      .map((p) => {
        const [x, y] = middle(p);
        const along = (x - from[0]) * dx + (y - from[1]) * dy;
        const across = Math.abs((x - from[0]) * dy) + Math.abs((y - from[1]) * dx);
        return { id: p.plate.edition.displate_id, along, far: along + across * 3 };
      })
      .filter((p) => p.along > 12)
      .sort((a, b) => a.far - b.far);
    if (next) swap(id, next.id);
    else setSaid("There’s nothing that way.");
  }

  const gallery = free ? galleryWall(plates, wall) : null;
  const chosenBox = gallery?.boxes.find((b) => b.id === selected);
  const bigger = chosenBox && SIZES.find((s) => s > chosenBox.size + 0.02);
  const smaller = chosenBox && [...SIZES].reverse().find((s) => s < chosenBox.size - 0.02);
  function resize(size: number | undefined) {
    if (!gallery || !chosenBox || !chosen || !size) return;
    const box = { ...chosenBox, size, ...plateSize(chosen, size) };
    // It keeps its place, and the others make room.
    const g = settle({ ...gallery, boxes: [box, ...gallery.boxes.filter((b) => b.id !== box.id)] }, label);
    save({ wall_picks: ids, wall_spots: spotsOf(g) });
  }
  const larger = gallery && largerWall(gallery);
  const less = gallery && smallerWall(gallery, label(gallery.w));
  const setWall = (g: Gallery | null) => g && save({ wall_picks: ids, wall_spots: spotsOf(settle(g, label)) });

  function lift(ev: ReactPointerEvent<HTMLElement>, id: number, from: Held["from"]) {
    if (ev.button !== 0 || !ev.isPrimary || !sceneBox.current) return;
    stop.current?.();
    const edition = byId.get(id)!;
    const { pointerId, clientX: startX, clientY: startY } = ev;
    const scale = sceneBox.current.getBoundingClientRect().width / scene.w;
    const spot = scene.placed.find((p) => p.plate.edition.displate_id === id);
    const cm = spot ?? plateSize(edition);
    const on = ev.currentTarget.getBoundingClientRect();
    // From where it was taken hold of to its middle.
    const grabX = from === "wall" ? on.left + on.width / 2 - startX : 0;
    const grabY = from === "wall" ? on.top + on.height / 2 - startY : 0;
    const others = gallery?.boxes.filter((b) => b.id !== id) ?? [];
    let act: Act | null = null;

    function read(x: number, y: number): Act {
      const el = sceneBox.current!;
      const room = el.closest(".wall-room")!.getBoundingClientRect();
      if (x < room.left || x > room.right || y < room.top || y > room.bottom) {
        if (from === "tray") return { do: "nothing" };
        return ids.length > 1 ? { do: "down" } : { do: "nothing", why: "The last one stays up." };
      }
      const r = el.getBoundingClientRect();
      const px = (x - r.left) / scale;
      const py = (y - r.top) / scale;
      const under = scene.placed
        .filter((p) => p.plate.edition.displate_id !== id && px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h)
        .sort((a, b) => b.z - a.z)[0];
      const noRoom = from === "tray" && full && !ids.includes(id);
      if (row && !noRoom) {
        const idOf = (p: Scene["placed"][number]) => p.plate.edition.displate_id;
        // As drawn: a phone breaks long lines up.
        const drawn = drawnLines(scene).map((line) => ({
          line,
          top: Math.min(...line.map((p) => p.y)),
          foot: Math.max(...line.map((p) => p.y + p.h)),
        }));
        const same = (next: number[][]) => packLines(next).join() === packLines(lines).join();
        const stay: Act = { do: "nothing", why: "Drop it between any two, or between lines to start a new one" };
        // Between lines, or past the first or last, starts a new one.
        for (let i = 0; wide && i <= drawn.length; i++) {
          const above = drawn[i - 1]?.foot;
          const below = drawn[i]?.top;
          const slack = above === undefined || below === undefined ? 3 : Math.max(0, 5 - (below - above) / 2);
          if (py < (above ?? -Infinity) - slack || py > (below ?? Infinity) + slack) continue;
          const next = putInLine(lines, id, { line: i });
          if (same(next)) return stay;
          const y = above === undefined ? below - 4 : below === undefined ? scene.h + 2 : (above + below) / 2;
          return { do: "insert", lines: next, fresh: true, mark: { x: scene.w / 2, y, w: scene.w, h: 1 } };
        }
        const far = (l: (typeof drawn)[number]) => Math.abs((l.top + l.foot) / 2 - py);
        const over = drawn.reduce((a, b) => (far(b) < far(a) ? b : a));
        const line = over.line.filter((p) => idOf(p) !== id);
        const middle = px + grabX / scale;
        const along = line.filter((p) => p.x + p.w / 2 < middle).length;
        const [before, after] = [line[along - 1], line[along]];
        if (!before && !after) return stay;
        const next = putInLine(lines, id, before ? { beside: idOf(before), after: true } : { beside: idOf(after), after: false });
        if (same(next)) return stay;
        const x = before && after ? (before.x + before.w + after.x) / 2 : before ? before.x + before.w + 3 : after.x - 3;
        return { do: "insert", lines: next, fresh: false, mark: { x, y: (over.top + over.foot) / 2, w: 1, h: over.foot - over.top } };
      }
      if (under) return { do: "swap", with: under.plate.edition.displate_id };
      if (noRoom) {
        return { do: "nothing", why: "The wall is full. Drop it on one to replace it." };
      }
      if (gallery) {
        const size = others.length === gallery.boxes.length ? 1 : gallery.boxes.find((b) => b.id === id)!.size;
        const box: Box = { id, size, x: px + grabX / scale, y: py + grabY / scale, w: cm.w, h: cm.h };
        const snapped = snapPlace(box, others, gallery, label(gallery.w), 9 / scale);
        const at = clearPlace({ ...box, ...snapped }, others, gallery, label(gallery.w));
        if (!at) return { do: "nothing", why: "There’s no room for it. Make the wall larger, or take one down." };
        // Only the lines it still sits on.
        const guides = {
          x: Math.abs(at.x - snapped.x) < 0.01 ? snapped.guides.x : null,
          y: Math.abs(at.y - snapped.y) < 0.01 ? snapped.guides.y : null,
        };
        return { do: "place", box: { ...box, ...at }, guides };
      }
      return from === "tray" ? { do: "last" } : { do: "nothing" };
    }

    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      if (!act && Math.hypot(m.clientX - startX, m.clientY - startY) < 6) return;
      dragged.current = true;
      act = read(m.clientX, m.clientY);
      setHeld({ edition, from, x: m.clientX + grabX, y: m.clientY + grabY, w: cm.w * scale, h: cm.h * scale, act });
    };
    const end = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", onEscape);
      stop.current = null;
      setHeld(null);
      setTimeout(() => (dragged.current = false));
    };
    const onUp = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      end();
      if (!act) return;
      if (act.do === "swap") {
        if (from === "wall") swap(id, act.with);
        else putOn(id, act.with);
      } else if (act.do === "place") {
        place(act.box);
        setSaid(`${editionName(edition)} is in its new place.`);
      } else if (act.do === "insert") insert(id, act.lines);
      else if (act.do === "last") hang(id);
      else if (act.do === "down") takeDown(id);
      if (act.do === "swap" || act.do === "place") setSelected(id);
    };
    const onEscape = (k: globalThis.KeyboardEvent) => k.key === "Escape" && end();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", onEscape);
    stop.current = end;
  }

  function onKey(ev: KeyboardEvent, id: number) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const way = ARROWS[ev.key];
    if (way) {
      setSelected(id);
      move(id, way, ev.shiftKey);
    } else if (ev.key === "Delete" || ev.key === "Backspace") takeDown(id);
    else if (ev.key === "Escape") setSelected(null);
    else return;
    ev.preventDefault();
  }

  const act = held?.act;
  const hint = !act
    ? null
    : act.do === "swap"
      ? held.from === "wall" || ids.includes(held.edition.displate_id)
        ? `Swap with ${nameOf(act.with)}`
        : `Hang it in place of ${nameOf(act.with)}`
      : act.do === "place" || act.do === "insert"
        ? act.do === "insert" && act.fresh
          ? "Start a new line here"
          : "Hang it here"
        : act.do === "last"
          ? "Hang it at the end"
          : act.do === "down"
            ? "Take it down"
            : (act.why ?? (held.from === "tray" ? "Drag it onto the wall" : "Drop it on another to swap them"));
  const heading = "text-sm font-semibold";
  const small = "h-8 rounded-full border border-line bg-surface px-3 text-sm font-medium hover:bg-paper disabled:opacity-35 aria-disabled:opacity-35";

  return (
    <>
      <EditionWall
        title="Your wall"
        plates={plates}
        wall={wall}
        actions={done}
        editing={{
          scene: sceneBox,
          selected,
          lifted: held?.from === "wall" ? held.edition.displate_id : null,
          target: act?.do === "swap" ? act.with : null,
          landing:
            act?.do === "place"
              ? { ...act.box, guides: act.guides }
              : act?.do === "insert"
                ? { ...act.mark, guides: { x: null, y: null } }
                : null,
          onLift: (ev, id) => lift(ev, id, "wall"),
          onSelect: (id) => {
            if (!dragged.current) setSelected(selected === id ? null : id);
          },
          onKey,
        }}
      />
      {held && (
        <div className="wall-held" style={{ left: held.x, top: held.y, width: held.w, height: held.h }}>
          <EditionImg edition={held.edition} className="block size-full object-cover" />
        </div>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>

      <div className="mt-3 rounded-2xl border border-line bg-surface">
        <div
          ref={bar}
          tabIndex={-1}
          role="group"
          aria-label="Arranging"
          className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 outline-none sm:px-6"
        >
          {chosen && !held ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <b className="mr-1.5 max-w-60 truncate text-sm">{editionName(chosen)}</b>
              {scene.placed.length > 1 && <Arrows className={small} onMove={(way, far) => move(chosen.displate_id, way, far)} />}
              {free && (
                <>
                  <button type="button" className={small} aria-disabled={!smaller} onClick={() => resize(smaller)}>
                    Smaller
                  </button>
                  <button type="button" className={small} aria-disabled={!bigger} onClick={() => resize(bigger)}>
                    Bigger
                  </button>
                </>
              )}
              <button type="button" className={small} disabled={ids.length === 1} onClick={() => takeDown(chosen.displate_id)}>
                Take down
              </button>
            </div>
          ) : (
            <p className={`text-sm ${held ? "font-semibold" : "text-muted"}`}>
              {hint ??
                (free
                  ? "Drag a plate anywhere on the wall, or onto another to swap them. Press one for its size."
                  : wall.style === "gallery"
                    ? "Drag a plate onto another to swap them. On a larger screen you can hang them anywhere."
                    : wall.style === "spotlight"
                      ? "Drag a plate up from below to put it in the light."
                      : row
                        ? "Drag a plate between any two, or between lines to start a new one."
                        : "Drag a plate onto another to swap them.")}
            </p>
          )}
          <div className="flex gap-1.5">
            {((free && wall.placing) || (row && wall.lines)) && (
              <button type="button" className={small} onClick={() => save(row ? { wall_lines: null } : { wall_spots: null })}>
                Tidy up
              </button>
            )}
            <button type="button" className={small} aria-disabled={!past.length} onClick={undo}>
              Undo
            </button>
          </div>
        </div>
        <Tray
          waiting={owned.filter((e) => !up.has(e.displate_id))}
          count={`${ids.length} of ${WALL_SIZE} up`}
          isFull={(id) => full && !ids.includes(id)}
          onLift={(ev, id) => lift(ev, id, "tray")}
          onPress={(id) => !dragged.current && hang(id)}
          rarest={saved.wall_picks ? () => save({ wall_picks: null, wall_spots: null, wall_lines: null }) : undefined}
        />

        <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="space-y-6">
            <div role="group" aria-label="How they hang">
              <p className={heading}>How they hang</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {WALL_STYLES.map((s) => (
                  <Chip key={s.value} ariaPressed active={wall.style === s.value} onClick={() => save({ wall_style: s.value })}>
                    {s.label}
                  </Chip>
                ))}
              </div>
              {ids.length > most && (
                <p className="mt-2 text-xs text-muted">{most === 1 ? "This shows one at a time." : `This shows ${most} at a time.`}</p>
              )}
            </div>
            {row && (
              <label className="block max-w-72">
                <span className={`flex justify-between ${heading}`}>
                  Space between plates <span className="font-normal text-muted">{wall.gap} cm</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={MOST_GAP}
                  value={wall.gap}
                  aria-valuetext={`${wall.gap} centimeters`}
                  onChange={(e) => save({ wall_gap: Number(e.target.value) }, "gap")}
                  className="mt-2 w-full accent-[var(--color-accent)]"
                />
              </label>
            )}
            {free && (
              <div role="group" aria-label="Wall size">
                <p className={heading}>Wall size</p>
                <div className="mt-2 flex gap-1.5">
                  <button type="button" className={small} aria-disabled={!less} onClick={() => setWall(less)}>
                    Smaller wall
                  </button>
                  <button type="button" className={small} aria-disabled={!larger} onClick={() => setWall(larger)}>
                    Larger wall
                  </button>
                </div>
                <p className="mt-2 text-xs text-muted">A larger wall leaves more space around the plates.</p>
              </div>
            )}
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={wall.nameplates}
                onChange={(e) => save({ wall_nameplates: e.target.checked })}
                className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
              />
              <span>
                <span className="font-semibold">Nameplates</span>
                <span className="block text-xs text-muted">
                  A copy&rsquo;s number appears only if you&rsquo;ve ticked &ldquo;Show my number to others&rdquo; on it.
                </span>
              </span>
            </label>
          </div>
          <div role="group" aria-label="Room">
            <p className={heading}>Room</p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {WALL_ROOMS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  aria-pressed={wall.room === r.value}
                  onClick={() => save({ wall_room: r.value })}
                  className={`rounded-xl border p-1 text-xs ${
                    wall.room === r.value ? "border-ink font-semibold" : "border-line text-muted hover:border-ink/30"
                  }`}
                >
                  <span className="wall-room block h-12 rounded-lg" data-room={r.value} />
                  <span className="mt-1 block">{r.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** For moving a plate without dragging. */
function Arrows({ className, onMove }: { className: string; onMove: (way: [number, number], far: boolean) => void }) {
  return [
    ["←", "left", ARROWS.ArrowLeft] as const,
    ["↑", "up", ARROWS.ArrowUp] as const,
    ["↓", "down", ARROWS.ArrowDown] as const,
    ["→", "right", ARROWS.ArrowRight] as const,
  ].map(([arrow, name, way]) => (
    <button key={name} type="button" aria-label={`Move it ${name}`} className={className} onClick={(ev) => onMove(way, ev.shiftKey)}>
      {arrow}
    </button>
  ));
}

/** The ones that aren't up, to drag onto the wall or press. */
function Tray({
  waiting,
  count,
  isFull,
  onLift,
  onPress,
  rarest,
}: {
  waiting: Edition[];
  count: string;
  isFull: (id: number) => boolean;
  onLift: (ev: ReactPointerEvent<HTMLElement>, id: number) => void;
  onPress: (id: number) => void;
  rarest?: () => void;
}) {
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const found = waiting.filter((e) => !words || `${editionName(e)} ${e.maker_name}`.toLowerCase().includes(words));
  const full = waiting.length > 0 && waiting.every((e) => isFull(e.displate_id));
  return (
    <div className="border-b border-line px-4 py-3 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm">
          <b className="font-semibold">Not on the wall</b>{" "}
          <span className="text-xs text-muted">
            {count}.{" "}
            {full ? "The wall is full: drop one on a plate to replace it." : waiting.length > 0 && "Drag one up, or press it to hang it."}
          </span>
        </p>
        <div className="flex items-center gap-4">
          {rarest && (
            <button type="button" onClick={rarest} className="text-sm font-medium text-accent hover:underline">
              Use my rarest
            </button>
          )}
          {(waiting.length > 12 || search) && (
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search yours"
              aria-label="Search the ones not on the wall"
              className="h-8 w-44 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent"
            />
          )}
        </div>
      </div>
      {found.length > 0 ? (
        <ul className="wall-tray mt-2 flex items-center gap-3 overflow-x-auto p-1 pb-2">
          {found.map((e) => (
            <li key={e.displate_id} className="shrink-0">
              <button
                type="button"
                aria-label={`Hang ${editionName(e)}`}
                aria-disabled={isFull(e.displate_id)}
                title={editionName(e)}
                onPointerDown={(ev) => onLift(ev, e.displate_id)}
                onDragStart={(ev) => ev.preventDefault()}
                onClick={() => onPress(e.displate_id)}
                className="block"
              >
                <EditionImg
                  edition={e}
                  size="small"
                  className={`block object-cover ${e.orientation === "landscape" ? "aspect-[7/5] w-28" : "aspect-[5/7] w-20"}`}
                />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-3 text-sm text-muted">{waiting.length ? "None of yours match." : "All of yours are up."}</p>
      )}
    </div>
  );
}
