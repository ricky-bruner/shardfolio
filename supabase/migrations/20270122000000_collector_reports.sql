-- Collector reports and warnings.
--
-- 1. Reports: a signed-in collector can report another collector (a deal
--    gone wrong, harassment) from a ping or from the collector's page. The
--    report goes to admins only, with the ping it's about attached; the
--    reported collector isn't told who reported them. Nothing is published.
-- 2. Warnings: after suspending someone, an admin can warn everyone who
--    exchanged a ping with them in the last 90 days. Each gets a notice on
--    their Interest page and in the bell count.

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------

create table if not exists public.collector_reports (
  id          bigint generated always as identity primary key,
  -- Null once the reporter deletes their account; the report stays.
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_id uuid not null references public.profiles (id) on delete cascade,
  ping_id     bigint references public.interest_pings (id) on delete set null,
  reason      text not null check (reason in (
                'never_paid', 'never_shipped', 'not_as_described', 'fake_offer', 'harassment', 'other')),
  details     text not null check (char_length(btrim(details)) between 10 and 2000),
  closed_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists collector_reports_reported_idx on public.collector_reports (reported_id, created_at desc);
create index if not exists collector_reports_reporter_idx on public.collector_reports (reporter_id, created_at desc);

alter table public.collector_reports enable row level security;
revoke all on public.collector_reports from anon, authenticated;

-- File a report. p_ping, when given, must be a ping between the two of you.
create or replace function public.report_collector(
  about_username text, p_reason text, p_details text, p_ping bigint default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
  new_id bigint;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.is_suspended(me) then raise exception 'Your account is suspended'; end if;
  select p.id into them from public.profiles p where p.username = lower(btrim(about_username));
  if them is null then raise exception 'No such collector'; end if;
  if them = me then raise exception 'You can''t report yourself'; end if;
  if p_reason not in ('never_paid', 'never_shipped', 'not_as_described', 'fake_offer', 'harassment', 'other') then
    raise exception 'Pick what happened';
  end if;
  if p_details is null or char_length(btrim(p_details)) < 10 then
    raise exception 'Say what happened in a sentence or two';
  end if;
  if char_length(p_details) > 2000 then raise exception 'Keep it under 2,000 characters'; end if;
  if p_ping is not null and not exists (
    select 1 from public.interest_pings ip
    where ip.id = p_ping
      and ((ip.sender_id = me and ip.recipient_id = them) or (ip.sender_id = them and ip.recipient_id = me))
  ) then
    raise exception 'That ping isn''t between the two of you';
  end if;
  if exists (select 1 from public.collector_reports r
             where r.reporter_id = me and r.reported_id = them and r.closed_at is null
               and r.created_at > now() - interval '1 day') then
    raise exception 'You''ve already reported them today';
  end if;
  if (select count(*) from public.collector_reports r
      where r.reporter_id = me and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'That''s the most reports you can send in a day';
  end if;

  insert into public.collector_reports (reporter_id, reported_id, ping_id, reason, details)
  values (me, them, p_ping, p_reason, btrim(p_details))
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.report_collector(text, text, text, bigint) from public, anon;
grant execute on function public.report_collector(text, text, text, bigint) to authenticated;

-- Reports for admins, one row per reported collector: open ones first.
create or replace function public.admin_collector_reports(include_closed boolean default false)
returns table (
  reported_id uuid,
  reported_username text,
  suspended boolean,
  open_reports integer,
  reports jsonb,
  last_reported_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select r.reported_id, tp.username, public.is_suspended(r.reported_id),
         (count(*) filter (where r.closed_at is null))::int,
         jsonb_agg(jsonb_build_object(
           'id', r.id, 'reason', r.reason, 'details', r.details,
           'reporter', rp.username, 'reporter_id', r.reporter_id,
           'created_at', r.created_at, 'closed_at', r.closed_at,
           'ping', case when ip.id is null then null else jsonb_build_object(
             'id', ip.id, 'shard_id', ip.shard_id, 'set_id', ip.set_id, 'want', ip.want,
             'status', ip.status, 'created_at', ip.created_at,
             'from_reporter', ip.sender_id = r.reporter_id,
             'item', coalesce(
               (select coalesce(d.display_name, d.name) || ' (' || sh.item_code || ')'
                from public.shards sh join public.designs d on d.id = sh.design_id where sh.id = ip.shard_id),
               (select st.name || ' (set)' from public.sets st where st.id = ip.set_id)))
           end)
           order by r.created_at desc),
         max(r.created_at)
  from public.collector_reports r
  join public.profiles tp on tp.id = r.reported_id
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.interest_pings ip on ip.id = r.ping_id
  where include_closed or r.closed_at is null
  group by r.reported_id, tp.username
  order by max(r.created_at) desc;
end;
$$;
revoke execute on function public.admin_collector_reports(boolean) from public, anon;
grant execute on function public.admin_collector_reports(boolean) to authenticated;

-- Close a collector's open reports (dealt with, or nothing to do), logged.
create or replace function public.admin_close_collector_reports(target uuid, why text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform public.require_admin();
  update public.collector_reports set closed_at = now()
  where reported_id = target and closed_at is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No open reports'; end if;
  perform public.log_moderation(target, 'dismiss_reports', why,
    jsonb_build_object('collector_reports', n));
  return n;
end;
$$;
revoke execute on function public.admin_close_collector_reports(uuid, text) from public, anon;
grant execute on function public.admin_close_collector_reports(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Warnings to the people a suspended collector was in touch with
-- ---------------------------------------------------------------------------

create table if not exists public.interest_warnings (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  -- Kept as text: the suspended account may later be deleted.
  about_username text not null,
  -- What they were in touch about (the latest ping between them).
  shard_id    bigint references public.shards (id) on delete set null,
  set_id      bigint references public.sets (id) on delete set null,
  seen_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists interest_warnings_user_idx on public.interest_warnings (user_id, created_at desc);

alter table public.interest_warnings enable row level security;
revoke all on public.interest_warnings from anon, authenticated;

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
  'remove', 'export', 'dismiss_reports', 'award', 'revoke_award',
  'add_logger', 'remove_logger', 'warn_contacts'));

-- Who a collector exchanged pings with in the last 90 days, and whether
-- they've been warned about them already.
create or replace function public.admin_ping_contacts(target uuid)
returns table (contacts integer, warned integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  with c as (
    select distinct case when ip.sender_id = target then ip.recipient_id else ip.sender_id end as uid
    from public.interest_pings ip
    where (ip.sender_id = target or ip.recipient_id = target)
      and ip.created_at > now() - interval '90 days'
  )
  select count(*)::int,
         (count(*) filter (where exists (
            select 1 from public.interest_warnings w
            where w.user_id = c.uid
              and w.about_username = (select p.username from public.profiles p where p.id = target))))::int
  from c;
end;
$$;
revoke execute on function public.admin_ping_contacts(uuid) from public, anon;
grant execute on function public.admin_ping_contacts(uuid) to authenticated;

-- Warn everyone a suspended collector exchanged pings with in the last 90
-- days (once each). Returns how many were warned.
create or replace function public.admin_warn_contacts(target uuid, why text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text;
  n integer;
begin
  perform public.require_admin();
  perform public.require_reason(why);
  if not public.is_suspended(target) then raise exception 'Suspend them first'; end if;
  select p.username into name from public.profiles p where p.id = target;
  if name is null then raise exception 'They have no username to show'; end if;

  insert into public.interest_warnings (user_id, about_username, shard_id, set_id)
  select distinct on (x.uid) x.uid, name, x.shard_id, x.set_id
  from (
    select case when ip.sender_id = target then ip.recipient_id else ip.sender_id end as uid,
           ip.shard_id, ip.set_id, ip.created_at
    from public.interest_pings ip
    where (ip.sender_id = target or ip.recipient_id = target)
      and ip.created_at > now() - interval '90 days'
  ) x
  where not exists (select 1 from public.interest_warnings w where w.user_id = x.uid and w.about_username = name)
  order by x.uid, x.created_at desc;
  get diagnostics n = row_count;

  perform public.log_moderation(target, 'warn_contacts', why, jsonb_build_object('warned', n));
  return n;
end;
$$;
revoke execute on function public.admin_warn_contacts(uuid, text) from public, anon;
grant execute on function public.admin_warn_contacts(uuid, text) to authenticated;

-- Your warnings, newest first.
create or replace function public.my_interest_warnings()
returns table (id bigint, about_username text, shard_id bigint, set_id bigint, seen boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, w.about_username, w.shard_id, w.set_id, w.seen_at is not null, w.created_at
  from public.interest_warnings w
  where w.user_id = auth.uid()
  order by w.created_at desc
  limit 50;
$$;
revoke execute on function public.my_interest_warnings() from public, anon;
grant execute on function public.my_interest_warnings() to authenticated;

create or replace function public.mark_interest_warnings_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.interest_warnings set seen_at = now() where user_id = auth.uid() and seen_at is null;
$$;
revoke execute on function public.mark_interest_warnings_seen() from public, anon;
grant execute on function public.mark_interest_warnings_seen() to authenticated;

-- The bell: new pings, "messaged" answers, and unseen warnings.
create or replace function public.my_interest_unread()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    select count(*) from public.interest_pings ip
    where ip.recipient_id = auth.uid() and ip.seen_at is null
      and not public.is_suspended(ip.sender_id)
      and not exists (select 1 from public.interest_blocks b
                      where b.user_id = ip.recipient_id and b.blocked_id = ip.sender_id)
  )::int + (
    select count(*) from public.interest_pings ip
    where ip.sender_id = auth.uid() and ip.status = 'contacted' and ip.sender_seen_at is null
  )::int + (
    select count(*) from public.interest_warnings w
    where w.user_id = auth.uid() and w.seen_at is null
  )::int;
$$;
revoke execute on function public.my_interest_unread() from public, anon;
grant execute on function public.my_interest_unread() to authenticated;

-- The data export gains the collector's own reports and warnings.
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
    'interest_warnings', coalesce((
      select jsonb_agg(jsonb_build_object('about', w.about_username, 'created_at', w.created_at, 'seen_at', w.seen_at)
                       order by w.created_at)
      from public.interest_warnings w
      where w.user_id = target), '[]'::jsonb)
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
