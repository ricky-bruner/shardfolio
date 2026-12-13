-- Moderation: what the Terms and Privacy Policy promise admins can do.
--
-- The Terms say Shardfolio can remove anything, and suspend or delete
-- accounts, that break the rules, and that repeat infringers are removed. The
-- Privacy Policy promises a copy of your data, corrections and deletion on
-- request. This adds the tools for that:
--
--   moderation_actions    a log of every admin action and warning (admins only)
--   account_suspensions   who is suspended (admins only)
--   admin_* functions     look up, suspend, remove, delete, export, review
--
-- Suspending bans sign-in (Supabase's own banned_until) and signs the
-- collector out everywhere. Their collection goes private, their set ideas
-- and sale reports stop showing, and unsuspending puts it all back. A session
-- that's already open lasts until its access token expires (up to an hour).
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table if not exists public.moderation_actions (
  id         bigint generated always as identity primary key,
  -- Set to null if the account is deleted; username keeps who it was, so a
  -- record of removals and warnings outlives the account.
  user_id    uuid references public.profiles (id) on delete set null,
  username   text,
  admin_id   uuid references public.profiles (id) on delete set null,
  action     text not null check (action in (
               'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
               'remove', 'export', 'dismiss_reports')),
  reason     text check (char_length(reason) <= 1000),
  -- What was removed or changed, for the record.
  details    jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists moderation_actions_user_idx
  on public.moderation_actions (user_id, created_at desc);

alter table public.moderation_actions enable row level security;
drop policy if exists "Admins read the moderation log" on public.moderation_actions;
create policy "Admins read the moderation log" on public.moderation_actions
  for select to authenticated using ((select public.is_admin()));
-- Written only by the admin_* functions below.
revoke all on public.moderation_actions from anon, authenticated;
grant select on public.moderation_actions to authenticated;

create table if not exists public.account_suspensions (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  suspended_at timestamptz not null default now(),
  -- Whether the collection was public, so unsuspending can restore it.
  was_public   boolean not null
);

alter table public.account_suspensions enable row level security;
drop policy if exists "Admins read suspensions" on public.account_suspensions;
create policy "Admins read suspensions" on public.account_suspensions
  for select to authenticated using ((select public.is_admin()));
revoke all on public.account_suspensions from anon, authenticated;
grant select on public.account_suspensions to authenticated;

create or replace function public.is_suspended(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.account_suspensions where user_id = uid);
$$;
revoke execute on function public.is_suspended(uuid) from public;
grant execute on function public.is_suspended(uuid) to anon, authenticated;

-- A suspended collection stays private, even if the collector still has a
-- session open and tries to make it public.
create or replace function public.keep_suspended_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_public and public.is_suspended(new.id) then
    new.is_public := false;
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_suspended_private() from public, anon, authenticated;
drop trigger if exists keep_suspended_private on public.profiles;
create trigger keep_suspended_private
  before update of is_public on public.profiles
  for each row execute function public.keep_suspended_private();

-- -----------------------------------------------------------------------------
-- Hide a suspended collector's set ideas and sale reports
-- -----------------------------------------------------------------------------
-- Everything else (collection, offers, contacts, cards, Community) already
-- follows profiles.is_public, which suspending turns off.

drop policy if exists "Published ideas are readable" on public.set_ideas;
create policy "Published ideas are readable" on public.set_ideas
  for select to anon, authenticated
  using (
    (status = 'published' and not hidden and not (select public.is_suspended(author_id)))
    or author_id = (select auth.uid())
    or (select public.is_admin())
  );

create or replace view public.set_idea_cards
with (security_invoker = false)
as
select
  i.id,
  i.title,
  i.theme,
  i.status,
  i.hidden,
  i.published_at,
  i.created_at,
  i.updated_at,
  dt.code  as drop_type_code,
  dt.name  as drop_type,
  p.username as author_username,
  coalesce(i.author_id = (select auth.uid()), false) as is_mine,
  (select count(*) from public.set_idea_likes l where l.idea_id = i.id)::int as like_count,
  exists (
    select 1 from public.set_idea_likes l
    where l.idea_id = i.id and l.user_id = (select auth.uid())
  ) as liked_by_me,
  mk.kind as maker_kind,
  mk.name as maker_name
from public.set_ideas i
join public.drop_types dt on dt.id = i.drop_type_id
join public.profiles p on p.id = i.author_id
left join lateral (
  select m.kind, m.name
  from public.set_idea_slots s
  cross join lateral public.slot_maker(s.shard_id, s.design_ref_id) m
  where s.idea_id = i.id
  order by (s.shard_id is null), s.position
  limit 1
) mk on true
where (i.status = 'published' and not i.hidden
       and not exists (select 1 from public.account_suspensions x where x.user_id = i.author_id))
   or i.author_id = (select auth.uid())
   or (select public.is_admin());

create or replace view public.shard_sales_public
with (security_invoker = false)
as
select
  s.id,
  s.shard_id,
  s.price,
  s.sold_on,
  s.venue,
  s.listing_url,
  coalesce(s.reporter_id = (select auth.uid()), false) as is_mine,
  s.quantity
from public.shard_sales s
where not s.hidden
  and not exists (select 1 from public.account_suspensions x where x.user_id = s.reporter_id);

create or replace view public.shard_values
with (security_invoker = false)
as
with ranked as (
  select
    s.shard_id,
    s.price,
    s.sold_on,
    s.quantity,
    row_number() over (partition by s.shard_id order by s.sold_on desc, s.id desc) as n
  from public.shard_sales s
  where not s.hidden
    and not exists (select 1 from public.account_suspensions x where x.user_id = s.reporter_id)
)
select
  shard_id,
  round((percentile_cont(0.5) within group (order by price) filter (where n <= 5))::numeric, 2) as value,
  sum(quantity)::int as sales,
  min(price) as low,
  max(price) as high,
  max(sold_on) as last_sold_on,
  count(*)::int as reports
from ranked
group by shard_id;

revoke all on public.set_idea_cards, public.shard_sales_public, public.shard_values from anon, authenticated;
grant select on public.set_idea_cards, public.shard_sales_public, public.shard_values to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Helpers (not callable by anyone but the functions below)
-- -----------------------------------------------------------------------------

create or replace function public.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do that';
  end if;
end;
$$;
revoke execute on function public.require_admin() from public, anon, authenticated;

-- An admin can't suspend, delete or remove content from themselves or
-- another admin here.
create or replace function public.require_moderatable(target uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if target = auth.uid() then
    raise exception 'You can''t do that to your own account';
  end if;
  if not exists (select 1 from public.profiles where id = target) then
    raise exception 'No such collector';
  end if;
  if exists (select 1 from public.profiles where id = target and role = 'admin') then
    raise exception 'Admins can''t be moderated here';
  end if;
end;
$$;
revoke execute on function public.require_moderatable(uuid) from public, anon, authenticated;

create or replace function public.log_moderation(
  target uuid, act text, why text, info jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.moderation_actions (user_id, username, admin_id, action, reason, details)
  values (target, (select username from public.profiles where id = target), auth.uid(),
          act, nullif(btrim(why), ''), coalesce(info, '{}'::jsonb));
$$;
revoke execute on function public.log_moderation(uuid, text, text, jsonb) from public, anon, authenticated;

create or replace function public.require_reason(why text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if why is null or char_length(btrim(why)) = 0 then
    raise exception 'Give a reason';
  end if;
  if char_length(why) > 1000 then
    raise exception 'Keep the reason under 1,000 characters';
  end if;
end;
$$;
revoke execute on function public.require_reason(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Look up collectors
-- -----------------------------------------------------------------------------

-- By username, display name or email (email only ever reaches admins, here).
-- An empty search lists the newest accounts.
create or replace function public.admin_find_collectors(q text)
returns table (
  id uuid,
  username text,
  display_name text,
  email text,
  role public.user_role,
  is_public boolean,
  suspended_at timestamptz,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  needle text := lower(btrim(coalesce(q, '')));
begin
  perform public.require_admin();
  return query
  select p.id, p.username, p.display_name, u.email::text, p.role, p.is_public,
         s.suspended_at, p.created_at, u.last_sign_in_at
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.account_suspensions s on s.user_id = p.id
  where needle = ''
     or strpos(lower(coalesce(p.username, '')), needle) > 0
     or strpos(lower(coalesce(p.display_name, '')), needle) > 0
     or strpos(lower(coalesce(u.email::text, '')), needle) > 0
  order by p.created_at desc
  limit 50;
end;
$$;
revoke execute on function public.admin_find_collectors(text) from public, anon;
grant execute on function public.admin_find_collectors(text) to authenticated;

-- What a moderator needs to see about one collector: their account, what
-- others can see of theirs, and the moderation log. Private notes and saved
-- listing wording stay out (they're in the data export, for the collector).
create or replace function public.admin_collector(target uuid)
returns jsonb
language plpgsql
stable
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
    'profile', jsonb_build_object(
      'id', p.id, 'username', p.username, 'display_name', p.display_name,
      'bio', p.bio, 'avatar_url', p.avatar_url, 'role', p.role,
      'is_public', p.is_public, 'ships_from', p.ships_from,
      'created_at', p.created_at,
      'email', u.email, 'last_sign_in_at', u.last_sign_in_at,
      'suspended_at', s.suspended_at, 'was_public', s.was_public),
    'counts', jsonb_build_object(
      'shards', (select count(*) from public.user_shards us where us.user_id = p.id and us.qty_owned > 0),
      'copies', (select coalesce(sum(us.qty_owned), 0) from public.user_shards us where us.user_id = p.id),
      'misprints', (select count(*) from public.user_misprints m where m.user_id = p.id),
      'reports_made', (select count(*) from public.set_idea_reports r where r.reporter_id = p.id)),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'shard_id', us.shard_id, 'item_code', sh.item_code,
               'name', coalesce(d.display_name, d.name),
               'offer', us.offer, 'copies', us.qty_for_trade,
               'asking_price', us.asking_price, 'listing_url', us.listing_url)
             order by sh.item_code)
      from public.user_shards us
      join public.shards sh on sh.id = us.shard_id
      join public.designs d on d.id = sh.design_id
      where us.user_id = p.id and us.offer is not null), '[]'::jsonb),
    'set_offers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', so.id, 'set', st.name, 'rarity', r.code,
               'offer', so.offer, 'quantity', so.quantity, 'price', so.price)
             order by st.name)
      from public.set_offers so
      join public.sets st on st.id = so.set_id
      left join public.rarities r on r.id = so.rarity_id
      where so.user_id = p.id), '[]'::jsonb),
    'contacts', (select to_jsonb(pc) - 'user_id' from public.profile_contacts pc where pc.user_id = p.id),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', ss.id, 'item_code', sh.item_code, 'name', coalesce(d.display_name, d.name),
               'price', ss.price, 'quantity', ss.quantity, 'sold_on', ss.sold_on,
               'venue', ss.venue, 'listing_url', ss.listing_url, 'hidden', ss.hidden,
               'created_at', ss.created_at)
             order by ss.created_at desc)
      from public.shard_sales ss
      join public.shards sh on sh.id = ss.shard_id
      join public.designs d on d.id = sh.design_id
      where ss.reporter_id = p.id), '[]'::jsonb),
    'ideas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'title', i.title, 'status', i.status, 'hidden', i.hidden,
               'published_at', i.published_at,
               'reports', (select count(*) from public.set_idea_reports r where r.idea_id = i.id))
             order by i.created_at desc)
      from public.set_ideas i
      where i.author_id = p.id), '[]'::jsonb),
    'log', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'action', a.action, 'reason', a.reason, 'details', a.details,
               'created_at', a.created_at, 'admin', ap.username)
             order by a.created_at desc)
      from public.moderation_actions a
      left join public.profiles ap on ap.id = a.admin_id
      where a.user_id = p.id), '[]'::jsonb)
  )
  into result
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.account_suspensions s on s.user_id = p.id
  where p.id = target;

  return result;
end;
$$;
revoke execute on function public.admin_collector(uuid) from public, anon;
grant execute on function public.admin_collector(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Notes and warnings
-- -----------------------------------------------------------------------------

create or replace function public.admin_add_note(target uuid, kind text, body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if kind not in ('note', 'warning') then
    raise exception 'A note or a warning';
  end if;
  perform public.require_reason(body);
  if not exists (select 1 from public.profiles where id = target) then
    raise exception 'No such collector';
  end if;
  perform public.log_moderation(target, kind, body);
end;
$$;
revoke execute on function public.admin_add_note(uuid, text, text) from public, anon;
grant execute on function public.admin_add_note(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Suspend and unsuspend
-- -----------------------------------------------------------------------------

create or replace function public.admin_set_suspended(target uuid, suspend boolean, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  was boolean;
begin
  perform public.require_moderatable(target);
  perform public.require_reason(why);

  if suspend then
    if public.is_suspended(target) then
      raise exception 'Already suspended';
    end if;
    select is_public into was from public.profiles where id = target;
    insert into public.account_suspensions (user_id, was_public) values (target, was);
    update public.profiles set is_public = false where id = target;
    -- Supabase Auth refuses sign-in (and token refresh) while banned_until is
    -- in the future; deleting the sessions signs them out everywhere.
    update auth.users set banned_until = now() + interval '100 years' where id = target;
    delete from auth.sessions where user_id = target;
    perform public.log_moderation(target, 'suspend', why);
  else
    if not public.is_suspended(target) then
      raise exception 'Not suspended';
    end if;
    delete from public.account_suspensions where user_id = target returning was_public into was;
    update public.profiles set is_public = was where id = target;
    update auth.users set banned_until = null where id = target;
    perform public.log_moderation(target, 'unsuspend', why);
  end if;
end;
$$;
revoke execute on function public.admin_set_suspended(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_suspended(uuid, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Remove one thing
-- -----------------------------------------------------------------------------
-- kind / item:
--   username, display_name, bio, avatar_url   (item unused) clear it
--   contacts                                  (item unused) delete all handles
--   offer      item = shard id                take the shard off offer
--   set_offer  item = set offer id            delete the set offer
--   sale       item = sale id                 delete the sale report
--   idea       item = idea id                 hide the idea, clear its reports
-- What was there goes in the log.

create or replace function public.admin_remove(target uuid, kind text, item bigint, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  info jsonb;
begin
  perform public.require_moderatable(target);
  perform public.require_reason(why);

  if kind in ('username', 'display_name', 'bio', 'avatar_url') then
    select jsonb_build_object('kind', kind, 'was', to_jsonb(p) -> kind)
      into info from public.profiles p where p.id = target;
    if info -> 'was' = 'null'::jsonb then
      raise exception 'Nothing to clear';
    end if;
    execute format('update public.profiles set %I = null where id = $1', kind) using target;

  elsif kind = 'contacts' then
    select jsonb_build_object('kind', kind, 'was', to_jsonb(pc) - 'user_id' - 'created_at' - 'updated_at')
      into info from public.profile_contacts pc where pc.user_id = target;
    if info is null then raise exception 'No contact handles'; end if;
    delete from public.profile_contacts where user_id = target;

  elsif kind = 'offer' then
    select jsonb_build_object('kind', kind, 'item_code', sh.item_code, 'offer', us.offer,
                              'copies', us.qty_for_trade, 'asking_price', us.asking_price,
                              'listing_url', us.listing_url)
      into info
      from public.user_shards us join public.shards sh on sh.id = us.shard_id
      where us.user_id = target and us.shard_id = item and us.offer is not null;
    if info is null then raise exception 'No such offer'; end if;
    update public.user_shards
      set offer = null, qty_for_trade = 0, asking_price = null, listing_url = null
      where user_id = target and shard_id = item;

  elsif kind = 'set_offer' then
    select jsonb_build_object('kind', kind, 'set', st.name, 'offer', so.offer,
                              'quantity', so.quantity, 'price', so.price)
      into info
      from public.set_offers so join public.sets st on st.id = so.set_id
      where so.id = item and so.user_id = target;
    if info is null then raise exception 'No such set offer'; end if;
    delete from public.set_offers where id = item;

  elsif kind = 'sale' then
    select jsonb_build_object('kind', kind, 'item_code', sh.item_code, 'price', ss.price,
                              'quantity', ss.quantity, 'sold_on', ss.sold_on, 'venue', ss.venue,
                              'listing_url', ss.listing_url)
      into info
      from public.shard_sales ss join public.shards sh on sh.id = ss.shard_id
      where ss.id = item and ss.reporter_id = target;
    if info is null then raise exception 'No such sale report'; end if;
    delete from public.shard_sales where id = item;

  elsif kind = 'idea' then
    select jsonb_build_object('kind', kind, 'idea_id', i.id, 'title', i.title,
                              'reports', (select count(*) from public.set_idea_reports r where r.idea_id = i.id))
      into info from public.set_ideas i where i.id = item and i.author_id = target;
    if info is null then raise exception 'No such idea'; end if;
    update public.set_ideas set hidden = true where id = item;
    delete from public.set_idea_reports where idea_id = item;

  else
    raise exception 'Unknown kind: %', kind;
  end if;

  perform public.log_moderation(target, 'remove', why, info);
end;
$$;
revoke execute on function public.admin_remove(uuid, text, bigint, text) from public, anon;
grant execute on function public.admin_remove(uuid, text, bigint, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Delete an account
-- -----------------------------------------------------------------------------
-- The same as the collector deleting it themselves; the log keeps the
-- username and why.

create or replace function public.admin_delete_collector(target uuid, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_moderatable(target);
  perform public.require_reason(why);
  perform public.log_moderation(target, 'delete_account', why);
  delete from auth.users where id = target;
end;
$$;
revoke execute on function public.admin_delete_collector(uuid, text) from public, anon;
grant execute on function public.admin_delete_collector(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- A copy of a collector's data, for a privacy request
-- -----------------------------------------------------------------------------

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
    'listing_wording', (select to_jsonb(ld) - 'user_id' from public.listing_defaults ld where ld.user_id = target)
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

-- -----------------------------------------------------------------------------
-- Report queues
-- -----------------------------------------------------------------------------

-- Ideas collectors have reported, most recent first.
create or replace function public.admin_idea_reports()
returns table (
  idea_id bigint,
  title text,
  status text,
  hidden boolean,
  author_id uuid,
  author_username text,
  reports jsonb,
  last_reported_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select i.id, i.title, i.status::text, i.hidden, i.author_id, ap.username,
         jsonb_agg(jsonb_build_object('reason', r.reason, 'reporter', rp.username,
                                      'created_at', r.created_at)
                   order by r.created_at desc),
         max(r.created_at)
  from public.set_idea_reports r
  join public.set_ideas i on i.id = r.idea_id
  join public.profiles ap on ap.id = i.author_id
  join public.profiles rp on rp.id = r.reporter_id
  group by i.id, ap.username
  order by max(r.created_at) desc;
end;
$$;
revoke execute on function public.admin_idea_reports() from public, anon;
grant execute on function public.admin_idea_reports() to authenticated;

-- The idea is fine: clear its reports.
create or replace function public.admin_dismiss_idea_reports(idea bigint, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
  info jsonb;
begin
  perform public.require_admin();
  select i.author_id, jsonb_build_object('idea_id', i.id, 'title', i.title,
           'reports', (select count(*) from public.set_idea_reports r where r.idea_id = i.id))
    into author, info
    from public.set_ideas i where i.id = idea;
  if author is null then raise exception 'No such idea'; end if;
  delete from public.set_idea_reports where idea_id = idea;
  perform public.log_moderation(author, 'dismiss_reports', why, info);
end;
$$;
revoke execute on function public.admin_dismiss_idea_reports(bigint, text) from public, anon;
grant execute on function public.admin_dismiss_idea_reports(bigint, text) to authenticated;

-- Sale reports from the last `within_days` days, each with the median of the
-- shard's other visible reports, so prices far off it stand out.
create or replace function public.admin_recent_sales(within_days integer default 30)
returns table (
  id bigint,
  shard_id bigint,
  item_code text,
  name text,
  price numeric,
  quantity smallint,
  sold_on date,
  venue text,
  listing_url text,
  hidden boolean,
  created_at timestamptz,
  reporter_id uuid,
  reporter_username text,
  reporter_suspended boolean,
  typical numeric,
  others integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select s.id, s.shard_id, sh.item_code::text, coalesce(d.display_name, d.name)::text,
         s.price, s.quantity, s.sold_on, s.venue, s.listing_url, s.hidden, s.created_at,
         s.reporter_id, p.username, public.is_suspended(s.reporter_id),
         o.typical, o.others
  from public.shard_sales s
  join public.shards sh on sh.id = s.shard_id
  join public.designs d on d.id = sh.design_id
  join public.profiles p on p.id = s.reporter_id
  cross join lateral (
    select round((percentile_cont(0.5) within group (order by x.price))::numeric, 2) as typical,
           count(*)::int as others
    from public.shard_sales x
    where x.shard_id = s.shard_id and x.id <> s.id and not x.hidden
  ) o
  where s.created_at > now() - make_interval(days => greatest(1, least(coalesce(within_days, 30), 365)))
  order by s.created_at desc
  limit 500;
end;
$$;
revoke execute on function public.admin_recent_sales(integer) from public, anon;
grant execute on function public.admin_recent_sales(integer) to authenticated;
