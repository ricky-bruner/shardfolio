-- =============================================================================
-- Backing plate ideas
-- =============================================================================
--
-- Collectors suggest Displate designs that make good backdrops for shards:
-- a pasted Displate link (looked up into design_refs by the displate-preview
-- function, so the image stays on Displate's CDN), its size, finish and
-- orientation, the sets it suits, up to three style tags and a short note.
-- Others can like and report them; admins hide them.
--
-- Tables:  backing_plates, backing_plate_sets, backing_plate_likes,
--          backing_plate_reports
-- View:    backing_plate_cards (one row per visible plate, with its design,
--          author, sets and likes)
-- RPCs:    save_backing_plate (add or edit a plate with its sets in one go),
--          admin_plate_reports, admin_dismiss_plate_reports, admin_hide_plate

create table if not exists public.backing_plates (
  id             bigint generated always as identity primary key,
  author_id      uuid not null references public.profiles (id) on delete cascade,
  design_ref_id  bigint not null references public.design_refs (id),
  -- Displate's sizes: M 45 x 32 cm, L 67.5 x 48 cm, XL 90 x 64 cm (four M panels).
  size           text not null check (size in ('M', 'L', 'XL')),
  finish         text not null check (finish in ('matte', 'gloss')),
  orientation    text not null check (orientation in ('portrait', 'landscape')),
  tags           text[] not null default '{}' check (
                   cardinality(tags) <= 3
                   and tags <@ array['dark', 'bright', 'colorful', 'minimal',
                                     'pattern', 'scenery', 'abstract', 'retro']::text[]),
  note           text not null default '' check (char_length(note) <= 300),
  -- Set by admins (admin_hide_plate) to take a plate down.
  hidden         boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists backing_plates_author_idx on public.backing_plates (author_id);
create index if not exists backing_plates_design_idx on public.backing_plates (design_ref_id);
create index if not exists backing_plates_created_idx on public.backing_plates (created_at desc) where not hidden;
create trigger set_updated_at before update on public.backing_plates
  for each row execute function public.set_updated_at();

-- The sets a plate suits (one or more).
create table if not exists public.backing_plate_sets (
  plate_id  bigint not null references public.backing_plates (id) on delete cascade,
  set_id    bigint not null references public.sets (id) on delete cascade,
  primary key (plate_id, set_id)
);
create index if not exists backing_plate_sets_set_idx on public.backing_plate_sets (set_id);

create table if not exists public.backing_plate_likes (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  plate_id    bigint not null references public.backing_plates (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, plate_id)
);
create index if not exists backing_plate_likes_plate_idx on public.backing_plate_likes (plate_id);

create table if not exists public.backing_plate_reports (
  id           bigint generated always as identity primary key,
  plate_id     bigint not null references public.backing_plates (id) on delete cascade,
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  reason       text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at   timestamptz not null default now(),
  unique (plate_id, reporter_id)
);

-- -----------------------------------------------------------------------------
-- Checks
-- -----------------------------------------------------------------------------

-- New plates: the author needs a username (it's shown on the plate), and
-- at most 20 new plates a day.
create or replace function public.check_backing_plate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select username from public.profiles where id = new.author_id) is null then
    raise exception 'Pick a username before adding a backing plate';
  end if;
  if (
    select count(*) from public.backing_plates
    where author_id = new.author_id and created_at > now() - interval '1 day'
  ) >= 20 then
    raise exception 'Too many new backing plates today. Try again tomorrow.';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_backing_plate() from public, anon, authenticated;
create trigger check_backing_plate before insert on public.backing_plates
  for each row execute function public.check_backing_plate();

-- The same design can't be suggested twice for the same set (unless the
-- other suggestion was taken down). Sees every plate, whoever added it.
create or replace function public.check_backing_plate_set()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.backing_plate_sets s
    join public.backing_plates p on p.id = s.plate_id
    where s.set_id = new.set_id
      and p.id <> new.plate_id
      and not p.hidden
      and p.design_ref_id = (select design_ref_id from public.backing_plates where id = new.plate_id)
  ) then
    raise exception 'That design is already a backing plate idea for one of these sets';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_backing_plate_set() from public, anon, authenticated;
create trigger check_backing_plate_set before insert on public.backing_plate_sets
  for each row execute function public.check_backing_plate_set();

-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------
alter table public.backing_plates        enable row level security;
alter table public.backing_plate_sets    enable row level security;
alter table public.backing_plate_likes   enable row level security;
alter table public.backing_plate_reports enable row level security;
revoke all on public.backing_plates, public.backing_plate_sets,
              public.backing_plate_likes, public.backing_plate_reports from anon, authenticated;

-- Visible unless hidden or the author is suspended; authors and admins see their own.
create policy "Plates are readable" on public.backing_plates
  for select to anon, authenticated
  using (
    (not hidden and not (select public.is_suspended(author_id)))
    or author_id = (select auth.uid())
    or (select public.is_admin())
  );
create policy "Users can add their own plates" on public.backing_plates
  for insert to authenticated with check (author_id = (select auth.uid()));
create policy "Users can edit their own plates" on public.backing_plates
  for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "Users and admins can delete plates" on public.backing_plates
  for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_admin()));

create policy "Plate sets follow their plate" on public.backing_plate_sets
  for select to anon, authenticated
  using (exists (select 1 from public.backing_plates p where p.id = plate_id));
create policy "Authors can add sets to their plates" on public.backing_plate_sets
  for insert to authenticated
  with check (exists (
    select 1 from public.backing_plates p where p.id = plate_id and p.author_id = (select auth.uid())
  ));
create policy "Authors can remove sets from their plates" on public.backing_plate_sets
  for delete to authenticated
  using (exists (
    select 1 from public.backing_plates p where p.id = plate_id and p.author_id = (select auth.uid())
  ));

-- Who liked what stays private; counts come from backing_plate_cards.
create policy "Users see their own plate likes" on public.backing_plate_likes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can like others' plates" on public.backing_plate_likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.backing_plates p
      where p.id = plate_id and not p.hidden and p.author_id <> (select auth.uid())
    )
  );
create policy "Users can unlike plates" on public.backing_plate_likes
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Users can report others' plates" on public.backing_plate_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and exists (
      select 1 from public.backing_plates p
      where p.id = plate_id and not p.hidden and p.author_id <> (select auth.uid())
    )
  );
create policy "Admins read plate reports" on public.backing_plate_reports
  for select to authenticated using ((select public.is_admin()));

grant select on public.backing_plates, public.backing_plate_sets to anon, authenticated;
-- hidden and author are not user-editable after insert.
grant insert (author_id, design_ref_id, size, finish, orientation, tags, note)
  on public.backing_plates to authenticated;
grant update (size, finish, orientation, tags, note) on public.backing_plates to authenticated;
grant delete on public.backing_plates to authenticated;
grant insert, delete on public.backing_plate_sets to authenticated;
grant select, insert, delete on public.backing_plate_likes to authenticated;
grant insert, select on public.backing_plate_reports to authenticated;

-- -----------------------------------------------------------------------------
-- Add or edit a plate with its sets, in one go
-- -----------------------------------------------------------------------------
-- Runs with the caller's rights, so the policies above still decide what
-- they may change. A plate always has at least one set.
create or replace function public.save_backing_plate(
  plate bigint,
  design bigint,
  plate_size text,
  plate_finish text,
  plate_orientation text,
  plate_tags text[],
  plate_note text,
  set_ids bigint[]
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  pid bigint;
begin
  if set_ids is null or cardinality(set_ids) = 0 then
    raise exception 'Pick at least one set';
  end if;
  if cardinality(set_ids) > 12 then
    raise exception 'Pick at most 12 sets';
  end if;
  if plate is null then
    insert into public.backing_plates (author_id, design_ref_id, size, finish, orientation, tags, note)
    values (auth.uid(), design, plate_size, plate_finish, plate_orientation,
            coalesce(plate_tags, '{}'), coalesce(btrim(plate_note), ''))
    returning id into pid;
  else
    update public.backing_plates
      set size = plate_size, finish = plate_finish, orientation = plate_orientation,
          tags = coalesce(plate_tags, '{}'), note = coalesce(btrim(plate_note), '')
      where id = plate
      returning id into pid;
    if pid is null then raise exception 'No such plate'; end if;
    delete from public.backing_plate_sets where plate_id = pid and not (set_id = any (set_ids));
  end if;
  insert into public.backing_plate_sets (plate_id, set_id)
    select pid, s from unnest(set_ids) as s
    on conflict do nothing;
  return pid;
end;
$$;
revoke execute on function public.save_backing_plate(bigint, bigint, text, text, text, text[], text, bigint[])
  from public, anon;
grant execute on function public.save_backing_plate(bigint, bigint, text, text, text, text[], text, bigint[])
  to authenticated;

-- -----------------------------------------------------------------------------
-- backing_plate_cards: what the gallery, a plate's page and set pages show
-- -----------------------------------------------------------------------------
-- Runs with the view owner's rights so it can show the author's username and
-- like counts; it repeats the plates' visibility rule itself and exposes
-- nothing else from profiles.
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
  ) as liked_by_me
from public.backing_plates b
join public.design_refs d on d.id = b.design_ref_id
join public.profiles p on p.id = b.author_id
where ((not b.hidden and not public.is_suspended(b.author_id))
       or b.author_id = (select auth.uid())
       or (select public.is_admin()))
  and exists (select 1 from public.backing_plate_sets s where s.plate_id = b.id);

revoke all on public.backing_plate_cards from anon, authenticated;
grant select on public.backing_plate_cards to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Moderation
-- -----------------------------------------------------------------------------
create or replace function public.admin_plate_reports()
returns table (
  plate_id bigint,
  design_name text,
  image_url text,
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
  select b.id, d.name, d.image_url, b.hidden, b.author_id, ap.username,
         jsonb_agg(jsonb_build_object('reason', r.reason, 'reporter', rp.username,
                                      'created_at', r.created_at)
                   order by r.created_at desc),
         max(r.created_at)
  from public.backing_plate_reports r
  join public.backing_plates b on b.id = r.plate_id
  join public.design_refs d on d.id = b.design_ref_id
  join public.profiles ap on ap.id = b.author_id
  join public.profiles rp on rp.id = r.reporter_id
  group by b.id, d.name, d.image_url, ap.username
  order by max(r.created_at) desc;
end;
$$;
revoke execute on function public.admin_plate_reports() from public, anon;
grant execute on function public.admin_plate_reports() to authenticated;

-- The plate is fine: clear its reports.
create or replace function public.admin_dismiss_plate_reports(plate bigint, why text)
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
  select b.author_id, jsonb_build_object('kind', 'plate', 'plate_id', b.id, 'design', d.name,
           'reports', (select count(*) from public.backing_plate_reports r where r.plate_id = b.id))
    into author, info
    from public.backing_plates b join public.design_refs d on d.id = b.design_ref_id
    where b.id = plate;
  if author is null then raise exception 'No such plate'; end if;
  delete from public.backing_plate_reports where plate_id = plate;
  perform public.log_moderation(author, 'dismiss_reports', why, info);
end;
$$;
revoke execute on function public.admin_dismiss_plate_reports(bigint, text) from public, anon;
grant execute on function public.admin_dismiss_plate_reports(bigint, text) to authenticated;

-- Take a plate down (clearing its reports), or put it back.
create or replace function public.admin_hide_plate(plate bigint, hide boolean, why text)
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
  perform public.require_reason(why);
  select b.author_id, jsonb_build_object('kind', 'plate', 'plate_id', b.id, 'design', d.name,
           'reports', (select count(*) from public.backing_plate_reports r where r.plate_id = b.id))
    into author, info
    from public.backing_plates b join public.design_refs d on d.id = b.design_ref_id
    where b.id = plate;
  if author is null then raise exception 'No such plate'; end if;
  update public.backing_plates set hidden = hide where id = plate;
  if hide then
    delete from public.backing_plate_reports where plate_id = plate;
    perform public.log_moderation(author, 'remove', why, info);
  else
    perform public.log_moderation(author, 'note', why, info || '{"restored": true}'::jsonb);
  end if;
end;
$$;
revoke execute on function public.admin_hide_plate(bigint, boolean, text) from public, anon;
grant execute on function public.admin_hide_plate(bigint, boolean, text) to authenticated;
