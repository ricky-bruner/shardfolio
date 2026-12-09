/**
 * Backgrounds a collector can pick for their card in Community. Our own
 * gradients and patterns, no artwork. The database only checks the value's
 * shape (lowercase letters), so a new one needs no migration; an unknown
 * value shows as Night.
 */
export const CARD_BACKGROUND_GROUPS = [
  { value: "space", label: "Space" },
  { value: "elements", label: "Skies & elements" },
  { value: "metals", label: "Metals" },
  { value: "holo", label: "Holo & foil" },
  { value: "patterns", label: "Patterns" },
] as const;

export type CardBackgroundGroup = (typeof CARD_BACKGROUND_GROUPS)[number]["value"];

/** A twinkling star with four glinting points. Kept to the card's edges,
 * since the plates cover the middle. */
function sparkle(x: string, y: string, color: string, size: number) {
  return [
    `radial-gradient(circle at ${x} ${y}, #fff 0 ${size * 0.12}px, ${color} ${size * 0.25}px, transparent ${size * 0.6}px)`,
    `radial-gradient(${size * 0.08}px ${size}px at ${x} ${y}, rgb(255 255 255 / 0.85), transparent)`,
    `radial-gradient(${size}px ${size * 0.08}px at ${x} ${y}, rgb(255 255 255 / 0.85), transparent)`,
  ];
}

/** Starfield: sparkles, a dense scatter of tinted stars, a faint Milky Way
 * band and a deep blue sky. */
function starfield() {
  const dots: [x: number, y: number, r: number, color: string, w: number, h: number][] = [
    [20, 30, 1, "#fff", 120, 90],
    [80, 62, 0.8, "rgb(255 255 255 / 0.75)", 120, 90],
    [52, 16, 1.3, "#cfe0ff", 150, 110],
    [100, 84, 0.8, "rgb(255 255 255 / 0.6)", 90, 130],
    [30, 100, 1.2, "#ffe7c4", 170, 120],
    [12, 8, 0.6, "rgb(255 255 255 / 0.7)", 46, 38],
    [33, 27, 0.5, "rgb(200 215 255 / 0.6)", 58, 52],
    [7, 41, 0.7, "rgb(255 255 255 / 0.55)", 66, 74],
    [60, 20, 1.6, "#ffd2e8", 210, 160],
  ];
  return [
    ...sparkle("11%", "17%", "rgb(170 200 255 / 0.55)", 22),
    ...sparkle("90%", "12%", "rgb(255 220 170 / 0.5)", 16),
    ...sparkle("94%", "84%", "rgb(200 170 255 / 0.55)", 20),
    ...sparkle("6%", "80%", "rgb(170 230 255 / 0.5)", 13),
    ...sparkle("52%", "6%", "rgb(255 255 255 / 0.4)", 11),
    ...dots.map(
      ([x, y, r, c, w, h]) => `radial-gradient(circle at ${x}px ${y}px, ${c} 0 ${r}px, transparent ${r + 0.7}px) 0 0 / ${w}px ${h}px`,
    ),
    "linear-gradient(118deg, transparent 28%, rgb(150 130 255 / 0.14) 44%, rgb(255 190 225 / 0.1) 52%, rgb(120 180 255 / 0.08) 58%, transparent 72%)",
    "radial-gradient(60% 50% at 85% 100%, rgb(90 60 200 / 0.35), transparent 70%)",
    "linear-gradient(180deg, #04050d, #0f1238 70%, #1a1650)",
  ].join(", ");
}

/** Eclipse: a large, dark moon rising out of the top-right corner, where no
 * layout puts plates. It has a bright rim, a warm corona and a "diamond ring"
 * glint, with a few faint stars. */
function eclipse() {
  const at = "at 84% 18%";
  return [
    // On the rim, left side (34px out, slightly low), whatever the card width.
    ...sparkle("calc(84% - 32px)", "calc(18% + 11px)", "rgb(255 230 190 / 0.75)", 30),
    `radial-gradient(circle ${at}, #050407 0 34px, rgb(255 236 200) 35.5px, rgb(255 190 120 / 0.85) 38px, rgb(255 120 60 / 0.35) 50px, rgb(200 60 90 / 0.12) 80px, transparent 120px)`,
    "radial-gradient(circle at 14% 70%, rgb(255 255 255 / 0.6) 0 0.8px, transparent 1.5px)",
    "radial-gradient(circle at 30% 88%, rgb(255 255 255 / 0.45) 0 0.7px, transparent 1.4px)",
    "radial-gradient(circle at 8% 24%, rgb(255 255 255 / 0.5) 0 0.8px, transparent 1.5px)",
    "radial-gradient(circle at 55% 8%, rgb(255 255 255 / 0.4) 0 0.6px, transparent 1.3px)",
    "radial-gradient(80% 70% at 84% 18%, rgb(120 40 80 / 0.35), transparent 70%)",
    "#09070c",
  ].join(", ");
}

/** Abyss: the deep sea. Light shafts from the surface, rising bubbles and
 * glowing creatures along the edges, and a teal glow on the seabed. */
function abyss() {
  const bubble = (x: string, y: string, r: number, a = 0.5) =>
    `radial-gradient(circle at ${x} ${y}, rgb(200 245 255 / ${a * 0.25}) 0 ${r - 0.8}px, rgb(200 245 255 / ${a}) ${r}px, transparent ${r + 1}px)`;
  const glow = (x: string, y: string, color: string, r: number) =>
    `radial-gradient(circle at ${x} ${y}, #fff 0 ${r * 0.25}px, ${color} ${r * 0.5}px, transparent ${r * 2.5}px)`;
  return [
    // Bubbles rising up both edges.
    bubble("7%", "86%", 4.5), bubble("10%", "68%", 3), bubble("6%", "52%", 2.2, 0.4), bubble("9%", "38%", 1.6, 0.35),
    bubble("93%", "74%", 3.8), bubble("90%", "58%", 2.5, 0.45), bubble("94%", "44%", 1.8, 0.35),
    // Bioluminescent creatures.
    glow("16%", "92%", "rgb(80 255 220 / 0.6)", 6),
    glow("84%", "90%", "rgb(255 90 220 / 0.55)", 5),
    glow("4%", "18%", "rgb(80 200 255 / 0.5)", 3.5),
    glow("97%", "24%", "rgb(80 255 220 / 0.5)", 3),
    glow("40%", "97%", "rgb(120 160 255 / 0.5)", 3),
    glow("64%", "96%", "rgb(80 255 220 / 0.45)", 2.5),
    // Teal glow on the seabed and depth darkening downwards.
    "radial-gradient(70% 28% at 50% 108%, rgb(0 210 180 / 0.35), transparent 70%)",
    "linear-gradient(180deg, transparent 15%, rgb(1 6 12 / 0.85) 100%)",
    // Light shafts fanning down from the surface.
    "repeating-conic-gradient(from 145deg at 42% -35%, rgb(150 235 255 / 0.13) 0 2.5deg, transparent 2.5deg 6deg, rgb(150 235 255 / 0.07) 6deg 7.5deg, transparent 7.5deg 13deg)",
    "radial-gradient(80% 60% at 45% -10%, rgb(40 190 220 / 0.55), transparent 70%)",
    "linear-gradient(180deg, #06364a, #031621 55%, #010509)",
  ].join(", ");
}

/** Frost: soft, feathered beams of light through ice, frosted corners like a
 * cold window, and a light dusting of snow. */
function frost() {
  // Each beam fades in and out instead of having hard edges.
  const beam = (start: number, width: number, a: number) => {
    const mid = start + width / 2;
    return `transparent ${start}%, rgb(255 255 255 / ${a}) ${mid}%, transparent ${start + width}%`;
  };
  const flake = (x: string, y: string, r: number, a = 0.7) =>
    `radial-gradient(circle at ${x} ${y}, rgb(255 255 255 / ${a}) 0 ${r}px, transparent ${r + 1.2}px)`;
  return [
    flake("6%", "30%", 1.2), flake("14%", "88%", 1.5), flake("4%", "64%", 0.9, 0.55),
    flake("93%", "58%", 1.3), flake("88%", "90%", 1, 0.6), flake("30%", "6%", 1, 0.6), flake("62%", "94%", 1.2, 0.55),
    // Frosted corners.
    "radial-gradient(45% 55% at 0% 0%, rgb(255 255 255 / 0.55), transparent 70%)",
    "radial-gradient(40% 50% at 100% 100%, rgb(235 248 255 / 0.4), transparent 70%)",
    "radial-gradient(30% 35% at 100% 0%, rgb(255 255 255 / 0.25), transparent 70%)",
    `conic-gradient(from 200deg at 70% 15%, ${beam(0, 10, 0.5)}, ${beam(14, 12, 0.32)}, ${beam(29, 8, 0.45)}, ${beam(40, 14, 0.3)}, transparent 54%)`,
    "radial-gradient(70% 70% at 70% 20%, rgb(210 240 255 / 0.35), transparent 70%)",
    "linear-gradient(160deg, #b5e0f5, #4a8bb3 55%, #1b3d5c)",
  ].join(", ");
}

/** Toxic: a radioactive glow. Soft pulses ripple out from a bright source
 * below the card, with out-of-focus specks of acid light drifting in a green
 * haze. Nothing hard-edged. */
function toxic() {
  const speck = (x: string, y: string, r: number, color: string) =>
    `radial-gradient(circle at ${x} ${y}, ${color} 0, transparent ${r}px)`;
  return [
    speck("8%", "22%", 9, "rgb(220 255 90 / 0.55)"),
    speck("14%", "74%", 14, "rgb(160 255 70 / 0.45)"),
    speck("4%", "52%", 6, "rgb(230 255 120 / 0.6)"),
    speck("91%", "28%", 12, "rgb(180 255 60 / 0.45)"),
    speck("95%", "62%", 7, "rgb(230 255 120 / 0.55)"),
    speck("86%", "86%", 16, "rgb(140 255 90 / 0.35)"),
    speck("30%", "8%", 8, "rgb(200 255 100 / 0.4)"),
    speck("70%", "6%", 10, "rgb(170 255 80 / 0.35)"),
    // Pulses rippling out from the source.
    "repeating-radial-gradient(circle at 50% 135%, transparent 0 16px, rgb(170 255 70 / 0.1) 22px, transparent 28px)",
    // The source, and the haze it gives off.
    "radial-gradient(70% 45% at 50% 105%, rgb(190 255 60 / 0.75), rgb(110 220 40 / 0.3) 50%, transparent 80%)",
    "radial-gradient(50% 60% at 0% 40%, rgb(90 200 60 / 0.25), transparent 70%)",
    "radial-gradient(45% 55% at 100% 30%, rgb(150 230 40 / 0.2), transparent 70%)",
    "linear-gradient(180deg, #040a03, #0a1906 60%, #12290a)",
  ].join(", ");
}

/** An inline SVG as a CSS image (our own drawing, nothing hosted). */
function svg(markup: string) {
  return `url("data:image/svg+xml,${encodeURIComponent(markup)}")`;
}

/** A forked lightning bolt with a soft glow, drawn top to bottom. */
const BOLT = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 130" width="60" height="130">
    <defs><filter id="g" x="-50%" y="-10%" width="200%" height="120%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>
    <g fill="none" stroke-linejoin="round" stroke-linecap="round">
      <g filter="url(#g)" stroke="#9fb4ff" stroke-width="6" opacity="0.8">
        <path d="M38 0 L27 34 L35 37 L20 74 L30 77 L14 128"/><path d="M27 34 L12 52 L15 62"/><path d="M20 74 L36 96"/>
      </g>
      <g stroke="#dfe7ff" stroke-width="2.2">
        <path d="M38 0 L27 34 L35 37 L20 74 L30 77 L14 128"/>
      </g>
      <g stroke="#dfe7ff" stroke-width="1.2" opacity="0.8">
        <path d="M27 34 L12 52 L15 62"/><path d="M20 74 L36 96"/>
      </g>
      <path d="M38 0 L27 34 L35 37 L20 74 L30 77 L14 128" stroke="#fff" stroke-width="0.8"/>
    </g>
  </svg>`,
);

/** A tile of rain streaks, all falling at the same slant. Streaks are
 * scattered with a fixed seed so the card looks the same every time, and fade
 * in from the top so they read as falling. */
function rainTile(size: number, count: number, seed: number, len: [number, number], opacity: [number, number], width: number) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const slant = 0.22; // sideways drift per unit of fall
  const lines: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const l = len[0] + rand() * (len[1] - len[0]);
    const o = opacity[0] + rand() * (opacity[1] - opacity[0]);
    // Repeat each streak one tile over in each direction, so ones crossing the
    // edge wrap round seamlessly.
    for (const [dx, dy] of [[0, 0], [size, 0], [0, size], [size, size], [-size, 0], [0, -size]]) {
      const x1 = x + dx, y1 = y + dy;
      lines.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${(x1 - l * slant).toFixed(1)}" y2="${(y1 + l).toFixed(1)}" stroke-opacity="${o.toFixed(2)}"/>`);
    }
  }
  return svg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8d6ff" stop-opacity="0"/><stop offset="1" stop-color="#e4ebff"/></linearGradient></defs><g stroke="url(#r)" stroke-width="${width}" stroke-linecap="round">${lines.join("")}</g></svg>`,
  );
}

/** Far rain: fine, faint and dense. Near rain: longer, brighter, sparse. */
const RAIN_FAR = rainTile(70, 16, 7, [8, 14], [0.18, 0.35], 0.7);
const RAIN_NEAR = rainTile(130, 7, 42, [18, 30], [0.35, 0.6], 1.1);

/** Storm: heavy clouds lit from inside by a lightning strike, and rain. */
function storm() {
  return [
    `${BOLT} 9% 0 / 44px 96px no-repeat`,
    `${BOLT} 93% 4px / 26px 58px no-repeat`,
    `${RAIN_NEAR} 0 0 / 130px 130px`,
    `${RAIN_FAR} 17px 9px / 70px 70px`,
    // Mist where the rain hits the ground.
    "radial-gradient(80% 25% at 50% 100%, rgb(160 175 210 / 0.18), transparent 70%)",
    // The flash lighting up the clouds.
    "radial-gradient(35% 45% at 12% 18%, rgb(190 205 255 / 0.55), transparent 70%)",
    "radial-gradient(20% 30% at 92% 10%, rgb(190 205 255 / 0.35), transparent 70%)",
    // Cloud banks along the top.
    "radial-gradient(30% 22% at 25% 0%, rgb(120 130 160 / 0.55), transparent 70%)",
    "radial-gradient(35% 25% at 60% 4%, rgb(95 105 135 / 0.5), transparent 70%)",
    "radial-gradient(28% 20% at 88% 0%, rgb(110 120 150 / 0.5), transparent 70%)",
    "radial-gradient(60% 30% at 45% 18%, rgb(60 68 92 / 0.6), transparent 70%)",
    "linear-gradient(180deg, #2a3042, #161a26 55%, #0b0d14)",
  ].join(", ");
}

/** One crystal: a pointed prism standing on (x, base), leaning by angle
 * degrees. The left face catches the light, the right is in shadow. */
function crystal(x: number, base: number, w: number, h: number, angle: number) {
  const p = (pts: [number, number][]) => pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
  const half = w / 2;
  const left = p([[x - half, base], [x - half, base - h * 0.78], [x, base - h], [x, base]]);
  const right = p([[x, base], [x, base - h], [x + half, base - h * 0.78], [x + half, base]]);
  const outline = p([[x - half, base], [x - half, base - h * 0.78], [x, base - h], [x + half, base - h * 0.78], [x + half, base]]);
  return `<g transform="rotate(${angle} ${x} ${base})"><polygon points="${left}" fill="url(#lit)"/><polygon points="${right}" fill="url(#dark)"/><polygon points="${outline}" fill="none" stroke="#e6dcff" stroke-opacity="0.55" stroke-width="0.6"/><line x1="${x}" y1="${base - h}" x2="${x}" y2="${base}" stroke="#f4efff" stroke-opacity="0.35" stroke-width="0.5"/></g>`;
}

const CRYSTAL_DEFS = `<defs><linearGradient id="lit" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#6d4cff" stop-opacity="0.75"/><stop offset="1" stop-color="#d9d0ff" stop-opacity="0.95"/></linearGradient><linearGradient id="dark" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#22105e" stop-opacity="0.85"/><stop offset="1" stop-color="#7a5cff" stop-opacity="0.85"/></linearGradient><filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3"/></filter></defs>`;

/** A cluster of crystals growing out of the bottom-left corner of a 120px
 * square; flipped for the opposite corner. */
function crystalCluster(flip: boolean) {
  const crystals = [
    crystal(30, 124, 16, 80, -16),
    crystal(14, 124, 12, 52, -34),
    crystal(50, 124, 13, 58, 8),
    crystal(68, 124, 9, 34, 26),
    crystal(40, 124, 8, 30, -4),
    crystal(4, 124, 9, 30, -52),
  ].join("");
  const glow = `<ellipse cx="30" cy="115" rx="40" ry="26" fill="#8f7bff" opacity="0.45" filter="url(#glow)"/>`;
  const g = flip ? `<g transform="rotate(180 60 60)">${glow}${crystals}</g>` : glow + crystals;
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">${CRYSTAL_DEFS}${g}</svg>`);
}

/** A few small shards drifting loose. */
const LOOSE_SHARDS = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="220" viewBox="0 0 300 220">${CRYSTAL_DEFS}${[
    crystal(20, 40, 5, 14, 30),
    crystal(282, 150, 5, 16, -24),
    crystal(140, 14, 4, 10, 70),
    crystal(250, 206, 4, 11, 40),
    crystal(12, 120, 4, 10, -60),
  ].join("")}</svg>`,
);

/** Crystal: violet crystals growing in from two corners, loose shards and
 * glints, on a deep violet glow. */
function crystalCave() {
  return [
    ...sparkle("calc(0% + 42px)", "calc(100% - 92px)", "rgb(210 200 255 / 0.6)", 18),
    ...sparkle("calc(100% - 46px)", "calc(0% + 84px)", "rgb(210 200 255 / 0.5)", 14),
    `${crystalCluster(false)} 0 100% / 120px 120px no-repeat`,
    `${crystalCluster(true)} 100% 0 / 104px 104px no-repeat`,
    `${LOOSE_SHARDS} center / 100% 100% no-repeat`,
    "radial-gradient(60% 70% at 50% 45%, rgb(91 60 245 / 0.45), transparent 70%)",
    "linear-gradient(160deg, #1c0f45, #0e0826 60%, #07041a)",
  ].join(", ");
}

/** A rainbow sheen: soft spectral bands that repeat across the card at an
 * angle, like light catching a foil plate. */
function sheen(angle: number, alpha: number, band = 6) {
  const c = ["255 110 170", "255 210 110", "140 255 190", "110 190 255", "190 140 255"];
  const stops = c.map((rgb, i) => `rgb(${rgb} / ${alpha}) ${(i + 1) * band}%`).join(", ");
  return `repeating-linear-gradient(${angle}deg, rgb(255 110 170 / 0) 0, ${stops}, rgb(255 110 170 / 0) ${(c.length + 1) * band}%)`;
}

/** Silver foil: brushed silver with a rainbow sheen and a bright glare. */
function silverFoil() {
  return [
    "linear-gradient(115deg, transparent 30%, rgb(255 255 255 / 0.55) 42%, transparent 54%)",
    sheen(115, 0.3),
    "repeating-linear-gradient(0deg, rgb(255 255 255 / 0.06) 0 1px, transparent 1px 3px)",
    "linear-gradient(135deg, #e3e7ec, #9aa2ae 40%, #eef1f4 55%, #a7aeb9 80%, #d5dae0)",
  ].join(", ");
}

/** Gold foil: polished gold with a warm rainbow sheen. */
function goldFoil() {
  return [
    "linear-gradient(120deg, transparent 32%, rgb(255 250 225 / 0.6) 44%, transparent 56%)",
    sheen(120, 0.2, 7),
    "repeating-linear-gradient(0deg, rgb(255 255 255 / 0.05) 0 1px, transparent 1px 3px)",
    "linear-gradient(135deg, #f6dc8a, #b8862c 38%, #fbe7a6 55%, #9a6b1c 80%, #e8c56a)",
  ].join(", ");
}

/** Spectrum: a holographic foil. Rainbow rays fan out from below the card
 * like light split by a hologram, over a fine grain, with a bright glare. */
function spectrum() {
  return [
    "linear-gradient(105deg, transparent 25%, rgb(255 255 255 / 0.4) 45%, transparent 62%)",
    "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.05) 0 1px, transparent 1px 2px)",
    "repeating-conic-gradient(from 0deg at 50% 130%, rgb(255 80 140 / 0.6) 0deg, rgb(255 200 80 / 0.6) 4deg, rgb(120 255 160 / 0.6) 8deg, rgb(80 190 255 / 0.6) 12deg, rgb(170 110 255 / 0.6) 16deg, rgb(255 80 140 / 0.6) 20deg)",
    "linear-gradient(160deg, #cfd3dc, #6e7482)",
  ].join(", ");
}

/** Obsidian: glossy black with one sharp streak of holo light. */
function obsidian() {
  return [
    "linear-gradient(118deg, transparent 38%, rgb(255 110 170 / 0.55) 44%, rgb(255 220 120 / 0.6) 48%, rgb(130 255 200 / 0.55) 52%, rgb(110 170 255 / 0.55) 56%, transparent 62%)",
    "linear-gradient(118deg, transparent 20%, rgb(255 255 255 / 0.06) 50%, transparent 80%)",
    "radial-gradient(60% 50% at 20% 0%, rgb(120 110 160 / 0.25), transparent 70%)",
    "linear-gradient(160deg, #15141b, #050508)",
  ].join(", ");
}

/** Generated noise painted into colours: an SVG turbulence filter whose
 * values are stretched, then mapped through a colour table per channel. */
function noiseArt(opts: { freq: string; octaves: number; seed: number; r: string; g: string; b: string; a?: string; kind?: "table" | "discrete"; blur?: number; w?: number; h?: number }) {
  const { w = 300, h = 220, kind = "table" } = opts;
  const alpha = opts.a ? `<feFuncA type="${kind}" tableValues="${opts.a}"/>` : "";
  // Turbulence sits around the middle of its range; stretch it to use all of it.
  const stretch = opts.a
    ? "3 0 0 0 -1  0 3 0 0 -1  0 0 3 0 -1  0 0 0 3 -1"
    : "3 0 0 0 -1  3 0 0 0 -1  3 0 0 0 -1  0 0 0 0 1";
  return svg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${opts.freq}" numOctaves="${opts.octaves}" seed="${opts.seed}" stitchTiles="stitch"/><feColorMatrix type="matrix" values="${stretch}"/><feComponentTransfer><feFuncR type="${kind}" tableValues="${opts.r}"/><feFuncG type="${kind}" tableValues="${opts.g}"/><feFuncB type="${kind}" tableValues="${opts.b}"/>${alpha}</feComponentTransfer>${opts.blur ? `<feGaussianBlur stdDeviation="${opts.blur}"/>` : ""}</filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`,
  );
}

/** Oil slick: the marbled rainbow bands of a film of oil on dark water.
 * One noise field drives all three colours, so the colours shift together
 * in bands like real thin-film interference. */
const OIL = noiseArt({
  freq: "0.0045 0.009",
  octaves: 3,
  seed: 4,
  r: "0.05 0.75 0.95 0.2 0.05 0.6 0.95 0.1 0.05",
  g: "0.05 0.15 0.7 0.85 0.35 0.1 0.6 0.8 0.05",
  b: "0.1 0.7 0.15 0.35 0.9 0.75 0.1 0.6 0.1",
});

function oilSlick() {
  return [
    // Gloss on the surface.
    "linear-gradient(115deg, transparent 35%, rgb(255 255 255 / 0.14) 48%, transparent 60%)",
    // Dark water showing through at the edges.
    "radial-gradient(90% 90% at 50% 50%, transparent 45%, rgb(5 5 10 / 0.75) 100%)",
    `${OIL} center / cover no-repeat`,
    "#07060c",
  ].join(", ");
}

/** Opal: a milky stone with play of colour. Patches of colour flash through
 * a white body, as in a real opal. Opal is soft and pastel; Fire opal has
 * bigger, more vivid flashes covering more of the stone. */
const OPAL_FIRE = noiseArt({
  freq: "0.028",
  octaves: 2,
  seed: 9,
  kind: "discrete",
  r: "0.35 0.55 1 0.45 1 0.7",
  g: "0.85 0.6 0.55 1 0.75 0.4",
  b: "1 0.95 0.75 0.6 0.4 1",
  a: "0 0 0.15 0.65 0.9",
  blur: 1.4,
});

const FIRE_OPAL_FIRE = noiseArt({
  freq: "0.018",
  octaves: 2,
  seed: 9,
  kind: "discrete",
  r: "0 0.1 1 0.2 1 0.55",
  g: "0.9 0.45 0.35 1 0.6 0.1",
  b: "1 1 0.2 0.3 0 1",
  a: "0 0.2 0.75 0.95 1",
  blur: 0.9,
});

function opal(fire: string, haze: number, gloss: number, hazeSize: string) {
  return [
    // Milky haze over the fire and a soft glossy highlight.
    `radial-gradient(${hazeSize} at 50% 45%, rgb(250 248 252 / ${haze}), transparent 75%)`,
    `linear-gradient(125deg, transparent 30%, rgb(255 255 255 / ${gloss}) 45%, transparent 60%)`,
    `${fire} center / cover no-repeat`,
    "radial-gradient(60% 60% at 30% 30%, rgb(220 235 255 / 0.8), transparent 70%)",
    "radial-gradient(60% 60% at 75% 75%, rgb(255 228 240 / 0.8), transparent 70%)",
    "#eceaf3",
  ].join(", ");
}

/** A tile of glitter: tiny multicoloured flecks scattered at random (with a
 * fixed seed, so it looks the same every time). */
function glitterTile(size: number, count: number, seed: number) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const colors = ["#ffffff", "#ffb3e6", "#9fe6ff", "#ffe48a", "#c9b3ff", "#a8ffd8"];
  const dots: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = (rand() * size).toFixed(1);
    const y = (rand() * size).toFixed(1);
    const r = (0.4 + rand() * 0.9).toFixed(2);
    const o = (0.45 + rand() * 0.55).toFixed(2);
    dots.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${colors[Math.floor(rand() * colors.length)]}" fill-opacity="${o}"/>`);
  }
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${dots.join("")}</svg>`);
}

const GLITTER = glitterTile(150, 260, 11);

/** Glitter: deep holo colour packed with tiny multicoloured sparkles. */
function glitter() {
  return [
    ...sparkle("10%", "18%", "rgb(255 255 255 / 0.5)", 16),
    ...sparkle("91%", "80%", "rgb(255 255 255 / 0.5)", 14),
    ...sparkle("88%", "16%", "rgb(255 220 255 / 0.4)", 9),
    `${GLITTER} 0 0 / 150px 150px`,
    `${GLITTER} 61px 37px / 150px 150px`,
    "linear-gradient(115deg, transparent 30%, rgb(255 255 255 / 0.18) 48%, transparent 62%)",
    "linear-gradient(125deg, #3a2a8a 0%, #8a3a9e 30%, #c2477a 50%, #3a7fae 75%, #2c9e8a 100%)",
  ].join(", ");
}

/** Afterglow: paint that glows in the dark. Flowing contour lines of
 * luminous mint, generated from noise, each with a soft halo, plus a few
 * glowing specks on a dark plate. */
const GLOW_LINES = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="220" viewBox="0 0 300 220"><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.009" numOctaves="1" seed="21" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 1  0 0 0 0 0.78  2.6 0 0 0 -0.8"/><feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 0 0.35 1 0.35 0 0 0 0 0 0 0 0 0 0.35 1 0.35 0 0 0 0 0 0 0 0 0 0.35 1 0.35 0 0 0 0 0 0 0 0 0 0.35 1 0.35 0 0 0 0 0"/></feComponentTransfer><feGaussianBlur stdDeviation="0.8" result="line"/><feGaussianBlur in="line" stdDeviation="2.5" result="halo"/><feMerge><feMergeNode in="halo"/><feMergeNode in="line"/></feMerge></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>`,
);

function afterglow() {
  return [
    "radial-gradient(circle at 9% 18%, #f0fff6 0 1.5px, rgb(140 255 200 / 0.6) 3px, transparent 8px)",
    "radial-gradient(circle at 92% 74%, #f0fff6 0 1.3px, rgb(140 255 200 / 0.55) 2.5px, transparent 7px)",
    "radial-gradient(circle at 86% 12%, #f0fff6 0 1px, rgb(140 255 200 / 0.5) 2px, transparent 6px)",
    "radial-gradient(circle at 14% 86%, #f0fff6 0 1px, rgb(140 255 200 / 0.5) 2px, transparent 6px)",
    // Fade the lines into the dark towards the middle, behind the plates.
    "radial-gradient(55% 55% at 50% 50%, rgb(4 12 9 / 0.55), transparent 80%)",
    `${GLOW_LINES} center / cover no-repeat`,
    "radial-gradient(70% 70% at 50% 50%, rgb(30 80 60 / 0.45), transparent 75%)",
    "#040b08",
  ].join(", ");
}

/** Halftone dots that grow from nothing in the middle to large at the edges,
 * like the shading in a printed comic. */
const HALFTONE = (() => {
  const w = 300, h = 220, step = 9;
  const dots: string[] = [];
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2 + ((y / step) % 2 ? step / 2 : 0); x < w; x += step) {
      const dx = (x - w / 2) / (w / 2), dy = (y - h / 2) / (h / 2);
      const d = Math.min(1, Math.hypot(dx, dy) / 1.25);
      const r = Math.max(0, (d - 0.35) / 0.65) * 3.6;
      if (r > 0.3) dots.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}"/>`);
    }
  }
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g fill="#c2185b" fill-opacity="0.55">${dots.join("")}</g></svg>`);
})();

/** Comic: a pop-art panel. Action rays burst out from behind the plates,
 * halftone shading builds up towards the edges, and a heavy ink border
 * frames it all. */
function comic() {
  return [
    // Panel border: black ink with a white gutter inside.
    "linear-gradient(#111, #111) 0 0 / 100% 4px no-repeat",
    "linear-gradient(#111, #111) 0 100% / 100% 4px no-repeat",
    "linear-gradient(#111, #111) 0 0 / 4px 100% no-repeat",
    "linear-gradient(#111, #111) 100% 0 / 4px 100% no-repeat",
    `${HALFTONE} center / cover no-repeat`,
    // Action rays.
    "repeating-conic-gradient(from 0deg at 50% 55%, #ffd23f 0deg 7deg, #ffb02e 7deg 14deg)",
  ].join(", ");
}

/** Inky: ink dropped in water. Black plumes billow and curl down
 * from the top corners and pool along the bottom, dense at the core and
 * thinning into wisps. Soft shapes are pushed around by generated noise, in
 * layers: a pale, blurred haze behind, sharper, darker curls in front, and
 * lighter wisps curling off the edges. */
const INKY = (() => {
  const plumes = (fill: string) => `
    <ellipse cx="52" cy="40" rx="34" ry="62" fill="url(#${fill})"/>
    <ellipse cx="22" cy="120" rx="22" ry="30" fill="url(#${fill})"/>
    <ellipse cx="246" cy="30" rx="40" ry="44" fill="url(#${fill})"/>
    <ellipse cx="282" cy="104" rx="20" ry="40" fill="url(#${fill})"/>
    <ellipse cx="236" cy="206" rx="70" ry="26" fill="url(#${fill})"/>
    <ellipse cx="40" cy="214" rx="56" ry="18" fill="url(#${fill})"/>
    <ellipse cx="150" cy="6" rx="34" ry="12" fill="url(#${fill})"/>`;
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="220" viewBox="0 0 300 220">
    <defs>
      <radialGradient id="core"><stop offset="0" stop-color="#0d0f14" stop-opacity="0.95"/><stop offset="0.45" stop-color="#141821" stop-opacity="0.7"/><stop offset="1" stop-color="#1c2230" stop-opacity="0"/></radialGradient>
      <radialGradient id="haze"><stop offset="0" stop-color="#2a3140" stop-opacity="0.55"/><stop offset="1" stop-color="#2a3140" stop-opacity="0"/></radialGradient>
      <filter id="billow" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.016" numOctaves="4" seed="3" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="70" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="5"/></filter>
      <filter id="curl" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="turbulence" baseFrequency="0.022" numOctaves="3" seed="9" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="48" xChannelSelector="R" yChannelSelector="B"/><feGaussianBlur stdDeviation="0.6"/></filter>
      <filter id="wisp" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="turbulence" baseFrequency="0.035" numOctaves="2" seed="15" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="34" xChannelSelector="G" yChannelSelector="R"/><feGaussianBlur stdDeviation="0.4"/></filter>
    </defs>
    <rect width="300" height="220" fill="#f3f4f2"/>
    <g filter="url(#billow)">${plumes("haze")}</g>
    <g filter="url(#curl)" opacity="0.9">${plumes("core")}</g>
    <g filter="url(#wisp)" opacity="0.55" transform="translate(8 -6)">${plumes("core")}</g>
  </svg>`);
})();

export const CARD_BACKGROUNDS = [
  // Space
  {
    value: "night",
    label: "Night",
    group: "space",
    css: "radial-gradient(70% 90% at 50% 30%, rgb(91 60 245 / 0.45), transparent 70%), #17151c",
  },
  {
    value: "nebula",
    label: "Nebula",
    group: "space",
    css: "radial-gradient(40% 55% at 28% 40%, rgb(255 80 180 / 0.5), transparent 70%), radial-gradient(50% 65% at 72% 62%, rgb(90 70 255 / 0.6), transparent 70%), radial-gradient(30% 40% at 62% 22%, rgb(60 200 255 / 0.4), transparent 70%), #0a0716",
  },
  {
    value: "starfield",
    label: "Starfield",
    group: "space",
    css: starfield(),
  },
  {
    value: "eclipse",
    label: "Eclipse",
    group: "space",
    css: eclipse(),
  },
  {
    value: "aurora",
    label: "Aurora",
    group: "space",
    css: "radial-gradient(60% 70% at 20% 20%, rgb(56 230 180 / 0.55), transparent 70%), radial-gradient(60% 80% at 85% 35%, rgb(124 92 255 / 0.6), transparent 70%), #0d1424",
  },

  // Skies & elements
  {
    value: "sunset",
    label: "Sunset",
    group: "elements",
    css: "linear-gradient(170deg, #3b1d5e 0%, #b8466b 55%, #f2a65a 100%)",
  },
  {
    value: "dawn",
    label: "Dawn",
    group: "elements",
    css: "radial-gradient(60% 45% at 50% 100%, rgb(255 225 180 / 0.8), transparent 70%), linear-gradient(180deg, #0f2a4a 0%, #3e6d9c 55%, #f4b6a6 100%)",
  },
  {
    value: "desert",
    label: "Desert",
    group: "elements",
    css: "radial-gradient(35% 45% at 78% 22%, rgb(255 244 210 / 0.85), transparent 60%), linear-gradient(180deg, #f2b36b 0%, #d9773c 55%, #8a3b1f 100%)",
  },
  {
    value: "ember",
    label: "Ember",
    group: "elements",
    css: "radial-gradient(70% 80% at 50% 110%, rgb(255 110 40 / 0.75), transparent 70%), radial-gradient(50% 60% at 15% 10%, rgb(200 40 60 / 0.45), transparent 70%), #1c0e0c",
  },
  {
    value: "velvet",
    label: "Velvet",
    group: "elements",
    css: "radial-gradient(70% 80% at 50% 30%, rgb(190 30 75 / 0.55), transparent 70%), linear-gradient(160deg, #3a0a1c, #12030a)",
  },
  {
    value: "ocean",
    label: "Ocean",
    group: "elements",
    css: "radial-gradient(80% 90% at 50% 0%, rgb(47 143 216 / 0.65), transparent 70%), linear-gradient(180deg, #0b2440, #06121f)",
  },
  {
    value: "abyss",
    label: "Abyss",
    group: "elements",
    css: abyss(),
  },
  {
    value: "frost",
    label: "Frost",
    group: "elements",
    css: frost(),
  },
  {
    value: "forest",
    label: "Forest",
    group: "elements",
    css: "radial-gradient(70% 80% at 30% 20%, rgb(90 180 110 / 0.5), transparent 70%), linear-gradient(160deg, #13261b, #0a130e)",
  },
  {
    value: "toxic",
    label: "Toxic",
    group: "elements",
    css: toxic(),
  },
  {
    value: "storm",
    label: "Storm",
    group: "elements",
    css: storm(),
  },
  {
    value: "bleak",
    label: "Bleak",
    group: "elements",
    css: "radial-gradient(45% 35% at 70% 18%, rgb(210 225 255 / 0.45), transparent 70%), radial-gradient(80% 50% at 25% 0%, rgb(130 140 170 / 0.45), transparent 70%), linear-gradient(180deg, #2a3040, #0e1118)",
  },

  // Metals
  {
    value: "gold",
    label: "Gold",
    group: "metals",
    css: "radial-gradient(60% 70% at 50% 20%, rgb(255 222 140 / 0.65), transparent 70%), linear-gradient(160deg, #6b4a12, #2a1c05)",
  },
  {
    value: "rosegold",
    label: "Rose gold",
    group: "metals",
    css: "radial-gradient(60% 70% at 50% 20%, rgb(255 225 215 / 0.6), transparent 70%), linear-gradient(160deg, #c98b7c, #6e3b36)",
  },
  {
    value: "copper",
    label: "Copper",
    group: "metals",
    css: "radial-gradient(60% 70% at 40% 20%, rgb(255 190 150 / 0.55), transparent 70%), linear-gradient(160deg, #a0522d, #3d1a0c)",
  },
  {
    value: "chrome",
    label: "Chrome",
    group: "metals",
    css: "linear-gradient(180deg, #f5f7fa 0%, #c3c9d2 30%, #6b7380 50%, #dfe3e8 52%, #9aa2ad 80%, #eef1f4 100%)",
  },
  {
    value: "steel",
    label: "Steel",
    group: "metals",
    css: "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.04) 0 2px, transparent 2px 5px), linear-gradient(160deg, #5d6470, #22262d)",
  },
  {
    value: "gunmetal",
    label: "Gunmetal",
    group: "metals",
    css: "repeating-linear-gradient(45deg, rgb(255 255 255 / 0.035) 0 1px, transparent 1px 4px), radial-gradient(60% 60% at 30% 15%, rgb(150 165 185 / 0.3), transparent 70%), linear-gradient(160deg, #3a3f47, #121418)",
  },

  // Holo & foil
  {
    value: "holo",
    label: "Holo",
    group: "holo",
    css: "linear-gradient(125deg, #7cf3ff 0%, #b69cff 25%, #ff9ad5 45%, #ffe28a 65%, #8cffc1 85%, #7cf3ff 100%)",
  },
  {
    value: "foil",
    label: "Silver foil",
    group: "holo",
    css: silverFoil(),
  },
  {
    value: "goldfoil",
    label: "Gold foil",
    group: "holo",
    css: goldFoil(),
  },
  {
    value: "spectrum",
    label: "Spectrum",
    group: "holo",
    css: spectrum(),
  },
  {
    value: "obsidian",
    label: "Obsidian",
    group: "holo",
    css: obsidian(),
  },
  {
    value: "oilslick",
    label: "Oil slick",
    group: "holo",
    css: oilSlick(),
  },
  {
    value: "opal",
    label: "Opal",
    group: "holo",
    css: opal(OPAL_FIRE, 0.55, 0.35, "55% 50%"),
  },
  {
    value: "fireopal",
    label: "Fire opal",
    group: "holo",
    css: opal(FIRE_OPAL_FIRE, 0.3, 0.4, "45% 40%"),
  },
  {
    value: "glitter",
    label: "Glitter",
    group: "holo",
    css: glitter(),
  },
  {
    value: "afterglow",
    label: "Afterglow",
    group: "holo",
    css: afterglow(),
  },
  {
    value: "prism",
    label: "Prism",
    group: "holo",
    css: "radial-gradient(circle at 50% 50%, rgb(15 12 25 / 0.6), transparent 70%), conic-gradient(from 90deg, #ff6b6b, #ffd93d, #6bff95, #4dd2ff, #8b6bff, #ff6bd6, #ff6b6b)",
  },

  // Patterns
  {
    value: "crystal",
    label: "Crystal",
    group: "patterns",
    css: crystalCave(),
  },
  {
    value: "synthwave",
    label: "Synthwave",
    group: "patterns",
    css: "radial-gradient(circle at 50% 100%, #ffd25c 0, #ff6a88 32%, transparent 32.5%) 0 0 / 100% 55% no-repeat, linear-gradient(180deg, #14012b, #5e1475 70%, #ff4f9a) 0 0 / 100% 55% no-repeat, linear-gradient(rgb(255 70 200 / 0.7) 1px, transparent 1px) 0 0 / 100% 14px, linear-gradient(90deg, rgb(255 70 200 / 0.7) 1px, transparent 1px) 0 0 / 24px 100%, #120322",
  },
  {
    value: "blueprint",
    label: "Blueprint",
    group: "patterns",
    css: "linear-gradient(rgb(255 255 255 / 0.16) 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(90deg, rgb(255 255 255 / 0.16) 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(rgb(255 255 255 / 0.06) 1px, transparent 1px) 0 0 / 6px 6px, linear-gradient(90deg, rgb(255 255 255 / 0.06) 1px, transparent 1px) 0 0 / 6px 6px, #1d4f91",
  },
  {
    value: "grayprint",
    label: "Grayprint",
    group: "patterns",
    css: "linear-gradient(rgb(255 255 255 / 0.16) 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(90deg, rgb(255 255 255 / 0.16) 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(rgb(255 255 255 / 0.06) 1px, transparent 1px) 0 0 / 6px 6px, linear-gradient(90deg, rgb(255 255 255 / 0.06) 1px, transparent 1px) 0 0 / 6px 6px, #3d4148",
  },
  {
    value: "carbon",
    label: "Carbon",
    group: "patterns",
    css: "linear-gradient(27deg, #151515 5px, transparent 5px) 0 5px / 20px 20px, linear-gradient(207deg, #151515 5px, transparent 5px) 10px 0 / 20px 20px, linear-gradient(27deg, #222 5px, transparent 5px) 0 10px / 20px 20px, linear-gradient(207deg, #222 5px, transparent 5px) 10px 5px / 20px 20px, linear-gradient(90deg, #1b1b1b 10px, transparent 10px) 0 0 / 20px 20px, linear-gradient(#1d1d1d 25%, #1a1a1a 25% 50%, transparent 50% 75%, #242424 75%) 0 0 / 20px 20px, #131313",
  },
  {
    value: "comic",
    label: "Comic",
    group: "patterns",
    css: comic(),
  },
  {
    value: "inky",
    label: "Inky",
    group: "patterns",
    css: `${INKY} center / cover no-repeat, #f3f4f2`,
  },
  {
    value: "dotgrid",
    label: "Dot grid",
    group: "patterns",
    css: "radial-gradient(rgb(255 255 255 / 0.07) 1px, transparent 1.5px) 0 0 / 14px 14px, #0c0c10",
  },
] as const satisfies readonly { value: string; label: string; group: CardBackgroundGroup; css: string }[];

export type CardBackground = (typeof CARD_BACKGROUNDS)[number]["value"];

export function cardBackgroundCss(value: string | null | undefined) {
  return (CARD_BACKGROUNDS.find((b) => b.value === value) ?? CARD_BACKGROUNDS[0]).css;
}
