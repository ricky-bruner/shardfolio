// rebuild-site: start the site's deploy from the admin page, and report on
// recent deploys.
//
// The site is a static export, so catalog edits only show after a rebuild.
// This starts the "Deploy to GitHub Pages" workflow (deploy.yml, which
// allows workflow_dispatch) and lists its last few runs. Admins only.
//
// POST {"action": "status"}  -> { runs: [...] }
// POST {"action": "rebuild"} -> { started: true }
//
// Deploy: Supabase dashboard > Edge Functions > Deploy a new function > Via
// editor, name it "rebuild-site" and paste this file. Keep "Verify JWT" on.
// Secret (Edge Functions > Secrets): GITHUB_DEPLOY_TOKEN, a fine-grained
// GitHub token for the shardfolio repository only, with "Actions: Read and
// write" and nothing else. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are
// provided by Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";

const REPO = "ricky-bruner/shardfolio";
const WORKFLOW = "deploy.yml";
const BRANCH = "main";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function github(path: string, token: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "shardfolio-rebuild",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // Admins only.
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } };
  if (!who?.user) return reply({ error: "Sign in first." }, 401);
  const { data: me } = await db.from("profiles").select("role").eq("id", who.user.id).maybeSingle();
  if (me?.role !== "admin") return reply({ error: "Admins only." }, 403);

  const token = Deno.env.get("GITHUB_DEPLOY_TOKEN");
  if (!token) return reply({ error: "The GITHUB_DEPLOY_TOKEN secret isn't set yet." }, 500);

  let action = "status";
  try {
    action = String((await req.json()).action ?? "status");
  } catch {
    // No body: just report status.
  }

  if (action === "rebuild") {
    const res = await github("/dispatches", token, { method: "POST", body: JSON.stringify({ ref: BRANCH }) });
    if (res.status !== 204) {
      return reply({ error: `GitHub said ${res.status}: ${(await res.text()).slice(0, 300)}` }, 502);
    }
    return reply({ started: true });
  }

  const res = await github(`/runs?per_page=5&branch=${BRANCH}`, token);
  if (!res.ok) return reply({ error: `GitHub said ${res.status}: ${(await res.text()).slice(0, 300)}` }, 502);
  const body = (await res.json()) as {
    workflow_runs: {
      id: number;
      status: string;
      conclusion: string | null;
      event: string;
      created_at: string;
      updated_at: string;
      html_url: string;
      head_commit?: { message?: string } | null;
    }[];
  };
  return reply({
    runs: body.workflow_runs.map((r) => ({
      id: r.id,
      status: r.status,
      conclusion: r.conclusion,
      event: r.event,
      created_at: r.created_at,
      updated_at: r.updated_at,
      url: r.html_url,
      commit: (r.head_commit?.message ?? "").split("\n")[0].slice(0, 120),
    })),
  });
});
