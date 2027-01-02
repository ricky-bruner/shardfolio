import { AI_RECORDS_OPEN, CONTACT_EMAIL } from "./site";
import { supabase } from "./supabase";
import { makeZip, toCsv, type ZipFile } from "./zip";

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
  action: "note" | "warning" | "suspend" | "unsuspend" | "delete_account" | "remove" | "export" | "dismiss_reports" | "award" | "revoke_award" | "add_logger" | "remove_logger" | "warn_contacts" | "give_seal" | "remove_seal" | "allow_seal";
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
  /** `editions` and `edition_offers` are missing before their migration. */
  counts: { shards: number; copies: number; editions?: number; misprints: number; reports_made: number };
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
  edition_offers?: {
    id: number;
    displate_id: number;
    name: string;
    /** Only if they show it. */
    copy_no: number | null;
    offer: "trade" | "sale" | "either";
    asking_price: number | null;
    listing_url: string | null;
  }[];
  edition_sales?: {
    id: number;
    displate_id: number;
    name: string;
    price: number;
    sold_on: string;
    venue: string;
    listing_url: string | null;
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
  | "edition_offer"
  | "sale"
  | "edition_sale"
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

/** A shard's or a Limited Edition's sale report. */
export type RecentSale = {
  kind: "sale" | "edition_sale";
  id: number;
  /** "LE" for a Limited Edition. */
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

/** The sections of an export, in the order the README lists them. Objects
 *  (one record) become field/value CSVs; lists become one row per item. */
const EXPORT_SECTIONS: { key: string; file: string; what: string }[] = [
  { key: "account", file: "account.csv", what: "Your sign-in email and when the account was made and last used." },
  { key: "profile", file: "profile.csv", what: "Your username, display name, bio, privacy setting, and how your card and page look." },
  { key: "collection", file: "collection.csv", what: "Every shard in your collection: copies owned, wishlist, favorites and offers." },
  { key: "notes", file: "notes.csv", what: "Private notes you wrote on shards." },
  { key: "misprints", file: "misprints.csv", what: "Misprints you own." },
  { key: "limited_editions", file: "limited_editions.csv", what: "Each Limited Edition copy you own: number, condition, what you paid and any offer." },
  { key: "edition_wishlist", file: "edition_wishlist.csv", what: "Limited Editions on your wishlist." },
  { key: "set_offers", file: "set_offers.csv", what: "Whole sets you offered for trade or sale." },
  { key: "contacts", file: "contacts.csv", what: "Contact handles and the contact note you added." },
  { key: "sale_reports", file: "sale_reports.csv", what: "Shard sales you reported." },
  { key: "edition_sale_reports", file: "edition_sale_reports.csv", what: "Limited Edition sales you reported." },
  { key: "sales_logger", file: "sales_logger.csv", what: "Since when you've been a sales logger, if you are one." },
  { key: "set_ideas", file: "set_ideas.csv", what: "Set ideas you made, with their slots." },
  { key: "ideas_liked", file: "ideas_liked.csv", what: "Set ideas you liked." },
  { key: "ideas_reported", file: "ideas_reported.csv", what: "Set ideas you reported, with your reasons." },
  { key: "achievements", file: "achievements.csv", what: "Achievements you've earned, and when." },
  { key: "following", file: "following.csv", what: "Collectors you follow, and when you followed them." },
  { key: "interest_sent", file: "interest_sent.csv", what: "Pings you sent about other collectors' offers, with the Discord username they carried." },
  { key: "interest_received", file: "interest_received.csv", what: "Pings other collectors sent about your offers, and how you answered." },
  { key: "interest_blocked", file: "interest_blocked.csv", what: "Collectors you blocked from pinging you." },
  { key: "collector_reports_made", file: "collector_reports_made.csv", what: "Reports you made about other collectors, and whether they were closed." },
  { key: "ai_reports_made", file: "ai_reports_made.csv", what: "Reports you sent about AI and Displate designs, and what was decided." },
  { key: "ai_statements", file: "ai_statements.csv", what: "What you said about AI and your own Displate designs." },
  { key: "interest_warnings", file: "interest_warnings.csv", what: "Warnings you got about suspended collectors you'd been in touch with." },
  { key: "guides_seen", file: "guides_seen.csv", what: "Which tips and guides you've dismissed, so they don't show again." },
  { key: "backing_plates", file: "backing_plates.csv", what: "Backing plate ideas you suggested, with their sets and shard layout." },
  { key: "plates_liked", file: "plates_liked.csv", what: "Backing plate ideas you liked." },
  { key: "plates_reported", file: "plates_reported.csv", what: "Backing plate ideas you reported, with your reasons." },
  { key: "artist_link", file: "artist_link.csv", what: "The Displate artist page you linked, and whether it was approved." },
  { key: "seal_statement", file: "ai_free_seal.csv", what: "Your statement that you don't use AI, for the AI Free seal." },
  { key: "notices", file: "notices.csv", what: "Notices shown to you in the bell (removed plates, artist page reviews)." },
  { key: "activity", file: "activity.csv", what: "Collection milestones (shards added, sets completed) used for Community." },
  { key: "listing_wording", file: "listing_wording.csv", what: "Wording you saved in the eBay listing helper." },
];

type ExportData = Record<string, unknown> & { exported_at: string };

/** The export as a ZIP: data.json (everything), one CSV per section that has
 *  data, and a README saying what each file is. */
export function exportFiles(data: ExportData, username: string | null): ZipFile[] {
  const files: ZipFile[] = [];
  const listed: string[] = [];
  const empty: string[] = [];
  for (const s of EXPORT_SECTIONS) {
    const v = data[s.key];
    let rows: Record<string, unknown>[] = [];
    if (Array.isArray(v)) rows = v as Record<string, unknown>[];
    else if (v && typeof v === "object")
      rows = Object.entries(v as Record<string, unknown>).map(([field, value]) => ({ field, value }));
    if (rows.length) {
      files.push({ name: s.file, text: toCsv(rows) });
      listed.push(`  ${s.file.padEnd(22)}${s.what}${Array.isArray(v) ? ` (${rows.length})` : ""}`);
    } else if (AI_RECORDS_OPEN || !s.key.startsWith("ai_")) {
      empty.push(s.file.replace(".csv", "").replace(/_/g, " "));
    }
  }
  const when = new Date(data.exported_at).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
  const readme = [
    "Your Shardfolio data",
    "====================",
    "",
    `Account: ${username ? `@${username}` : "(no username)"}`,
    `Exported: ${when} UTC`,
    "",
    "This is a copy of everything Shardfolio stores about your account, sent in",
    "answer to your request.",
    "",
    "  data.json             Everything, in one file (JSON, for programs).",
    ...listed,
    "",
    ...(empty.length ? [`Nothing stored for: ${empty.join(", ")}.`, ""] : []),
    "The CSV files open in any spreadsheet app (Excel, Numbers, Google Sheets).",
    "Shards are identified by their item code, such as CP-NF-C1-SD, and Limited",
    "Editions by their number on Displate. Times are in UTC.",
    "",
    "Not included: technical logs our providers keep for security (such as IP",
    "addresses and sign-in times at Supabase, and visit logs at GitHub Pages).",
    "See the Privacy Policy: https://shardfolio.com/privacy/",
    "",
    `Questions, corrections or deletion: ${CONTACT_EMAIL}`,
    "",
  ].join("\r\n");
  return [{ name: "README.txt", text: readme }, { name: "data.json", text: JSON.stringify(data, null, 2) }, ...files];
}

/** Download a collector's data as a ZIP, for a privacy request. Logged as an export. */
export async function exportCollector(id: string, username: string | null): Promise<string | null> {
  const { data, error } = await supabase.rpc("admin_export_collector", { target: id });
  if (error) return error.message;
  const blob = makeZip(exportFiles(data as ExportData, username));
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `shardfolio-data-${username ?? id.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}

export type ExportRecord = { id: number; user_id: string | null; username: string | null; created_at: string; admin: string | null };

/** Past exports, newest first: the record that a request was answered. */
export async function loadExportHistory(): Promise<ExportRecord[]> {
  const { data, error } = await supabase
    .from("moderation_actions")
    .select("id, user_id, username, created_at, admin:profiles!moderation_actions_admin_id_fkey(username)")
    .eq("action", "export")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data as unknown as (Omit<ExportRecord, "admin"> & { admin: { username: string | null } | null })[]).map((r) => ({
    ...r,
    admin: r.admin?.username ?? null,
  }));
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
  const [shards, editions] = await Promise.all([
    supabase.rpc("admin_recent_sales", { within_days: days }),
    supabase.rpc("admin_recent_edition_sales", { within_days: days }),
  ]);
  if (shards.error) throw new Error(shards.error.message);
  // PGRST202: the edition sales migration hasn't been run yet, so there are none.
  if (editions.error && editions.error.code !== "PGRST202") throw new Error(editions.error.message);
  return [
    ...(shards.data as RecentSale[]).map((s) => ({ ...s, kind: "sale" as const })),
    ...((editions.data ?? []) as RecentSale[]).map((s) => ({
      ...s,
      kind: "edition_sale" as const,
      item_code: "LE",
      quantity: 1,
      hidden: false,
    })),
  ]
    .map((s) => ({ ...s, price: Number(s.price), typical: s.typical == null ? null : Number(s.typical) }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** A price at least twice, or at most half, the usual for it. */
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
  dismiss_reports: "Reports closed",
  award: "Achievement awarded",
  revoke_award: "Award taken back",
  add_logger: "Made a sales logger",
  remove_logger: "No longer a sales logger",
  warn_contacts: "Ping contacts warned",
  give_seal: "AI Free seal given",
  remove_seal: "AI Free seal removed",
  allow_seal: "AI Free seal allowed again",
};

export function shortDate(iso: string | null): string {
  if (!iso) return "—";
  // A bare date (yyyy-mm-dd) is a calendar day, not midnight UTC.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// --- Awarded achievements ---------------------------------------------------------

export type Award = { code: string; earned_at: string; note: string | null };

/** The awarded achievements a collector has. */
export async function loadAwards(userId: string): Promise<Award[]> {
  const { data, error } = await supabase
    .from("collector_achievements")
    .select("code, earned_at, note")
    .eq("user_id", userId)
    .not("awarded_by", "is", null);
  if (error) throw new Error(error.message);
  return data as Award[];
}

export async function awardAchievement(id: string, code: string, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_award", { target: id, c: code, why });
  return fail(error);
}

export async function revokeAward(id: string, code: string, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_revoke_award", { target: id, c: code, why });
  return fail(error);
}

// --- Collector reports and warnings -----------------------------------------------

export type CollectorReport = {
  id: number;
  reason: string;
  details: string;
  reporter: string | null;
  reporter_id: string | null;
  created_at: string;
  closed_at: string | null;
  ping: {
    id: number;
    item: string | null;
    want: "trade" | "buy";
    status: string;
    created_at: string;
    /** The reporter sent the ping (otherwise the reported collector did). */
    from_reporter: boolean;
  } | null;
};

export type ReportedCollector = {
  reported_id: string;
  reported_username: string | null;
  suspended: boolean;
  open_reports: number;
  reports: CollectorReport[];
  last_reported_at: string;
};

export async function loadCollectorReports(includeClosed = false): Promise<ReportedCollector[]> {
  const { data, error } = await supabase.rpc("admin_collector_reports", { include_closed: includeClosed });
  if (error) {
    if (/does not exist|Could not find/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return data as ReportedCollector[];
}

export async function closeCollectorReports(id: string, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_close_collector_reports", { target: id, why });
  return fail(error);
}

/** How many collectors they exchanged pings with in 90 days, and how many were warned. */
export async function loadPingContacts(id: string): Promise<{ contacts: number; warned: number } | null> {
  const { data, error } = await supabase.rpc("admin_ping_contacts", { target: id });
  if (error) return null;
  const row = (data as { contacts: number; warned: number }[])[0];
  return row ?? { contacts: 0, warned: 0 };
}

export async function warnContacts(id: string, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_warn_contacts", { target: id, why });
  return fail(error);
}

// --- Backing plates ------------------------------------------------------------

export type PlateReport = {
  plate_id: number;
  design_name: string;
  image_url: string;
  hidden: boolean;
  author_id: string;
  author_username: string | null;
  reports: { reason: string; reporter: string | null; created_at: string }[];
  last_reported_at: string;
};

/** Reported backing plates (none before the backing plates migration). */
export async function loadPlateReports(): Promise<PlateReport[]> {
  const { data, error } = await supabase.rpc("admin_plate_reports");
  if (error) {
    if (error.code === "PGRST202") return [];
    throw new Error(error.message);
  }
  return data as PlateReport[];
}

export async function dismissPlateReports(plateId: number, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_dismiss_plate_reports", { plate: plateId, why });
  return fail(error);
}

/** Take a plate down (clearing its reports), or put it back. */
export async function setPlateHidden(plateId: number, hide: boolean, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_hide_plate", { plate: plateId, hide, why });
  return fail(error);
}

// ---- Plates of designs Displate removed (the daily link check)

export type RemovedPlate = {
  plate_id: number;
  removed_at: string;
  design_name: string;
  displate_id: number;
  image_url: string;
  author_id: string;
  author_username: string | null;
};
export type LinkCheckRun = {
  started_at: string;
  finished_at: string;
  checked: number | null;
  missing: number | null;
  removed: number | null;
  skipped: number | null;
  error: string | null;
};
export type LinkChecks = { removed: RemovedPlate[]; missing: number; runs: LinkCheckRun[] };

/** Removed plates and recent check runs; null before the migration. */
export async function loadLinkChecks(): Promise<LinkChecks | null> {
  const { data, error } = await supabase.rpc("admin_link_checks");
  if (error) {
    if (error.code === "PGRST202") return null;
    throw new Error(error.message);
  }
  return data as LinkChecks;
}

/** Put back a plate the check took down (and every plate of its design); its design isn't checked again. */
export async function restorePlate(plateId: number, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_restore_plate", { plate: plateId, why });
  return fail(error);
}
