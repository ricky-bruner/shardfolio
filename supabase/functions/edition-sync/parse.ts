// Reading Displate's public pages for edition-sync: the facts on a Limited
// Edition page, and the edition numbers in its sitemaps. No imports, so the
// tests can run it in Node (npm run test:editions).

export type Edition = {
  displate_id: number;
  title: string;
  tier: "standard" | "ultra";
  maker_name: string;
  maker_nick: string | null;
  licensed: boolean;
  run_size: number;
  amount_left: number;
  /** "early": copies are selling ahead of its release. */
  status: "upcoming" | "early" | "active" | "sold_out" | "ended";
  released_at: string;
  ends_at: string | null;
  size_code: string | null;
  long_cm: number | null;
  short_cm: number | null;
  orientation: "portrait" | "landscape";
  price_cents: number | null;
  currency: string | null;
  /** Where it was sold, when it wasn't sold online: "Anime Expo 2025". */
  event: string | null;
  features: string[];
  image_url: string;
  photos: string[];
};

// Conventions Displate has sold editions at, or might, as its texts name them.
const EVENTS = /san diego comic[- ]con|new york comic con|anime expo|star wars celebration|dreamhack|gamescom|twitchcon|mcm comic con|pax (?:east|west)/i;

/** Displate lets some buy about a day before a drop opens to everyone. */
const EARLY_MS = 48 * 3_600_000;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const whole = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);
const when = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

/**
 * The edition on a page, and the numbers of the other current ones it lists.
 * Throws, naming what's missing, when the page isn't laid out as expected.
 */
export function parseEditionPage(html: string, id: number, now = Date.now()): { edition: Edition; others: number[] } {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error("no page data");
  const page = obj(obj(obj(obj(JSON.parse(m[1])).props).pageProps).limitedEdition);
  const g = obj(page.general);
  if (whole(g.artworkId) !== id) throw new Error("no edition on the page");

  const title = text(g.title, 200);
  if (!title) throw new Error("no title");
  // An event exclusive is a Limited Edition sold at a convention instead of online.
  const atEvent = g.type === "event_exclusive";
  const tier = atEvent ? "standard" : g.type;
  if (tier !== "standard" && tier !== "ultra") throw new Error(`unknown type "${text(g.type, 40)}"`);
  const run = whole(g.size);
  if (!run || run < 1) throw new Error("no run size");
  const left = whole(g.amountLeft);
  if (left === null || left < 0) throw new Error("no amount left");
  const released = when(g.startDate);
  if (!released) throw new Error("no release date");
  const ends = when(g.endDate);
  const where = atEvent ? EVENTS.exec(text(obj(g.texts).main, 2000))?.[0] : null;
  const event = atEvent ? (where ? `${where} ${new Date(released).getUTCFullYear()}` : "an event") : null;

  const author = obj(g.author);
  const maker = text(author.name, 160) || text(author.nick, 80);
  if (!maker) throw new Error("no artist or brand");
  const nick = text(author.nick, 81);

  const core = obj(obj(g.images).artwork).coreUrl;
  if (typeof core !== "string" || !/^[A-Za-z0-9_/-]+$/.test(core)) throw new Error("no image");

  // Product photos, then close-ups. Displate only has each kind at one size.
  const photos = [
    ...list(obj(g.images).product).map((p) => ["1200x1200", obj(p).coreUrl]),
    ...list(obj(g.images).detail).map((p) => ["600x600", obj(p).coreUrl]),
  ]
    .filter(([, path]) => typeof path === "string" && /^[A-Za-z0-9_/-]+$/.test(path))
    .map(([size, path]) => `https://cdn.displate.com/static.displate.com/${size}/limited/${path}.jpg`)
    .slice(0, 12);

  // Worked out from dates and stock rather than trusting unfamiliar words.
  const status =
    g.status === "sold_out" || left === 0
      ? Date.parse(released) > now && g.status !== "sold_out"
        ? "upcoming"
        : "sold_out"
      : Date.parse(released) > now
        ? left < run && Date.parse(released) - now < EARLY_MS
          ? "early"
          : "upcoming"
        : ends && Date.parse(ends) < now
          ? "ended"
          : "active";

  // "67.5 cm / 48 cm"
  const cm = list(g.sizes)
    .map(obj)
    .find((s) => s.unit === "cm");
  const sides = [...text(cm?.text, 60).matchAll(/(\d+(?:\.\d+)?)\s*cm/g)].map((x) => Number(x[1])).sort((a, b) => b - a);

  const price = obj(g.price);
  const cents = whole(price.amountInCurrency);
  const currency = text(price.currency, 4);
  const priced = !!cents && cents > 0 && /^[A-Z]{3}$/.test(currency);
  const size = text(g.format, 4);
  const other = obj(page.otherLimitedEditions);

  return {
    edition: {
      displate_id: id,
      title,
      tier,
      maker_name: maker,
      maker_nick: /^[A-Za-z0-9_.-]{1,80}$/.test(nick) ? nick : null,
      licensed: author.isLicensed === true,
      run_size: run,
      amount_left: Math.min(left, run),
      status,
      released_at: released,
      ends_at: ends,
      size_code: /^[A-Z]{1,3}$/.test(size) ? size : null,
      long_cm: sides.length === 2 ? sides[0] : null,
      short_cm: sides.length === 2 ? sides[1] : null,
      orientation: g.orientation === "horizontal" ? "landscape" : "portrait",
      price_cents: priced ? cents : null,
      currency: priced ? currency : null,
      event,
      features: list(obj(g.texts).features)
        .map((f) => text(f, 80))
        .filter(Boolean)
        .slice(0, 12),
      image_url: `https://cdn.displate.com/static.displate.com/560x784/limited/${core}.jpg`,
      photos,
    },
    others: [...list(other.active), ...list(other.comingSoon)]
      .map((o) => whole(obj(o).artworkId))
      .filter((n): n is number => !!n && n > 0 && n !== id),
  };
}

/** The monthly sitemaps in Displate's index of limited products, oldest first. */
export function parseSitemapIndex(xml: string): string[] {
  return [...xml.matchAll(/<loc>(https:\/\/sitemaps\.displate\.com\/sitemap-products-limited-[a-z0-9-]+\.xml)<\/loc>/g)]
    .map((m) => m[1])
    .sort();
}

/** The edition numbers in one monthly sitemap. */
export function parseSitemap(xml: string): number[] {
  return [
    ...new Set(
      [...xml.matchAll(/<loc>https:\/\/displate\.com\/limited-edition\/displate\/(\d{1,12})<\/loc>/g)].map((m) => Number(m[1])),
    ),
  ];
}
