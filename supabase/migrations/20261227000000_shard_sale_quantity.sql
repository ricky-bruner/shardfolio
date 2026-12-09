-- How many copies a reported sale was for.
--
-- price stays the price of one copy. A report counts once towards a shard's
-- value (so one big sale can't outweigh everything else), and every copy
-- counts in its number of sales.

alter table public.shard_sales
  add column quantity smallint not null default 1 check (quantity between 1 and 50);

grant insert (quantity) on public.shard_sales to authenticated;

create or replace view public.shard_sales_public
with (security_invoker = false)
as
select
  s.id,
  s.shard_id,
  s.price,
  s.sold_on,
  s.venue,
  s.listing_url,
  coalesce(s.reporter_id = (select auth.uid()), false) as is_mine,
  s.quantity
from public.shard_sales s
where not s.hidden;

-- value: the median of the last five reports. sales: copies sold.
-- reports: how many reports the value rests on.
create or replace view public.shard_values
with (security_invoker = false)
as
with ranked as (
  select
    s.shard_id,
    s.price,
    s.sold_on,
    s.quantity,
    row_number() over (partition by s.shard_id order by s.sold_on desc, s.id desc) as n
  from public.shard_sales s
  where not s.hidden
)
select
  shard_id,
  round((percentile_cont(0.5) within group (order by price) filter (where n <= 5))::numeric, 2) as value,
  sum(quantity)::int as sales,
  min(price) as low,
  max(price) as high,
  max(sold_on) as last_sold_on,
  count(*)::int as reports
from ranked
group by shard_id;

revoke all on public.shard_sales_public, public.shard_values from anon, authenticated;
grant select on public.shard_sales_public, public.shard_values to anon, authenticated;
