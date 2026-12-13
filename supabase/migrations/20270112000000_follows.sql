-- Following: collectors can follow other collectors.
--
-- Follows are private: only you see who you follow. Nobody sees who follows
-- them, and there are no follower counts. You can only follow a public
-- collection; if it goes private (or its owner is suspended) the follow
-- stays but shows nothing until it's public again. Deleting either account
-- deletes the follow.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

create table if not exists public.collector_follows (
  follower_id uuid not null default auth.uid()
              references public.profiles (id) on delete cascade,
  followed_id uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index if not exists collector_follows_followed_idx on public.collector_follows (followed_id);

alter table public.collector_follows enable row level security;

drop policy if exists "Collectors see who they follow" on public.collector_follows;
create policy "Collectors see who they follow" on public.collector_follows
  for select to authenticated using (follower_id = (select auth.uid()));

drop policy if exists "Collectors follow public collections" on public.collector_follows;
create policy "Collectors follow public collections" on public.collector_follows
  for insert to authenticated
  with check (
    follower_id = (select auth.uid())
    and exists (select 1 from public.profiles p
                where p.id = followed_id and p.is_public and p.username is not null)
  );

drop policy if exists "Collectors unfollow" on public.collector_follows;
create policy "Collectors unfollow" on public.collector_follows
  for delete to authenticated using (follower_id = (select auth.uid()));

revoke all on public.collector_follows from anon, authenticated;
grant select, insert, delete on public.collector_follows to authenticated;

-- At most 200 new follows a day, so nobody can follow-spam the whole site
-- in a loop.
create or replace function public.check_follow_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.collector_follows
      where follower_id = new.follower_id and created_at > now() - interval '1 day') >= 200 then
    raise exception 'That''s the most collectors you can follow in a day';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_follow_rate() from public, anon, authenticated;
drop trigger if exists check_follow_rate on public.collector_follows;
create trigger check_follow_rate
  before insert on public.collector_follows
  for each row execute function public.check_follow_rate();

-- Who you follow, by username, keeping to collections that are public now.
create or replace function public.my_following()
returns table (username text, followed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.username, f.created_at
  from public.collector_follows f
  join public.profiles p on p.id = f.followed_id
  where f.follower_id = auth.uid() and p.is_public and p.username is not null
  order by f.created_at desc;
$$;
revoke execute on function public.my_following() from public, anon;
grant execute on function public.my_following() to authenticated;

-- Follow or unfollow by username (the site knows collectors by username).
create or replace function public.follow_collector(uname text, follow boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to follow collectors';
  end if;
  select id into target from public.profiles where username = lower(btrim(uname));
  if follow then
    if target is null then
      raise exception 'That collection is private or doesn''t exist';
    end if;
    if target = auth.uid() then
      raise exception 'You can''t follow yourself';
    end if;
    insert into public.collector_follows (follower_id, followed_id)
    values (auth.uid(), target)
    on conflict do nothing;
  elsif target is not null then
    delete from public.collector_follows where follower_id = auth.uid() and followed_id = target;
  end if;
end;
$$;
revoke execute on function public.follow_collector(text, boolean) from public, anon;
grant execute on function public.follow_collector(text, boolean) to authenticated;

-- The data export gains who you follow.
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
      where f.follower_id = target), '[]'::jsonb)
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
