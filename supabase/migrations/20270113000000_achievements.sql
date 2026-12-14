-- Achievements: when each was earned, and the ones admins award.
--
-- The site works achievements out from what a collector already has (see
-- src/lib/achievements.ts), so everyone earns them retroactively. The first
-- time a collector's own browser sees one earned, it records the date here;
-- at_launch marks the ones that were already earned when achievements
-- arrived, so the Community feed doesn't announce them all at once.
-- Awarded achievements (Catalog Helper) can only be given by an admin.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

create table if not exists public.collector_achievements (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  code       text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  earned_at  timestamptz not null default now(),
  at_launch  boolean not null default false,
  -- Set for awarded achievements: the admin who gave it, and why.
  awarded_by uuid references public.profiles (id) on delete set null,
  note       text check (char_length(note) <= 300),
  primary key (user_id, code)
);

-- Achievements only an admin can give.
create or replace function public.achievement_is_awarded(c text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select c in ('catalog_helper') $$;

alter table public.collector_achievements enable row level security;

drop policy if exists "Achievements follow profile visibility" on public.collector_achievements;
create policy "Achievements follow profile visibility" on public.collector_achievements
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = user_id and p.is_public)
    or (select public.is_admin())
  );

drop policy if exists "Collectors record their own achievements" on public.collector_achievements;
create policy "Collectors record their own achievements" on public.collector_achievements
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and awarded_by is null
    and note is null
    and not public.achievement_is_awarded(code)
  );

revoke all on public.collector_achievements from anon, authenticated;
grant select on public.collector_achievements to anon, authenticated;
grant insert (user_id, code, at_launch) on public.collector_achievements to authenticated;

-- A sanity cap: there are only a few dozen achievements.
create or replace function public.check_achievement_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.collector_achievements where user_id = new.user_id) >= 100 then
    raise exception 'Too many achievements';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_achievement_count() from public, anon, authenticated;
drop trigger if exists check_achievement_count on public.collector_achievements;
create trigger check_achievement_count
  before insert on public.collector_achievements
  for each row execute function public.check_achievement_count();

-- When you completed each set, for Day One (collector_events isn't readable
-- directly).
create or replace function public.my_set_completions()
returns table (set_id bigint, completed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select e.set_id, min(e.created_at)
  from public.collector_events e
  where e.user_id = auth.uid() and e.kind = 'completed'
  group by e.set_id;
$$;
revoke execute on function public.my_set_completions() from public, anon;
grant execute on function public.my_set_completions() to authenticated;

-- -----------------------------------------------------------------------------
-- Admin awards (logged like other moderation actions)
-- -----------------------------------------------------------------------------

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
  'remove', 'export', 'dismiss_reports', 'award', 'revoke_award'));

create or replace function public.admin_award(target uuid, c text, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if not public.achievement_is_awarded(c) then
    raise exception 'That achievement is earned, not awarded';
  end if;
  if not exists (select 1 from public.profiles where id = target) then
    raise exception 'No such collector';
  end if;
  insert into public.collector_achievements (user_id, code, awarded_by, note)
  values (target, c, auth.uid(), nullif(btrim(coalesce(why, '')), ''))
  on conflict (user_id, code) do nothing;
  perform public.log_moderation(target, 'award', why, jsonb_build_object('code', c));
end;
$$;
revoke execute on function public.admin_award(uuid, text, text) from public, anon;
grant execute on function public.admin_award(uuid, text, text) to authenticated;

create or replace function public.admin_revoke_award(target uuid, c text, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  perform public.require_reason(why);
  delete from public.collector_achievements
  where user_id = target and code = c and public.achievement_is_awarded(c);
  if not found then
    raise exception 'They don''t have that award';
  end if;
  perform public.log_moderation(target, 'revoke_award', why, jsonb_build_object('code', c));
end;
$$;
revoke execute on function public.admin_revoke_award(uuid, text, text) from public, anon;
grant execute on function public.admin_revoke_award(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Community feed: achievements earned since launch, from public collectors
-- -----------------------------------------------------------------------------
-- Same columns as before; the code goes in title.

create or replace view public.community_activity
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
  and i.published_at > now() - interval '60 days'
union all
select 'achievement', p.username, p.display_name,
       null, null, null, a.code,
       a.earned_at
from public.collector_achievements a
join public.profiles p on p.id = a.user_id
where not a.at_launch and p.is_public and p.username is not null
  and a.earned_at > now() - interval '60 days';

revoke all on public.community_activity from anon, authenticated;
grant select on public.community_activity to anon, authenticated;

-- The data export gains achievements.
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
      from public.collector_achievements a where a.user_id = target), '[]'::jsonb)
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
