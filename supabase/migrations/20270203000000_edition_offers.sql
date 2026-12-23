-- Limited Editions, step 3: offers, trade matching and pings.
--
-- Each copy is offered on its own, since copies differ. As with shards,
-- Shardfolio only shows who has what; deals happen between collectors.
--
-- Run once in the Supabase SQL Editor after the earlier migrations. The site
-- works the same before and after, so it can run ahead of the site update.

-- -----------------------------------------------------------------------------
-- Offers: on the copy itself
-- -----------------------------------------------------------------------------
alter table public.user_editions
  add column if not exists offer text,
  add column if not exists asking_price numeric(8, 2),
  add column if not exists listing_url text;
alter table public.user_editions
  drop constraint if exists user_editions_offer_check,
  drop constraint if exists user_editions_asking_price_check,
  drop constraint if exists user_editions_listing_url_check;
alter table public.user_editions
  add constraint user_editions_offer_check check (offer in ('trade', 'sale', 'either')),
  -- "is true": without an offer, these would otherwise pass as unknown.
  add constraint user_editions_asking_price_check check (
    asking_price is null
    or (asking_price > 0 and asking_price < 100000 and (offer in ('sale', 'either')) is true)),
  -- Item pages on Mercari or eBay only, tidied by the site, as for shards.
  add constraint user_editions_listing_url_check check (
    listing_url is null
    or (listing_url ~ '^https://www\.(mercari\.com/us/item/m[0-9]{6,15}/|ebay\.com/itm/[0-9]{9,15})$'
        and (offer in ('sale', 'either')) is true));
create index if not exists user_editions_offer_idx on public.user_editions (displate_id) where offer is not null;
grant update (offer, asking_price, listing_url) on public.user_editions to authenticated;

-- Collector pages show what's on offer. Still no price paid, and the number
-- only if its owner shows it.
create or replace view public.collector_editions
with (security_barrier = true) as
select c.id, c.user_id, c.displate_id,
       case when c.show_number then c.copy_no end as copy_no,
       c.condition, c.has_box, c.has_certificate,
       c.offer, c.asking_price, c.listing_url
from public.user_editions c
join public.profiles p on p.id = c.user_id
where p.is_public or c.user_id = auth.uid();
revoke all on public.collector_editions from anon, authenticated;
grant select on public.collector_editions to anon, authenticated;

-- Every copy on offer from a public collector. Runs as its owner on purpose:
-- collectors can't read each other's copies directly.
create or replace view public.edition_offers
with (security_barrier = true) as
select c.id, c.displate_id,
       case when c.show_number then c.copy_no end as copy_no,
       c.condition, c.has_box, c.has_certificate,
       c.offer, c.asking_price, c.listing_url, c.updated_at,
       p.username, p.display_name, p.ships_from,
       coalesce(c.user_id = auth.uid(), false) as is_mine
from public.user_editions c
join public.profiles p on p.id = c.user_id
join public.editions e on e.displate_id = c.displate_id
where c.offer is not null and p.is_public and p.username is not null and not e.hidden;
revoke all on public.edition_offers from anon, authenticated;
grant select on public.edition_offers to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Trade matching: the directory card gains editions for trade and wished for.
-- Otherwise as before.
-- -----------------------------------------------------------------------------
create or replace view public.collector_cards
with (security_invoker = false)
as
with released as (
  select sh.id as shard_id, d.set_id, sh.design_id, sh.rarity_id
  from public.shards sh
  join public.designs d on d.id = sh.design_id
  join public.sets st on st.id = d.set_id
  join public.series se on se.id = st.series_id
  where sh.status not in ('teased', 'announced')
    and se.status not in ('teased', 'announced')
),
set_shape as (
  select set_id, count(*) > count(distinct design_id) as multi
  from released
  group by set_id
),
grouped as (
  select r.shard_id, r.set_id,
         case when s.multi then r.rarity_id else 0 end as group_key
  from released r
  join set_shape s using (set_id)
),
group_totals as (
  select set_id, group_key, count(*) as total
  from grouped
  group by set_id, group_key
),
owned as (
  select us.user_id, us.shard_id, us.qty_owned
  from public.user_shards us
  join released r on r.shard_id = us.shard_id
  where us.qty_owned > 0
),
owned_groups as (
  select o.user_id, g.set_id, g.group_key, count(*) as have
  from owned o
  join grouped g on g.shard_id = o.shard_id
  group by o.user_id, g.set_id, g.group_key
),
complete_sets as (
  select og.user_id, count(distinct og.set_id) as n
  from owned_groups og
  join group_totals t on t.set_id = og.set_id and t.group_key = og.group_key
  where og.have = t.total
  group by og.user_id
)
select
  p.username,
  p.display_name,
  p.bio,
  p.showcase_style,
  p.created_at as joined_at,
  coalesce((select count(*) from owned o where o.user_id = p.id), 0)::int as unique_owned,
  coalesce((select sum(o.qty_owned - 1) from owned o where o.user_id = p.id), 0)::int as duplicates,
  coalesce((select n from complete_sets c where c.user_id = p.id), 0)::int as sets_complete,
  (select count(*) from public.user_shards us
    where us.user_id = p.id and us.on_wishlist)::int as wishlist_count,
  (select count(*) from public.set_ideas i
    where i.author_id = p.id and i.status = 'published' and not i.hidden)::int as idea_count,
  greatest(
    p.updated_at,
    (select max(us.updated_at) from public.user_shards us where us.user_id = p.id)
  ) as last_active_at,
  coalesce(
    (select array_agg(f.shard_id order by f.favorite_rank nulls last, f.shard_id)
     from (
       select us.shard_id, us.favorite_rank
       from public.user_shards us
       where us.user_id = p.id and us.is_favorite
       order by us.favorite_rank nulls last, us.shard_id
       limit 6
     ) f),
    (select array_agg(t.shard_id order by t.rank, t.shard_id)
     from (
       select o.shard_id,
              case r.code when 'U' then 0 when 'R' then 1 else 2 end as rank
       from owned o
       join public.shards sh on sh.id = o.shard_id
       join public.rarities r on r.id = sh.rarity_id
       where o.user_id = p.id
       order by rank, o.shard_id
       limit 6
     ) t),
    '{}'
  ) as showcase_ids,
  coalesce(p.card_style, p.showcase_style) as card_style,
  p.card_background,
  -- What they offer for trade; collectors who haven't offered anything yet
  -- count every duplicate, as before.
  coalesce(
    case when exists (select 1 from public.user_shards x
                      where x.user_id = p.id and x.offer is not null)
      then (select array_agg(us.shard_id order by us.shard_id) from public.user_shards us
            where us.user_id = p.id and us.offer in ('trade', 'either'))
      else (select array_agg(us.shard_id order by us.shard_id) from public.user_shards us
            where us.user_id = p.id and us.qty_owned > 1)
    end,
    '{}'
  ) as spare_ids,
  coalesce(
    (select array_agg(us.shard_id order by us.shard_id) from public.user_shards us
     where us.user_id = p.id and us.on_wishlist),
    '{}'
  ) as wish_ids,
  -- Limited Editions: only copies they've put up for trade count as spare,
  -- since a second numbered copy isn't a duplicate the way a shard is.
  coalesce(
    (select array_agg(distinct c.displate_id) from public.user_editions c
     join public.editions e on e.displate_id = c.displate_id
     where c.user_id = p.id and c.offer in ('trade', 'either') and not e.hidden),
    '{}'
  ) as edition_spare_ids,
  coalesce(
    (select array_agg(w.displate_id order by w.displate_id) from public.edition_wishes w
     join public.editions e on e.displate_id = w.displate_id
     where w.user_id = p.id and not e.hidden),
    '{}'
  ) as edition_wish_ids
from public.profiles p
where p.is_public and p.username is not null;
revoke all on public.collector_cards from anon, authenticated;
grant select on public.collector_cards to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Pings: about an edition, and trades that put editions in
-- -----------------------------------------------------------------------------
alter table public.interest_pings
  add column if not exists displate_id bigint references public.editions (displate_id) on delete cascade,
  -- Which copy it was about, while it's still in their collection.
  add column if not exists copy_id bigint references public.user_editions (id) on delete set null,
  add column if not exists offering_editions bigint[] not null default '{}';
create index if not exists interest_pings_edition_idx on public.interest_pings (displate_id);
create index if not exists interest_pings_copy_idx on public.interest_pings (copy_id);

-- "A shard or a set" becomes "a shard, a set or an edition". The old rule was
-- never given a name, so find it by what it says.
do $$
declare
  c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.interest_pings'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%shard_id IS NULL%set_id IS NULL%'
  loop
    execute format('alter table public.interest_pings drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table public.interest_pings
  drop constraint if exists interest_pings_target_check,
  drop constraint if exists interest_pings_offering_check;
alter table public.interest_pings
  add constraint interest_pings_target_check check (num_nonnulls(shard_id, set_id, displate_id) = 1),
  add constraint interest_pings_offering_check check (
    cardinality(offering) + cardinality(offering_editions) <= 10
    and (want = 'trade' or cardinality(offering) + cardinality(offering_editions) = 0));

-- p_copy: a copy from edition_offers. One ping per edition a month, however
-- many copies they offer. p_offering_editions: which of your editions you'd
-- put in; not which copy, so a number you keep hidden stays hidden.
drop function if exists public.send_interest(text, bigint, bigint, text, text, bigint[]);
drop function if exists public.send_interest(text, bigint, bigint, text, text, bigint[], bigint, bigint[]);
create function public.send_interest(
  to_username text, p_shard bigint, p_set bigint, p_rarity text, p_want text,
  p_offering bigint[] default null,
  p_copy bigint default null, p_offering_editions bigint[] default null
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
  gives bigint[] := coalesce(p_offering, '{}');
  gives_editions bigint[] := coalesce(p_offering_editions, '{}');
  edition bigint;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.is_suspended(me) then raise exception 'Your account is suspended'; end if;
  if (select p.username from public.profiles p where p.id = me) is null then
    raise exception 'Pick a username on your account page first';
  end if;
  if num_nonnulls(p_shard, p_set, p_copy) <> 1 then raise exception 'Pick a shard, a set or an edition'; end if;
  if p_want not in ('trade', 'buy') then raise exception 'Say whether you want to trade or buy'; end if;
  if cardinality(gives) + cardinality(gives_editions) > 0 then
    if p_want <> 'trade' then raise exception 'Only trades include what you''d put in'; end if;
    if cardinality(gives) + cardinality(gives_editions) > 10 then raise exception 'Pick up to 10 things to offer'; end if;
    if (select count(distinct g) from unnest(gives) g) <> cardinality(gives)
       or exists (select 1 from unnest(gives) g
                  where not exists (select 1 from public.user_shards us
                                    where us.user_id = me and us.shard_id = g and us.qty_owned > 0)) then
      raise exception 'You can only offer shards you own';
    end if;
    if (select count(distinct g) from unnest(gives_editions) g) <> cardinality(gives_editions)
       or exists (select 1 from unnest(gives_editions) g
                  where not exists (select 1 from public.user_editions c
                                    where c.user_id = me and c.displate_id = g)) then
      raise exception 'You can only offer editions you own';
    end if;
  end if;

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
  elsif p_copy is not null then
    select c.offer, c.displate_id into offered, edition
    from public.user_editions c join public.editions e on e.displate_id = c.displate_id
    where c.id = p_copy and c.user_id = them and c.offer is not null and not e.hidden;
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
               and ip.displate_id is not distinct from edition
               and ip.created_at > now() - interval '30 days') then
    raise exception 'You''ve already let them know about this one';
  end if;
  if (select count(*) from public.interest_pings ip
      where ip.sender_id = me and ip.created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s the most pings you can send in a day';
  end if;

  insert into public.interest_pings (sender_id, recipient_id, shard_id, set_id, rarity_id, displate_id, copy_id,
                                     want, discord, offering, offering_editions)
  values (me, them, p_shard, p_set, rid, edition, p_copy, p_want, handle, gives, gives_editions)
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.send_interest(text, bigint, bigint, text, text, bigint[], bigint, bigint[]) from public, anon;
grant execute on function public.send_interest(text, bigint, bigint, text, text, bigint[], bigint, bigint[]) to authenticated;

drop function if exists public.my_interest_received();
create function public.my_interest_received()
returns table (
  id bigint, username text, display_name text, sender_public boolean, discord text, offering bigint[],
  shard_id bigint, set_id bigint, rarity_code text, want text,
  status text, seen boolean, created_at timestamptz, answered_at timestamptz,
  displate_id bigint, copy_id bigint, offering_editions bigint[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select ip.id, p.username, p.display_name, p.is_public and p.username is not null, ip.discord, ip.offering,
         ip.shard_id, ip.set_id, r.code, ip.want,
         ip.status, ip.seen_at is not null, ip.created_at, ip.answered_at,
         ip.displate_id, ip.copy_id, ip.offering_editions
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

-- Senders aren't told which copy it was: they may not have been shown its number.
drop function if exists public.my_interest_sent();
create function public.my_interest_sent()
returns table (
  id bigint, username text, display_name text,
  shard_id bigint, set_id bigint, rarity_code text, want text, offering bigint[],
  status text, news boolean, created_at timestamptz, answered_at timestamptz,
  displate_id bigint, offering_editions bigint[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select ip.id, p.username, p.display_name,
         ip.shard_id, ip.set_id, r.code, ip.want, ip.offering,
         ip.status, ip.status = 'contacted' and ip.sender_seen_at is null, ip.created_at, ip.answered_at,
         ip.displate_id, ip.offering_editions
  from public.interest_pings ip
  join public.profiles p on p.id = ip.recipient_id
  left join public.rarities r on r.id = ip.rarity_id
  where ip.sender_id = auth.uid()
  order by ip.created_at desc
  limit 200;
$$;
revoke execute on function public.my_interest_sent() from public, anon;
grant execute on function public.my_interest_sent() to authenticated;

-- -----------------------------------------------------------------------------
-- Reports and warnings name the edition a ping was about
-- -----------------------------------------------------------------------------
create or replace function public.admin_collector_reports(include_closed boolean default false)
returns table (
  reported_id uuid,
  reported_username text,
  suspended boolean,
  open_reports integer,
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
  select r.reported_id, tp.username, public.is_suspended(r.reported_id),
         (count(*) filter (where r.closed_at is null))::int,
         jsonb_agg(jsonb_build_object(
           'id', r.id, 'reason', r.reason, 'details', r.details,
           'reporter', rp.username, 'reporter_id', r.reporter_id,
           'created_at', r.created_at, 'closed_at', r.closed_at,
           'ping', case when ip.id is null then null else jsonb_build_object(
             'id', ip.id, 'shard_id', ip.shard_id, 'set_id', ip.set_id, 'displate_id', ip.displate_id, 'want', ip.want,
             'status', ip.status, 'created_at', ip.created_at,
             'from_reporter', ip.sender_id = r.reporter_id,
             'item', coalesce(
               (select coalesce(d.display_name, d.name) || ' (' || sh.item_code || ')'
                from public.shards sh join public.designs d on d.id = sh.design_id where sh.id = ip.shard_id),
               (select st.name || ' (set)' from public.sets st where st.id = ip.set_id),
               (select coalesce(e.display_name, e.title) || ' (Limited Edition)'
                from public.editions e where e.displate_id = ip.displate_id)))
           end)
           order by r.created_at desc),
         max(r.created_at)
  from public.collector_reports r
  join public.profiles tp on tp.id = r.reported_id
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.interest_pings ip on ip.id = r.ping_id
  where include_closed or r.closed_at is null
  group by r.reported_id, tp.username
  order by max(r.created_at) desc;
end;
$$;
revoke execute on function public.admin_collector_reports(boolean) from public, anon;
grant execute on function public.admin_collector_reports(boolean) to authenticated;

alter table public.interest_warnings
  add column if not exists displate_id bigint references public.editions (displate_id) on delete set null;

create or replace function public.admin_warn_contacts(target uuid, why text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text;
  n integer;
begin
  perform public.require_admin();
  perform public.require_reason(why);
  if not public.is_suspended(target) then raise exception 'Suspend them first'; end if;
  select p.username into name from public.profiles p where p.id = target;
  if name is null then raise exception 'They have no username to show'; end if;

  insert into public.interest_warnings (user_id, about_username, shard_id, set_id, displate_id)
  select distinct on (x.uid) x.uid, name, x.shard_id, x.set_id, x.displate_id
  from (
    select case when ip.sender_id = target then ip.recipient_id else ip.sender_id end as uid,
           ip.shard_id, ip.set_id, ip.displate_id, ip.created_at
    from public.interest_pings ip
    where (ip.sender_id = target or ip.recipient_id = target)
      and ip.created_at > now() - interval '90 days'
  ) x
  where not exists (select 1 from public.interest_warnings w where w.user_id = x.uid and w.about_username = name)
  order by x.uid, x.created_at desc;
  get diagnostics n = row_count;

  perform public.log_moderation(target, 'warn_contacts', why, jsonb_build_object('warned', n));
  return n;
end;
$$;
revoke execute on function public.admin_warn_contacts(uuid, text) from public, anon;
grant execute on function public.admin_warn_contacts(uuid, text) to authenticated;

drop function if exists public.my_interest_warnings();
create function public.my_interest_warnings()
returns table (id bigint, about_username text, shard_id bigint, set_id bigint, seen boolean, created_at timestamptz, displate_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, w.about_username, w.shard_id, w.set_id, w.seen_at is not null, w.created_at, w.displate_id
  from public.interest_warnings w
  where w.user_id = auth.uid()
  order by w.created_at desc
  limit 50;
$$;
revoke execute on function public.my_interest_warnings() from public, anon;
grant execute on function public.my_interest_warnings() to authenticated;
