-- =============================================================================
-- More card backgrounds
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- The backgrounds themselves live in src/lib/cardBackgrounds.ts. Instead of
-- listing every name here (and needing a migration for each new one), the
-- database only checks the value is a short lowercase name; the site shows
-- anything it doesn't know as Night.
alter table public.profiles
  drop constraint if exists profiles_card_background_check;

alter table public.profiles
  add constraint profiles_card_background_check
    check (card_background ~ '^[a-z]{2,20}$');

-- "Ink" (white dots on black) is now called "Dot grid"; move anyone who
-- picked it to the new name.
update public.profiles set card_background = 'dotgrid' where card_background = 'ink';
