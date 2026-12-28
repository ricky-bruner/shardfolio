-- Luminos, event exclusives and one more removed edition.
--
-- A Lumino is Displate's light-up plate (2023 to 2024): numbered and limited,
-- but Displate rarely said how many were made, so theirs is the one tier whose
-- run may be unknown. Event exclusives are Limited Editions sold at a
-- convention instead of online. Safe to run again.

alter table public.editions add column if not exists event text;
alter table public.editions drop constraint if exists editions_event_check;
alter table public.editions add constraint editions_event_check check (char_length(event) between 1 and 80);
comment on column public.editions.event is
  'The convention it was sold at, for one that wasn''t sold online ("an event" when its name isn''t known).';

alter table public.editions drop constraint if exists editions_tier_check;
alter table public.editions add constraint editions_tier_check check (tier in ('standard', 'ultra', 'lumino'));
alter table public.editions alter column run_size drop not null;
alter table public.editions drop constraint if exists editions_run_known_check;
alter table public.editions add constraint editions_run_known_check check (run_size is not null or tier = 'lumino');

-- Displate keeps Lumino pictures in a folder of their own.
alter table public.editions drop constraint if exists editions_image_url_check;
alter table public.editions add constraint editions_image_url_check
  check (image_url ~ '^https://cdn\.displate\.com/static\.displate\.com/[0-9]+x[0-9]+/(limited|lumino)/[A-Za-z0-9_/-]+\.jpg$');
alter table public.editions drop constraint if exists editions_photos_check;
alter table public.editions add constraint editions_photos_check check (
  cardinality(photos) <= 12
  and array_to_string(photos, ' ', '?')
    ~ '^((^| )https://cdn\.displate\.com/static\.displate\.com/[0-9]+x[0-9]+/(limited|lumino)/[A-Za-z0-9_/-]+\.jpg)*$'
);

-- As before, but the ones added below don't count as the sync having run.
create or replace function public.edition_sync_plan()
returns table (fill boolean, discover boolean, rebuild boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    not exists (select 1 from public.editions where not by_hand and not page_gone and event is null) and not exists (select 1 from public.edition_queue),
    not exists (select 1 from public.edition_sync_runs
                where discovered and started_at > now() - interval '23 hours'),
    not exists (select 1 from public.edition_queue where tries < 3)
      and exists (select 1 from public.editions e
                  where greatest(e.created_at, e.changed_at) > coalesce(
                    (select max(finished_at) from public.edition_sync_runs where rebuilt), '-infinity'));
$$;

-- As before, plus the event.
create or replace function public.save_edition(e jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  id bigint := (e ->> 'displate_id')::bigint;
  known boolean;
  pics text[] := case when jsonb_typeof(e -> 'photos') = 'array'
                      then array(select jsonb_array_elements_text(e -> 'photos')) end;
begin
  select exists (select 1 from public.editions x where x.displate_id = id) into known;
  if known and cardinality(pics) = 0 then
    select coalesce(x.photos, '{}') into pics from public.editions x where x.displate_id = id;
  end if;
  insert into public.editions as t
    (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status,
     released_at, ends_at, size_code, long_cm, short_cm, orientation, price_cents, currency, features, image_url, photos,
     event)
  values
    (id, e ->> 'title', e ->> 'tier', e ->> 'maker_name', e ->> 'maker_nick', (e ->> 'licensed')::boolean,
     (e ->> 'run_size')::integer, (e ->> 'amount_left')::integer, e ->> 'status',
     (e ->> 'released_at')::timestamptz, (e ->> 'ends_at')::timestamptz, e ->> 'size_code',
     (e ->> 'long_cm')::numeric, (e ->> 'short_cm')::numeric, e ->> 'orientation',
     (e ->> 'price_cents')::integer, e ->> 'currency',
     array(select jsonb_array_elements_text(coalesce(e -> 'features', '[]'::jsonb))), e ->> 'image_url', pics,
     e ->> 'event')
  on conflict (displate_id) do update set
    title = excluded.title, tier = excluded.tier, maker_name = excluded.maker_name,
    maker_nick = excluded.maker_nick, licensed = excluded.licensed, run_size = excluded.run_size,
    amount_left = excluded.amount_left, status = excluded.status, released_at = excluded.released_at,
    ends_at = excluded.ends_at, size_code = excluded.size_code, long_cm = excluded.long_cm,
    short_cm = excluded.short_cm, orientation = excluded.orientation,
    price_cents = coalesce(t.price_cents, excluded.price_cents),
    currency = case when t.price_cents is null then excluded.currency else t.currency end,
    features = excluded.features, image_url = excluded.image_url, checked_at = now(),
    event = coalesce(t.event, excluded.event),
    page_gone = false,
    changed_at = case when t.page_gone then now() else t.changed_at end,
    photos = coalesce(excluded.photos, t.photos),
    glow_photo = case when t.glow_photo = '' or t.glow_photo = any (coalesce(excluded.photos, t.photos))
                      then t.glow_photo end,
    uv_photo = case when t.uv_photo = '' or t.uv_photo = any (coalesce(excluded.photos, t.photos))
                    then t.uv_photo end;
  delete from public.edition_queue q where q.displate_id = id;
  return case when known then 'updated' else 'added' end;
end;
$$;

-- As before, plus Luminos, which may be saved without a run.
create or replace function public.admin_save_edition(e jsonb, id bigint default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text := btrim(e ->> 'title');
  maker text := btrim(e ->> 'maker_name');
  kind text := e ->> 'tier';
  run integer := (e ->> 'run_size')::integer;
  known_to text := coalesce(e ->> 'released_to', 'day');
  released timestamptz;
  number bigint := (e ->> 'displate_id')::bigint;
begin
  perform public.require_admin();
  if coalesce(name, '') = '' or coalesce(maker, '') = '' then raise exception 'Give its name and who made it'; end if;
  if kind is null or kind not in ('standard', 'ultra', 'lumino') then raise exception 'Say whether it''s an LE, a ULE or a Lumino'; end if;
  if (run is null and kind <> 'lumino') or run not between 1 and 100000 then raise exception 'Give how many were made'; end if;
  if known_to not in ('day', 'month', 'year') then raise exception 'Unknown kind of date'; end if;
  released := date_trunc(known_to, (e ->> 'released')::date::timestamp) at time zone 'Europe/Warsaw';
  if released is null then raise exception 'Give when it was released'; end if;
  if released > now() then raise exception 'Its release date is in the future'; end if;
  if exists (select 1 from public.editions x
             where lower(name) in (lower(x.title), lower(x.display_name)) and lower(x.maker_name) = lower(maker)
               and x.displate_id is distinct from id) then
    raise exception 'There''s already an edition with that name by %', maker;
  end if;

  if id is not null then
    update public.editions x
    set title = name, maker_name = maker, tier = kind, run_size = run,
        licensed = coalesce((e ->> 'licensed')::boolean, false),
        status = case when (e ->> 'sold_out')::boolean then 'sold_out' else 'ended' end,
        released_at = released, released_to = known_to,
        orientation = coalesce(e ->> 'orientation', 'portrait'), image_url = e ->> 'image_url',
        size_code = case when kind = 'ultra' then 'L' else 'M' end,
        long_cm = case when kind = 'ultra' then 67.5 else 45 end,
        short_cm = case when kind = 'ultra' then 48 else 32 end,
        changed_at = now()
    where x.displate_id = id and x.by_hand;
    if not found then raise exception 'Only editions added by hand can be changed'; end if;
    return id;
  end if;

  if number is null then
    perform pg_advisory_xact_lock(hashtext('admin_save_edition'));
    select greatest(max(x.displate_id), 9000000000) + 1 into number from public.editions x;
  elsif number not between 1 and 8999999999 then
    raise exception 'That isn''t a Displate edition number';
  elsif exists (select 1 from public.editions x where x.displate_id = number) then
    raise exception 'That edition is already here';
  end if;
  -- Every Limited Edition so far is Displate's M, and every Ultra its L.
  insert into public.editions
    (displate_id, title, tier, maker_name, licensed, run_size, amount_left, status, released_at, released_to,
     size_code, long_cm, short_cm, orientation, image_url, photos, page_gone, by_hand)
  values
    (number, name, kind, maker, coalesce((e ->> 'licensed')::boolean, false), run, 0,
     case when (e ->> 'sold_out')::boolean then 'sold_out' else 'ended' end, released, known_to,
     case when kind = 'ultra' then 'L' else 'M' end,
     case when kind = 'ultra' then 67.5 else 45 end,
     case when kind = 'ultra' then 48 else 32 end,
     coalesce(e ->> 'orientation', 'portrait'), e ->> 'image_url', '{}', true, true);
  delete from public.edition_queue q where q.displate_id = number;
  return number;
end;
$$;

-- -----------------------------------------------------------------------------
-- The editions
-- -----------------------------------------------------------------------------

-- Sold at Displate's booth. Their pages are still up, so the sync keeps them
-- current like any other; it just didn't know this kind before.
insert into public.editions
  (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status, released_at, ends_at,
   size_code, long_cm, short_cm, orientation, price_cents, currency, event, image_url, features, photos, glow_photo, uv_photo)
select
  id, title, 'standard', maker, nick, true, run, amount, status, released::timestamptz, ends::timestamptz,
  'M', long_cm, short_cm, orientation, price, currency, event,
  'https://cdn.displate.com/static.displate.com/560x784/limited/' || art || '.jpg',
  features, pics,
  -- Displate labels the second photo "Glows in the dark", or "Black light" for Majin Vegeta.
  case when id <> 8132725 then pics[2] end, case when id = 8132725 then pics[2] end
from (values
  (8132725, 'Majin Vegeta', 'Dragon Ball Z', 'dragon-ball-z', 1000, 0, 'sold_out', '2025-07-02T22:00:00.000Z', '2025-07-07T13:34:26.000Z',
   45, 32, 'portrait', 9900, 'USD', 'Anime Expo 2025',
   '2025-06-26/451f9081eb957efd3c29b01f26d487f5_0d84cf3b71c9c12a11cf8e7d87e1f803',
   array['3D-printed Majin Vegeta', '3D-printed Dragon Balls', 'Glow-in-the-dark effect', 'Glitter finish', 'Holographic background', 'Event exclusive!'],
   array['1200x1200 2025-06-25/ad2559883584aa0e48e7e701cb0e789a_99e1e0bd1df86093962095905f321172', '1200x1200 2025-06-25/0ef7f4330cbdd4661ba15649efeb1283_4285ff98acff896422991145f56507c8', '1200x1200 2025-06-25/a334b283fec331e6bdb5a571677b7e57_b6ae63e5e5455fc4a0aaf49243b923ef', '1200x1200 2025-06-25/978364d5f4e8f3b9f9e74a834baa95d0_a401037433eee5f520a5406e1abdfa0e', '600x600 2025-06-25/074d376b86bd3c28cf3b0ba2885e1080_579f4be49594fb21117106a17ac7e632', '600x600 2025-06-25/8c5391088c7d738312c5fa2a887812ae_e8ef5f67febf1ec6ecf0378f4bfd2de4', '600x600 2025-06-25/b8df003c8af8f0a1860f49182c62c15c_ff55dd514cdc40865c8a9f489e54d721', '600x600 2025-06-25/a9cb9ac9cfbb0291ca3de8c94f081cab_4a0d409e8bfb8726b9e15dab197c02b6']),
  (8132817, 'The Legend of Goku', 'Dragon Ball', 'dragon-ball', 1000, 0, 'sold_out', '2025-07-02T22:00:00.000Z', '2025-07-07T13:34:26.000Z',
   45, 32, 'portrait', 9900, 'USD', 'Anime Expo 2025',
   '2025-06-26/6109ef10df2659e05ed9fe88389ca320_9c6791cffc8c3c3c2489fe051cbe0bd5',
   array['3D-printed Son Goku', '3D-printed Dragon Balls', 'UV glitter finish on details', 'Glow-in-the-dark effect', 'Event exclusive!'],
   array['1200x1200 2025-06-26/d928e94431b366a66985325c0b13cf14_3458da007378d2a6ddfc58f6206a4700', '1200x1200 2025-06-26/feea12cbb7623b780183823c29eb3e5d_dcf4c9fdc5c2d6bb4c705317ee5865e2', '1200x1200 2025-06-26/e194e5b1d80901b8e6c042756d950aed_d41a78d12420d47b9d475fdc7f529206', '1200x1200 2025-06-26/19e2e85b3916e6756f0f7beb75ae834b_5716130d0326a27fc92d6c02b02b6e95', '600x600 2025-06-26/ede118533cdbf150527d755607bf7411_8c1fe5994dc0afe809ba1dc4576c8496', '600x600 2025-06-26/2af58df5f8d3cb4fbd746e5a6765ae4c_14f63abbb50fcb5b71b8ed43fb4794c5', '600x600 2025-06-26/52f451f06b77026672495b30021833da_d2c29f4ad3e5fea55c0c7256f0201192', '600x600 2025-06-26/1191baffdf07c417a5598b7e0299e23f_c2a1edac58aff4dd49f242901f459d32']),
  (8132825, 'Flames of Marineford', 'One Piece', 'one-piece', 1000, 0, 'sold_out', '2025-07-02T22:00:00.000Z', '2025-07-07T13:34:26.000Z',
   45, 32, 'landscape', 9900, 'USD', 'Anime Expo 2025',
   '2025-06-26/8cb8a6a4897c7907e9dcb35c140c9ffc_7927d9292f826fd38aaf2fa7bd67d5ae',
   array['3D-printed Ace & Luffy', 'Flames glowing in the dark', 'Glossy details', 'Gold-holographic background', 'Event exclusive!'],
   array['1200x1200 2025-06-26/9ec639241e5709fe3a4bc43ba4fe44bd_6e87af2c22124602c67d728cb192624c', '1200x1200 2025-06-26/d358effa6e75e831410f764606d7f10b_e02f9f18fbf8268a18aec61153d78228', '1200x1200 2025-06-26/448c3413ff6fc2d9c94cfc5497340e30_99049d0aef1c5c619b184351e91176e4', '1200x1200 2025-06-26/8bbaeaadbb0127b28eb1d67361f20ea4_a05b0b17b5da818759d382c371285af2', '600x600 2025-06-26/ee6a1450396a59d58def34579f6d0b47_d90d4fd4c833551328c713eb4f354cc0', '600x600 2025-06-26/d73c3ee018590cd28dd6dd5f67fbbf70_8f2c903bf09e1aa1efb704beec694c68', '600x600 2025-06-26/f7396134337d2a09d69c5a4ef4151c80_16947735e86db56570031b7d1f021695', '600x600 2025-06-26/63f9b1e3e9ce4abdc8b863e1cfdee1f4_1338a4ff26fd73f26362f8f2ffa26a6d']),
  (8132834, 'The Mandalorian', 'Star Wars', 'Star_Wars', 1000, 0, 'sold_out', '2025-07-23T22:00:00.000Z', '2025-07-30T22:00:00.000Z',
   45, 32, 'portrait', 9900, 'USD', 'San Diego Comic-Con 2025',
   '2025-07-14/24c87caf7928fc569e6920c967ef04aa_47f0ec1ce12bfebd501c0080e6a88dec',
   array['3D-printed Mandalorian', '3D-printed Grogu', 'Selective gloss varnish', 'Selective matte varnish', 'Selective metallic paint', 'Glows in the dark'],
   array['1200x1200 2025-07-11/d57419b586a627542c3b93a147ae5abd_651c690ef8c37268661a7f1e4033be33', '1200x1200 2025-07-11/77e215d57de7ba767f0de3b028c368d4_6b04e5c4d5096e9d83e4fc05bed9d899', '1200x1200 2025-07-11/a3bcb0d0a1764e8cde536ac3e9124a0d_cca3c3cf516ee206edd1ff20434bc637', '1200x1200 2025-07-11/a7d4cd6451d87b68a1d9e4dd74ad2ab7_ddc46d2b6bf2c7e704101e7ce47b2c55', '600x600 2025-07-11/c5386246a16ac8f799832f03221e9bf7_f866212671c0206c4a1192de588f6b6d', '600x600 2025-07-11/b113374149ae0b3cd2e9e2773d9737c0_1a4e66c149d1a1432ef615eafcd5c373', '600x600 2025-07-11/5ec4f33fa32f9db666bc1383a47bed20_d770af7434da2423ffc8df610296cdb4', '600x600 2025-07-11/88a03d87b60f56c861558a4e883292b1_00b33bde142b436e9424d8bbd93e6dd2'])
) v (id, title, maker, nick, run, amount, status, released, ends, long_cm, short_cm, orientation, price, currency, event, art, features, photos)
cross join lateral (
  select array(select 'https://cdn.displate.com/static.displate.com/' || replace(p, ' ', '/limited/') || '.jpg'
               from unnest(photos) with ordinality u (p, n) order by n) as pics
) x
on conflict (displate_id) do nothing;

-- Released in December 2026 and taken down before edition-sync first ran. Not
-- by_hand, so the sync keeps looking for its page and fills in the finishes if
-- Displate puts it back.
insert into public.editions
  (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status, released_at,
   size_code, long_cm, short_cm, price_cents, currency, image_url, photos, page_gone)
values
  (10894633, 'Konrad Curze', 'standard', 'Warhammer', null, true, 850, 0, 'ended', '2026-12-14'::timestamp at time zone 'Europe/Warsaw',
   'M', 45, 32, 14900, 'USD',
   'https://cdn.displate.com/static.displate.com/560x784/limited/2026-12-09/704acba2735c892eb352fe067a745ee4_206baed75468717492f5b638b66ad7dc.jpg',
   '{}', true)
on conflict (displate_id) do nothing;

-- The 15 Luminos, from the Internet Archive's copies of Displate's own pages.
-- Runs are only given where the page said how many there were. The first photo
-- has the light on, which the "Lit up" switch shows.
insert into public.editions
  (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status, released_at,
   size_code, long_cm, short_cm, image_url, features, photos, glow_photo, page_gone, by_hand)
select
  id, title, 'lumino', maker, nick, licensed, run, 0, status, released::timestamptz,
  'M', 45, 32,
  'https://cdn.displate.com/static.displate.com/560x784/lumino/' || art || '.jpg',
  features, pics, pics[1], true, true
from (values
  (6355779, 'Seduced by Night City', 'Cyberpunk 2077', 'cyberpunk', true, null::integer, 'sold_out', '2023-04-07T10:00:00Z',
   '2023-04-04/a8bd8763f567a461dd9a8ce008037eef_7eff10571e51d1d4299e9482196e6c78',
   array['It glows with magic OLED light', 'Selective varnish on motorbike', 'Holographic effect on neons', 'Glossy finish'],
   array['1188x1422 2023-04-04/5877c8e6e0b9dd2f326fda1d2eee039a_ae23629506579aebf2a046c73cf447af', '1188x1422 2023-04-04/c76b70cb77c2fcf94e86068d0f85f83f_9ac09b6ca140bbd1b04e3ff0b891a46a', '1188x1422 2023-04-04/9dbce7b39a468dee5c5058fd96971300_7fe88dde244a1de51da65932cbe1cba1', '1188x1422 2023-04-04/5a10e69b89bae492421bf3840f12c302_8aac48404a1dc75680834ea027d2b996', '1188x1422 2023-04-04/75b0865414aa56124fa50cb33732c28c_1fd1d70f36c758b7ae51c15113904550', '1188x1422 2023-04-04/386f31e0e2f7e43417f5334d143617b8_a63e1e86a1790f12b995de75ea1acf3b']),
  (6355789, 'Leaving Earth', 'NASA', 'nasa', true, null::integer, 'sold_out', '2023-04-21T10:00:00Z',
   '2023-04-20/0bdb9a65d592a4b4a0e05a64f187e4ff_567bd45dbf332183a486f439d6f06a26',
   array['Lighting on certain stars', 'Artemis infused with OLEDs', 'Selective gloss on Earth', 'Matte Lumino finish'],
   array['1188x1422 2023-04-19/ee1f3e7b76dac38ee500bbd6d03a0e7f_666afc48d9d514c6bc42c49d60c78e68', '1188x1422 2023-04-19/7202483f48f8262ed8b54c2b1c8e2291_8fd7a1bac8054ce811f5bfed8d965e68', '1188x1422 2023-04-19/d937fd4321c0f6be8e9f86d824d6b5dd_9c9b0af7e80e8769e6d5353a0d287e7a', '1188x1422 2023-04-19/2f5434be5b2b31a16866fc2e9d831801_a627cc97130f6bcda0285a0a1b2f120f', '1188x1422 2023-04-19/c815b6175c7896565bc027fda693e13a_c2ad4d87c3b5987a513e4f3ae1a55025', '1188x1422 2023-04-19/32e595771c78f9136bea618b4cb6c7b2_5e7e21dd2a5470304222ada315f1fe4d']),
  (6355796, 'The Ambush', 'Design Studio', 'design_studio', false, null::integer, 'sold_out', '2023-05-05T10:00:00Z',
   '2023-05-04/c4d6bb96aebd81564b6c7560cddd8fa1_ed0a9d9e696a2c66831456d8b4fc5bd6',
   array['Light on selective neon signs', 'Katana pattern is all lit up', 'Holographic effect on windows', 'Colors shift on viewer’s angle'],
   array['1188x1422 2023-05-02/e1a2bbf66af7bf651eac078d7c2975b4_1b7e313ee33ef3204cd9b3b1f9b9f927', '1188x1422 2023-05-02/0fa70c168fdf618e07ea687ae6f8215b_b8caa2d6d90b643202f7ec76cdf7c91d', '1188x1422 2023-05-02/bf4dfde2326bf88ba7283315c0b9ceec_8b2fc6ce528cf00c9f0fde1727845a25', '1188x1422 2023-05-02/26fadc31939840a943c190c1828b6baa_7f173b7b10ca57b0583d86df364552a1', '1188x1422 2023-05-02/1d67b099a28b198ef152b3c7a1d2d1ba_64465a85ac8eecc084f0eccba3ea8e54', '1188x1422 2023-05-02/002f09af1932107149d7a65f5009b4a6_3266a466e5bd2cddaa6dfc0926e45912']),
  (6355805, 'Cosmic Deer', 'Jonas Jödicke', 'JoJoesArt', false, null::integer, 'sold_out', '2023-05-19T10:00:00Z',
   '2023-05-18/490dd8608860233ee41ffc45af8e6353_f0a84566bbce5ca105401479641df82f',
   array['Stag’s eyes are illuminated', 'Metallic effect on the planet', 'Selective gloss on stag & star', 'Special glossy & matte finish'],
   array['1188x1422 2023-05-18/bc758410aedc85542f5013356de0166e_a8cf04695b20ec6930f47fcd9e0a66c5', '1188x1422 2023-05-18/53354a20811905c6312dda72aa65710a_73284c631ba52e74e3756e9a9014b726', '1188x1422 2023-05-17/7103ffd57622361aadc6966545805095_78800be18798187479f9a52716db9144', '1188x1422 2023-05-17/344569e0506a0795c245b6d4a2509a23_9cdbb3cea5c8ae63905476bf0dfe9c91', '1188x1422 2023-05-17/a4bc368e63779bf9872136f80f36a22b_310a5a2063fa26ad782919c37d62f02d', '1188x1422 2023-05-17/e275143c742254f8c7836246b39b4762_f9651a4ca4b9f43c87174e3ee14a4177']),
  (6355809, 'Defying the Gods', 'Assassin''s Creed', 'assassin-s-creed', true, null::integer, 'sold_out', '2023-07-14T10:00:00Z',
   '2023-07-17/24054d4f711e85001f43626e271fde30_0989134ab47b34ac75d25b5e40baf31d',
   array['Lighting effect on Anubis eyes', 'Illuminated constellations', 'Metallic effect on sand &armor', 'Glossy details on Bayek', 'Special glossy & matte finish'],
   array['1188x1422 2023-07-17/61f9ced59e02419e02873630034e732c_4ebce2aa22a5516bbf583854223e58ef', '1188x1422 2023-07-17/80a6881560205e1698e685a5c7bb1cb5_867b820a529ac0eb166294aebac35a17', '1188x1422 2023-07-07/f686a5f15a2c9c12f2bc7104c19fb817_f1f4340321bad30898e57762dad6d0f0', '1188x1422 2023-07-07/2ded09f8b24bad92134af8ddedd134b0_f81a6e9f9579ee765592109f5ff448b8', '1188x1422 2023-07-07/310b2ffb5a7ce822bbde57c2ae59db6a_2f7a03a33ba343111d85638f0be53c2d', '1188x1422 2023-07-07/d98ba81be4c1a294f1f0e370f9f13706_b4f9c235843d77bf836d5bd7d9b16b68']),
  (6355812, 'Guardians vs Thanos', 'Marvel', 'Marvel', true, null::integer, 'sold_out', '2023-06-16T10:00:00Z',
   '2023-06-16/69558b3a76b0702783df6707949d5629_38274a748d46878f48343e0cee0dfdfd',
   array['Infinity stones are alight', 'Metallic effect on gauntlet', 'Selective gloss on Guardians', 'Special matte finish'],
   array['1188x1422 2023-06-14/8b627a75a7e620c1116a079a5643add4_2ba638651bc4c1732ad928631ff2a415', '1188x1422 2023-06-14/62079f11bc55dd0b8716b9d866fa76c2_0d413e2780b6f0faade6a36fcd502233', '1188x1422 2023-06-13/f4426a5b3a48891addbbca0cb5436907_1435dff3006602c9bc683aefa85ba099', '1188x1422 2023-06-13/2de851d7943e89b73cede72396d1d07f_7f951d1d0c4038ef2a389c13ec0730a2', '1188x1422 2023-06-13/bae08102a652c40b8f1b0e046535df4f_0e99f0a3d7e200e389fc243794097f14', '1188x1422 2023-06-13/d36818dc8ebca9a30ae621a3a9ba945d_6abd1036c2970bdcae3bd0137cc5f035']),
  (6555450, 'The Ancient One', 'Norbert Rybb', 'norbertrybb', false, null::integer, 'sold_out', '2023-08-18T10:00:00Z',
   '2023-08-11/32477fdc15817321e3e2a474f6de6029_5be8a329122e9a58879ddc52f8473adf',
   array['Illuminated underwater nature', 'Shining gate and diver', 'Color transition effect', 'Ancient One in gloss varnish'],
   array['1188x1422 2023-08-11/01d214ba8cfc1bfbeab70b8d5b40bbcb_92da494860736a333ca897672a6de16d', '1188x1422 2023-08-11/37fda02824e52b2e97dd81e15f580fa4_3d74193d809961070db65086133c6edb', '1188x1422 2023-08-11/f8e652ca5bb0ef611fd35f9e4998c4ae_bbaf6682b5976d4fb51dafe6320c0b70', '1188x1422 2023-08-11/aaf6820ddd18f90c20f7aba68ec250d9_e4808829d756391f9d172083dfea0512', '1188x1422 2023-08-11/5ff4a3557400179a5372be009279f604_c16d6d5c99ee2cfcb96b8f30c25c9802', '1188x1422 2023-08-11/314c1bef511270eb3c56b8d026561d3b_7b0b299ad75218e32ec1da2ccc82a82b']),
  (6678090, 'The Dragon God Bahamut', 'Dungeons and Dragons', 'dungeonsanddragons', true, null::integer, 'sold_out', '2023-10-06T10:00:00Z',
   '2023-09-29/368b3bec3be89f6c2d7db86e43690e73_58d2c32fada5896de4399fad7c2bf6ff',
   array['Shining details on Bahamut', 'Art with color transition', 'Officially licensed D&D design'],
   array['1188x1422 2023-09-29/082bbe6fd8950747d2cef38e20a672f0_0564a27d71158c2b3a63821939aee5e2', '1188x1422 2023-09-29/970c929acf79aa32400b10667e64294b_243f49d9c31b916905b3a7c5972134f2', '1188x1422 2023-09-29/fa7bffd6ba9611ed324ce4db6a8876cd_a9f882d709f2b6e26bef0f9666c08a37', '1188x1422 2023-09-29/a13ea76a7494d0dd41333a32f93f6ac9_ffec49fe97f1c13cc4dcf43c53dac0e4', '1188x1422 2023-09-29/10aa98edc8c5fd479104201e576af361_82582c103ea459311eb2689e9a16c266', '1188x1422 2023-09-29/1d87b25ce623a3cab324469caac817ea_5236f2d50d60ce856ca0916aab10edbf']),
  (6881264, 'Crystal Catacombs', 'Avatar: The Last Airbender', 'avatar-the-last-airbender', true, null::integer, 'sold_out', '2023-08-13T10:00:00Z',
   '2023-11-08/356f6998f0731ff82dd30e61ef4b51aa_6d149a460652f01bf0837bb41630ecbf',
   array['3D-printed cave textures', 'Shining crystals', 'Shining details on Aang', 'Matte & gloss finish'],
   array['1188x1422 2023-11-08/fc65a0eaf8b8480f9ae0ae9352f263f3_9bbd704b47251e2a329de75af51b6f66', '1188x1422 2023-11-08/d13b9e664b2170bb0da981276e18088b_4f6accdefa995db2d3610ac397256574', '1188x1422 2023-11-08/2997f781a939f9315660df4a42de0daf_ace63f59ddefe064e21b32a269a81f06', '1188x1422 2023-11-08/5010ad0d0fc92d8035ca97b39b6f2b12_b7f14baf5f4fc894c9191b6b9b567d1b', '1188x1422 2023-11-08/933444cb7ee7cb6dd746693e8f7218b5_2efb8a508af0f3bdba664a87a6a8e1e6', '1188x1422 2023-11-08/dabcc1fe455cad6ce849683bab35c66f_7e8861104f03fcb143425281d5c50a28']),
  (7253513, 'In Leshen’s Domain', 'Witcher 3', 'Witcher3', true, null::integer, 'ended', '2024-04-19T10:00:00Z',
   '2024-04-12/3eb437768e5488a22b16a6174558ce4f_856498ce6250cbca02131e262505c11c',
   array['Illuminated Igni sign', 'OLED-backlit fire and moon', 'OLED-backlit wolves’ eyes', 'Holographic background', 'Details finished in gloss'],
   array['1188x1422 2024-04-11/20b49168fc55b6e34e779c04edbf70ce_373e9817e039bf4999779ca5b9343484', '1188x1422 2024-04-11/ca78d55cb8eef35ef696c62b51f45f02_3bc0f4d3bf3c8b844c7b676197d0fb48', '1188x1422 2024-04-19/df7edbb7c7dbb28b58e2cf601002ced7_51ec9fd66cff99bc6a12018a3dda9fa1', '1188x1422 2024-04-19/d393398a709b03f71f70baa642bd643e_b4c9e9c4fecb0ed07032622cd30126f9', '1188x1422 2024-04-19/b7cbebac54cfcc848566b5ef1e505989_d22cc4b5e49a70842067d0ebff0bd82a', '1188x1422 2024-04-19/1b71a444f0598cd85038743d0c9f745b_352ef52d1eb7aeb9a29235546a42ef40']),
  (7315341, 'Presence of the Baron', 'League of Legends', 'league-of-legends', true, null::integer, 'sold_out', '2024-05-17T10:00:00Z',
   '2024-05-10/010b74433795da48dd699f8a4b4ce02c_e46a1222f0f383963b3b45bf38200939',
   array['Illuminated Baron Nashor', 'Illuminated weapons', 'Color transition effect', '3D-printed details', 'Touches of gloss varnish'],
   array['1188x1422 2024-05-10/dd2647c2a1aaebedf68a16009e740500_158df1bf7fafad6fc417e755dae4900d', '1188x1422 2024-05-10/5927744f6b42c6410ed93d7449a6263c_344fc2a21c501075e684c5d7687e0121', '1188x1422 2024-05-10/1e137552d24e73bc9ceab745555a0923_e450b43572e64030e3b2ed09801eed38', '1188x1422 2024-05-10/b4e738be84e2d69b3013757b4ee12432_9ded90f5393f25a868cbabde0c625722', '1188x1422 2024-05-10/f282200d132f71556b8a16a8d18bef73_2f4bddfbe848289575e413d2a34240d4', '1188x1422 2024-05-10/c2e68f0cd564ecce8be5e309ee567089_5976a7c6038464245f508dcb166986dc']),
  (7354461, 'Alduin’s Wrath', 'The Elder Scrolls', 'theelderscrolls', true, null::integer, 'sold_out', '2024-08-02T10:00:00Z',
   '2024-07-25/a77e36e6d0bcad4a7c8c014b0b508441_59ba66606c359d14e59b116c42b3d51c',
   array['Illuminated dragon eyes', 'OLED-backlit fiery breath', '3D-printed Alduin & Dragonborn', '3D-printed rocks', 'Holographic background'],
   array['1188x1422 2024-07-25/f29e597c431e3f568761e6e201668b26_331172a4576228c4ea8c5b226dd2b023', '1188x1422 2024-07-25/c32f12478f39fb33d6e1933b74e7865f_097432a381b8c860207bb6bfbaf451a4', '1188x1422 2024-07-25/21270fdb403c3ef0913a70bfbc949854_378288ac4a023dd2f10b35e7c210955f', '1188x1422 2024-07-25/c099f9c001f88190feb7dc0ef9d1724a_ce0c147931ccdcbf0905efe63338837c', '1188x1422 2024-07-25/0f5bd550819e6ea44be1b240b875d3bc_0192469f617d991c642dfeeb5c825a16', '1188x1422 2024-07-25/c1b81bd9b8bde4f14ac63e57fbc3b27e_83860f5cd3f7c6ad72f9a4f28fe87832']),
  (7481360, 'Order 66', 'Star Wars', 'Star_Wars', true, 1111, 'ended', '2024-10-25T10:00:00Z',
   '2024-10-18/a0d5277b349d8ee96e914275b85e366f_c917d30caf83aedbc222c9b870727773',
   array['Illuminated hologram', 'Illuminated eyes of Palpatine', 'Illuminated lightsabers', '3D-printed characters', 'Gloss varnish on details'],
   array['1188x1422 2024-10-18/b7072d3343ae328c4cfc52f429472ce8_bc5c088ba8b51f2899a30cc8f763ea5f', '1188x1422 2024-10-18/2f8d072b11af24597aa849499920dcfb_dd8e0926dae325964e2b866064360fef', '1188x1422 2024-10-18/81ff8c353248b29eb0e7c437de5a7b91_f85134b9d74e79b51c34c4d527a538e3', '1188x1422 2024-10-18/16c1f15dafe83ac4f310d83dde65c77d_e4b201f8d71485c7d6f1826367c5186c', '1188x1422 2024-10-18/c40e7332958c82dd875caf2385f095d0_3660345d645519f8e86ad8b9b61bc28c', '1188x1422 2024-10-18/3b836810ddfe539a89c851a3de5b1ad0_eab448f8816a06b00f4557fe0892e83f']),
  (7481455, 'Janna''s Temple', 'Arcane', 'arcane', true, null::integer, 'sold_out', '2024-11-09T11:00:00Z',
   '2024-10-29/55ad5d58ad4ba39e5dbf41e84d8fa4cd_a1c3edb5f30edbead9dfcd9a621fe62c',
   array['Illuminated weapons', 'Illuminated wall sketches', 'Holographic background', 'Glossy detailing', '3D-printed Vi and Jinx'],
   array['1188x1422 2024-10-29/c7f5d9e12c897bc27c1feaac116ad035_a34654b886b810cce1f71086f3df01e0', '1188x1422 2024-10-29/01d492306ba103e0598a10d2eb086711_08c9eb32fbcfa5631709185ccb0a9125', '1188x1422 2024-10-29/21220e34afbfcb7a04e037d143ea5087_e5fa5804bb150558d20254dd9932495d', '1188x1422 2024-10-29/8b07741d133238ab1b9fcca8f81a0851_cdf981ca66e5ac7a94ade47806d762d3', '1188x1422 2024-10-29/39f78723370a17cbaecc5de1dde9f935_a09c9bb4b0ae0833bf23f8410b2d2892', '1188x1422 2024-10-29/c4cb69ddf3e6c39c90c20de81f947869_ff0a3c44598613211ffa8473b9c16aca']),
  (7481498, 'The Last City', 'Destiny Game', 'destiny', true, 500, 'ended', '2024-12-06T11:00:00Z',
   '2024-11-29/9f7c61d2482bc16c7f1e0748374da726_1f8d75da5f8af97dec93d3c1ff068de8',
   array['OLED-illuminated neons', 'Holographic background', 'Glossy detailing', '3D-printed characters', '3D-printed architecture'],
   array['1188x1422 2024-11-29/e64386bb70e94399d7116583c8f46255_bc1a40d5ffceec9e48a6746b027ac663', '1188x1422 2024-11-29/661fdb32f365975f5afea03901de8be3_a053cb04e1241d05e09232dbb61bb125', '1188x1422 2024-11-28/a8f12445955398ec7138606c14041d49_a2520da4762e546705caa3a0ebd328e4', '1188x1422 2024-11-28/cdae1a3a631efd8752343b68356281ad_e3b30fd5429a8783657fd917411d10b7', '1188x1422 2024-11-28/1689181387599f63a7bf614b0096a479_3736b4b88dce362c755bd171644a81ad', '1188x1422 2024-11-28/ea722fa030319dd9ac0ff50771622823_3bb5512ae9b38abb838d5a62c99ad035'])
) v (id, title, maker, nick, licensed, run, status, released, art, features, photos)
cross join lateral (
  select array(select 'https://cdn.displate.com/static.displate.com/' || replace(p, ' ', '/lumino/') || '.jpg'
               from unnest(photos) with ordinality u (p, n) order by n) as pics
) x
on conflict (displate_id) do nothing;

delete from public.edition_queue q using public.editions e where e.displate_id = q.displate_id;
