"use client";

import Link from "next/link";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject, useState, useSyncExternalStore } from "react";
import { editionLamps, editionLights, glowTint } from "@/lib/edition-finishes";
import { type Edition, editionName, editionPath, TIER_LABEL } from "@/lib/editions";
import { layOut, nameplateLine, type Wall, type WallPlate } from "@/lib/editionWall";
import type { Guides } from "@/lib/wallPlacing";
import { EditionImg } from "./EditionImg";
import { PLATE_LEAN, PlateLights, plateTilt } from "./PlateLight";

const WIDE = "(min-width: 640px)";
/** False on a phone, where plates hang in rows. */
export const useWide = () =>
  useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(WIDE);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );

/** What an edition does in a dark room. The room has a blacklight, so those show too. */
function inTheDark(e: Edition): "lit" | "glow" | "uv" | "none" {
  if (e.tier === "lumino") return "lit";
  const { glow, uv } = editionLamps(e);
  return glow ? "glow" : uv ? "uv" : "none";
}

/** While its owner arranges it (MyWall): plates are lifted and selected instead of opening. */
export type WallEditing = {
  scene: RefObject<HTMLDivElement | null>;
  selected: number | null;
  /** In hand, so faint on the wall. */
  lifted: number | null;
  /** The one that would make way. */
  target: number | null;
  /** Where the one in hand would hang, in centimetres. */
  landing: { x: number; y: number; w: number; h: number; guides: Guides } | null;
  onLift: (ev: PointerEvent<HTMLElement>, id: number) => void;
  onSelect: (id: number) => void;
  onKey: (ev: KeyboardEvent, id: number) => void;
};

/** A collector's editions on their wall, with a switch for the lights. `actions` sit beside the switch. */
export function EditionWall({
  title,
  plates,
  wall,
  actions,
  editing,
}: {
  title: string;
  plates: WallPlate[];
  wall: Wall;
  actions?: React.ReactNode;
  editing?: WallEditing;
}) {
  const [dark, setDark] = useState(false);
  const wide = useWide();
  if (!plates.length) return null;
  const scene = layOut(plates, wall, !wide);
  const landing = editing?.landing;
  const pct = (part: number, of: number) => `${((part / of) * 100).toFixed(3)}%`;
  const shines = scene.placed.some((p) => inTheDark(p.plate.edition) !== "none");

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold tracking-tight">{title}</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setDark(!dark)}
            className="h-9 rounded-full border border-ink/15 bg-surface px-4 text-sm font-semibold hover:bg-ink hover:text-white"
          >
            {dark ? "Lights on" : "Lights off"}
          </button>
          {actions}
        </div>
      </div>
      <div className="wall-room rounded-2xl" data-room={wall.room} data-dark={dark} data-style={wall.style} data-tall={scene.tall} data-editing={!!editing}>
        <div className="wall-stage">
          <div
            ref={editing?.scene}
            className="wall-scene"
            style={
              {
                "--wall-w": scene.w.toFixed(2),
                "--wall-h": scene.h.toFixed(2),
                "--wall-most": scene.most,
              } as CSSProperties
            }
          >
            {scene.shelves.map((s) => (
              <div
                key={s.y}
                className="wall-shelf"
                style={{ left: pct(s.x, scene.w), top: pct(s.y, scene.h), width: pct(s.w, scene.w) }}
              />
            ))}
            <ul>
              {scene.placed.map((p) => (
                <li
                  key={p.plate.edition.displate_id}
                  className="wall-spot"
                  data-lifted={editing?.lifted === p.plate.edition.displate_id || undefined}
                  data-target={editing?.target === p.plate.edition.displate_id || undefined}
                  style={{
                    left: pct(p.x, scene.w),
                    top: pct(p.y, scene.h),
                    width: pct(p.w, scene.w),
                    height: pct(p.h, scene.h),
                    zIndex: p.z,
                  }}
                >
                  <Plate edition={p.plate.edition} dark={dark} editing={editing} />
                  {wall.nameplates && (
                    <p className="wall-label">
                      <b title={editionName(p.plate.edition)}>{editionName(p.plate.edition)}</b>
                      <span>{nameplateLine(p.plate)}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {landing && (
              <>
                <div
                  className="wall-landing"
                  style={{
                    left: pct(landing.x - landing.w / 2, scene.w),
                    top: pct(landing.y - landing.h / 2, scene.h),
                    width: pct(landing.w, scene.w),
                    height: pct(landing.h, scene.h),
                  }}
                />
                {landing.guides.x !== null && <div className="wall-guide inset-y-0 w-px" style={{ left: pct(landing.guides.x, scene.w) }} />}
                {landing.guides.y !== null && <div className="wall-guide inset-x-0 h-px" style={{ top: pct(landing.guides.y, scene.h) }} />}
              </>
            )}
          </div>
        </div>
      </div>
      <p role="status" className={`mt-2 text-xs text-muted ${editing ? "" : "min-h-5"}`}>
        {dark &&
          (shines
            ? "Simulated from the listed finishes. The real ones will differ."
            : "None of these glow, react to a blacklight or light up, so it’s just dark.")}
      </p>
    </section>
  );
}

/** One plate, as it hangs: it leans and catches the light under the pointer. */
export function Plate({ edition: e, dark, editing }: { edition: Edition; dark: boolean; editing?: WallEditing }) {
  const lit = inTheDark(e);
  const art = <EditionImg edition={e} className="block size-full object-cover" />;
  const plate = (
    <span
      className={`wall-plate relative block size-full bg-night ${editing ? "" : PLATE_LEAN}`}
      data-lit={lit}
      style={lit === "glow" ? ({ "--tint": glowTint(e.features) } as CSSProperties) : undefined}
    >
      <EditionImg edition={e} alt={`${editionName(e)} (${TIER_LABEL[e.tier]})`} className="block size-full object-cover" />
      {!dark && <PlateLights lights={editionLights(e.features)} />}
      {(lit === "glow" || lit === "uv") && (
        <span aria-hidden="true" className="edition-lamp block" data-lamp={lit} data-on={dark}>
          {art}
          <div>{art}</div>
        </span>
      )}
    </span>
  );
  if (editing) {
    return (
      <button
        type="button"
        className="wall-grip block size-full"
        aria-pressed={editing.selected === e.displate_id}
        onPointerDown={(ev) => editing.onLift(ev, e.displate_id)}
        onDragStart={(ev) => ev.preventDefault()}
        onClick={() => editing.onSelect(e.displate_id)}
        onKeyDown={(ev) => editing.onKey(ev, e.displate_id)}
      >
        {plate}
      </button>
    );
  }
  return (
    <Link href={editionPath(e.displate_id)} title={`${e.maker_name} · ${editionName(e)}`} className="group block size-full" {...plateTilt}>
      {plate}
    </Link>
  );
}
