-- =============================================================================
-- AI art reports, step 4: records for shards, Limited Editions and plates
-- =============================================================================
--
-- Everything is matched by its number on Displate, never by name. Backing
-- plates and shard art are ordinary designs; an edition's page shares the same
-- numbering, so it gets a design_refs row (made from our own editions table)
-- the first time someone signed in looks it up. Hidden with the rest until
-- ai_settings.is_open.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

-- The design behind an edition, so it can be reported on and answered for.
-- Nothing when the number isn't an edition we list, or it has no Displate art.
create or replace function public.ai_edition_design(p_edition bigint)
returns setof public.design_refs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.ai_records_open() or public.is_suspended(auth.uid()) then return; end if;
  -- A brand's name goes in brand_name only, so no artist's statement about
  -- "all their work" can land on it.
  insert into public.design_refs (displate_id, name, artist_name, artist_nick, brand_name, image_url)
  select e.displate_id, left(coalesce(e.display_name, e.title), 200),
         case when not e.licensed then left(e.maker_name, 120) end,
         case when not e.licensed and char_length(e.maker_nick) <= 60 then e.maker_nick end,
         case when e.licensed then left(e.maker_name, 120) end,
         e.image_url
  from public.editions e
  where e.displate_id = p_edition and not e.hidden and e.image_url ~ '^https://cdn\.displate\.com/'
  on conflict (displate_id) do nothing;
  return query
  select d.* from public.design_refs d
  where d.displate_id = p_edition
    and exists (select 1 from public.editions e where e.displate_id = p_edition and not e.hidden);
end;
$$;
revoke execute on function public.ai_edition_design(bigint) from public, anon;
grant execute on function public.ai_edition_design(bigint) to authenticated;

-- What the artist says about a design (see 20270222000000), now also for an
-- edition or a shard's art that nobody has looked up yet: the artist comes
-- from the edition, or from the artist a shard is credited to.
create or replace function public.ai_statement_for(p_displate bigint)
returns table (about_design boolean, uses_ai text, note text, artist_nick text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with by_whom as (
    select lower(coalesce(
      (select d.artist_nick from public.design_refs d where d.displate_id = p_displate),
      (select e.maker_nick from public.editions e
        where e.displate_id = p_displate and not e.licensed and not e.hidden),
      (select substring(c.displate_url from '/artist/([A-Za-z0-9_.-]+)')
        from public.designs a join public.creators c on c.id = a.artist_id
        where substring(a.displate_art_url from '/displate/([0-9]+)') = p_displate::text
        limit 1))) as nick
  )
  select s.design_ref_id is not null, s.uses_ai, s.note, s.artist_nick, s.updated_at
  from by_whom w
  join public.ai_statements s on lower(s.artist_nick) = w.nick
  left join public.design_refs d on d.id = s.design_ref_id
  where (s.design_ref_id is null or d.displate_id = p_displate) and not s.hidden
    and public.ai_statement_stands(s.user_id, s.artist_nick)
    and public.ai_records_open()
  order by (s.design_ref_id is null)
  limit 1;
$$;
revoke execute on function public.ai_statement_for(bigint) from public;
grant execute on function public.ai_statement_for(bigint) to anon, authenticated;

commit;
