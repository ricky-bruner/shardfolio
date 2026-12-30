-- =============================================================================
-- AI art reports, step 1: private reports and their review
-- =============================================================================
--
-- A signed-in collector can point an admin at something checkable about how a
-- Displate design was made: the artist's own public statement, or an AI marker
-- a named tool found in the image. "It looks like AI" isn't a basis. Reports
-- go to admins only: nothing here is public, and there are no public counts.
-- An admin decides whether each one's source holds up. Publishing a label is
-- a later, separate step.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

create table public.ai_reports (
  id            bigint generated always as identity primary key,
  design_ref_id bigint not null references public.design_refs (id),
  -- Null once the reporter deletes their account; the report stays.
  reporter_id   uuid references public.profiles (id) on delete set null,
  basis         text not null check (basis in ('artist_says_ai', 'artist_says_no_ai', 'marker')),
  -- Where it can be checked. Statements always need one.
  source_url    text check (source_url ~ '^https://[^[:space:]]+$' and char_length(source_url) <= 500),
  -- What found the marker.
  tool          text check (tool in ('openai_verify', 'google_synthid', 'content_credentials', 'other')),
  details       text not null check (char_length(btrim(details)) between 10 and 1000),
  -- Null while it waits for an admin.
  decision      text check (decision in ('sourced', 'not_enough')),
  decision_note text check (char_length(decision_note) <= 1000),
  reviewed_by   uuid references public.profiles (id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  constraint ai_reports_checkable check (
    case when basis = 'marker' then tool is not null else source_url is not null and tool is null end)
);
create index ai_reports_design_idx on public.ai_reports (design_ref_id, created_at desc);
create index ai_reports_reporter_idx on public.ai_reports (reporter_id, created_at desc);
-- One waiting report per collector per design.
create unique index ai_reports_one_waiting on public.ai_reports (design_ref_id, reporter_id) where decision is null;

alter table public.ai_reports enable row level security;
revoke all on public.ai_reports from anon, authenticated;

-- Send a report. Accounts have to be a week old, and it's five a day.
create or replace function public.report_ai_art(
  design bigint, p_basis text, p_source text, p_tool text, p_details text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  src text := nullif(btrim(p_source), '');
  new_id bigint;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.is_suspended(me) then raise exception 'Your account is suspended'; end if;
  if (select p.created_at from public.profiles p where p.id = me) > now() - interval '7 days' then
    raise exception 'New accounts can send these after a week';
  end if;
  if not exists (select 1 from public.design_refs d where d.id = design) then
    raise exception 'Look up the design first';
  end if;
  if p_basis is null or p_basis not in ('artist_says_ai', 'artist_says_no_ai', 'marker') then
    raise exception 'Pick what you found';
  end if;
  if p_basis <> 'marker' and src is null then
    raise exception 'Add a link to where the artist says it';
  end if;
  if src is not null and (src !~ '^https://[^[:space:]]+$' or char_length(src) > 500) then
    raise exception 'The link must start with https://';
  end if;
  if p_basis = 'marker'
     and (p_tool is null or p_tool not in ('openai_verify', 'google_synthid', 'content_credentials', 'other')) then
    raise exception 'Pick the tool that found it';
  end if;
  if p_details is null or char_length(btrim(p_details)) < 10 then
    raise exception 'Say what it shows in a sentence or two';
  end if;
  if char_length(btrim(p_details)) > 1000 then raise exception 'Keep it under 1,000 characters'; end if;
  -- One at a time per collector, so the checks below can't be raced.
  perform pg_advisory_xact_lock(hashtextextended('ai_reports:' || me::text, 0));
  if exists (select 1 from public.ai_reports r
             where r.reporter_id = me and r.design_ref_id = design and r.decision is null) then
    raise exception 'Your report on this design is already waiting for review';
  end if;
  if (select count(*) from public.ai_reports r
      where r.reporter_id = me and r.created_at > now() - interval '1 day') >= 5 then
    raise exception 'That''s the most you can send in a day';
  end if;

  insert into public.ai_reports (design_ref_id, reporter_id, basis, source_url, tool, details)
  values (design, me, p_basis, src, case when p_basis = 'marker' then p_tool end, btrim(p_details))
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.report_ai_art(bigint, text, text, text, text) from public, anon;
grant execute on function public.report_ai_art(bigint, text, text, text, text) to authenticated;

-- Your own reports, newest first. The admin's note stays with admins.
create or replace function public.my_ai_reports()
returns table (id bigint, displate_id bigint, design_name text, basis text, decision text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, d.displate_id, d.name, r.basis, r.decision, r.created_at
  from public.ai_reports r join public.design_refs d on d.id = r.design_ref_id
  where r.reporter_id = auth.uid()
  order by r.created_at desc
  limit 50;
$$;
revoke execute on function public.my_ai_reports() from public, anon;
grant execute on function public.my_ai_reports() to authenticated;

-- For admins: one row per design, waiting ones first.
create or replace function public.admin_ai_reports(include_reviewed boolean default false)
returns table (
  design_ref_id bigint, displate_id bigint, design_name text, artist_name text, artist_nick text,
  brand_name text, image_url text, waiting integer, reports jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select d.id, d.displate_id, d.name, d.artist_name, d.artist_nick, d.brand_name, d.image_url,
         (count(*) filter (where r.decision is null))::int,
         jsonb_agg(jsonb_build_object(
           'id', r.id, 'basis', r.basis, 'source_url', r.source_url, 'tool', r.tool, 'details', r.details,
           'decision', r.decision, 'decision_note', r.decision_note, 'reviewed_at', r.reviewed_at,
           'reviewed_by', ap.username, 'reporter_id', r.reporter_id, 'reporter', rp.username,
           'created_at', r.created_at) order by r.created_at desc)
  from public.ai_reports r
  join public.design_refs d on d.id = r.design_ref_id
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.profiles ap on ap.id = r.reviewed_by
  where include_reviewed or r.decision is null
  group by d.id
  order by (count(*) filter (where r.decision is null)) = 0, max(r.created_at) desc;
end;
$$;
revoke execute on function public.admin_ai_reports(boolean) from public, anon;
grant execute on function public.admin_ai_reports(boolean) to authenticated;

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
  'remove', 'export', 'dismiss_reports', 'award', 'revoke_award',
  'add_logger', 'remove_logger', 'warn_contacts', 'review_ai_report'));

-- Decide one report, or change an earlier decision. Always with a reason, and
-- always logged. The log entry is about the design, so it names no collector.
create or replace function public.admin_review_ai_report(report bigint, verdict text, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.ai_reports;
begin
  perform public.require_admin();
  perform public.require_reason(why);
  if verdict is null or verdict not in ('sourced', 'not_enough') then
    raise exception 'Pick a decision';
  end if;
  select * into r from public.ai_reports where id = report for update;
  if r.id is null then raise exception 'No such report'; end if;
  update public.ai_reports
  set decision = verdict, decision_note = btrim(why), reviewed_by = auth.uid(), reviewed_at = now()
  where id = report;
  perform public.log_moderation(null, 'review_ai_report', why, jsonb_build_object(
    'report', r.id, 'design_ref_id', r.design_ref_id, 'basis', r.basis, 'from', r.decision, 'to', verdict));
end;
$$;
revoke execute on function public.admin_review_ai_report(bigint, text, text) from public, anon;
grant execute on function public.admin_review_ai_report(bigint, text, text) to authenticated;

-- The data export gains the collector's own AI art reports.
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
