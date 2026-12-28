-- Community feed: Limited Editions that public collectors add.
--
-- Read straight from user_editions, so there's no log to keep: a copy that's
-- removed leaves the feed. Another copy of an edition they already have isn't
-- news. Shows only which edition and when; never the price paid or the copy's
-- number.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

create or replace view public.community_activity
with (security_invoker = false)
as
select 'added'::text as kind, p.username, p.display_name,
       e.shard_id, null::bigint as set_id, null::bigint as idea_id, null::text as title,
       e.created_at as at, null::bigint as displate_id
from public.collector_events e
join public.profiles p on p.id = e.user_id
where e.kind = 'added' and p.is_public and p.username is not null
  and e.created_at > now() - interval '60 days'
union all
select 'completed', p.username, p.display_name,
       null, e.set_id, null, null,
       e.created_at, null
from public.collector_events e
join public.profiles p on p.id = e.user_id
where e.kind = 'completed' and p.is_public and p.username is not null
  and e.created_at > now() - interval '60 days'
union all
select 'joined', p.username, p.display_name,
       null, null, null, null,
       p.created_at, null
from public.profiles p
where p.is_public and p.username is not null
  and p.created_at > now() - interval '60 days'
union all
select 'idea', p.username, p.display_name,
       null, null, i.id, i.title,
       i.published_at, null
from public.set_ideas i
join public.profiles p on p.id = i.author_id
where i.status = 'published' and not i.hidden and p.is_public and p.username is not null
  and i.published_at > now() - interval '60 days'
union all
select 'achievement', p.username, p.display_name,
       null, null, null, a.code,
       a.earned_at, null
from public.collector_achievements a
join public.profiles p on p.id = a.user_id
where not a.at_launch and p.is_public and p.username is not null
  and a.earned_at > now() - interval '60 days'
union all
select 'edition', p.username, p.display_name,
       null, null, null, null,
       c.first_added, c.displate_id
from (
  select user_id, displate_id, min(created_at) as first_added
  from public.user_editions
  group by user_id, displate_id
) c
join public.profiles p on p.id = c.user_id
join public.editions ed on ed.displate_id = c.displate_id
where p.is_public and p.username is not null and not ed.hidden
  and c.first_added > now() - interval '60 days';

revoke all on public.community_activity from anon, authenticated;
grant select on public.community_activity to anon, authenticated;
