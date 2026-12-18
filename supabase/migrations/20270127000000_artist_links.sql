-- =============================================================================
-- Displate artist links: collectors who are also Displate artists
-- =============================================================================
--
-- A collector can link their Displate artist page (displate.com/artist/<nick>)
-- from their account settings. An admin reviews each link before it shows:
-- once approved, the collector's page links to their Displate shop, and
-- backing plates made from their designs credit them on Shardfolio too.
-- Changing the link (or saving a turned-down one again) sends it back for
-- review. Only one collector can hold
-- an approved link to the same artist.

create table public.artist_links (
  user_id     uuid primary key default auth.uid()
              references public.profiles (id) on delete cascade,
  artist_nick text not null check (artist_nick ~ '^[A-Za-z0-9_.-]{1,60}$'),
  status      text not null default 'pending'
              check (status in ('pending', 'approved', 'rejected')),
  -- Why a link wasn't approved, shown to its owner.
  review_note text check (char_length(review_note) <= 300),
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index artist_links_one_approved
  on public.artist_links (lower(artist_nick)) where status = 'approved';
create index artist_links_nick on public.artist_links (lower(artist_nick));

create trigger set_updated_at before update on public.artist_links
  for each row execute function public.set_updated_at();

-- New links, and changed ones, wait for review. Needs a username, since an
-- approved link shows on your collector page.
create or replace function public.check_artist_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select username from public.profiles where id = new.user_id) is null then
      raise exception 'Pick a username before linking your artist page';
    end if;
  end if;
  -- Saving a turned-down link again (as its owner) asks for another look.
  if tg_op = 'INSERT'
     or new.artist_nick is distinct from old.artist_nick
     or (old.status = 'rejected' and new.status = 'rejected' and new.user_id = auth.uid()) then
    new.status := 'pending';
    new.review_note := null;
    new.reviewed_at := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.check_artist_link() from public, anon, authenticated;
create trigger check_artist_link before insert or update on public.artist_links
  for each row execute function public.check_artist_link();

alter table public.artist_links enable row level security;

-- Approved links are public (unless the collector is suspended); you always
-- see your own, whatever its state; admins see them all.
create policy "Approved artist links are public" on public.artist_links
  for select to anon, authenticated
  using (
    (status = 'approved' and not public.is_suspended(user_id))
    or user_id = (select auth.uid())
    or (select public.is_admin())
  );
create policy "Users can add their own artist link" on public.artist_links
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can change their own artist link" on public.artist_links
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users can remove their own artist link" on public.artist_links
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.artist_links from anon, authenticated;
grant select on public.artist_links to anon, authenticated;
grant insert (artist_nick) on public.artist_links to authenticated;
grant update (artist_nick) on public.artist_links to authenticated;
grant delete on public.artist_links to authenticated;

-- -----------------------------------------------------------------------------
-- Review (admins)
-- -----------------------------------------------------------------------------

-- Every link, waiting ones first, with how many known designs and backing
-- plates carry that artist's name (a quick check that the artist exists).
create or replace function public.admin_artist_links()
returns table (
  user_id     uuid,
  username    text,
  artist_nick text,
  status      text,
  review_note text,
  created_at  timestamptz,
  updated_at  timestamptz,
  designs     int,
  plates      int,
  taken_by    text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    l.user_id,
    p.username,
    l.artist_nick,
    l.status,
    l.review_note,
    l.created_at,
    l.updated_at,
    (select count(*) from public.design_refs d
      where lower(d.artist_nick) = lower(l.artist_nick))::int,
    (select count(*) from public.backing_plates b
      join public.design_refs d on d.id = b.design_ref_id
      where lower(d.artist_nick) = lower(l.artist_nick))::int,
    -- Another collector already approved for this artist.
    (select op.username from public.artist_links o
      join public.profiles op on op.id = o.user_id
      where o.status = 'approved' and lower(o.artist_nick) = lower(l.artist_nick)
        and o.user_id <> l.user_id
      limit 1)
  from public.artist_links l
  join public.profiles p on p.id = l.user_id
  order by (l.status = 'pending') desc, l.updated_at desc;
end;
$$;
revoke execute on function public.admin_artist_links() from public, anon;
grant execute on function public.admin_artist_links() to authenticated;

-- Approve a link, or turn it down with a note the collector sees.
create or replace function public.admin_review_artist_link(target uuid, approve boolean, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nick text;
begin
  perform public.require_admin();
  if not approve then
    perform public.require_reason(why);
    if char_length(why) > 300 then raise exception 'Keep the note under 300 characters'; end if;
  end if;
  select l.artist_nick into nick from public.artist_links l where l.user_id = target;
  if nick is null then raise exception 'No such artist link'; end if;
  if approve and exists (
    select 1 from public.artist_links o
    where o.status = 'approved' and lower(o.artist_nick) = lower(nick) and o.user_id <> target
  ) then
    raise exception 'Another collector is already approved for this artist';
  end if;
  update public.artist_links
  set status = case when approve then 'approved' else 'rejected' end,
      review_note = case when approve then null else btrim(why) end,
      reviewed_at = now()
  where user_id = target;
  perform public.log_moderation(target, 'note', why,
    jsonb_build_object('kind', 'artist_link', 'artist_nick', nick, 'approved', approve));
end;
$$;
revoke execute on function public.admin_review_artist_link(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_artist_link(uuid, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Credit on backing plates
-- -----------------------------------------------------------------------------

-- The cards view gains the collector approved as the design's artist (new
-- columns go last).
create or replace view public.backing_plate_cards
with (security_invoker = false)
as
select
  b.id,
  b.size,
  b.finish,
  b.orientation,
  b.tags,
  b.note,
  b.hidden,
  b.created_at,
  b.updated_at,
  d.id            as design_ref_id,
  d.displate_id,
  d.name          as design_name,
  d.artist_name,
  d.artist_nick,
  d.image_url,
  d.brand_name,
  p.username      as author_username,
  coalesce(b.author_id = (select auth.uid()), false) as is_mine,
  coalesce((select array_agg(s.set_id order by s.set_id)
            from public.backing_plate_sets s where s.plate_id = b.id), '{}') as set_ids,
  (select count(*) from public.backing_plate_likes l where l.plate_id = b.id)::int as like_count,
  exists (
    select 1 from public.backing_plate_likes l
    where l.plate_id = b.id and l.user_id = (select auth.uid())
  ) as liked_by_me,
  b.layout,
  (select ap.username from public.artist_links al
    join public.profiles ap on ap.id = al.user_id
    where al.status = 'approved' and d.artist_nick is not null
      and lower(al.artist_nick) = lower(d.artist_nick)
      and not public.is_suspended(al.user_id)
    limit 1)      as artist_username
from public.backing_plates b
join public.design_refs d on d.id = b.design_ref_id
join public.profiles p on p.id = b.author_id
where ((not b.hidden and not public.is_suspended(b.author_id))
       or b.author_id = (select auth.uid())
       or (select public.is_admin()))
  and exists (select 1 from public.backing_plate_sets s where s.plate_id = b.id);

revoke all on public.backing_plate_cards from anon, authenticated;
grant select on public.backing_plate_cards to anon, authenticated;
