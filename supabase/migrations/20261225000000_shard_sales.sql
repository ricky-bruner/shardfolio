-- Shard values from sales collectors report.
--
-- Shardfolio doesn't handle sales; collectors tell it what a shard sold for
-- (on eBay, Mercari or privately) and every shard gets a value from the
-- median of its most recent sales. Reports are public without the reporter's
-- name: shard_sales_public shows them and shard_values sums them up.

create table public.shard_sales (
  id          bigint generated always as identity primary key,
  shard_id    bigint not null references public.shards (id),  -- restrict
  -- Deleting your account deletes your reports.
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  -- What the buyer paid for the shard, in US dollars, without shipping.
  price       numeric(8, 2) not null check (price > 0 and price < 100000),
  sold_on     date not null check (sold_on >= date '2024-01-01'),
  venue       text not null check (venue in ('ebay', 'mercari', 'private', 'other')),
  listing_url text check (
    listing_url is null
    or (char_length(listing_url) <= 500 and listing_url ~ '^https://[^\s]+$')
  ),
  -- Set by admins (shard_sale_hidden) to drop a wrong report from values.
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  -- The same click twice, or the same listing reported by two collectors.
  unique (reporter_id, shard_id, sold_on, price)
);
create unique index shard_sales_listing_once on public.shard_sales (shard_id, listing_url)
  where listing_url is not null;
create index shard_sales_by_shard on public.shard_sales (shard_id, sold_on desc);

-- Sales are of released shards, not in the future, and nobody floods the
-- values: at most 30 reports a day each.
create function public.check_shard_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sold_on > current_date + 1 then
    raise exception 'A sale can''t be in the future';
  end if;
  if exists (
    select 1
    from public.shards sh
    join public.designs d on d.id = sh.design_id
    join public.sets st on st.id = d.set_id
    join public.series se on se.id = st.series_id
    where sh.id = new.shard_id
      and (sh.status in ('teased', 'announced') or se.status in ('teased', 'announced'))
  ) then
    raise exception 'That shard isn''t out yet';
  end if;
  if (select count(*) from public.shard_sales
      where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'That''s the most sales you can report in a day';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_shard_sale() from public, anon, authenticated;

create trigger shard_sales_check
  before insert on public.shard_sales
  for each row execute function public.check_shard_sale();

alter table public.shard_sales enable row level security;

create policy "Collectors see their own reports" on public.shard_sales
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));
create policy "Collectors report sales as themselves" on public.shard_sales
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));
create policy "Collectors and admins delete reports" on public.shard_sales
  for delete to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));

revoke all on public.shard_sales from anon, authenticated;
grant select, delete on public.shard_sales to authenticated;
grant insert (shard_id, reporter_id, price, sold_on, venue, listing_url)
  on public.shard_sales to authenticated;

-- Admins take a report out of the values (or put it back).
create function public.shard_sale_hidden(sale bigint, hide boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can hide sales';
  end if;
  update public.shard_sales set hidden = hide where id = sale;
end;
$$;
revoke execute on function public.shard_sale_hidden(bigint, boolean) from public, anon;
grant execute on function public.shard_sale_hidden(bigint, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Reading: every visible report without who made it, and a value per shard.
-- Both run with the owner's rights so they can read every report; they hide
-- the reporter and the hidden ones themselves.
-- -----------------------------------------------------------------------------
create view public.shard_sales_public
with (security_invoker = false)
as
select
  s.id,
  s.shard_id,
  s.price,
  s.sold_on,
  s.venue,
  s.listing_url,
  coalesce(s.reporter_id = (select auth.uid()), false) as is_mine
from public.shard_sales s
where not s.hidden;

-- value: the median of the last five sales, so one odd sale never sets it.
create view public.shard_values
with (security_invoker = false)
as
with ranked as (
  select
    s.shard_id,
    s.price,
    s.sold_on,
    row_number() over (partition by s.shard_id order by s.sold_on desc, s.id desc) as n
  from public.shard_sales s
  where not s.hidden
)
select
  shard_id,
  round((percentile_cont(0.5) within group (order by price) filter (where n <= 5))::numeric, 2) as value,
  count(*)::int as sales,
  min(price) as low,
  max(price) as high,
  max(sold_on) as last_sold_on
from ranked
group by shard_id;

revoke all on public.shard_sales_public, public.shard_values from anon, authenticated;
grant select on public.shard_sales_public, public.shard_values to anon, authenticated;
