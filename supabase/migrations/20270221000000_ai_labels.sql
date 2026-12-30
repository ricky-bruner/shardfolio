-- =============================================================================
-- AI art reports, step 2: sourced labels, and the artist's right to answer
-- =============================================================================
--
-- A label states a fact with a link to its source: what the artist said, or
-- what a named tool found. It can only be written from a report whose source
-- an admin has checked, and goes when that source stops holding up.
--
-- Anyone can answer a label without an account. A dispute from the artist (or
-- someone acting for them) hides it at once while an admin checks, unless it
-- has already been checked and kept. A reply can be shown beside it.
--
-- HIDDEN: ai_settings.is_open is false, so only admins can see or use any of
-- this. Opening it is a deliberate later step (see docs/decisions.md).
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

create table public.ai_settings (
  id      boolean primary key default true check (id),
  is_open boolean not null default false
);
insert into public.ai_settings default values;
alter table public.ai_settings enable row level security;
revoke all on public.ai_settings from anon, authenticated;

create or replace function public.ai_records_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.is_open from public.ai_settings s), false) or coalesce(public.is_admin(), false);
$$;
revoke execute on function public.ai_records_open() from public, anon, authenticated;

create table public.ai_labels (
  id            bigint generated always as identity primary key,
  design_ref_id bigint not null references public.design_refs (id),
  report_id     bigint not null references public.ai_reports (id),
  basis         text not null check (basis in ('artist_says_ai', 'artist_says_no_ai', 'marker')),
  tool          text check (tool in ('openai_verify', 'google_synthid', 'content_credentials', 'other')),
  source_url    text not null check (source_url ~ '^https://[^[:space:]]+$' and char_length(source_url) <= 500),
  -- What the source says, in neutral words. Shown with the label.
  summary       text not null check (char_length(btrim(summary)) between 10 and 300),
  -- The artist's own answer, as they wrote it.
  reply         text check (char_length(reply) <= 500),
  status        text not null default 'live' check (status in ('live', 'paused', 'withdrawn')),
  -- Disputed, checked and kept: later disputes wait in the queue without hiding it.
  upheld_at     timestamptz,
  checked_at    timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index ai_labels_one_each on public.ai_labels (design_ref_id, basis) where status <> 'withdrawn';
create index ai_labels_report_idx on public.ai_labels (report_id);
create trigger set_updated_at before update on public.ai_labels
  for each row execute function public.set_updated_at();

create table public.ai_answers (
  id          bigint generated always as identity primary key,
  label_id    bigint not null references public.ai_labels (id) on delete cascade,
  kind        text not null check (kind in ('dispute', 'reply')),
  role        text not null check (role in ('artist', 'representative', 'other')),
  -- Only for writing back; removed as soon as the answer is dealt with.
  contact     text check (char_length(contact) <= 200),
  message     text not null check (char_length(btrim(message)) between 10 and 2000),
  link        text check (link ~ '^https://[^[:space:]]+$' and char_length(link) <= 500),
  outcome     text check (outcome in ('kept', 'withdrawn')),
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  constraint ai_answers_reply_length check (kind <> 'reply' or char_length(btrim(message)) <= 500),
  constraint ai_answers_contact_gone check (resolved_at is null or contact is null)
);
create index ai_answers_label_idx on public.ai_answers (label_id, created_at desc);

alter table public.ai_labels enable row level security;
alter table public.ai_answers enable row level security;
revoke all on public.ai_labels, public.ai_answers from anon, authenticated;

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
  'remove', 'export', 'dismiss_reports', 'award', 'revoke_award',
  'add_logger', 'remove_logger', 'warn_contacts', 'review_ai_report',
  'save_ai_label', 'withdraw_ai_label', 'answer_ai_label'));

-- Take a label down for good and settle whatever was waiting on it.
create or replace function public.close_ai_label(label bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.ai_labels set status = 'withdrawn' where id = label;
  update public.ai_answers set outcome = 'withdrawn', resolved_at = now(), contact = null
  where label_id = label and resolved_at is null;
$$;
revoke execute on function public.close_ai_label(bigint) from public, anon, authenticated;

-- What visitors see for one design. Nothing while it's hidden or paused.
create or replace function public.ai_labels_for(p_displate bigint)
returns table (id bigint, basis text, tool text, source_url text, summary text, reply text, checked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.basis, l.tool, l.source_url, l.summary, l.reply, l.checked_at
  from public.ai_labels l join public.design_refs d on d.id = l.design_ref_id
  where d.displate_id = p_displate and l.status = 'live' and public.ai_records_open()
  order by l.checked_at desc;
$$;
revoke execute on function public.ai_labels_for(bigint) from public;
grant execute on function public.ai_labels_for(bigint) to anon, authenticated;

-- Answer a label, signed in or not.
create or replace function public.answer_ai_label(
  p_label bigint, p_kind text, p_role text, p_contact text, p_message text, p_link text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.ai_labels;
  lnk text := nullif(btrim(p_link), '');
  msg text := btrim(coalesce(p_message, ''));
  hide boolean;
begin
  if not public.ai_records_open() then raise exception 'AI art records aren''t open yet'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ai_answers', 0));
  select * into l from public.ai_labels where id = p_label and status = 'live' for update;
  if l.id is null then raise exception 'That label is no longer showing'; end if;
  if p_kind is null or p_kind not in ('dispute', 'reply') then raise exception 'Pick what you want to do'; end if;
  if p_role is null or p_role not in ('artist', 'representative', 'other') then raise exception 'Say who you are'; end if;
  if p_contact is null or p_contact !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or char_length(p_contact) > 200 then
    raise exception 'Add an email address we can answer';
  end if;
  if char_length(msg) < 10 then raise exception 'Write a sentence or two'; end if;
  if char_length(msg) > (case when p_kind = 'reply' then 500 else 2000 end) then raise exception 'That''s too long'; end if;
  if lnk is not null and (lnk !~ '^https://[^[:space:]]+$' or char_length(lnk) > 500) then
    raise exception 'The link must start with https://';
  end if;
  if (select count(*) from public.ai_answers a where a.label_id = l.id and a.resolved_at is null) >= 5
     or (select count(*) from public.ai_answers a where a.created_at > now() - interval '1 day') >= 50 then
    raise exception 'We can''t take more here right now. Please email us instead';
  end if;

  insert into public.ai_answers (label_id, kind, role, contact, message, link)
  values (l.id, p_kind, p_role, p_contact, msg, lnk);
  hide := p_kind = 'dispute' and p_role <> 'other' and l.upheld_at is null;
  if hide then update public.ai_labels set status = 'paused' where id = l.id; end if;
  return case when hide then 'hidden' else 'waiting' end;
end;
$$;
revoke execute on function public.answer_ai_label(bigint, text, text, text, text, text) from public;
grant execute on function public.answer_ai_label(bigint, text, text, text, text, text) to anon, authenticated;

-- Write a label from a report whose source holds up, or change its words.
create or replace function public.admin_save_ai_label(p_report bigint, p_source text, p_summary text)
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
begin
  perform public.require_admin();
  select * into r from public.ai_reports where id = p_report for update;
  if r.id is null then raise exception 'No such report'; end if;
  if r.decision is distinct from 'sourced' then raise exception 'Check its source first'; end if;
  if src !~ '^https://[^[:space:]]+$' or char_length(src) > 500 then
    raise exception 'A label needs a link to its source, starting with https://';
  end if;
  if char_length(words) not between 10 and 300 then raise exception 'Say what the source shows, in 10 to 300 characters'; end if;

  select l.id into label_id from public.ai_labels l
  where l.design_ref_id = r.design_ref_id and l.basis = r.basis and l.status <> 'withdrawn' for update;
  if label_id is null then
    insert into public.ai_labels (design_ref_id, report_id, basis, tool, source_url, summary)
    values (r.design_ref_id, r.id, r.basis, r.tool, src, words) returning id into label_id;
  else
    update public.ai_labels set report_id = r.id, tool = r.tool, source_url = src, summary = words, checked_at = now()
    where id = label_id;
  end if;
  perform public.log_moderation(null, 'save_ai_label', words, jsonb_build_object(
    'label', label_id, 'report', r.id, 'design_ref_id', r.design_ref_id, 'basis', r.basis, 'source_url', src));
  return label_id;
end;
$$;
revoke execute on function public.admin_save_ai_label(bigint, text, text) from public, anon;
grant execute on function public.admin_save_ai_label(bigint, text, text) to authenticated;

create or replace function public.admin_withdraw_ai_label(p_label bigint, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  perform public.require_reason(why);
  if not exists (select 1 from public.ai_labels where id = p_label and status <> 'withdrawn') then
    raise exception 'No such label';
  end if;
  perform public.close_ai_label(p_label);
  perform public.log_moderation(null, 'withdraw_ai_label', why, jsonb_build_object('label', p_label));
end;
$$;
revoke execute on function public.admin_withdraw_ai_label(bigint, text) from public, anon;
grant execute on function public.admin_withdraw_ai_label(bigint, text) to authenticated;

-- Settle an answer: keep the label (it shows again) or withdraw it. A reply
-- can be shown beside a kept label, exactly as written.
create or replace function public.admin_settle_ai_answer(p_answer bigint, p_keep boolean, p_show_reply boolean, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.ai_answers;
begin
  perform public.require_admin();
  perform public.require_reason(why);
  select * into a from public.ai_answers where id = p_answer and resolved_at is null for update;
  if a.id is null then raise exception 'Already dealt with'; end if;
  if p_keep is null then raise exception 'Pick a decision'; end if;
  if coalesce(p_show_reply, false) and (a.kind <> 'reply' or not p_keep) then
    raise exception 'Only a reply to a kept label can be shown';
  end if;
  if p_keep then
    update public.ai_answers set outcome = 'kept', resolved_at = now(), contact = null where id = a.id;
    update public.ai_labels l
    set reply = case when coalesce(p_show_reply, false) then a.message else l.reply end,
        upheld_at = case when a.kind = 'dispute' and a.role <> 'other' then now() else l.upheld_at end,
        -- Still hidden while another of the artist's disputes waits.
        status = case when l.status = 'paused' and not exists (
                   select 1 from public.ai_answers o where o.label_id = l.id and o.resolved_at is null
                     and o.kind = 'dispute' and o.role <> 'other') then 'live' else l.status end
    where l.id = a.label_id;
  else
    perform public.close_ai_label(a.label_id);
  end if;
  perform public.log_moderation(null, 'answer_ai_label', why, jsonb_build_object(
    'answer', a.id, 'label', a.label_id, 'kind', a.kind, 'kept', p_keep, 'reply_shown', coalesce(p_show_reply, false)));
end;
$$;
revoke execute on function public.admin_settle_ai_answer(bigint, boolean, boolean, text) from public, anon;
grant execute on function public.admin_settle_ai_answer(bigint, boolean, boolean, text) to authenticated;

-- Every label that isn't withdrawn, ones with an answer waiting first.
create or replace function public.admin_ai_labels()
returns table (
  id bigint, report_id bigint, displate_id bigint, design_name text, artist text, image_url text,
  basis text, tool text, source_url text, summary text, reply text, status text,
  checked_at timestamptz, answers jsonb, is_open boolean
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
         (select s.is_open from public.ai_settings s)
  from public.ai_labels l join public.design_refs d on d.id = l.design_ref_id
  where l.status <> 'withdrawn'
  order by not exists (select 1 from public.ai_answers a where a.label_id = l.id and a.resolved_at is null),
           l.checked_at desc;
end;
$$;
revoke execute on function public.admin_ai_labels() from public, anon;
grant execute on function public.admin_ai_labels() to authenticated;

-- Reports wait for the opening too, and a source that stops holding up takes
-- its label with it.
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

  insert into public.ai_reports (design_ref_id, reporter_id, basis, source_url, tool, details)
  values (design, me, p_basis, src, case when p_basis = 'marker' then p_tool end, btrim(p_details))
  returning id into new_id;
  return new_id;
end;
$$;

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
  -- A label can't outlive its source.
  if verdict = 'not_enough' then
    perform public.close_ai_label(l.id) from public.ai_labels l where l.report_id = report and l.status <> 'withdrawn';
  end if;
  perform public.log_moderation(null, 'review_ai_report', why, jsonb_build_object(
    'report', r.id, 'design_ref_id', r.design_ref_id, 'basis', r.basis, 'from', r.decision, 'to', verdict));
end;
$$;

commit;
