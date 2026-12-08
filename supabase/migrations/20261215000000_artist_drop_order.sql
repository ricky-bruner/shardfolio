-- =============================================================================
-- Artist Drop before Event Exclusive
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- Order: Secret Drop, Limited Drop, Artist Drop, Event Exclusive.
update public.drop_types set sort_order = 3 where code = 'AD';
update public.drop_types set sort_order = 4 where code = 'EE';
