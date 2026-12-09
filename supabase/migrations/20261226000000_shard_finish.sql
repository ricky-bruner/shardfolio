-- A shard's own finish, for drops that break their rarity's usual one.
--
-- A rarity's finish (Ultra-Rare: textured + holo + gold) holds for almost
-- every shard. When a drop differs, the shard's own finish wins. The catalog
-- import doesn't touch this column, so it survives re-imports.

alter table public.shards
  add column finish text check (finish is null or char_length(finish) between 1 and 60);

create or replace view public.shard_catalog
with (security_invoker = true)        -- respect the caller's RLS
as
select
  sh.id                                  as shard_id,
  sh.item_code,
  sh.variant_no,
  sh.in_stock,
  sh.status                              as shard_status,
  r.name                                 as rarity,
  r.code                                 as rarity_code,
  coalesce(sh.finish, r.finish)          as finish,
  r.sort_order                           as rarity_sort,
  d.id                                   as design_id,
  d.design_no,
  d.name                                 as design_name,
  coalesce(d.display_name, d.name)       as display_name,
  d.displate_art_url,
  dc.name                                as displate_collection,
  dc.url                                 as displate_collection_url,
  a.name                                 as artist,
  st.id                                  as set_id,
  st.name                                as set_name,
  st.slug                                as set_slug,
  st.sort_order                          as set_sort,
  se.id                                  as series_id,
  se.name                                as series_name,
  se.code                                as series_code,
  se.release_date,
  se.status                              as series_status,
  dt.name                                as drop_type,
  dt.code                                as drop_type_code,
  c.id                                   as creator_id,
  c.name                                 as creator,
  c.code                                 as creator_code,
  c.kind                                 as creator_kind,
  img.url                                as image_url,
  img.status                             as image_status
from public.shards sh
join public.rarities r              on r.id  = sh.rarity_id
join public.designs d               on d.id  = sh.design_id
join public.sets st                 on st.id = d.set_id
join public.series se               on se.id = st.series_id
join public.drop_types dt           on dt.id = se.drop_type_id
join public.creators c              on c.id  = st.creator_id
left join public.creators a         on a.id  = d.artist_id
left join public.displate_collections dc on dc.id = d.displate_collection_id
left join public.shard_images img   on img.shard_id = sh.id and img.is_primary;

grant select on public.shard_catalog to anon, authenticated;

-- Cyberpunk Edgerunner II: its Ultra-Rares are chrome instead of gold.
update public.shards
set finish = 'textured + holo + chrome'
where item_code ~ '^CP-ER2-U[0-9]+-LD$';
