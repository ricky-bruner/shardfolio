-- Displate's own photos of an edition, as links to their CDN. Some show the
-- plate glowing in the dark or under a blacklight, but nothing says which:
-- an admin picks those, and the edition's page shows them with its switches.

-- Null = its page hasn't been read for photos yet.
alter table public.editions add column if not exists photos text[];
-- One of `photos`; '' = an admin looked and none of them shows it.
alter table public.editions add column if not exists glow_photo text;
alter table public.editions add column if not exists uv_photo text;

alter table public.editions drop constraint if exists editions_photos_check;
alter table public.editions add constraint editions_photos_check check (
  cardinality(photos) <= 12
  and array_to_string(photos, ' ', '?')
    ~ '^((^| )https://cdn\.displate\.com/static\.displate\.com/[0-9]+x[0-9]+/limited/[A-Za-z0-9_/-]+\.jpg)*$'
);
alter table public.editions drop constraint if exists editions_glow_photo_check;
alter table public.editions add constraint editions_glow_photo_check
  check (glow_photo is null or glow_photo = '' or coalesce(glow_photo = any (photos), false));
alter table public.editions drop constraint if exists editions_uv_photo_check;
alter table public.editions add constraint editions_uv_photo_check
  check (uv_photo is null or uv_photo = '' or coalesce(uv_photo = any (photos), false));

grant update (glow_photo, uv_photo) on public.editions to authenticated;

-- As before, plus: plates that glow or react to a blacklight are read once
-- more for their photos, after everything else.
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
    union all
    (select e.displate_id, 2, 0
     from public.editions e
     where e.photos is null
       and array_to_string(e.features, ' ') ~* '(glow|phosphor|\muv\M|black ?light|fluorescent)')
  ) d
  group by d.displate_id
  order by min(d.ord), min(d.tries), d.displate_id desc
  limit least(greatest(how_many, 0), 100);
$$;

-- As before, plus the photos. Known photos are kept if a page stops listing
-- them; a picked one that's gone from the page is picked again.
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
    photos = coalesce(excluded.photos, t.photos),
    glow_photo = case when t.glow_photo = '' or t.glow_photo = any (coalesce(excluded.photos, t.photos))
                      then t.glow_photo end,
    uv_photo = case when t.uv_photo = '' or t.uv_photo = any (coalesce(excluded.photos, t.photos))
                    then t.uv_photo end;
  delete from public.edition_queue q where q.displate_id = id;
  return case when known then 'updated' else 'added' end;
end;
$$;

-- As before, plus: a known edition whose page can't be read isn't asked for
-- photos again and again.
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
      status = case when gone and status in ('upcoming', 'active') then 'ended' else status end
  where displate_id = id;
$$;
