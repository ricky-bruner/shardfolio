-- Limited Drops mostly sell as whole sets in one finish ("Chaos Tarot Rare
-- set"), so a listing can also match a set (and the finish, if the title
-- says), and shows on every shard of that set and finish.
-- Safe to run again.
alter table public.ebay_listings
  add column if not exists set_id bigint references public.sets (id) on delete set null,
  add column if not exists set_rarity text check (set_rarity in ('C', 'R', 'U'));

alter table public.ebay_listings drop constraint if exists ebay_listings_matched_by_check;
alter table public.ebay_listings drop constraint if exists ebay_listings_check;
alter table public.ebay_listings drop constraint if exists ebay_listings_match_shape;
alter table public.ebay_listings
  add constraint ebay_listings_matched_by_check check (matched_by in ('code', 'name', 'set')),
  add constraint ebay_listings_match_shape check (
    case matched_by
      when 'set' then shard_id is null and set_id is not null
      else (shard_id is null) = (matched_by is null) and set_id is null and set_rarity is null
    end
  );

create index if not exists ebay_listings_set on public.ebay_listings (set_id) where set_id is not null;

-- Listings from eBay UK, Germany, France, Italy and Spain too: they link to
-- their own site and keep their own price, with a US dollar figure beside it
-- (at the day's exchange rate) so everything sorts together.
alter table public.ebay_listings drop constraint if exists ebay_listings_url_check;
alter table public.ebay_listings
  add constraint ebay_listings_url_check
    check (url ~ '^https://www\.ebay\.(com|co\.uk|de|fr|it|es)/itm/[0-9]+$'),
  add column if not exists price_usd numeric(10, 2) check (price_usd >= 0),
  add column if not exists shipping_usd numeric(10, 2) check (shipping_usd >= 0);

update public.ebay_listings set price_usd = price, shipping_usd = shipping
where currency = 'USD' and price_usd is null;
