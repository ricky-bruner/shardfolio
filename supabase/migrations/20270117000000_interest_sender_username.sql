-- Pings need a username on both sides.
--
-- A collector without a username could send a ping, and it showed up as
-- "@null" with nothing to link to or block. Now you need a username to
-- send one. Pings you've received also say whether the sender's page is
-- public, so the site only links to pages that exist.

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
  if (select p.username from public.profiles p where p.id = me) is null then
    raise exception 'Pick a username on your account page first';
  end if;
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

-- Pings you've received, newest first, leaving out suspended and blocked
-- senders, now with whether the sender's page is public.
drop function if exists public.my_interest_received();
create function public.my_interest_received()
returns table (
  id bigint, username text, display_name text, sender_public boolean, discord text,
  shard_id bigint, set_id bigint, rarity_code text, want text,
  status text, seen boolean, created_at timestamptz, answered_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select ip.id, p.username, p.display_name, p.is_public and p.username is not null, ip.discord,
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
