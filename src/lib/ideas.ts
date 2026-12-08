import type { CatalogShard, DropTypeCode, RarityCode } from "./catalog";
import { supabase } from "./supabase";

/** One row of the set_idea_cards view. */
export type IdeaCard = {
  id: number;
  title: string;
  theme: string | null;
  status: "draft" | "published";
  hidden: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  drop_type_code: DropTypeCode;
  drop_type: string;
  author_username: string | null;
  is_mine: boolean;
  like_count: number;
  liked_by_me: boolean;
  /** Who the idea is from: one licensed brand or one artist. */
  maker_kind: MakerKind | null;
  maker_name: string | null;
};

/** A Displate design pasted into an idea (cached in design_refs). */
export type DesignRef = {
  id: number;
  displate_id: number;
  name: string;
  artist_name: string | null;
  artist_nick: string | null;
  image_url: string;
  /** Displate brand of a licensed design (displate.com/licensed/<slug>). */
  brand_slug: string | null;
  brand_name: string | null;
};

/** What fills a slot: a catalog shard or a Displate design. */
export type SlotArt = { kind: "shard"; shard: CatalogShard } | { kind: "design"; design: DesignRef };

/** A slot's finish; "all" = a Limited Drop design, made in every finish. */
export type SlotRarity = RarityCode | "all";

/** Drop types an idea can take, in catalog order. */
export const IDEA_DROP_TYPES: { code: DropTypeCode; name: string; shape: string }[] = [
  { code: "SD", name: "Secret Drop", shape: "6 designs · 3 Common, 2 Rare, 1 Ultra-Rare" },
  { code: "LD", name: "Limited Drop", shape: "6 designs, each in Common, Rare and Ultra-Rare" },
  { code: "AD", name: "Artist Drop", shape: "6 designs, all Rare" },
  { code: "EE", name: "Event Exclusive", shape: "5 designs, all Common" },
];

/** The finish of each slot, in order. Matches the real drop structures. */
export function slotRarities(code: DropTypeCode): SlotRarity[] {
  switch (code) {
    case "SD":
      return ["C", "C", "C", "R", "R", "U"];
    case "LD":
      return ["all", "all", "all", "all", "all", "all"];
    case "EE":
      return ["C", "C", "C", "C", "C"];
    default:
      return ["R", "R", "R", "R", "R", "R"];
  }
}

export const SLOT_RARITY_LABEL: Record<SlotRarity, string> = {
  C: "Common",
  R: "Rare",
  U: "Ultra-Rare",
  all: "C · R · U",
};

export function artName(art: SlotArt) {
  return art.kind === "shard" ? art.shard.display_name : art.design.name;
}

export function artImage(art: SlotArt) {
  return art.kind === "shard" ? art.shard.image_url : art.design.image_url;
}

/** Who made the art: the brand for licensed art, otherwise the artist. */
export function artCredit(art: SlotArt) {
  return art.kind === "shard"
    ? art.shard.artist ?? art.shard.creator
    : art.design.brand_name ?? art.design.artist_name ?? art.design.artist_nick ?? "Displate artist";
}

export type MakerKind = "brand" | "artist";

/** A catalog creator, for working out who a slot is from. */
export type CreatorInfo = {
  id: number;
  name: string;
  code: string;
  kind: "licensed" | "artist";
  displate_url: string | null;
  displate_brand_slug: string | null;
};

/** One licensed brand or one artist; ideas may use only one. */
export type Maker = { kind: MakerKind; key: string; name: string };

/** Artist Drops are by independent artists; every other drop is one brand. */
export function ideaMakerKind(code: DropTypeCode): MakerKind {
  return code === "AD" ? "artist" : "brand";
}

function artistNick(url: string | null) {
  return url?.match(/\/artist\/([^/?#]+)/)?.[1]?.toLowerCase() ?? null;
}

/**
 * Who a slot's art is from. Mirrors public.slot_maker in the database, which
 * enforces the same rule: catalog brands are matched to Displate brands by
 * creators.displate_brand_slug, artists by their Displate account.
 */
export function makerOf(art: SlotArt, creators: Map<number, CreatorInfo>): Maker | null {
  if (art.kind === "shard") {
    const c = creators.get(art.shard.creator_id);
    if (!c) return null;
    return c.kind === "artist"
      ? { kind: "artist", key: artistNick(c.displate_url) ?? `catalog-${c.code.toLowerCase()}`, name: c.name }
      : { kind: "brand", key: c.displate_brand_slug ?? `catalog-${c.code.toLowerCase()}`, name: c.name };
  }
  const d = art.design;
  const key = d.brand_slug ?? d.artist_nick?.toLowerCase() ?? null;
  if (!key) return null;
  const kind: MakerKind = d.brand_slug ? "brand" : "artist";
  const known = [...creators.values()].find((c) =>
    kind === "brand" ? c.displate_brand_slug === key : artistNick(c.displate_url) === key,
  );
  return {
    kind,
    key,
    name: known?.name ?? d.brand_name ?? d.artist_name ?? d.artist_nick ?? "Unknown",
  };
}

export async function loadCreators(): Promise<Map<number, CreatorInfo>> {
  const { data, error } = await supabase
    .from("creators")
    .select("id, name, code, kind, displate_url, displate_brand_slug")
    .returns<CreatorInfo[]>();
  if (error) throw error;
  return new Map((data ?? []).map((c) => [c.id, c]));
}

export function artLink(art: SlotArt) {
  return art.kind === "shard"
    ? `/sets/${art.shard.set_slug}/#${art.shard.item_code}`
    : `https://displate.com/displate/${art.design.displate_id}`;
}

export function artistLink(art: SlotArt) {
  return art.kind === "design" && art.design.artist_nick
    ? `https://displate.com/artist/${art.design.artist_nick}`
    : null;
}

type SlotRow = {
  idea_id: number;
  position: number;
  shard_id: number | null;
  design_refs: DesignRef | null;
};

const SLOT_SELECT =
  "idea_id, position, shard_id, design_refs (id, displate_id, name, artist_name, artist_nick, image_url, brand_slug, brand_name)";

/** Slots of the given ideas: idea id -> position -> art. */
export async function loadSlots(
  ideaIds: number[],
  shardsById: Map<number, CatalogShard>,
): Promise<Map<number, Map<number, SlotArt>>> {
  const out = new Map<number, Map<number, SlotArt>>();
  if (!ideaIds.length) return out;
  const { data, error } = await supabase
    .from("set_idea_slots")
    .select(SLOT_SELECT)
    .in("idea_id", ideaIds)
    .returns<SlotRow[]>();
  if (error) throw error;
  for (const row of data ?? []) {
    let art: SlotArt | null = null;
    if (row.shard_id != null) {
      const shard = shardsById.get(row.shard_id);
      if (shard) art = { kind: "shard", shard };
    } else if (row.design_refs) {
      art = { kind: "design", design: row.design_refs };
    }
    if (!art) continue;
    if (!out.has(row.idea_id)) out.set(row.idea_id, new Map());
    out.get(row.idea_id)!.set(row.position, art);
  }
  return out;
}

export async function loadIdeaCards(): Promise<IdeaCard[]> {
  const { data, error } = await supabase
    .from("set_idea_cards")
    .select("*")
    .order("published_at", { ascending: false, nullsFirst: true })
    .limit(500)
    .returns<IdeaCard[]>();
  if (error) throw error;
  return data ?? [];
}

export async function loadIdeaCard(id: number): Promise<IdeaCard | null> {
  const { data, error } = await supabase
    .from("set_idea_cards")
    .select("*")
    .eq("id", id)
    .maybeSingle<IdeaCard>();
  if (error) throw error;
  return data;
}

/** drop type code -> id, for saving ideas. */
export async function loadDropTypeIds(): Promise<Map<string, number>> {
  const { data, error } = await supabase.from("drop_types").select("id, code");
  if (error) throw error;
  return new Map((data ?? []).map((d: { id: number; code: string }) => [d.code, d.id]));
}

/** Look up a pasted Displate link (the displate-preview edge function). */
export async function resolveDisplateLink(url: string): Promise<{ design?: DesignRef; error?: string }> {
  const { data, error } = await supabase.functions.invoke<{ design?: DesignRef; error?: string }>(
    "displate-preview",
    { body: { url } },
  );
  if (data?.design) return { design: data.design };
  if (data?.error) return { error: data.error };
  if (error) {
    // Errors from the function come back as a Response in error.context.
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) return { error: body.error };
    } catch {
      /* fall through */
    }
    return { error: "Couldn't look up that link. Try again in a moment." };
  }
  return { error: "Couldn't look up that link." };
}

/**
 * Designs other people already added, by name or artist. With a maker (the
 * idea's brand or artist), only theirs, and all of them when `q` is empty.
 */
export async function searchDesigns(
  q: string,
  maker?: { kind: MakerKind; key: string } | null,
): Promise<DesignRef[]> {
  const term = q.trim().replace(/[%_,()]/g, " ");
  if (term.length < 2 && !maker) return [];
  let query = supabase
    .from("design_refs")
    .select("id, displate_id, name, artist_name, artist_nick, image_url, brand_slug, brand_name");
  if (maker?.kind === "brand") query = query.eq("brand_slug", maker.key);
  if (maker?.kind === "artist") {
    // Case-insensitive match on the account name; escape ilike's wildcards.
    query = query.is("brand_slug", null).ilike("artist_nick", maker.key.replace(/[\\%_]/g, (c) => `\\${c}`));
  }
  if (term.length >= 2) query = query.or(`name.ilike.%${term}%,artist_name.ilike.%${term}%`);
  const { data, error } = await query.order("name").limit(48);
  if (error) throw error;
  return (data ?? []) as DesignRef[];
}

/** Every filled slot, rarest first (then by slot), for the stacked preview. */
export function stackArts(slots: Map<number, SlotArt> | undefined, code: DropTypeCode): { art: SlotArt; rarity: SlotRarity }[] {
  if (!slots) return [];
  const rarities = slotRarities(code);
  const order: Record<SlotRarity, number> = { U: 0, all: 0, R: 1, C: 2 };
  return [...slots.entries()]
    .filter(([p]) => p <= rarities.length)
    .map(([p, art]) => ({ art, rarity: rarities[p - 1], p }))
    .sort((a, b) => order[a.rarity] - order[b.rarity] || a.p - b.p)
    .map(({ art, rarity }) => ({ art, rarity }));
}

/** Pick up to three arts for a fan: the rarest slot in the middle. */
export function fanArts(slots: Map<number, SlotArt> | undefined, code: DropTypeCode): { art: SlotArt; rarity: SlotRarity }[] {
  if (!slots) return [];
  const rarities = slotRarities(code);
  const order: Record<SlotRarity, number> = { U: 0, all: 0, R: 1, C: 2 };
  const filled = [...slots.entries()]
    .filter(([p]) => p <= rarities.length)
    .map(([p, art]) => ({ art, rarity: rarities[p - 1], p }))
    .sort((a, b) => order[a.rarity] - order[b.rarity] || a.p - b.p)
    .slice(0, 3);
  if (filled.length === 3) return [filled[1], filled[0], filled[2]];
  return filled;
}

export function timeAgo(iso: string | null) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  const units: [number, string][] = [
    [60 * 60 * 24 * 365, "year"],
    [60 * 60 * 24 * 30, "month"],
    [60 * 60 * 24 * 7, "week"],
    [60 * 60 * 24, "day"],
    [60 * 60, "hour"],
    [60, "minute"],
  ];
  for (const [size, name] of units) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${n} ${name}${n > 1 ? "s" : ""} ago`;
  }
  return "just now";
}
