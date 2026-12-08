-- =============================================================================
-- Artist Drop
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- Shard sets by independent Displate artists (creators of kind 'artist'),
-- listed after Event Exclusives. Item codes end in -AD.
insert into public.drop_types (name, code, sort_order, description)
values ('Artist Drop', 'AD', 4, 'Shard sets by independent Displate artists.')
on conflict (code) do nothing;
