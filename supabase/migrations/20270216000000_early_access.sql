-- Displate sells some copies about a day before a drop opens to everyone. Those
-- are "early": out as far as owning, offering and selling one goes. And around
-- its release a drop is read every hour, not once a day.
alter table public.editions drop constraint editions_status_check;
alter table public.editions add constraint editions_status_check
  check (status in ('upcoming', 'early', 'active', 'sold_out', 'ended'));

-- As before, plus the hourly look around a release.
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
       and (e.status in ('upcoming', 'early', 'active')
            or e.displate_id = (select l.displate_id from public.editions l
                                where not l.by_hand and not l.page_gone
                                order by l.released_at desc limit 1)))
    union all
    (select e.displate_id, 0, 0 from public.editions e
     where not e.by_hand and e.status in ('upcoming', 'early', 'active')
       and e.checked_at < now() - interval '50 minutes'
       and e.released_at between now() - interval '26 hours' and now() + interval '26 hours')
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

-- As before, plus: rebuild the site when one goes on sale or its date moves.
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
     released_at, ends_at, size_code, long_cm, short_cm, orientation, price_cents, currency, features, image_url, photos,
     event)
  values
    (id, e ->> 'title', e ->> 'tier', e ->> 'maker_name', e ->> 'maker_nick', (e ->> 'licensed')::boolean,
     (e ->> 'run_size')::integer, (e ->> 'amount_left')::integer, e ->> 'status',
     (e ->> 'released_at')::timestamptz, (e ->> 'ends_at')::timestamptz, e ->> 'size_code',
     (e ->> 'long_cm')::numeric, (e ->> 'short_cm')::numeric, e ->> 'orientation',
     (e ->> 'price_cents')::integer, e ->> 'currency',
     array(select jsonb_array_elements_text(coalesce(e -> 'features', '[]'::jsonb))), e ->> 'image_url', pics,
     e ->> 'event')
  on conflict (displate_id) do update set
    title = excluded.title, tier = excluded.tier, maker_name = excluded.maker_name,
    maker_nick = excluded.maker_nick, licensed = excluded.licensed, run_size = excluded.run_size,
    amount_left = excluded.amount_left, status = excluded.status, released_at = excluded.released_at,
    ends_at = excluded.ends_at, size_code = excluded.size_code, long_cm = excluded.long_cm,
    short_cm = excluded.short_cm, orientation = excluded.orientation,
    price_cents = coalesce(t.price_cents, excluded.price_cents),
    currency = case when t.price_cents is null then excluded.currency else t.currency end,
    features = excluded.features, image_url = excluded.image_url, checked_at = now(),
    event = coalesce(t.event, excluded.event),
    page_gone = false,
    changed_at = case when t.page_gone or t.released_at <> excluded.released_at
                        or (t.status = 'upcoming' and excluded.status <> 'upcoming') then now() else t.changed_at end,
    photos = coalesce(excluded.photos, t.photos),
    glow_photo = case when t.glow_photo = '' or t.glow_photo = any (coalesce(excluded.photos, t.photos))
                      then t.glow_photo end,
    uv_photo = case when t.uv_photo = '' or t.uv_photo = any (coalesce(excluded.photos, t.photos))
                    then t.uv_photo end;
  delete from public.edition_queue q where q.displate_id = id;
  return case when known then 'updated' else 'added' end;
end;
$$;

-- As before, for early ones too.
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
      status = case when gone and status in ('upcoming', 'early', 'active') then 'ended' else status end,
      changed_at = case when gone and not page_gone then now() else changed_at end,
      page_gone = page_gone or gone
  where displate_id = id and not by_hand;
$$;

-- As before, but allowing for early access.
create or replace function public.check_edition_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.editions;
  cap int;
begin
  if new.sold_on > current_date + 1 then
    raise exception 'A sale can''t be in the future';
  end if;
  select * into e from public.editions where displate_id = new.displate_id and not hidden;
  if not found then
    raise exception 'No such edition';
  end if;
  -- Drops open at midnight in Poland, a day sooner with early access, when
  -- it's still the day before in America.
  if e.status = 'upcoming' or new.sold_on < (e.released_at at time zone 'Europe/Warsaw')::date - 2 then
    raise exception 'That edition wasn''t out yet';
  end if;
  if not public.is_admin() then
    cap := case when public.is_sales_logger() then 300 else 30 end;
    if public.sales_reported_today(new.reporter_id) >= cap then
      raise exception 'That''s the most sales you can report in a day';
    end if;
  end if;
  return new;
end;
$$;

-- Read the ones about to open again at the next run.
update public.editions set checked_at = now() - interval '1 day'
where status = 'upcoming' and released_at < now() + interval '26 hours';
