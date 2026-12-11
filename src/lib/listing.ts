// Writes a collector's eBay listing for a shard from catalog facts plus
// their own saved wording. No AI and no network: the same shard and
// choices always give the same listing. Kept free of database code so the
// tests can import it directly.

type Rarity = "C" | "R" | "U";

/** Secret Drop odds per box, by rarity (all designs of that rarity together). */
export const PULL_RATES: Record<Rarity, number> = { C: 0.9, R: 0.08, U: 0.02 };
/** Official retail for a Secret Drop box, when the series has no price set. */
export const DEFAULT_BOX_PRICE = 14.99;
/** eBay's limit on listing titles. */
export const TITLE_MAX = 80;
/** eBay's limit on seller notes. */
export const SELLER_NOTES_MAX = 1000;

/** How buyers write the rarities (eBay searches split on hyphens poorly). */
export const RARITY_WORDS: Record<Rarity, string> = { C: "Common", R: "Rare", U: "Ultra Rare" };

export type Condition = "open_box" | "new" | "used";
export const CONDITION_LABEL: Record<Condition, string> = {
  open_box: "Open box",
  new: "New",
  used: "Used",
};

/** A collector's own wording for the personal parts of a listing. */
export type ListingDefaults = {
  seller_notes: string;
  condition: string;
  shipping: string;
  closing: string;
};

/** Plain starting wording for collectors who haven't saved their own. */
export const STARTER_DEFAULTS: ListingDefaults = {
  seller_notes:
    "Item includes original packaging, original protective sticker, and adhesive magnet. Void sticker has been opened to reveal the item, but the item has never been displayed or handled aside from imagery for this listing.",
  condition:
    "Opened to reveal the design, but never displayed or handled beyond taking photos. The shard comes with its protective wall sticker, adhesive magnet, and original box.",
  shipping: "Ships in a box, wrapped in bubble wrap, so the shard stays put in transit.",
  closing: "If you have any questions, please message me. Thanks for looking!",
};

export type ListingShard = {
  item_code: string;
  display_name: string;
  rarity_code: Rarity;
  /** The shard's own finish, or its rarity's. */
  finish: string | null;
  set_name: string;
  series_name: string;
  drop_type: string;
  drop_type_code: string;
  creator: string;
  artist: string | null;
  release_date: string | null;
};

export type ListingInput = {
  shard: ListingShard;
  /** Rarities of every design in the shard's set, for the odds. */
  setRarities: Rarity[];
  /** The brand's eBay category and franchise item specifics, if set. */
  brand: { ebay_category: string | null; ebay_specifics: Record<string, string> };
  /** The series' retail price (a Secret Drop box). */
  storePrice: number | null;
  condition: Condition;
  defaults: ListingDefaults;
};

export type Listing = {
  title: string;
  category: string | null;
  condition: string;
  sellerNotes: string;
  specifics: [string, string][];
  /** Plain text, for pasting anywhere. */
  description: string;
  /** The same with bold headings, for eBay's description editor. */
  descriptionHtml: string;
  /** A prompt for the collector's own AI tool, if they want it reworded. */
  aiPrompt: string;
};

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;
/** "a 4%", but "an 8%" or "an 11%", as the number is said. */
const aPct = (p: number) => `${/^(8|11|18)/.test(pct(p)) ? "an" : "a"} ${pct(p)}`;

/** Title in the order buyers search: brand, "Displate Shard", name, rarity,
 *  drop type, series; the tail is dropped to fit eBay's 80 characters. */
export function listingTitle(s: ListingShard): string {
  const head = [s.creator, "Displate Shard", s.display_name, RARITY_WORDS[s.rarity_code]];
  for (const tail of [[s.drop_type, s.series_name], [s.drop_type], []]) {
    const t = [...head, ...tail].join(" ");
    if (t.length <= TITLE_MAX) return t;
  }
  return head.join(" ").slice(0, TITLE_MAX).trimEnd();
}

/** "a textured finish with holographic foil", from "textured + holo". */
export function finishPhrase(finish: string | null): string | null {
  if (!finish) return null;
  const parts = finish.split("+").map((p) => p.trim()).filter(Boolean);
  const [base, ...extras] = parts;
  const extra = extras.map((e) => ({ holo: "holographic foil", gold: "gold foil" })[e.toLowerCase()] ?? e);
  return `a ${base} finish${extra.length ? ` with ${extra.join(" and ")}` : ""}`;
}

/** eBay "Features" from the finish: always Metal, plus what the finish says. */
export function features(finish: string | null): string[] {
  const f = (finish ?? "").toLowerCase();
  const out = ["Metal"];
  if (f.includes("textur")) out.push("Textured");
  if (f.includes("holo")) out.push("Holo");
  if (f.includes("gold")) out.push("Gold");
  return out.sort();
}

/** Secret Drop odds for one design: its rarity's rate shared among the
 *  set's designs of that rarity. */
export function shardOdds(rarity: Rarity, setRarities: Rarity[]) {
  const same = Math.max(1, setRarities.filter((r) => r === rarity).length);
  const p = PULL_RATES[rarity] / same;
  return { same, p, boxes: Math.round(1 / p) };
}

function counts(setRarities: Rarity[]) {
  const n = { C: 0, R: 0, U: 0 } as Record<Rarity, number>;
  for (const r of setRarities) n[r]++;
  const parts = (["C", "R", "U"] as Rarity[])
    .filter((r) => n[r] > 0)
    .map((r) => `${n[r]} ${RARITY_WORDS[r]}${n[r] === 1 ? "" : "s"}`);
  const list = parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return { total: setRarities.length, list };
}

type Section = [string, string[]];

/** What a drop type is, for the "About …" section. */
function aboutSection(s: ListingShard, setRarities: Rarity[]): Section | null {
  switch (s.drop_type_code) {
    case "SD": {
      const c = counts(setRarities);
      const rates = `${pct(PULL_RATES.C)} / ${pct(PULL_RATES.R)} / ${pct(PULL_RATES.U)}`;
      return [
        "About Secret Drop shards",
        [
          `Secret Drops are sticker-sealed blind boxes sold at retail stores. Each series has ${c.total} designs: ${c.list}, with pull rates of ${rates}.`,
        ],
      ];
    }
    case "LD":
      return [
        "About Limited Drops",
        [
          "Limited Drops are sold only as complete sets on Displate's website, in small runs that get smaller as the rarity goes up. They typically sell out within minutes of release.",
        ],
      ];
    case "EE":
      return [
        "About Event Exclusives",
        [
          `Event Exclusives are sold only at the event they're made for: ${s.series_name}. Once the event ends or they sell out, there's no other way to get one.`,
        ],
      ];
    case "AD":
      return [
        "About Artist Drops",
        [`Artist Drops are shard sets by independent Displate artists${s.artist ? `, this one by ${s.artist}` : ""}.`],
      ];
    default:
      return null;
  }
}

/** Why sold-out drops cost what they do (Secret Drops get odds instead). */
const SCARCITY: Record<string, string> = {
  LD: "Once a Limited Drop sells out, it's gone for good. The only way to get one now is from another collector.",
  EE: "You had to be there. After the event, the only way to get one is from a collector who was.",
};

/** The drop type's explainer and price reasoning: [heading, paragraphs][]. */
function dropSections(i: ListingInput): [string, string[]][] {
  const s = i.shard;
  const word = RARITY_WORDS[s.rarity_code];
  const about = aboutSection(s, i.setRarities);
  switch (s.drop_type_code) {
    case "SD": {
      const odds = shardOdds(s.rarity_code, i.setRarities);
      const box = i.storePrice ?? DEFAULT_BOX_PRICE;
      const why =
        s.rarity_code === "C"
          ? [`Each Common turns up in about 1 box in ${odds.boxes}.`]
          : [
              `${
                odds.same > 1
                  ? `Each Secret Drop series has ${odds.same} ${word}s with ${aPct(PULL_RATES[s.rarity_code])} combined pull rate, so this exact ${word} is about ${aPct(odds.p)} chance per box.`
                  : `The ${word} is ${aPct(odds.p)} chance per box.`
              } That's an average of ${odds.boxes} blind boxes, about ${money(odds.boxes * box)} at retail, to pull this exact shard.`,
              "This listing lets you skip the gamble and get the exact shard you want.",
            ];
      return [about!, ["Why this price", why]];
    }
    default: {
      const scarce = SCARCITY[s.drop_type_code];
      return [...(about ? [about] : []), ...(scarce ? ([["Why this price", [scarce]]] as Section[]) : [])];
    }
  }
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Sections to text and HTML. The heading block keeps its lines together;
 *  elsewhere each paragraph gets a blank line, as in a hand-written listing. */
function render(sections: [string | null, string[]][]) {
  const description = sections
    .map(([h, ps], n) => (n === 0 ? `${h}\n${ps.join("\n")}` : `${h ? `${h.toUpperCase()}\n` : ""}${ps.join("\n\n")}`))
    .join("\n\n");
  const descriptionHtml = sections
    .map(([h, ps], n) =>
      n === 0
        ? `<p><b>${esc(h!)}</b><br>${ps.map(esc).join("<br>")}</p>`
        : ps.map((p, i) => `<p>${i === 0 && h ? `<b>${esc(h.toUpperCase())}</b><br>` : ""}${esc(p)}</p>`).join("\n"),
    )
    .join("\n");
  return { description, descriptionHtml };
}

/** The collector's condition, shipping and sign-off, as sections. */
function personal(d: ListingDefaults) {
  return {
    middle: [
      ...(d.condition.trim() ? ([["Condition", [d.condition.trim()]]] as Section[]) : []),
      ...(d.shipping.trim() ? ([["Shipping", [d.shipping.trim()]]] as Section[]) : []),
    ],
    end: d.closing.trim() ? ([[null, d.closing.trim().split(/\n\s*\n/)]] as [string | null, string[]][]) : [],
  };
}

export function buildListing(i: ListingInput): Listing {
  const s = i.shard;
  const word = RARITY_WORDS[s.rarity_code];
  const finish = finishPhrase(s.finish);
  const pull = s.drop_type_code === "SD" ? ` (${pct(PULL_RATES[s.rarity_code])} pull rate)` : "";
  const year = s.release_date ? s.release_date.slice(0, 4) : null;

  const specifics: [string, string][] = [
    ["Brand", "Displate"],
    ["Model", s.drop_type],
    ...(year ? ([["Year Manufactured", year]] as [string, string][]) : []),
    ...Object.entries(i.brand.ebay_specifics).filter(([k, v]) => k.trim() && String(v).trim()),
    ["Country of Origin", "Poland"],
    ["Type", "Metal"],
    ["Features", features(s.finish).join(", ")],
    ["Product Line", s.series_name],
  ];

  const d = i.defaults;
  // [heading or null, paragraphs]
  const sections: [string | null, string[]][] = [
    [
      `${word} Displate Shard – ${s.creator} "${s.display_name}"`.toUpperCase(),
      [`${s.item_code} - ${s.series_name} – ${s.drop_type}`],
    ],
    [
      null,
      [
        `This is the ${word}${pull} shard from ${s.creator}'s ${s.series_name}, featuring the "${s.display_name}" art.${finish ? ` It has ${finish}.` : ""}`,
      ],
    ],
    ...(d.condition.trim() ? ([["Condition", [d.condition.trim()]]] as [string, string[]][]) : []),
    ...(d.shipping.trim() ? ([["Shipping", [d.shipping.trim()]]] as [string, string[]][]) : []),
    ...dropSections(i),
    ...(d.closing.trim() ? ([[null, d.closing.trim().split(/\n\s*\n/)]] as [string | null, string[]][]) : []),
  ];

  const { description, descriptionHtml } = render(sections);

  const facts = [
    `Shard: ${s.display_name} (${word}), item code ${s.item_code}`,
    `Brand: ${s.creator}`,
    `Series: ${s.series_name} (${s.drop_type})`,
    finish ? `Finish: ${finish}` : null,
    `Condition: ${CONDITION_LABEL[i.condition]}`,
  ].filter(Boolean);
  const aiPrompt = [
    "Help me polish an eBay listing for a Displate Shard (a collectible metal mini print) I'm selling.",
    "Keep every fact as it is and don't add any that aren't here. Keep the title under 80 characters.",
    "",
    ...facts,
    "",
    `Title: ${listingTitle(s)}`,
    "",
    "Description:",
    description,
  ].join("\n");

  return {
    title: listingTitle(s),
    category: i.brand.ebay_category?.trim() || null,
    condition: CONDITION_LABEL[i.condition],
    sellerNotes: d.seller_notes.trim().slice(0, SELLER_NOTES_MAX),
    specifics,
    description,
    descriptionHtml,
    aiPrompt,
  };
}

// --- Several shards: a lot, or a whole set ------------------------------------

/**
 * Average number of blind boxes to pull every one of these designs at least
 * once, given each one's chance per box (inclusion–exclusion over the
 * coupon collector's problem). Null past 16 designs, where it gets slow.
 */
export function boxesToCollect(ps: number[]): number | null {
  const n = ps.length;
  if (n === 0 || n > 16) return null;
  let e = 0;
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    let bits = 0;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        sum += ps[i];
        bits++;
      }
    }
    e += (bits % 2 ? 1 : -1) / sum;
  }
  return e;
}

export type LotShard = ListingShard & { set_slug: string; design_no: number };

export type LotInput = {
  shards: LotShard[];
  /** The whole set these make up, if they do (a Limited Drop set is one rarity's worth). */
  completeSet: { name: string; rarity: Rarity | null } | null;
  /** Rarities of every design, by set slug. */
  setRarities: Record<string, Rarity[]>;
  /** eBay details by brand name. */
  brands: Record<string, ListingInput["brand"]>;
  /** Retail price by series name. */
  storePrices: Record<string, number | null>;
  condition: Condition;
  defaults: ListingDefaults;
};

const unique = <T,>(xs: T[]) => [...new Set(xs)];

/** Fit as many parts as eBay's 80 characters allow, in order. */
function fitTitle(head: string, tails: string[][]): string {
  for (const tail of tails) {
    const t = [head, ...tail].join(" ");
    if (t.length <= TITLE_MAX) return t;
  }
  return head.slice(0, TITLE_MAX).trimEnd();
}

export function lotTitle(i: Pick<LotInput, "shards" | "completeSet">): string {
  const s = i.shards;
  const brands = unique(s.map((x) => x.creator));
  const brand = brands.length === 1 ? `${brands[0]} ` : "";
  if (i.completeSet) {
    const what = `${brand}Displate Shard Complete ${i.completeSet.rarity ? `${RARITY_WORDS[i.completeSet.rarity]} ` : ""}Set of ${s.length}`;
    return fitTitle(what, [[i.completeSet.name, s[0].drop_type], [i.completeSet.name], []]);
  }
  // A lot: as many names as fit, then "and more".
  let t = `${brand}Displate Shard Lot of ${s.length}:`;
  const names = unique(s.map((x) => x.display_name));
  for (let n = names.length; n >= 1; n--) {
    const more = n < names.length ? " and more" : "";
    const candidate = `${t} ${names.slice(0, n).join(", ")}${more}`;
    if (candidate.length <= TITLE_MAX) return candidate;
  }
  t = t.slice(0, -1);
  return t.length <= TITLE_MAX ? t : t.slice(0, TITLE_MAX);
}

export function buildLotListing(i: LotInput): Listing {
  const s = [...i.shards].sort(
    (a, b) => a.creator.localeCompare(b.creator) || a.set_slug.localeCompare(b.set_slug) || a.design_no - b.design_no,
  );
  const brands = unique(s.map((x) => x.creator));
  const series = unique(s.map((x) => x.series_name));
  const drops = unique(s.map((x) => x.drop_type));
  const sets = unique(s.map((x) => x.set_slug));
  const years = unique(s.map((x) => x.release_date?.slice(0, 4) ?? null));
  const brand = brands.length === 1 ? i.brands[brands[0]] : null;
  const title = lotTitle({ shards: s, completeSet: i.completeSet });

  const specifics: [string, string][] = [
    ["Brand", "Displate"],
    ["Model", drops.join(", ")],
    ...(years.length === 1 && years[0] ? ([["Year Manufactured", years[0]]] as [string, string][]) : []),
    ...(brand ? Object.entries(brand.ebay_specifics).filter(([k, v]) => k.trim() && String(v).trim()) : []),
    ["Country of Origin", "Poland"],
    ["Type", "Metal"],
    ["Features", unique(s.flatMap((x) => features(x.finish))).sort().join(", ")],
    ...(series.length === 1 ? ([["Product Line", series[0]]] as [string, string][]) : []),
  ];

  const set = i.completeSet;
  const heading = set
    ? [
        `Complete ${set.rarity ? `${RARITY_WORDS[set.rarity]} ` : ""}Set – ${brands.join(" / ")} "${set.name}"`.toUpperCase(),
        [`${s.length} Displate Shards – ${series.join(", ")} – ${drops.join(", ")}`],
      ]
    : [
        `Lot of ${s.length} Displate Shards${brands.length === 1 ? ` – ${brands[0]}` : ""}`.toUpperCase(),
        [`${series.join(", ")} – ${drops.join(", ")}`],
      ];
  const line = (x: LotShard) =>
    `• ${brands.length > 1 ? `${x.creator} – ` : ""}${x.display_name} – ${RARITY_WORDS[x.rarity_code]} – ${x.item_code}`;

  // About each drop type once, using the first shard of that type.
  const abouts = unique(s.map((x) => x.drop_type_code))
    .map((code) => {
      const first = s.find((x) => x.drop_type_code === code)!;
      return aboutSection(first, i.setRarities[first.set_slug] ?? [first.rarity_code]);
    })
    .filter((a): a is Section => !!a);

  // Why this price: blind-box odds when every shard is a Secret Drop from one
  // set; otherwise each sold-out drop's scarcity.
  const why: string[] = [];
  if (sets.length === 1 && s.every((x) => x.drop_type_code === "SD")) {
    const rarities = i.setRarities[sets[0]] ?? s.map((x) => x.rarity_code);
    const boxes = boxesToCollect(s.map((x) => shardOdds(x.rarity_code, rarities).p));
    if (boxes) {
      const box = i.storePrices[s[0].series_name] ?? DEFAULT_BOX_PRICE;
      const n = Math.round(boxes);
      why.push(
        set
          ? `To complete this set yourself from blind boxes takes an average of ${n} boxes, about ${money(n * box)} at retail, and a pile of duplicates along the way.`
          : `To pull these ${s.length} exact shards yourself from blind boxes takes an average of ${n} boxes, about ${money(n * box)} at retail.`,
      );
      why.push(set ? "This listing gets you the whole set in one go." : "This listing lets you skip the gamble.");
    }
  }
  for (const code of unique(s.map((x) => x.drop_type_code))) if (SCARCITY[code]) why.push(SCARCITY[code]);

  const p = personal(i.defaults);
  const sections: [string | null, string[]][] = [
    heading as [string, string[]],
    [set ? "In this set" : "In this lot", [s.map(line).join("\n")]],
    ...p.middle,
    ...abouts,
    ...(why.length ? ([["Why this price", why]] as Section[]) : []),
    ...p.end,
  ];
  const { description, descriptionHtml } = render(sections);
  // The list keeps its own line breaks in HTML too.
  const html = descriptionHtml.replace(/• /g, "&bull; ").replace(/\n(?=&bull;)/g, "<br>");

  const aiPrompt = [
    `Help me polish an eBay listing for ${set ? "a complete set" : "a lot"} of Displate Shards (collectible metal mini prints) I'm selling.`,
    "Keep every fact as it is and don't add any that aren't here. Keep the title under 80 characters.",
    "",
    `Condition: ${CONDITION_LABEL[i.condition]}`,
    "",
    `Title: ${title}`,
    "",
    "Description:",
    description,
  ].join("\n");

  return {
    title,
    category: brand?.ebay_category?.trim() || null,
    condition: CONDITION_LABEL[i.condition],
    sellerNotes: i.defaults.seller_notes.trim().slice(0, SELLER_NOTES_MAX),
    specifics,
    description,
    descriptionHtml: html,
    aiPrompt,
  };
}
