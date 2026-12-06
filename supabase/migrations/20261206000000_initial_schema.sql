-- =============================================================================
-- Shardfolio: initial schema
--
-- Catalog:  drop_types, rarities, creators, series, sets, displate_collections,
--           designs, shards, shard_images
-- Users:    profiles, user_shards
-- Views:    shard_catalog (one row per shard with everything the site shows)
--
-- Conventions
--   * Every table has an internal id. User data points at ids, never at item
--     codes, so a code can be corrected without breaking anyone's collection.
--   * Every table has created_at / updated_at (kept current by a trigger).
--   * Catalog rows are not deleted once people collect them: shards referenced
--     by user_shards can't be deleted (FK restrict); use `status` instead.
--   * Row-level security on every table. Catalog: everyone reads, admins write.
--     Collections: owners write; others read only public profiles.
--
-- See docs/decisions.md for the reasoning.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------

create type public.creator_kind as enum ('licensed', 'artist');

-- announced: known but not released yet; released: out; retired: no longer sold
create type public.catalog_status as enum ('announced', 'released', 'retired');

create type public.image_source as enum ('displate_cdn', 'hosted', 'user_photo');

create type public.image_status as enum ('active', 'broken', 'removed');

create type public.user_role as enum ('user', 'admin');


-- -----------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- -----------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- Lookup tables
-- -----------------------------------------------------------------------------

create table public.drop_types (
  id          smallint generated always as identity primary key,
  name        text not null unique,                 -- Secret Drop
  code        text not null unique                  -- SD (last part of item codes)
              check (code ~ '^[A-Z0-9]+$'),
  description text,
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.rarities (
  id          smallint generated always as identity primary key,
  name        text not null unique,                 -- Ultra-Rare
  code        text not null unique                  -- U (letter in item codes)
              check (code ~ '^[A-Z]$'),
  finish      text,                                 -- textured + holo + gold
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);


-- -----------------------------------------------------------------------------
-- Catalog
-- -----------------------------------------------------------------------------

-- Who a set belongs to: a licensed brand (Cyberpunk 2077, Halo...) or, for
-- artist-based lines, an artist. Also used to credit the artist of a design.
create table public.creators (
  id           bigint generated always as identity primary key,
  name         text not null unique,
  code         text not null unique               -- CP, HALO, LOTR...
               check (code ~ '^[A-Z0-9]+$'),
  kind         public.creator_kind not null default 'licensed',
  displate_url text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- A release: Series 001, Neo Futures Collection, The Chaos Tarot Drop...
-- A Secret Drop series spans many creators; a Limited Drop is usually one.
create table public.series (
  id           bigint generated always as identity primary key,
  drop_type_id smallint not null references public.drop_types (id),
  name         text not null,
  code         text not null                      -- S01, NF, CTD...
               check (code ~ '^[A-Z0-9]+$'),
  release_date date,
  status       public.catalog_status not null default 'released',
  store_price  numeric(8, 2) check (store_price >= 0),   -- USD, per pack/box
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (drop_type_id, code),
  unique (drop_type_id, name)
);

-- The unit people complete. Usually one per series x creator, but not always:
-- Warhammer Series 001 holds two sets (Space Marine 2, 40K Emblems).
create table public.sets (
  id               bigint generated always as identity primary key,
  series_id        bigint not null references public.series (id),
  creator_id       bigint not null references public.creators (id),
  name             text not null,
  slug             text not null unique           -- used in page URLs
                   check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  store_price_note text,                          -- e.g. "$79-$249 a set"
  status           public.catalog_status not null default 'released',
  sort_order       smallint not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (series_id, creator_id, name)
);

-- Displate's own collection pages ("Batman Circus", "Skyrim Dragons"...).
create table public.displate_collections (
  id         bigint generated always as identity primary key,
  name       text not null,
  url        text not null unique,
  creator_id bigint references public.creators (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- An artwork within a set. Secret Drop designs come in one rarity each;
-- Limited Drop designs come in several finishes (one shard per finish).
create table public.designs (
  id                     bigint generated always as identity primary key,
  set_id                 bigint not null references public.sets (id),
  design_no              smallint not null check (design_no > 0),
  name                   text not null,           -- exactly as Displate writes it
  display_name           text,                    -- optional cleaned-up name
  artist_id              bigint references public.creators (id),
  displate_art_url       text,
  displate_collection_id bigint references public.displate_collections (id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (set_id, design_no)
);

-- A design in one rarity: the thing people collect.
create table public.shards (
  id         bigint generated always as identity primary key,
  design_id  bigint not null references public.designs (id),
  rarity_id  smallint not null references public.rarities (id),
  item_code  text not null unique                 -- CP-NF-U1-SD
             check (item_code ~ '^[A-Z0-9]+(-[A-Z0-9]+)+$'),
  variant_no smallint not null check (variant_no > 0),  -- the 1 in U1
  in_stock   boolean not null default false,
  status     public.catalog_status not null default 'released',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (design_id, rarity_id)
);

-- Images for a shard. v1 only links Displate's CDN (source = displate_cdn).
-- Displate's CDN resizes on request (/artwork/<W>x<H>/...), so the site picks
-- the size it needs from the stored URL.
create table public.shard_images (
  id              bigint generated always as identity primary key,
  shard_id        bigint not null references public.shards (id) on delete cascade,
  source          public.image_source not null,
  url             text,                           -- for displate_cdn
  storage_path    text,                           -- for hosted / user_photo
  credit          text,
  uploaded_by     uuid references auth.users (id) on delete set null,
  is_primary      boolean not null default false,
  status          public.image_status not null default 'active',
  last_checked_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (
    (source = 'displate_cdn' and url is not null)
    or (source in ('hosted', 'user_photo') and storage_path is not null)
  ),
  check (source <> 'user_photo' or uploaded_by is not null)
);

-- At most one primary image per shard.
create unique index shard_images_one_primary
  on public.shard_images (shard_id)
  where is_primary;


-- -----------------------------------------------------------------------------
-- Users
-- -----------------------------------------------------------------------------

-- One per account. Created automatically on sign-up (see handle_new_user);
-- the user picks a username afterwards.
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text unique
               check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text check (char_length(display_name) <= 50),
  avatar_url   text,
  bio          text check (char_length(bio) <= 500),
  is_public    boolean not null default true,
  role         public.user_role not null default 'user',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- What a user has done with a shard. One row per user per shard.
create table public.user_shards (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  shard_id      bigint not null references public.shards (id),  -- restrict
  qty_owned     integer not null default 0 check (qty_owned >= 0),
  qty_for_trade integer not null default 0 check (qty_for_trade >= 0),
  on_wishlist   boolean not null default false,
  hidden        boolean not null default false,
  notes         text check (char_length(notes) <= 1000),
  acquired_at   date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, shard_id),
  check (qty_for_trade <= qty_owned)
);


-- -----------------------------------------------------------------------------
-- Indexes on foreign keys (Postgres doesn't add these automatically)
-- -----------------------------------------------------------------------------

create index series_drop_type_id_idx              on public.series (drop_type_id);
create index sets_series_id_idx                   on public.sets (series_id);
create index sets_creator_id_idx                  on public.sets (creator_id);
create index displate_collections_creator_id_idx  on public.displate_collections (creator_id);
create index designs_artist_id_idx                on public.designs (artist_id);
create index designs_displate_collection_id_idx   on public.designs (displate_collection_id);
create index shards_rarity_id_idx                 on public.shards (rarity_id);
create index shard_images_uploaded_by_idx         on public.shard_images (uploaded_by);
create index user_shards_shard_id_idx             on public.user_shards (shard_id);
create index shard_images_shard_id_idx            on public.shard_images (shard_id);
-- designs.set_id and shards.design_id are covered by the unique constraints
-- that start with those columns.


-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------

create trigger set_updated_at before update on public.drop_types           for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.rarities             for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.creators             for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.series               for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.sets                 for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.displate_collections for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.designs              for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.shards               for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.shard_images         for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.profiles             for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.user_shards          for each row execute function public.set_updated_at();


-- -----------------------------------------------------------------------------
-- Integrity rules a plain constraint can't express
-- -----------------------------------------------------------------------------

-- A design's artist credit must point at a creator of kind 'artist'.
create function public.check_design_artist()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.artist_id is not null and not exists (
    select 1 from public.creators c
    where c.id = new.artist_id and c.kind = 'artist'
  ) then
    raise exception 'designs.artist_id must reference a creator of kind ''artist''';
  end if;
  return new;
end;
$$;

create trigger check_design_artist
  before insert or update of artist_id on public.designs
  for each row execute function public.check_design_artist();


-- -----------------------------------------------------------------------------
-- Profiles: create one on sign-up
-- -----------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- -----------------------------------------------------------------------------
-- Admin check used by the security policies
-- -----------------------------------------------------------------------------

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;


-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------

alter table public.drop_types           enable row level security;
alter table public.rarities             enable row level security;
alter table public.creators             enable row level security;
alter table public.series               enable row level security;
alter table public.sets                 enable row level security;
alter table public.displate_collections enable row level security;
alter table public.designs              enable row level security;
alter table public.shards               enable row level security;
alter table public.shard_images         enable row level security;
alter table public.profiles             enable row level security;
alter table public.user_shards          enable row level security;

-- Catalog: anyone (signed in or not) can read; only admins can change.
do $$
declare
  t text;
begin
  foreach t in array array[
    'drop_types', 'rarities', 'creators', 'series', 'sets',
    'displate_collections', 'designs', 'shards'
  ] loop
    execute format(
      'create policy "Catalog is readable by everyone" on public.%I
         for select to anon, authenticated using (true)', t);
    execute format(
      'create policy "Admins can add catalog rows" on public.%I
         for insert to authenticated with check ((select public.is_admin()))', t);
    execute format(
      'create policy "Admins can edit catalog rows" on public.%I
         for update to authenticated
         using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format(
      'create policy "Admins can delete catalog rows" on public.%I
         for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
end;
$$;

-- Images: everyone sees images that haven't been removed; admins see and
-- manage all. (User photo uploads get their own policies when that ships.)
create policy "Images are readable by everyone" on public.shard_images
  for select to anon, authenticated
  using (status <> 'removed' or (select public.is_admin()));
create policy "Admins can add images" on public.shard_images
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can edit images" on public.shard_images
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete images" on public.shard_images
  for delete to authenticated using ((select public.is_admin()));

-- Profiles: public profiles are visible to everyone; you always see your own.
create policy "Public profiles are readable" on public.profiles
  for select to anon, authenticated
  using (is_public or id = (select auth.uid()) or (select public.is_admin()));
create policy "Users can edit their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- No insert policy: profiles are created by handle_new_user.
-- No delete policy: deleting the auth account removes the profile.

-- Users may only change these profile columns. In particular not `role`,
-- so nobody can make themselves an admin.
revoke update on public.profiles from anon, authenticated;
grant update (username, display_name, avatar_url, bio, is_public)
  on public.profiles to authenticated;

-- Collections: you manage your own; others see it only if your profile is public.
create policy "Collections follow profile visibility" on public.user_shards
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.profiles p
      where p.id = user_shards.user_id and p.is_public
    )
  );
create policy "Users can add to their own collection" on public.user_shards
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can edit their own collection" on public.user_shards
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users can remove from their own collection" on public.user_shards
  for delete to authenticated using (user_id = (select auth.uid()));


-- -----------------------------------------------------------------------------
-- Grants (RLS above decides which rows; these decide which operations)
-- -----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select on
  public.drop_types, public.rarities, public.creators, public.series,
  public.sets, public.displate_collections, public.designs, public.shards,
  public.shard_images, public.profiles, public.user_shards
  to anon, authenticated;

grant insert, update, delete on
  public.drop_types, public.rarities, public.creators, public.series,
  public.sets, public.displate_collections, public.designs, public.shards,
  public.shard_images
  to authenticated;

grant insert, update, delete on public.user_shards to authenticated;

grant execute on function public.is_admin() to anon, authenticated;


-- -----------------------------------------------------------------------------
-- View: one row per shard with everything a catalog page shows
-- -----------------------------------------------------------------------------

create view public.shard_catalog
with (security_invoker = true)        -- respect the caller's RLS
as
select
  sh.id                                  as shard_id,
  sh.item_code,
  sh.variant_no,
  sh.in_stock,
  sh.status                              as shard_status,
  r.name                                 as rarity,
  r.code                                 as rarity_code,
  r.finish,
  r.sort_order                           as rarity_sort,
  d.id                                   as design_id,
  d.design_no,
  d.name                                 as design_name,
  coalesce(d.display_name, d.name)       as display_name,
  d.displate_art_url,
  dc.name                                as displate_collection,
  dc.url                                 as displate_collection_url,
  a.name                                 as artist,
  st.id                                  as set_id,
  st.name                                as set_name,
  st.slug                                as set_slug,
  st.sort_order                          as set_sort,
  se.id                                  as series_id,
  se.name                                as series_name,
  se.code                                as series_code,
  se.release_date,
  se.status                              as series_status,
  dt.name                                as drop_type,
  dt.code                                as drop_type_code,
  c.id                                   as creator_id,
  c.name                                 as creator,
  c.code                                 as creator_code,
  c.kind                                 as creator_kind,
  img.url                                as image_url,
  img.status                             as image_status
from public.shards sh
join public.rarities r              on r.id  = sh.rarity_id
join public.designs d               on d.id  = sh.design_id
join public.sets st                 on st.id = d.set_id
join public.series se               on se.id = st.series_id
join public.drop_types dt           on dt.id = se.drop_type_id
join public.creators c              on c.id  = st.creator_id
left join public.creators a         on a.id  = d.artist_id
left join public.displate_collections dc on dc.id = d.displate_collection_id
left join public.shard_images img   on img.shard_id = sh.id and img.is_primary;

grant select on public.shard_catalog to anon, authenticated;


-- -----------------------------------------------------------------------------
-- Seed: fixed lookup values
-- -----------------------------------------------------------------------------

insert into public.drop_types (name, code, sort_order) values
  ('Secret Drop',     'SD', 1),
  ('Limited Drop',    'LD', 2),
  ('Event Exclusive', 'EE', 3);

insert into public.rarities (name, code, finish, sort_order) values
  ('Common',     'C', '3D textured',                 1),
  ('Rare',       'R', 'textured + holo',             2),
  ('Ultra-Rare', 'U', 'textured + holo + gold',      3);
