// displate-preview: turn a pasted Displate design link into a design_refs row.
//
// Works like a chat app's link preview: one signed-in user pastes one link,
// we read that one page's standard preview tags (title, artist, image) and
// cache the result, so each design is fetched at most once. The image stays
// on Displate's CDN; nothing is re-hosted.
//
// Deploy: Supabase dashboard > Edge Functions > Deploy a new function >
// Via editor, name it "displate-preview" and paste this file. SUPABASE_URL
// and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const LINK = /^https:\/\/(?:www\.)?displate\.com\/displate\/(\d{1,12})(?:[/?#].*)?$/;
const COLUMNS = "id, displate_id, name, artist_name, artist_nick, image_url, brand_slug, brand_name";

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function decode(s: string) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .trim();
}

function meta(html: string, property: string) {
  const p = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m =
    new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${p}"`, "i").exec(html) ??
    new RegExp(`<meta[^>]+(?:property|name)="${p}"[^>]+content="([^"]*)"`, "i").exec(html);
  return m ? decode(m[1]) : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  // Signed-in users only.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!who?.user) return reply({ error: "Sign in to add Displate links." }, 401);

  let url = "";
  try {
    url = String((await req.json()).url ?? "").trim();
  } catch {
    return reply({ error: "Send a Displate link." }, 400);
  }
  const match = LINK.exec(url);
  if (!match) {
    return reply({ error: "That isn't a Displate design link (displate.com/displate/…)." }, 400);
  }
  const displateId = Number(match[1]);

  const cached = await admin.from("design_refs").select(COLUMNS).eq("displate_id", displateId).maybeSingle();
  if (cached.data) return reply({ design: cached.data });

  let html = "";
  try {
    const res = await fetch(`https://displate.com/displate/${displateId}`, {
      headers: { "User-Agent": "ShardfolioLinkPreview/1.0 (+https://shardfolio.com)" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return reply({ error: "Displate has no design with that link." }, 404);
    if (!res.ok) return reply({ error: "Displate didn't answer. Try again in a moment." }, 502);
    html = await res.text();
  } catch {
    return reply({ error: "Displate didn't answer. Try again in a moment." }, 502);
  }

  // og:title is "<name> - <category> for your <room> | Displate";
  // og:description is "<name> by <artist> - <category> wall art …".
  const title = (meta(html, "og:title") ?? "").replace(/\s*\|\s*Displate\s*$/i, "");
  const description = meta(html, "og:description") ?? "";
  const image = meta(html, "og:image");
  const cut = title.lastIndexOf(" - ");
  const name = (cut > 0 ? title.slice(0, cut) : title).slice(0, 200);
  let artistName: string | null = null;
  if (name && description.startsWith(`${name} by `)) {
    artistName = description.slice(name.length + 4).split(" - ")[0].slice(0, 120) || null;
  }
  const nick = /"artistNick":"([A-Za-z0-9_.-]{1,60})"/.exec(html)?.[1] ?? null;
  // Licensed designs name their brand in Displate's structured data:
  // "brand":{"@id":"https://displate.com/#/schema/Brand/the-witcher"}, with a
  // Brand entry giving its name. Independent artists' designs have none.
  const brandSlug =
    /"brand":\{"@id":"https:\/\/displate\.com\/#\/schema\/Brand\/([a-z0-9-]{1,80})"/.exec(html)?.[1] ?? null;
  let brandName: string | null = null;
  if (brandSlug) {
    // The slug is [a-z0-9-] only, so it is safe inside a pattern.
    const m = new RegExp(
      `"@id":"https://displate\\.com/#/schema/Brand/${brandSlug}","name":"([^"]{1,120})"`,
    ).exec(html);
    brandName = m ? decode(m[1]) : null;
  }
  if (!nick && !brandSlug) {
    return reply({ error: "Couldn't tell who made that design." }, 422);
  }

  if (!name || !image || !image.startsWith("https://cdn.displate.com/")) {
    return reply({ error: "Couldn't read that design's details from Displate." }, 422);
  }

  const saved = await admin
    .from("design_refs")
    .upsert(
      {
        displate_id: displateId,
        name,
        artist_name: artistName,
        artist_nick: nick,
        image_url: image,
        brand_slug: brandSlug,
        brand_name: brandName,
      },
      { onConflict: "displate_id" },
    )
    .select(COLUMNS)
    .single();
  if (saved.error) return reply({ error: "Couldn't save that design." }, 500);
  return reply({ design: saved.data });
});
