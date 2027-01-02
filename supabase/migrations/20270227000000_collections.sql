-- The collections verified artists sort their artworks into on Displate, for
-- their pages here. Read by `artist-sync` once their artworks are in.

create table if not exists public.collections (
  id         bigint generated always as identity primary key,
  author_id  bigint not null references public.artists (author_id) on delete cascade,
  -- displate.com/artist/<nick>/<slug>
  slug       text not null check (slug ~ '^[a-z0-9-]{1,160}$'),
  -- Null until its page has been read.
  name       text check (char_length(btrim(name)) between 1 and 200),
  -- How far reading it has got, as in artist_works.
  started_at timestamptz,
  next_page  integer not null default 1 check (next_page > 0),
  read_at    timestamptz,
  tried_at   timestamptz,
  error      text check (char_length(error) <= 300),
  unique (author_id, slug)
);

-- No reference to artworks: a collection can list one that isn't in yet.
create table if not exists public.collection_artworks (
  collection_id bigint not null references public.collections (id) on delete cascade,
  displate_id   bigint not null,
  position      integer not null check (position > 0),
  seen_at       timestamptz not null default now(),
  primary key (collection_id, displate_id)
);
create index if not exists collection_artworks_artwork_idx on public.collection_artworks (displate_id);

-- When Displate's list of collections was last gone through (one row).
create table if not exists public.collection_finds (
  only_row boolean primary key default true check (only_row),
  found_at timestamptz,
  tried_at timestamptz,
  error    text check (char_length(error) <= 300)
);
insert into public.collection_finds default values on conflict do nothing;

alter table public.collections enable row level security;
alter table public.collection_artworks enable row level security;
alter table public.collection_finds enable row level security;
revoke all on public.collections, public.collection_artworks, public.collection_finds from anon, authenticated;

-- Displate's list leaves out small collections, but artists' own pages name
-- them. Read the artists done before this was noticed once more (their
-- artworks stay up meanwhile).
update public.artist_works set read_at = now() - interval '61 days' where read_at is not null and started_at is null;

-- -----------------------------------------------------------------------------
-- What visitors see
-- -----------------------------------------------------------------------------

-- An artist's collections, biggest first, each with its first four artworks.
create or replace function public.artist_collections(artist bigint)
returns table (slug text, name text, artworks_count bigint, samples jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select c.slug, c.name, s.n, s.samples
  from public.collections c
  join public.artists a on a.author_id = c.author_id and not a.hidden
  cross join lateral (
    select count(*) as n,
           jsonb_agg(jsonb_build_object('image', r.image, 'wide', r.wide) order by r.nth) filter (where r.nth <= 4) as samples
    from (select x.image, x.wide, row_number() over (order by m.position, x.displate_id) as nth
          from public.collection_artworks m
          join public.artworks x on x.displate_id = m.displate_id and x.author_id = c.author_id
          where m.collection_id = c.id) r) s
  where c.author_id = artist and c.read_at is not null and s.n > 0
  order by s.n desc, c.name, c.id;
$$;

-- The collections one artwork is in.
create or replace function public.artwork_collections(artist bigint, artwork bigint)
returns table (slug text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.slug, c.name
  from public.collection_artworks m
  join public.collections c on c.id = m.collection_id
  join public.artists a on a.author_id = c.author_id and not a.hidden
  where m.displate_id = artwork and c.author_id = artist and c.read_at is not null
  order by c.name, c.id;
$$;

-- As before, and within one collection when given (in that collection's order).
drop function if exists public.artist_artworks(bigint, text, text, boolean, integer, integer);
create or replace function public.artist_artworks(
  artist bigint, q text default '', sort text default 'displate', textra_only boolean default false,
  skip integer default 0, how_many integer default 48, in_collection text default null)
returns table (displate_id bigint, title text, image text, wide boolean, textra boolean, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with words as (
    select w from regexp_split_to_table(btrim(public.fold_text(left(q, 100))), '\s+') w where w <> ''
  ), members as (
    select m.displate_id, m.position
    from public.collections c
    join public.collection_artworks m on m.collection_id = c.id
    where c.author_id = artist and c.slug = in_collection and c.read_at is not null
  )
  select x.displate_id, x.title, x.image, x.wide, x.textra, count(*) over ()
  from public.artworks x
  join public.artists a on a.author_id = x.author_id and not a.hidden
  left join members m on m.displate_id = x.displate_id
  where x.author_id = artist
    and (in_collection is null or m.displate_id is not null)
    and (x.textra or not coalesce(textra_only, false))
    and not exists (select 1 from words where strpos(public.fold_text(x.title), words.w) = 0)
  order by
    case when sort = 'new' then x.displate_id end desc,
    case when sort = 'name' then public.fold_text(x.title) end,
    coalesce(m.position, x.position), x.displate_id
  offset greatest(coalesce(skip, 0), 0)
  limit least(greatest(coalesce(how_many, 48), 1), 120);
$$;

revoke execute on function public.artist_collections(bigint) from public;
revoke execute on function public.artwork_collections(bigint, bigint) from public;
revoke execute on function public.artist_artworks(bigint, text, text, boolean, integer, integer, text) from public;
grant execute on function public.artist_collections(bigint) to anon, authenticated;
grant execute on function public.artwork_collections(bigint, bigint) to anon, authenticated;
grant execute on function public.artist_artworks(bigint, text, text, boolean, integer, integer, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- The sync (service_role only)
-- -----------------------------------------------------------------------------

-- Page names to look for in Displate's list of collections, or null when it
-- was gone through within a week (or failed within a day).
create or replace function public.collections_to_find()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_agg(lower(a.nick))
  from public.artists a
  where a.verified and not a.hidden
    and exists (select 1 from public.collection_finds f
                where (f.found_at is null or f.found_at < now() - interval '7 days')
                  and (f.tried_at is null or f.tried_at < now() - interval '23 hours'));
$$;

-- Add collections from Displate's list, as [page name, slug] pairs. Known ones
-- are left alone. Returns how many were new.
create or replace function public.queue_collections(list jsonb)
returns integer
language sql
security definer
set search_path = ''
as $$
  with added as (
    insert into public.collections (author_id, slug)
    select a.author_id, l.p ->> 1
    from jsonb_array_elements(list) with ordinality l(p, nth)
    join public.artists a on lower(a.nick) = l.p ->> 0 and a.verified
    group by a.author_id, l.p ->> 1
    order by min(l.nth)
    on conflict (author_id, slug) do nothing
    returning 1
  )
  select count(*)::integer from added;
$$;

-- Add collections an artist's own page names, by the slug the name should
-- have. One numbered after the same name ("posters-1") counts as known.
create or replace function public.queue_named_collections(artist bigint, slugs text[])
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.collections (author_id, slug)
  select artist, n.slug
  from unnest(slugs) with ordinality n(slug, nth)
  where not exists (select 1 from public.collections c
                    where c.author_id = artist and (c.slug = n.slug or c.slug ~ ('^' || n.slug || '-[0-9]+$')))
  group by n.slug
  order by min(n.nth)
  on conflict (author_id, slug) do nothing;
$$;

-- Done going through the list, or why it couldn't be.
create or replace function public.collections_found(why text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.collection_finds
  set tried_at = now(), error = left(why, 300), found_at = case when why is null then now() else found_at end
  where only_row;
$$;

-- The collection page to read next: one begun, then ones never read (by
-- artist, in Displate's order), then any not read for 30 days.
create or replace function public.collections_plan()
returns table (collection bigint, nick text, slug text, page integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, a.nick, c.slug, c.next_page
  from public.collections c
  join public.artists a on a.author_id = c.author_id
  where a.verified and not a.hidden
    and (c.tried_at is null or c.tried_at < now() - interval '23 hours')
    and (c.read_at is null or c.started_at is not null or c.read_at < now() - interval '30 days')
  order by (c.started_at is not null) desc, (c.read_at is null) desc, a.position, c.id
  limit 1;
$$;

-- Save one page of a collection: the numbers of its artworks, in order. After
-- the last page, ones no longer in it are taken out.
create or replace function public.save_collection(
  collection bigint, page integer, total integer, last boolean, title text, first_position integer, works bigint[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.collections;
  n integer;
begin
  select * into c from public.collections x where x.id = collection for update;
  if not found or c.next_page <> page then raise exception 'That page isn''t next'; end if;
  if page = 1 then c.started_at := now(); end if;

  insert into public.collection_artworks as t (collection_id, displate_id, position)
  select collection, w.id, min(first_position + w.nth::integer - 1)
  from unnest(works) with ordinality w(id, nth)
  group by w.id
  on conflict (collection_id, displate_id) do update set position = excluded.position, seen_at = now();

  if not last then
    update public.collections x set name = title, started_at = c.started_at, next_page = page + 1 where x.id = collection;
    return;
  end if;

  select count(*) into n from public.collection_artworks m where m.collection_id = collection and m.seen_at >= c.started_at;
  if n < total * 0.9 then raise exception 'Only found % of % artworks', n, total; end if;
  delete from public.collection_artworks m where m.collection_id = collection and m.seen_at < c.started_at;
  update public.collections x
  set name = title, started_at = null, next_page = 1, read_at = now(), tried_at = null, error = null
  where x.id = collection;
end;
$$;

-- A collection couldn't be read: start it over tomorrow, or forget it when
-- Displate says there's no such page.
create or replace function public.miss_collection(collection bigint, why text, gone boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if gone then
    delete from public.collections where id = collection;
  else
    update public.collections
    set tried_at = now(), error = left(why, 300), started_at = null, next_page = 1
    where id = collection;
  end if;
end;
$$;

revoke execute on function public.collections_to_find() from public, anon, authenticated;
revoke execute on function public.queue_collections(jsonb) from public, anon, authenticated;
revoke execute on function public.queue_named_collections(bigint, text[]) from public, anon, authenticated;
revoke execute on function public.collections_found(text) from public, anon, authenticated;
revoke execute on function public.collections_plan() from public, anon, authenticated;
revoke execute on function public.save_collection(bigint, integer, integer, boolean, text, integer, bigint[]) from public, anon, authenticated;
revoke execute on function public.miss_collection(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.collections_to_find() to service_role;
grant execute on function public.queue_collections(jsonb) to service_role;
grant execute on function public.queue_named_collections(bigint, text[]) to service_role;
grant execute on function public.collections_found(text) to service_role;
grant execute on function public.collections_plan() to service_role;
grant execute on function public.save_collection(bigint, integer, integer, boolean, text, integer, bigint[]) to service_role;
grant execute on function public.miss_collection(bigint, text, boolean) to service_role;

-- Admins: now with the collections.
create or replace function public.admin_artist_sync()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'artists', (select count(*) from public.artists where verified and not hidden),
    'hidden', coalesce((
      select jsonb_agg(jsonb_build_object('author_id', a.author_id, 'nick', a.nick, 'display_name', a.display_name)
                       order by a.search)
      from public.artists a where a.hidden), '[]'::jsonb),
    'sweep', (
      select to_jsonb(s) from (
        select started_at, finished_at, next_page, total, added, last_run_at, error
        from public.artist_sweeps order by id desc limit 1) s),
    'works', jsonb_build_object(
      'artworks', (select count(*) from public.artworks),
      'read', (select count(*) from public.artist_works w join public.artists a using (author_id)
               where w.read_at is not null and a.verified and not a.hidden),
      'last_at', (select max(seen_at) from public.artworks),
      'megabytes', round(((pg_total_relation_size('public.artworks')
                           + pg_total_relation_size('public.collection_artworks')) / 1048576.0)::numeric, 1),
      'failing', coalesce((
        select jsonb_agg(jsonb_build_object('nick', f.nick, 'error', f.error) order by f.tried_at desc)
        from (select e.nick, e.error, e.tried_at from (
                select a.nick, w.error, w.tried_at
                from public.artist_works w join public.artists a using (author_id)
                where w.error is not null and a.verified and not a.hidden
                union all
                select a.nick || '/' || c.slug, c.error, c.tried_at
                from public.collections c join public.artists a using (author_id)
                where c.error is not null and a.verified and not a.hidden) e
              order by e.tried_at desc limit 20) f), '[]'::jsonb)),
    'collections', jsonb_build_object(
      'known', (select count(*) from public.collections),
      'read', (select count(*) from public.collections where read_at is not null),
      'error', (select error from public.collection_finds)));
end;
$$;
