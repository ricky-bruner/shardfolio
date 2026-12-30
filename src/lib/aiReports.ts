import type { DesignRef } from "./ideas";
import { supabase } from "./supabase";

/** What a public label says. Facts with a source, never a verdict. */
export const LABEL_TEXT: Record<AiBasis, string> = {
  artist_says_ai: "Artist says AI was used",
  artist_says_no_ai: "Artist says no AI was used",
  marker: "A tool reported an AI marker in the image",
};

export type ImageFrom = "displate" | "artist" | "other";
/** Everything about a marker check, shown in full with its label. */
export type AiFinding = {
  /** Named only when the tool isn't one of ours. */
  tool_name?: string;
  /** Exactly what the tool reported. */
  result: string;
  image_from: ImageFrom;
  width: number;
  height: number;
  /** YYYY-MM-DD */
  checked_on: string;
};
export const IMAGE_FROM: Record<ImageFrom, string> = {
  displate: "The design’s page on Displate",
  artist: "The artist’s own site or account",
  other: "Somewhere else",
};
/** Pixels on the longer side; the database refuses smaller. */
export const MIN_IMAGE = 1000;

export type AiLabel = {
  id: number;
  basis: AiBasis;
  tool: AiTool | null;
  source_url: string;
  summary: string;
  reply: string | null;
  checked_at: string;
  finding: AiFinding | null;
};

/** The design number in a Displate link (a Limited Edition's too), or null when it isn't one. */
export function displateIdFrom(link: string): number | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?displate\.com\/(?:limited-edition\/)?displate\/(\d{1,12})(?:[/?#].*)?$/i.exec(link.trim());
  return m ? Number(m[1]) : null;
}

/** Labels showing for a design. */
export async function loadAiLabels(displateId: number): Promise<AiLabel[]> {
  const { data, error } = await supabase.rpc("ai_labels_for", { p_displate: displateId });
  if (error) throw new Error(error.message);
  return data as AiLabel[];
}

export type AiUse = "none" | "some" | "yes";
/** What an approved artist says about one design, or (about_design false) about all their work. */
export type AiStatement = {
  about_design: boolean;
  uses_ai: AiUse;
  note: string | null;
  artist_nick: string;
  updated_at: string;
};
export type MyAiStatement = {
  /** Null for the one about all your work. */
  displate_id: number | null;
  design_name: string | null;
  uses_ai: AiUse;
  note: string | null;
  hidden: boolean;
  updated_at: string;
};
export type AdminAiStatement = MyAiStatement & {
  id: number;
  user_id: string;
  username: string | null;
  artist_nick: string;
  /** False when their artist page is no longer approved, or they're suspended. */
  stands: boolean;
};

export const MAX_AI_NOTE = 300;

/** The statement in words. */
export function statementText(aboutDesign: boolean, use: AiUse): string {
  if (aboutDesign) return use === "none" ? "Artist says no AI was used" : "Artist says AI was used";
  if (use === "none") return "Artist says they don’t use AI in any of their work";
  if (use === "some") return "Artist says they use AI in some of their work";
  return "Artist says they use AI in all of their work";
}

export async function loadAiStatement(displateId: number): Promise<AiStatement | null> {
  const { data, error } = await supabase.rpc("ai_statement_for", { p_displate: displateId });
  if (error) throw new Error(error.message);
  return (data as AiStatement[])[0] ?? null;
}

export async function loadMyAiStatements(): Promise<MyAiStatement[]> {
  const { data, error } = await supabase.rpc("my_ai_statements");
  return error ? [] : (data as MyAiStatement[]);
}

/** Say how your own work was made. No design: all of it. No answer: take it back. */
export async function saveAiStatement(displateId: number | null, use: AiUse | null, note: string): Promise<string | null> {
  const { error } = await supabase.rpc("save_ai_statement", { p_displate: displateId, p_uses: use, p_note: note.trim() || null });
  if (!error) return null;
  return error.code === "P0001" ? `${error.message}.` : "Couldn’t save that. Try again in a moment.";
}

export async function loadAdminAiStatements(): Promise<AdminAiStatement[]> {
  const { data, error } = await supabase.rpc("admin_ai_statements");
  if (error) throw new Error(error.message);
  return data as AdminAiStatement[];
}

export async function hideAiStatement(id: number, hide: boolean, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_hide_ai_statement", { p_statement: id, p_hide: hide, why });
  return error?.message ?? null;
}

/**
 * A design Shardfolio already knows, without asking Displate. Works signed
 * out. An edition nobody has looked up yet comes back with id 0.
 */
export async function knownDesign(displateId: number): Promise<DesignRef | null> {
  const { data } = await supabase
    .from("design_refs")
    .select("id, displate_id, name, artist_name, artist_nick, image_url, brand_slug, brand_name")
    .eq("displate_id", displateId)
    .maybeSingle<DesignRef>();
  if (data) return data;
  const { data: e } = await supabase
    .from("editions")
    .select("title, display_name, maker_name, maker_nick, licensed, image_url")
    .eq("displate_id", displateId)
    .maybeSingle<{
      title: string;
      display_name: string | null;
      maker_name: string;
      maker_nick: string | null;
      licensed: boolean;
      image_url: string | null;
    }>();
  if (!e) return null;
  return {
    id: 0,
    displate_id: displateId,
    name: e.display_name ?? e.title,
    artist_name: e.licensed ? null : e.maker_name,
    artist_nick: e.licensed ? null : e.maker_nick,
    image_url: e.image_url ?? "",
    brand_slug: null,
    brand_name: e.licensed ? e.maker_name : null,
  };
}

/** The design behind a Limited Edition, made the first time it's looked up. Null for anything else. Signed in only. */
export async function editionDesign(displateId: number): Promise<DesignRef | null> {
  const { data, error } = await supabase.rpc("ai_edition_design", { p_edition: displateId });
  return error ? null : ((data as DesignRef[])[0] ?? null);
}

export type AnswerKind = "dispute" | "reply";
export type AnswerRole = "artist" | "representative" | "other";
export type AnswerDraft = { kind: AnswerKind; role: AnswerRole; contact: string; message: string; link: string };

/** Answers a label, signed in or not. "hidden" when it's now off the site while it's checked. */
export async function answerAiLabel(id: number, d: AnswerDraft): Promise<{ result: "hidden" | "waiting" } | { error: string }> {
  const { data, error } = await supabase.rpc("answer_ai_label", {
    p_label: id,
    p_kind: d.kind,
    p_role: d.role,
    p_contact: d.contact.trim(),
    p_message: d.message,
    p_link: d.link.trim() || null,
  });
  if (error) return { error: error.code === "P0001" ? `${error.message}.` : "Couldn’t send that. Try again in a moment." };
  return { result: data as "hidden" | "waiting" };
}

/**
 * AI art reports: something checkable about how a Displate design was made.
 * Reports go to admins only. Nothing here is a verdict, and nothing is public.
 */
export type AiBasis = "artist_says_ai" | "artist_says_no_ai" | "marker";
export type AiTool = "openai_verify" | "google_synthid" | "content_credentials" | "other";
export type AiDecision = "sourced" | "not_enough";

export const AI_BASES: { value: AiBasis; label: string; hint: string }[] = [
  { value: "artist_says_ai", label: "The artist says AI was used", hint: "Their own public statement about this design" },
  { value: "artist_says_no_ai", label: "The artist says no AI was used", hint: "Their own public statement about this design" },
  { value: "marker", label: "A tool found an AI marker in the image", hint: "A watermark or label an AI service leaves in its images" },
];

export const AI_TOOLS: { value: AiTool; label: string }[] = [
  { value: "openai_verify", label: "OpenAI’s image checker" },
  { value: "google_synthid", label: "Google SynthID Detector" },
  { value: "content_credentials", label: "Content Credentials (C2PA)" },
  { value: "other", label: "Another tool" },
];

export const basisLabel = (b: AiBasis) => AI_BASES.find((x) => x.value === b)?.label ?? b;
export const toolLabel = (t: AiTool | null) => AI_TOOLS.find((x) => x.value === t)?.label ?? null;

export const MAX_AI_DETAILS = 1000;

export type AiReportDraft = {
  design_ref_id: number;
  basis: AiBasis;
  source_url: string;
  tool: AiTool | null;
  details: string;
  /** Markers only. */
  finding: AiFinding | null;
};

/** Sends a report; resolves to an error message, or null when it worked. */
export async function sendAiReport(d: AiReportDraft): Promise<string | null> {
  const { error } = await supabase.rpc("report_ai_art", {
    design: d.design_ref_id,
    p_basis: d.basis,
    p_source: d.source_url.trim() || null,
    p_tool: d.basis === "marker" ? d.tool : null,
    p_details: d.details,
    p_finding: d.basis === "marker" ? d.finding : null,
  });
  if (!error) return null;
  // P0001 is a message the database wrote for people (limits, what's missing).
  return error.code === "P0001" ? `${error.message}.` : "Couldn’t send your report. Try again in a moment.";
}

export type MyAiReport = {
  id: number;
  displate_id: number;
  design_name: string;
  basis: AiBasis;
  decision: AiDecision | null;
  created_at: string;
};

export async function loadMyAiReports(): Promise<MyAiReport[]> {
  const { data, error } = await supabase.rpc("my_ai_reports");
  return error ? [] : (data as MyAiReport[]);
}

// --- Admin -------------------------------------------------------------------

export type AiReport = {
  id: number;
  basis: AiBasis;
  source_url: string | null;
  tool: AiTool | null;
  details: string;
  finding: AiFinding | null;
  decision: AiDecision | null;
  decision_note: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  reporter_id: string | null;
  reporter: string | null;
  created_at: string;
};

export type ReportedDesign = {
  design_ref_id: number;
  displate_id: number;
  design_name: string;
  artist_name: string | null;
  artist_nick: string | null;
  brand_name: string | null;
  image_url: string;
  waiting: number;
  reports: AiReport[];
};

export async function loadAiReports(includeReviewed: boolean): Promise<ReportedDesign[]> {
  const { data, error } = await supabase.rpc("admin_ai_reports", { include_reviewed: includeReviewed });
  if (error) throw new Error(error.message);
  return data as ReportedDesign[];
}

export async function reviewAiReport(id: number, decision: AiDecision, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_review_ai_report", { report: id, verdict: decision, why });
  return error?.message ?? null;
}

export type AdminAiLabel = AiLabel & {
  report_id: number;
  displate_id: number;
  design_name: string;
  artist: string | null;
  image_url: string;
  status: "live" | "paused";
  answers: {
    id: number;
    kind: AnswerKind;
    role: AnswerRole;
    contact: string | null;
    message: string;
    link: string | null;
    created_at: string;
  }[];
  /** Whether visitors can see any labels at all yet. */
  is_open: boolean;
};

export async function loadAdminAiLabels(): Promise<AdminAiLabel[]> {
  const { data, error } = await supabase.rpc("admin_ai_labels");
  if (error) throw new Error(error.message);
  return data as AdminAiLabel[];
}

export async function saveAiLabel(
  reportId: number,
  source: string,
  summary: string,
  finding: AiFinding | null,
): Promise<string | null> {
  const { error } = await supabase.rpc("admin_save_ai_label", {
    p_report: reportId,
    p_source: source,
    p_summary: summary,
    p_finding: finding,
  });
  return error?.message ?? null;
}

export async function withdrawAiLabel(id: number, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_withdraw_ai_label", { p_label: id, why });
  return error?.message ?? null;
}

export async function settleAiAnswer(id: number, keep: boolean, showReply: boolean, why: string): Promise<string | null> {
  const { error } = await supabase.rpc("admin_settle_ai_answer", { p_answer: id, p_keep: keep, p_show_reply: showReply, why });
  return error?.message ?? null;
}
