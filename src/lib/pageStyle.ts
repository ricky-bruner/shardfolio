import { cardBackgroundCss, CARD_BACKGROUNDS } from "./cardBackgrounds";

// How a collector's public page looks: header background, accent colour,
// a title from their achievements, and which tabs show. Saved on profiles
// (page_*); the database checks each value.

/**
 * Accent colours. `accent` and `soft` replace the site's violet on the page
 * (links, active tabs, progress bars); each `accent` reads at 4.5:1 or better
 * on white and on paper. `band` is a lighter shade for small text on the dark
 * header.
 */
export const PAGE_ACCENTS = [
  { value: "violet", label: "Violet", accent: "#5b3cf5", soft: "#ece8fe", band: "#c7b4ff" },
  { value: "teal", label: "Teal", accent: "#0f766e", soft: "#d5f2ee", band: "#7ee0d3" },
  { value: "amber", label: "Amber", accent: "#a14a06", soft: "#fdecd3", band: "#fcd38a" },
  { value: "crimson", label: "Crimson", accent: "#be123c", soft: "#fde0e6", band: "#fda4b8" },
  { value: "emerald", label: "Emerald", accent: "#047857", soft: "#d6f3e6", band: "#86e3b8" },
  { value: "sky", label: "Sky", accent: "#0369a1", soft: "#dbeffb", band: "#8fd0f7" },
] as const;

export type PageAccent = (typeof PAGE_ACCENTS)[number]["value"];

/** CSS variables for a page's accent, to put on the element around it. */
export function accentVars(value: string | null | undefined): React.CSSProperties {
  const a = PAGE_ACCENTS.find((x) => x.value === value) ?? PAGE_ACCENTS[0];
  return {
    "--color-accent": a.accent,
    "--color-accent-soft": a.soft,
    "--band-accent": a.band,
  } as React.CSSProperties;
}

/**
 * The header background: a card background under a dark wash, heavier on
 * the left where the name and bio sit, so white text reads on light ones
 * too. Null means the standard night band.
 */
export function pageBackgroundCss(value: string | null | undefined): string | null {
  if (!value || !CARD_BACKGROUNDS.some((b) => b.value === value)) return null;
  return `linear-gradient(90deg, rgb(10 8 16 / 0.82) 0%, rgb(10 8 16 / 0.62) 50%, rgb(10 8 16 / 0.48) 100%), ${cardBackgroundCss(value)}`;
}

/** Tabs on a collector's page, in order. Trades is the visitor's own and always shows. */
export const PAGE_TABS = [
  { value: "owned", label: "Shards", hideable: false },
  { value: "editions", label: "Limited Editions", hideable: true },
  { value: "sets", label: "Sets", hideable: true },
  { value: "favorites", label: "Favorites", hideable: true },
  { value: "wishlist", label: "Wishlist", hideable: true },
  { value: "offering", label: "Offering", hideable: true },
  { value: "misprints", label: "Misprints", hideable: true },
  { value: "ideas", label: "Set ideas", hideable: true },
  { value: "achievements", label: "Achievements", hideable: true },
] as const;

export type PageTab = (typeof PAGE_TABS)[number]["value"];

export type PageSettings = {
  page_background: string | null;
  page_accent: string | null;
  page_title: string | null;
  page_default_tab: PageTab | null;
  page_hidden_tabs: PageTab[] | null;
};
