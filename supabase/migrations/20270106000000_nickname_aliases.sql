-- More nicknames sellers use. The owner would rather show a few loose
-- matches than miss listings, so these lean generous.
insert into public.design_aliases (design_id, alias)
select d.id, v.alias
from (values
  ('NCR New Vegas', 'NCR Ranger'),
  ('Fallout: Mojave Wasteland - Ranger and Companion', 'NCR Ranger and Dog'),
  ('Fallout: Mojave Wasteland - Ranger and Companion', 'Ranger and Dog'),
  ('Fallout: Mojave Wasteland''s Iconic Horizon', 'NCR Ranger Strip'),
  ('Fallout: Mojave Wasteland''s Iconic Horizon', 'Strip'),
  ('Fallout: Wasteland Guardian of New Vegas', 'Riot Armor'),
  ('Tychus Findlay''s Fiery Stand', 'Terran Marine'),
  ('Jim Raynor: Visor of Valor', 'Terran Commander'),
  ('Cybernetic Warrior''s Alien Victory', 'Gabriel Tosh'),
  ('Cybernetic Warrior''s Alien Victory', 'Tosh'),
  ('The Power of Mordor', 'Sauron''s Helmet'),
  ('The Power of Mordor', 'Sauron'),
  ('You Have My Sword', 'Fellowship'),
  ('Salamanders Tactical Marine', 'Green Space Marine')
) as v (name, alias)
join public.designs d on coalesce(d.display_name, d.name) = v.name
on conflict do nothing;
