// Matches an eBay listing title to one Limited Edition, or to none.
//
// Editions have no item codes, and sellers often leave the brand out, but
// they usually give the run ("X/1000", "#251/1000"), so that's the
// cross-check: a title stating another run is never matched. As cautious as
// the shard matcher (match.ts): several plates, other Displate products and
// names that could be more than one edition all stay unmatched.
//
// Plain TypeScript, so it runs in the edge function (Deno) and in the tests
// (Node).
import { words } from "./match.ts";

export type MatchEdition = {
  displate_id: number;
  title: string;
  display_name: string | null;
  maker_name: string;
  licensed: boolean;
  /** Unknown for most Luminos. */
  run_size: number | null;
  tier?: string;
  /** Extra names sellers use (edition_aliases). */
  aliases?: string[];
};

/** Other ways titles name a brand, by its name without "the" and the like. */
const BRAND_ALIASES: Record<string, string[]> = {
  "dc comics": ["dc", "batman", "superman", "wonder woman", "catwoman"],
  marvel: ["spider man", "avengers", "x men", "deadpool"],
  warhammer: ["warhammer 40k", "warhammer 40000", "40k"],
  "wizarding world": ["harry potter", "hogwarts"],
  "middle earth": ["lord of rings", "lord of the rings", "lotr"],
  "dungeons dragons": ["d d", "dnd"],
  "call of duty": ["cod"],
  "world of warcraft": ["warcraft", "wow"],
  "league of legends": ["lol"],
  "magic gathering": ["mtg"],
  "elder scrolls": ["skyrim"],
  "assassins creed": ["ac"],
  "jurassic world": ["jurassic park"],
  "disney stitch": ["disney", "lilo stitch"],
  "dragon ball z": ["dragon ball", "dbz"],
  "dragon ball super": ["dragon ball", "dbs"],
};
/** Words Displate adds to a brand that aren't its name ("Halo Game"). */
const BRAND_TAIL = new Set(["series", "game", "movie", "anime", "global", "live", "action", "classic"]);

/** Series named on the plates themselves, which sellers copy but Displate's titles leave out. */
const SERIES = [["night", "city", "gangs"]];

/** Dropped from titles and names alike, since sellers do too. */
const SMALL = new Set(["the", "a", "an", "and"]);

/** What titles say about any edition: words that don't point to another one. */
const FILLER = new Set(
  (
    "displate displates limited ultra edition editions le ule metal poster posters print prints plate plates art artwork wall " +
    "lumino oled led light lights lighted lit illuminated backlit glowing " +
    "decor sign picture magnetic magnet magnets mount mounted steel tin " +
    "new brand sealed unopened opened unused used mint condition excellent perfect great good like box boxed boxes original " +
    "packaging package factory official genuine authentic licensed certified rare super very htf sold out retired exclusive " +
    "collectible collectable collectors collector hologram certificate coa authenticity number numbered no nr num serial copy copies piece " +
    "of in with for from to by only just w o op glow glows dark gitd glitter holo holographic embossed 3d texture textured gloss matte uv " +
    "blacklight finish effect size large medium xl l m cm inch inches in portrait hand made worldwide free shipping ship ships fast uk us usa eu " +
    "video videogame game games gaming gamer movie film tv show anime manga comic comics series fantasy sci fi " +
    "neu neuf nuovo nuevo ovp versiegelt limitiert limitierte limitierter auflage limitee limitata limitada edizione edicion metall metallposter " +
    "poster bild wandbild affiche plaque metallo cartel und et e y mit im in auf sur " +
    "effekt selten raritat neuwertig wie geoffnet ungeoffnet ohne zubehor stuck stk leuchtet dunkeln scelle produit jamais ouvert " +
    "hung never open lightly preowned signed nib asap same day von available unpacked tile as is"
  ).split(" "),
);
/** Phrases that are filler too, though a word in them alone might not be. */
const FILLER_PHRASES = [["neon", "uv", "light"], ["neon", "black", "light"], ["black", "light"]];
/** Counts, sizes and blanks: "45x32cm", "xxx", "18". */
const FIGURE = /^(\d+(x\d+)?(cm|mm|in)?|x+)$/;

const IS_LIMITED = /limited|limitiert|limit[ée]e|limitata|limitada/i;
const IS_LIMITED_SHORT = /\bU?LE\b/;
const IS_LUMINO = /\blumino\b/i;
/** Other Displate products, and things that aren't the plate itself. */
const NOT_A_PLATE =
  /\bshards?\b|\btextra\b|\b(box|frame|certificate|magnets?|hologram|coa) only\b|\bempty box\b|\b(custom|replica|proxy|fan ?made|inspired|style)\b/i;
/** More than one plate, or one you can't see. */
const NOT_ONE =
  /\b(lot|lots|joblot|bundle|sets?|trio|pair|duo|collection|assortment|assorted|various|multiple|choose|choice|pick|select|random|mystery|konvolut|x ?[2-9]|[2-9] ?x(?!\s*\/)|[2-9] (displates|posters|plates|pcs|pieces))\b/i;

/** "Set" where it isn't several plates: the seller's other listings, or what it hangs by. */
const OTHER_SET = /\b(complete|full) set available\b|\bmagnet(\s*(&|and|\+)\s*stickers?)? set\b/gi;
const IS_ULTRA = /\bultra\b|\bULE\b/i;

/** "2 of 3", "2/3". */
const PART = /(?<![\d/])([1-9])\s*(?:\/|(?:out\s+)?of|von)\s*([1-9])(?![\d/])/i;

/** Titles and names as comparable words. */
function plain(s: string): string[] {
  return words(s.replace(/[™®©]/g, " ")).filter((w) => !SMALL.has(w));
}

/** Where `phrase` starts and ends in `title` as whole words, ignoring the
 *  spaces between them ("spider man" = "spiderman"). */
function find(title: string[], phrase: string[]): [number, number] | null {
  const target = phrase.join("");
  if (!target) return null;
  for (let i = 0; i < title.length; i++) {
    let s = "";
    for (let j = i; j < title.length && s.length < target.length; j++) {
      s += title[j];
      if (s === target) return [i, j + 1];
    }
  }
  return null;
}
const has = (title: string[], phrase: string[]) => find(title, phrase) !== null;

function without(ws: string[], phrases: string[][]): string[] {
  let out = ws;
  for (const p of phrases) for (let at = find(out, p); at; at = find(out, p)) out = [...out.slice(0, at[0]), ...out.slice(at[1])];
  return out;
}

/** Whether two words are one slip apart: a letter missing, added, changed or swapped with the next. */
function oneSlip(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

const longest = (a: string[], b: string[]) => b.join("").length - a.join("").length;

type Brand = {
  key: string;
  licensed: boolean;
  /** Its own name, then with other ways to name it. */
  own: string[][];
  all: string[][];
  editions: MatchEdition[];
};
type Prepared = {
  edition: MatchEdition;
  brand: Brand;
  phrases: string[][];
  /** Its name is just the brand's ("Elden Ring"), so it can't be told from the brand's others by name. */
  generic: boolean;
  /** Those names, taken out before looking for words left over. */
  brandNames: string[][];
  /** Its place in a series: [2, 3] for "The Blast (2 of 3)". */
  part: [number, number] | null;
  /** "Silver" in "Tiger Pond (Silver)", when that's what tells two apart. */
  note: string[];
};

function brandForms(maker: string): string[][] {
  const forms = new Map<string, string[]>();
  const add = (ws: string[]) => {
    if (ws.join("").length >= 2) forms.set(ws.join(" "), ws);
  };
  for (const part of [maker, maker.split(/:|\. /)[0]]) {
    let ws = plain(part);
    add(ws);
    while (ws.length > 1 && (BRAND_TAIL.has(ws[ws.length - 1]) || /^\d+$/.test(ws[ws.length - 1]))) {
      ws = ws.slice(0, -1);
      add(ws);
    }
  }
  return [...forms.values()].sort(longest);
}

/** Runs the title states: "X/1000", "12 of 500", "1/1,000". */
function statedRuns(title: string, known: Set<number>) {
  const t = title.replace(/(\d)[.,](\d{3})\b/g, "$1$2");
  const read = (re: RegExp) => [...t.matchAll(re)].map((m) => Number(m[1])).filter((n) => known.has(n));
  const stated = read(/(?:\/\s*|\bof\s+|\blimited to\s+)(\d{3,4})\b/gi);
  // A bare "1000" backs a match up, but doesn't rule one out.
  return { stated: new Set(stated), bare: new Set(read(/\b(\d{3,4})\b/g)) };
}

/** Whether a title says it's a Limited Edition Displate. */
export function looksLikeEdition(title: string): boolean {
  return (
    /displate/i.test(title) &&
    !NOT_A_PLATE.test(title) &&
    (IS_LIMITED.test(title) || IS_LUMINO.test(title) || IS_LIMITED_SHORT.test(title) || /[\dx?]\s*\/\s*\d{3,4}\b/i.test(title))
  );
}

/** Whether a title is for one Displate that might be a Limited Edition, though it doesn't say so. */
export function couldBeEdition(title: string): boolean {
  return /displate/i.test(title) && !NOT_A_PLATE.test(title) && !NOT_ONE.test(title.replace(OTHER_SET, " "));
}

/**
 * Builds the matcher once per run. Returns an edition's displate_id. Luminos
 * are matched apart: a title that says "Lumino" is one of them, and any other
 * title never is, but one that could be either stays unmatched.
 *
 * Ordinary Displates can share an edition's name, so a title that doesn't say
 * it's limited must also give that edition's run. `unsaid` skips that, to
 * list the ones left out in a test run.
 */
export function editionMatcher(catalog: MatchEdition[]) {
  const lumino = matcherFor(catalog.filter((e) => e.tier === "lumino"));
  const rest = matcherFor(catalog.filter((e) => e.tier !== "lumino"));
  return (title: string, unsaid = false): number | null => {
    if (IS_LUMINO.test(title)) return lumino(title, unsaid);
    return lumino(title, true) === null ? rest(title, unsaid) : null;
  };
}

function matcherFor(catalog: MatchEdition[]) {
  const runs = new Set(catalog.map((e) => e.run_size).filter((n) => n !== null));

  // Displate files some brands under two names ("Fallout", "Fallout Series"):
  // the shortest form of the name brings them together.
  const brands = new Map<string, Brand>();
  const brandOf = new Map<MatchEdition, Brand>();
  for (const e of catalog) {
    const own = brandForms(e.maker_name);
    const key = own[own.length - 1].join(" ");
    const b = brands.get(key) ?? { key, licensed: false, own: [], all: [], editions: [] };
    brands.set(key, b);
    brandOf.set(e, b);
    b.licensed ||= e.licensed;
    b.editions.push(e);
    for (const f of own) if (!b.own.some((o) => o.join(" ") === f.join(" "))) b.own.push(f);
  }
  for (const b of brands.values()) {
    b.own.sort(longest);
    const aliases = b.own.flatMap((f) => BRAND_ALIASES[f.join(" ")] ?? []).map((a) => a.split(" "));
    b.all = [...b.own, ...aliases].sort(longest);
  }

  const prepared: Prepared[] = catalog.map((edition) => {
    const brand = brandOf.get(edition)!;
    const phrases = new Map<string, string[]>();
    let generic = false;
    let note: string[] = [];
    const brandNames: string[][] = [];
    const n = edition.title.match(PART);
    for (const name of [edition.title, edition.display_name, ...(edition.aliases ?? [])]) {
      if (!name) continue;
      const aside = name.match(/\(([^)]*)\)/)?.[1] ?? "";
      if (aside && !/\d\s*(out\s+)?of\s*\d/i.test(aside)) note = plain(aside);
      const full = plain(name.replace(/\([^)]*\)/g, " "));
      const ws = without(full, brand.own);
      if (ws.length === 0 || brand.own.some((f) => has(f, ws))) {
        generic = true;
        brandNames.push(full);
      } else {
        // "Meet the Tyger Claws" sells as "Tyger Claws".
        for (const x of ws[0] === "meet" ? [ws, ws.slice(1)] : [ws]) if (x.join("").length >= 3) phrases.set(x.join(" "), x);
      }
    }
    return { edition, brand, phrases: [...phrases.values()].sort(longest), generic, brandNames, part: n ? [Number(n[1]), Number(n[2])] : null, note };
  });
  /** Names another edition of the brand has inside its own ("Nuka-Cola" in "Nuka-Cola Quartz"). */
  const partOfAnother = (p: Prepared, ph: string[]) =>
    prepared.some(
      (o) => o !== p && o.brand === p.brand && o.phrases.some((x) => x.join("").length > ph.join("").length && has(x, ph)),
    );
  const weak = new Map<string[], boolean>();
  for (const p of prepared) for (const ph of p.phrases) weak.set(ph, ph.length === 1 || partOfAnother(p, ph));

  /** One-word names no other name or brand has in it ("Incendium"), so they stand on their own. */
  const standsAlone = (p: Prepared, ph: string[], ultra: boolean) =>
    ph.length === 1 &&
    ph[0].length >= 5 &&
    ![...brands.values()].some((b) => b.all.some((f) => has(f, ph))) &&
    !prepared.some(
      (o) => o !== p && !(ultra && p.edition.tier === "ultra" && o.edition.tier !== "ultra") && o.phrases.some((x) => has(x, ph)),
    );
  const alone = new Map<string[], { any: boolean; ultra: boolean }>();
  for (const p of prepared)
    for (const ph of p.phrases) alone.set(ph, { any: standsAlone(p, ph, false), ultra: standsAlone(p, ph, true) });

  /** Every word the names use, to put slips right ("Trail by Fire"). */
  const nameWords = new Set(prepared.flatMap((p) => p.phrases.flat()).filter((w) => w.length >= 4 && !/\d/.test(w)));
  const brandWords = new Set([...brands.values()].flatMap((b) => b.all.flat()));
  const slips = new Map<string, string>();
  function putRight(w: string): string {
    if (w.length < 4 || /\d/.test(w) || nameWords.has(w) || brandWords.has(w) || FILLER.has(w)) return w;
    const known = slips.get(w);
    if (known !== undefined) return known;
    const near = [...nameWords].filter((x) => oneSlip(w, x));
    const right = near.length === 1 ? near[0] : w;
    slips.set(w, right);
    return right;
  }

  return function match(title: string, unsaid: boolean): number | null {
    if (!couldBeEdition(title)) return null;
    const { stated, bare } = statedRuns(title, runs);
    const saysSo = unsaid || looksLikeEdition(title);
    if (!saysSo && stated.size + bare.size === 0) return null;
    const ws = without(plain(title), SERIES);
    let hit = read(title, ws, stated, bare);
    if (!hit && looksLikeEdition(title)) {
      // Again with slips put right, but only for a name with other words to back it up.
      const fixed = ws.map(putRight);
      const changed = fixed.filter((w, i) => w !== ws[i]);
      const again = changed.length ? read(title, fixed, stated, bare) : null;
      if (again && again.phrase.length > 1 && changed.some((w) => again.phrase.includes(w))) hit = again;
    }
    if (!hit) return null;
    const run = hit.p.edition.run_size;
    if (!saysSo && (run === null || !(stated.has(run) || bare.has(run)))) return null;
    return hit.p.edition.displate_id;
  };

  function read(title: string, ws: string[], stated: Set<number>, bare: Set<number>): { p: Prepared; phrase: string[] } | null {
    const ultra = IS_ULTRA.test(title);
    const part = title.match(PART);
    const joined = ws.join("");

    // Brands the title names, without ones inside a longer one ("Alien" in
    // "Alien vs Predator").
    const spans: { brand: Brand; at: [number, number] }[] = [];
    for (const brand of brands.values()) {
      const f = brand.all.find((x) => joined.includes(x.join("")) && has(ws, x));
      if (f) spans.push({ brand, at: find(ws, f)! });
    }
    const inside = (a: [number, number], b: [number, number]) => b[0] <= a[0] && b[1] >= a[1] && b[1] - b[0] > a[1] - a[0];
    const named = new Set(spans.filter((s) => !spans.some((o) => inside(s.at, o.at))).map((s) => s.brand));
    const restOf = new Map([...named].map((b) => [b, without(ws, b.own)]));

    const hits: { p: Prepared; phrase: string[]; named: boolean }[] = [];
    for (const p of prepared) {
      const run = p.edition.run_size;
      if (stated.size && run !== null && !stated.has(run)) continue;
      // "3/3" isn't the second of three.
      if (part && p.part && Number(part[2]) === p.part[1] && Number(part[1]) !== p.part[0]) continue;
      const isNamed = named.has(p.brand);
      const rest = restOf.get(p.brand) ?? ws;
      const phrase = p.phrases.filter((ph) => joined.includes(ph.join("")) && has(rest, ph)).sort(longest)[0];
      const runFits = run !== null && (stated.has(run) || bare.has(run));

      if (!phrase) {
        // Only the brand's name: it's this one if none of the brand's others fit.
        if (!p.generic || !isNamed) continue;
        const others = p.brand.editions.filter((e) => e !== p.edition && (!stated.size || e.run_size === null || stated.has(e.run_size)));
        if (others.length === 0 && spare(ws, p.brand, p.brandNames).length === 0) hits.push({ p, phrase: [], named: true });
        continue;
      }
      // Another brand named too: it's that brand's plate, or there are two.
      const left = without(ws, [phrase]);
      const others = !isNamed && [...named].some((b) => b.licensed && b.all.some((f) => has(left, f)));
      const extra = spare(ws, p.brand, p.phrases).filter((w) => !p.note.includes(w)).length;
      // One word of another brand's title ("Slayer" in "Demon Slayer").
      if (weak.get(phrase) && !isNamed && (others || extra > 0 || !(runFits || alone.get(phrase)![ultra ? "ultra" : "any"]))) continue;
      const sure = others ? false : weak.get(phrase) ? extra === 0 : isNamed || runFits || extra <= 2;
      hits.push({ p, phrase: sure ? phrase : [...phrase, "?"], named: isNamed });
    }

    // Names found inside a longer one don't count; an unsure one still
    // stops a match, since the title may be about it.
    const clean = (h: { phrase: string[] }) => h.phrase.filter((w) => w !== "?");
    let kept = hits.filter((h) => !hits.some((o) => clean(o).join("").length > clean(h).join("").length && has(clean(o), clean(h))));
    if (kept.length > 1) {
      const same = kept.every((h) => clean(h).join("") === clean(kept[0]).join(""));
      if (!same) return null;
      // The same name twice: the brand settles it, or what's in brackets.
      const byBrand = kept.filter((h) => h.named);
      if (byBrand.length) kept = byBrand;
      if (kept.length > 1) kept = kept.filter((h) => h.p.note.length > 0 && h.p.note.every((w) => ws.some((x) => x.startsWith(w))));
    }
    if (kept.length !== 1 || kept[0].phrase.includes("?") || namesAnother(title, ws, kept[0].p, kept[0].phrase)) return null;
    return kept[0];
  }

  /** Whether the title seems to name a second edition as well as `phrase`. */
  function namesAnother(title: string, ws: string[], p: Prepared, phrase: string[]): boolean {
    if (phrase.length === 0) return false;
    // Joined to it: "Ghostly Sails & Surrounded".
    const parts = title.split(/[&+]/).map((part) => without(plain(part), [phrase]));
    const joined = parts.length > 1 && has(plain(title.replace(/[&+]/g, " | ")), phrase);
    return prepared.some((o) => {
      if (o === p) return false;
      return o.phrases.some((ph) => {
        if (has(phrase, ph)) return false;
        // A sibling sharing a word, spelled out in full around it:
        // "Shadowheart & Dame Aylin" is "Shadowheart & Aylin", not "Dame Aylin".
        if (o.brand === p.brand && ph.some((w) => phrase.includes(w)) && ph.every((w) => ws.includes(w)) && !ph.every((w) => phrase.includes(w)))
          return true;
        return joined && parts.some((part) => has(part, ph));
      });
    });
  }

  /** Words left once the name, the brand and the usual sales talk are out. */
  function spare(ws: string[], brand: Brand, names: string[][]) {
    return without(without(without(ws, names), brand.all), FILLER_PHRASES).filter(
      (w) => !FILLER.has(w) && !FIGURE.test(w),
    );
  }
}
