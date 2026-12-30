import { supabase } from "./supabase";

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
};

/** Sends a report; resolves to an error message, or null when it worked. */
export async function sendAiReport(d: AiReportDraft): Promise<string | null> {
  const { error } = await supabase.rpc("report_ai_art", {
    design: d.design_ref_id,
    p_basis: d.basis,
    p_source: d.source_url.trim() || null,
    p_tool: d.basis === "marker" ? d.tool : null,
    p_details: d.details,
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
