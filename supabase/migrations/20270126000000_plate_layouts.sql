-- Backing plate mockups: the shards laid out on a plate.
--
-- Whoever suggests a plate arranges shards on it, and that layout is saved
-- with the plate. Everyone else sees it, and can try their own (which isn't
-- saved). A layout is a list of placements:
--
--   [{"s": <shard id>, "x": 0.12, "y": 0.30}, ...]
--
-- x and y are the card's top-left corner as a fraction of the plate's width
-- and height, so a layout looks the same at any size on screen.

create or replace function public.valid_plate_layout(l jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(l) = 'array'
     and jsonb_array_length(l) <= 40
     and not exists (
       select 1 from jsonb_array_elements(l) e
       where jsonb_typeof(e) <> 'object'
          or (select count(*) from jsonb_object_keys(e)) <> 3
          or jsonb_typeof(e -> 's') <> 'number'
          or jsonb_typeof(e -> 'x') <> 'number'
          or jsonb_typeof(e -> 'y') <> 'number'
          or (e ->> 'x')::numeric not between 0 and 1
          or (e ->> 'y')::numeric not between 0 and 1
     )
$$;

alter table public.backing_plates
  add column if not exists layout jsonb not null default '[]'::jsonb
  check (public.valid_plate_layout(layout));

grant insert (layout), update (layout) on public.backing_plates to authenticated;

-- save_backing_plate gains the layout.
drop function if exists public.save_backing_plate(bigint, bigint, text, text, text, text[], text, bigint[]);
create or replace function public.save_backing_plate(
  plate bigint,
  design bigint,
  plate_size text,
  plate_finish text,
  plate_orientation text,
  plate_tags text[],
  plate_note text,
  set_ids bigint[],
  plate_layout jsonb default '[]'::jsonb
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  pid bigint;
begin
  if set_ids is null or cardinality(set_ids) = 0 then
    raise exception 'Pick at least one set';
  end if;
  if cardinality(set_ids) > 12 then
    raise exception 'Pick at most 12 sets';
  end if;
  if plate is null then
    insert into public.backing_plates (author_id, design_ref_id, size, finish, orientation, tags, note, layout)
    values (auth.uid(), design, plate_size, plate_finish, plate_orientation,
            coalesce(plate_tags, '{}'), coalesce(btrim(plate_note), ''), coalesce(plate_layout, '[]'))
    returning id into pid;
  else
    update public.backing_plates
      set size = plate_size, finish = plate_finish, orientation = plate_orientation,
          tags = coalesce(plate_tags, '{}'), note = coalesce(btrim(plate_note), ''),
          layout = coalesce(plate_layout, '[]')
      where id = plate
      returning id into pid;
    if pid is null then raise exception 'No such plate'; end if;
    delete from public.backing_plate_sets where plate_id = pid and not (set_id = any (set_ids));
  end if;
  insert into public.backing_plate_sets (plate_id, set_id)
    select pid, s from unnest(set_ids) as s
    on conflict do nothing;
  return pid;
end;
$$;
revoke execute on function public.save_backing_plate(bigint, bigint, text, text, text, text[], text, bigint[], jsonb)
  from public, anon;
grant execute on function public.save_backing_plate(bigint, bigint, text, text, text, text[], text, bigint[], jsonb)
  to authenticated;

-- The cards view gains the layout (new columns go last).
create or replace view public.backing_plate_cards
with (security_invoker = false)
as
select
  b.id,
  b.size,
  b.finish,
  b.orientation,
  b.tags,
  b.note,
  b.hidden,
  b.created_at,
  b.updated_at,
  d.id            as design_ref_id,
  d.displate_id,
  d.name          as design_name,
  d.artist_name,
  d.artist_nick,
  d.image_url,
  d.brand_name,
  p.username      as author_username,
  coalesce(b.author_id = (select auth.uid()), false) as is_mine,
  coalesce((select array_agg(s.set_id order by s.set_id)
            from public.backing_plate_sets s where s.plate_id = b.id), '{}') as set_ids,
  (select count(*) from public.backing_plate_likes l where l.plate_id = b.id)::int as like_count,
  exists (
    select 1 from public.backing_plate_likes l
    where l.plate_id = b.id and l.user_id = (select auth.uid())
  ) as liked_by_me,
  b.layout
from public.backing_plates b
join public.design_refs d on d.id = b.design_ref_id
join public.profiles p on p.id = b.author_id
where ((not b.hidden and not public.is_suspended(b.author_id))
       or b.author_id = (select auth.uid())
       or (select public.is_admin()))
  and exists (select 1 from public.backing_plate_sets s where s.plate_id = b.id);

revoke all on public.backing_plate_cards from anon, authenticated;
grant select on public.backing_plate_cards to anon, authenticated;
