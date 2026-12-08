-- =============================================================================
-- Set ideas: one brand or one artist per idea
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after 20261217000000_set_idea_grants.sql.
--
-- Every design in an idea must come from the same maker:
--   * Artist Drop ideas: one independent Displate artist.
--   * Secret Drop, Limited Drop and Event Exclusive ideas: one licensed brand.
--
-- A slot's maker:
--   * catalog shard, licensed brand -> its Displate brand (creators.displate_brand_slug)
--   * catalog shard, artist         -> the artist's Displate account (from displate_url)
--   * pasted Displate design        -> its Displate brand if licensed, else its artist

-- Displate's brand for each licensed creator: displate.com/licensed/<slug>.
alter table public.creators
  add column displate_brand_slug text unique
    check (displate_brand_slug ~ '^[a-z0-9-]{1,80}$');

-- Set from one of each brand's own catalog designs on Displate.
update public.creators c set displate_brand_slug = v.slug
from (values
  ('AR', 'arcane'), ('COD', 'call-of-duty'), ('CP', 'cyberpunk-2077'),
  ('DC', 'dc-comics'), ('DES', 'destiny'), ('DB', 'diablo'), ('DOOM', 'doom'),
  ('DUNE', 'dune'), ('DND', 'dungeons-and-dragons'), ('FO', 'fallout'),
  ('HALO', 'halo-game'), ('LOL', 'league-of-legends'), ('LOTR', 'middleearth'),
  ('MK', 'mortal-kombat'), ('SON', 'sonic-the-hedgehog'), ('SC', 'starcraft'),
  ('TES', 'the-elder-scrolls'), ('WIT', 'the-witcher'), ('TF', 'transformers'),
  ('WH', 'warhammer'), ('WOW', 'world-of-warcraft'), ('HD', 'helldivers'),
  ('SW', 'star-wars')
) as v(code, slug)
where c.code = v.code;

-- Licensed designs pasted into ideas carry their Displate brand.
alter table public.design_refs
  add column brand_slug text check (brand_slug ~ '^[a-z0-9-]{1,80}$'),
  add column brand_name text check (char_length(brand_name) <= 120);
create index design_refs_brand_slug_idx on public.design_refs (brand_slug);
grant update (brand_slug, brand_name) on public.design_refs to authenticated;

-- Who made a slot's art: kind ('brand' or 'artist'), a key to compare, and a
-- name to show. Catalog names win over Displate's (The Witcher, not Witcher 3).
create function public.slot_maker(
  p_shard_id bigint,
  p_design_ref_id bigint,
  out kind text,
  out key text,
  out name text
)
language sql
stable
set search_path = ''
as $$
  select
    case when c.kind = 'artist' then 'artist' else 'brand' end,
    case when c.kind = 'artist'
      then coalesce(lower(substring(c.displate_url from '/artist/([^/?#]+)')), 'catalog-' || lower(c.code))
      else coalesce(c.displate_brand_slug, 'catalog-' || lower(c.code))
    end,
    c.name
  from public.shards s
  join public.designs d on d.id = s.design_id
  join public.sets st on st.id = d.set_id
  join public.creators c on c.id = st.creator_id
  where s.id = p_shard_id
  union all
  select
    case when r.brand_slug is not null then 'brand' else 'artist' end,
    coalesce(r.brand_slug, lower(r.artist_nick)),
    coalesce(
      (select c.name from public.creators c
       where (r.brand_slug is not null and c.displate_brand_slug = r.brand_slug)
          or (r.brand_slug is null and lower(substring(c.displate_url from '/artist/([^/?#]+)')) = lower(r.artist_nick))
       limit 1),
      r.brand_name, r.artist_name, r.artist_nick
    )
  from public.design_refs r
  where r.id = p_design_ref_id
  limit 1
$$;
grant execute on function public.slot_maker(bigint, bigint) to anon, authenticated;

-- Which maker an idea's drop type needs.
create function public.idea_maker_kind(drop_type_id smallint)
returns text
language sql
stable
set search_path = ''
as $$
  select case code when 'AD' then 'artist' else 'brand' end
  from public.drop_types where id = drop_type_id
$$;

create or replace function public.check_idea_slot()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  idea   record;
  mine   record;
  clash  record;
  needed text;
begin
  select i.drop_type_id into idea from public.set_ideas i where i.id = new.idea_id;
  if new.position > public.idea_slot_count(idea.drop_type_id) then
    raise exception 'This drop type has fewer slots';
  end if;

  -- Leave a slot with no art (or two) to the table's own check.
  if num_nonnulls(new.shard_id, new.design_ref_id) <> 1 then
    return new;
  end if;

  select * into mine from public.slot_maker(new.shard_id, new.design_ref_id);
  if mine.key is null then
    raise exception 'Can''t tell who made this design';
  end if;
  needed := public.idea_maker_kind(idea.drop_type_id);
  if mine.kind <> needed then
    if needed = 'artist' then
      raise exception 'Artist Drop ideas use designs by independent artists, not licensed brands';
    else
      raise exception 'This drop type uses designs from one licensed brand, not independent artists';
    end if;
  end if;

  select m.name into clash
  from public.set_idea_slots s
  cross join lateral public.slot_maker(s.shard_id, s.design_ref_id) m
  where s.idea_id = new.idea_id and s.position <> new.position and m.key <> mine.key
  limit 1;
  if found then
    raise exception 'Every design in an idea must come from the same %: this one is from %, others from %',
      needed, mine.name, clash.name;
  end if;
  return new;
end;
$$;

-- Changing an idea's drop type can't leave the wrong kind of maker behind.
create function public.check_idea_maker_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.set_idea_slots s
    cross join lateral public.slot_maker(s.shard_id, s.design_ref_id) m
    where s.idea_id = new.id and m.kind <> public.idea_maker_kind(new.drop_type_id)
  ) then
    raise exception 'Clear the slots before switching between artist and brand drop types';
  end if;
  return new;
end;
$$;
create trigger check_idea_maker_kind
  before update of drop_type_id on public.set_ideas
  for each row execute function public.check_idea_maker_kind();

-- Show who an idea is from on lists and idea pages. New columns go at the
-- end (create or replace view can only add columns there).
create or replace view public.set_idea_cards
with (security_invoker = false)
as
select
  i.id,
  i.title,
  i.theme,
  i.status,
  i.hidden,
  i.published_at,
  i.created_at,
  i.updated_at,
  dt.code  as drop_type_code,
  dt.name  as drop_type,
  p.username as author_username,
  coalesce(i.author_id = (select auth.uid()), false) as is_mine,
  (select count(*) from public.set_idea_likes l where l.idea_id = i.id)::int as like_count,
  exists (
    select 1 from public.set_idea_likes l
    where l.idea_id = i.id and l.user_id = (select auth.uid())
  ) as liked_by_me,
  mk.kind as maker_kind,
  mk.name as maker_name
from public.set_ideas i
join public.drop_types dt on dt.id = i.drop_type_id
join public.profiles p on p.id = i.author_id
left join lateral (
  select m.kind, m.name
  from public.set_idea_slots s
  cross join lateral public.slot_maker(s.shard_id, s.design_ref_id) m
  where s.idea_id = i.id
  order by (s.shard_id is null), s.position
  limit 1
) mk on true
where (i.status = 'published' and not i.hidden)
   or i.author_id = (select auth.uid())
   or (select public.is_admin());
