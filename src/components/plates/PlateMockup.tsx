"use client";

import { useEffect, useRef, useState } from "react";
import { type CatalogShard, displateImage } from "@/lib/catalog";
import {
  CARD_CM,
  MAX_PLACEMENTS,
  type Placement,
  plateCm,
  plateImage,
  type PlateOrientation,
  type PlateSize,
  SNAP_CM,
} from "@/lib/plates";

type Drag = {
  shard: number;
  from: "tray" | "plate";
  /** Where on the card it was grabbed, as a fraction of its width and height. */
  grabX: number;
  grabY: number;
  startX: number;
  startY: number;
  px: number;
  py: number;
  moved: boolean;
  /** The plate's size on screen when the drag began, in px. */
  plateW: number;
  plateH: number;
};

export type TrayGroup = { label: string; shards: CatalogShard[] };

const round = (n: number) => Math.round(n * 10000) / 10000;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A shard's art, cut to a card with rounded corners. */
function CardArt({ shard, width }: { shard: CatalogShard | undefined; width: number }) {
  const src = shard && shard.image_status !== "broken" ? displateImage(shard.image_url, width) : null;
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={shard!.display_name}
      draggable={false}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="pointer-events-none h-full w-full object-cover select-none"
    />
  ) : (
    <span className="grid h-full w-full place-items-center bg-paper p-1 text-center text-[10px] leading-tight text-muted">
      {shard?.display_name ?? "Shard"}
    </span>
  );
}

/**
 * A plate at true scale with shards laid on it. Read-only, or editable:
 * drag shards from the tray onto the plate, move them, and drag them off (or
 * press Delete) to take them away. Cards snap to a half-centimetre grid;
 * arrow keys nudge the focused card.
 */
export function PlateMockup({
  imageUrl,
  size,
  orientation,
  shards,
  layout,
  onChange,
  tray,
  cardImageWidth = 200,
  plateImageWidth = 1200,
  compact = false,
  className = "",
}: {
  imageUrl: string;
  size: PlateSize;
  orientation: PlateOrientation;
  /** Every shard that may be on the plate, by id. */
  shards: Map<number, CatalogShard>;
  layout: Placement[];
  /** Makes it editable. */
  onChange?: (layout: Placement[]) => void;
  /** Shards to pick from, in groups (editable only). */
  tray?: TrayGroup[];
  cardImageWidth?: number;
  plateImageWidth?: number;
  /** A small preview (gallery tiles): no glow, and the sheen plays only on hover. */
  compact?: boolean;
  className?: string;
}) {
  const plateRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The holo sheen plays once when the plate comes into view, then rests.
  const [sheen, setSheen] = useState<"idle" | "playing" | "done">("idle");

  const editable = !!onChange;
  const plate = plateCm(size, orientation);
  const cardW = CARD_CM.w / plate.w;
  const cardH = CARD_CM.h / plate.h;
  const snapX = SNAP_CM / plate.w;
  const snapY = SNAP_CM / plate.h;
  const shown = layout.filter((p) => shards.has(p.s));
  // Every shard takes its turn in the sheen (commons get a faint light pass).
  const sheenOrder = shown.map((p) => p.s);
  const placed = new Set(layout.map((p) => p.s));

  /** Snaps a top-left corner to the grid and keeps the card on the plate. */
  const fit = (x: number, y: number) => ({
    x: round(clamp(Math.round(x / snapX) * snapX, 0, 1 - cardW)),
    y: round(clamp(Math.round(y / snapY) * snapY, 0, 1 - cardH)),
  });

  const put = (s: number, x: number, y: number) => {
    if (!onChange) return;
    if (!placed.has(s) && layout.length >= MAX_PLACEMENTS) {
      setNote(`A plate holds at most ${MAX_PLACEMENTS} shards here.`);
      return;
    }
    setNote(null);
    // Moved or added cards go on top.
    onChange([...layout.filter((p) => p.s !== s), { s, ...fit(x, y) }]);
  };
  const remove = (s: number) => onChange?.(layout.filter((p) => p.s !== s));

  /** The first spot, left to right and top to bottom, that no card covers. */
  function freeSpot(): { x: number; y: number } {
    const gap = 0.5 / plate.w;
    const gapY = 0.5 / plate.h;
    for (let y = gapY; y + cardH <= 1; y += cardH + gapY) {
      for (let x = gap; x + cardW <= 1; x += cardW + gap) {
        const hit = layout.some((p) => p.x < x + cardW && p.x + cardW > x && p.y < y + cardH && p.y + cardH > y);
        if (!hit) return { x, y };
      }
    }
    return { x: (1 - cardW) / 2, y: (1 - cardH) / 2 };
  }

  function start(e: React.PointerEvent, shard: number, from: Drag["from"]) {
    if (!editable || e.button !== 0) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const plateBox = plateRef.current?.getBoundingClientRect();
    if (!plateBox) return;
    const d: Drag = {
      shard,
      from,
      grabX: (e.clientX - box.left) / box.width,
      grabY: (e.clientY - box.top) / box.height,
      startX: e.clientX,
      startY: e.clientY,
      px: e.clientX,
      py: e.clientY,
      moved: false,
      plateW: plateBox.width,
      plateH: plateBox.height,
    };
    dragRef.current = d;
    setDrag(d);
  }

  // While dragging, follow the pointer anywhere on the page.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const moved = d.moved || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4;
      const next = { ...d, px: e.clientX, py: e.clientY, moved };
      dragRef.current = next;
      setDrag(next);
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      const rect = plateRef.current?.getBoundingClientRect();
      if (!d || !rect) return;
      if (!d.moved) {
        // A click: tray cards go to the first free spot.
        if (d.from === "tray" && !placed.has(d.shard)) {
          const spot = freeSpot();
          put(d.shard, spot.x, spot.y);
        }
        return;
      }
      const w = rect.width * cardW;
      const h = rect.height * cardH;
      const left = e.clientX - d.grabX * w;
      const top = e.clientY - d.grabY * h;
      const cx = left + w / 2;
      const cy = top + h / 2;
      const over = cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom;
      if (over) put(d.shard, (left - rect.left) / rect.width, (top - rect.top) / rect.height);
      else if (d.from === "plate") remove(d.shard);
    };
    const cancel = () => {
      dragRef.current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
    // The handlers read the latest layout through put/remove on each drag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, layout]);

  function nudge(e: React.KeyboardEvent, p: Placement) {
    if (!editable) return;
    const step = e.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-snapX * step, 0],
      ArrowRight: [snapX * step, 0],
      ArrowUp: [0, -snapY * step],
      ArrowDown: [0, snapY * step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      put(p.s, p.x + dx, p.y + dy);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(p.s);
    }
  }

  // The card being dragged, following the pointer.
  const ghost =
    drag && drag.moved ? (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-50 overflow-hidden shadow-[0_12px_30px_rgb(0_0_0/0.5)]"
        style={{
          left: drag.px - drag.grabX * drag.plateW * cardW,
          top: drag.py - drag.grabY * drag.plateH * cardH,
          width: drag.plateW * cardW,
          height: drag.plateH * cardH,
          borderRadius: `${(CARD_CM.radius / CARD_CM.w) * 100}% / ${(CARD_CM.radius / CARD_CM.h) * 100}%`,
        }}
      >
        <CardArt shard={shards.get(drag.shard)} width={cardImageWidth} />
      </div>
    ) : null;

  // Once the plate is mostly on screen, sweep the sheen across its shards in
  // turn, then take the class away so later drags and drops don't replay it.
  const sheenCount = sheenOrder.length;
  useEffect(() => {
    if (compact || sheen !== "idle" || !sheenCount || !plateRef.current) return;
    const el = plateRef.current;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          setSheen("playing");
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [compact, sheen, sheenCount]);
  useEffect(() => {
    if (sheen !== "playing") return;
    const t = window.setTimeout(() => setSheen("done"), 3000 + Math.min(sheenCount, 8) * 150);
    return () => window.clearTimeout(t);
  }, [sheen, sheenCount]);

  const plateBox = (
    <div
      ref={plateRef}
      className={`relative w-full overflow-hidden rounded-[3px] bg-night shadow-[0_16px_40px_rgb(0_0_0/0.35)] ${
        editable && drag?.moved ? "plate-dragging ring-2 ring-accent/60" : ""
      } ${sheen === "playing" ? "sheen-play" : ""} ${compact ? "plate-mini" : ""}`}
      // Never taller than most of the screen, so portrait plates fit.
      style={{ aspectRatio: `${plate.w} / ${plate.h}`, maxWidth: `min(100%, calc(72vh * ${(plate.w / plate.h).toFixed(4)}))` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={plateImage(imageUrl, plateImageWidth)}
        alt=""
        draggable={false}
        decoding="async"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover select-none"
      />
      {size === "XL" && (
        // XL is four M panels, 2 x 2: show where they meet.
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-black/50 shadow-[1px_0_0_rgb(255_255_255/0.15)]" />
          <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-black/50 shadow-[0_1px_0_rgb(255_255_255/0.15)]" />
        </div>
      )}
      {shown.map((p) => {
        const s = shards.get(p.s);
        const lifted = drag?.shard === p.s && drag.moved;
        const turn = sheenOrder.indexOf(p.s);
        return (
          <div
            key={p.s}
            role={editable ? "button" : undefined}
            tabIndex={editable ? 0 : undefined}
            aria-label={editable ? `${s?.display_name ?? "Shard"}: drag to move, arrow keys to nudge, Delete to remove` : s?.display_name}
            title={s?.display_name}
            onPointerDown={(e) => start(e, p.s, "plate")}
            onKeyDown={(e) => nudge(e, p)}
            data-rarity={s?.rarity_code}
            data-finish={s?.finish && /chrome/i.test(s.finish) ? "chrome" : undefined}
            className={`plate-shard absolute overflow-hidden shadow-[0_3px_8px_rgb(0_0_0/0.45)] outline-none focus-visible:ring-2 focus-visible:ring-white ${
              editable ? "cursor-grab touch-none active:cursor-grabbing" : ""
            } ${lifted ? "opacity-25" : ""}`}
            style={{
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              width: `${cardW * 100}%`,
              height: `${cardH * 100}%`,
              borderRadius: `${(CARD_CM.radius / CARD_CM.w) * 100}% / ${(CARD_CM.radius / CARD_CM.h) * 100}%`,
              ["--sheen-delay" as string]: turn > 0 ? `${Math.min(turn, 8) * 150}ms` : undefined,
            }}
          >
            <CardArt shard={s} width={cardImageWidth} />
          </div>
        );
      })}
    </div>
  );

  if (!editable) return <div className={className}>{plateBox}</div>;

  return (
    <div className={`grid gap-5 lg:grid-cols-[minmax(0,1fr)_15rem] ${className}`}>
      <div>
        {plateBox}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span>
            {layout.length} {layout.length === 1 ? "shard" : "shards"} on the plate · shown at true scale (
            {plate.w} × {plate.h} cm)
          </span>
          <span>Drag a shard off the plate to remove it. Arrow keys nudge the selected one.</span>
          {layout.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="ml-auto font-semibold text-accent hover:underline">
              Clear the plate
            </button>
          )}
        </div>
        {note && <p className="mt-1 text-xs text-red-600">{note}</p>}
      </div>
      <div className="max-h-[32rem] overflow-y-auto rounded-xl border border-line bg-surface p-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Drag or click to add</p>
        {!tray?.length && <p className="mt-2 text-sm text-muted">Pick a set first.</p>}
        {tray?.map((g) => (
          <div key={g.label} className="mt-3">
            <p className="text-xs font-semibold">{g.label}</p>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {g.shards.map((s) => {
                const on = placed.has(s.shard_id);
                return (
                  <button
                    key={s.shard_id}
                    type="button"
                    title={`${s.display_name}${on ? " (on the plate)" : ""}`}
                    aria-label={`${on ? "On the plate: " : "Add "}${s.display_name}`}
                    onPointerDown={(e) => start(e, s.shard_id, "tray")}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && !on) {
                        e.preventDefault();
                        const spot = freeSpot();
                        put(s.shard_id, spot.x, spot.y);
                      }
                    }}
                    className={`relative aspect-[5/7] touch-none overflow-hidden rounded-[4px] ring-offset-1 transition-opacity ${
                      on ? "opacity-40 ring-2 ring-accent" : "cursor-grab hover:ring-2 hover:ring-ink"
                    }`}
                  >
                    <CardArt shard={s} width={120} />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {ghost}
    </div>
  );
}
