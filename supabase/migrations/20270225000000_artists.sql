-- Displate's verified artists, so visitors can search them and find their work.
-- Read from Displate's public list of verified creators by the `artist-sync`
-- function. Names, counts and links only; images stay on Displate's CDN.

-- Lower case without accents, so "senor" finds "Señor".
create or replace function public.fold_text(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(regexp_replace(normalize(coalesce(t, ''), NFD), '[\u0300-\u036f]', '', 'g'));
$$;

create table if not exists public.artists (
  -- Displate's own number for them; their page name (nick) can change.
  author_id      bigint primary key check (author_id > 0),
  nick           text not null check (nick ~ '^[A-Za-z0-9_.-]{1,80}$'),
  display_name   text not null check (char_length(btrim(display_name)) between 1 and 160),
  avatar_url     text check (avatar_url ~ '^https://cdn\.displate\.com/static\.displate\.com/avatars/[A-Za-z0-9_/.-]+$'),
  artworks_count integer not null default 0 check (artworks_count >= 0),
  -- Up to three artworks from the list: [{id, title, image_url, wide}]
  samples        jsonb not null default '[]' check (jsonb_typeof(samples) = 'array' and jsonb_array_length(samples) <= 3),
  -- Where Displate's list has them.
  position       integer not null check (position > 0),
  -- Still on Displate's verified list.
  verified       boolean not null default true,
  -- An admin took them off Shardfolio; the sync never touches it.
  hidden         boolean not null default false,
  search         text generated always as (public.fold_text(display_name || ' ' || nick)) stored,
  seen_at        timestamptz not null default now(),
  created_at     timestamptz not null default now()
);
create index if not exists artists_position_idx on public.artists (position) where verified and not hidden;
create index if not exists artists_nick_idx on public.artists (lower(nick));

-- One trip through the whole list, spread over several hourly runs.
create table if not exists public.artist_sweeps (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  next_page   integer not null default 1 check (next_page > 0),
  -- How many verified artists Displate says there are.
  total       integer not null default 0,
  added       integer not null default 0,
  last_run_at timestamptz,
  error       text check (char_length(error) <= 2000)
);
-- Only one at a time.
create unique index if not exists artist_sweeps_open_idx on public.artist_sweeps ((true)) where finished_at is null;

alter table public.artists enable row level security;
alter table public.artist_sweeps enable row level security;
revoke all on public.artists, public.artist_sweeps from anon, authenticated;
grant select on public.artists to anon, authenticated;
drop policy if exists "artists: read" on public.artists;
create policy "artists: read" on public.artists
  for select to anon, authenticated using (not hidden or (select public.is_admin()));

-- Verified artists matching every word, a page at a time. Names that start
-- with what was typed come first. `total` is how many match in all.
create or replace function public.search_artists(
  q text default '', sort text default 'displate', skip integer default 0, how_many integer default 24)
returns table (author_id bigint, nick text, display_name text, avatar_url text, artworks_count integer,
               samples jsonb, total bigint)
language sql
stable
set search_path = ''
as $$
  with asked as (
    select btrim(public.fold_text(left(q, 100))) as term
  )
  select a.author_id, a.nick, a.display_name, a.avatar_url, a.artworks_count, a.samples, count(*) over ()
  from public.artists a, asked
  where a.verified and not a.hidden
    and not exists (
      select 1 from regexp_split_to_table(asked.term, '\s+') w where strpos(a.search, w) = 0)
  order by
    case when asked.term <> '' and not starts_with(a.search, asked.term)
          and not starts_with(lower(a.nick), asked.term) then 1 else 0 end,
    case when sort = 'name' then public.fold_text(a.display_name) end,
    case when sort = 'works' then a.artworks_count end desc,
    a.position, a.author_id
  offset greatest(coalesce(skip, 0), 0)
  limit least(greatest(coalesce(how_many, 24), 1), 60);
$$;
revoke execute on function public.search_artists(text, text, integer, integer) from public;
grant execute on function public.search_artists(text, text, integer, integer) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- The sync (service_role only)
-- -----------------------------------------------------------------------------

-- The list page to read next, starting a new sweep a week after the last one
-- finished. No row: nothing to do.
create or replace function public.artist_sync_plan()
returns table (sweep bigint, page integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.artist_sweeps
                 where finished_at is null or started_at > now() - interval '7 days') then
    insert into public.artist_sweeps default values;
  end if;
  return query select s.id, s.next_page from public.artist_sweeps s where s.finished_at is null;
end;
$$;

-- Save one page of the list. An empty page is the end of it: then artists
-- missing from this sweep and the one before lose their verified mark. (One
-- miss can just be the list shifting while it's read.) Returns true when the
-- sweep is finished.
create or replace function public.save_artists(sweep bigint, page integer, total integer, list jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.artist_sweeps;
  before timestamptz;
  n integer;
begin
  select * into s from public.artist_sweeps x where x.id = sweep and x.finished_at is null for update;
  if not found or s.next_page <> page then raise exception 'That page isn''t next'; end if;

  if jsonb_array_length(list) > 0 then
    with new as (
      insert into public.artists as t
        (author_id, nick, display_name, avatar_url, artworks_count, samples, position)
      select distinct on (r.author_id)
        r.author_id, r.nick, r.display_name, r.avatar_url, r.artworks_count, r.samples, r.position
      from jsonb_to_recordset(list) as r(author_id bigint, nick text, display_name text, avatar_url text,
                                         artworks_count integer, samples jsonb, position integer)
      order by r.author_id, r.position
      on conflict (author_id) do update set
        nick = excluded.nick, display_name = excluded.display_name, avatar_url = excluded.avatar_url,
        artworks_count = excluded.artworks_count, samples = excluded.samples, position = excluded.position,
        verified = true, seen_at = now()
      returning (t.xmax = 0) as is_new
    )
    select count(*) filter (where is_new) into n from new;
    update public.artist_sweeps x
    set next_page = page + 1, total = save_artists.total, added = x.added + n, last_run_at = now(), error = null
    where x.id = sweep;
    return false;
  end if;

  -- Too few to be the whole list: something's wrong, so don't unmark anyone.
  select count(*) into n from public.artists a where a.seen_at >= s.started_at;
  if n = 0 or n < s.total * 0.9 then
    raise exception 'The list ended early: % of % artists', n, s.total;
  end if;
  select max(x.started_at) into before from public.artist_sweeps x where x.finished_at is not null;
  update public.artists a set verified = false where a.verified and a.seen_at < before;
  update public.artist_sweeps x set finished_at = now(), last_run_at = now(), error = null where x.id = sweep;
  return true;
end;
$$;

create or replace function public.fail_artist_sweep(sweep bigint, why text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.artist_sweeps set last_run_at = now(), error = left(why, 2000) where id = sweep;
$$;

revoke execute on function public.artist_sync_plan() from public, anon, authenticated;
revoke execute on function public.save_artists(bigint, integer, integer, jsonb) from public, anon, authenticated;
revoke execute on function public.fail_artist_sweep(bigint, text) from public, anon, authenticated;
grant execute on function public.artist_sync_plan() to service_role;
grant execute on function public.save_artists(bigint, integer, integer, jsonb) to service_role;
grant execute on function public.fail_artist_sweep(bigint, text) to service_role;

-- -----------------------------------------------------------------------------
-- Admins
-- -----------------------------------------------------------------------------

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
        from public.artist_sweeps order by id desc limit 1) s));
end;
$$;

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
  'remove', 'export', 'dismiss_reports', 'award', 'revoke_award',
  'add_logger', 'remove_logger', 'warn_contacts', 'review_ai_report',
  'save_ai_label', 'withdraw_ai_label', 'answer_ai_label', 'hide_artist', 'show_artist'));

-- Take an artist off Shardfolio (when they ask, say), or put them back.
create or replace function public.admin_hide_artist(artist bigint, hide boolean, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who text;
begin
  perform public.require_admin();
  perform public.require_reason(why);
  update public.artists set hidden = hide where author_id = artist returning nick into who;
  if who is null then raise exception 'No such artist'; end if;
  perform public.log_moderation(null, case when hide then 'hide_artist' else 'show_artist' end, why,
    jsonb_build_object('author_id', artist, 'nick', who));
end;
$$;

revoke execute on function public.admin_artist_sync() from public, anon;
revoke execute on function public.admin_hide_artist(bigint, boolean, text) from public, anon;
grant execute on function public.admin_artist_sync() to authenticated;
grant execute on function public.admin_hide_artist(bigint, boolean, text) to authenticated;
