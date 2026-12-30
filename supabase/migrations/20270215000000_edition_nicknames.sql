-- Names sellers use for Limited Editions, seen in real eBay listings, so the
-- sync can match them. Matches nothing on a database without the editions loaded.
insert into public.edition_aliases (displate_id, alias)
select e.displate_id, v.alias
from (values
  ('Nuka-Cola Quartz', 'Nuka Quartz'),
  ('Nuka-Cola Quartz', 'Nuka Quartz Girl'),
  ('Nuka Cherry Girl', 'Nuka Cherry'),
  ('Nuka Cherry Girl', 'Nuka-Cola Cherry'),
  ('Run! Gamma Ray Ghouls!', 'Gamma Ray Ghouls'),
  ('Luffy Gear 5', 'Gear 5 Luffy'),
  ('Yin & Yang In Balance', 'Yin Yang Balance'),
  ('Under The Black Flag', 'Black Flag'),
  ('Black Widow Poster', 'Black Widow'),
  ('Meet the Valentinos', 'Meeting the Valentinos'),
  ('Ultra Instinct Goku', 'Goku Ultra Instinct'),
  ('Ultra Instinct Goku', 'Goku Ultra Instinkt'),
  ('Ultra Instinct Goku', 'Son Goku Ultra Instinct'),
  ('Ultra Instinct Goku', 'Son Goku Ultra Instinkt'),
  ('Trial By Fire', 'Trail By Fire'),
  ('The Wisdom of Thoth', 'Wisdom of Toth'),
  ('The Emperor', 'The Emporer'),
  ('Jörmungandr (2 of 3)', 'Jormungander'),
  ('A Roll To Die For', 'A Role To Die For'),
  ('A Moment’s Respite', 'A Moments Reprise')
) as v (title, alias)
join public.editions e on e.title = v.title
on conflict do nothing;

insert into public.design_aliases (design_id, alias)
select d.id, 'Mengsk'
from public.designs d
where coalesce(d.display_name, d.name) = 'Mengsk Addresses the Terran Forces'
on conflict do nothing;
