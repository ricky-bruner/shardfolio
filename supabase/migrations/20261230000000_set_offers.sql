-- =============================================================================
-- Set offers: a whole set (or one finish of a Limited Drop) offered together
-- =============================================================================
--
-- Shard offers price copies one at a time. A set offer says "I'll trade or
-- sell this complete set as a bundle, at about this price". As with shard
-- offers, Shardfolio only shows who has what; deals happen off the site.
--
-- A set offer covers every released shard in the set, or with rarity_id only
-- that rarity's shards (a Limited Drop's full Common set, say). The collector
-- must own `quantity` copies of each when they offer it, and the public view
-- drops the offer while they don't.

create table public.set_offers (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid()
              references public.profiles (id) on delete cascade,
  set_id      bigint not null references public.sets (id),  -- restrict
  rarity_id   smallint references public.rarities (id),     -- null: every rarity
  offer       text not null check (offer in ('trade', 'sale', 'either')),
  quantity    smallint not null default 1 check (quantity between 1 and 20),
  price       numeric(8, 2)
              check (price is null or (price > 0 and price < 100000)),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint set_offers_price_for_sale check (price is null or offer in ('sale', 'either')),
  constraint set_offers_one_per_set unique nulls not distinct (user_id, set_id, rarity_id)
);

create index set_offers_set_id_idx on public.set_offers (set_id);
create index set_offers_rarity_id_idx on public.set_offers (rarity_id);

create trigger set_updated_at before update on public.set_offers
  for each row execute function public.set_updated_at();

-- The released shards a set offer covers.
create function public.set_offer_shards(p_set_id bigint, p_rarity_id smallint)
returns table (shard_id bigint)
language sql
stable
set search_path = ''
as $$
  select sh.id
  from public.shards sh
  join public.designs d on d.id = sh.design_id
  join public.sets st on st.id = d.set_id
  join public.series se on se.id = st.series_id
  where d.set_id = p_set_id
    and (p_rarity_id is null or sh.rarity_id = p_rarity_id)
    and sh.status not in ('teased', 'announced')
    and se.status not in ('teased', 'announced');
$$;

-- True when the collector owns `quantity` copies of every shard it covers.
create function public.set_offer_complete(
  p_user_id uuid, p_set_id bigint, p_rarity_id smallint, p_quantity integer
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.set_offer_shards(p_set_id, p_rarity_id))
     and not exists (
       select 1
       from public.set_offer_shards(p_set_id, p_rarity_id) s
       where not exists (
         select 1 from public.user_shards us
         where us.user_id = p_user_id
           and us.shard_id = s.shard_id
           and us.qty_owned >= p_quantity
       )
     );
$$;

grant execute on function public.set_offer_shards(bigint, smallint) to anon, authenticated;
grant execute on function public.set_offer_complete(uuid, bigint, smallint, integer) to anon, authenticated;

-- Offering a set you don't own in full (enough times) is refused.
create function public.check_set_offer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.set_offer_complete(new.user_id, new.set_id, new.rarity_id, new.quantity) then
    raise exception 'You need % of every shard in that set to offer it.',
      case when new.quantity = 1 then 'a copy' else new.quantity || ' copies' end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.check_set_offer() from public, anon, authenticated;

create trigger check_set_offer before insert or update on public.set_offers
  for each row execute function public.check_set_offer();

alter table public.set_offers enable row level security;

-- Like collections: yours, or anyone's whose profile is public.
create policy "Set offers follow profile visibility" on public.set_offers
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.profiles p
      where p.id = set_offers.user_id and p.is_public
    )
  );
create policy "Users can offer their own sets" on public.set_offers
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can edit their own set offers" on public.set_offers
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users can withdraw their own set offers" on public.set_offers
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.set_offers from anon, authenticated;
grant select on public.set_offers to anon, authenticated;
grant insert (set_id, rarity_id, offer, quantity, price) on public.set_offers to authenticated;
grant update (offer, quantity, price) on public.set_offers to authenticated;
grant delete on public.set_offers to authenticated;

-- Set offers on the Marketplace: public collectors only, and only while they
-- still own the set in full. Runs with the caller's rights.
create view public.set_offers_public
with (security_invoker = true)
as
select
  o.id,
  o.set_id,
  st.slug as set_slug,
  r.code as rarity_code,
  p.username,
  p.display_name,
  p.avatar_url,
  p.ships_from,
  o.offer,
  o.quantity,
  o.price,
  o.updated_at,
  coalesce(o.user_id = (select auth.uid()), false) as is_mine
from public.set_offers o
join public.sets st on st.id = o.set_id
left join public.rarities r on r.id = o.rarity_id
join public.profiles p on p.id = o.user_id
where p.is_public
  and p.username is not null
  and public.set_offer_complete(o.user_id, o.set_id, o.rarity_id, o.quantity);

revoke all on public.set_offers_public from anon, authenticated;
grant select on public.set_offers_public to anon, authenticated;
