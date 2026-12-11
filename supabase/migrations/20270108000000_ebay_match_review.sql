-- eBay match review: an admin's decision about a listing (this shard, this
-- set, or "not a shard listing") wins over the automatic matcher. The sync
-- re-matches every listing each run, so decisions live in their own table and
-- the sync applies them; they go when the listing ends (cascade).

create table if not exists public.ebay_manual_matches (
  item_id    text primary key references public.ebay_listings (item_id) on delete cascade,
  shard_id   bigint references public.shards (id) on delete cascade,
  set_id     bigint references public.sets (id) on delete cascade,
  set_rarity text check (set_rarity in ('C', 'R', 'U')),
  ignored    boolean not null default false,
  decided_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ebay_manual_matches_shape check (
    case
      when ignored then shard_id is null and set_id is null and set_rarity is null
      when shard_id is not null then set_id is null and set_rarity is null
      else set_id is not null
    end
  )
);

drop trigger if exists set_updated_at on public.ebay_manual_matches;
create trigger set_updated_at before update on public.ebay_manual_matches
  for each row execute function public.set_updated_at();

alter table public.ebay_manual_matches enable row level security;
drop policy if exists "Admins read manual matches" on public.ebay_manual_matches;
create policy "Admins read manual matches" on public.ebay_manual_matches
  for select to authenticated using ((select public.is_admin()));
revoke all on public.ebay_manual_matches from anon, authenticated;
grant select on public.ebay_manual_matches to authenticated;

-- Listings matched by hand say so.
alter table public.ebay_listings drop constraint if exists ebay_listings_matched_by_check;
alter table public.ebay_listings drop constraint if exists ebay_listings_match_shape;
alter table public.ebay_listings
  add constraint ebay_listings_matched_by_check check (matched_by in ('code', 'name', 'set', 'manual')),
  add constraint ebay_listings_match_shape check (
    case matched_by
      when 'set' then shard_id is null and set_id is not null
      when 'manual' then (shard_id is null) <> (set_id is null) and (shard_id is null or set_rarity is null)
      else (shard_id is null) = (matched_by is null) and set_id is null and set_rarity is null
    end
  );

-- Record a decision and apply it to the listing now, so the site shows it
-- before the next sync. Pass a shard, or a set (rarity optional), or ignore.
create or replace function public.admin_match_listing(
  p_item_id    text,
  p_shard_id   bigint default null,
  p_set_id     bigint default null,
  p_set_rarity text default null,
  p_ignore     boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only admins can match listings';
  end if;

  insert into public.ebay_manual_matches (item_id, shard_id, set_id, set_rarity, ignored, decided_by)
  values (
    p_item_id,
    case when p_ignore then null else p_shard_id end,
    case when p_ignore or p_shard_id is not null then null else p_set_id end,
    case when p_ignore or p_shard_id is not null then null else p_set_rarity end,
    p_ignore,
    auth.uid()
  )
  on conflict (item_id) do update set
    shard_id = excluded.shard_id, set_id = excluded.set_id, set_rarity = excluded.set_rarity,
    ignored = excluded.ignored, decided_by = excluded.decided_by;

  update public.ebay_listings l
  set shard_id = m.shard_id,
      set_id = m.set_id,
      set_rarity = m.set_rarity,
      matched_by = case when m.ignored then null else 'manual' end
  from public.ebay_manual_matches m
  where m.item_id = p_item_id and l.item_id = p_item_id;
end;
$$;

-- Forget a decision; the listing goes back to unmatched until the next sync
-- matches it again on its own.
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
  set shard_id = null, set_id = null, set_rarity = null, matched_by = null
  where item_id = p_item_id;
end;
$$;

revoke execute on function public.admin_match_listing(text, bigint, bigint, text, boolean) from public, anon;
revoke execute on function public.admin_clear_listing_match(text) from public, anon;
grant execute on function public.admin_match_listing(text, bigint, bigint, text, boolean) to authenticated;
grant execute on function public.admin_clear_listing_match(text) to authenticated;
