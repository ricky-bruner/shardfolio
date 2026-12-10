-- A collector selling a shard can link the listing where it's for sale
-- (their own Mercari or eBay listing). Mercari has no API, so this is how
-- Mercari listings reach Shardfolio. Only item pages on those two sites, in a
-- tidy form (the site normalizes pasted links), and only on sale offers.
alter table public.user_shards
  add column listing_url text
    check (listing_url ~ '^https://www\.(mercari\.com/us/item/m[0-9]{6,15}/|ebay\.com/itm/[0-9]{9,15})$'),
  add constraint user_shards_listing_for_sale
    check (listing_url is null or offer in ('sale', 'either'));

-- The offers view gains the link (new columns go last).
create or replace view public.shard_offers
with (security_invoker = true)
as
select
  us.shard_id,
  p.username,
  p.display_name,
  p.avatar_url,
  p.ships_from,
  us.offer,
  us.qty_for_trade as quantity,
  us.asking_price,
  us.updated_at,
  coalesce(us.user_id = (select auth.uid()), false) as is_mine,
  us.listing_url
from public.user_shards us
join public.profiles p on p.id = us.user_id
where us.offer is not null
  and us.qty_owned > 0
  and p.is_public
  and p.username is not null;

revoke all on public.shard_offers from anon, authenticated;
grant select on public.shard_offers to anon, authenticated;
