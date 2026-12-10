-- =============================================================================
-- Offers: copies collectors put up for trade or sale
-- =============================================================================
--
-- Shardfolio stays a meeting place: an offer says "I have this for trade
-- (or for sale, at about this price)", and the market panel lists who has a
-- shard on offer. Deals happen between collectors, off the site.

-- qty_for_trade (already in the schema) becomes how many copies are offered.
alter table public.user_shards
  add column offer text check (offer in ('trade', 'sale', 'either')),
  add column asking_price numeric(8, 2)
    check (asking_price is null or (asking_price > 0 and asking_price < 100000));
-- Copies already marked for trade (none from the site so far) stay offered.
update public.user_shards set offer = 'trade' where qty_for_trade > 0;
alter table public.user_shards
  add constraint user_shards_offer_copies check ((offer is null) = (qty_for_trade = 0)),
  add constraint user_shards_asking_price_for_sale
    check (asking_price is null or offer in ('sale', 'either'));

-- Where a collector ships from (ISO country code), shown with their offers.
alter table public.profiles
  add column ships_from text check (ships_from ~ '^[A-Z]{2}$');
grant update (ships_from) on public.profiles to authenticated;

-- Who has a shard on offer. Runs with the caller's rights, so it shows
-- exactly what user_shards and profiles already let them see, and keeps to
-- public collectors (your own private offers don't list you).
create view public.shard_offers
with (security_invoker = true)
as
select
  us.shard_id,
  p.username,
  p.display_name,
  p.avatar_url,
  p.ships_from,
  us.offer,
  us.qty_for_trade as quantity,
  us.asking_price,
  us.updated_at,
  coalesce(us.user_id = (select auth.uid()), false) as is_mine
from public.user_shards us
join public.profiles p on p.id = us.user_id
where us.offer is not null
  and us.qty_owned > 0
  and p.is_public
  and p.username is not null;

revoke all on public.shard_offers from anon, authenticated;
grant select on public.shard_offers to anon, authenticated;

-- Trade matching on the directory uses offers once a collector makes any.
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
  ) as wish_ids
from public.profiles p
where p.is_public and p.username is not null;

-- Replacing a view keeps its grants, but restate them to be sure.
revoke all on public.collector_cards from anon, authenticated;
grant select on public.collector_cards to anon, authenticated;
