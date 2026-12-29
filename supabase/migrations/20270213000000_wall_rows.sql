-- Rows on the wall, as public as the rest of it and in the data export like
-- every profile column.
--
--   wall_gap    how far apart plates hang in a row, in centimetres (null = the
--               standard gap)
--   wall_lines  which plates are on which line, in order, with a 0 between
--               lines (null = arranged for them). The site skips any that
--               aren't up, and finds a place for any it doesn't list.
--
-- Run in the Supabase SQL Editor after the earlier migrations; running it
-- again does no harm. Run it before the site update: until then the site
-- shows walls but can't arrange them.

alter table public.profiles
  add column if not exists wall_gap smallint check (wall_gap between 0 and 40),
  add column if not exists wall_lines bigint[]
    check (array_ndims(wall_lines) = 1 and cardinality(wall_lines) between 1 and 47
           and array_position(wall_lines, null) is null and 0 <= all (wall_lines));

grant update (wall_gap, wall_lines) on public.profiles to authenticated;
