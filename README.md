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
| Hosting | GitHub Pages, deployed by GitHub Actions on every push to `main` |
| Accounts + database | [Supabase](https://supabase.com) (Postgres, sign-in, row-level security) |
| Images | Linked from Displate's CDN in v1 (not re-hosted) |

See [docs/decisions.md](docs/decisions.md) for why, and for the data model.

## Running locally

```powershell
npm install
npm run dev
```

Then open http://localhost:3000.

`npm run build` produces the static site in `out/`.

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
