-- The AI Free seal on an artist's page. Two ways to get one, and the page says
-- which: the artist says so themselves (from an account whose Displate artist
-- page an admin approved), or an admin who knows how they work gives it.
-- Not having one never means anything, and nothing here says otherwise.
--
-- Separate from the AI art records (ai_*), which stay hidden; this is public.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

create table public.ai_free_grants (
  author_id  bigint primary key references public.artists (author_id) on delete cascade,
  given_by   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.ai_free_attestations (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  author_id   bigint not null references public.artists (author_id) on delete cascade,
  -- The approved page name it was said under.
  artist_nick text not null,
  created_at  timestamptz not null default now(),
  -- An admin took it down; the artist can't put it back themselves.
  removed_at  timestamptz
);
create index ai_free_attestations_author_idx on public.ai_free_attestations (author_id);

alter table public.ai_free_grants enable row level security;
alter table public.ai_free_attestations enable row level security;
revoke all on public.ai_free_grants, public.ai_free_attestations from anon, authenticated;

-- Every artist with the seal, and who it comes from: the artist's own word
-- when there is one. That stands while their page link is approved and they
-- aren't suspended. No seal at all if they've said here that they use AI.
create or replace function public.ai_free_seals()
returns table (author_id bigint, source text, since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with own as (
    select at.author_id, min(at.created_at) as since
    from public.ai_free_attestations at
    join public.artists a on a.author_id = at.author_id
    join public.artist_links l on l.user_id = at.user_id and l.status = 'approved'
      and lower(l.artist_nick) = lower(a.nick) and lower(l.artist_nick) = lower(at.artist_nick)
    where at.removed_at is null and not public.is_suspended(at.user_id)
    group by at.author_id
  )
  select a.author_id, case when o.author_id is null then 'admin' else 'artist' end, coalesce(o.since, g.created_at)
  from public.artists a
  left join own o on o.author_id = a.author_id
  left join public.ai_free_grants g on g.author_id = a.author_id
  where (o.author_id is not null or g.author_id is not null) and not a.hidden
    and not exists (
      select 1 from public.ai_statements s
      where lower(s.artist_nick) = lower(a.nick) and s.uses_ai <> 'none' and not s.hidden
        and public.ai_statement_stands(s.user_id, s.artist_nick));
$$;
revoke execute on function public.ai_free_seals() from public;
grant execute on function public.ai_free_seals() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- The artist search and page, now with the seal
-- -----------------------------------------------------------------------------

drop function if exists public.search_artists(text, text, integer, integer);
create or replace function public.search_artists(
  q text default '', sort text default 'displate', skip integer default 0, how_many integer default 24,
  ai_free_only boolean default false)
returns table (author_id bigint, nick text, display_name text, avatar_url text, artworks_count integer,
               samples jsonb, total bigint, ai_free text)
language sql
stable
set search_path = ''
as $$
  with asked as (
    select btrim(public.fold_text(left(q, 100))) as term
  ), seals as materialized (
    select f.author_id, f.source from public.ai_free_seals() f
  )
  select a.author_id, a.nick, a.display_name, a.avatar_url, a.artworks_count, a.samples, count(*) over (), f.source
  from public.artists a
  cross join asked
  left join seals f on f.author_id = a.author_id
  where a.verified and not a.hidden
    and (f.source is not null or not coalesce(ai_free_only, false))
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
revoke execute on function public.search_artists(text, text, integer, integer, boolean) from public;
grant execute on function public.search_artists(text, text, integer, integer, boolean) to anon, authenticated;

drop function if exists public.get_artist(text);
create or replace function public.get_artist(page_name text)
returns table (author_id bigint, nick text, display_name text, avatar_url text, artworks_count integer,
               samples jsonb, verified boolean, works_read boolean, ai_free text, ai_free_since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.author_id, a.nick, a.display_name, a.avatar_url, a.artworks_count, a.samples, a.verified,
         coalesce(w.read_at is not null, false), f.source, f.since
  from public.artists a
  left join public.artist_works w on w.author_id = a.author_id
  left join public.ai_free_seals() f on f.author_id = a.author_id
  where lower(a.nick) = lower(page_name) and not a.hidden
  -- A page name can pass to someone else: the one listed last has it now.
  order by a.seen_at desc
  limit 1;
$$;
revoke execute on function public.get_artist(text) from public;
grant execute on function public.get_artist(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- The artist's own word
-- -----------------------------------------------------------------------------

-- Where you stand: the artist your approved page belongs to (no row when it
-- isn't approved or isn't on the verified list), and your seal.
create or replace function public.my_ai_free()
returns table (nick text, display_name text, source text, said_at timestamptz, removed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select a.nick, a.display_name, f.source,
         case when lower(at.artist_nick) = lower(a.nick) then at.created_at end,
         coalesce(at.removed_at is not null, false)
  from public.artist_links l
  join public.artists a on lower(a.nick) = lower(l.artist_nick) and a.verified and not a.hidden
  left join public.ai_free_attestations at on at.user_id = l.user_id
  left join public.ai_free_seals() f on f.author_id = a.author_id
  where l.user_id = auth.uid() and l.status = 'approved'
  order by a.seen_at desc
  limit 1;
$$;
revoke execute on function public.my_ai_free() from public, anon;
grant execute on function public.my_ai_free() to authenticated;

-- Say you don't use AI in any of your work, or take it back.
create or replace function public.save_ai_free(say boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mine record;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.ai_free_attestations at where at.user_id = me and at.removed_at is not null) then
    raise exception 'An admin has removed your seal. Email us if that''s wrong';
  end if;
  if not coalesce(say, false) then
    delete from public.ai_free_attestations at where at.user_id = me;
    return;
  end if;
  if public.is_suspended(me) then raise exception 'Your account is suspended'; end if;
  select a.author_id, l.artist_nick into mine
  from public.artist_links l
  join public.artists a on lower(a.nick) = lower(l.artist_nick) and a.verified and not a.hidden
  where l.user_id = me and l.status = 'approved'
  order by a.seen_at desc
  limit 1;
  if mine.author_id is null then raise exception 'This needs an approved link to a verified Displate artist page'; end if;
  if exists (select 1 from public.ai_statements s where s.user_id = me and s.uses_ai <> 'none'
             and lower(s.artist_nick) = lower(mine.artist_nick)) then
    raise exception 'You''ve said here that you use AI. Change that first';
  end if;
  insert into public.ai_free_attestations as t (user_id, author_id, artist_nick)
  values (me, mine.author_id, mine.artist_nick)
  on conflict (user_id) do update
    set author_id = excluded.author_id, artist_nick = excluded.artist_nick, created_at = now()
    where t.author_id <> excluded.author_id or lower(t.artist_nick) <> lower(excluded.artist_nick);
end;
$$;
revoke execute on function public.save_ai_free(boolean) from public, anon;
grant execute on function public.save_ai_free(boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Admins
-- -----------------------------------------------------------------------------

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
  'remove', 'export', 'dismiss_reports', 'award', 'revoke_award',
  'add_logger', 'remove_logger', 'warn_contacts', 'review_ai_report',
  'save_ai_label', 'withdraw_ai_label', 'answer_ai_label', 'hide_artist', 'show_artist',
  'give_seal', 'remove_seal', 'allow_seal'));

-- Every seal, given or said, and the ones taken down. `showing`: who the seal
-- on their page comes from, if there is one.
create or replace function public.admin_ai_free()
returns table (author_id bigint, nick text, display_name text, given_at timestamptz, said_at timestamptz,
               said_by text, removed_at timestamptz, showing text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select a.author_id, a.nick, a.display_name, g.created_at, at.created_at, at.username, at.removed_at, f.source
  from public.artists a
  left join public.ai_free_grants g on g.author_id = a.author_id
  left join lateral (
    select t.created_at, t.removed_at, p.username
    from public.ai_free_attestations t join public.profiles p on p.id = t.user_id
    where t.author_id = a.author_id
    order by t.created_at desc limit 1) at on true
  left join public.ai_free_seals() f on f.author_id = a.author_id
  where g.author_id is not null or at.created_at is not null
  order by a.search;
end;
$$;
revoke execute on function public.admin_ai_free() from public, anon;
grant execute on function public.admin_ai_free() to authenticated;

-- 'give' the seal; 'remove' it, wherever it came from; or 'allow' the artist
-- to say it again after a removal.
create or replace function public.admin_set_ai_free(artist bigint, act text, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who text;
  sayer uuid;
  n integer;
  m integer;
begin
  perform public.require_admin();
  perform public.require_reason(why);
  select a.nick into who from public.artists a where a.author_id = artist;
  if who is null then raise exception 'No such artist'; end if;
  select at.user_id into sayer from public.ai_free_attestations at
  where at.author_id = artist order by at.created_at desc limit 1;

  if act = 'give' then
    insert into public.ai_free_grants (author_id, given_by) values (artist, auth.uid()) on conflict do nothing;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'You''ve already given them the seal'; end if;
  elsif act = 'remove' then
    delete from public.ai_free_grants g where g.author_id = artist;
    get diagnostics n = row_count;
    update public.ai_free_attestations at set removed_at = now() where at.author_id = artist and at.removed_at is null;
    get diagnostics m = row_count;
    if n + m = 0 then raise exception 'They don''t have the seal'; end if;
  elsif act = 'allow' then
    -- Their old word goes too: it's theirs to say again.
    delete from public.ai_free_attestations at where at.author_id = artist and at.removed_at is not null;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Nothing was removed'; end if;
  else
    raise exception 'Pick what to do';
  end if;
  perform public.log_moderation(sayer, act || '_seal', why, jsonb_build_object('author_id', artist, 'nick', who));
end;
$$;
revoke execute on function public.admin_set_ai_free(bigint, text, text) from public, anon;
grant execute on function public.admin_set_ai_free(bigint, text, text) to authenticated;

-- The data export gains what the artist said.
create or replace function public.admin_export_collector(target uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = target) then
    raise exception 'No such collector';
  end if;

  select jsonb_build_object(
    'exported_at', now(),
    'account', jsonb_build_object('email', u.email, 'created_at', u.created_at,
                                  'last_sign_in_at', u.last_sign_in_at),
    'profile', to_jsonb(p) - 'id' - 'role',
    'collection', coalesce((
      select jsonb_agg(to_jsonb(us) - 'user_id' || jsonb_build_object('item_code', sh.item_code)
                       order by sh.item_code)
      from public.user_shards us join public.shards sh on sh.id = us.shard_id
      where us.user_id = target), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(to_jsonb(n) - 'user_id' || jsonb_build_object('item_code', sh.item_code)
                       order by sh.item_code)
      from public.user_shard_notes n join public.shards sh on sh.id = n.shard_id
      where n.user_id = target), '[]'::jsonb),
    'misprints', coalesce((
      select jsonb_agg(to_jsonb(m) - 'user_id') from public.user_misprints m
      where m.user_id = target), '[]'::jsonb),
    'limited_editions', coalesce((
      select jsonb_agg(to_jsonb(c) - 'user_id' || jsonb_build_object('title', e.title)
                       order by e.title, c.copy_no)
      from public.user_editions c join public.editions e on e.displate_id = c.displate_id
      where c.user_id = target), '[]'::jsonb),
    'edition_wishlist', coalesce((
      select jsonb_agg(jsonb_build_object('displate_id', w.displate_id, 'title', e.title, 'added_at', w.created_at)
                       order by w.created_at)
      from public.edition_wishes w join public.editions e on e.displate_id = w.displate_id
      where w.user_id = target), '[]'::jsonb),
    'set_offers', coalesce((
      select jsonb_agg(to_jsonb(so) - 'user_id' || jsonb_build_object('set', st.name))
      from public.set_offers so join public.sets st on st.id = so.set_id
      where so.user_id = target), '[]'::jsonb),
    'contacts', (select to_jsonb(pc) - 'user_id' from public.profile_contacts pc where pc.user_id = target),
    'sale_reports', coalesce((
      select jsonb_agg(to_jsonb(ss) - 'reporter_id' || jsonb_build_object('item_code', sh.item_code)
                       order by ss.sold_on)
      from public.shard_sales ss join public.shards sh on sh.id = ss.shard_id
      where ss.reporter_id = target), '[]'::jsonb),
    'edition_sale_reports', coalesce((
      select jsonb_agg(to_jsonb(es) - 'reporter_id' || jsonb_build_object('title', e.title)
                       order by es.sold_on)
      from public.edition_sales es join public.editions e on e.displate_id = es.displate_id
      where es.reporter_id = target), '[]'::jsonb),
    'set_ideas', coalesce((
      select jsonb_agg(to_jsonb(i) - 'author_id' || jsonb_build_object(
               'slots', coalesce((select jsonb_agg(to_jsonb(sl) - 'idea_id' order by sl.position)
                                  from public.set_idea_slots sl where sl.idea_id = i.id), '[]'::jsonb)))
      from public.set_ideas i where i.author_id = target), '[]'::jsonb),
    'ideas_liked', coalesce((
      select jsonb_agg(jsonb_build_object('idea_id', l.idea_id, 'title', i.title))
      from public.set_idea_likes l join public.set_ideas i on i.id = l.idea_id
      where l.user_id = target), '[]'::jsonb),
    'ideas_reported', coalesce((
      select jsonb_agg(to_jsonb(r) - 'reporter_id') from public.set_idea_reports r
      where r.reporter_id = target), '[]'::jsonb),
    'activity', coalesce((
      select jsonb_agg(to_jsonb(e) - 'user_id' order by e.created_at)
      from public.collector_events e where e.user_id = target), '[]'::jsonb),
    'listing_wording', (select to_jsonb(ld) - 'user_id' from public.listing_defaults ld where ld.user_id = target),
    'following', coalesce((
      select jsonb_agg(jsonb_build_object('username', p2.username, 'followed_at', f.created_at)
                       order by f.created_at)
      from public.collector_follows f join public.profiles p2 on p2.id = f.followed_id
      where f.follower_id = target), '[]'::jsonb),
    'achievements', coalesce((
      select jsonb_agg(jsonb_build_object('code', a.code, 'earned_at', a.earned_at, 'awarded', a.awarded_by is not null)
                       order by a.earned_at)
      from public.collector_achievements a where a.user_id = target), '[]'::jsonb),
    'sales_logger', (select jsonb_build_object('since', sl.added_at)
                     from public.sales_loggers sl where sl.user_id = target),
    'interest_sent', coalesce((
      select jsonb_agg(to_jsonb(ip) - 'sender_id' - 'recipient_id' || jsonb_build_object('to', p2.username)
                       order by ip.created_at)
      from public.interest_pings ip join public.profiles p2 on p2.id = ip.recipient_id
      where ip.sender_id = target), '[]'::jsonb),
    'interest_received', coalesce((
      select jsonb_agg(to_jsonb(ip) - 'sender_id' - 'recipient_id' || jsonb_build_object('from', p2.username)
                       order by ip.created_at)
      from public.interest_pings ip join public.profiles p2 on p2.id = ip.sender_id
      where ip.recipient_id = target), '[]'::jsonb),
    'interest_blocked', coalesce((
      select jsonb_agg(jsonb_build_object('username', p2.username, 'blocked_at', b.created_at))
      from public.interest_blocks b join public.profiles p2 on p2.id = b.blocked_id
      where b.user_id = target), '[]'::jsonb),
    'collector_reports_made', coalesce((
      select jsonb_agg(jsonb_build_object('about', p2.username, 'reason', r.reason, 'details', r.details,
                                          'created_at', r.created_at, 'closed_at', r.closed_at)
                       order by r.created_at)
      from public.collector_reports r join public.profiles p2 on p2.id = r.reported_id
      where r.reporter_id = target), '[]'::jsonb),
    'ai_reports_made', coalesce((
      select jsonb_agg(jsonb_build_object('design', d.name, 'displate_id', d.displate_id, 'basis', r.basis,
                                          'source_url', r.source_url, 'tool', r.tool, 'details', r.details, 'finding', r.finding,
                                          'decision', r.decision, 'created_at', r.created_at)
                       order by r.created_at)
      from public.ai_reports r join public.design_refs d on d.id = r.design_ref_id
      where r.reporter_id = target), '[]'::jsonb),
    'ai_statements', coalesce((
      select jsonb_agg(jsonb_build_object('design', d.name, 'displate_id', d.displate_id, 'uses_ai', s.uses_ai,
                                          'note', s.note, 'hidden', s.hidden,
                                          'created_at', s.created_at, 'updated_at', s.updated_at)
                       order by s.created_at)
      from public.ai_statements s left join public.design_refs d on d.id = s.design_ref_id
      where s.user_id = target), '[]'::jsonb),
    'interest_warnings', coalesce((
      select jsonb_agg(jsonb_build_object('about', w.about_username, 'created_at', w.created_at, 'seen_at', w.seen_at)
                       order by w.created_at)
      from public.interest_warnings w
      where w.user_id = target), '[]'::jsonb),
    'guides_seen', coalesce((
      select jsonb_agg(jsonb_build_object('guide', g.guide, 'seen_at', g.seen_at) order by g.seen_at)
      from public.guides_seen g
      where g.user_id = target), '[]'::jsonb),
    'backing_plates', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'design', d.name, 'displate_id', d.displate_id,
               'size', b.size, 'finish', b.finish, 'orientation', b.orientation,
               'tags', b.tags, 'note', b.note, 'layout', b.layout,
               'sets', coalesce((select jsonb_agg(st.name order by st.name)
                                from public.backing_plate_sets s join public.sets st on st.id = s.set_id
                                where s.plate_id = b.id), '[]'::jsonb),
               'hidden', b.hidden, 'removed_at', b.removed_at,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.created_at)
      from public.backing_plates b join public.design_refs d on d.id = b.design_ref_id
      where b.author_id = target), '[]'::jsonb),
    'plates_liked', coalesce((
      select jsonb_agg(jsonb_build_object('plate_id', l.plate_id, 'design', d.name, 'liked_at', l.created_at)
                       order by l.created_at)
      from public.backing_plate_likes l
      join public.backing_plates b on b.id = l.plate_id
      join public.design_refs d on d.id = b.design_ref_id
      where l.user_id = target), '[]'::jsonb),
    'plates_reported', coalesce((
      select jsonb_agg(jsonb_build_object('plate_id', r.plate_id, 'reason', r.reason, 'created_at', r.created_at)
                       order by r.created_at)
      from public.backing_plate_reports r
      where r.reporter_id = target), '[]'::jsonb),
    'artist_link', (select to_jsonb(al) - 'user_id' from public.artist_links al where al.user_id = target),
    'seal_statement', (select to_jsonb(at) - 'user_id' - 'author_id' from public.ai_free_attestations at where at.user_id = target),
    'notices', coalesce((
      select jsonb_agg(to_jsonb(n) - 'user_id' - 'id' order by n.created_at)
      from public.notices n
      where n.user_id = target), '[]'::jsonb)
  )
  into result
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = target;

  perform public.log_moderation(target, 'export', 'Data export');
  return result;
end;
$$;
revoke execute on function public.admin_export_collector(uuid) from public, anon;
grant execute on function public.admin_export_collector(uuid) to authenticated;

commit;
