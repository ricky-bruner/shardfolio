import { unreleased, type CatalogSet, type CatalogShard } from "./catalog";
import type { Holding } from "./collection";
import { setProgress } from "./progress";
import { tradeLists, tradeMatch } from "./trades";

// Achievements: worked out from what the site already knows, so everyone
// earns them retroactively. The first time a collector's own browser sees one
// earned, it records the date (collector_achievements); awarded ones are
// given by an admin.
//
// TUNE HERE: every threshold and cut-off is in this block.
export const TUNING = {
  /** Unique shards owned, and each tier's name. */
  shardTiers: [
    [1, "First Pull"],
    [10, "Shelf Starter"],
    [25, "Getting Serious"],
    [50, "Adding Up"],
    [100, "Triple Digits"],
    [200, "Vault Keeper"],
  ],
  /** Sets complete, after "Set Complete" (the first), and each tier's name. */
  setTiers: [
    [3, "Hat Trick"],
    [5, "Full House"],
    [8, "Crazy Eights"],
    [10, "Perfect Ten"],
    [15, "Set Piece"],
    [25, "Grand Collection"],
  ],
  /** Brands to collect from for Well Travelled. */
  brands: 10,
  /** Own every Ultra-Rare of a brand with at least this many sets. */
  brandGoldTiers: [
    [2, "Gold Standard"],
    [3, "Gold Reserve"],
    [4, "Fort Knox"],
  ],
  /** Ultra-Rares from standard sets (Limited Drops don't count). */
  goldRushTiers: [
    [3, "Gold Rush"],
    [5, "Struck Gold"],
    [10, "Midas Touch"],
  ],
  /** Misprints owned, and each tier's name. */
  misprintTiers: [
    [1, "Happy Accident"],
    [3, "Collector of Accidents"],
  ],
  /** Different collectors liking one idea, for Crowd Pleaser. */
  ideaLikes: 10,
  /** Collectors you have trade matches with, for Matchmaker. */
  tradeMatches: 5,
  /** Days after a series' release to complete one of its sets, for Day One. */
  dayOneDays: 7,
  /** Accounts made before this date are Founding Collectors. */
  foundingBefore: "2027-03-01",
  /** Brands need at least this many released sets to count for Brand Loyal. */
  brandMinSets: 1,
} as const;

/** Earned before this date counts as "earned at launch" (no feed item). */
export const ACHIEVEMENTS_LAUNCH = "2026-12-14";

export type AchievementGroup = "Collecting" | "Sets" | "Rarity and variety" | "Oddities" | "Community" | "Special";

export type AchievementDef = {
  code: string;
  name: string;
  description: string;
  group: AchievementGroup;
  /** Shown as ??? until earned. */
  hidden?: boolean;
  /** Given by an admin, not worked out. */
  awarded?: boolean;
};

/** Everything an achievement check can look at. Missing parts just mean "not earned". */
export type AchievementInput = {
  shards: CatalogShard[];
  sets: CatalogSet[];
  holdings: Map<number, Holding>;
  misprints: number;
  profile: { createdAt: string; bio: string | null; cardStyle: string | null; isPublic: boolean };
  /** Whole-set offers they have up. */
  setOffers: number;
  /** Their published ideas' like counts. */
  ideaLikes: number[];
  /** Other public collectors (for trade matches), without this collector. */
  others: { spares: number[]; wishes: number[] }[] | null;
  /** When they completed each set (set id -> ISO time), where known. */
  completedAt: Map<number, string> | null;
  now?: Date;
};

export type AchievementStatus = { earned: boolean; have?: number; need?: number };

const n = (x: number) => x.toLocaleString("en-US");

export const ACHIEVEMENTS: AchievementDef[] = [
  ...TUNING.shardTiers.map(([k, name]) => ({
    code: `shards_${k}`,
    name,
    description: k === 1 ? "Add your first shard." : `Own ${n(k)} different shards.`,
    group: "Collecting" as const,
  })),
  { code: "completionist", name: "Completionist", description: "Own every released shard.", group: "Collecting" },

  { code: "sets_1", name: "Set Complete", description: "Complete your first set.", group: "Sets" },
  ...TUNING.setTiers.map(([k, name]) => ({
    code: `sets_${k}`,
    name,
    description: `Complete ${n(k)} sets.`,
    group: "Sets" as const,
  })),
  { code: "brand_loyal", name: "Brand Loyal", description: "Complete every set from one brand.", group: "Sets" },
  ...TUNING.brandGoldTiers.map(([k, name]) => ({
    code: `brand_gold_${k}`,
    name,
    description: `Own every Ultra-Rare from a brand with ${n(k)} or more sets.`,
    group: "Sets" as const,
  })),
  {
    code: "day_one",
    name: "Day One",
    description: `Complete a set within ${TUNING.dayOneDays} days of its release.`,
    group: "Sets",
    hidden: true,
  },

  { code: "first_holo", name: "First Holo", description: "Own a Rare.", group: "Rarity and variety" },
  { code: "first_gold", name: "First Gold", description: "Own an Ultra-Rare.", group: "Rarity and variety" },
  ...TUNING.goldRushTiers.map(([k, name]) => ({
    code: `gold_rush_${k}`,
    name,
    description: `Own ${n(k)} Ultra-Rares from standard sets (Limited Drops don't count).`,
    group: "Rarity and variety" as const,
  })),
  {
    code: "well_travelled",
    name: "Well Travelled",
    description: `Own shards from ${n(TUNING.brands)} different brands or artists.`,
    group: "Rarity and variety",
  },
  {
    code: "full_spectrum",
    name: "Full Spectrum",
    description: "Own a shard from every kind of drop.",
    group: "Rarity and variety",
  },

  ...TUNING.misprintTiers.map(([k, name]) => ({
    code: `misprints_${k}`,
    name,
    description: k === 1 ? "Own a misprint." : `Own ${n(k)} misprints.`,
    group: "Oddities" as const,
  })),

  { code: "open_shelf", name: "Open Shelf", description: "Make your collection public.", group: "Community" },
  {
    code: "dressed_up",
    name: "All Dressed Up",
    description: "Add a bio, pick a card style and choose favorites.",
    group: "Community",
  },
  { code: "ideas_person", name: "Ideas Person", description: "Publish a set idea.", group: "Community" },
  {
    code: "crowd_pleaser",
    name: "Crowd Pleaser",
    description: `Have an idea liked by ${n(TUNING.ideaLikes)} collectors.`,
    group: "Community",
  },
  { code: "open_for_trades", name: "Open for Trades", description: "Put a shard or set on offer.", group: "Community" },
  {
    code: "matchmaker",
    name: "Matchmaker",
    description: `Have trade matches with ${n(TUNING.tradeMatches)} collectors.`,
    group: "Community",
  },

  {
    code: "founding",
    name: "Founding Collector",
    description: `Joined before ${new Date(`${TUNING.foundingBefore}T00:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`,
    group: "Special",
  },
  { code: "one_year", name: "One Year In", description: "Be a collector for a year.", group: "Special" },
  {
    code: "catalog_helper",
    name: "Catalog Helper",
    description: "Sent in a catalog fix that was made.",
    group: "Special",
    awarded: true,
  },
];

export const ACHIEVEMENT_BY_CODE = new Map(ACHIEVEMENTS.map((a) => [a.code, a]));

/** Work out every achievement for one collector. Awarded ones come from the database instead. */
export function evaluateAchievements(input: AchievementInput): Map<string, AchievementStatus> {
  const out = new Map<string, AchievementStatus>();
  const owned = (s: CatalogShard) => (input.holdings.get(s.shard_id)?.qty_owned ?? 0) > 0;
  const get = (id: number) =>
    input.holdings.get(id) ?? {
      qty_owned: 0,
      qty_for_trade: 0,
      on_wishlist: false,
      is_favorite: false,
      favorite_rank: null,
      offer: null,
      asking_price: null,
      listing_url: null,
    };
  const now = input.now ?? new Date();

  const released = input.shards.filter((s) => !unreleased(s));
  const mine = released.filter(owned);
  const unique = mine.length;

  for (const [k] of TUNING.shardTiers) out.set(`shards_${k}`, { earned: unique >= k, have: unique, need: k });
  out.set("completionist", { earned: released.length > 0 && unique >= released.length, have: unique, need: released.length });

  // Sets
  const releasedSets = input.sets.filter((s) => !s.unreleased);
  const completeSets = releasedSets.filter((s) => setProgress(s, get).complete);
  for (const k of [1, ...TUNING.setTiers.map(([t]) => t)]) out.set(`sets_${k}`, { earned: completeSets.length >= k, have: completeSets.length, need: k });

  const byBrand = new Map<string, { total: number; done: number }>();
  for (const s of releasedSets) {
    const b = byBrand.get(s.creatorCode) ?? { total: 0, done: 0 };
    b.total++;
    if (completeSets.includes(s)) b.done++;
    byBrand.set(s.creatorCode, b);
  }
  out.set("brand_loyal", {
    earned: [...byBrand.values()].some((b) => b.total >= TUNING.brandMinSets && b.done === b.total),
  });

  // Every released Ultra-Rare of a brand, for brands with enough sets.
  const brandGold = new Map<string, { sets: number; total: number; owned: number }>();
  for (const s of releasedSets) {
    const b = brandGold.get(s.creatorCode) ?? { sets: 0, total: 0, owned: 0 };
    b.sets++;
    for (const sh of s.shards) {
      if (sh.rarity_code !== "U" || unreleased(sh)) continue;
      b.total++;
      if (owned(sh)) b.owned++;
    }
    brandGold.set(s.creatorCode, b);
  }
  for (const [k] of TUNING.brandGoldTiers) {
    const eligible = [...brandGold.values()].filter((b) => b.sets >= k && b.total > 0);
    // Progress: the eligible brand you're closest to finishing.
    const best = eligible.sort((a, b) => b.owned / b.total - a.owned / a.total)[0];
    out.set(`brand_gold_${k}`, {
      earned: eligible.some((b) => b.owned === b.total),
      have: best?.owned,
      need: best?.total,
    });
  }

  let dayOne = false;
  if (input.completedAt) {
    for (const s of completeSets) {
      const done = input.completedAt.get(s.shards[0]?.set_id ?? -1);
      const release = s.shards[0]?.release_date;
      if (!done || !release) continue;
      const days = (new Date(done).getTime() - new Date(`${release}T00:00:00Z`).getTime()) / 86_400_000;
      if (days >= 0 && days <= TUNING.dayOneDays) dayOne = true;
    }
  }
  out.set("day_one", { earned: dayOne });

  // Rarity and variety
  const rares = mine.filter((s) => s.rarity_code === "R").length;
  const golds = mine.filter((s) => s.rarity_code === "U").length;
  out.set("first_holo", { earned: rares > 0 });
  out.set("first_gold", { earned: golds > 0 });
  const setGolds = mine.filter((s) => s.rarity_code === "U" && s.drop_type_code !== "LD").length;
  for (const [k] of TUNING.goldRushTiers) out.set(`gold_rush_${k}`, { earned: setGolds >= k, have: setGolds, need: k });
  const brands = new Set(mine.map((s) => s.creator_code)).size;
  out.set("well_travelled", { earned: brands >= TUNING.brands, have: brands, need: TUNING.brands });
  const dropKinds = new Set(released.map((s) => s.drop_type_code));
  const myKinds = new Set(mine.map((s) => s.drop_type_code));
  out.set("full_spectrum", {
    earned: dropKinds.size > 0 && [...dropKinds].every((k) => myKinds.has(k)),
    have: myKinds.size,
    need: dropKinds.size,
  });

  // Oddities
  for (const [k] of TUNING.misprintTiers) out.set(`misprints_${k}`, { earned: input.misprints >= k, have: input.misprints, need: k });

  // Community
  const holdings = [...input.holdings.values()];
  out.set("open_shelf", { earned: input.profile.isPublic });
  out.set("dressed_up", {
    earned: !!input.profile.bio?.trim() && !!input.profile.cardStyle && holdings.some((h) => h.is_favorite),
  });
  out.set("ideas_person", { earned: input.ideaLikes.length > 0 });
  const bestIdea = Math.max(0, ...input.ideaLikes);
  out.set("crowd_pleaser", { earned: bestIdea >= TUNING.ideaLikes, have: bestIdea, need: TUNING.ideaLikes });
  out.set("open_for_trades", { earned: holdings.some((h) => h.offer) || input.setOffers > 0 });
  if (input.others) {
    const me = { spares: new Set(tradeLists(input.holdings).spares), get };
    const matches = input.others.filter((o) => {
      const m = tradeMatch(o, me);
      return m.forYou.length > 0 || m.fromYou.length > 0;
    }).length;
    out.set("matchmaker", { earned: matches >= TUNING.tradeMatches, have: matches, need: TUNING.tradeMatches });
  } else {
    out.set("matchmaker", { earned: false });
  }

  // Special
  const joined = new Date(input.profile.createdAt);
  out.set("founding", { earned: joined < new Date(`${TUNING.foundingBefore}T00:00:00`) });
  out.set("one_year", { earned: now.getTime() - joined.getTime() >= 365 * 86_400_000 });
  return out;
}
