-- Runs edition-sync every hour (new editions first, then current drops once a
-- day). Not a migration: run it once in the Supabase SQL Editor after
-- deploying the function. pg_cron and pg_net are already on (ebay-sync).
--
-- 1. Make the shared secret and keep it in Vault. Then read it back and add
--    it under Edge Functions > Secrets as EDITION_SYNC_SECRET:
--
--      select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'edition_sync_secret');
--      select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_secret';
--
-- 2. Store the function's address (Edge Functions > edition-sync shows it):
--
--      select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/edition-sync', 'edition_sync_url');
--
-- 3. Run the rest of this file.

select cron.schedule(
  'edition-sync',
  '11 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- To run it once now rather than wait for the schedule:
--
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_url'),
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'edition_sync_secret')),
--     body := '{}'::jsonb, timeout_milliseconds := 120000);
--
-- To stop it:  select cron.unschedule('edition-sync');
