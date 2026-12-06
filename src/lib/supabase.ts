import { createClient } from "@supabase/supabase-js";

// One Supabase client for the whole site. Shardfolio is a static export, so
// this runs in the browser (and at build time for pre-rendered pages); the
// publishable key is meant to be public, and row-level security in the
// database decides what each visitor can read or change.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error(
    "Supabase isn't configured. Copy .env.example to .env.local and fill in " +
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
  );
}

export const supabase = createClient(url, key);
