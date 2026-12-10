import { RARITY_LABEL, unreleased, type CatalogShard, type RarityCode } from "./catalog";
import type { Offer } from "./collection";
import { supabase } from "./supabase";

/**
 * What a set offer covers: every released shard in a set, or for sets whose
 * designs come in several finishes (Limited Drops) one rarity's worth, since
 * that's how those sets are collected and sold.
 */
export type SetGroup = {
  key: string;
  setId: number;
  slug: string;
  name: string;
  /** "Neo Futures Collection", or "Edgerunners II · Common set". */
  label: string;
  creator: string;
  rarity: RarityCode | null;
  shards: CatalogShard[];
};

export const groupKey = (slug: string, rarity: RarityCode | null) => (rarity ? `${slug}:${rarity}` : slug);

/** Every set group in the catalog, keyed by groupKey, in catalog order. */
export function setGroups(catalog: CatalogShard[]): Map<string, SetGroup> {
  const bySet = new Map<string, CatalogShard[]>();
  for (const s of catalog) {
    if (unreleased(s)) continue;
    const list = bySet.get(s.set_slug) ?? [];
    list.push(s);
    bySet.set(s.set_slug, list);
  }
  const out = new Map<string, SetGroup>();
  for (const [slug, list] of bySet) {
    const multi = new Set(list.map((s) => s.design_id)).size < list.length;
    for (const s of list) {
      const rarity = multi ? s.rarity_code : null;
      const key = groupKey(slug, rarity);
      let g = out.get(key);
      if (!g) {
        g = {
          key,
          setId: s.set_id,
          slug,
          name: s.set_name,
          label: rarity ? `${s.set_name} · ${RARITY_LABEL[rarity]} set` : s.set_name,
          creator: s.creator,
          rarity,
          shards: [],
        };
        out.set(key, g);
      }
      g.shards.push(s);
    }
  }
  for (const g of out.values()) g.shards.sort((a, b) => a.design_no - b.design_no || a.rarity_sort - b.rarity_sort);
  return out;
}

export type SetOfferDraft = { offer: Offer; quantity: number; price: number | null };
export type MySetOffer = SetOfferDraft & { id: number; key: string };

export type PublicSetOffer = SetOfferDraft & {
  id: number;
  key: string;
  set_id: number;
  set_slug: string;
  rarity_code: RarityCode | null;
  username: string;
  display_name: string | null;
  ships_from: string | null;
  updated_at: string;
  is_mine: boolean;
};

const num = (v: unknown) => (v == null ? null : Number(v));

/** Your set offers, by group key; null before the set offers migration has run. */
export async function loadMySetOffers(userId: string): Promise<Map<string, MySetOffer> | null> {
  const { data, error } = await supabase
    .from("set_offers")
    .select("id, offer, quantity, price, sets(slug), rarities(code)")
    .eq("user_id", userId);
  if (error) return null;
  const out = new Map<string, MySetOffer>();
  for (const r of data ?? []) {
    const slug = (r.sets as unknown as { slug: string } | null)?.slug;
    const rarity = ((r.rarities as unknown as { code: RarityCode } | null)?.code ?? null) as RarityCode | null;
    if (!slug) continue;
    const key = groupKey(slug, rarity);
    out.set(key, { id: Number(r.id), key, offer: r.offer, quantity: Number(r.quantity), price: num(r.price) });
  }
  return out;
}

/**
 * Apply set offer changes: a draft offers (or re-offers) the group, null
 * withdraws it. Returns an error message, or null when everything saved.
 */
export async function saveSetOffers(
  groups: Map<string, SetGroup>,
  mine: Map<string, MySetOffer>,
  changes: Map<string, SetOfferDraft | null>,
): Promise<string | null> {
  if (changes.size === 0) return null;
  let rarityIds: Map<string, number> | null = null;
  for (const [key, draft] of changes) {
    const existing = mine.get(key);
    const g = groups.get(key);
    let error;
    if (!draft) {
      if (!existing) continue;
      ({ error } = await supabase.from("set_offers").delete().eq("id", existing.id));
    } else if (existing) {
      ({ error } = await supabase
        .from("set_offers")
        .update({ offer: draft.offer, quantity: draft.quantity, price: draft.price })
        .eq("id", existing.id));
    } else if (g) {
      if (g.rarity && !rarityIds) {
        const { data } = await supabase.from("rarities").select("id, code");
        rarityIds = new Map((data ?? []).map((r) => [r.code as string, Number(r.id)]));
      }
      ({ error } = await supabase.from("set_offers").insert({
        set_id: g.setId,
        rarity_id: g.rarity ? (rarityIds?.get(g.rarity) ?? null) : null,
        offer: draft.offer,
        quantity: draft.quantity,
        price: draft.price,
      }));
    }
    if (error) {
      return error.code === "23514" && /every shard/.test(error.message)
        ? `${g?.label ?? "A set"}: you need every shard in it to offer it as a set.`
        : "Couldn't save your set offers. Please try again.";
    }
  }
  return null;
}

/** Public set offers, cheapest first; optionally one set's or one collector's. */
export async function loadPublicSetOffers(
  filter: { setId?: number; username?: string } = {},
): Promise<PublicSetOffer[]> {
  let q = supabase
    .from("set_offers_public")
    .select(
      "id, set_id, set_slug, rarity_code, username, display_name, ships_from, offer, quantity, price, updated_at, is_mine",
    )
    .order("price", { ascending: true, nullsFirst: false })
    .order("updated_at", { ascending: false });
  if (filter.setId != null) q = q.eq("set_id", filter.setId);
  if (filter.username) q = q.eq("username", filter.username);
  const { data, error } = await q;
  // Before the set offers migration has run there's no view: nothing to list.
  if (error) return [];
  return (data ?? []).map((r) => ({
    ...r,
    id: Number(r.id),
    set_id: Number(r.set_id),
    key: groupKey(r.set_slug, r.rarity_code),
    quantity: Number(r.quantity),
    price: num(r.price),
  }));
}
