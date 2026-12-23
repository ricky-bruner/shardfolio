import type { SharedCopy } from "./myEditions";
import { supabase } from "./supabase";

/** One row of `edition_offers`: a copy a public collector has for trade or sale. */
export type EditionOffer = SharedCopy & {
  offer: NonNullable<SharedCopy["offer"]>;
  username: string;
  display_name: string | null;
  ships_from: string | null;
  updated_at: string;
  is_mine: boolean;
};

/**
 * Copies on offer, newest first: every one, or one edition's. Null before the
 * offers migration has run.
 */
export async function loadEditionOffers(editionId?: number): Promise<EditionOffer[] | null> {
  let query = supabase
    .from("edition_offers")
    .select(
      "id, displate_id, copy_no, condition, has_box, has_certificate, offer, asking_price, listing_url, " +
        "updated_at, username, display_name, ships_from, is_mine",
    )
    .order("updated_at", { ascending: false })
    .range(0, 1999);
  if (editionId !== undefined) query = query.eq("displate_id", editionId);
  const { data, error } = await query.returns<EditionOffer[]>();
  if (error?.code === "PGRST205") return null;
  if (error) throw new Error(error.message);
  return (data ?? []).map((o) => ({ ...o, asking_price: o.asking_price == null ? null : Number(o.asking_price) }));
}

/** Cheapest first; offers without a price (trades, "make an offer") go last. */
export const byPrice = (a: Pick<SharedCopy, "asking_price">, b: Pick<SharedCopy, "asking_price">) =>
  (a.asking_price ?? Infinity) - (b.asking_price ?? Infinity) || 0;
