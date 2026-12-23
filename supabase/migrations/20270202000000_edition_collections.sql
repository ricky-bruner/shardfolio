-- Limited Editions, step 2: the copies collectors own, and their wishlists.
--
-- Copies are numbered and differ (condition, box, certificate), so each is a
-- row of its own, unlike shards, which are counted.

-- -----------------------------------------------------------------------------
-- Copies: only their owner reads this table. Other collectors read
-- collector_editions, which leaves out the price paid and, unless the owner
-- shows it, the copy's number.
-- -----------------------------------------------------------------------------
create table if not exists public.user_editions (
  id              bigint generated always as identity primary key,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  displate_id     bigint not null references public.editions (displate_id),
  -- "127" of 1,000. Null = not said. Two collectors can claim the same number:
  -- typos and past owners happen, and refusing would give away who has it.
  copy_no         integer check (copy_no >= 1),
  show_number     boolean not null default false,
  condition       text check (condition in ('sealed', 'like_new', 'good', 'damaged')),
  -- Null = not said.
  has_box         boolean,
  has_certificate boolean,
  -- In US dollars, like the rest of the site.
  price_paid      numeric(10, 2) check (price_paid between 0 and 1000000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, displate_id, copy_no)
);
create index if not exists user_editions_edition_idx on public.user_editions (displate_id);
drop trigger if exists set_updated_at on public.user_editions;
create trigger set_updated_at before update on public.user_editions
  for each row execute function public.set_updated_at();

create or replace function public.check_user_edition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  run integer;
  sale text;
begin
  select e.run_size, e.status into run, sale
  from public.editions e where e.displate_id = new.displate_id;
  if tg_op = 'INSERT' then
    if sale = 'upcoming' then
      raise exception 'That edition isn''t out yet';
    end if;
    if (select count(*) from public.user_editions c
        where c.user_id = new.user_id and c.displate_id = new.displate_id) >= 50 then
      raise exception 'You can list up to 50 copies of one edition';
    end if;
  end if;
  if new.copy_no > run and (tg_op = 'INSERT' or new.copy_no is distinct from old.copy_no) then
    raise exception 'Only % were made', run;
  end if;
  return new;
end;
$$;
revoke execute on function public.check_user_edition() from public, anon, authenticated;
drop trigger if exists check_user_edition on public.user_editions;
create trigger check_user_edition before insert or update on public.user_editions
  for each row execute function public.check_user_edition();

alter table public.user_editions enable row level security;
revoke all on public.user_editions from anon, authenticated;
grant select, delete on public.user_editions to authenticated;
grant insert (user_id, displate_id, copy_no, show_number, condition, has_box, has_certificate, price_paid)
  on public.user_editions to authenticated;
grant update (copy_no, show_number, condition, has_box, has_certificate, price_paid)
  on public.user_editions to authenticated;

drop policy if exists "user editions: owner reads" on public.user_editions;
create policy "user editions: owner reads" on public.user_editions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "user editions: owner adds" on public.user_editions;
create policy "user editions: owner adds" on public.user_editions
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "user editions: owner edits" on public.user_editions;
create policy "user editions: owner edits" on public.user_editions
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "user editions: owner removes" on public.user_editions;
create policy "user editions: owner removes" on public.user_editions
  for delete to authenticated using (user_id = (select auth.uid()));

-- What a collector's page shows: public collections, and your own, exactly as
-- others see it. Runs as its owner on purpose, to read past the rules above.
create or replace view public.collector_editions
with (security_barrier = true) as
select c.id, c.user_id, c.displate_id,
       case when c.show_number then c.copy_no end as copy_no,
       c.condition, c.has_box, c.has_certificate
from public.user_editions c
join public.profiles p on p.id = c.user_id
where p.is_public or c.user_id = auth.uid();
revoke all on public.collector_editions from anon, authenticated;
grant select on public.collector_editions to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Wishlist: as public as the collection, like shard wishlists
-- -----------------------------------------------------------------------------
create table if not exists public.edition_wishes (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  displate_id bigint not null references public.editions (displate_id),
  created_at  timestamptz not null default now(),
  primary key (user_id, displate_id)
);
create index if not exists edition_wishes_edition_idx on public.edition_wishes (displate_id);

alter table public.edition_wishes enable row level security;
revoke all on public.edition_wishes from anon, authenticated;
grant select on public.edition_wishes to anon, authenticated;
grant insert (user_id, displate_id), delete on public.edition_wishes to authenticated;

drop policy if exists "edition wishes: follow profile visibility" on public.edition_wishes;
create policy "edition wishes: follow profile visibility" on public.edition_wishes
  for select to anon, authenticated
  using (user_id = (select auth.uid())
         or exists (select 1 from public.profiles p where p.id = edition_wishes.user_id and p.is_public));
drop policy if exists "edition wishes: owner adds" on public.edition_wishes;
create policy "edition wishes: owner adds" on public.edition_wishes
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "edition wishes: owner removes" on public.edition_wishes;
create policy "edition wishes: owner removes" on public.edition_wishes
  for delete to authenticated using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Collector pages gain a Limited Editions tab, to land on or leave off
-- -----------------------------------------------------------------------------
alter table public.profiles
  drop constraint if exists profiles_page_default_tab_check,
  drop constraint if exists profiles_page_hidden_tabs_check;
alter table public.profiles
  add constraint profiles_page_default_tab_check
    check (page_default_tab in ('owned', 'editions', 'sets', 'favorites', 'wishlist', 'offering', 'misprints', 'ideas', 'achievements')),
  add constraint profiles_page_hidden_tabs_check
    check (page_hidden_tabs <@ array['editions', 'sets', 'favorites', 'wishlist', 'offering', 'misprints', 'ideas', 'achievements']::text[]);

-- -----------------------------------------------------------------------------
-- The admin data export (sent when a collector asks for their data) gains
-- their editions and edition wishlist. Otherwise as before.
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
revoke execute on function public.admin_export_collector(uuid) from public, anon;
grant execute on function public.admin_export_collector(uuid) to authenticated;
