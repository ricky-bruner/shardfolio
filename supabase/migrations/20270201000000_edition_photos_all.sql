-- Read every edition's page once for its photos, not only those listed as
-- glowing or reacting to a blacklight: Displate's lists of finishes leave some
-- of those out, and an admin can only correct a plate whose photos are here.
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
    (select e.displate_id, 2, 0 from public.editions e where e.photos is null)
  ) d
  group by d.displate_id
  order by min(d.ord), min(d.tries), d.displate_id desc
  limit least(greatest(how_many, 0), 100);
$$;

comment on column public.editions.glow_photo is
  'The one of photos that shows it glowing in the dark. '''' = an admin says it doesn''t, whatever Displate lists.';
comment on column public.editions.uv_photo is
  'The one of photos that shows it under a blacklight. '''' = an admin says it doesn''t react, whatever Displate lists.';
