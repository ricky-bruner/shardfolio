-- Pictures of oddities, and the first prototype: a Textra XS Darth Vader.
--
-- The pictures are our own and come with the site (public/art), so only links
-- to those are allowed. One named "...-recreation.jpg" is labelled as such.
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
begin;

alter table public.misprints
  add column pictures text[] not null default '{}'
  constraint misprints_pictures_check check (
    cardinality(pictures) <= 4
    and array_position(pictures, null) is null
    and array_to_string(pictures, ' ') ~ '^(https://shardfolio\.com/art/[a-z0-9-]+\.jpg( |$))*$'
  );

insert into public.misprints (shard_id, kind, label, description, pictures)
select s.id, 'prototype', 'Textra XS',
  'About 14 × 10 cm (5 1/2 × 3 15/16 in), roughly two and a half times the area of a regular shard and the same thickness. '
  || 'The back reads "Textra XS" and "Not for sale", with Displate''s hologram tag. '
  || 'Collectors say these were made before shards took their final form and never sold; Displate hasn''t confirmed what they were for. '
  || 'This one surfaced on eBay in 2026.',
  array['https://shardfolio.com/art/textra-xs-back-recreation.jpg']
from public.shards s
where s.item_code = 'SW-SWLS-C5-EE'
  and not exists (select 1 from public.misprints m where m.shard_id = s.id and m.kind = 'prototype');

commit;
