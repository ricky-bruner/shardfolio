-- =============================================================================
-- Favorite order
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- Users arrange their favorites; the first six fill the showcase at the top
-- of their collection. Lower comes first. Numbers needn't be consecutive.
alter table public.user_shards add column favorite_rank integer;

-- Existing favorites keep the order they were added in.
update public.user_shards us
set favorite_rank = ranked.n
from (
  select user_id, shard_id,
         row_number() over (partition by user_id order by created_at, shard_id) as n
  from public.user_shards
  where is_favorite
) ranked
where us.user_id = ranked.user_id and us.shard_id = ranked.shard_id;

alter table public.user_shards
  add constraint favorite_rank_only_for_favorites
  check (is_favorite or favorite_rank is null);
