-- Tell senders when the offerer has messaged them.
--
-- When an offerer marks a ping "I've messaged them", the sender gets it in
-- their bell count and as "new" on the Sent tab, since a first Discord
-- message from a stranger usually lands in message requests. Passing on a
-- ping stays quiet, and undoing an answer clears the notice.

-- When the sender last saw this ping's answer; null means news for them.
-- Existing pings start as seen.
alter table public.interest_pings
  add column if not exists sender_seen_at timestamptz default now();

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
      seen_at = coalesce(seen_at, now()),
      -- Only "messaged" is news for the sender.
      sender_seen_at = case when answer = 'contacted' then null else coalesce(sender_seen_at, now()) end
  where id = ping and recipient_id = auth.uid();
  if not found then raise exception 'No such ping'; end if;
end;
$$;
revoke execute on function public.answer_interest(bigint, text) from public, anon;
grant execute on function public.answer_interest(bigint, text) to authenticated;

-- New pings about your offers, plus sent pings the offerer has answered
-- with "messaged" since you last looked.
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
  )::int;
$$;
revoke execute on function public.my_interest_unread() from public, anon;
grant execute on function public.my_interest_unread() to authenticated;

-- You've seen the answers to your sent pings (the Sent tab).
create or replace function public.mark_interest_answers_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.interest_pings set sender_seen_at = now()
  where sender_id = auth.uid() and sender_seen_at is null;
$$;
revoke execute on function public.mark_interest_answers_seen() from public, anon;
grant execute on function public.mark_interest_answers_seen() to authenticated;

-- Pings you've sent, now saying which answers are new to you.
drop function if exists public.my_interest_sent();
create function public.my_interest_sent()
returns table (
  id bigint, username text, display_name text,
  shard_id bigint, set_id bigint, rarity_code text, want text, offering bigint[],
  status text, news boolean, created_at timestamptz, answered_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select ip.id, p.username, p.display_name,
         ip.shard_id, ip.set_id, r.code, ip.want, ip.offering,
         ip.status, ip.status = 'contacted' and ip.sender_seen_at is null, ip.created_at, ip.answered_at
  from public.interest_pings ip
  join public.profiles p on p.id = ip.recipient_id
  left join public.rarities r on r.id = ip.rarity_id
  where ip.sender_id = auth.uid()
  order by ip.created_at desc
  limit 200;
$$;
revoke execute on function public.my_interest_sent() from public, anon;
grant execute on function public.my_interest_sent() to authenticated;
