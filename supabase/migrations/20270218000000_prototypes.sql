-- Prototypes: test pieces from before shards took their final form, like the
-- larger "Textra XS" ones. Kept with misprints: owned on their own, and never
-- counted toward shards or sets.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
alter type public.misprint_kind add value if not exists 'prototype';
