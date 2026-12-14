-- eBay sync status for the admin page.
--
-- The ebay-sync function logs each run here (when, how many listings it
-- found and matched, how many ended, and any error), so admins can see the
-- sync is healthy without opening Supabase. Only the function writes runs
-- (with the service role); admins read them through admin_ebay_sync_status.

create table if not exists public.ebay_sync_runs (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null,
  finished_at timestamptz not null default now(),
  listings    integer check (listings >= 0),
  matched     integer check (matched >= 0),
  removed     integer check (removed >= 0),
  error       text check (char_length(error) <= 2000)
);
create index if not exists ebay_sync_runs_started_idx on public.ebay_sync_runs (started_at desc);

alter table public.ebay_sync_runs enable row level security;
revoke all on public.ebay_sync_runs from anon, authenticated;

-- The last runs, plus what's in the listings table now.
create or replace function public.admin_ebay_sync_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'runs', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.started_at desc)
      from (select id, started_at, finished_at, listings, matched, removed, error
            from public.ebay_sync_runs order by started_at desc limit 20) r
    ), '[]'::jsonb),
    'listings', (select count(*) from public.ebay_listings),
    'matched', (select count(*) from public.ebay_listings where matched_by is not null),
    'last_seen_at', (select max(last_seen_at) from public.ebay_listings)
  );
end;
$$;
revoke execute on function public.admin_ebay_sync_status() from public, anon;
grant execute on function public.admin_ebay_sync_status() to authenticated;
