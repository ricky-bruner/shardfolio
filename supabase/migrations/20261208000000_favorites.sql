-- =============================================================================
-- Favorites
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- A favorite is any shard a user loves, owned or not. It shows first in
-- their collection and in the showcase at the top of it. Like the rest of
-- user_shards it follows the profile's public/private setting.
alter table public.user_shards
  add column is_favorite boolean not null default false;
