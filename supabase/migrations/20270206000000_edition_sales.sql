-- Limited Editions, step 4: sales collectors report, and the values they add
-- up to. The same rules as shards, except that each report is one copy and can
-- say its condition.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

create table public.edition_sales (
  id          bigint generated always as identity primary key,
  displate_id bigint not null references public.editions (displate_id),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  -- One copy's price in US dollars, without shipping.
  price       numeric(8, 2) not null check (price > 0 and price < 100000),
  sold_on     date not null,
  venue       text not null check (venue in ('ebay', 'mercari', 'private', 'other')),
  sale_format text check (sale_format in ('auction', 'fixed', 'offer')),
  condition   text check (condition in ('sealed', 'like_new', 'good', 'damaged')),
  listing_url text check (
    listing_url is null
    or (char_length(listing_url) <= 500 and listing_url ~ '^https://[^\s]+$')
  ),
  created_at  timestamptz not null default now()
);
-- A listing counts once, whoever reports it. Without a link, the same report
-- twice is taken for a mistake.
create unique index edition_sales_listing_once on public.edition_sales (displate_id, listing_url)
  where listing_url is not null;
create unique index edition_sales_report_once on public.edition_sales (reporter_id, displate_id, sold_on, price)
  where listing_url is null;
create index edition_sales_by_edition on public.edition_sales (displate_id, sold_on desc);
create index edition_sales_by_reporter on public.edition_sales (reporter_id, created_at desc);

-- One daily limit for shards and editions together.
create function public.sales_reported_today(uid uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from public.shard_sales
          where reporter_id = uid and created_at > now() - interval '1 day')
       + (select count(*) from public.edition_sales
          where reporter_id = uid and created_at > now() - interval '1 day');
$$;
revoke execute on function public.sales_reported_today(uuid) from public, anon, authenticated;

create function public.check_edition_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.editions;
  cap int;
begin
  if new.sold_on > current_date + 1 then
    raise exception 'A sale can''t be in the future';
  end if;
  select * into e from public.editions where displate_id = new.displate_id and not hidden;
  if not found then
    raise exception 'No such edition';
  end if;
  -- Drops open at midnight in Poland.
  if e.status = 'upcoming' or new.sold_on < (e.released_at at time zone 'Europe/Warsaw')::date then
    raise exception 'That edition wasn''t out yet';
  end if;
  if not public.is_admin() then
    cap := case when public.is_sales_logger() then 300 else 30 end;
    if public.sales_reported_today(new.reporter_id) >= cap then
      raise exception 'That''s the most sales you can report in a day';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.check_edition_sale() from public, anon, authenticated;
create trigger edition_sales_check
  before insert on public.edition_sales
  for each row execute function public.check_edition_sale();

create or replace function public.check_shard_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cap int;
begin
  if new.sold_on > current_date + 1 then
    raise exception 'A sale can''t be in the future';
  end if;
  if exists (
    select 1
    from public.shards sh
    join public.designs d on d.id = sh.design_id
    join public.sets st on st.id = d.set_id
    join public.series se on se.id = st.series_id
    where sh.id = new.shard_id
      and (sh.status in ('teased', 'announced') or se.status in ('teased', 'announced'))
  ) then
    raise exception 'That shard isn''t out yet';
  end if;
  if not public.is_admin() then
    cap := case when public.is_sales_logger() then 300 else 30 end;
    if public.sales_reported_today(new.reporter_id) >= cap then
      raise exception 'That''s the most sales you can report in a day';
    end if;
  end if;
  return new;
end;
$$;

alter table public.edition_sales enable row level security;
create policy "edition sales: own reports" on public.edition_sales
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));
create policy "edition sales: report as yourself" on public.edition_sales
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));
create policy "edition sales: take back" on public.edition_sales
  for delete to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.edition_sales from anon, authenticated;
grant select, delete on public.edition_sales to authenticated;
grant insert (displate_id, reporter_id, price, sold_on, venue, sale_format, condition, listing_url)
  on public.edition_sales to authenticated;

-- ---- What everyone sees: sales without who reported them, and values

create view public.edition_sales_public
with (security_invoker = false)
as
select
  s.id, s.displate_id, s.price, s.sold_on, s.venue, s.sale_format, s.condition, s.listing_url,
  coalesce(s.reporter_id = (select auth.uid()), false) as is_mine
from public.edition_sales s
join public.editions e on e.displate_id = s.displate_id
where not e.hidden
  and not exists (select 1 from public.account_suspensions x where x.user_id = s.reporter_id);

-- The median of the last five, like shard_values.
create view public.edition_values
with (security_invoker = false)
as
with ranked as (
  select s.displate_id, s.price, s.sold_on,
         row_number() over (partition by s.displate_id order by s.sold_on desc, s.id desc) as n
  from public.edition_sales_public s
)
select
  displate_id,
  round((percentile_cont(0.5) within group (order by price) filter (where n <= 5))::numeric, 2) as value,
  count(*)::int as sales,
  min(price) as low,
  max(price) as high,
  max(sold_on) as last_sold_on
from ranked
group by displate_id;

revoke all on public.edition_sales_public, public.edition_values from anon, authenticated;
grant select on public.edition_sales_public, public.edition_values to anon, authenticated;

-- ---- Admins: review reports, take one down, and include them in exports

create function public.admin_recent_edition_sales(within_days integer default 30)
returns table (
  id bigint,
  displate_id bigint,
  name text,
  price numeric,
  sold_on date,
  venue text,
  listing_url text,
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
  select s.id, s.displate_id, coalesce(e.display_name, e.title)::text,
         s.price, s.sold_on, s.venue, s.listing_url, s.created_at,
         s.reporter_id, p.username, public.is_suspended(s.reporter_id),
         o.typical, o.others
  from public.edition_sales s
  join public.editions e on e.displate_id = s.displate_id
  join public.profiles p on p.id = s.reporter_id
  cross join lateral (
    select round((percentile_cont(0.5) within group (order by x.price))::numeric, 2) as typical,
           count(*)::int as others
    from public.edition_sales x
    where x.displate_id = s.displate_id and x.id <> s.id
  ) o
  where s.created_at > now() - make_interval(days => greatest(1, least(coalesce(within_days, 30), 365)))
  order by s.created_at desc
  limit 500;
end;
$$;
revoke execute on function public.admin_recent_edition_sales(integer) from public, anon;
grant execute on function public.admin_recent_edition_sales(integer) to authenticated;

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
      'editions', (select count(*) from public.user_editions ue where ue.user_id = p.id),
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
    -- Never the price paid, and the number only if they show it: admins see
    -- what other collectors see.
    'edition_offers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', ue.id, 'displate_id', ue.displate_id,
               'name', coalesce(e.display_name, e.title),
               'copy_no', case when ue.show_number then ue.copy_no end,
               'offer', ue.offer, 'asking_price', ue.asking_price,
               'listing_url', ue.listing_url)
             order by coalesce(e.display_name, e.title), ue.id)
      from public.user_editions ue
      join public.editions e on e.displate_id = ue.displate_id
      where ue.user_id = p.id and ue.offer is not null), '[]'::jsonb),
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
    'edition_sales', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', es.id, 'displate_id', es.displate_id, 'name', coalesce(e.display_name, e.title),
               'price', es.price, 'sold_on', es.sold_on, 'venue', es.venue,
               'listing_url', es.listing_url, 'created_at', es.created_at)
             order by es.created_at desc)
      from public.edition_sales es
      join public.editions e on e.displate_id = es.displate_id
      where es.reporter_id = p.id), '[]'::jsonb),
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

  elsif kind = 'edition_offer' then
    -- Their copy stays; only the offer goes.
    select jsonb_build_object('kind', kind, 'displate_id', ue.displate_id,
                              'edition', coalesce(e.display_name, e.title), 'offer', ue.offer,
                              'asking_price', ue.asking_price, 'listing_url', ue.listing_url)
      into info
      from public.user_editions ue join public.editions e on e.displate_id = ue.displate_id
      where ue.id = item and ue.user_id = target and ue.offer is not null;
    if info is null then raise exception 'No such edition offer'; end if;
    update public.user_editions
      set offer = null, asking_price = null, listing_url = null
      where id = item and user_id = target;

  elsif kind = 'sale' then
    select jsonb_build_object('kind', kind, 'item_code', sh.item_code, 'price', ss.price,
                              'quantity', ss.quantity, 'sold_on', ss.sold_on, 'venue', ss.venue,
                              'listing_url', ss.listing_url)
      into info
      from public.shard_sales ss join public.shards sh on sh.id = ss.shard_id
      where ss.id = item and ss.reporter_id = target;
    if info is null then raise exception 'No such sale report'; end if;
    delete from public.shard_sales where id = item;

  elsif kind = 'edition_sale' then
    select jsonb_build_object('kind', kind, 'displate_id', es.displate_id,
                              'edition', coalesce(e.display_name, e.title), 'price', es.price,
                              'sold_on', es.sold_on, 'venue', es.venue, 'listing_url', es.listing_url)
      into info
      from public.edition_sales es join public.editions e on e.displate_id = es.displate_id
      where es.id = item and es.reporter_id = target;
    if info is null then raise exception 'No such sale report'; end if;
    delete from public.edition_sales where id = item;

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
    'limited_editions', coalesce((
      select jsonb_agg(to_jsonb(c) - 'user_id' || jsonb_build_object('title', e.title)
                       order by e.title, c.copy_no)
      from public.user_editions c join public.editions e on e.displate_id = c.displate_id
      where c.user_id = target), '[]'::jsonb),
    'edition_wishlist', coalesce((
      select jsonb_agg(jsonb_build_object('displate_id', w.displate_id, 'title', e.title, 'added_at', w.created_at)
                       order by w.created_at)
      from public.edition_wishes w join public.editions e on e.displate_id = w.displate_id
      where w.user_id = target), '[]'::jsonb),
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
    'edition_sale_reports', coalesce((
      select jsonb_agg(to_jsonb(es) - 'reporter_id' || jsonb_build_object('title', e.title)
                       order by es.sold_on)
      from public.edition_sales es join public.editions e on e.displate_id = es.displate_id
      where es.reporter_id = target), '[]'::jsonb),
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
      where b.user_id = target), '[]'::jsonb),
    'collector_reports_made', coalesce((
      select jsonb_agg(jsonb_build_object('about', p2.username, 'reason', r.reason, 'details', r.details,
                                          'created_at', r.created_at, 'closed_at', r.closed_at)
                       order by r.created_at)
      from public.collector_reports r join public.profiles p2 on p2.id = r.reported_id
      where r.reporter_id = target), '[]'::jsonb),
    'interest_warnings', coalesce((
      select jsonb_agg(jsonb_build_object('about', w.about_username, 'created_at', w.created_at, 'seen_at', w.seen_at)
                       order by w.created_at)
      from public.interest_warnings w
      where w.user_id = target), '[]'::jsonb),
    'guides_seen', coalesce((
      select jsonb_agg(jsonb_build_object('guide', g.guide, 'seen_at', g.seen_at) order by g.seen_at)
      from public.guides_seen g
      where g.user_id = target), '[]'::jsonb),
    'backing_plates', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'design', d.name, 'displate_id', d.displate_id,
               'size', b.size, 'finish', b.finish, 'orientation', b.orientation,
               'tags', b.tags, 'note', b.note, 'layout', b.layout,
               'sets', coalesce((select jsonb_agg(st.name order by st.name)
                                from public.backing_plate_sets s join public.sets st on st.id = s.set_id
                                where s.plate_id = b.id), '[]'::jsonb),
               'hidden', b.hidden, 'removed_at', b.removed_at,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.created_at)
      from public.backing_plates b join public.design_refs d on d.id = b.design_ref_id
      where b.author_id = target), '[]'::jsonb),
    'plates_liked', coalesce((
      select jsonb_agg(jsonb_build_object('plate_id', l.plate_id, 'design', d.name, 'liked_at', l.created_at)
                       order by l.created_at)
      from public.backing_plate_likes l
      join public.backing_plates b on b.id = l.plate_id
      join public.design_refs d on d.id = b.design_ref_id
      where l.user_id = target), '[]'::jsonb),
    'plates_reported', coalesce((
      select jsonb_agg(jsonb_build_object('plate_id', r.plate_id, 'reason', r.reason, 'created_at', r.created_at)
                       order by r.created_at)
      from public.backing_plate_reports r
      where r.reporter_id = target), '[]'::jsonb),
    'artist_link', (select to_jsonb(al) - 'user_id' from public.artist_links al where al.user_id = target),
    'notices', coalesce((
      select jsonb_agg(to_jsonb(n) - 'user_id' - 'id' order by n.created_at)
      from public.notices n
      where n.user_id = target), '[]'::jsonb)
  )
  into result
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = target;

  perform public.log_moderation(target, 'export', 'Data export');
  return result;
end;
$$;
