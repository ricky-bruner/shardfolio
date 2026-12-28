"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { editionLamps, editionLights, glowTint, type Lamp } from "@/lib/edition-finishes";
import { type Edition, editionImage, editionName, photoArt } from "@/lib/editions";
import { EditionImg } from "./EditionImg";
import { PLATE_LEAN, PlateLights, plateTilt } from "./PlateLight";

const LAMP_LABEL: Record<Lamp, string> = { glow: "Lights off", uv: "Blacklight" };

/**
 * An edition's large art: it leans and catches the light like the cards, with
 * every finish it has. Plates that glow or react to a blacklight get a switch
 * that darkens the page around them, and shows Displate's own photo of it
 * where an admin has picked one.
 */
export function EditionArt({ edition: e }: { edition: Edition }) {
  const [lamp, setLamp] = useState<Lamp | null>(null);
  const [missing, setMissing] = useState(!e.image_url);
  const name = editionName(e);
  const { glow, uv } = editionLamps(e);
  const lumino = e.tier === "lumino";
  const lamps: Lamp[] = [...(glow ? (["glow"] as const) : []), ...(uv ? (["uv"] as const) : [])];

  const photo = lamp && (lamp === "glow" ? e.glow_photo : e.uv_photo);

  useEffect(() => {
    if (!lamp) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setLamp(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [lamp]);

  if (missing) {
    return (
      <div className="mx-auto w-full max-w-sm">
        <div className="group" {...plateTilt}>
          <div className={`relative shadow-[0_20px_60px_rgb(0_0_0/0.5)] outline outline-1 outline-white/15 ${PLATE_LEAN}`}>
            <EditionImg edition={{ ...e, image_url: null }} alt={name} className="w-full" />
          </div>
        </div>
        <p className="mt-3 text-center text-xs text-white/50">
          {e.page_gone ? "No picture: Displate has taken its page down." : "Its picture isn't available right now."}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      {/* The dark room. Clicking anywhere in it brings the lights back. */}
      <div
        aria-hidden="true"
        onClick={() => setLamp(null)}
        className={`fixed inset-0 z-40 bg-black/90 transition-opacity duration-500 ${lamp ? "" : "pointer-events-none opacity-0"}`}
      />
      <div className={`relative ${lamp ? "z-50" : ""}`}>
        <a
          href={photoArt(e)?.url ?? editionImage(e, "full") ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${name}: see the art full size`}
          className="group block"
          {...plateTilt}
        >
          <div className={`relative shadow-[0_20px_60px_rgb(0_0_0/0.5)] ${PLATE_LEAN}`}>
            <EditionImg edition={e} alt={name} eager onMissing={() => setMissing(true)} className="block w-full" />
            <PlateLights lights={editionLights(e.features, 4)} />
            {/* Glow ink. A Lumino has lights: its art just stays bright in the dark. */}
            {glow && !lumino && (
              <div aria-hidden="true" className="edition-lamp" data-lamp="glow" data-on={lamp === "glow"} style={{ "--tint": glowTint(e.features) } as CSSProperties}>
                <Art edition={e} />
                <div>
                  <Art edition={e} />
                </div>
              </div>
            )}
            {uv && (
              <div aria-hidden="true" className="edition-lamp" data-lamp="uv" data-on={lamp === "uv"}>
                <Art edition={e} />
                <div>
                  <Art edition={e} />
                </div>
              </div>
            )}
          </div>
        </a>
        {lamps.length > 0 && (
          <div className="mt-5 flex justify-center gap-2">
            {lamps.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lamp === l}
                onClick={() => setLamp(lamp === l ? null : l)}
                className={`h-10 rounded-full border px-5 text-sm font-semibold transition-colors ${
                  lamp === l ? "border-white bg-white text-ink" : "border-white/30 text-white hover:border-white/60"
                }`}
              >
                {lumino && l === "glow" ? "Lit up" : LAMP_LABEL[l]}
              </button>
            ))}
          </div>
        )}
        {e.features.length > 0 && (
          <p className="mt-3 text-center text-xs text-white/50">
            Simulated from the listed finishes. The real one will differ.
          </p>
        )}
        {photo && (
          // Beside the art where there's room, over the darkened facts.
          <figure className="mt-6 bg-black pb-3 md:absolute md:top-0 md:left-full md:mt-0 md:ml-12 md:w-[min(30rem,calc(100vw-32rem))]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo}
              alt={`${name} ${lamp !== "glow" ? "under a blacklight" : lumino ? "with its lights on" : "glowing in the dark"}`}
              referrerPolicy="no-referrer"
              className="block aspect-square w-full object-contain"
            />
            <figcaption className="mt-2 text-center text-xs text-white/60">Displate&rsquo;s photo of the real one</figcaption>
          </figure>
        )}
      </div>
    </div>
  );
}

/** The same picture again, for the glow and blacklight layers over it. */
const Art = ({ edition }: { edition: Edition }) => <EditionImg edition={edition} eager className="block w-full" />;
