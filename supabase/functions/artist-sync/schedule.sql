-- Runs artist-sync every hour; most runs find nothing to do (the list of
-- verified artists is read once a week). Not a migration: run it once in the
-- Supabase SQL Editor after deploying the function. It uses the secret and
-- address already stored for edition-sync, so there's nothing to fill in.

select cron.schedule(
  'artist-sync',
  '41 * * * *',
  $$
  select net.http_post(
    url := replace((select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_url'),
                   'edition-sync', 'artist-sync'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- To run it once now rather than wait for the schedule (the first fill takes
-- about four runs, two minutes each; let one finish before the next):
--
--   select net.http_post(
--     url := replace((select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_url'),
--                    'edition-sync', 'artist-sync'),
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_secret')),
--     body := '{}'::jsonb, timeout_milliseconds := 120000);
--
-- To stop it:  select cron.unschedule('artist-sync');
