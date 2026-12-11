-- =============================================================================
-- Listing helper: what it needs to write a collector's eBay listing
-- =============================================================================
--
-- Per brand: the eBay category its shards belong in and any franchise item
-- specifics (e.g. "Video Game Series": "The Witcher"), set by admins.
-- Per series: the retail price (store_price already exists); Secret Drop
-- boxes are 14.99 at official retail.
-- Per collector: their own wording for the personal parts of a listing,
-- private to them.

alter table public.creators
  add column if not exists ebay_category text check (char_length(ebay_category) <= 200),
  add column if not exists ebay_specifics jsonb not null default '{}'::jsonb
    check (jsonb_typeof(ebay_specifics) = 'object');

update public.series s
set store_price = 14.99
from public.drop_types d
where d.id = s.drop_type_id and d.code = 'SD' and s.store_price is null;

create table if not exists public.listing_defaults (
  user_id      uuid primary key default auth.uid()
               references public.profiles (id) on delete cascade,
  seller_notes text check (char_length(seller_notes) <= 1000),
  condition    text check (char_length(condition) <= 2000),
  shipping     text check (char_length(shipping) <= 2000),
  closing      text check (char_length(closing) <= 2000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists set_updated_at on public.listing_defaults;
create trigger set_updated_at before update on public.listing_defaults
  for each row execute function public.set_updated_at();

alter table public.listing_defaults enable row level security;

drop policy if exists "Collectors read their own listing defaults" on public.listing_defaults;
drop policy if exists "Collectors add their own listing defaults" on public.listing_defaults;
drop policy if exists "Collectors edit their own listing defaults" on public.listing_defaults;
create policy "Collectors read their own listing defaults" on public.listing_defaults
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Collectors add their own listing defaults" on public.listing_defaults
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Collectors edit their own listing defaults" on public.listing_defaults
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.listing_defaults from anon, authenticated;
grant select on public.listing_defaults to authenticated;
grant insert (seller_notes, condition, shipping, closing) on public.listing_defaults to authenticated;
grant update (seller_notes, condition, shipping, closing) on public.listing_defaults to authenticated;
