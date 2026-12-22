-- Limited and Ultra Limited Edition Displates: their own catalog, apart from
-- shards. Facts only, read from Displate's public edition pages by the
-- `edition-sync` function; images stay on Displate's CDN.

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

-- Editions released as a group, such as a "1 of 3". Named by an admin.
create table if not exists public.edition_series (
  id         bigint generated always as identity primary key,
  name       text not null unique check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.editions (
  -- Displate's own number: displate.com/limited-edition/displate/<id>
  displate_id   bigint primary key check (displate_id > 0),
  title         text not null check (char_length(title) between 1 and 200),
  -- An admin's correction; the sync never touches it.
  display_name  text check (char_length(btrim(display_name)) between 1 and 200),
  tier          text not null check (tier in ('standard', 'ultra')),
  -- Who it's by: a licensed brand, or an artist (and their Displate name).
  maker_name    text not null check (char_length(maker_name) between 1 and 160),
  maker_nick    text check (maker_nick ~ '^[A-Za-z0-9_.-]{1,80}$'),
  licensed      boolean not null,
  run_size      integer not null check (run_size between 1 and 100000),
  amount_left   integer not null check (amount_left >= 0),
  -- upcoming, active, sold_out, or ended (its sale closed with copies left)
  status        text not null check (status in ('upcoming', 'active', 'sold_out', 'ended')),
  released_at   timestamptz not null,
  ends_at       timestamptz,
  -- Displate's size letter, and the plate's long and short sides.
  size_code     text check (size_code ~ '^[A-Z]{1,3}$'),
  long_cm       numeric(5, 1) check (long_cm > 0),
  short_cm      numeric(5, 1) check (short_cm > 0),
  orientation   text not null default 'portrait' check (orientation in ('portrait', 'landscape')),
  -- Displate's store price when first read, in whole cents.
  price_cents   integer check (price_cents > 0),
  currency      text check (currency ~ '^[A-Z]{3}$'),
  -- Special finishes, such as "3D-printed clouds".
  features      text[] not null default '{}' check (cardinality(features) <= 12),
  image_url     text not null
                check (image_url ~ '^https://cdn\.displate\.com/static\.displate\.com/[0-9]+x[0-9]+/limited/[A-Za-z0-9_/-]+\.jpg$'),
  series_id     bigint references public.edition_series (id) on delete set null,
  series_no     smallint check (series_no between 1 and 50),
  hidden        boolean not null default false,
  checked_at    timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists editions_released_idx on public.editions (released_at desc);
create index if not exists editions_series_idx on public.editions (series_id) where series_id is not null;
drop trigger if exists set_updated_at on public.editions;
create trigger set_updated_at before update on public.editions
  for each row execute function public.set_updated_at();

-- Editions found but not read yet. A page that keeps failing is given up on
-- after three tries (an admin can add it again).
create table if not exists public.edition_queue (
  displate_id bigint primary key check (displate_id > 0),
  tries       smallint not null default 0,
  last_error  text check (char_length(last_error) <= 300),
  found_at    timestamptz not null default now()
);

create table if not exists public.edition_sync_runs (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null,
  finished_at timestamptz not null default now(),
  -- Looked through Displate's sitemaps for editions on this run.
  discovered  boolean not null default false,
  read        integer not null default 0 check (read >= 0),
  added       integer not null default 0 check (added >= 0),
  failed      integer not null default 0 check (failed >= 0),
  -- Started a site rebuild, so new editions get their pages.
  rebuilt     boolean not null default false,
  error       text check (char_length(error) <= 2000)
);
create index if not exists edition_sync_runs_started_idx on public.edition_sync_runs (started_at desc);

-- -----------------------------------------------------------------------------
-- Access: everyone reads what isn't hidden; admins correct names, series and
-- hiding, never the facts read from Displate.
-- -----------------------------------------------------------------------------
alter table public.editions enable row level security;
alter table public.edition_series enable row level security;
alter table public.edition_queue enable row level security;
alter table public.edition_sync_runs enable row level security;
revoke all on public.editions, public.edition_series, public.edition_queue, public.edition_sync_runs
  from anon, authenticated;

grant select on public.editions, public.edition_series to anon, authenticated;
grant update (display_name, series_id, series_no, hidden) on public.editions to authenticated;
grant insert (name), update (name), delete on public.edition_series to authenticated;

drop policy if exists "editions: read" on public.editions;
create policy "editions: read" on public.editions
  for select to anon, authenticated using (not hidden or (select public.is_admin()));
drop policy if exists "editions: admins correct" on public.editions;
create policy "editions: admins correct" on public.editions
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "edition series: read" on public.edition_series;
create policy "edition series: read" on public.edition_series
  for select to anon, authenticated using (true);
drop policy if exists "edition series: admins add" on public.edition_series;
create policy "edition series: admins add" on public.edition_series
  for insert to authenticated with check ((select public.is_admin()));
drop policy if exists "edition series: admins rename" on public.edition_series;
create policy "edition series: admins rename" on public.edition_series
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "edition series: admins delete" on public.edition_series;
create policy "edition series: admins delete" on public.edition_series
  for delete to authenticated using ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- The sync (service_role only)
-- -----------------------------------------------------------------------------

-- What this run should do: fill = nothing known yet, so go through every
-- sitemap; discover = a day since the last look for new ones; rebuild = there
-- are editions without pages and none still waiting to be read.
create or replace function public.edition_sync_plan()
returns table (fill boolean, discover boolean, rebuild boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    not exists (select 1 from public.editions) and not exists (select 1 from public.edition_queue),
    not exists (select 1 from public.edition_sync_runs
                where discovered and started_at > now() - interval '23 hours'),
    not exists (select 1 from public.edition_queue where tries < 3)
      and exists (select 1 from public.editions e
                  where e.created_at > coalesce(
                    (select max(finished_at) from public.edition_sync_runs where rebuilt), '-infinity'));
$$;

-- Add editions to read. Known ones are left alone. Returns how many were new.
create or replace function public.queue_editions(ids bigint[])
returns integer
language sql
security definer
set search_path = ''
as $$
  with added as (
    insert into public.edition_queue (displate_id)
    select distinct i from unnest(ids) i
    where i > 0 and not exists (select 1 from public.editions e where e.displate_id = i)
    on conflict do nothing
    returning 1
  )
  select count(*)::integer from added;
$$;

-- Pages to read now: new ones first (newest first), then current drops once a
-- day. The latest edition is always included, because every edition page also
-- lists what's on sale and coming up, which is how new drops are found.
create or replace function public.editions_to_read(how_many integer)
returns table (displate_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select d.displate_id from (
    (select e.displate_id, 0 as ord, 0 as tries
     from public.editions e
     where e.checked_at < now() - interval '23 hours'
       and (e.status in ('upcoming', 'active')
            or e.displate_id = (select l.displate_id from public.editions l order by l.released_at desc limit 1)))
    union all
    (select q.displate_id, 1, q.tries from public.edition_queue q where q.tries < 3)
  ) d
  order by d.ord, d.tries, d.displate_id desc
  limit least(greatest(how_many, 0), 100);
$$;

-- Save what a page said. Returns 'added' or 'updated'. An admin's name,
-- series and hiding are never touched, and the first price read is kept.
create or replace function public.save_edition(e jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  id bigint := (e ->> 'displate_id')::bigint;
  known boolean;
begin
  select exists (select 1 from public.editions x where x.displate_id = id) into known;
  insert into public.editions as t
    (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status,
     released_at, ends_at, size_code, long_cm, short_cm, orientation, price_cents, currency, features, image_url)
  values
    (id, e ->> 'title', e ->> 'tier', e ->> 'maker_name', e ->> 'maker_nick', (e ->> 'licensed')::boolean,
     (e ->> 'run_size')::integer, (e ->> 'amount_left')::integer, e ->> 'status',
     (e ->> 'released_at')::timestamptz, (e ->> 'ends_at')::timestamptz, e ->> 'size_code',
     (e ->> 'long_cm')::numeric, (e ->> 'short_cm')::numeric, e ->> 'orientation',
     (e ->> 'price_cents')::integer, e ->> 'currency',
     array(select jsonb_array_elements_text(coalesce(e -> 'features', '[]'::jsonb))), e ->> 'image_url')
  on conflict (displate_id) do update set
    title = excluded.title, tier = excluded.tier, maker_name = excluded.maker_name,
    maker_nick = excluded.maker_nick, licensed = excluded.licensed, run_size = excluded.run_size,
    amount_left = excluded.amount_left, status = excluded.status, released_at = excluded.released_at,
    ends_at = excluded.ends_at, size_code = excluded.size_code, long_cm = excluded.long_cm,
    short_cm = excluded.short_cm, orientation = excluded.orientation,
    price_cents = coalesce(t.price_cents, excluded.price_cents),
    currency = case when t.price_cents is null then excluded.currency else t.currency end,
    features = excluded.features, image_url = excluded.image_url, checked_at = now();
  delete from public.edition_queue q where q.displate_id = id;
  return case when known then 'updated' else 'added' end;
end;
$$;

-- A page that couldn't be read. A waiting one uses up a try; a known one
-- keeps its last facts and is looked at again tomorrow, unless Displate has
-- taken the page down, which ends its sale.
create or replace function public.miss_edition(id bigint, why text, gone boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.edition_queue set tries = tries + 1, last_error = left(why, 300) where displate_id = id;
  update public.editions
  set checked_at = now(),
      status = case when gone and status in ('upcoming', 'active') then 'ended' else status end
  where displate_id = id;
$$;

create or replace function public.log_edition_sync_run(
  started timestamptz, discovered boolean, read integer, added integer, failed integer, rebuilt boolean, failure text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.edition_sync_runs (started_at, discovered, read, added, failed, rebuilt, error)
  values (started, discovered, read, added, failed, rebuilt, left(failure, 2000));
  -- Keep the last rebuild, however old: edition_sync_plan() counts from it.
  delete from public.edition_sync_runs r
  where r.started_at < now() - interval '60 days'
    and r.id is distinct from (select max(id) from public.edition_sync_runs where rebuilt);
$$;

revoke execute on function public.edition_sync_plan() from public, anon, authenticated;
revoke execute on function public.queue_editions(bigint[]) from public, anon, authenticated;
revoke execute on function public.editions_to_read(integer) from public, anon, authenticated;
revoke execute on function public.save_edition(jsonb) from public, anon, authenticated;
revoke execute on function public.miss_edition(bigint, text, boolean) from public, anon, authenticated;
revoke execute on function public.log_edition_sync_run(timestamptz, boolean, integer, integer, integer, boolean, text)
  from public, anon, authenticated;
grant execute on function public.edition_sync_plan() to service_role;
grant execute on function public.queue_editions(bigint[]) to service_role;
grant execute on function public.editions_to_read(integer) to service_role;
grant execute on function public.save_edition(jsonb) to service_role;
grant execute on function public.miss_edition(bigint, text, boolean) to service_role;
grant execute on function public.log_edition_sync_run(timestamptz, boolean, integer, integer, integer, boolean, text)
  to service_role;

-- -----------------------------------------------------------------------------
-- Admins
-- -----------------------------------------------------------------------------

-- How the sync is going: recent runs, how many wait, and pages given up on.
create or replace function public.admin_edition_sync()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'waiting', (select count(*) from public.edition_queue where tries < 3),
    'given_up', coalesce((
      select jsonb_agg(jsonb_build_object('displate_id', q.displate_id, 'error', q.last_error) order by q.displate_id)
      from public.edition_queue q where q.tries >= 3), '[]'::jsonb),
    'runs', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.started_at desc)
      from (select started_at, finished_at, discovered, read, added, failed, rebuilt, error
            from public.edition_sync_runs order by started_at desc limit 10) r), '[]'::jsonb)
  );
end;
$$;

-- Add one by its Displate number, or try a failed one again.
create or replace function public.admin_queue_edition(id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if id is null or id <= 0 then raise exception 'That isn''t a Displate edition number'; end if;
  if exists (select 1 from public.editions e where e.displate_id = id) then
    raise exception 'That edition is already here';
  end if;
  insert into public.edition_queue (displate_id) values (id)
  on conflict (displate_id) do update set tries = 0, last_error = null;
end;
$$;

revoke execute on function public.admin_edition_sync() from public, anon;
revoke execute on function public.admin_queue_edition(bigint) from public, anon;
grant execute on function public.admin_edition_sync() to authenticated;
grant execute on function public.admin_queue_edition(bigint) to authenticated;
