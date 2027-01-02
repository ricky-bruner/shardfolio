-- Every artwork by Displate's verified artists, for their pages here. Read
-- from their public artist pages by the `artist-sync` function, a few artists
-- an hour. Titles and links only; images stay on Displate's CDN.

create table if not exists public.artworks (
  -- Displate's own number: displate.com/displate/<id>
  displate_id bigint primary key check (displate_id > 0),
  author_id   bigint not null references public.artists (author_id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  -- Path on Displate's CDN, without its size: 2026-09-27/3849b2c4-...
  image       text not null check (image ~ '^[A-Za-z0-9_/.-]{1,200}$'),
  wide        boolean not null default false,
  textra      boolean not null default false,
  -- Where the artist's page has it.
  position    integer not null check (position > 0),
  seen_at     timestamptz not null default now()
);
create index if not exists artworks_author_idx on public.artworks (author_id, position);

-- How far reading each artist's page has got.
create table if not exists public.artist_works (
  author_id  bigint primary key references public.artists (author_id) on delete cascade,
  -- Set while their pages are being read.
  started_at timestamptz,
  next_page  integer not null default 1 check (next_page > 0),
  -- Read in full, and the artwork count Displate's list gave then.
  read_at    timestamptz,
  counted    integer,
  -- The last time it failed, and why.
  tried_at   timestamptz,
  error      text check (char_length(error) <= 300)
);

-- Visitors go through the functions below, which leave out hidden artists.
alter table public.artworks enable row level security;
alter table public.artist_works enable row level security;
revoke all on public.artworks, public.artist_works from anon, authenticated;

-- -----------------------------------------------------------------------------
-- What visitors see
-- -----------------------------------------------------------------------------

-- An artist by their Displate page name. `works_read`: all their artworks are
-- in; until then their page says so.
create or replace function public.get_artist(page_name text)
returns table (author_id bigint, nick text, display_name text, avatar_url text, artworks_count integer,
               samples jsonb, verified boolean, works_read boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select a.author_id, a.nick, a.display_name, a.avatar_url, a.artworks_count, a.samples, a.verified,
         coalesce(w.read_at is not null, false)
  from public.artists a
  left join public.artist_works w on w.author_id = a.author_id
  where lower(a.nick) = lower(page_name) and not a.hidden
  -- A page name can pass to someone else: the one listed last has it now.
  order by a.seen_at desc
  limit 1;
$$;

-- An artist's artworks whose title has every word, a page at a time. `total`
-- is how many match in all.
create or replace function public.artist_artworks(
  artist bigint, q text default '', sort text default 'displate', textra_only boolean default false,
  skip integer default 0, how_many integer default 48)
returns table (displate_id bigint, title text, image text, wide boolean, textra boolean, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with words as (
    select w from regexp_split_to_table(btrim(public.fold_text(left(q, 100))), '\s+') w where w <> ''
  )
  select x.displate_id, x.title, x.image, x.wide, x.textra, count(*) over ()
  from public.artworks x
  join public.artists a on a.author_id = x.author_id and not a.hidden
  where x.author_id = artist
    and (x.textra or not coalesce(textra_only, false))
    and not exists (select 1 from words where strpos(public.fold_text(x.title), words.w) = 0)
  order by
    case when sort = 'new' then x.displate_id end desc,
    case when sort = 'name' then public.fold_text(x.title) end,
    x.position, x.displate_id
  offset greatest(coalesce(skip, 0), 0)
  limit least(greatest(coalesce(how_many, 48), 1), 120);
$$;

-- One artwork of theirs, for a link straight to it.
create or replace function public.get_artwork(artist bigint, artwork bigint)
returns table (displate_id bigint, title text, image text, wide boolean, textra boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select x.displate_id, x.title, x.image, x.wide, x.textra
  from public.artworks x
  join public.artists a on a.author_id = x.author_id and not a.hidden
  where x.displate_id = artwork and x.author_id = artist;
$$;

revoke execute on function public.get_artist(text) from public;
revoke execute on function public.artist_artworks(bigint, text, text, boolean, integer, integer) from public;
revoke execute on function public.get_artwork(bigint, bigint) from public;
grant execute on function public.get_artist(text) to anon, authenticated;
grant execute on function public.artist_artworks(bigint, text, text, boolean, integer, integer) to anon, authenticated;
grant execute on function public.get_artwork(bigint, bigint) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- The sync (service_role only)
-- -----------------------------------------------------------------------------

-- The artist page to read next: one already begun, then artists never read (in
-- Displate's order), then ones whose artwork count changed, then any not read
-- for 60 days. One that failed waits a day.
create or replace function public.artist_works_plan()
returns table (artist bigint, nick text, page integer)
language sql
stable
security definer
set search_path = ''
as $$
  select a.author_id, a.nick, coalesce(w.next_page, 1)
  from public.artists a
  left join public.artist_works w on w.author_id = a.author_id
  where a.verified and not a.hidden
    and (w.tried_at is null or w.tried_at < now() - interval '23 hours')
    and (w.read_at is null or w.started_at is not null
         or w.counted is distinct from a.artworks_count
         or w.read_at < now() - interval '60 days')
  order by (w.started_at is not null) desc, (w.read_at is null) desc,
           (w.counted is distinct from a.artworks_count) desc, a.position
  limit 1;
$$;

-- Save one page of an artist's artworks. After the last page, artworks no
-- longer there are removed. `total` is how many Displate says they have.
create or replace function public.save_artworks(artist bigint, page integer, total integer, last boolean, list jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.artist_works;
  n integer;
begin
  insert into public.artist_works (author_id) values (artist) on conflict do nothing;
  select * into w from public.artist_works x where x.author_id = artist for update;
  if w.next_page <> page then raise exception 'That page isn''t next'; end if;
  if page = 1 then
    w.started_at := now();
    update public.artist_works x
    set started_at = now(), counted = (select a.artworks_count from public.artists a where a.author_id = artist)
    where x.author_id = artist;
  end if;

  insert into public.artworks as t (displate_id, author_id, title, image, wide, textra, position)
  select distinct on (r.displate_id) r.displate_id, artist, r.title, r.image, r.wide, r.textra, r.position
  from jsonb_to_recordset(list) as r(displate_id bigint, title text, image text, wide boolean, textra boolean, position integer)
  order by r.displate_id, r.position
  on conflict (displate_id) do update set
    author_id = excluded.author_id, title = excluded.title, image = excluded.image, wide = excluded.wide,
    textra = excluded.textra, position = excluded.position, seen_at = now();

  if not last then
    update public.artist_works x set next_page = page + 1 where x.author_id = artist;
    return;
  end if;

  -- Too few to be all of them: something's wrong, so remove nothing.
  select count(*) into n from public.artworks x where x.author_id = artist and x.seen_at >= w.started_at;
  if n < total * 0.9 then raise exception 'Only found % of % artworks', n, total; end if;
  delete from public.artworks x where x.author_id = artist and x.seen_at < w.started_at;
  update public.artist_works x
  set started_at = null, next_page = 1, read_at = now(), tried_at = null, error = null
  where x.author_id = artist;
end;
$$;

-- An artist's page couldn't be read: start it over tomorrow. What's already
-- saved stays.
create or replace function public.miss_artworks(artist bigint, why text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.artist_works as x (author_id, tried_at, error) values (artist, now(), left(why, 300))
  on conflict (author_id) do update set
    tried_at = now(), error = excluded.error, started_at = null, next_page = 1;
$$;

revoke execute on function public.artist_works_plan() from public, anon, authenticated;
revoke execute on function public.save_artworks(bigint, integer, integer, boolean, jsonb) from public, anon, authenticated;
revoke execute on function public.miss_artworks(bigint, text) from public, anon, authenticated;
grant execute on function public.artist_works_plan() to service_role;
grant execute on function public.save_artworks(bigint, integer, integer, boolean, jsonb) to service_role;
grant execute on function public.miss_artworks(bigint, text) to service_role;

-- Admins: now with how reading the artworks is going.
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
      'megabytes', round((pg_total_relation_size('public.artworks') / 1048576.0)::numeric, 1),
      'failing', coalesce((
        select jsonb_agg(jsonb_build_object('nick', f.nick, 'error', f.error) order by f.tried_at desc)
        from (select a.nick, w.error, w.tried_at from public.artist_works w join public.artists a using (author_id)
              where w.error is not null and a.verified and not a.hidden order by w.tried_at desc limit 20) f), '[]'::jsonb)));
end;
$$;
