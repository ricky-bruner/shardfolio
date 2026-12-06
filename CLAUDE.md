@AGENTS.md

# Shardfolio

Fan site for tracking Displate Shard collections. Read
[docs/decisions.md](docs/decisions.md) before changing the data model,
hosting, or how images are used.

## Hard rules

- **The workbook holds private research data.** Imports read only the named
  catalog columns they need (allow-list); everything else in the workbook is
  ignored and never copied anywhere. See `CLAUDE.local.md` if present.
- **Never commit the workbook (`*.xlsx`) or the image backup.** The repo is
  public.
- **Don't re-host Displate images** (no uploading to Supabase Storage or
  anywhere else) until the owner has Displate's permission. Link to the CDN.
- **No Displate branding**: no logo, header or fonts copied; keep the
  "not affiliated" note.
- **Keep the static export working** (`output: "export"`): no Server Actions,
  route handlers, cookies, rewrites/redirects, ISR, or default `next/image`
  optimization. Dynamic routes need `generateStaticParams()`.
- Keep Displate's spelling of shard names as-is; corrections go in
  `display_name`.
