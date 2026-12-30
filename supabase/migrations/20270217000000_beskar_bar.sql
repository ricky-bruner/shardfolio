-- The Beskar Bar, an Event Exclusive shard sold on its own, and the event the
-- Star Wars Event Exclusives come from: San Diego Comic-Con 2026.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

do $$
declare
  ee smallint := (select id from public.drop_types where code = 'EE');
  sw bigint := (select id from public.creators where code = 'SW');
  con bigint;
  bar_set bigint;
  bar_design bigint;
  bar bigint;
begin
  -- A database without the catalog has nothing to add it to.
  if ee is null or sw is null then return; end if;

  insert into public.series (drop_type_id, name, code, release_date)
  values (ee, 'San Diego Comic-Con 2026', 'SDCC26', '2026-07-23')
  on conflict (drop_type_id, code) do update set name = excluded.name
  returning id into con;

  -- The three sets of five were each their own series. The sets, their pages and
  -- item codes stay; their old series are left empty, as an import expects them.
  update public.sets set series_id = con, sort_order = case slug
      when 'star-wars-helmet-graffiti' then 1 when 'star-wars-light-sabers' then 2 else 3 end
  where slug in ('star-wars-helmet-graffiti', 'star-wars-light-sabers', 'star-wars-stained-glass');

  insert into public.sets (series_id, creator_id, name, slug, sort_order)
  values (con, sw, 'Beskar Bar', 'star-wars-beskar-bar', 4)
  on conflict (slug) do update set series_id = excluded.series_id
  returning id into bar_set;

  -- Its art isn't on Displate, so it has no link there.
  insert into public.designs (set_id, design_no, name) values (bar_set, 1, 'Beskar Bar')
  on conflict (set_id, design_no) do update set name = excluded.name
  returning id into bar_design;

  insert into public.shards (design_id, rarity_id, item_code, variant_no, in_stock)
  values (bar_design, (select id from public.rarities where code = 'C'), 'SW-SWBB-C1-EE', 1, false)
  on conflict (item_code) do update set design_id = excluded.design_id
  returning id into bar;

  -- A generated recreation (public/art), until Displate adds the art.
  insert into public.shard_images (shard_id, source, url, storage_path, credit, is_primary)
  values (bar, 'hosted', 'https://shardfolio.com/art/beskar-bar.jpg', 'public/art/beskar-bar.jpg',
          'Recreation, not the official art', true)
  on conflict (shard_id) where is_primary do nothing;

  -- Sellers call it a Beskar shard, and no other shard has the word.
  insert into public.design_aliases (design_id, alias) values (bar_design, 'Beskar')
  on conflict do nothing;
end;
$$;

-- A shard sold on its own isn't a set to complete. Otherwise both as before.
create or replace function public.log_collector_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_set bigint;
  v_complete boolean;
begin
  if new.qty_owned = 0 or (tg_op = 'UPDATE' and old.qty_owned > 0) then
    return null;
  end if;

  insert into public.collector_events (user_id, kind, shard_id)
  values (new.user_id, 'added', new.shard_id);

  select d.set_id into v_set
  from public.shards sh
  join public.designs d on d.id = sh.design_id
  where sh.id = new.shard_id;

  if exists (
    select 1 from public.collector_events e
    where e.user_id = new.user_id and e.kind = 'completed' and e.set_id = v_set
  ) then
    return null;
  end if;

  with released as (
    select sh.id as shard_id, sh.design_id, sh.rarity_id
    from public.shards sh
    join public.designs d on d.id = sh.design_id
    join public.sets st on st.id = d.set_id
    join public.series se on se.id = st.series_id
    where d.set_id = v_set
      and sh.status not in ('teased', 'announced')
      and se.status not in ('teased', 'announced')
  ),
  shape as (
    select count(*) > count(distinct design_id) as multi from released
  ),
  grouped as (
    select r.shard_id,
           case when (select multi from shape) then r.rarity_id else 0 end as group_key
    from released r
  ),
  totals as (
    select group_key, count(*) as total from grouped group by group_key
  ),
  have as (
    select g.group_key, count(*) as n
    from grouped g
    join public.user_shards us
      on us.shard_id = g.shard_id and us.user_id = new.user_id and us.qty_owned > 0
    group by g.group_key
  )
  select exists (
    select 1 from have h join totals t using (group_key) where h.n = t.total
  ) and (select count(*) from released) > 1 into v_complete;

  if v_complete then
    insert into public.collector_events (user_id, kind, set_id)
    values (new.user_id, 'completed', v_set);
  end if;
  return null;
end;
$$;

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
    and (select count(*) from released r where r.set_id = og.set_id) > 1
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
