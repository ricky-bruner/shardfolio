-- =============================================================================
-- AI art reports, step 3: artists saying how they made their own work
-- =============================================================================
--
-- A collector whose Displate artist page an admin approved can say whether AI
-- was used: for one of their designs, or for all their work. It's their own
-- statement and shows as such, straight away. It stops showing if their link
-- is no longer approved, they're suspended, or an admin hides it.
--
-- Hidden with the rest until ai_settings.is_open (see 20270221000000).
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

create table public.ai_statements (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  -- The approved artist name it was made under.
  artist_nick   text not null check (artist_nick ~ '^[A-Za-z0-9_.-]{1,60}$'),
  -- Null: about all their work.
  design_ref_id bigint references public.design_refs (id),
  uses_ai       text not null check (uses_ai in ('none', 'some', 'yes')),
  note          text check (char_length(note) <= 300),
  hidden        boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- One design either used AI or didn't.
  constraint ai_statements_some_is_general check (uses_ai <> 'some' or design_ref_id is null)
);
create unique index ai_statements_one_general on public.ai_statements (user_id) where design_ref_id is null;
create unique index ai_statements_one_per_design on public.ai_statements (user_id, design_ref_id) where design_ref_id is not null;
create index ai_statements_design_idx on public.ai_statements (design_ref_id);
create index ai_statements_nick_idx on public.ai_statements (lower(artist_nick));
create trigger set_updated_at before update on public.ai_statements
  for each row execute function public.set_updated_at();

alter table public.ai_statements enable row level security;
revoke all on public.ai_statements from anon, authenticated;

-- Still made by the approved artist?
create or replace function public.ai_statement_stands(uid uuid, nick text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public.is_suspended(uid) and exists (
    select 1 from public.artist_links l
    where l.user_id = uid and l.status = 'approved' and lower(l.artist_nick) = lower(nick));
$$;
revoke execute on function public.ai_statement_stands(uuid, text) from public, anon, authenticated;

-- What the artist says about a design: about that one if they have, otherwise
-- what they say about all their work.
create or replace function public.ai_statement_for(p_displate bigint)
returns table (about_design boolean, uses_ai text, note text, artist_nick text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.design_ref_id is not null, s.uses_ai, s.note, s.artist_nick, s.updated_at
  from public.design_refs d
  join public.ai_statements s
    on lower(s.artist_nick) = lower(d.artist_nick) and (s.design_ref_id = d.id or s.design_ref_id is null)
  where d.displate_id = p_displate and not s.hidden
    and public.ai_statement_stands(s.user_id, s.artist_nick)
    and public.ai_records_open()
  order by (s.design_ref_id is null)
  limit 1;
$$;
revoke execute on function public.ai_statement_for(bigint) from public;
grant execute on function public.ai_statement_for(bigint) to anon, authenticated;

-- Your own, the general one first.
create or replace function public.my_ai_statements()
returns table (displate_id bigint, design_name text, uses_ai text, note text, hidden boolean, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select d.displate_id, d.name, s.uses_ai, s.note, s.hidden, s.updated_at
  from public.ai_statements s left join public.design_refs d on d.id = s.design_ref_id
  where s.user_id = auth.uid() and public.ai_statement_stands(s.user_id, s.artist_nick)
  order by (s.design_ref_id is not null), s.updated_at desc;
$$;
revoke execute on function public.my_ai_statements() from public, anon;
grant execute on function public.my_ai_statements() to authenticated;

-- Make or change a statement; p_uses null takes it back. p_displate null is
-- about all your work.
create or replace function public.save_ai_statement(p_displate bigint, p_uses text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  nick text;
  design bigint;
  words text := nullif(btrim(p_note), '');
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_displate is not null then
    select d.id into design from public.design_refs d where d.displate_id = p_displate;
    if design is null then raise exception 'Look up the design first'; end if;
  end if;
  -- You can take your own words back, unless an admin has hidden them (posting
  -- them again would undo that). Those aren't showing, and go with the account.
  if p_uses is null then
    if exists (select 1 from public.ai_statements s
        where s.user_id = me and s.design_ref_id is not distinct from design and s.hidden) then
      raise exception 'An admin has hidden this. Email us to have it removed';
    end if;
    delete from public.ai_statements s where s.user_id = me and s.design_ref_id is not distinct from design;
    return;
  end if;
  if not public.ai_records_open() then raise exception 'AI art records aren''t open yet'; end if;
  if public.is_suspended(me) then raise exception 'Your account is suspended'; end if;
  select l.artist_nick into nick from public.artist_links l where l.user_id = me and l.status = 'approved';
  if nick is null then raise exception 'Link your Displate artist page on your account first'; end if;
  if design is not null and not exists (
    select 1 from public.design_refs d where d.id = design and lower(d.artist_nick) = lower(nick)
  ) then
    raise exception 'That design isn''t on your artist page';
  end if;
  if p_uses not in ('none', 'some', 'yes') or (p_uses = 'some' and design is not null) then
    raise exception 'Pick an answer';
  end if;
  if char_length(words) > 300 then raise exception 'Keep the note under 300 characters'; end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_statements:' || me::text, 0));
  update public.ai_statements s set uses_ai = p_uses, note = words, artist_nick = nick
  where s.user_id = me and s.design_ref_id is not distinct from design;
  if not found then
    if (select count(*) from public.ai_statements s
        where s.user_id = me and s.created_at > now() - interval '1 day') >= 200 then
      raise exception 'That''s the most you can add in a day';
    end if;
    insert into public.ai_statements (user_id, artist_nick, design_ref_id, uses_ai, note)
    values (me, nick, design, p_uses, words);
  end if;
end;
$$;
revoke execute on function public.save_ai_statement(bigint, text, text) from public, anon;
grant execute on function public.save_ai_statement(bigint, text, text) to authenticated;

create or replace function public.admin_ai_statements()
returns table (
  id bigint, user_id uuid, username text, artist_nick text, displate_id bigint, design_name text,
  uses_ai text, note text, hidden boolean, stands boolean, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select s.id, s.user_id, p.username, s.artist_nick, d.displate_id, d.name, s.uses_ai, s.note, s.hidden,
         public.ai_statement_stands(s.user_id, s.artist_nick), s.updated_at
  from public.ai_statements s
  join public.profiles p on p.id = s.user_id
  left join public.design_refs d on d.id = s.design_ref_id
  order by s.updated_at desc
  limit 200;
end;
$$;
revoke execute on function public.admin_ai_statements() from public, anon;
grant execute on function public.admin_ai_statements() to authenticated;

-- Hide a statement (spam, or not theirs to make) or bring it back. An admin
-- can't change the artist's words. Changing them doesn't unhide it.
create or replace function public.admin_hide_ai_statement(p_statement bigint, p_hide boolean, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.ai_statements;
begin
  perform public.require_admin();
  perform public.require_reason(why);
  update public.ai_statements set hidden = coalesce(p_hide, true) where id = p_statement returning * into s;
  if s.id is null then raise exception 'No such statement'; end if;
  perform public.log_moderation(s.user_id, 'note', why, jsonb_build_object(
    'kind', 'ai_statement', 'statement', s.id, 'design_ref_id', s.design_ref_id, 'hidden', s.hidden));
end;
$$;
revoke execute on function public.admin_hide_ai_statement(bigint, boolean, text) from public, anon;
grant execute on function public.admin_hide_ai_statement(bigint, boolean, text) to authenticated;

-- The data export gains the artist's own statements.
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
                                          'source_url', r.source_url, 'tool', r.tool, 'details', r.details,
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
