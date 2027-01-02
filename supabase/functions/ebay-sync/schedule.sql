-- Runs ebay-sync every hour: about 78 eBay calls a run (January 2027), of 5,000 a day. Not a migration: run it once in the
-- Supabase SQL Editor after deploying the function.
--
-- 1. Turn on the pg_cron and pg_net extensions (Database > Extensions).
-- 2. Make the shared secret and keep it in Vault. Then read it back and add it
--    under Edge Functions > Secrets as EBAY_SYNC_SECRET:
--
--      select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ebay_sync_secret');
--      select decrypted_secret from vault.decrypted_secrets where name = 'ebay_sync_secret';
--
-- 3. Store the function's address (Edge Functions > ebay-sync shows it):
--
--      select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/ebay-sync', 'ebay_sync_url');
--
-- 4. Run the rest of this file.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'ebay-sync',
  '17 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'ebay_sync_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ebay_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- To run it once now rather than wait for the schedule:
--
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'ebay_sync_url'),
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ebay_sync_secret')),
--     body := '{}'::jsonb, timeout_milliseconds := 120000);
--
-- To stop it:  select cron.unschedule('ebay-sync');
