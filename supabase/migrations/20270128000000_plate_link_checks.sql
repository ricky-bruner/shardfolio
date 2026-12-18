-- =============================================================================
-- Removed Displate designs, and notices in the bell
-- =============================================================================
--
-- Backing plates link to designs that are for sale on Displate now. When an
-- artist or Displate takes a design down, its plates would link nowhere, so
-- the plate-link-check function looks at each design about once a day:
--
--   * a 404 (or 410) marks it missing; a second one at least 20 hours later
--     confirms it, and its plates are hidden ("removed by Displate");
--   * a normal page clears a missing mark;
--   * anything else (403, 429, 5xx, a timeout) changes nothing, so Displate
--     being down or blocking us never takes plates away.
--
-- Each suggester gets a notice in the bell. Admins can put a plate back;
-- its design is then never checked again, so a false alarm can't repeat.
--
-- Notices are a general inbox shown on the Interest page and counted by the
-- bell: removed and restored plates, and artist link reviews.

-- -----------------------------------------------------------------------------
-- Check state
-- -----------------------------------------------------------------------------

alter table public.design_refs
  add column if not exists checked_at      timestamptz,
  -- First 404 in a row; cleared by a normal answer.
  add column if not exists missing_since   timestamptz,
  -- Confirmed gone from Displate.
  add column if not exists removed_at      timestamptz,
  -- An admin put one of its plates back: don't check it again.
  add column if not exists link_checks_off boolean not null default false;

alter table public.backing_plates
  add column if not exists removed_at timestamptz;

create index if not exists design_refs_checked_idx on public.design_refs (checked_at nulls first);

-- A design Displate has removed can't be suggested again.
create or replace function public.check_plate_design_live()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select removed_at from public.design_refs where id = new.design_ref_id) is not null then
    raise exception 'Displate has removed this design';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_plate_design_live() from public, anon, authenticated;
create trigger check_plate_design_live before insert on public.backing_plates
  for each row execute function public.check_plate_design_live();

-- Removed plates leave the gallery like hidden ones (authors and admins still see them).
drop policy if exists "Plates are readable" on public.backing_plates;
create policy "Plates are readable" on public.backing_plates
  for select to anon, authenticated
  using (
    (not hidden and removed_at is null and not (select public.is_suspended(author_id)))
    or author_id = (select auth.uid())
    or (select public.is_admin())
  );

drop policy if exists "Users can like others' plates" on public.backing_plate_likes;
create policy "Users can like others' plates" on public.backing_plate_likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.backing_plates p
      where p.id = plate_id and not p.hidden and p.removed_at is null and p.author_id <> (select auth.uid())
    )
  );

-- A removed plate frees its design for that set too (if the design ever
-- comes back).
create or replace function public.check_backing_plate_set()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.backing_plate_sets s
    join public.backing_plates p on p.id = s.plate_id
    where s.set_id = new.set_id
      and p.id <> new.plate_id
      and not p.hidden
      and p.removed_at is null
      and p.design_ref_id = (select design_ref_id from public.backing_plates where id = new.plate_id)
  ) then
    raise exception 'That design is already a backing plate idea for one of these sets';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_backing_plate_set() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Notices
-- -----------------------------------------------------------------------------

create table if not exists public.notices (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in (
                'plate_removed', 'plate_restored', 'artist_approved', 'artist_rejected')),
  plate_id    bigint references public.backing_plates (id) on delete set null,
  -- Kept as text: the design or link may change later.
  subject     text check (char_length(subject) <= 200),
  note        text check (char_length(note) <= 1000),
  seen_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notices_user_idx on public.notices (user_id, created_at desc);

alter table public.notices enable row level security;
revoke all on public.notices from anon, authenticated;

-- Your notices, newest first.
create or replace function public.my_notices()
returns table (id bigint, kind text, plate_id bigint, subject text, note text, seen boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.kind, n.plate_id, n.subject, n.note, n.seen_at is not null, n.created_at
  from public.notices n
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit 50;
$$;
revoke execute on function public.my_notices() from public, anon;
grant execute on function public.my_notices() to authenticated;

create or replace function public.mark_notices_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notices set seen_at = now() where user_id = auth.uid() and seen_at is null;
$$;
revoke execute on function public.mark_notices_seen() from public, anon;
grant execute on function public.mark_notices_seen() to authenticated;

-- The bell: new pings, "messaged" answers, unseen warnings and notices.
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
  )::int + (
    select count(*) from public.notices n
    where n.user_id = auth.uid() and n.seen_at is null
  )::int;
$$;
revoke execute on function public.my_interest_unread() from public, anon;
grant execute on function public.my_interest_unread() to authenticated;

-- Artist link reviews now tell the collector.
create or replace function public.admin_review_artist_link(target uuid, approve boolean, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nick text;
begin
  perform public.require_admin();
  if not approve then
    perform public.require_reason(why);
    if char_length(why) > 300 then raise exception 'Keep the note under 300 characters'; end if;
  end if;
  select l.artist_nick into nick from public.artist_links l where l.user_id = target;
  if nick is null then raise exception 'No such artist link'; end if;
  if approve and exists (
    select 1 from public.artist_links o
    where o.status = 'approved' and lower(o.artist_nick) = lower(nick) and o.user_id <> target
  ) then
    raise exception 'Another collector is already approved for this artist';
  end if;
  update public.artist_links
  set status = case when approve then 'approved' else 'rejected' end,
      review_note = case when approve then null else btrim(why) end,
      reviewed_at = now()
  where user_id = target;
  insert into public.notices (user_id, kind, subject, note)
  values (target, case when approve then 'artist_approved' else 'artist_rejected' end, nick,
          case when approve then null else btrim(why) end);
  perform public.log_moderation(target, 'note', why,
    jsonb_build_object('kind', 'artist_link', 'artist_nick', nick, 'approved', approve));
end;
$$;
revoke execute on function public.admin_review_artist_link(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_artist_link(uuid, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- The daily check (called by the plate-link-check function, as service_role)
-- -----------------------------------------------------------------------------

create table if not exists public.link_check_runs (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null,
  finished_at timestamptz not null default now(),
  checked     integer check (checked >= 0),
  missing     integer check (missing >= 0),
  removed     integer check (removed >= 0),
  skipped     integer check (skipped >= 0),
  error       text check (char_length(error) <= 2000)
);
create index if not exists link_check_runs_started_idx on public.link_check_runs (started_at desc);
alter table public.link_check_runs enable row level security;
revoke all on public.link_check_runs from anon, authenticated;

-- Designs due a look: used by a plate still up, not checked in the last
-- 23 hours, and not turned off. Least recently checked first.
create or replace function public.designs_to_check(how_many integer)
returns table (design_id bigint, displate_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.displate_id
  from public.design_refs d
  where d.removed_at is null
    and not d.link_checks_off
    and (d.checked_at is null or d.checked_at < now() - interval '23 hours')
    and exists (select 1 from public.backing_plates b where b.design_ref_id = d.id and b.removed_at is null)
  order by d.checked_at nulls first, d.id
  limit least(greatest(how_many, 0), 500);
$$;
revoke execute on function public.designs_to_check(integer) from public, anon, authenticated;
grant execute on function public.designs_to_check(integer) to service_role;

-- Record what Displate answered for a design. Returns 'ok', 'missing',
-- 'removed' (plates taken down now) or 'skipped' (no conclusion).
create or replace function public.record_design_check(design bigint, http_status integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.design_refs;
begin
  select * into d from public.design_refs where id = design for update;
  if d.id is null then raise exception 'No such design'; end if;
  if d.removed_at is not null or d.link_checks_off then return 'skipped'; end if;

  update public.design_refs set checked_at = now() where id = design;

  if http_status between 200 and 299 then
    update public.design_refs set missing_since = null where id = design;
    return 'ok';
  end if;
  if http_status not in (404, 410) then
    return 'skipped';
  end if;
  if d.missing_since is null or d.missing_since > now() - interval '20 hours' then
    update public.design_refs set missing_since = coalesce(d.missing_since, now()) where id = design;
    return 'missing';
  end if;

  -- Gone twice, a day apart: take its plates down and tell their suggesters.
  update public.design_refs set removed_at = now() where id = design;
  with gone as (
    update public.backing_plates set removed_at = now()
    where design_ref_id = design and removed_at is null
    returning id, author_id
  )
  insert into public.notices (user_id, kind, plate_id, subject)
  select g.author_id, 'plate_removed', g.id, d.name from gone g;
  return 'removed';
end;
$$;
revoke execute on function public.record_design_check(bigint, integer) from public, anon, authenticated;
grant execute on function public.record_design_check(bigint, integer) to service_role;

create or replace function public.log_link_check_run(
  started timestamptz, checked integer, missing integer, removed integer, skipped integer, failure text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.link_check_runs (started_at, checked, missing, removed, skipped, error)
  values (started, checked, missing, removed, skipped, left(failure, 2000));
  delete from public.link_check_runs where started_at < now() - interval '60 days';
$$;
revoke execute on function public.log_link_check_run(timestamptz, integer, integer, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.log_link_check_run(timestamptz, integer, integer, integer, integer, text)
  to service_role;

-- -----------------------------------------------------------------------------
-- Admins
-- -----------------------------------------------------------------------------

-- Removed plates, and how the check has been going.
create or replace function public.admin_link_checks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'removed', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.removed_at desc)
      from (
        select b.id as plate_id, b.removed_at, d.name as design_name, d.displate_id, d.image_url,
               b.author_id, p.username as author_username
        from public.backing_plates b
        join public.design_refs d on d.id = b.design_ref_id
        join public.profiles p on p.id = b.author_id
        where b.removed_at is not null
        order by b.removed_at desc
        limit 100
      ) r
    ), '[]'::jsonb),
    'missing', (select count(*) from public.design_refs where missing_since is not null and removed_at is null),
    'runs', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.started_at desc)
      from (select started_at, finished_at, checked, missing, removed, skipped, error
            from public.link_check_runs order by started_at desc limit 10) r
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_link_checks() from public, anon;
grant execute on function public.admin_link_checks() to authenticated;

-- Put a removed plate back (a false alarm). Its design is never checked
-- again, and every plate of it comes back.
create or replace function public.admin_restore_plate(plate bigint, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  design bigint;
  name text;
begin
  perform public.require_admin();
  select b.design_ref_id, d.name into design, name
    from public.backing_plates b join public.design_refs d on d.id = b.design_ref_id
    where b.id = plate and b.removed_at is not null;
  if design is null then raise exception 'That plate isn''t removed'; end if;
  update public.design_refs
  set removed_at = null, missing_since = null, link_checks_off = true
  where id = design;
  with back as (
    update public.backing_plates set removed_at = null
    where design_ref_id = design and removed_at is not null
    returning id, author_id
  )
  insert into public.notices (user_id, kind, plate_id, subject)
  select b.author_id, 'plate_restored', b.id, name from back b;
  perform public.log_moderation(
    (select author_id from public.backing_plates where id = plate), 'note', why,
    jsonb_build_object('kind', 'plate', 'plate_id', plate, 'design', name, 'restored_from_displate', true));
end;
$$;
revoke execute on function public.admin_restore_plate(bigint, text) from public, anon;
grant execute on function public.admin_restore_plate(bigint, text) to authenticated;

-- -----------------------------------------------------------------------------
-- The cards view hides removed plates and says so to their authors (new
-- columns go last).
-- -----------------------------------------------------------------------------

create or replace view public.backing_plate_cards
with (security_invoker = false)
as
select
  b.id,
  b.size,
  b.finish,
  b.orientation,
  b.tags,
  b.note,
  b.hidden,
  b.created_at,
  b.updated_at,
  d.id            as design_ref_id,
  d.displate_id,
  d.name          as design_name,
  d.artist_name,
  d.artist_nick,
  d.image_url,
  d.brand_name,
  p.username      as author_username,
  coalesce(b.author_id = (select auth.uid()), false) as is_mine,
  coalesce((select array_agg(s.set_id order by s.set_id)
            from public.backing_plate_sets s where s.plate_id = b.id), '{}') as set_ids,
  (select count(*) from public.backing_plate_likes l where l.plate_id = b.id)::int as like_count,
  exists (
    select 1 from public.backing_plate_likes l
    where l.plate_id = b.id and l.user_id = (select auth.uid())
  ) as liked_by_me,
  b.layout,
  (select ap.username from public.artist_links al
    join public.profiles ap on ap.id = al.user_id
    where al.status = 'approved' and d.artist_nick is not null
      and lower(al.artist_nick) = lower(d.artist_nick)
      and not public.is_suspended(al.user_id)
    limit 1)      as artist_username,
  b.removed_at
from public.backing_plates b
join public.design_refs d on d.id = b.design_ref_id
join public.profiles p on p.id = b.author_id
where ((not b.hidden and b.removed_at is null and not public.is_suspended(b.author_id))
       or b.author_id = (select auth.uid())
       or (select public.is_admin()))
  and exists (select 1 from public.backing_plate_sets s where s.plate_id = b.id);

revoke all on public.backing_plate_cards from anon, authenticated;
grant select on public.backing_plate_cards to anon, authenticated;
