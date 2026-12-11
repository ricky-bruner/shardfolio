-- Admin: add a whole set (designs, shards and images) in one step, from the
-- admin page. Everything is saved or nothing is: a half-added set would show
-- on the site with designs missing.
--
-- The page works out item codes and numbering (it can see the live catalog);
-- this function checks the caller is an admin and lets the tables' own
-- constraints catch clashes (item codes, slugs, design numbers).
--
-- payload:
--   drop_type_code  'SD' | 'LD' | ...
--   status          'teased' | 'announced' | 'released'
--   creator         { "id": 3 }  or  { "name", "code", "kind" }  (a new brand)
--   series          { "id": 7 }  or  { "name", "code", "release_date" }  (new)
--   set             { "name", "slug" }
--   designs         [ { "design_no", "name", "displate_art_url",
--                       "shards": [ { "rarity_code", "item_code", "variant_no",
--                                     "image_url", "in_stock" } ] } ]
--
-- Returns the new set's slug.

create or replace function public.admin_add_set(payload jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status     public.catalog_status := coalesce(payload->>'status', 'released')::public.catalog_status;
  v_drop_type  smallint;
  v_creator    bigint;
  v_series     bigint;
  v_set        bigint;
  v_design     bigint;
  v_shard      bigint;
  d            jsonb;
  s            jsonb;
begin
  if not public.is_admin() then
    raise exception 'only admins can add sets';
  end if;

  select id into v_drop_type from public.drop_types where code = payload->>'drop_type_code';
  if v_drop_type is null then
    raise exception 'unknown drop type %', payload->>'drop_type_code';
  end if;

  if payload->'creator' ? 'id' then
    v_creator := (payload->'creator'->>'id')::bigint;
  else
    insert into public.creators (name, code, kind)
    values (
      payload->'creator'->>'name',
      payload->'creator'->>'code',
      coalesce(payload->'creator'->>'kind', 'licensed')::public.creator_kind
    )
    returning id into v_creator;
  end if;

  if payload->'series' ? 'id' then
    v_series := (payload->'series'->>'id')::bigint;
  else
    insert into public.series (drop_type_id, name, code, release_date, status)
    values (
      v_drop_type,
      payload->'series'->>'name',
      payload->'series'->>'code',
      nullif(payload->'series'->>'release_date', '')::date,
      v_status
    )
    returning id into v_series;
  end if;

  insert into public.sets (series_id, creator_id, name, slug, status)
  values (v_series, v_creator, payload->'set'->>'name', payload->'set'->>'slug', v_status)
  returning id into v_set;

  for d in select * from jsonb_array_elements(payload->'designs') loop
    insert into public.designs (set_id, design_no, name, displate_art_url)
    values (
      v_set,
      (d->>'design_no')::smallint,
      d->>'name',
      nullif(d->>'displate_art_url', '')
    )
    returning id into v_design;

    for s in select * from jsonb_array_elements(d->'shards') loop
      insert into public.shards (design_id, rarity_id, item_code, variant_no, in_stock, status)
      values (
        v_design,
        (select id from public.rarities where code = s->>'rarity_code'),
        s->>'item_code',
        (s->>'variant_no')::smallint,
        coalesce((s->>'in_stock')::boolean, false),
        v_status
      )
      returning id into v_shard;

      if nullif(s->>'image_url', '') is not null then
        insert into public.shard_images (shard_id, source, url, is_primary)
        values (v_shard, 'displate_cdn', s->>'image_url', true);
      end if;
    end loop;
  end loop;

  return payload->'set'->>'slug';
end;
$$;

revoke execute on function public.admin_add_set(jsonb) from public, anon;
grant execute on function public.admin_add_set(jsonb) to authenticated;
