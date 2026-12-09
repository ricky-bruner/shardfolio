-- =============================================================================
-- Community activity
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- A log of collection moments: a shard added (owned for the first time, or
-- again after being removed) and a set completed. Written only by the
-- trigger below; nobody reads it directly. The community_activity view shows
-- the recent ones for public collectors.
create table public.collector_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('added', 'completed')),
  shard_id   bigint references public.shards (id) on delete cascade,
  set_id     bigint references public.sets (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'added') = (shard_id is not null)),
  check ((kind = 'completed') = (set_id is not null))
);
create index collector_events_created_idx on public.collector_events (created_at desc);
create index collector_events_user_idx on public.collector_events (user_id, kind);

alter table public.collector_events enable row level security;
revoke all on public.collector_events from anon, authenticated;

-- Logs an 'added' event when a shard goes from not owned to owned, and a
-- 'completed' event the first time that completes its set. A set counts as
-- complete the same way as everywhere else: every released design, or for
-- sets with several finishes, every design in one finish.
create function public.log_collector_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_set bigint;
  v_complete boolean;
begin
  if new.qty_owned = 0 or (tg_op = 'UPDATE' and old.qty_owned > 0) then
    return null;
  end if;

  insert into public.collector_events (user_id, kind, shard_id)
  values (new.user_id, 'added', new.shard_id);

  select d.set_id into v_set
  from public.shards sh
  join public.designs d on d.id = sh.design_id
  where sh.id = new.shard_id;

  if exists (
    select 1 from public.collector_events e
    where e.user_id = new.user_id and e.kind = 'completed' and e.set_id = v_set
  ) then
    return null;
  end if;

  with released as (
    select sh.id as shard_id, sh.design_id, sh.rarity_id
    from public.shards sh
    join public.designs d on d.id = sh.design_id
    join public.sets st on st.id = d.set_id
    join public.series se on se.id = st.series_id
    where d.set_id = v_set
      and sh.status not in ('teased', 'announced')
      and se.status not in ('teased', 'announced')
  ),
  shape as (
    select count(*) > count(distinct design_id) as multi from released
  ),
  grouped as (
    select r.shard_id,
           case when (select multi from shape) then r.rarity_id else 0 end as group_key
    from released r
  ),
  totals as (
    select group_key, count(*) as total from grouped group by group_key
  ),
  have as (
    select g.group_key, count(*) as n
    from grouped g
    join public.user_shards us
      on us.shard_id = g.shard_id and us.user_id = new.user_id and us.qty_owned > 0
    group by g.group_key
  )
  select exists (
    select 1 from have h join totals t using (group_key) where h.n = t.total
  ) into v_complete;

  if v_complete then
    insert into public.collector_events (user_id, kind, set_id)
    values (new.user_id, 'completed', v_set);
  end if;
  return null;
end;
$$;

revoke execute on function public.log_collector_event() from public, anon, authenticated;

create trigger log_collector_event
  after insert or update of qty_owned on public.user_shards
  for each row execute function public.log_collector_event();

-- Start the log with what collectors already own, dated when each shard was
-- first recorded (set completions before today aren't known, so none are
-- logged).
insert into public.collector_events (user_id, kind, shard_id, created_at)
select us.user_id, 'added', us.shard_id, us.created_at
from public.user_shards us
where us.qty_owned > 0;

-- What's been happening in the last 60 days, newest first: shards added and
-- sets completed by public collectors, public collectors joining, and set
-- ideas being published. Ideas are public whoever wrote them, so their
-- authors are shown either way; author_public says whether to link to them.
create view public.community_activity
with (security_invoker = false)
as
select 'added'::text as kind, p.username, p.display_name, true as author_public,
       e.shard_id, null::bigint as set_id, null::bigint as idea_id, null::text as title,
       e.created_at as at
from public.collector_events e
join public.profiles p on p.id = e.user_id
where e.kind = 'added' and p.is_public and p.username is not null
  and e.created_at > now() - interval '60 days'
union all
select 'completed', p.username, p.display_name, true,
       null, e.set_id, null, null,
       e.created_at
from public.collector_events e
join public.profiles p on p.id = e.user_id
where e.kind = 'completed' and p.is_public and p.username is not null
  and e.created_at > now() - interval '60 days'
union all
select 'joined', p.username, p.display_name, true,
       null, null, null, null,
       p.created_at
from public.profiles p
where p.is_public and p.username is not null
  and p.created_at > now() - interval '60 days'
union all
select 'idea', p.username, p.display_name, p.is_public,
       null, null, i.id, i.title,
       i.published_at
from public.set_ideas i
join public.profiles p on p.id = i.author_id
where i.status = 'published' and not i.hidden and p.username is not null
  and i.published_at > now() - interval '60 days';

revoke all on public.community_activity from anon, authenticated;
grant select on public.community_activity to anon, authenticated;
