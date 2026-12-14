import { supabase } from "./supabase";

/**
 * Where other collectors can reach you about trades and sales. Shardfolio
 * doesn't carry messages; these say where you already talk. Only signed-in
 * collectors can read them, and only while your collection is public.
 */
export type ContactKey = "ebay" | "mercari" | "reddit" | "discord" | "instagram";
export type Contacts = Record<ContactKey, string | null> & { note: string | null };

export const EMPTY_CONTACTS: Contacts = {
  ebay: null,
  mercari: null,
  reddit: null,
  discord: null,
  instagram: null,
  note: null,
};

type Field = {
  key: ContactKey;
  label: string;
  placeholder: string;
  hint: string;
  pattern: RegExp;
  /** Turn what people paste (a handle, @handle or profile link) into the handle. */
  clean: (raw: string) => string;
  /** A link to their profile, when the site has one. */
  href?: (v: string) => string;
  show: (v: string) => string;
};

const after = (re: RegExp) => (raw: string) => {
  const s = raw.trim();
  const m = s.match(re);
  return (m ? m[1] : s).replace(/^@/, "").replace(/\/+$/, "");
};

export const CONTACT_FIELDS: Field[] = [
  {
    key: "ebay",
    label: "eBay",
    placeholder: "username",
    hint: "Your eBay username, or a link to your eBay profile.",
    pattern: /^[A-Za-z0-9._-]{1,64}$/,
    clean: after(/ebay\.[a-z.]+\/(?:usr|str)\/([^/?#]+)/i),
    href: (v) => `https://www.ebay.com/usr/${encodeURIComponent(v)}`,
    show: (v) => v,
  },
  {
    key: "mercari",
    label: "Mercari",
    placeholder: "profile link or number",
    hint: "Paste your Mercari profile link (mercari.com/u/…).",
    pattern: /^[0-9]{3,15}$/,
    clean: after(/mercari\.com\/(?:[a-z]{2}\/)?u\/([0-9]+)/i),
    href: (v) => `https://www.mercari.com/u/${v}/`,
    show: (v) => `mercari.com/u/${v}`,
  },
  {
    key: "reddit",
    label: "Reddit",
    placeholder: "username",
    hint: "Without the u/.",
    pattern: /^[A-Za-z0-9_-]{3,20}$/,
    clean: (raw) => after(/reddit\.com\/(?:u|user)\/([^/?#]+)/i)(raw).replace(/^\/?u\//i, ""),
    href: (v) => `https://www.reddit.com/user/${v}/`,
    show: (v) => `u/${v}`,
  },
  {
    key: "discord",
    label: "Discord",
    placeholder: "username",
    hint: "Your Discord username (not your display name). Needed to ping collectors about their offers.",
    pattern: /^[a-z0-9_.]{2,32}$/,
    clean: (raw) => raw.trim().replace(/^@/, "").toLowerCase(),
    show: (v) => v,
  },
  {
    key: "instagram",
    label: "Instagram",
    placeholder: "username",
    hint: "Without the @.",
    pattern: /^[A-Za-z0-9._]{1,30}$/,
    clean: after(/instagram\.com\/([^/?#]+)/i),
    href: (v) => `https://www.instagram.com/${v}/`,
    show: (v) => `@${v}`,
  },
];

export const NOTE_MAX = 160;

export const hasContacts = (c: Contacts | null | undefined) =>
  !!c && (CONTACT_FIELDS.some((f) => c[f.key]) || !!c.note);

/**
 * Someone's contact handles: null if they have none (or you can't see them:
 * signed out, or their collection is private), undefined before the
 * migration has run.
 */
export async function loadContacts(userId: string): Promise<Contacts | null | undefined> {
  const { data, error } = await supabase
    .from("profile_contacts")
    .select("ebay, mercari, reddit, discord, instagram, note")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return undefined;
  return data ?? null;
}

/**
 * Save your contact handles; clearing them all removes the row. `exists`
 * says whether you already have a row. A new row leaves user_id to the
 * database (it fills in your id; the column can't be written).
 */
export async function saveContacts(userId: string, c: Contacts, exists: boolean): Promise<string | null> {
  const { error } = !hasContacts(c)
    ? await supabase.from("profile_contacts").delete().eq("user_id", userId)
    : exists
      ? await supabase.from("profile_contacts").update(c).eq("user_id", userId)
      : await supabase.from("profile_contacts").insert(c);
  if (!error) return null;
  return error.code === "23514"
    ? "One of those doesn't look like a valid handle."
    : "Couldn't save your contact details. Please try again.";
}
