-- Community cards count Limited Editions: how many, a few to show off, and
-- marking or wishing for one counts as being active. Otherwise as before.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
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
    (select max(us.updated_at) from public.user_shards us where us.user_id = p.id),
    (select max(c.updated_at) from public.user_editions c where c.user_id = p.id),
    (select max(w.created_at) from public.edition_wishes w where w.user_id = p.id)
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
  p.card_background,
  -- What they offer for trade; collectors who haven't offered anything yet
  -- count every duplicate, as before.
  coalesce(
    case when exists (select 1 from public.user_shards x
                      where x.user_id = p.id and x.offer is not null)
      then (select array_agg(us.shard_id order by us.shard_id) from public.user_shards us
            where us.user_id = p.id and us.offer in ('trade', 'either'))
      else (select array_agg(us.shard_id order by us.shard_id) from public.user_shards us
            where us.user_id = p.id and us.qty_owned > 1)
    end,
    '{}'
  ) as spare_ids,
  coalesce(
    (select array_agg(us.shard_id order by us.shard_id) from public.user_shards us
     where us.user_id = p.id and us.on_wishlist),
    '{}'
  ) as wish_ids,
  -- Limited Editions: only copies they've put up for trade count as spare,
  -- since a second numbered copy isn't a duplicate the way a shard is.
  coalesce(
    (select array_agg(distinct c.displate_id) from public.user_editions c
     join public.editions e on e.displate_id = c.displate_id
     where c.user_id = p.id and c.offer in ('trade', 'either') and not e.hidden),
    '{}'
  ) as edition_spare_ids,
  coalesce(
    (select array_agg(w.displate_id order by w.displate_id) from public.edition_wishes w
     join public.editions e on e.displate_id = w.displate_id
     where w.user_id = p.id and not e.hidden),
    '{}'
  ) as edition_wish_ids,
  -- Left at none for collectors who hide that tab of their page.
  case when 'editions' = any(p.page_hidden_tabs) then 0 else (
    select count(distinct c.displate_id) from public.user_editions c
    join public.editions e on e.displate_id = c.displate_id
    where c.user_id = p.id and not e.hidden
  ) end::int as edition_count,
  -- For the card's art when there are no shards to show: Ultra Limited first,
  -- then the smallest runs.
  case when 'editions' = any(p.page_hidden_tabs) then '{}' else coalesce(
    (select array_agg(t.displate_id order by t.tier desc, t.run_size, t.displate_id)
     from (
       select distinct e.displate_id, (e.tier = 'ultra')::int as tier, e.run_size
       from public.user_editions c join public.editions e on e.displate_id = c.displate_id
       where c.user_id = p.id and not e.hidden
       order by tier desc, e.run_size, e.displate_id
       limit 3
     ) t),
    '{}'
  ) end as edition_showcase_ids
from public.profiles p
where p.is_public and p.username is not null;
revoke all on public.collector_cards from anon, authenticated;
grant select on public.collector_cards to anon, authenticated;
