-- =============================================================================
-- More showcase styles
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- Adds 'chaos' (scattered), 'sleeved' (neat grid in protective sleeves) and
-- 'binder' (a binder pocket sheet) to the showcase layouts.
alter table public.profiles drop constraint profiles_showcase_style_check;
alter table public.profiles
  add constraint profiles_showcase_style_check
  check (showcase_style in ('fan', 'stacked', 'chaos', 'sleeved', 'binder'));
