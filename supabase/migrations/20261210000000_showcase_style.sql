-- =============================================================================
-- Showcase style
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- How the showcase at the top of My Collection lays out its plates:
-- 'fan' (one fanned hand) or 'stacked' (two rows of three).
alter table public.profiles
  add column showcase_style text not null default 'fan'
  check (showcase_style in ('fan', 'stacked'));

grant update (showcase_style) on public.profiles to authenticated;
