-- Live eBay listings for Limited Editions.
--
-- Filled by the same ebay-sync job as the shards' ebay_listings, and kept
-- apart like everything else about editions. The job matches titles by name
-- and run; what it can't place is kept for admins only, who can match it.
-- As with shards, nothing about sellers is stored, photos stay on eBay's
-- servers, and listings go once they end.
--
-- Run once in the Supabase SQL Editor after the earlier migrations, before
-- deploying the new ebay-sync.

create table public.edition_listings (
  item_id       text primary key check (item_id ~ '^v1\|[0-9]+\|[0-9]+$'),
  displate_id   bigint references public.editions (displate_id) on delete set null,
  matched_by    text check (matched_by in ('name', 'manual')),
  title         text not null check (length(title) between 1 and 200),
  price         numeric(10, 2) not null check (price >= 0),
  currency      text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  shipping      numeric(10, 2) check (shipping >= 0),
  price_usd     numeric(10, 2) check (price_usd >= 0),
  shipping_usd  numeric(10, 2) check (shipping_usd >= 0),
  auction       boolean not null default false,
  best_offer    boolean not null default false,
  ends_at       timestamptz,
  listed_at     timestamptz,
  country       text check (country ~ '^[A-Z]{2}$'),
  url           text not null check (url ~ '^https://www\.ebay\.(com|co\.uk|de|fr|it|es)/itm/[0-9]+$'),
  image_url     text check (image_url ~ '^https://i\.ebayimg\.com/'),
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index edition_listings_edition on public.edition_listings (displate_id) where displate_id is not null;

alter table public.edition_listings enable row level security;
create policy "edition listings: matched ones are public" on public.edition_listings
  for select using (displate_id is not null or (select public.is_admin()));
revoke all on public.edition_listings from anon, authenticated;
grant select on public.edition_listings to anon, authenticated;

-- An admin's decision about a listing wins over the matcher, and goes when
-- the listing ends.
create table public.edition_manual_matches (
  item_id     text primary key references public.edition_listings (item_id) on delete cascade,
  -- Null: not one Limited Edition (a lot, a frame, something else).
  displate_id bigint references public.editions (displate_id) on delete cascade,
  decided_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.edition_manual_matches enable row level security;
create policy "edition matches: admins read" on public.edition_manual_matches
  for select to authenticated using ((select public.is_admin()));
revoke all on public.edition_manual_matches from anon, authenticated;
grant select on public.edition_manual_matches to authenticated;

-- Names sellers use that aren't the edition's own.
create table public.edition_aliases (
  id          bigint generated always as identity primary key,
  displate_id bigint not null references public.editions (displate_id) on delete cascade,
  alias       text not null check (length(btrim(alias)) between 3 and 80),
  created_at  timestamptz not null default now()
);
create unique index edition_aliases_once on public.edition_aliases (displate_id, lower(alias));
alter table public.edition_aliases enable row level security;
create policy "edition nicknames: admins read" on public.edition_aliases
  for select to authenticated using ((select public.is_admin()));
create policy "edition nicknames: admins add" on public.edition_aliases
  for insert to authenticated with check ((select public.is_admin()));
create policy "edition nicknames: admins remove" on public.edition_aliases
  for delete to authenticated using ((select public.is_admin()));
revoke all on public.edition_aliases from anon, authenticated;
grant select, insert (displate_id, alias), delete on public.edition_aliases to authenticated;

-- Seen on eBay. Matches nothing on a database without the editions loaded.
insert into public.edition_aliases (displate_id, alias)
select displate_id, 'Nuka-Cola Cherry Girl' from public.editions where title = 'Nuka Cherry Girl'
on conflict do nothing;

-- The job runs as the service role.
grant select, insert, update, delete on public.edition_listings to service_role;
grant select on public.edition_manual_matches, public.edition_aliases to service_role;

-- Match a listing to an edition, or (with no edition) mark it as not one.
create function public.admin_match_edition_listing(p_item_id text, p_displate_id bigint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  insert into public.edition_manual_matches (item_id, displate_id, decided_by)
  values (p_item_id, p_displate_id, auth.uid())
  on conflict (item_id) do update set displate_id = excluded.displate_id, decided_by = excluded.decided_by;
  update public.edition_listings
  set displate_id = p_displate_id, matched_by = case when p_displate_id is not null then 'manual' end
  where item_id = p_item_id;
end;
$$;

-- Forget a decision; the next sync matches the listing on its own.
create function public.admin_clear_edition_match(p_item_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  delete from public.edition_manual_matches where item_id = p_item_id;
  update public.edition_listings set displate_id = null, matched_by = null where item_id = p_item_id;
end;
$$;
revoke execute on function public.admin_match_edition_listing(text, bigint) from public, anon;
revoke execute on function public.admin_clear_edition_match(text) from public, anon;
grant execute on function public.admin_match_edition_listing(text, bigint) to authenticated;
grant execute on function public.admin_clear_edition_match(text) to authenticated;

-- ---- The sync's log: how editions went, apart from shards, since one can
-- fail without the other.
alter table public.ebay_sync_runs
  add column edition_listings integer check (edition_listings >= 0),
  add column edition_matched  integer check (edition_matched >= 0),
  add column edition_error    text check (char_length(edition_error) <= 2000);

create or replace function public.admin_ebay_sync_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'runs', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.started_at desc)
      from (select id, started_at, finished_at, listings, matched, removed, error,
                   edition_listings, edition_matched, edition_error
            from public.ebay_sync_runs order by started_at desc limit 20) r
    ), '[]'::jsonb),
    'listings', (select count(*) from public.ebay_listings),
    'matched', (select count(*) from public.ebay_listings where matched_by is not null),
    'last_seen_at', (select max(last_seen_at) from public.ebay_listings)
  );
end;
$$;
