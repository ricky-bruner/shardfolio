import type { CSSProperties, PointerEvent } from "react";
import type { EditionLight } from "@/lib/edition-finishes";

/** How far a plate leans at the edge, in degrees. */
const TILT = 10;

/**
 * Leans a plate with the cursor, as if pressed where it points, and moves the
 * light on it (--light-x and -y, from -1 to 1). Set as CSS variables, so
 * moving the mouse never re-renders. Put these on something around the plate
 * that stays still: measuring the plate itself, which moves, would jitter.
 */
export const plateTilt = {
  onPointerMove(ev: PointerEvent<HTMLElement>) {
    if (ev.pointerType !== "mouse") return;
    const el = ev.currentTarget;
    const box = el.getBoundingClientRect();
    const x = ((ev.clientX - box.left) / box.width) * 2 - 1;
    const y = ((ev.clientY - box.top) / box.height) * 2 - 1;
    el.style.setProperty("--light-x", x.toFixed(3));
    el.style.setProperty("--light-y", y.toFixed(3));
    el.style.setProperty("--tilt-x", `${(-y * TILT).toFixed(1)}deg`);
    el.style.setProperty("--tilt-y", `${(x * TILT).toFixed(1)}deg`);
  },
  onPointerLeave(ev: PointerEvent<HTMLElement>) {
    for (const name of ["--tilt-x", "--tilt-y", "--light-x", "--light-y"]) ev.currentTarget.style.removeProperty(name);
  },
};

/** The plate's own part of the lean. */
export const PLATE_LEAN =
  "transition duration-200 ease-out motion-safe:transform-[perspective(800px)_rotateX(var(--tilt-x,0deg))_rotateY(var(--tilt-y,0deg))]";

/** Its finishes, over the art. Shown while the `group` around it is hovered. */
export function PlateLights({ lights }: { lights: EditionLight[] }) {
  return lights.map((l) => (
    <span
      key={l.effect}
      aria-hidden="true"
      className="edition-light"
      data-effect={l.effect}
      style={l.tint ? ({ "--tint": l.tint } as CSSProperties) : undefined}
    />
  ));
}
