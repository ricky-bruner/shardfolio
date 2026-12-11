-- eBay lots: one listing selling several named shards together. Matched by
-- hand only (the matcher picks one best match). A lot lists its shards in
-- lot_shard_ids; its price is for the whole lot and never counts as any one
-- shard's price.

alter table public.ebay_listings
  add column if not exists lot_shard_ids bigint[] check (cardinality(lot_shard_ids) between 2 and 50);
alter table public.ebay_manual_matches
  add column if not exists lot_shard_ids bigint[] check (cardinality(lot_shard_ids) between 2 and 50);

create index if not exists ebay_listings_lot on public.ebay_listings using gin (lot_shard_ids)
  where lot_shard_ids is not null;

-- A hand match is now one of: a shard, a set, or a lot.
alter table public.ebay_listings drop constraint if exists ebay_listings_match_shape;
alter table public.ebay_listings
  add constraint ebay_listings_match_shape check (
    case matched_by
      when 'set' then shard_id is null and set_id is not null and lot_shard_ids is null
      when 'manual' then num_nonnulls(shard_id, set_id, lot_shard_ids) = 1 and (set_id is not null or set_rarity is null)
      else (shard_id is null) = (matched_by is null) and set_id is null and set_rarity is null and lot_shard_ids is null
    end
  );

alter table public.ebay_manual_matches drop constraint if exists ebay_manual_matches_shape;
alter table public.ebay_manual_matches
  add constraint ebay_manual_matches_shape check (
    case
      when ignored then num_nonnulls(shard_id, set_id, set_rarity, lot_shard_ids) = 0
      else num_nonnulls(shard_id, set_id, lot_shard_ids) = 1 and (set_id is not null or set_rarity is null)
    end
  );

-- The match function takes a lot too; the old five-argument version goes.
drop function if exists public.admin_match_listing(text, bigint, bigint, text, boolean);

create or replace function public.admin_match_listing(
  p_item_id    text,
  p_shard_id   bigint default null,
  p_set_id     bigint default null,
  p_set_rarity text default null,
  p_ignore     boolean default false,
  p_lot        bigint[] default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  lot bigint[];
begin
  if not public.is_admin() then
    raise exception 'only admins can match listings';
  end if;

  if not p_ignore and p_shard_id is null and p_set_id is null then
    select array_agg(distinct x order by x) into lot from unnest(p_lot) x;
    if coalesce(cardinality(lot), 0) < 2 then
      raise exception 'a lot needs at least two different shards';
    end if;
    if exists (select 1 from unnest(lot) x where not exists (select 1 from public.shards s where s.id = x)) then
      raise exception 'a lot can only hold shards in the catalog';
    end if;
  end if;

  insert into public.ebay_manual_matches (item_id, shard_id, set_id, set_rarity, lot_shard_ids, ignored, decided_by)
  values (
    p_item_id,
    case when p_ignore then null else p_shard_id end,
    case when p_ignore or p_shard_id is not null then null else p_set_id end,
    case when p_ignore or p_shard_id is not null then null else p_set_rarity end,
    lot,
    p_ignore,
    auth.uid()
  )
  on conflict (item_id) do update set
    shard_id = excluded.shard_id, set_id = excluded.set_id, set_rarity = excluded.set_rarity,
    lot_shard_ids = excluded.lot_shard_ids, ignored = excluded.ignored, decided_by = excluded.decided_by;

  update public.ebay_listings l
  set shard_id = m.shard_id,
      set_id = m.set_id,
      set_rarity = m.set_rarity,
      lot_shard_ids = m.lot_shard_ids,
      matched_by = case when m.ignored then null else 'manual' end
  from public.ebay_manual_matches m
  where m.item_id = p_item_id and l.item_id = p_item_id;
end;
$$;

create or replace function public.admin_clear_listing_match(p_item_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only admins can match listings';
  end if;
  delete from public.ebay_manual_matches where item_id = p_item_id;
  update public.ebay_listings
  set shard_id = null, set_id = null, set_rarity = null, lot_shard_ids = null, matched_by = null
  where item_id = p_item_id;
end;
$$;

revoke execute on function public.admin_match_listing(text, bigint, bigint, text, boolean, bigint[]) from public, anon;
grant execute on function public.admin_match_listing(text, bigint, bigint, text, boolean, bigint[]) to authenticated;
