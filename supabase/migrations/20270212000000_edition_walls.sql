-- The wall: how a collector shows off their Limited Editions, at the top of
-- that side of their collection and of that tab on their page.
--
--   wall_picks       up to 24 editions, in order, the centerpiece first
--                    (null = their rarest). The site skips any they no longer own.
--   wall_style       how they hang (null = gallery)
--   wall_room        the wall behind them (null = plaster)
--   wall_nameplates  a label under each. It shows a copy's number only when
--                    its owner shows it: visitors read collector_editions.
--   wall_spots       where each hangs in a gallery (null = arranged for them):
--                    the wall's width and height, then an edition, x, y and
--                    size for each, in millimetres and percent. Numbers only,
--                    so nothing else can be kept there; the site brings any
--                    odd ones back onto the wall.
--
-- As with page_background, only the shape of the names is checked, and the
-- site shows ones it doesn't know as the standard. These are as public as the
-- profile. The data export already includes every profile column.
--
-- Run in the Supabase SQL Editor after the earlier migrations; running it
-- again does no harm. The site works the same before and after, so it can run ahead of the site update.

alter table public.profiles
  add column if not exists wall_picks bigint[],
  add column if not exists wall_style text check (wall_style ~ '^[a-z]{2,20}$'),
  add column if not exists wall_room text check (wall_room ~ '^[a-z]{2,20}$'),
  add column if not exists wall_nameplates boolean not null default true,
  add column if not exists wall_spots bigint[];

-- Replaced each time, so running this again brings an older limit up to date.
alter table public.profiles drop constraint if exists profiles_wall_picks_check;
alter table public.profiles add constraint profiles_wall_picks_check
  check (array_ndims(wall_picks) = 1 and cardinality(wall_picks) between 1 and 24
         and array_position(wall_picks, null) is null);

alter table public.profiles drop constraint if exists profiles_wall_spots_check;
alter table public.profiles add constraint profiles_wall_spots_check
  check (array_ndims(wall_spots) = 1 and cardinality(wall_spots) between 6 and 98
         and cardinality(wall_spots) % 4 = 2
         and array_position(wall_spots, null) is null and 0 <= all (wall_spots));

grant update (wall_picks, wall_style, wall_room, wall_nameplates, wall_spots) on public.profiles to authenticated;
