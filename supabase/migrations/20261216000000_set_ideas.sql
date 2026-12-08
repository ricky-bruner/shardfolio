-- =============================================================================
-- Set ideas
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
--
-- Fan-made shard set ideas: a user names a set, picks a drop type (which
-- fixes the shape, e.g. Secret Drop = 3 Commons, 2 Rares, 1 Ultra-Rare) and
-- fills each slot with a catalog shard or a Displate design. Other users can
-- like ("want this") and report them.
--
-- Tables:  design_refs, set_ideas, set_idea_slots, set_idea_likes,
--          set_idea_reports
-- View:    set_idea_cards (one row per visible idea, with author and likes)

-- -----------------------------------------------------------------------------
-- Displate designs pasted into ideas
-- -----------------------------------------------------------------------------
-- A shared cache: each Displate design is looked up once (by the
-- displate-preview edge function, which uses the service role) and reused by
-- every idea. Users can read it but never write it, so nobody can attach an
-- arbitrary image. Images stay on Displate's CDN.
create table public.design_refs (
  id           bigint generated always as identity primary key,
  displate_id  bigint not null unique check (displate_id > 0),
  name         text not null check (char_length(name) between 1 and 200),
  artist_name  text check (char_length(artist_name) <= 120),
  -- From the artist's Displate URL: displate.com/artist/<nick>
  artist_nick  text check (artist_nick ~ '^[A-Za-z0-9_.-]{1,60}$'),
  image_url    text not null check (image_url ~ '^https://cdn\.displate\.com/'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index design_refs_name_idx on public.design_refs (lower(name));
create trigger set_updated_at before update on public.design_refs
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Ideas
-- -----------------------------------------------------------------------------
create type public.set_idea_status as enum ('draft', 'published');

create table public.set_ideas (
  id            bigint generated always as identity primary key,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 80),
  theme         text check (char_length(theme) <= 280),
  drop_type_id  smallint not null references public.drop_types (id),
  status        public.set_idea_status not null default 'draft',
  -- Set by admins (set_idea_hidden) to take an idea down.
  hidden        boolean not null default false,
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index set_ideas_author_id_idx on public.set_ideas (author_id);
create index set_ideas_published_idx on public.set_ideas (published_at desc)
  where status = 'published' and not hidden;
create trigger set_updated_at before update on public.set_ideas
  for each row execute function public.set_updated_at();

-- How many slots an idea of each drop type has.
create function public.idea_slot_count(drop_type_id smallint)
returns smallint
language sql
stable
set search_path = ''
as $$
  select case code when 'EE' then 5 else 6 end::smallint
  from public.drop_types where id = drop_type_id
$$;

-- One artwork per slot: a catalog shard or a pasted Displate design.
-- The slot's rarity comes from its position and the idea's drop type.
create table public.set_idea_slots (
  idea_id        bigint not null references public.set_ideas (id) on delete cascade,
  position       smallint not null check (position between 1 and 6),
  shard_id       bigint references public.shards (id),
  design_ref_id  bigint references public.design_refs (id),
  created_at     timestamptz not null default now(),
  primary key (idea_id, position),
  check (num_nonnulls(shard_id, design_ref_id) = 1),
  unique (idea_id, shard_id),
  unique (idea_id, design_ref_id)
);
create index set_idea_slots_shard_id_idx on public.set_idea_slots (shard_id);
create index set_idea_slots_design_ref_id_idx on public.set_idea_slots (design_ref_id);

create function public.check_idea_slot()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.position > (
    select public.idea_slot_count(i.drop_type_id) from public.set_ideas i where i.id = new.idea_id
  ) then
    raise exception 'This drop type has fewer slots';
  end if;
  return new;
end;
$$;
create trigger check_idea_slot before insert or update on public.set_idea_slots
  for each row execute function public.check_idea_slot();

-- Ideas are checked when published: every slot filled, the author has a
-- username (it's shown on the idea), and no more than 20 new ideas a day.
create function public.check_set_idea()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  filled int;
begin
  if tg_op = 'INSERT' and (
    select count(*) from public.set_ideas
    where author_id = new.author_id and created_at > now() - interval '1 day'
  ) >= 20 then
    raise exception 'Too many new ideas today. Try again tomorrow.';
  end if;

  if new.status = 'published' then
    select count(*) into filled from public.set_idea_slots s
    where s.idea_id = new.id and s.position <= public.idea_slot_count(new.drop_type_id);
    if filled < public.idea_slot_count(new.drop_type_id) then
      raise exception 'Fill every slot before publishing';
    end if;
    if (select username from public.profiles where id = new.author_id) is null then
      raise exception 'Pick a username before publishing';
    end if;
    if tg_op = 'INSERT' or old.status <> 'published' then
      new.published_at := coalesce(new.published_at, now());
    end if;
  end if;
  return new;
end;
$$;
create trigger check_set_idea before insert or update on public.set_ideas
  for each row execute function public.check_set_idea();

-- -----------------------------------------------------------------------------
-- Likes and reports
-- -----------------------------------------------------------------------------
create table public.set_idea_likes (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  idea_id     bigint not null references public.set_ideas (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, idea_id)
);
create index set_idea_likes_idea_id_idx on public.set_idea_likes (idea_id);

create table public.set_idea_reports (
  id           bigint generated always as identity primary key,
  idea_id      bigint not null references public.set_ideas (id) on delete cascade,
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  reason       text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at   timestamptz not null default now(),
  unique (idea_id, reporter_id)
);

-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------
alter table public.design_refs      enable row level security;
alter table public.set_ideas        enable row level security;
alter table public.set_idea_slots   enable row level security;
alter table public.set_idea_likes   enable row level security;
alter table public.set_idea_reports enable row level security;

create policy "Designs are readable by everyone" on public.design_refs
  for select to anon, authenticated using (true);
create policy "Admins can edit designs" on public.design_refs
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Published ideas are public; drafts only their author sees.
create policy "Published ideas are readable" on public.set_ideas
  for select to anon, authenticated
  using (
    (status = 'published' and not hidden)
    or author_id = (select auth.uid())
    or (select public.is_admin())
  );
create policy "Users can add their own ideas" on public.set_ideas
  for insert to authenticated with check (author_id = (select auth.uid()));
create policy "Users can edit their own ideas" on public.set_ideas
  for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "Users and admins can delete ideas" on public.set_ideas
  for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_admin()));

-- Slots follow their idea; they can only change while it is a draft.
create policy "Slots follow their idea" on public.set_idea_slots
  for select to anon, authenticated
  using (exists (select 1 from public.set_ideas i where i.id = idea_id));
create policy "Authors can add slots to drafts" on public.set_idea_slots
  for insert to authenticated
  with check (exists (
    select 1 from public.set_ideas i
    where i.id = idea_id and i.author_id = (select auth.uid()) and i.status = 'draft'
  ));
create policy "Authors can change slots in drafts" on public.set_idea_slots
  for update to authenticated
  using (exists (
    select 1 from public.set_ideas i
    where i.id = idea_id and i.author_id = (select auth.uid()) and i.status = 'draft'
  ))
  with check (exists (
    select 1 from public.set_ideas i
    where i.id = idea_id and i.author_id = (select auth.uid()) and i.status = 'draft'
  ));
create policy "Authors can remove slots from drafts" on public.set_idea_slots
  for delete to authenticated
  using (exists (
    select 1 from public.set_ideas i
    where i.id = idea_id and i.author_id = (select auth.uid()) and i.status = 'draft'
  ));

-- Who liked what stays private; counts come from set_idea_cards.
create policy "Users see their own likes" on public.set_idea_likes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can like published ideas" on public.set_idea_likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.set_ideas i
      where i.id = idea_id and i.status = 'published' and not i.hidden
        and i.author_id <> (select auth.uid())
    )
  );
create policy "Users can unlike" on public.set_idea_likes
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Users can report published ideas" on public.set_idea_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and exists (select 1 from public.set_ideas i where i.id = idea_id and i.status = 'published')
  );
create policy "Admins read reports" on public.set_idea_reports
  for select to authenticated using ((select public.is_admin()));
create policy "Admins clear reports" on public.set_idea_reports
  for delete to authenticated using ((select public.is_admin()));

grant select on public.design_refs, public.set_ideas, public.set_idea_slots to anon, authenticated;
grant update (name, artist_name, artist_nick, image_url) on public.design_refs to authenticated;
-- hidden, status timestamps and author are not user-editable columns
-- (published_at is set by the trigger).
grant insert (author_id, title, theme, drop_type_id, status) on public.set_ideas to authenticated;
grant update (title, theme, drop_type_id, status) on public.set_ideas to authenticated;
grant delete on public.set_ideas to authenticated;
grant insert, update, delete on public.set_idea_slots to authenticated;
grant select, insert, delete on public.set_idea_likes to authenticated;
grant insert, select, delete on public.set_idea_reports to authenticated;

-- Admins take an idea down (or put it back) without being able to edit it.
create function public.set_idea_hidden(idea bigint, hide boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can hide ideas';
  end if;
  update public.set_ideas set hidden = hide where id = idea;
end;
$$;
revoke execute on function public.set_idea_hidden(bigint, boolean) from public, anon;
grant execute on function public.set_idea_hidden(bigint, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- set_idea_cards: what an idea list or page shows
-- -----------------------------------------------------------------------------
-- Runs with the view owner's rights so it can show the author's username and
-- the like count even when the author's profile is private (publishing an
-- idea shows your username, and the builder says so). It repeats the
-- set_ideas visibility rule itself and exposes nothing else from profiles.
create view public.set_idea_cards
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
  ) as liked_by_me
from public.set_ideas i
join public.drop_types dt on dt.id = i.drop_type_id
join public.profiles p on p.id = i.author_id
where (i.status = 'published' and not i.hidden)
   or i.author_id = (select auth.uid())
   or (select public.is_admin());

grant select on public.set_idea_cards to anon, authenticated;
