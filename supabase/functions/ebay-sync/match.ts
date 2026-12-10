// Matches an eBay listing title to one shard, or to none.
//
// Sellers don't use item codes, so this goes by name, and it's deliberately
// cautious: a listing is tied to a shard only when the title names the
// shard's brand and the shard, and nothing suggests several shards (lots,
// sets, sealed blind boxes, "pick one" listings). Everything else stays
// unmatched: a missed listing costs little, a wrong price on a shard costs
// trust.
//
// Plain TypeScript with no imports, so it runs in the edge function (Deno)
// and in the tests (Node).

export type MatchShard = {
  shard_id: number;
  item_code: string;
  design_id: number;
  design_name: string;
  display_name: string;
  creator: string;
  rarity_code: string;
  /** Extra names sellers use (design_aliases). */
  aliases?: string[];
  /** The shard's set, for Limited Drops sold as whole sets. */
  set_id?: number;
  set_name?: string;
  drop_type_code?: string;
};

/** One shard, or a whole Limited Drop set in one finish (rarity null when
 *  the title doesn't say which). */
export type Match =
  | { shard_id: number; how: "code" | "name" }
  | { set_id: number; rarity: string | null; how: "set" };

/** Other ways titles name a brand, beyond the brand's own name. */
const BRAND_ALIASES: Record<string, string[]> = {
  "call of duty": ["cod"],
  "cyberpunk 2077": ["cyberpunk"],
  "dc comics": ["batman", "dc"],
  "dungeons and dragons": ["d and d", "dnd", "dungeons dragons"],
  "middle earth": ["lord of the rings", "lotr"],
  "the elder scrolls": ["elder scrolls", "skyrim"],
  "the witcher": ["witcher"],
  "mortal kombat": ["mortal combat"],
  "sonic the hedgehog": ["sonic"],
  "warhammer": ["warhammer 40k", "warhammer 40000", "40k"],
  "world of warcraft": ["warcraft", "wow"],
  "league of legends": ["lol"],
  "ellie maplefox": ["maplefox"],
};

/** Words that pad a name without identifying it. */
const PADDING = new Set(["the", "a", "an", "art", "illustration", "graphic", "portrait", "emblem", "klassic"]);

/** Titles that offer more than one shard, or one you can't see. */
const NOT_ONE =
  /\b(lot|lots|bundle|set|sets|trio|pair|assortment|assorted|sealed|blind ?box|mystery|unopened|collect all|choose|pick|random|x ?[2-9]|[2-9] ?x|\d+ ?(shards|pcs|pieces))\b|\(x\d\)/i;

/** A title selling a whole set, once it names a Limited Drop set. */
const WHOLE_SET = /\b(set|sets|shards|complete|full|all \d+|\d+ ?(cards|shards|pcs|pieces))\b/i;
/** ...unless it's really a pick-one or unseen listing. */
const NOT_WHOLE = /\b(choose|pick|single|singles|random|mystery|blind ?box|assortment|assorted)\b/i;
/** Words in set names that don't identify the set. */
const SET_PADDING = new Set(["drop", "collection", "set", "series"]);

const ROMAN: Record<string, string> = {
  ii: "2", iii: "3", iv: "4", vi: "6", vii: "7", viii: "8", ix: "9",
  x: "10", xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15",
};

export function words(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => ROMAN[w] ?? w);
}

/** Where `phrase` occurs in `title` as whole words, ignoring the spaces
 *  between them ("smoke screen" = "smokescreen"). Returns [start, end). */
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

function strip(ws: string[], remove: string[][]): string[] {
  let out = ws;
  for (const r of remove) {
    for (let at = find(out, r); at; at = find(out, r)) out = [...out.slice(0, at[0]), ...out.slice(at[1])];
  }
  return out;
}

/** Articles don't tell names apart, and sellers drop them ("Mengsk Addresses
 *  Terran Forces"), so names are compared without them. */
const ARTICLES = new Set(["the", "a", "an"]);
const noArticles = (ws: string[]) => ws.filter((w) => !ARTICLES.has(w));

function trimPadding(ws: string[]): string[] {
  let a = 0;
  let b = ws.length;
  while (a < b && PADDING.has(ws[a])) a++;
  while (b > a && (PADDING.has(ws[b - 1]) || ws[b - 1] === "1")) b--;
  return ws.slice(a, b);
}

/** Rarity the title states, if it states exactly one. */
export function statedRarity(title: string): string | null {
  const t = title.toLowerCase();
  const u = /ultra|\bgold\b|\b2 ?%/.test(t);
  const r = !u && /\brare\b|\bholo|\b8 ?%/.test(t);
  const c = /\bcommon\b/.test(t);
  const n = Number(u) + Number(r) + Number(c);
  return n === 1 ? (u ? "U" : r ? "R" : "C") : null;
}

type Prepared = { shard: MatchShard; brand: string[][]; phrases: string[][] };

/** Builds the matcher once per run. */
export function matcher(catalog: MatchShard[]) {
  const brandsOf = new Map<string, string[][]>();
  for (const s of catalog) {
    if (brandsOf.has(s.creator)) continue;
    const own = words(s.creator).join(" ");
    const forms = new Set([own, ...(BRAND_ALIASES[own] ?? [])]);
    if (own.startsWith("the ")) forms.add(own.slice(4));
    brandsOf.set(s.creator, [...forms].map((f) => f.split(" ")).sort((a, b) => b.length - a.length));
  }
  const allBrands = [...brandsOf.values()].flat().sort((a, b) => b.join("").length - a.join("").length);

  // Every design's full name (brand words out), to spot name parts that
  // aren't specific to one design ("New Vegas", "Master Chief").
  const fullNames = catalog.map((s) => ({
    design: s.design_id,
    creator: s.creator,
    ws: noArticles(strip(words(s.display_name), brandsOf.get(s.creator)!)),
  }));
  const shared = (creator: string, design: number, ph: string[]) =>
    fullNames.some((n) => n.creator === creator && n.design !== design && find(n.ws, ph));

  const prepared: Prepared[] = catalog.map((s) => {
    const brand = brandsOf.get(s.creator)!;
    const phrases = new Map<string, string[]>();
    const add = (named: string[]) => {
      const ws = noArticles(named);
      if (ws.join("").length >= 3) phrases.set(ws.join(" "), ws);
    };
    for (const name of new Set([s.display_name, s.design_name])) {
      add(trimPadding(strip(words(name), brand)));
      // Each part of names like "Halo: Master Chief" or "Lady Liadrin, Blood
      // Knight Vanguard", unless another design's name has it too.
      for (const part of name.split(/\s[-–—:]\s|:\s|,\s/)) {
        const ws = trimPadding(strip(words(part), brand));
        if (!shared(s.creator, s.design_id, noArticles(ws))) add(ws);
      }
    }
    // Nicknames sellers use (design_aliases).
    for (const a of s.aliases ?? []) add(trimPadding(strip(words(a), brand)));
    return { shard: s, brand, phrases: [...phrases.values()] };
  });
  const byCode = new Map(catalog.map((s) => [s.item_code.toUpperCase(), s]));

  // Limited Drop sets, by the words that name them ("Chaos Tarot",
  // "Edgerunner(s) 2", "Character Classes", "Liberty Day").
  type LdSet = { creator: string; forms: string[][] };
  const ldSets = new Map<number, LdSet>();
  for (const s of catalog) {
    if (s.drop_type_code !== "LD" || s.set_id == null || !s.set_name || ldSets.has(s.set_id)) continue;
    const ws = noArticles(strip(words(s.set_name), brandsOf.get(s.creator)!)).filter((w) => !SET_PADDING.has(w));
    if (ws.join("").length < 4) continue;
    const forms = [ws];
    // Sellers often pluralize ("Edgerunners").
    if (!ws[0].endsWith("s")) forms.push([ws[0] + "s", ...ws.slice(1)]);
    ldSets.set(s.set_id, { creator: s.creator, forms });
  }

  function shardMatch(title: string, ws: string[], sets: LdSet[]): Match | null {
    // Brands named in the title (a Limited Drop set's name counts for its
    // brand). Three or more is a "pick one" listing.
    const named = new Set<string>();
    for (const [creator, forms] of brandsOf) if (forms.some((f) => find(ws, f))) named.add(creator);
    for (const s of sets) named.add(s.creator);
    if (named.size === 0 || named.size > 2) return null;

    // Look for names with the brand and set words taken out, so "Sonic" the
    // brand doesn't read as "Sonic" the shard.
    const rest = noArticles(strip(ws, [...sets.flatMap((s) => s.forms), ...allBrands]));
    const hits: { p: Prepared; at: [number, number] }[] = [];
    for (const p of prepared) {
      if (!named.has(p.shard.creator)) continue;
      let best: [number, number] | null = null;
      for (const ph of p.phrases) {
        const at = find(rest, ph);
        if (at && (!best || at[1] - at[0] > best[1] - best[0])) best = at;
      }
      if (best) hits.push({ p, at: best });
    }
    // Drop names found inside a longer one ("Ciri" inside "Ciri of Cintra").
    const kept = hits.filter(
      (h) =>
        !hits.some(
          (o) =>
            o !== h &&
            o.at[0] <= h.at[0] &&
            o.at[1] >= h.at[1] &&
            o.at[1] - o.at[0] > h.at[1] - h.at[0],
        ),
    );
    const designs = new Set(kept.map((h) => h.p.shard.design_id));
    if (designs.size !== 1) return null;

    // One design; pick its rarity if it comes in several.
    if (kept.length === 1) return { shard_id: kept[0].p.shard.shard_id, how: "name" };
    const rarity = statedRarity(title);
    const pick = kept.filter((h) => h.p.shard.rarity_code === rarity);
    return pick.length === 1 ? { shard_id: pick[0].p.shard.shard_id, how: "name" } : null;
  }

  return function match(title: string): Match | null {
    // An item code settles it, if there's exactly one.
    const codes = new Set(
      (title.toUpperCase().match(/\b[A-Z0-9]{2,5}(?:-[A-Z0-9]{1,5}){2,4}\b/g) ?? []).filter((c) => byCode.has(c)),
    );
    if (codes.size === 1) return { shard_id: byCode.get([...codes][0])!.shard_id, how: "code" };
    if (codes.size > 1) return null;

    const ws = words(title);
    const sets = [...ldSets].filter(([, s]) => s.forms.some((f) => find(ws, f)));

    // One shard, if the title offers exactly one.
    if (!NOT_ONE.test(title)) {
      const one = shardMatch(title, ws, sets.map(([, s]) => s));
      if (one) return one;
    }
    // Otherwise a whole Limited Drop set: those sell by the finish.
    if (sets.length === 1 && WHOLE_SET.test(title) && !NOT_WHOLE.test(title)) {
      return { set_id: sets[0][0], rarity: statedRarity(title), how: "set" };
    }
    return null;
  };
}
