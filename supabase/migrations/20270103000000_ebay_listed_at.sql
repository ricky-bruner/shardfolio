-- When the listing went up on eBay (eBay's itemCreationDate), so the
-- Marketplace can show the newest listings first. Null until the sync job
-- next sees the listing.
alter table public.ebay_listings add column listed_at timestamptz;
create index ebay_listings_listed on public.ebay_listings (listed_at desc nulls last);
