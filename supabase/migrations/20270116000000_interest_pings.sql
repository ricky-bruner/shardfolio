-- Interest pings: "I'd like that" on another collector's offer.
--
-- Shardfolio doesn't carry messages. A ping tells the collector offering a
-- shard or set that someone is interested, and gives them that person's
-- Discord username (copied when the ping is sent) so they can reach out
-- there if they choose. The person pinging never gets the offerer's details
-- through a ping; they see only whether it was answered.
--
--   * You need a Discord username in your contacts to ping.
--   * You can only ping a public collector about an offer they have now.
--   * One ping per offer every 30 days, and at most 20 pings a day.
--   * Collectors can turn pings off, or block one collector's pings.
--   * Suspended collectors can't ping, and their pings stop showing.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

alter table public.profiles
  add column if not exists accepts_interest boolean not null default true;
grant update (accepts_interest) on public.profiles to authenticated;

create table if not exists public.interest_pings (
  id           bigint generated always as identity primary key,
  sender_id    uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  shard_id     bigint references public.shards (id) on delete cascade,
  set_id       bigint references public.sets (id) on delete cascade,
  rarity_id    smallint references public.rarities (id),  -- set offers of one rarity
  want         text not null check (want in ('trade', 'buy')),
  discord      text not null check (discord ~ '^[a-z0-9_.]{2,32}$'),
  status       text not null default 'open' check (status in ('open', 'contacted', 'declined')),
  seen_at      timestamptz,
  answered_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (sender_id <> recipient_id),
  check ((shard_id is null) <> (set_id is null)),
  check (rarity_id is null or set_id is not null)
);
create index if not exists interest_pings_recipient_idx on public.interest_pings (recipient_id, created_at desc);
create index if not exists interest_pings_sender_idx on public.interest_pings (sender_id, created_at desc);
create index if not exists interest_pings_shard_idx on public.interest_pings (shard_id);
create index if not exists interest_pings_set_idx on public.interest_pings (set_id);

alter table public.interest_pings enable row level security;
-- Everything goes through the functions below.
revoke all on public.interest_pings from anon, authenticated;

create table if not exists public.interest_blocks (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id),
  check (user_id <> blocked_id)
);
alter table public.interest_blocks enable row level security;
revoke all on public.interest_blocks from anon, authenticated;

-- Send a ping about a collector's shard offer (p_shard) or set offer
-- (p_set, with p_rarity for a one-rarity set offer).
create or replace function public.send_interest(
  to_username text, p_shard bigint, p_set bigint, p_rarity text, p_want text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
  handle text;
  rid smallint;
  offered text;
  new_id bigint;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.is_suspended(me) then raise exception 'Your account is suspended'; end if;
  if (p_shard is null) = (p_set is null) then raise exception 'Pick a shard or a set'; end if;
  if p_want not in ('trade', 'buy') then raise exception 'Say whether you want to trade or buy'; end if;

  select pc.discord into handle from public.profile_contacts pc where pc.user_id = me;
  if handle is null then
    raise exception 'Add your Discord username on your account page first';
  end if;

  select p.id into them from public.profiles p
  where p.username = lower(to_username) and p.is_public and not public.is_suspended(p.id);
  if them is null then raise exception 'That collector isn''t available'; end if;
  if them = me then raise exception 'That''s your own offer'; end if;
  if not (select p.accepts_interest from public.profiles p where p.id = them)
     or exists (select 1 from public.interest_blocks b where b.user_id = them and b.blocked_id = me) then
    raise exception 'That collector isn''t taking pings';
  end if;

  if p_shard is not null then
    select us.offer into offered from public.user_shards us
    where us.user_id = them and us.shard_id = p_shard and us.offer is not null and us.qty_owned > 0;
  else
    if p_rarity is not null then
      select r.id into rid from public.rarities r where r.code = p_rarity;
      if rid is null then raise exception 'No such rarity'; end if;
    end if;
    select so.offer into offered from public.set_offers so
    where so.user_id = them and so.set_id = p_set and so.rarity_id is not distinct from rid
      and public.set_offer_complete(so.user_id, so.set_id, so.rarity_id, so.quantity);
  end if;
  if offered is null then raise exception 'They aren''t offering that right now'; end if;
  if (p_want = 'trade' and offered = 'sale') or (p_want = 'buy' and offered = 'trade') then
    raise exception 'They''re offering that %', case offered when 'sale' then 'for sale only' else 'for trade only' end;
  end if;

  if exists (select 1 from public.interest_pings ip
             where ip.sender_id = me and ip.recipient_id = them
               and ip.shard_id is not distinct from p_shard and ip.set_id is not distinct from p_set
               and ip.rarity_id is not distinct from rid
               and ip.created_at > now() - interval '30 days') then
    raise exception 'You''ve already let them know about this one';
  end if;
  if (select count(*) from public.interest_pings ip
      where ip.sender_id = me and ip.created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s the most pings you can send in a day';
  end if;

  insert into public.interest_pings (sender_id, recipient_id, shard_id, set_id, rarity_id, want, discord)
  values (me, them, p_shard, p_set, rid, p_want, handle)
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.send_interest(text, bigint, bigint, text, text) from public, anon;
grant execute on function public.send_interest(text, bigint, bigint, text, text) to authenticated;

-- Pings you've received, newest first, leaving out suspended senders.
create or replace function public.my_interest_received()
returns table (
  id bigint, username text, display_name text, discord text,
  shard_id bigint, set_id bigint, rarity_code text, want text,
  status text, seen boolean, created_at timestamptz, answered_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select ip.id, p.username, p.display_name, ip.discord,
         ip.shard_id, ip.set_id, r.code, ip.want,
         ip.status, ip.seen_at is not null, ip.created_at, ip.answered_at
  from public.interest_pings ip
  join public.profiles p on p.id = ip.sender_id
  left join public.rarities r on r.id = ip.rarity_id
  where ip.recipient_id = auth.uid()
    and not public.is_suspended(ip.sender_id)
    and not exists (select 1 from public.interest_blocks b
                    where b.user_id = ip.recipient_id and b.blocked_id = ip.sender_id)
  order by ip.created_at desc
  limit 200;
$$;
revoke execute on function public.my_interest_received() from public, anon;
grant execute on function public.my_interest_received() to authenticated;

-- Pings you've sent: who to, about what, and whether they've answered.
create or replace function public.my_interest_sent()
returns table (
  id bigint, username text, display_name text,
  shard_id bigint, set_id bigint, rarity_code text, want text,
  status text, created_at timestamptz, answered_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select ip.id, p.username, p.display_name,
         ip.shard_id, ip.set_id, r.code, ip.want,
         ip.status, ip.created_at, ip.answered_at
  from public.interest_pings ip
  join public.profiles p on p.id = ip.recipient_id
  left join public.rarities r on r.id = ip.rarity_id
  where ip.sender_id = auth.uid()
  order by ip.created_at desc
  limit 200;
$$;
revoke execute on function public.my_interest_sent() from public, anon;
grant execute on function public.my_interest_sent() to authenticated;

-- New pings since you last looked (the bell in the menu).
create or replace function public.my_interest_unread()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.interest_pings ip
  where ip.recipient_id = auth.uid() and ip.seen_at is null
    and not public.is_suspended(ip.sender_id)
    and not exists (select 1 from public.interest_blocks b
                    where b.user_id = ip.recipient_id and b.blocked_id = ip.sender_id);
$$;
revoke execute on function public.my_interest_unread() from public, anon;
grant execute on function public.my_interest_unread() to authenticated;

create or replace function public.mark_interest_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.interest_pings set seen_at = now()
  where recipient_id = auth.uid() and seen_at is null;
$$;
revoke execute on function public.mark_interest_seen() from public, anon;
grant execute on function public.mark_interest_seen() to authenticated;

-- Answer a ping you received: you've reached out, or not this time.
create or replace function public.answer_interest(ping bigint, answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if answer not in ('open', 'contacted', 'declined') then raise exception 'Unknown answer'; end if;
  update public.interest_pings
  set status = answer,
      answered_at = case when answer = 'open' then null else now() end,
      seen_at = coalesce(seen_at, now())
  where id = ping and recipient_id = auth.uid();
  if not found then raise exception 'No such ping'; end if;
end;
$$;
revoke execute on function public.answer_interest(bigint, text) from public, anon;
grant execute on function public.answer_interest(bigint, text) to authenticated;

-- Take back a ping you sent.
create or replace function public.withdraw_interest(ping bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.interest_pings where id = ping and sender_id = auth.uid();
  if not found then raise exception 'No such ping'; end if;
end;
$$;
revoke execute on function public.withdraw_interest(bigint) from public, anon;
grant execute on function public.withdraw_interest(bigint) to authenticated;

-- Block (or unblock) one collector's pings, by username. Blocking hides
-- the ones they've sent too.
create or replace function public.block_interest(from_username text, blocked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  them uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into them from public.profiles where username = lower(from_username);
  if them is null or them = auth.uid() then raise exception 'No such collector'; end if;
  if blocked then
    insert into public.interest_blocks (user_id, blocked_id) values (auth.uid(), them)
    on conflict do nothing;
  else
    delete from public.interest_blocks where user_id = auth.uid() and blocked_id = them;
  end if;
end;
$$;
revoke execute on function public.block_interest(text, boolean) from public, anon;
grant execute on function public.block_interest(text, boolean) to authenticated;

create or replace function public.my_interest_blocks()
returns table (username text, blocked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.username, b.created_at
  from public.interest_blocks b join public.profiles p on p.id = b.blocked_id
  where b.user_id = auth.uid()
  order by b.created_at desc;
$$;
revoke execute on function public.my_interest_blocks() from public, anon;
grant execute on function public.my_interest_blocks() to authenticated;

-- The data export gains pings sent and received, and blocks.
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
      where b.user_id = target), '[]'::jsonb)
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
