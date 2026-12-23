/**
 * What light does on an edition, read from Displate's list of finishes
 * ("Silver holo background", "Sprinkled with golden glitter"). Displate rarely
 * says where on the art a finish goes, so the effects are only an impression.
 */
export type LightEffect = "holo" | "glitter" | "metal" | "gloss" | "soft";
/** Ways to see a plate with the room dark. */
export type Lamp = "glow" | "uv";
export type EditionLight = { effect: LightEffect; tint?: string };

// Checked in order, so "gold & silver glitter" is gold.
const TINTS: [RegExp, string][] = [
  [/gold|gild/, "#ffc94d"],
  [/copper|rust|brown|bronze/, "#e8935a"],
  [/silver|chrome|white|frost/, "#e4ecf5"],
  [/\bred\b|infernal/, "#ff5a4a"],
  [/green/, "#5fe08a"],
  [/blue|aquatic/, "#62b6ff"],
  [/pink/, "#ff8ac6"],
  [/violet|purple/, "#b58aff"],
];
const tintOf = (f: string, fallback: string) => TINTS.find(([words]) => words.test(f))?.[1] ?? fallback;

// "UV varnish" and neon inks count: Displate's photos show those plates under
// a blacklight.
const isUv = (f: string) => /\buv\b|black ?light|fluorescent|neon (ink|glitter)/.test(f);
const isGlow = (f: string) => /phosphor|glow.*(dark|night)/.test(f) || (f.startsWith("glowing") && !isUv(f));

/** The finishes that say most about a plate, strongest first: two at most, or as many as asked. */
export function editionLights(features: string[], most = 2): EditionLight[] {
  let holo: EditionLight | undefined;
  let glitter: EditionLight | undefined;
  let metal: EditionLight | undefined;
  let gloss: EditionLight | undefined;
  for (const f of features.map((x) => x.toLowerCase())) {
    // Only seen in the dark or under a UV lamp.
    if ((isUv(f) && !f.includes("neon glitter")) || isGlow(f)) continue;
    if (/holo|iridesc|duochrom|dichrom/.test(f)) holo ??= { effect: "holo" };
    else if (/glitter|powder/.test(f)) glitter ??= { effect: "glitter", tint: tintOf(f, "#fff4dc") };
    // "3D-printed Silver Surfer" is what's printed, not a finish.
    else if (/metallic|gold|gild|silver|chrome|foil/.test(f) && !f.startsWith("3d-printed"))
      metal ??= { effect: "metal", tint: tintOf(f, "#e4ecf5") };
    else if (/gloss|varnish/.test(f)) gloss ??= { effect: "gloss" };
  }
  const lights = [holo, glitter, metal, gloss].filter((x) => x !== undefined).slice(0, most);
  // Matte plates still catch a little light.
  return lights.length ? lights : [{ effect: "soft" }];
}

/** What its listed finishes say shows with the lights off, and under a blacklight. */
export function listedLamps(features: string[]): Record<Lamp, boolean> {
  const all = features.map((x) => x.toLowerCase());
  return { glow: all.some(isGlow), uv: all.some(isUv) };
}

/**
 * What really shows. Displate's lists leave some out and get some wrong, so
 * what an admin saw in the photos wins: a picked photo means it does, "" that
 * it doesn't.
 */
export function editionLamps(e: { features: string[]; glow_photo?: string | null; uv_photo?: string | null }): Record<Lamp, boolean> {
  const listed = listedLamps(e.features);
  return {
    glow: e.glow_photo == null ? listed.glow : e.glow_photo !== "",
    uv: e.uv_photo == null ? listed.uv : e.uv_photo !== "",
  };
}

/** The color it glows: as listed, or the aqua of most of Displate's ink. */
export const glowTint = (features: string[]) => tintOf(features.map((x) => x.toLowerCase()).find(isGlow) ?? "", "#7df5dc");
