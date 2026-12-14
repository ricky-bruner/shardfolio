-- Sales loggers: trusted collectors who log eBay sales by hand.
--
-- eBay's API licence doesn't allow keeping sold listings or working out prices
-- from them, so sales come from people: collectors report their own, and
-- loggers (chosen by an admin) work through eBay's sold listings and log what
-- they see, the way the Displate community's plate spreadsheet was built.
-- Loggers get a higher daily cap than everyone else; admins have none.
-- Each sale can also say how it sold (auction, fixed price or accepted offer).

create table public.sales_loggers (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now()
);

alter table public.sales_loggers enable row level security;
create policy "Loggers see themselves, admins see all" on public.sales_loggers
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
-- Only the functions below change it.
revoke all on public.sales_loggers from anon, authenticated;
grant select on public.sales_loggers to authenticated;

-- Admins count as loggers. A suspended logger can't sign in anyway, but
-- isn't one either.
create or replace function public.is_sales_logger()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.sales_loggers l
    where l.user_id = (select auth.uid())
      and not public.is_suspended(l.user_id)
  );
$$;
revoke execute on function public.is_sales_logger() from public, anon;
grant execute on function public.is_sales_logger() to authenticated;

-- How a sale went through, where known.
alter table public.shard_sales
  add column if not exists sale_format text check (sale_format in ('auction', 'fixed', 'offer'));
grant insert (sale_format) on public.shard_sales to authenticated;

-- Daily caps: 30 reports for collectors, 300 for loggers, none for admins.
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
    if (select count(*) from public.shard_sales
        where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= cap then
      raise exception 'That''s the most sales you can report in a day';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.check_shard_sale() from public, anon, authenticated;

-- The public list of sales gains how each sold (added last, so the view's
-- existing columns stay as they are).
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
  s.quantity,
  s.sale_format
from public.shard_sales s
where not s.hidden
  and not exists (select 1 from public.account_suspensions x where x.user_id = s.reporter_id);

revoke all on public.shard_sales_public from anon, authenticated;
grant select on public.shard_sales_public to anon, authenticated;

-- Admins add and remove loggers; both go in the moderation log.
alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'note', 'warning', 'suspend', 'unsuspend', 'delete_account',
  'remove', 'export', 'dismiss_reports', 'award', 'revoke_award',
  'add_logger', 'remove_logger'));

create or replace function public.admin_set_sales_logger(target uuid, allow boolean, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = target) then
    raise exception 'No such collector';
  end if;
  if allow then
    if public.is_suspended(target) then
      raise exception 'They''re suspended';
    end if;
    insert into public.sales_loggers (user_id, added_by) values (target, auth.uid())
    on conflict (user_id) do nothing;
    if not found then
      raise exception 'They''re already a sales logger';
    end if;
    perform public.log_moderation(target, 'add_logger', coalesce(nullif(btrim(coalesce(why, '')), ''), 'Made a sales logger'));
  else
    perform public.require_reason(why);
    delete from public.sales_loggers where user_id = target;
    if not found then
      raise exception 'They aren''t a sales logger';
    end if;
    perform public.log_moderation(target, 'remove_logger', why);
  end if;
end;
$$;
revoke execute on function public.admin_set_sales_logger(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_sales_logger(uuid, boolean, text) to authenticated;

-- The data export gains whether they're a sales logger.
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
                     from public.sales_loggers sl where sl.user_id = target)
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
