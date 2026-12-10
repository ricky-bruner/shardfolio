-- More nicknames sellers use, confirmed by the site owner from live listings.
insert into public.design_aliases (design_id, alias)
select d.id, v.alias
from (values
  ('I''m doing side quests!', 'Side Quests'),
  ('Dovahkiin Helmet', 'Helmet'),
  ('We Have a City To Burn', 'Samurai'),
  ('Blood Angels Intercessor 1', 'Blood Angel'),
  ('Blood Angels Intercessor 1', 'Blood Angels'),
  ('Mengsk Addresses the Terran Forces', 'Arcturus Mengsk')
) as v (name, alias)
join public.designs d on coalesce(d.display_name, d.name) = v.name
on conflict do nothing;
