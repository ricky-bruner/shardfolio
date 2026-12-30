-- More nicknames seen in real eBay listings (see 20270101000000), so the sync
-- can match them. Matches nothing on a database without the catalog loaded.
insert into public.design_aliases (design_id, alias)
select d.id, v.alias
from (values
  ('Mr. Freeze', 'Coldest Man'),
  ('Two-Face', 'Man with Two Faces'),
  ('Talia Yang', 'Talia'),
  ('Protoss Stalker Against Cosmic Night', 'Protoss Stalker'),
  ('Charion Art', 'Chairon')
) as v (name, alias)
join public.designs d on coalesce(d.display_name, d.name) = v.name
on conflict do nothing;
