-- Runs artist-sync every hour; most runs find nothing to do (the list of
-- verified artists is read once a week). Not a migration: run it once in the
-- Supabase SQL Editor after deploying the function. It uses the secret and
-- address already stored for edition-sync, so there's nothing to fill in.

select cron.schedule(
  'artist-sync',
  '41 * * * *',
  -- Skipped while a run started from the admin page is going (20270301000000_run_syncs.sql).
  $$ select public.start_sync('artists') $$
);

-- To run it once now: Admin > Artists > Run now.
-- To stop it:  select cron.unschedule('artist-sync');
