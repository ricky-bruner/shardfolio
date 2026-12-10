-- Live eBay listings, matched to shards.
--
-- Written only by the ebay-sync edge function (service role), which searches
-- eBay's Browse API on a schedule, matches each listing's title to a shard
-- and drops listings that have ended. Everyone can read them.
--
-- Nothing about the seller is stored: no username, feedback or location
-- beyond the country the item ships from. Photos stay on eBay's servers;
-- image_url only links them.

create table public.ebay_listings (
  item_id      text primary key check (item_id ~ '^v1\|[0-9]+\|[0-9]+$'),
  shard_id     bigint references public.shards (id) on delete set null,
  -- How the shard was found: its item code in the title, or its name.
  -- Listings that match no shard, or several (lots), are kept unmatched.
  matched_by   text check (matched_by in ('code', 'name')),
  title        text not null check (length(title) between 1 and 200),
  price        numeric(10, 2) not null check (price >= 0),
  currency     text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  -- Shipping to the US; null when eBay doesn't give a flat cost.
  shipping     numeric(10, 2) check (shipping >= 0),
  auction      boolean not null default false,
  best_offer   boolean not null default false,
  ends_at      timestamptz,
  country      text check (country ~ '^[A-Z]{2}$'),
  url          text not null check (url ~ '^https://www\.ebay\.com/itm/'),
  image_url    text check (image_url ~ '^https://i\.ebayimg\.com/'),
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  check ((shard_id is null) = (matched_by is null))
);

create index ebay_listings_shard on public.ebay_listings (shard_id) where shard_id is not null;

alter table public.ebay_listings enable row level security;
create policy "eBay listings are public" on public.ebay_listings for select using (true);

revoke all on public.ebay_listings from anon, authenticated;
grant select on public.ebay_listings to anon, authenticated;


-- Nicknames sellers use for a design ("Nuka Orange" for Nuka Cola Orange),
-- so the sync job can match those listings. Public; admins edit them.
create table public.design_aliases (
  id         bigint generated always as identity primary key,
  design_id  bigint not null references public.designs (id) on delete cascade,
  alias      text not null check (length(btrim(alias)) between 2 and 80),
  created_at timestamptz not null default now()
);
create unique index design_aliases_unique on public.design_aliases (design_id, lower(alias));

alter table public.design_aliases enable row level security;
create policy "Aliases are readable by everyone" on public.design_aliases
  for select to anon, authenticated using (true);
create policy "Admins can add aliases" on public.design_aliases
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can edit aliases" on public.design_aliases
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete aliases" on public.design_aliases
  for delete to authenticated using ((select public.is_admin()));

revoke all on public.design_aliases from anon, authenticated;
grant select on public.design_aliases to anon, authenticated;
grant insert (design_id, alias), update (alias), delete on public.design_aliases to authenticated;

-- Nicknames seen in real listings. Matches nothing on a database without the
-- catalog loaded.
insert into public.design_aliases (design_id, alias)
select d.id, v.alias
from (values
  ('Nuka Cola Orange', 'Nuka Orange'),
  ('Nuka Cola Cherry', 'Nuka Cherry'),
  ('Queen of Blades'' Green Fury', 'Queen of Blades'),
  ('Reflection Male V', 'Reflection'),
  ('Sonya Blade', 'Sonya'),
  ('Dovahkiin Helmet', 'Dovahkiin Iron Helmet'),
  ('Tychus Findlay''s Fiery Stand', 'Tychus'),
  ('Sniper Class Art', 'Space Marine Sniper')
) as v (name, alias)
join public.designs d on coalesce(d.display_name, d.name) = v.name
on conflict do nothing;
