-- =============================================================================
-- AI art reports: the full details behind an AI marker
-- =============================================================================
--
-- A marker label shows everything about the check: the tool, exactly what it
-- reported, where the image came from, its size and when it was checked. Small
-- or compressed images give false results, so the image must be at least 1,000
-- pixels on its longer side.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

-- { tool_name (for 'other'), result, image_from, width, height, checked_on }
alter table public.ai_reports add column finding jsonb;
alter table public.ai_labels add column finding jsonb;
-- Not checked for rows from before this: they show without the details.
alter table public.ai_labels add constraint ai_labels_marker_details
  check (basis <> 'marker' or finding is not null) not valid;

-- The details, checked and with nothing else in them.
create or replace function public.ai_clean_finding(f jsonb, p_tool text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  tool_name text := btrim(coalesce(f ->> 'tool_name', ''));
  result text := btrim(coalesce(f ->> 'result', ''));
  w text := coalesce(f ->> 'width', '');
  h text := coalesce(f ->> 'height', '');
  on_day text := coalesce(f ->> 'checked_on', '');
  day date;
begin
  if p_tool = 'other' and char_length(tool_name) not between 2 and 80 then raise exception 'Name the tool'; end if;
  if char_length(result) not between 3 and 300 then
    raise exception 'Copy exactly what the tool reported, in up to 300 characters';
  end if;
  if coalesce(f ->> 'image_from', '') not in ('displate', 'artist', 'other') then
    raise exception 'Say where the image came from';
  end if;
  if w !~ '^[1-9][0-9]{0,4}$' or h !~ '^[1-9][0-9]{0,4}$' then raise exception 'Give the image''s size in pixels'; end if;
  if greatest(w::int, h::int) < 1000 then
    raise exception 'That image is too small to trust. Use one at least 1,000 pixels on its longer side';
  end if;
  begin
    if on_day !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'bad date'; end if;
    day := on_day::date;
  exception when others then
    raise exception 'Say when it was checked';
  end;
  -- A day's slack, for time zones ahead of the server's.
  if day < date '2022-01-01' or day > current_date + 1 then raise exception 'Say when it was checked'; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'tool_name', case when p_tool = 'other' then tool_name end, 'result', result, 'image_from', f ->> 'image_from',
    'width', w::int, 'height', h::int, 'checked_on', on_day));
end;
$$;
revoke execute on function public.ai_clean_finding(jsonb, text) from public, anon, authenticated;

drop function public.report_ai_art(bigint, text, text, text, text);
create or replace function public.report_ai_art(
  design bigint, p_basis text, p_source text, p_tool text, p_details text,
  p_finding jsonb default null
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
  if not public.ai_records_open() then raise exception 'AI art records aren''t open yet'; end if;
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

  insert into public.ai_reports (design_ref_id, reporter_id, basis, source_url, tool, details, finding)
  values (design, me, p_basis, src, case when p_basis = 'marker' then p_tool end, btrim(p_details),
          case when p_basis = 'marker' then public.ai_clean_finding(p_finding, p_tool) end)
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.report_ai_art(bigint, text, text, text, text, jsonb) from public, anon;
grant execute on function public.report_ai_art(bigint, text, text, text, text, jsonb) to authenticated;

drop function public.admin_save_ai_label(bigint, text, text);
create or replace function public.admin_save_ai_label(p_report bigint, p_source text, p_summary text, p_finding jsonb default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.ai_reports;
  src text := btrim(coalesce(p_source, ''));
  words text := btrim(coalesce(p_summary, ''));
  label_id bigint;
  found_what jsonb;
begin
  perform public.require_admin();
  select * into r from public.ai_reports where id = p_report for update;
  if r.id is null then raise exception 'No such report'; end if;
  if r.decision is distinct from 'sourced' then raise exception 'Check its source first'; end if;
  if src !~ '^https://[^[:space:]]+$' or char_length(src) > 500 then
    raise exception 'A label needs a link to its source, starting with https://';
  end if;
  if char_length(words) not between 10 and 300 then raise exception 'Say what the source shows, in 10 to 300 characters'; end if;

  if r.basis = 'marker' then
    found_what := public.ai_clean_finding(coalesce(p_finding, r.finding), r.tool);
  end if;

  select l.id into label_id from public.ai_labels l
  where l.design_ref_id = r.design_ref_id and l.basis = r.basis and l.status <> 'withdrawn' for update;
  if label_id is null then
    insert into public.ai_labels (design_ref_id, report_id, basis, tool, source_url, summary, finding)
    values (r.design_ref_id, r.id, r.basis, r.tool, src, words, found_what) returning id into label_id;
  else
    update public.ai_labels set report_id = r.id, tool = r.tool, source_url = src, summary = words, finding = found_what, checked_at = now()
    where id = label_id;
  end if;
  perform public.log_moderation(null, 'save_ai_label', words, jsonb_build_object(
    'label', label_id, 'report', r.id, 'design_ref_id', r.design_ref_id, 'basis', r.basis, 'source_url', src, 'finding', found_what));
  return label_id;
end;
$$;
revoke execute on function public.admin_save_ai_label(bigint, text, text, jsonb) from public, anon;
grant execute on function public.admin_save_ai_label(bigint, text, text, jsonb) to authenticated;

drop function public.ai_labels_for(bigint);
create or replace function public.ai_labels_for(p_displate bigint)
returns table (id bigint, basis text, tool text, source_url text, summary text, reply text, checked_at timestamptz, finding jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.basis, l.tool, l.source_url, l.summary, l.reply, l.checked_at, l.finding
  from public.ai_labels l join public.design_refs d on d.id = l.design_ref_id
  where d.displate_id = p_displate and l.status = 'live' and public.ai_records_open()
  order by l.checked_at desc;
$$;
revoke execute on function public.ai_labels_for(bigint) from public;
grant execute on function public.ai_labels_for(bigint) to anon, authenticated;

drop function public.admin_ai_labels();
create or replace function public.admin_ai_labels()
returns table (
  id bigint, report_id bigint, displate_id bigint, design_name text, artist text, image_url text,
  basis text, tool text, source_url text, summary text, reply text, status text,
  checked_at timestamptz, answers jsonb, is_open boolean, finding jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select l.id, l.report_id, d.displate_id, d.name, coalesce(d.brand_name, d.artist_name, d.artist_nick), d.image_url,
         l.basis, l.tool, l.source_url, l.summary, l.reply, l.status, l.checked_at,
         coalesce((select jsonb_agg(jsonb_build_object(
             'id', a.id, 'kind', a.kind, 'role', a.role, 'contact', a.contact, 'message', a.message,
             'link', a.link, 'created_at', a.created_at) order by a.created_at)
           from public.ai_answers a where a.label_id = l.id and a.resolved_at is null), '[]'::jsonb),
         (select s.is_open from public.ai_settings s), l.finding
  from public.ai_labels l join public.design_refs d on d.id = l.design_ref_id
  where l.status <> 'withdrawn'
  order by not exists (select 1 from public.ai_answers a where a.label_id = l.id and a.resolved_at is null),
           l.checked_at desc;
end;
$$;
revoke execute on function public.admin_ai_labels() from public, anon;
grant execute on function public.admin_ai_labels() to authenticated;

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
           'id', r.id, 'basis', r.basis, 'source_url', r.source_url, 'tool', r.tool, 'details', r.details, 'finding', r.finding,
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

-- The data export gains the details too.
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

commit;
