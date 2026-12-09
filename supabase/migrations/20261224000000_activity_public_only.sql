-- =============================================================================
-- Community activity: public collectors only
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- The feed showed set ideas from every author, including collectors whose
-- profile is private. Now everything in it, ideas included, comes from public
-- collectors only, so author_public (which said whether to link to an
-- idea's author) is no longer needed. Dropping a column means recreating the
-- view.
drop view public.community_activity;

create view public.community_activity
with (security_invoker = false)
as
select 'added'::text as kind, p.username, p.display_name,
       e.shard_id, null::bigint as set_id, null::bigint as idea_id, null::text as title,
       e.created_at as at
from public.collector_events e
join public.profiles p on p.id = e.user_id
where e.kind = 'added' and p.is_public and p.username is not null
  and e.created_at > now() - interval '60 days'
union all
select 'completed', p.username, p.display_name,
       null, e.set_id, null, null,
       e.created_at
from public.collector_events e
join public.profiles p on p.id = e.user_id
where e.kind = 'completed' and p.is_public and p.username is not null
  and e.created_at > now() - interval '60 days'
union all
select 'joined', p.username, p.display_name,
       null, null, null, null,
       p.created_at
from public.profiles p
where p.is_public and p.username is not null
  and p.created_at > now() - interval '60 days'
union all
select 'idea', p.username, p.display_name,
       null, null, i.id, i.title,
       i.published_at
from public.set_ideas i
join public.profiles p on p.id = i.author_id
where i.status = 'published' and not i.hidden and p.is_public and p.username is not null
  and i.published_at > now() - interval '60 days';

revoke all on public.community_activity from anon, authenticated;
grant select on public.community_activity to anon, authenticated;
