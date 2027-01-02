# Decisions

Running record of what was decided and why. Newest context at the bottom of
each section.

## Scope

- **Core loop:** browse every shard → mark owned → see set progress →
  wishlist → duplicates for trade.
- **Look:** in the spirit of Displate's collector profile (profile card with
  counts, portrait art tiles, tabs), but with Shardfolio's own name, logo and
  styling, plus a "not affiliated with Displate" note. No copying of Displate's
  logo, header or fonts.
- **Accounts from day one.**
- **Out of v1:** tracking sealed packs/boxes; prices.
- **Market (added later):** Shardfolio is a meeting place and price guide,
  never a shop: no transactions on the site. See "Market" below.
- **Later expansion:** prices from eBay sold listings, plus an eBay
  listing helper that gives sellers consistent titles (including the item
  code) so sales can be matched to exact shards.

## Hosting

GitHub Pages + Supabase, at the custom domain shardfolio.com (DNS at
Squarespace). Nothing in v1 needs a server: Supabase handles
sign-in and data from the browser, protected by row-level security. Next.js
is used in static-export mode so a move to Vercel later is a config change,
not a rewrite.

User content (set ideas, collectors' pages) isn't known at build time,
so it gets one page that reads an id from the address (`/ideas/view/?id=…`,
`/collector/?u=<username>`) instead of a pre-built page per item.

One small server piece exists: the `displate-preview` Supabase Edge Function
([`supabase/functions/`](../supabase/functions/)). When a signed-in user pastes
a Displate design link into a set idea, it reads that one page's standard
preview tags (name, artist, image), the way a chat app previews a link, and
caches the result in `design_refs` so each design is fetched at most once.
Images stay on Displate's CDN. Deploy it from the Supabase dashboard (Edge
Functions → Deploy a new function → Via editor).

A second one, `ebay-sync`, runs on a schedule (pg_cron, every hour)
and refreshes live eBay listings; see Market below. Its setup steps are at the
top of its `index.ts` and `schedule.sql`.

A third, `rebuild-site`, lets admins start a deploy from the admin page (see
Catalog source of truth).

## Sign-in

Email only, no passwords: Supabase emails a one-time link and code. Sessions
persist, so people rarely sign in twice on the same browser. Emails go through
custom SMTP (Brevo), set up in the Supabase dashboard only; the built-in sender
allows about two emails an hour. Templates in Supabase include `{{ .Token }}`
so the code can be typed on any device.

## Catalog source of truth

The Supabase database is the master copy from day one. The workbook is
imported once; after that the catalog is edited on the admin page
(`/admin/`, admins only).

- **Catalog:** find a set and edit its name, release status (stored on the
  series, so it covers every set in it), and per design the display name and
  Displate art page; per shard in-stock, status, its own finish and its image.
- **Add a set:** a brand and series (existing or new), then its designs in
  whichever rarities they come in. Item codes are worked out as
  `BRAND-SERIES-<rarity><n>-TYPE`, where n counts the set's designs in that
  rarity and carries on from codes already in use (a second set in a series
  starts at C4). Saved in one step by `admin_add_set()`, so a clash adds
  nothing.
- **Misprints:** added, edited and removed from a set's editor; each saves
  on its own. Removing one also removes collectors' records of owning it.
- **Brands & series:** names, kind, Displate brand slug and link; series
  names, status, release date, store price and notes. Codes are read-only,
  since they're part of every item code.
- **Run now** (on the eBay, Limited Editions and Artists tabs) starts that sync
  at once (`admin_run_sync`). The schedules go through the same
  `start_sync`, recorded in `sync_starts`, so one sync never has two runs
  going; the later one is skipped. For Limited Editions it also looks for new
  ones and reads everything on sale, which the schedule does once a day.
  At most 20 eBay runs a day by hand, for eBay's call limit.
- **eBay:** the review queue, plus the sync's last runs (`ebay_sync_runs`,
  written by `ebay-sync`, read through `admin_ebay_sync_status()`).

The page reads and writes the live database in the browser; row-level
security is what stops anyone else writing. The built pages only carry the
catalog as of the last deploy, so changes show once the deploy workflow runs.
The page's "Rebuild the site" button starts it through the `rebuild-site`
Edge Function, which checks the caller is an admin and holds a GitHub token
that can only run this repository's workflows (a Supabase secret, never in
the site).

The import uses an allow-list: it reads only the catalog columns it names
(item code, brand, series, design #, rarity, name, Displate links, image URL,
collection, type, in stock). Any other column or sheet in the workbook is
private working data and is never imported or committed.

## Images

- v1 links directly to Displate's CDN images. No re-hosting without
  Displate's permission. Displate will be approached once there's something
  to show.
- A private local backup exists as insurance against Displate removing pages
  (see `scripts/backup-shard-images.ps1`).
- Displate's CDN resizes on request: the size is in the URL
  (`cdn.displate.com/artwork/<W>x<H>/...`), and asking for more than the
  original returns the original (2057×2880 for Secret Drop / Event Exclusive
  art). Limited Drop images (`.../static.displate.com/shards/...`) have no
  size in the URL and come at 771×1080. Store URLs so the site can pick a
  small size for grids and the original for detail pages.
- A nightly link check marks broken images; the tile falls back to a
  placeholder with name, rarity and item code.
- Link previews (Discord and other chat apps): set pages and each shard's
  share page (`/sets/<set>/<item code>/`, the set page with that shard's
  panel open) point `og:image` at the art's CDN URL, the same linking as
  the tiles. Collector pages are one static page that reads `?u=` in the
  browser, so their preview is a shared, generic card.

## Data model

Implemented in the migrations in
[`supabase/migrations/`](../supabase/migrations/) (run in order)
and tested by `npm run test:db` (runs the migrations on PGlite, a real
Postgres in WASM, and checks constraints and row-level security).

Every table has an internal id plus `created_at` / `updated_at`. Catalog rows
are never deleted; they use a `status`:

- `teased`: shown in Displate's promotional material, not announced.
- `announced`: officially coming, not out yet.
- `released`: out. `retired`: no longer sold.

Teased and announced shards (or whole series) are "unreleased": they show
a "Teased" / "Announced · not released" pill, can be wishlisted and
favorited but not owned, and stay out of the headline totals, set progress
and My Collection's Sets tab. This lets the site carry sets Displate has only
shown so far (e.g. artist sets), so collectors can wishlist them early.

**Item codes** (e.g. `CP-NF-U1-SD`) are stored as a unique column, not
computed, because Displate's structure isn't regular enough to always derive
them. Once codes appear in public eBay listings they are effectively
permanent; user data references internal ids so a code change never breaks
collections.

| Table | Purpose |
|---|---|
| `creators` | Who a set belongs to. `kind` = `licensed` (Cyberpunk 2077, Halo…) or `artist` (for the possible future Artist Drop line). Name, code, Displate URL. |
| `drop_types` | Secret Drop (SD), Limited Drop (LD), Artist Drop (AD), Event Exclusive (EE), in that order. |
| `rarities` | Common / Rare / Ultra-Rare, with finish description and sort order. A table so a new rarity is just a row. |
| `series` | A release (Series 001, Neo Futures Collection, Chaos Tarot Drop…): drop type, release date, status, store price. |
| `sets` | The unit people complete: series × creator, with its own name and a URL `slug` (e.g. `cyberpunk-2077-neo-futures`). A series can hold more than one set for the same creator (Warhammer Series 001 = Space Marine 2 + 40K Emblems). |
| `displate_collections` | Displate's own collection names and URLs, stored once. |
| `designs` | An artwork in a set: design number, name exactly as Displate writes it (typos included), optional `display_name`, optional artist credit, Displate art URL, collection. |
| `shards` | A design in one rarity — what people collect. Item code, variant number, in-stock, status, and an optional finish that overrides the rarity's (Cyberpunk Edgerunner II Ultra-Rares are chrome, not gold; set by hand, the import leaves it alone). Unique per (design, rarity). |
| `shard_images` | Images for a shard: source (`displate_cdn`, `hosted`, `user_photo`), URL or storage path, credit, uploader, primary flag, status (`active` / `broken` / `removed`). |
| `profiles` | One per account: username, display name, avatar, bio, public/private (private by default), role (`user` / `admin`). |
| `user_shards` | Per user per shard: quantity owned, quantity for trade, favorite, wishlist, hidden, acquired date. |
| `user_shard_notes` | A user's private note on a shard they've recorded. Its own table so notes stay private even when the collection is public. |
| `misprints` | A known misprint of one shard: kind (`box` = wrong art or name on the packaging, `shard` = the plate itself is wrong, `prototype` = a test piece, not a misprint), label (what was printed instead), description, whether Displate replaced it, source link. Catalog data. |
| `user_misprints` | Per user per misprint: quantity owned. |
| `design_refs` | Displate designs pasted into set ideas: Displate id, name, artist, CDN image URL. Written only by the `displate-preview` function. |
| `set_ideas` | A user's fan-made set: title, theme, drop type, `draft` / `published`, `hidden` (moderation). |
| `set_idea_slots` | One artwork per slot: a catalog shard or a `design_refs` row. |
| `set_idea_likes` / `set_idea_reports` | "Want this" votes and reports on published ideas. |
| `collector_cards` (view) | One row per public collector with a username: counts (released shards owned, duplicates, sets complete, wishlist, published ideas), last active, up to six shard ids for their tile, and their spare and wishlist shard ids (for trade matching). The same for Limited Editions: how many they own and up to three to show off (both left empty if they hide that tab), and the ones they would trade or want. Private profiles never appear. |
| `collector_events` | Log of shards added (owned for the first time, or again after removal) and sets completed, written only by a trigger on `user_shards`. Not readable directly. |
| `community_activity` (view) | The last 60 days of activity for the Community feed, from public collectors only: shards and Limited Editions added, sets completed, joining, achievements, and set ideas published. |
| `ebay_listings` | Live eBay listings from the `ebay-sync` job: title, price, shipping, auction or buy now, listing and end dates, item country, link and eBay's photo link, and the shard it matched (if any). No seller details. Public; only the job writes it. |
| `design_aliases` | Nicknames sellers use for a design ("Nuka Orange"), used to match listings. Public; admins edit them. |
| `shard_sales` | Sales collectors report: shard, price in US dollars (without shipping), date, where (eBay, Mercari, private, other), optional listing link. Readable only by the reporter and admins; deleted with the reporter's account. |
| `shard_sales_public` (view) | Every visible report without who made it, plus whether it's yours (so you can remove it). |
| `shard_values` (view) | Per shard: value (median of the last five sales), number of sales, low, high, last sale. |
| `edition_sales`, `edition_sales_public` (view), `edition_values` (view) | The same three for Limited Editions, with one copy per report and an optional condition. |
| `shard_offers` (view) | Who has a shard up for trade or sale: public collectors only, with offer type, copies, asking price and where they ship from. Runs with the caller's rights. |

**Set structures differ by drop type:**

- Secret Drop: 6 designs, each in one rarity (3 C, 2 R, 1 U).
- Limited Drop: 6 designs, each in every finish (C, R, U → 18 shards);
  Liberty Day has C and R only.
- Artist Drop: sets by independent Displate artists (creator kind
  `artist`); the structure varies by set. The first, Ellie MapleFox's, is six
  Rares and is only teased so far.
- Event Exclusive: 5 Commons. The first three (Star Wars, San Diego Comic-Con
  2026) share that event as their series. The Beskar Bar was sold there on its
  own, so it's a set of one: it counts as a shard, but a set of one is never a
  set to complete. Its art isn't on Displate, so there's
  nothing to link to: it shows a generated recreation that comes with the site
  (`public/art`, source `hosted`) and says so. The owner allows this for this
  one shard, until Displate adds the art; then link to theirs and delete ours.

**Set progress:** a Limited Drop is really one set per rarity: collectors
aim for every design in one rarity (all six Rares, say), not every card. So
Limited Drops are shown and tracked as rarity rows, each with its own count;
the set counts as complete once any one rarity is complete, and its progress
bar follows the rarity closest to done. Other set types have one rarity per
design and show a single count.

In My Collection, the Sets tab shows each set as a row of pockets, one
per design: owned plates fill their pocket, missing ones are empty dashed
pockets. It filters by complete / incomplete and by drop type. Limited Drop
cards show one rarity at a time (or All, stacked), opening on the rarity
the user owns most of, the highest rarity on a tie, Ultra-Rare if none.

**Favorites and wishlist:** a favorite (heart) is a shard you love, owned
or not; a wishlist entry (list icon) is one you want. Users arrange their
favorites (`favorite_rank`); they sort first in My Collection in that order,
and the showcase at the top of it shows the first six. Each user picks its
layout (`profiles.showcase_style`) from a dropdown:

- `fan` (default): #1 just right of centre, then alternating sides outward.
- `stacked`: two rows of three; #1–3 in front, #4–6 behind, each row with
  its first in the middle.
- `chaos`: plates tossed in a heap at wild angles and sizes, some nearly
  upside down, #1 on top; re-thrown each visit or with "Throw again".
  Each plate keeps its own scratches, grime and worn corner edge.
  Hovering a plate picks it up.
- `sleeved`: a neat 3 × 2 grid, each plate in a clear protective sleeve.
- `binder`: a binder pocket page with ring holes; empty pockets stay empty.

The neat layouts read left to right, top to bottom. With
no favorites it shows six owned shards, Ultra-Rares first, then Rares, then
Commons, picked at random on each visit.

**Misprints:** tracked apart from shards and never count toward completing
a set: owning only the misprinted plate doesn't fill its slot. A misprint
that hit several finishes is one row per shard. The catalog stays correct
(e.g. the Witcher Fantasy C3 is listed as Ciri of Cintra even though its box
showed The Wolf); the misprint records what went wrong. On a set page an
amber chip on the art links to a "Known misprints" panel under the grid,
where the correct art carries a "Printed as …" stamp (we have no images of
the misprints themselves). Owned misprints get their own tab in My
Collection and every known one is on the Oddities page (`/oddities/`).

**Prototypes** are kept with misprints (`misprints.kind = 'prototype'`) but
aren't mistakes: they have their own headings and don't count for the misprint
achievements. The first are "Textra XS" pieces, larger than a shard and marked
so on the back. Collectors say they were tests from before shards took their
final form; Displate hasn't confirmed it, so the site says "said to". Only list
ones someone has shown, not every design that might exist. The back of the
first one also says "Not for sale" and points to Displate.com, so it may have
been a giveaway. `misprints.pictures` holds our own pictures of a piece, kept in
`public/art/`; Displate's don't go there. A file ending in `-recreation.jpg`
is captioned as a recreation, and any QR code in it is blurred.

**Set ideas:** the first community feature. A user names a set, picks a
drop type and fills its slots; the drop type fixes the shape, matching the
real structures (Secret Drop 3 C / 2 R / 1 U, Limited Drop six designs in
every finish, Artist Drop six Rares, Event Exclusive five Commons). A slot
holds a catalog shard or a pasted Displate design, and the same design can't
appear twice. Every design in an idea comes from one maker: Artist Drop ideas
from one independent Displate artist, every other drop type from one licensed
brand, and ideas are labelled with it. Displate marks each licensed design
with its brand (`displate.com/licensed/<slug>`); `creators.displate_brand_slug`
links each catalog brand to its Displate brand, so catalog shards and pasted
designs of the same brand can mix. The database enforces this
(`slot_maker()`), and the builder only offers designs that fit. Ideas start as drafts; publishing needs every slot filled and a
username, which is shown on the idea even if the profile is private (the
builder says so). Slots only change while an idea is a draft, so editing a
published idea takes it down until it's republished; likes are kept. Others
can "want" (like) a published idea and report it; who liked what stays
private, only counts are shown. Admins hide ideas with `set_idea_hidden()`.
At most 20 new ideas per user per day. Every idea says it's a fan idea, not a
real or announced set. Pages: `/ideas/`, `/ideas/new/` (also edits with
`?id=`), `/ideas/view/?id=`.

**Community:** the nav's Community link opens two tabs, Collectors
(`/community/`) and Set ideas (`/ideas/`). Collectors is a directory of
public collections (search by name; sort by most shards, most sets
complete, recently active or newest), each a tile with their favorites (or
rarest shards). A collector's page (`/collector/?u=<username>`) is My
Collection read-only: profile card, stats, their showcase in their chosen
layout, and the Owned, Sets, Favorites, Wishlist, Duplicates, Misprints and
Set ideas tabs. Signed-in visitors see which shards they have too, and
spares they could offer. Public means listed: there's no unlisted option.
A private or unknown username shows "Collector not found" (the database
doesn't say which). Your own page loads even while private, with a note.
Usernames on set ideas link to the author's page only when it is public.
Each collector styles their card from the "Your card" tab in My Collection,
with a live preview: a layout (`profiles.card_style`, or null to follow their
showcase) and one of the site's own backgrounds (`profiles.card_background`,
listed in `src/lib/cardBackgrounds.ts`; the database only checks it is a short
lowercase name, so adding one needs no migration, and an unknown one shows as Night).
**Trade matching:** signed-in visitors see what they could swap with each
collector: the collector's spares (any shard owned more than once) on the
visitor's wishlist, and the visitor's spares on the collector's wishlist. It
shows as a Trades tab and a summary on collector pages, a line on directory
tiles, and a "Best trades" sort (two-way matches first). Shardfolio only finds
matches; collectors arrange trades themselves. `qty_for_trade` isn't used yet.

**Activity feed:** a "Recent activity" panel beside the directory. Shards one
collector adds within 12 hours of each other show as one item. A set counts
as completed the first time it's complete (same rule as everywhere else);
completions from before the log started aren't known. Limited Editions are read
from `user_editions` itself, so a removed copy leaves the feed; another copy of
an edition isn't news, and prices and copy numbers never show.

Following has shipped (see below). Messaging was decided against: interest
pings hand over a Discord username instead. Held for later: profile comments.

## Navigation and naming

What you're looking at comes first, what you do with it second: Shards,
Limited Editions, Artists, My Collection, Community, Marketplace. The header holds
them from tablet width (`md`); below that there's
a tab bar of four, named as in the header.

- **The first three share the phone tab bar's Browse tab**, since they're all
  things to look up (six tabs were too cramped). A switch at the top of those
  pages moves between them, and Oddities; Browse reopens the last one used,
  kept in the browser for the visit. Anything else to look up joins the
  switch, not the bar. It isn't called Catalog: that reads too much like
  Collection beside it, and doesn't suggest artists.
- **On phones the list comes before the pitch:** intros on the Browse, Community
  and Marketplace pages are cut short, counts the tabs repeat are left out
  (`BandStat`'s `wide`), and their tips fold to a title (`Tip`'s `fold`).
- **Home (`/`) is the front door**, with a way into each and one search over
  both. The shard catalog is at `/shards/`; `/sets/...` links are unchanged,
  since those have been shared.
- **No bare "Catalog" or "Editions"** in what visitors read: neither says
  what's inside. Where "Limited Editions" doesn't fit (tags on art)
  it's LE and ULE.
- **Limited Drops are shards**, though Displate first sold them in its Limited
  Edition section, so the Limited Editions page points to them.
- **"Plate" means a Backing Plate**, or a shard's metal; an LE is an "edition".
- My Collection and the Marketplace stay one page each, with a Shards /
  Limited Editions switch rather than pages of their own: many people collect
  both.

## Limited Editions

Limited and Ultra Limited Edition Displates, and Luminos, are kept apart from
shards: they are numbered runs with no rarity or sets, and mixing them in would muddy
totals, progress and trade matching.

- **Source:** Displate's public sitemaps and edition pages, read by the
  `edition-sync` Edge Function every hour (`edition_queue` holds what's left to
  read; `edition_sync_runs` is the log). Current drops are read once a day,
  sold out ones once a month, and a drop every hour within 26 hours of its
  release. Displate sells some copies about a day before that: one that has
  sold any within 48 hours of its release is `early`, and counts as out. New drops are found from what every edition
  page lists as on sale or coming up, and from the last twelve sitemaps (a
  drop is filed under the month its art was uploaded, often months earlier).
- **Facts only** (`editions`): name, maker, tier, run, dates, size, price and
  finishes. No Displate descriptions or images are copied; art is linked from
  their CDN, which has editions at 280x392, 560x784 and 2880x4032 only.
- **Editions outlive their Displate page.** People still own them and hunt for
  them, which is what the site is for, so nothing is removed when a page goes:
  it's marked `page_gone` and its link to Displate is dropped. Ones whose page
  was gone before the first sync (Tail of the Past, most of Jonna Hyttinen's)
  are marked `by_hand`, and the sync leaves them alone. Twenty came from the
  Internet Archive's copies of Displate's own pages and list
  (`20270210000000_removed_editions.sql`); others are typed in by an admin
  (`admin_save_edition`). Pictures mostly outlive their page on Displate's CDN,
  so those are linked like any other. Without one, or when it stops loading,
  `EditionImg` shows a plain plate with the name: we don't link to copies
  elsewhere. Without a known Displate number they
  get one from 9000000001 up. `released_to` says how much of the date is known.
- **Luminos** (tier `lumino`) are Displate's light-up plates from 2023 and
  2024, since discontinued. All 15 came from the Internet Archive's copies of their pages
  (`20270211000000_luminos_and_exclusives.sql`), since Displate no longer has
  any. They're the only tier whose `run_size` may be empty: Displate gave a
  number for two of them, and we don't guess the rest. They sit with the
  Limited Editions, but don't count toward LE or ULE totals or achievements.
  The eBay matcher keeps them apart: only a title saying "Lumino" is one.
- **Event exclusives** are LEs sold at a convention instead of online, named in
  `event`. Displate still has their pages, so the sync reads them. Its art for
  the 2025 ones is blurred, so `photoArt` shows the plate out of its first
  photo instead.
- **Admins correct, never edit facts:** `display_name`, series, hiding and the
  picked photos are the only columns they can write. The sync leaves those
  alone, except to clear a picked photo that Displate has taken down.
- **Light effects** (tilt, holo, glitter, metal, gloss, glow, blacklight) are
  simulated from the listed finishes (`edition-finishes.ts`), since Displate
  doesn't say where on the art they go; the page says so. Holding Displate's
  own photo next to the simulation keeps it honest: the sync stores links to
  each page's photos, and an admin picks which shows the glow or blacklight
  (`glow_photo`, `uv_photo`), because nothing on the page says. Those picks
  also overrule the listed finishes, which miss some plates that glow or
  react (Against the Void) and mislabel others (The Guidance of Grace).
- **If Displate changes its pages** the parser (`parse.ts`, tested by
  `npm run test:editions`) refuses them and nothing is saved.
- **Pages** are built per edition; the sync starts a site rebuild once new
  ones are in. Stock on built pages is refreshed in the browser.
- **Dates** are read in Poland's time zone, where drops open at midnight.
- **Owned copies** (`user_editions`) are a row each, not a count, because
  copies are numbered and differ in condition, box and certificate. Only the
  owner can read that table. Other collectors read the `collector_editions`
  view, which never has the price paid and has the copy's number only if its
  owner shows it: a number identifies one physical plate, so it's theirs to
  give out. Two collectors may claim the same number; refusing would reveal
  that someone has it.
- **The wall** (`profiles.wall_*`, `editionWall.ts`) is the Limited Editions
  answer to the shard showcase: up to 24 editions hung in a room, laid out in
  centimetres so an Ultra Limited one is as much bigger as in life. In a
  gallery people drag each plate wherever they like (`wallPlacing.ts`,
  `npm run test:wall`): it snaps into line, and plates never overlap. The other
  styles have set places, and dragging swaps two plates; in a row it puts one
  between two others. A long row starts another line until its owner moves something; from
  then on the lines are theirs (`wall_lines`), and moving a plate changes only
  the line it leaves and the one it joins. They set the gap too. Each of those, and the
  gallery before anyone moves something, tries a few arrangements and keeps the
  one with the largest plates. Phones show a gallery in rows, the largest first.
  Without picks it shows the rarest; picks no longer owned are skipped. The rooms are
  drawn in CSS. A nameplate shows a copy's number only if its owner does, even
  in their own view, so they see what visitors see.
- **A collector's header** follows the tab: on Limited Editions it shows their
  centerpiece and edition counts, elsewhere their shard showcase. Both sit in
  the same place so the page doesn't jump. Luminos and upcoming ones are left
  out of the progress bar.
- **Wishlists** (`edition_wishes`) are as public as the collection.
- **Offers** sit on the copy (`user_editions.offer`, `asking_price`,
  `listing_url`), since each copy has its own condition and price. Public ones
  are read through the `edition_offers` view, which hides an unshown number
  like `collector_editions` does. "Offer several" on My
  Collection sets many copies at once, with a price each.
- **Matching** counts a copy as spare only when it's offered for trade: a
  second numbered copy isn't a duplicate the way a shard is. Shard and edition
  matches are counted together, because they can go in the same trade.
- **Pings** are about one copy (`interest_pings.copy_id`), limited to one per
  edition every 30 days however many copies are offered. A trade can put in
  shards and editions, ten in all. Editions put in are named without saying
  which copy, and senders aren't told the number of the copy they asked about.
- **Values** (`edition_sales`, `edition_values`) follow the shard rules: the
  median of the last five sales collectors report, no reporter shown, a
  listing counted once. Each report is one copy, with its condition if known,
  since a sealed one sells for more. Store purchases don't count, and neither
  do sales dated before release. The daily limit covers shards and editions
  together (`sales_reported_today`). A report without a link is refused if you
  already made the same one; with links, two copies at one price on one day
  are two sales. Wrong reports are deleted by an admin, not hidden.

- **eBay listings** (`edition_listings`) come from the same `ebay-sync` job,
  after the shards', so a failure there leaves the shards' alone. Besides
  "displate limited" and the like it searches for every "displate", since many
  sellers don't say theirs is limited. Ordinary Displates can share an
  edition's name, so those titles must also give the edition's run. There are no
  item codes, so `ebay-sync/editions.ts` matches by name and checks it
  against the run the title states ("X/1000"). A number no edition has ("X/250")
  is taken as a seller's slip and ignored.
  One-word names, names inside a longer one ("Nuka-Cola") and names shared
  with their brand ("Elden Ring") need the brand or run too, and nothing left
  unexplained in the title; a one-word name like no other ("Incendium") stands
  on its own. One wrong letter is forgiven when the name has other words to
  back it up. What it can't place shows only to admins, who can
  match it, ignore it or add a nickname (`edition_aliases`).

## Artists

A better way to find an artist on Displate than Displate's own search: look up
a verified artist, browse their work, then go to Displate to buy it. Shardfolio
sells nothing and earns nothing from it, so every artist and artwork should
push people to Displate.

- **Verified artists only.** Displate's public "Verified Creators" pages list
  about 3,900 (of some 64,000 artist pages). `artist-sync` reads the whole list
  once a week, 40 pages an hour, into `artists`; `artist_sweeps` remembers where
  it got to. Its robots.txt allows those pages; it disallows Displate's internal
  API (`/elysium-api/`), so we don't use that.
- **What's kept:** name, page name, picture link, artwork count and the three
  artworks the list shows; for each artwork its title, number, picture path,
  shape and whether it comes in Textra. No bios or descriptions. Images stay on
  Displate's CDN, at sizes its own pages use (bigger ones are watermarked).
- **Artworks** (about 141,600, in `artworks`) come from artists' own pages, 108 to
  a page. When the list is up to date, `artist-sync` spends its 40 pages an hour on
  them (`artist_works_plan`): artists never read, then ones whose count changed,
  then any not read for 60 days. The first fill takes about five days; until an
  artist is read, their page shows the three from the list and leads to Displate.
- **Collections** (about 7,900, in `collections`) are how artists group their work
  on Displate. Names and order come from each collection's own page; we store only
  which artworks are in it (`collection_artworks`), since the artworks are here
  already. Once a week `artist-sync` looks for new ones in Displate's public
  sitemap. That leaves out some small ones, so it also tries the names on the
  artist's page, and forgets any that turn out not to exist. They're read when no
  artist is waiting (nine days or more the first time), then every 30 days. A
  collection shows once it's read, and counts the artworks that are here.
- **An artist's page** (`/artists/view/?a=<page name>&c=<collection>&art=<number>`) also shows their
  Limited Editions (by page name) and shards (by the artist's name, the only
  thing shards carry). Every artwork opens to its details and a large "Buy it on
  Displate" button. Prices aren't shown: they change with sales and country.
- **Leaving the list:** an artist missing from two sweeps running loses the
  `verified` mark and drops out of search; one miss can be the list shifting
  while it's read.
- **Artists can ask to be left out:** an admin hides them (Admin > Artists), with
  a reason, and the sync leaves that alone.
- **The AI Free seal** is for artists who don't use AI in any of their work. An
  artist whose page link is approved says so from their account
  (`ai_free_attestations`), or an admin who knows how they work gives it
  (`ai_free_grants`, with a reason in the log). Their page says which, and the
  artist's own word wins. It stops showing if the link isn't approved any more,
  they're suspended, or they've said here that they use AI (`ai_statements`). An
  admin can remove one; the artist can't add it back until an admin allows it.
  The search can show only artists with the seal. Nothing ever points out an
  artist without one. It's public, unlike the AI art records, which stay hidden.

## Market

Shardfolio is the meet-and-greet and the price guide for the shard market;
no money changes hands on the site. Compared with series-level trackers,
the edge is knowing every design and rarity by item code.

**Values from reported sales (first step):** any signed-in collector can
report what a shard sold for, theirs or one they saw. A shard's value is the
median of its last five reports, so one odd sale never sets it, and every
value shows how many sales it rests on and their range (fewer than three is
flagged as a rough guide). Reports are public without the reporter's name.
A report can be for several copies (1 to 50) at one price each: every copy
counts in the number of sales, but the report counts once in the median, so
one big sale can't outweigh the rest. Guard rails: released shards only, no
future dates, prices in US dollars
without shipping, a listing link counts once, the same report twice is
refused, at most 30 reports a day each (admins are exempt, for entering a backlog), and admins can hide a wrong report
(`shard_sale_hidden`). On set pages each released shard shows its value and
opens a market panel: value, recent sales, eBay (listings and sold) and
Mercari searches, and the report form. My Collection shows an estimated
value (every copy owned, at today's values; unsold shards count as nothing).

**Data sources:** Mercari has no public API and scraping breaks its terms,
so Mercari only comes in through links, reports, and collectors' own
listings: a sale offer can carry a link to where it's listed on Mercari or
eBay (`user_shards.listing_url`, item pages only, tidied of tracking bits),
shown as "On Mercari ↗" on the offer. A Mercari tab with listings collectors
spot is an option for later, once there's enough to fill it. eBay's sold-price API
(Marketplace Insights) needs eBay's approval, so sold prices still come from
reports.

**eBay sold prices stay hand-logged.** eBay's API licence (checked December
2026) forbids using eBay content "to suggest or model prices" for items on
eBay, needs written permission for average selling prices or completion
rates, and requires deleting content once it's no longer public. So the sync
never keeps ended listings or works anything out from them, and no sale is
recorded from the API. Instead, **sales loggers** (`sales_loggers`, chosen by
an admin in Collectors, both logged) read eBay's sold listings themselves and
log sales on `/log-sales/`: paste the link (any eBay site tidies to one
ebay.com address, so a listing is logged once), pick the shard, price each in
its own currency (converted at that day's ECB rate), date and how it sold
(`shard_sales.sale_format`: auction, Buy It Now or accepted offer). Loggers
can log 300 sales a day, collectors 30, admins without limit. A person
recording what they saw is the same as a collector's report; it's how the
Displate community's plate sales spreadsheet was built.

**Live eBay listings:** the `ebay-sync` edge function searches eBay's Browse
API every hour (about 78 calls a run, of 5,000 a day) with an app token (keys in Supabase secrets only), stores
what it finds in `ebay_listings` and drops listings that have ended (only
after a run that found something). Sellers rarely put item codes in titles, so
matching goes by name and is cautious on purpose: a listing is tied to a shard
only when the title names the shard's brand and one design (by its name, a
distinctive part of it, or a nickname in `design_aliases`), with the rarity
from the title deciding between finishes of one design. Limited Drops mostly
sell as whole sets in one finish, so a title that names a Limited Drop set
("Chaos Tarot", "Edgerunners II") and says it's a set matches the set and the
finish it states (`ebay_listings.set_id`, `set_rarity`), and shows on every
shard of that set and finish; a Limited Drop set's name also stands in for its
brand when a title names one card from it. The sync searches eBay US, UK, Germany, France, Italy and
Spain (outside the US, only sellers in that country), asking for auctions by
name since eBay leaves them out otherwise; the site hides ones that have ended since. Listings keep their own
currency and site link, with a US dollar figure (`price_usd`, `shipping_usd`)
from the day's European Central Bank rate (frankfurter.dev) for sorting. Lots, sets, sealed
blind boxes and "pick one" listings stay unmatched; a missed listing costs
less than a wrong one. Matched listings show in each shard's market panel,
cheapest with shipping first, and the Marketplace has an "On eBay" tab
(`/market/#ebay`) with every current listing, newest on eBay first
(`listed_at`, eBay's listing date), matched ones linking to their shard.
Its "Ships from" filter (`ShipsFrom.tsx`, shared with the Limited Editions tab
and remembered on the device) goes by eBay's item country: where it is, not
where the seller will ship.
Shardfolio stores nothing about sellers, which
is why the app is exempt from eBay's account-deletion notifications; photos
are eBay's links, never re-hosted.

**Offers and "who has this":** collectors can put copies they own up for
trade, for sale, or either (`user_shards.offer`, with `qty_for_trade` as
the number of copies and an optional asking price for sales), and set where
they ship from on their profile. Every shard's market panel lists public
collectors offering it, cheapest first, linked to their pages; deals are
arranged between collectors, off the site. Trade matching uses offers once
a collector has made any; until then every duplicate counts as a spare.
The market line (value and panel) shows on every released shard tile, not
just set pages.

**Marketplace page (`/market/`):** every public offer in one place, with
search (shard, brand, item code, collector), for sale / for trade, rarity,
"on my wishlist", ships-from and price sorting. Clicking a shard opens its
market panel; the collector link is how buyers reach sellers.

**Offer your duplicates:** the Duplicates tab on My Collection opens one
table of every duplicate (plus anything already offered) to set offer,
copies and asking price per shard, with "set all" shortcuts and prices
filled from values; it saves in a single upsert. A By shard / By set toggle:
by set lists every copy owned (single copies included), grouped under set
headings with an "offer this set as" control, so a whole set can be offered
at once. Search and rarity filters narrow what "set all" touches.

**Set offers (`set_offers`, `set_offers_public`):** a collector who owns a
whole set (or one rarity of a Limited Drop) can offer it as one bundle with
its own price, from the By set view. The database refuses an offer for a set
not owned in full, and the public view drops it once the set is broken up.

**Contact handles (`profile_contacts`):** optional eBay, Mercari, Reddit,
Discord and Instagram handles plus a short note, set on the Account page and
shown on the collector page, where offer links point. They sit apart from
`profiles` so only signed-in collectors can read them (and only while the
collection is public), which keeps them away from scrapers. Shardfolio
carries no messages itself.

**Collector pages show offers, not duplicates:** the public page has an
Offering tab (whole sets, then single shards with price and copies) in place
of Duplicates, and neither it nor the community directory shows how many
spares someone has. Counts are still readable through the API for public
collections; this is about what the pages put forward.

**Next:** an admin screen for listing matches and nicknames; a
listing-title helper so sales can be matched to exact shards; sealed-box
expected value and cost to finish a set; and watch alerts.

**Security (row-level security):** catalog readable by everyone, writable by
admins only. `user_shards` writable only by its owner; readable by others
only if the owner's profile is public. Profiles start private; users opt in
on the account page. `misprints` follows the catalog rules and
`user_misprints` the `user_shards` rules. Notes are readable only by their owner. Users can only update their own
profile's username, display name, avatar, bio and visibility, never `role`,
so nobody can make themselves an admin. A profile row is created
automatically on sign-up; the user picks a username afterwards.
`delete_my_account()` lets a signed-in user delete their own account (it
only ever deletes the caller), which removes the profile, collection and
notes with it. The static site has no server, so this is a database
function rather than an admin API call.

**Other rules in the schema:**

- A design's artist credit must point at a creator of kind `artist`.
- At most one primary image per shard; removed images are hidden from
  visitors.
- `qty_for_trade` can't exceed `qty_owned`.
- A shard that's in anyone's collection can't be deleted; retire it with
  `status` instead.
- `shard_catalog` is a view with one row per shard and everything a catalog
  page shows (rarity, design, set, series, drop type, creator, primary
  image). It respects row-level security.

**Making yourself admin:** after signing up on the live site, run this once
in the Supabase SQL editor:

```sql
update public.profiles set role = 'admin' where username = '<your-username>';
```

**Moderation** (admin → Collectors and Reports) backs what the Terms and
Privacy Policy promise. Every action goes through an `admin_*` database
function that checks the caller is an admin and writes `moderation_actions`,
which keeps the username and reason even after an account is deleted.
Suspending sets Supabase Auth's `banned_until` and deletes the account's
sessions, records the account in `account_suspensions`, and makes the
collection private; set ideas and sale reports from suspended accounts drop
out of the public views. Admins can't be moderated from the page. They see an
edition offer as other collectors do: never the price paid, nor a number its
owner hides.

**Achievements** are worked out in the browser from data the site already
has (`src/lib/achievements.ts`, where every threshold lives in `TUNING`),
so they're retroactive and changing one needs no migration. The owner's own
browser records the date each is first earned in `collector_achievements`;
ones already earned when achievements launched are marked `at_launch` and
stay out of the Community feed. Awarded ones (Catalog Helper) are given only
by an admin. Achievements once earned stay earned. Limited Edition ones look
only at what others can see (`collector_editions`), even on your own page: what's
earned is public, so "Front of the Line" and "First of Its Name" (No. 1)
mustn't give away a hidden number. Sale reports, follows and
offer counts are deliberately not rewarded.

**Collector page customization** (`profiles.page_*`, edited on My
Collection's "Your page" tab): a header background from the card
backgrounds (under a dark wash so white text reads on light ones), an accent
colour from a fixed list in `src/lib/pageStyle.ts` (each 4.5:1 or better on
white and paper), a title that must be an achievement they've earned (a
revoked award stops being one), and which tab visitors land on and which
they don't see. The header and accent show on their own My Collection too;
title and tabs are for the public page only. Hiding a tab is cosmetic: the data stays as public as the
collection, and Owned and Trades (the visitor's own matches) always show.

**Interest pings, not messages** (`interest_pings`, the Interest page):
Shardfolio doesn't carry conversations, which would mean moderating them.
"I'm interested" on an offer tells the offering collector, on-site only (a
bell with a count, no email yet), and hands them the sender's Discord
username, copied when the ping is sent. The offerer decides whether to
reach out; the sender only sees whether it was answered. Sending needs a
Discord username in contacts; one ping per offer every 30 days and 20 a
day; collectors can turn pings off or block one collector. Everything goes
through security-definer functions; the table has no direct grants. Safety
tips (exact usernames, buyer-protected payments, no links or codes) show
with every ping.

**AI art reports** (`ai_reports`, `/ai-art/`, admin → AI art): a record of what's
known about how a Displate design was made, with sources. Never a detector or a
verdict: no tool can settle it, and a label Shardfolio writes is its own
statement about a real artist. A report needs something checkable: the
artist's own public statement (with a link) or an AI marker a named tool found.
"Looks like AI" isn't accepted. Reports are private, with no public counts;
accounts must be a week old, five a day, one waiting per design. Admins only
decide whether the source holds up, with a reason, and every decision is
logged. An artist as a whole only ever gets a label from their own statement
about all their work.

**AI labels** (`ai_labels`, `ai_answers`) are written by an admin from a report
whose source holds up, always with a link, and are withdrawn if it stops
holding up. They say "Artist says AI was used", "Artist says no AI was used" or
"A tool reported an AI marker in the image". A marker label always shows the
whole check (`finding`: tool, its exact result, the image's source and size, the
date) with a warning that these tools can be wrong, most of all on low-quality
images; checks on images under 1,000 pixels on the longer side are refused.
Percentage scores from AI detectors are guesses, so they don't count as
markers. Before a label that says AI was used, the admin messages the artist.
Anyone can dispute or reply without an account.
A dispute from the artist hides the label at once; after an admin has checked
and kept it, later ones wait in the queue instead, so nobody can keep a label
down by repeating themselves. Replies show as written, once we know it's them.
The sender's email is deleted when the answer is settled. There's deliberately
no list of labelled designs or artists: it would invite pile-ons.

**Artists' statements** (`ai_statements`): someone whose Displate artist page an
admin approved can say whether AI was used in one design, or in all their work.
It shows at once as their own words, with no review of whether it's true. What
they say about a design wins over what they say in general. It stops showing if
the artist link changes, is removed or isn't approved, if they're suspended, or
if an admin hides it. Admins can't reword one.

**Where records show:** as one line on a shard's panel, a Limited Edition's
page and a backing plate's page, linking to the record, and only when there is
one. Never on cards or in filters. Items are matched by their Displate number
(a shard by `designs.displate_art_url`; editions share the same numbering),
never by name. A shard shows the record of the artwork it was made from.

**All of it is hidden** until the owner says so. A paid legal review isn't
affordable for a free project, so the wording repeats sources and nothing more. To open it: set `AI_RECORDS_OPEN` and `POLICIES_UPDATED` in
`src/lib/site.ts` (which opens the page and adds the footer link and the policy
wording), run `update public.ai_settings set is_open = true`, and push.

**Reports, not public ratings** (`collector_reports`, `interest_warnings`):
collectors report each other from a ping or a collector's page; reports go
to admins only, with the ping attached, and are never published. Deals
happen off the site, so Shardfolio can't check either side of a dispute,
and public accusations would make it the judge (and a defamation target).
Admins act instead: suspend the account, then optionally warn everyone who
exchanged pings with it in the last 90 days (a notice on their Interest
page and in the bell, naming the account but giving no reason). Signed-out
visitors still report by email. A positive-only "confirmed trades" count
is an option for later.
