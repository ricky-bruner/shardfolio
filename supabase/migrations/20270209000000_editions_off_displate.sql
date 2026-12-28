-- An edition doesn't stop existing when Displate takes its page down: people
-- still own it and hunt for it. Its row stays, marked page_gone, and an admin
-- can add ones whose page was gone before the sync ever saw it.

-- Null = no art: its page was gone and nobody knows where the picture is.
alter table public.editions alter column image_url drop not null;
-- Displate no longer has a page for it.
alter table public.editions add column if not exists page_gone boolean not null default false;
-- Its facts came from an admin, not from Displate. The sync leaves it alone.
alter table public.editions add column if not exists by_hand boolean not null default false;
-- How much of released_at is known; the rest is the start of that month or year.
alter table public.editions add column if not exists released_to text not null default 'day';
-- When something its built page shows last changed, other than its stock.
alter table public.editions add column if not exists changed_at timestamptz;

alter table public.editions drop constraint if exists editions_released_to_check;
alter table public.editions add constraint editions_released_to_check
  check (released_to in ('day', 'month', 'year'));
alter table public.editions drop constraint if exists editions_art_check;
alter table public.editions add constraint editions_art_check check (image_url is not null or by_hand);

-- -----------------------------------------------------------------------------
-- The sync
-- -----------------------------------------------------------------------------

-- As before, plus: a rebuild is also due when a page has gone (or come back)
-- or an admin has changed one of theirs.
create or replace function public.edition_sync_plan()
returns table (fill boolean, discover boolean, rebuild boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    not exists (select 1 from public.editions where not by_hand) and not exists (select 1 from public.edition_queue),
    not exists (select 1 from public.edition_sync_runs
                where discovered and started_at > now() - interval '23 hours'),
    not exists (select 1 from public.edition_queue where tries < 3)
      and exists (select 1 from public.editions e
                  where greatest(e.created_at, e.changed_at) > coalesce(
                    (select max(finished_at) from public.edition_sync_runs where rebuilt), '-infinity'));
$$;

-- As before, plus: every page is looked at again now and then, to notice when
-- Displate takes one down (monthly) or puts it back (weekly). Ones added by
-- hand have no page to read.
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
     where not e.by_hand and e.checked_at < now() - interval '23 hours'
       and (e.status in ('upcoming', 'active')
            or e.displate_id = (select l.displate_id from public.editions l
                                where not l.by_hand and not l.page_gone
                                order by l.released_at desc limit 1)))
    union all
    (select q.displate_id, 1, q.tries from public.edition_queue q where q.tries < 3)
    union all
    (select e.displate_id, 2, 0 from public.editions e where e.photos is null and not e.by_hand)
    union all
    (select e.displate_id, 3, 0 from public.editions e
     where not e.by_hand
       and e.checked_at < now() - case when e.page_gone then interval '7 days' else interval '30 days' end)
  ) d
  group by d.displate_id
  order by min(d.ord), min(d.tries), d.displate_id desc
  limit least(greatest(how_many, 0), 100);
$$;

-- As before, plus: a page that can be read isn't gone (any more).
create or replace function public.save_edition(e jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  id bigint := (e ->> 'displate_id')::bigint;
  known boolean;
  pics text[] := case when jsonb_typeof(e -> 'photos') = 'array'
                      then array(select jsonb_array_elements_text(e -> 'photos')) end;
begin
  select exists (select 1 from public.editions x where x.displate_id = id) into known;
  if known and cardinality(pics) = 0 then
    select coalesce(x.photos, '{}') into pics from public.editions x where x.displate_id = id;
  end if;
  insert into public.editions as t
    (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status,
     released_at, ends_at, size_code, long_cm, short_cm, orientation, price_cents, currency, features, image_url, photos)
  values
    (id, e ->> 'title', e ->> 'tier', e ->> 'maker_name', e ->> 'maker_nick', (e ->> 'licensed')::boolean,
     (e ->> 'run_size')::integer, (e ->> 'amount_left')::integer, e ->> 'status',
     (e ->> 'released_at')::timestamptz, (e ->> 'ends_at')::timestamptz, e ->> 'size_code',
     (e ->> 'long_cm')::numeric, (e ->> 'short_cm')::numeric, e ->> 'orientation',
     (e ->> 'price_cents')::integer, e ->> 'currency',
     array(select jsonb_array_elements_text(coalesce(e -> 'features', '[]'::jsonb))), e ->> 'image_url', pics)
  on conflict (displate_id) do update set
    title = excluded.title, tier = excluded.tier, maker_name = excluded.maker_name,
    maker_nick = excluded.maker_nick, licensed = excluded.licensed, run_size = excluded.run_size,
    amount_left = excluded.amount_left, status = excluded.status, released_at = excluded.released_at,
    ends_at = excluded.ends_at, size_code = excluded.size_code, long_cm = excluded.long_cm,
    short_cm = excluded.short_cm, orientation = excluded.orientation,
    price_cents = coalesce(t.price_cents, excluded.price_cents),
    currency = case when t.price_cents is null then excluded.currency else t.currency end,
    features = excluded.features, image_url = excluded.image_url, checked_at = now(),
    page_gone = false,
    changed_at = case when t.page_gone then now() else t.changed_at end,
    photos = coalesce(excluded.photos, t.photos),
    glow_photo = case when t.glow_photo = '' or t.glow_photo = any (coalesce(excluded.photos, t.photos))
                      then t.glow_photo end,
    uv_photo = case when t.uv_photo = '' or t.uv_photo = any (coalesce(excluded.photos, t.photos))
                    then t.uv_photo end;
  delete from public.edition_queue q where q.displate_id = id;
  return case when known then 'updated' else 'added' end;
end;
$$;

-- As before, plus: remember that the page is gone.
create or replace function public.miss_edition(id bigint, why text, gone boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.edition_queue set tries = tries + 1, last_error = left(why, 300) where displate_id = id;
  update public.editions
  set checked_at = now(),
      photos = coalesce(photos, '{}'),
      status = case when gone and status in ('upcoming', 'active') then 'ended' else status end,
      changed_at = case when gone and not page_gone then now() else changed_at end,
      page_gone = page_gone or gone
  where displate_id = id and not by_hand;
$$;

-- -----------------------------------------------------------------------------
-- Admins
-- -----------------------------------------------------------------------------

-- Add an edition Displate no longer has a page for, or (with its id) change
-- one added this way. Returns its id: Displate's own number when that's known,
-- otherwise one from 9000000001 up, far above any of theirs.
create or replace function public.admin_save_edition(e jsonb, id bigint default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text := btrim(e ->> 'title');
  maker text := btrim(e ->> 'maker_name');
  kind text := e ->> 'tier';
  run integer := (e ->> 'run_size')::integer;
  known_to text := coalesce(e ->> 'released_to', 'day');
  released timestamptz;
  number bigint := (e ->> 'displate_id')::bigint;
begin
  perform public.require_admin();
  if coalesce(name, '') = '' or coalesce(maker, '') = '' then raise exception 'Give its name and who made it'; end if;
  if kind is null or kind not in ('standard', 'ultra') then raise exception 'Say whether it''s an LE or a ULE'; end if;
  if run is null or run not between 1 and 100000 then raise exception 'Give how many were made'; end if;
  if known_to not in ('day', 'month', 'year') then raise exception 'Unknown kind of date'; end if;
  released := date_trunc(known_to, (e ->> 'released')::date::timestamp) at time zone 'Europe/Warsaw';
  if released is null then raise exception 'Give when it was released'; end if;
  if released > now() then raise exception 'Its release date is in the future'; end if;
  if exists (select 1 from public.editions x
             where lower(name) in (lower(x.title), lower(x.display_name)) and lower(x.maker_name) = lower(maker)
               and x.displate_id is distinct from id) then
    raise exception 'There''s already an edition with that name by %', maker;
  end if;

  if id is not null then
    update public.editions x
    set title = name, maker_name = maker, tier = kind, run_size = run,
        licensed = coalesce((e ->> 'licensed')::boolean, false),
        status = case when (e ->> 'sold_out')::boolean then 'sold_out' else 'ended' end,
        released_at = released, released_to = known_to,
        orientation = coalesce(e ->> 'orientation', 'portrait'), image_url = e ->> 'image_url',
        size_code = case when kind = 'ultra' then 'L' else 'M' end,
        long_cm = case when kind = 'ultra' then 67.5 else 45 end,
        short_cm = case when kind = 'ultra' then 48 else 32 end,
        changed_at = now()
    where x.displate_id = id and x.by_hand;
    if not found then raise exception 'Only editions added by hand can be changed'; end if;
    return id;
  end if;

  if number is null then
    perform pg_advisory_xact_lock(hashtext('admin_save_edition'));
    select greatest(max(x.displate_id), 9000000000) + 1 into number from public.editions x;
  elsif number not between 1 and 8999999999 then
    raise exception 'That isn''t a Displate edition number';
  elsif exists (select 1 from public.editions x where x.displate_id = number) then
    raise exception 'That edition is already here';
  end if;
  -- Every Limited Edition so far is Displate's M, and every Ultra its L.
  insert into public.editions
    (displate_id, title, tier, maker_name, licensed, run_size, amount_left, status, released_at, released_to,
     size_code, long_cm, short_cm, orientation, image_url, photos, page_gone, by_hand)
  values
    (number, name, kind, maker, coalesce((e ->> 'licensed')::boolean, false), run, 0,
     case when (e ->> 'sold_out')::boolean then 'sold_out' else 'ended' end, released, known_to,
     case when kind = 'ultra' then 'L' else 'M' end,
     case when kind = 'ultra' then 67.5 else 45 end,
     case when kind = 'ultra' then 48 else 32 end,
     coalesce(e ->> 'orientation', 'portrait'), e ->> 'image_url', '{}', true, true);
  delete from public.edition_queue q where q.displate_id = number;
  return number;
end;
$$;
revoke execute on function public.admin_save_edition(jsonb, bigint) from public, anon;
grant execute on function public.admin_save_edition(jsonb, bigint) to authenticated;
