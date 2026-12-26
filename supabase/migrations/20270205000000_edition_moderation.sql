-- Admin → Collectors covers Limited Editions: how many copies a collector has,
-- what they offer, and taking an offer down. Otherwise as before.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
create or replace function public.admin_collector(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = target) then
    raise exception 'No such collector';
  end if;

  select jsonb_build_object(
    'profile', jsonb_build_object(
      'id', p.id, 'username', p.username, 'display_name', p.display_name,
      'bio', p.bio, 'avatar_url', p.avatar_url, 'role', p.role,
      'is_public', p.is_public, 'ships_from', p.ships_from,
      'created_at', p.created_at,
      'email', u.email, 'last_sign_in_at', u.last_sign_in_at,
      'suspended_at', s.suspended_at, 'was_public', s.was_public),
    'counts', jsonb_build_object(
      'shards', (select count(*) from public.user_shards us where us.user_id = p.id and us.qty_owned > 0),
      'copies', (select coalesce(sum(us.qty_owned), 0) from public.user_shards us where us.user_id = p.id),
      'editions', (select count(*) from public.user_editions ue where ue.user_id = p.id),
      'misprints', (select count(*) from public.user_misprints m where m.user_id = p.id),
      'reports_made', (select count(*) from public.set_idea_reports r where r.reporter_id = p.id)),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'shard_id', us.shard_id, 'item_code', sh.item_code,
               'name', coalesce(d.display_name, d.name),
               'offer', us.offer, 'copies', us.qty_for_trade,
               'asking_price', us.asking_price, 'listing_url', us.listing_url)
             order by sh.item_code)
      from public.user_shards us
      join public.shards sh on sh.id = us.shard_id
      join public.designs d on d.id = sh.design_id
      where us.user_id = p.id and us.offer is not null), '[]'::jsonb),
    'set_offers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', so.id, 'set', st.name, 'rarity', r.code,
               'offer', so.offer, 'quantity', so.quantity, 'price', so.price)
             order by st.name)
      from public.set_offers so
      join public.sets st on st.id = so.set_id
      left join public.rarities r on r.id = so.rarity_id
      where so.user_id = p.id), '[]'::jsonb),
    -- Never the price paid, and the number only if they show it: admins see
    -- what other collectors see.
    'edition_offers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', ue.id, 'displate_id', ue.displate_id,
               'name', coalesce(e.display_name, e.title),
               'copy_no', case when ue.show_number then ue.copy_no end,
               'offer', ue.offer, 'asking_price', ue.asking_price,
               'listing_url', ue.listing_url)
             order by coalesce(e.display_name, e.title), ue.id)
      from public.user_editions ue
      join public.editions e on e.displate_id = ue.displate_id
      where ue.user_id = p.id and ue.offer is not null), '[]'::jsonb),
    'contacts', (select to_jsonb(pc) - 'user_id' from public.profile_contacts pc where pc.user_id = p.id),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', ss.id, 'item_code', sh.item_code, 'name', coalesce(d.display_name, d.name),
               'price', ss.price, 'quantity', ss.quantity, 'sold_on', ss.sold_on,
               'venue', ss.venue, 'listing_url', ss.listing_url, 'hidden', ss.hidden,
               'created_at', ss.created_at)
             order by ss.created_at desc)
      from public.shard_sales ss
      join public.shards sh on sh.id = ss.shard_id
      join public.designs d on d.id = sh.design_id
      where ss.reporter_id = p.id), '[]'::jsonb),
    'ideas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'title', i.title, 'status', i.status, 'hidden', i.hidden,
               'published_at', i.published_at,
               'reports', (select count(*) from public.set_idea_reports r where r.idea_id = i.id))
             order by i.created_at desc)
      from public.set_ideas i
      where i.author_id = p.id), '[]'::jsonb),
    'log', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'action', a.action, 'reason', a.reason, 'details', a.details,
               'created_at', a.created_at, 'admin', ap.username)
             order by a.created_at desc)
      from public.moderation_actions a
      left join public.profiles ap on ap.id = a.admin_id
      where a.user_id = p.id), '[]'::jsonb)
  )
  into result
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.account_suspensions s on s.user_id = p.id
  where p.id = target;

  return result;
end;
$$;

create or replace function public.admin_remove(target uuid, kind text, item bigint, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  info jsonb;
begin
  perform public.require_moderatable(target);
  perform public.require_reason(why);

  if kind in ('username', 'display_name', 'bio', 'avatar_url') then
    select jsonb_build_object('kind', kind, 'was', to_jsonb(p) -> kind)
      into info from public.profiles p where p.id = target;
    if info -> 'was' = 'null'::jsonb then
      raise exception 'Nothing to clear';
    end if;
    execute format('update public.profiles set %I = null where id = $1', kind) using target;

  elsif kind = 'contacts' then
    select jsonb_build_object('kind', kind, 'was', to_jsonb(pc) - 'user_id' - 'created_at' - 'updated_at')
      into info from public.profile_contacts pc where pc.user_id = target;
    if info is null then raise exception 'No contact handles'; end if;
    delete from public.profile_contacts where user_id = target;

  elsif kind = 'offer' then
    select jsonb_build_object('kind', kind, 'item_code', sh.item_code, 'offer', us.offer,
                              'copies', us.qty_for_trade, 'asking_price', us.asking_price,
                              'listing_url', us.listing_url)
      into info
      from public.user_shards us join public.shards sh on sh.id = us.shard_id
      where us.user_id = target and us.shard_id = item and us.offer is not null;
    if info is null then raise exception 'No such offer'; end if;
    update public.user_shards
      set offer = null, qty_for_trade = 0, asking_price = null, listing_url = null
      where user_id = target and shard_id = item;

  elsif kind = 'set_offer' then
    select jsonb_build_object('kind', kind, 'set', st.name, 'offer', so.offer,
                              'quantity', so.quantity, 'price', so.price)
      into info
      from public.set_offers so join public.sets st on st.id = so.set_id
      where so.id = item and so.user_id = target;
    if info is null then raise exception 'No such set offer'; end if;
    delete from public.set_offers where id = item;

  elsif kind = 'edition_offer' then
    -- Their copy stays; only the offer goes.
    select jsonb_build_object('kind', kind, 'displate_id', ue.displate_id,
                              'edition', coalesce(e.display_name, e.title), 'offer', ue.offer,
                              'asking_price', ue.asking_price, 'listing_url', ue.listing_url)
      into info
      from public.user_editions ue join public.editions e on e.displate_id = ue.displate_id
      where ue.id = item and ue.user_id = target and ue.offer is not null;
    if info is null then raise exception 'No such edition offer'; end if;
    update public.user_editions
      set offer = null, asking_price = null, listing_url = null
      where id = item and user_id = target;

  elsif kind = 'sale' then
    select jsonb_build_object('kind', kind, 'item_code', sh.item_code, 'price', ss.price,
                              'quantity', ss.quantity, 'sold_on', ss.sold_on, 'venue', ss.venue,
                              'listing_url', ss.listing_url)
      into info
      from public.shard_sales ss join public.shards sh on sh.id = ss.shard_id
      where ss.id = item and ss.reporter_id = target;
    if info is null then raise exception 'No such sale report'; end if;
    delete from public.shard_sales where id = item;

  elsif kind = 'idea' then
    select jsonb_build_object('kind', kind, 'idea_id', i.id, 'title', i.title,
                              'reports', (select count(*) from public.set_idea_reports r where r.idea_id = i.id))
      into info from public.set_ideas i where i.id = item and i.author_id = target;
    if info is null then raise exception 'No such idea'; end if;
    update public.set_ideas set hidden = true where id = item;
    delete from public.set_idea_reports where idea_id = item;

  else
    raise exception 'Unknown kind: %', kind;
  end if;

  perform public.log_moderation(target, 'remove', why, info);
end;
$$;
