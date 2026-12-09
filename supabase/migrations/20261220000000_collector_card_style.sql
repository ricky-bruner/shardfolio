-- =============================================================================
-- Collector card style
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- How a collector's card in Community looks. card_style is the plate layout
-- (null = the same as their My Collection showcase); card_background is one
-- of the site's own backgrounds (src/lib/cardBackgrounds.ts lists them).
alter table public.profiles
  add column card_style text
    check (card_style in ('fan', 'stacked', 'chaos', 'sleeved', 'binder')),
  add column card_background text not null default 'night'
    check (card_background in (
      'night', 'aurora', 'ember', 'ocean', 'forest',
      'sunset', 'holo', 'gold', 'steel', 'ink'
    ));

grant update (card_style, card_background) on public.profiles to authenticated;

-- The directory shows the card as its owner set it up. New columns go at the
-- end (create or replace view can only add columns there).
create or replace view public.collector_cards
with (security_invoker = false)
as
with released as (
  select sh.id as shard_id, d.set_id, sh.design_id, sh.rarity_id
  from public.shards sh
  join public.designs d on d.id = sh.design_id
  join public.sets st on st.id = d.set_id
  join public.series se on se.id = st.series_id
  where sh.status not in ('teased', 'announced')
    and se.status not in ('teased', 'announced')
),
set_shape as (
  select set_id, count(*) > count(distinct design_id) as multi
  from released
  group by set_id
),
grouped as (
  select r.shard_id, r.set_id,
         case when s.multi then r.rarity_id else 0 end as group_key
  from released r
  join set_shape s using (set_id)
),
group_totals as (
  select set_id, group_key, count(*) as total
  from grouped
  group by set_id, group_key
),
owned as (
  select us.user_id, us.shard_id, us.qty_owned
  from public.user_shards us
  join released r on r.shard_id = us.shard_id
  where us.qty_owned > 0
),
owned_groups as (
  select o.user_id, g.set_id, g.group_key, count(*) as have
  from owned o
  join grouped g on g.shard_id = o.shard_id
  group by o.user_id, g.set_id, g.group_key
),
complete_sets as (
  select og.user_id, count(distinct og.set_id) as n
  from owned_groups og
  join group_totals t on t.set_id = og.set_id and t.group_key = og.group_key
  where og.have = t.total
  group by og.user_id
)
select
  p.username,
  p.display_name,
  p.bio,
  p.showcase_style,
  p.created_at as joined_at,
  coalesce((select count(*) from owned o where o.user_id = p.id), 0)::int as unique_owned,
  coalesce((select sum(o.qty_owned - 1) from owned o where o.user_id = p.id), 0)::int as duplicates,
  coalesce((select n from complete_sets c where c.user_id = p.id), 0)::int as sets_complete,
  (select count(*) from public.user_shards us
    where us.user_id = p.id and us.on_wishlist)::int as wishlist_count,
  (select count(*) from public.set_ideas i
    where i.author_id = p.id and i.status = 'published' and not i.hidden)::int as idea_count,
  greatest(
    p.updated_at,
    (select max(us.updated_at) from public.user_shards us where us.user_id = p.id)
  ) as last_active_at,
  coalesce(
    (select array_agg(f.shard_id order by f.favorite_rank nulls last, f.shard_id)
     from (
       select us.shard_id, us.favorite_rank
       from public.user_shards us
       where us.user_id = p.id and us.is_favorite
       order by us.favorite_rank nulls last, us.shard_id
       limit 6
     ) f),
    (select array_agg(t.shard_id order by t.rank, t.shard_id)
     from (
       select o.shard_id,
              case r.code when 'U' then 0 when 'R' then 1 else 2 end as rank
       from owned o
       join public.shards sh on sh.id = o.shard_id
       join public.rarities r on r.id = sh.rarity_id
       where o.user_id = p.id
       order by rank, o.shard_id
       limit 6
     ) t),
    '{}'
  ) as showcase_ids,
  coalesce(p.card_style, p.showcase_style) as card_style,
  p.card_background
from public.profiles p
where p.is_public and p.username is not null;

-- Replacing a view keeps its grants, but restate them to be sure.
revoke all on public.collector_cards from anon, authenticated;
grant select on public.collector_cards to anon, authenticated;
