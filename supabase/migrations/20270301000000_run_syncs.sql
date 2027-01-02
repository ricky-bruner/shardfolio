-- "Run now" for the eBay, Limited Edition and artist syncs, from the admin page.
-- The schedules start them the same way from here on, so two runs of one sync
-- never overlap: whichever comes second is skipped.
--
-- Run once in the Supabase SQL Editor after the earlier migrations. It changes
-- what the existing schedules run, not how often.
begin;

create table public.sync_starts (
  id          bigint generated always as identity primary key,
  job         text not null check (job in ('ebay', 'editions', 'artists')),
  started_at  timestamptz not null default now(),
  -- From the admin page, not the schedule.
  by_hand     boolean not null default false,
  started_by  uuid references public.profiles (id) on delete set null,
  -- pg_net's number for the call; its answer is copied here (pg_net forgets it after hours).
  request_id  bigint,
  finished_at timestamptz,
  status_code integer,
  reply       text,
  error       text
);
create index sync_starts_job_idx on public.sync_starts (job, id desc);
alter table public.sync_starts enable row level security;
revoke all on public.sync_starts from anon, authenticated;

-- Copy in the answers that have arrived. No answer in time doesn't mean the
-- run stopped, so it counts as going for the longest one can take.
create or replace function public.settle_syncs()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.sync_starts s
  set finished_at = case when r.timed_out then s.started_at + interval '150 seconds' else r.created end,
      status_code = r.status_code,
      reply = left(r.content, 4000),
      error = left(case when r.timed_out then 'No answer within two minutes' else r.error_msg end, 500)
  from net._http_response r
  where r.id = s.request_id and s.finished_at is null;
$$;
revoke execute on function public.settle_syncs() from public, anon, authenticated;

-- Start a sync, unless one is going: then null. Called by the schedules and
-- by admin_run_sync.
create or replace function public.start_sync(which text, hand boolean default false)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Names in the Vault; artists share the editions' secret and address.
  secret text := case which when 'ebay' then 'ebay_sync' when 'editions' then 'edition_sync' when 'artists' then 'edition_sync' end;
  address text;
  word text;
  made bigint;
begin
  if secret is null then raise exception 'No such sync'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sync:' || which, 0));
  perform public.settle_syncs();
  if exists (select 1 from public.sync_starts s where s.job = which
             and coalesce(s.finished_at, s.started_at + interval '150 seconds') > now()) then
    return null;
  end if;
  select v.decrypted_secret into address from vault.decrypted_secrets v where v.name = secret || '_url';
  select v.decrypted_secret into word from vault.decrypted_secrets v where v.name = secret || '_secret';
  if address is null or word is null then raise exception 'The % sync isn''t set up in the Vault', which; end if;
  if which = 'artists' then address := replace(address, 'edition-sync', 'artist-sync'); end if;

  delete from public.sync_starts s where s.started_at < now() - interval '30 days';
  insert into public.sync_starts (job, by_hand, started_by, request_id)
  values (which, hand, auth.uid(), net.http_post(
    url := address,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', word),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000))
  returning id into made;
  return made;
end;
$$;
revoke execute on function public.start_sync(text, boolean) from public, anon, authenticated;

create or replace function public.admin_run_sync(which text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  -- eBay allows 5,000 calls a day and the hourly runs use under 2,000.
  if which = 'ebay' and (select count(*) from public.sync_starts s
      where s.job = 'ebay' and s.by_hand and s.started_at > now() - interval '24 hours') >= 20 then
    raise exception 'That''s 20 eBay runs by hand in a day, which is the most, to stay inside eBay''s limit';
  end if;
  if public.start_sync(which, true) is null then
    raise exception 'A run is already going. Give it a couple of minutes';
  end if;
end;
$$;
revoke execute on function public.admin_run_sync(text) from public, anon;
grant execute on function public.admin_run_sync(text) to authenticated;

-- The last run of one sync, and its schedule. Null when it hasn't run since this migration.
create or replace function public.admin_sync_now(which text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  perform public.settle_syncs();
  return jsonb_build_object(
    'schedule', (select j.schedule from cron.job j where j.active and j.jobname =
                 case which when 'ebay' then 'ebay-sync' when 'editions' then 'edition-sync' when 'artists' then 'artist-sync' end
                 limit 1),
    'last', (select jsonb_build_object(
               'id', s.id, 'started_at', s.started_at, 'finished_at', s.finished_at, 'by_hand', s.by_hand,
               'running', coalesce(s.finished_at, s.started_at + interval '150 seconds') > now(),
               'status_code', s.status_code, 'reply', s.reply, 'error', s.error)
             from public.sync_starts s where s.job = which order by s.id desc limit 1));
end;
$$;
revoke execute on function public.admin_sync_now(text) from public, anon;
grant execute on function public.admin_sync_now(text) to authenticated;

-- -----------------------------------------------------------------------------
-- Limited Editions: a run by hand looks for new ones and reads the current ones,
-- which the schedule only does once a day
-- -----------------------------------------------------------------------------

-- When an admin asked, while no run has looked for new editions since.
create or replace function public.editions_asked_for()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(s.started_at) from public.sync_starts s
  where s.job = 'editions' and s.by_hand and s.started_at > now() - interval '5 minutes'
    and not exists (select 1 from public.edition_sync_runs r where r.discovered and r.finished_at > s.started_at);
$$;
revoke execute on function public.editions_asked_for() from public, anon, authenticated;

create or replace function public.edition_sync_plan()
returns table (fill boolean, discover boolean, rebuild boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    not exists (select 1 from public.editions where not by_hand and not page_gone and event is null) and not exists (select 1 from public.edition_queue),
    not exists (select 1 from public.edition_sync_runs
                where discovered and started_at > now() - interval '23 hours')
      or public.editions_asked_for() is not null,
    not exists (select 1 from public.edition_queue where tries < 3)
      and exists (select 1 from public.editions e
                  where greatest(e.created_at, e.changed_at) > coalesce(
                    (select max(finished_at) from public.edition_sync_runs where rebuilt), '-infinity'));
$$;

create or replace function public.editions_to_read(how_many integer)
returns table (displate_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select d.displate_id from (
    (select e.displate_id, 0 as ord, 0 as tries
     from public.editions e
     where not e.by_hand and e.checked_at < now() - interval '23 hours'
       and (e.status in ('upcoming', 'early', 'active')
            or e.displate_id = (select l.displate_id from public.editions l
                                where not l.by_hand and not l.page_gone
                                order by l.released_at desc limit 1)))
    union all
    (select e.displate_id, 0, 0 from public.editions e
     where not e.by_hand and e.status in ('upcoming', 'early', 'active')
       and e.checked_at < now() - interval '50 minutes'
       and e.released_at between now() - interval '26 hours' and now() + interval '26 hours')
    union all
    -- An admin pressed Run now: the ones on sale or coming up, whenever they were last read.
    (select e.displate_id, 0, 0 from public.editions e
     where not e.by_hand and e.status in ('upcoming', 'early', 'active')
       and e.checked_at < public.editions_asked_for())
    union all
    (select q.displate_id, 1, q.tries from public.edition_queue q where q.tries < 3)
    union all
    (select e.displate_id, 2, 0 from public.editions e where e.photos is null and not e.by_hand)
    union all
    (select e.displate_id, 3, 0 from public.editions e
     where not e.by_hand
       and e.checked_at < now() - case when e.page_gone then interval '7 days' else interval '30 days' end)
  ) d
  group by d.displate_id
  order by min(d.ord), min(d.tries), d.displate_id desc
  limit least(greatest(how_many, 0), 100);
$$;

-- -----------------------------------------------------------------------------
-- The schedules
-- -----------------------------------------------------------------------------

do $do$
declare
  j record;
begin
  for j in select jobid, jobname from cron.job where jobname in ('ebay-sync', 'edition-sync', 'artist-sync') loop
    perform cron.alter_job(job_id := j.jobid, command := format('select public.start_sync(%L)',
      case j.jobname when 'ebay-sync' then 'ebay' when 'edition-sync' then 'editions' else 'artists' end));
  end loop;
end;
$do$;

commit;
