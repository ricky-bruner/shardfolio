# Shardfolio

A fan-made site for collectors of Displate Shards: browse every shard ever
released, mark what you own, track set completion, keep a wishlist and list
duplicates for trade.

> Fan-made. Not affiliated with or endorsed by Displate.

## Status

Early setup. The catalog (255 shards across Secret Drops, Limited Drops and
Event Exclusives) has been compiled; the database schema is next.

## Stack

| Part | Choice |
|---|---|
| Site | [Next.js](https://nextjs.org) (App Router, TypeScript, Tailwind), built as a static export |
| Hosting | GitHub Pages at [shardfolio.com](https://shardfolio.com), deployed by GitHub Actions on every push to `main` |
| Accounts + database | [Supabase](https://supabase.com) (Postgres, sign-in, row-level security) |
| Images | Linked from Displate's CDN in v1 (not re-hosted) |

See [docs/decisions.md](docs/decisions.md) for why, and for the data model.

## Running locally

Development uses a free hosted Supabase project (`shardfolio-dev`).

**One-time setup**

1. In the Supabase project's **SQL Editor**, run each file in
   `supabase/migrations/` in order (oldest first).
2. In **Authentication → URL Configuration**, set Site URL to
   `http://localhost:3000` and add `http://localhost:3000/**` to Redirect URLs.
3. Copy `.env.example` to `.env.local` and fill in the Project URL and
   publishable key from **Project Settings → API Keys**.
4. Load the catalog (see below).

**Run**

```powershell
npm install
npm run dev
```

Then open http://localhost:3000. `npm run build` produces the static site in
`out/`.

## Loading the catalog

```powershell
npm run import:catalog -- "C:\path\to\workbook.xlsx"
```

This reads only the catalog columns from the workbook and writes
`supabase/.generated/catalog.sql` (git-ignored). Paste that file into the
Supabase SQL Editor and run it. It's safe to run more than once (it updates
rather than duplicates), but once you start editing the catalog in Supabase,
re-running it overwrites those edits for every shard in the workbook.

## Checks

```powershell
npm run lint
npm run test:db   # applies the migrations to an in-memory Postgres and tests constraints + security
```

## Deploying

Pushing to `main` builds and deploys to GitHub Pages. The build needs two
repository **variables** (Settings → Secrets and variables → Actions →
Variables): `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

## Scripts

- [`scripts/backup-shard-images.ps1`](scripts/backup-shard-images.ps1): makes a
  private, local backup of every shard image listed in the catalog workbook,
  named by item code. The backup must stay on your machine; it is ignored by
  git and is never uploaded or hosted.

## What must never be committed

The repo is public (GitHub Pages requires it on a free plan). `.gitignore`
already blocks these, but be aware:

- The catalog workbook (`*.xlsx`): it contains private working data.
- The image backup folder.
- `.env` files: Supabase keys go in `.env.local`.
