/**
 * Backgrounds a collector can pick for their card in Community. Our own
 * gradients, no artwork. The database only accepts these values
 * (profiles.card_background), so add new ones in a migration too.
 */
export const CARD_BACKGROUNDS = [
  {
    value: "night",
    label: "Night",
    css: "radial-gradient(70% 90% at 50% 30%, rgb(91 60 245 / 0.45), transparent 70%), #17151c",
  },
  {
    value: "aurora",
    label: "Aurora",
    css: "radial-gradient(60% 70% at 20% 20%, rgb(56 230 180 / 0.55), transparent 70%), radial-gradient(60% 80% at 85% 35%, rgb(124 92 255 / 0.6), transparent 70%), #0d1424",
  },
  {
    value: "ember",
    label: "Ember",
    css: "radial-gradient(70% 80% at 50% 110%, rgb(255 110 40 / 0.75), transparent 70%), radial-gradient(50% 60% at 15% 10%, rgb(200 40 60 / 0.45), transparent 70%), #1c0e0c",
  },
  {
    value: "ocean",
    label: "Ocean",
    css: "radial-gradient(80% 90% at 50% 0%, rgb(47 143 216 / 0.65), transparent 70%), linear-gradient(180deg, #0b2440, #06121f)",
  },
  {
    value: "forest",
    label: "Forest",
    css: "radial-gradient(70% 80% at 30% 20%, rgb(90 180 110 / 0.5), transparent 70%), linear-gradient(160deg, #13261b, #0a130e)",
  },
  {
    value: "sunset",
    label: "Sunset",
    css: "linear-gradient(170deg, #3b1d5e 0%, #b8466b 55%, #f2a65a 100%)",
  },
  {
    value: "holo",
    label: "Holo",
    css: "linear-gradient(125deg, #7cf3ff 0%, #b69cff 25%, #ff9ad5 45%, #ffe28a 65%, #8cffc1 85%, #7cf3ff 100%)",
  },
  {
    value: "gold",
    label: "Gold",
    css: "radial-gradient(60% 70% at 50% 20%, rgb(255 222 140 / 0.65), transparent 70%), linear-gradient(160deg, #6b4a12, #2a1c05)",
  },
  {
    value: "steel",
    label: "Steel",
    css: "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.04) 0 2px, transparent 2px 5px), linear-gradient(160deg, #5d6470, #22262d)",
  },
  {
    value: "ink",
    label: "Ink",
    css: "radial-gradient(rgb(255 255 255 / 0.07) 1px, transparent 1.5px) 0 0 / 14px 14px, #0c0c10",
  },
] as const;

export type CardBackground = (typeof CARD_BACKGROUNDS)[number]["value"];

export function cardBackgroundCss(value: string | null | undefined) {
  return (CARD_BACKGROUNDS.find((b) => b.value === value) ?? CARD_BACKGROUNDS[0]).css;
}
