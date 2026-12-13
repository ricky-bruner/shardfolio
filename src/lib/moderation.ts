import { supabase } from "./supabase";

// Admin moderation: what the Terms and Privacy Policy promise. Every call goes
// through an admin_* database function, which checks the caller is an admin
// and writes the moderation log.

export type CollectorRow = {
  id: string;
  username: string | null;
  display_name: string | null;
  email: string | null;
  role: "user" | "admin";
  is_public: boolean;
  suspended_at: string | null;
  created_at: string;
  last_sign_in_at: string | null;
};

export type LogEntry = {
  id: number;
  action: "note" | "warning" | "suspend" | "unsuspend" | "delete_account" | "remove" | "export" | "dismiss_reports";
  reason: string | null;
  details: Record<string, unknown>;
  created_at: string;
  admin: string | null;
};

export type CollectorDetail = {
  profile: {
    id: string;
    username: string | null;
    display_name: string | null;
    bio: string | null;
    avatar_url: string | null;
    role: "user" | "admin";
    is_public: boolean;
    ships_from: string | null;
    created_at: string;
    email: string | null;
    last_sign_in_at: string | null;
    suspended_at: string | null;
    was_public: boolean | null;
  };
  counts: { shards: number; copies: number; misprints: number; reports_made: number };
  offers: {
    shard_id: number;
    item_code: string;
    name: string;
    offer: "trade" | "sale" | "either";
    copies: number;
    asking_price: number | null;
    listing_url: string | null;
  }[];
  set_offers: {
    id: number;
    set: string;
    rarity: string | null;
    offer: "trade" | "sale" | "either";
    quantity: number;
    price: number | null;
  }[];
  contacts: Partial<Record<"ebay" | "mercari" | "reddit" | "discord" | "instagram" | "note", string | null>> | null;
  sales: {
    id: number;
    item_code: string;
    name: string;
    price: number;
    quantity: number;
    sold_on: string;
    venue: string;
    listing_url: string | null;
    hidden: boolean;
    created_at: string;
  }[];
  ideas: { id: number; title: string; status: string; hidden: boolean; published_at: string | null; reports: number }[];
  log: LogEntry[];
};

/** What admin_remove can take away. */
export type RemoveKind =
  | "username"
  | "display_name"
  | "bio"
  | "avatar_url"
  | "contacts"
  | "offer"
  | "set_offer"
  | "sale"
  | "idea";

export type IdeaReport = {
  idea_id: number;
  title: string;
  status: string;
  hidden: boolean;
  author_id: string;
  author_username: string | null;
  reports: { reason: string; reporter: string | null; created_at: string }[];
  last_reported_at: string;
};

export type RecentSale = {
  id: number;
  shard_id: number;
  item_code: string;
  name: string;
  price: number;
  quantity: number;
  sold_on: string;
  venue: string;
  listing_url: string | null;
  hidden: boolean;
  created_at: string;
  reporter_id: string;
  reporter_username: string | null;
  reporter_suspended: boolean;
  /** Median of the shard's other visible reports, or null if it has none. */
  typical: number | null;
  others: number;
};

const fail = (e: { message: string } | null) => (e ? e.message : null);

export async function findCollectors(q: string): Promise<CollectorRow[]> {
  const { data, error } = await supabase.rpc("admin_find_collectors", { q });
  if (error) throw new Error(error.message);
  return data as CollectorRow[];
}

export async function loadCollector(id: string): Promise<CollectorDetail> {
  const { data, error } = await supabase.rpc("admin_collector", { target: id });
  if (error) throw new Error(error.message);
  return data as CollectorDetail;
}

export async function setSuspended(id: string, suspend: boolean, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_set_suspended", { target: id, suspend, why });
  return fail(error);
}

export async function removeContent(id: string, kind: RemoveKind, item: number | null, why: string) {
  const { error } = await supabase.rpc("admin_remove", { target: id, kind, item, why });
  return fail(error);
}

export async function addNote(id: string, kind: "note" | "warning", body: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_add_note", { target: id, kind, body });
  return fail(error);
}

export async function deleteCollector(id: string, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_delete_collector", { target: id, why });
  return fail(error);
}

/** Download a collector's data as a JSON file, for a privacy request. */
export async function exportCollector(id: string, username: string | null): Promise<string | null> {
  const { data, error } = await supabase.rpc("admin_export_collector", { target: id });
  if (error) return error.message;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `shardfolio-data-${username ?? id.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return null;
}

export async function loadIdeaReports(): Promise<IdeaReport[]> {
  const { data, error } = await supabase.rpc("admin_idea_reports");
  if (error) throw new Error(error.message);
  return data as IdeaReport[];
}

export async function dismissIdeaReports(ideaId: number, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_dismiss_idea_reports", { idea: ideaId, why });
  return fail(error);
}

export async function loadRecentSales(days: number): Promise<RecentSale[]> {
  const { data, error } = await supabase.rpc("admin_recent_sales", { within_days: days });
  if (error) throw new Error(error.message);
  return (data as RecentSale[]).map((s) => ({
    ...s,
    price: Number(s.price),
    typical: s.typical == null ? null : Number(s.typical),
  }));
}

/** A price at least twice, or at most half, the shard's usual. */
export function isOutlier(s: RecentSale): boolean {
  if (s.typical == null || s.others < 2) return false;
  const ratio = s.price / s.typical;
  return ratio >= 2 || ratio <= 0.5;
}

export const ACTION_LABEL: Record<LogEntry["action"], string> = {
  note: "Note",
  warning: "Warning",
  suspend: "Suspended",
  unsuspend: "Unsuspended",
  delete_account: "Account deleted",
  remove: "Removed",
  export: "Data exported",
  dismiss_reports: "Reports dismissed",
};

export function shortDate(iso: string | null): string {
  if (!iso) return "—";
  // A bare date (yyyy-mm-dd) is a calendar day, not midnight UTC.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
