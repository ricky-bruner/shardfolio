-- Starting a sync failed with 'column reference "secret" is ambiguous', from the
-- admin page and the schedules alike: the Vault's view has a column of that name.
-- The function is otherwise as it was in 20270301000000_run_syncs.sql.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

create or replace function public.start_sync(which text, hand boolean default false)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Names in the Vault; artists share the editions' secret and address.
  key_name text := case which when 'ebay' then 'ebay_sync' when 'editions' then 'edition_sync' when 'artists' then 'edition_sync' end;
  address text;
  word text;
  made bigint;
begin
  if key_name is null then raise exception 'No such sync'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sync:' || which, 0));
  perform public.settle_syncs();
  if exists (select 1 from public.sync_starts s where s.job = which
             and coalesce(s.finished_at, s.started_at + interval '150 seconds') > now()) then
    return null;
  end if;
  select v.decrypted_secret into address from vault.decrypted_secrets v where v.name = key_name || '_url';
  select v.decrypted_secret into word from vault.decrypted_secrets v where v.name = key_name || '_secret';
  if address is null or word is null then raise exception 'The % sync isn''t set up in the Vault', which; end if;
  if which = 'artists' then address := replace(address, 'edition-sync', 'artist-sync'); end if;

  delete from public.sync_starts s where s.started_at < now() - interval '30 days';
  insert into public.sync_starts (job, by_hand, started_by, request_id)
  values (which, hand, auth.uid(), net.http_post(
    url := address,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', word),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000))
  returning id into made;
  return made;
end;
$$;

commit;
