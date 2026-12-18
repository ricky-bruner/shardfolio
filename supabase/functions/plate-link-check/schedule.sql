-- Runs plate-link-check every hour (each design gets looked at about once a
-- day). Not a migration: run it once in the Supabase SQL Editor after
-- deploying the function. pg_cron and pg_net are already on (ebay-sync).
--
-- 1. Make the shared secret and keep it in Vault. Then read it back and add
--    it under Edge Functions > Secrets as LINK_CHECK_SECRET:
--
--      select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'link_check_secret');
--      select decrypted_secret from vault.decrypted_secrets where name = 'link_check_secret';
--
-- 2. Store the function's address (Edge Functions > plate-link-check shows it):
--
--      select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/plate-link-check', 'link_check_url');
--
-- 3. Run the rest of this file.

select cron.schedule(
  'plate-link-check',
  '41 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'link_check_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'link_check_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- To run it once now rather than wait for the schedule:
--
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'link_check_url'),
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'link_check_secret')),
--     body := '{}'::jsonb, timeout_milliseconds := 120000);
--
-- To stop it:  select cron.unschedule('plate-link-check');
