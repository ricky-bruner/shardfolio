// Checks how eBay listing titles are matched to Limited Editions
// (ebay-sync/editions.ts), using titles like ones seen on eBay.
//
//   npm run test:match
import { editionMatcher } from '../functions/ebay-sync/editions.ts';

let n = 0;
const e = (maker_name, title, run_size, licensed = true, aliases = []) =>
  ({ displate_id: ++n, title, display_name: null, maker_name, licensed, run_size, aliases });
const catalog = [
  e('Star Wars', 'Revenge of the Sith™', 1000),
  e('Star Wars', 'The Dark Side', 1500),
  e('Star Wars', 'The Empire (2 of 3)', 1000),
  e('Star Wars', 'Imperial Star Destroyer', 700),
  e('Marvel', 'Venom Strikes (1 of 3)', 1000),
  e('Marvel', 'Venom', 1500),
  e('Marvel', 'Miles Morales', 300),
  e('Marvel', 'Miles Morales & Gwen', 1000),
  e('DC Comics', 'Guardian of Gotham', 700),
  e('DC Comics', 'The Joker', 1000),
  e('ELDEN RING', 'Elden Ring', 1500),
  e('ELDEN RING', 'The Guidance of Grace', 1500),
  e('ELDEN RING', 'Promised Consort Radahn', 1500),
  e('Fallout', 'Nuka-Cola', 1000),
  e('Fallout', 'Nuka-Cola Quantum', 1000),
  e('Fallout', 'Nuka Cherry Girl', 1000, true, ['Nuka-Cola Cherry Girl']),
  e('Fallout Series', 'Hello, Wasteland!', 1000),
  e('Dungeons and Dragons', 'Dame Aylin', 1000),
  e('Dungeons and Dragons', 'Shadowheart & Aylin', 1000),
  e('Dominik Mayer', 'Ghostly Sails', 500, false),
  e('Stefan Koidl', 'Surrounded!', 500, false),
  e('Cyberpunk 2077', 'Meet the Tyger Claws', 300),
  e('Cyberpunk 2077', 'Meet the Valentinos', 1000),
  e('Hitman', 'Hitman', 200),
  e('Hitman', 'Night hunt', 500),
  e('Witcher 3', 'The Wild Hunt', 500),
  e('Alien', 'The Alien Queen', 1000),
  e('Alien vs Predator', 'Alien vs. Predator', 1000),
  e('Blue Eye Samurai', 'Blue Eye Samurai', 1000),
  e('Avatar: The Last Airbender', 'Master of all Elements', 1000),
  e('DOOM', 'DOOM Slayer', 1000),
  e('Demon Slayer', 'Tanjiro’s Tidal Wave', 1000),
  e('One Piece Anime Global', 'Luffy Gear 5', 2000),
  e('Design Studio', 'Japanese Beauty', 1000, false),
  e('RIZA PEKER', 'Heart of poison', 1000, false),
  e('Ruby Art', 'Tiger Pond (Silver)', 350, false),
  e('Ruby Art', 'Tiger Pond (Holo)', 350, false),
  e('AlisaZet', 'Stargazer', 500, false),
  { ...e('Star Wars', 'Order 66', 1111), tier: 'lumino' },
  { ...e('Cyberpunk 2077', 'Seduced by Night City', null), tier: 'lumino' },
  { ...e('Marvel', 'Guardians vs Thanos', null), tier: 'lumino' },
  e('Cyberpunk 2077', 'Night City', 1000),
  e('Tobias Roetsch', 'The Blast (2 of 3)', 1000, false),
  { ...e('Ruby Art', 'The Watatsumi', 300, false), tier: 'ultra' },
  e('Genshin Impact', 'Watatsumi Resists', 1000),
  e('Kitsune Yumiko', 'Grace In Spades', 1000, false),
  e('Icosphere', 'The Radiant Temple', 500, false),
  e('Dragon Ball Z', 'Son Goku', 1500),
  e('Dragon Ball Super', 'Ultra Instinct Goku', 1500, true, ['Son Goku Ultra Instinkt']),
  e("Frieren: Beyond Journey's End", 'Frieren & Himmel', 1500),
  e("Frieren: Beyond Journey's End", 'Beyond Journey’s End', 1000),
];
const match = editionMatcher(catalog);
const name = (id) => catalog.find((x) => x.displate_id === id)?.title ?? null;

const cases = [
  // Found, the way sellers write them.
  ['Displate Limited Edition Metal Poster - Japanese Beauty - X/1000 Print. *NEW*', 'Japanese Beauty'],
  ['Displate Limited Edition Blue Eye Samurai 21/1000 - Metal Poster', 'Blue Eye Samurai'],
  ['Star Wars Revenge of the Sith Displate Metal Poster Limited Edition 1000 New', 'Revenge of the Sith™'],
  ['Master of all Elements (#251/1000) - Limited Edition Displate - Metal Poster', 'Master of all Elements'],
  ['Displate Limited Edition - Heart of Poison - X/1000 Metal Poster - O/P', 'Heart of poison'],
  ['Displate Ultra Limited Edition - The Wild Hunt - X/500 - NEW', 'The Wild Hunt'],
  ['Displate Limited Edition Promised Consort Radahn Elden Ring Metal Poster - Used', 'Promised Consort Radahn'],
  ['displate limited edition - the dark side - Star Wars - Sold Out #774/1500', 'The Dark Side'],
  ['Displate - Batman - Limited Edition Guardian of Gotham Metal Plate /700 Glow', 'Guardian of Gotham'],
  ['Displate ULE Imperial Star Destroyer 12/700', 'Imperial Star Destroyer'],
  ['Displate Limitierte Auflage Star Wars Imperial Star Destroyer OVP', 'Imperial Star Destroyer'],
  ['Displate Limited Edition Alien vs Predator', 'Alien vs. Predator'],
  ['Displate Fallout Hello Wasteland Limited Edition', 'Hello, Wasteland!'],
  ['Displate Limited Edition Luffy Gear 5 X/2000', 'Luffy Gear 5'],
  ['Displate Limited Edition Demon Slayer Tanjiros Tidal Wave', 'Tanjiro’s Tidal Wave'],
  // The longer name wins, and a nickname counts.
  ['Displate Limited Edition Miles Morales & Gwen 5/1000', 'Miles Morales & Gwen'],
  ['Displate Fallout Nuka Cola Quantum Limited Edition 1/1,000', 'Nuka-Cola Quantum'],
  ['Displate Fallout Nuka-Cola Cherry Girl Limited Edition Metal Poster X/1000', 'Nuka Cherry Girl'],
  // One-word names need the brand, the run or to be like no other name, and nothing left unexplained.
  ['Displate Limited Edition Spiderman Venom 12/1500', 'Venom'],
  ['Displate Limited Edition Stargazer 12/500', 'Stargazer'],
  ['Displate Limited Edition Stargazer', 'Stargazer'],
  ['Displate Limited Edition Stargazer Astronaut', null],
  ['Displate Limited Edition Venom', null],
  ['Displate Limited Edition | The Blast (2 of 3) | NEU & OVP 3D Effekt 45x32cm', 'The Blast (2 of 3)'],
  ['Displate Limited Edition The Blast 3/3', null],
  ['Displate Ultra Limited Edition - The Watatsumi', 'The Watatsumi'],
  ['Displate Limited Edition - Watatsumi', null],
  // One letter out, when the rest of the name is there.
  ['Limited Edition Displate : Grace in Spade', 'Grace In Spades'],
  ['Displate Limited Edition - Watatsumi Resist / Genshin Impact', 'Watatsumi Resists'],
  ['Displate Limited Edition Stargazzer', null],
  // "Set" that isn't several plates.
  ['Displate Ultra Limited Edition - The Radiant Temple - NEW - (full set available)', 'The Radiant Temple'],
  ['Displate Limited Edition Son Goku Ultra Instinkt | Wie neu | Sammlerstück', 'Ultra Instinct Goku'],
  ['Displate Limited Edition - Beyond Journey’s End Frieren Anime X/1000', 'Beyond Journey’s End'],
  ['Displate Limited Edition Frieren Beyond Journey’s End', null],
  ['Displate Limited Edition Empire Strikes Back Star Wars', null],
  ['Displate Fallout Nuka Cola Orange Limited Edition', null],
  // Named like its brand: only when it can't be another of theirs.
  ['Displate Limited Edition-Elden Ring', null],
  ['DISPLATE LIMITED EDITION /1500 | ELDEN RING | NEW & ORIGINAL BOX', null],
  ['Displate Hitman Limited Edition 12/200', 'Hitman'],
  ['Displate Hitman Limited Edition', null],
  // Brackets tell two apart.
  ['Displate Limited Edition Tiger Pond Silver', 'Tiger Pond (Silver)'],
  ['Displate Tiger Pond Holographic - Limited Edition x/350', 'Tiger Pond (Holo)'],
  ['Ruby Art\'s Tiger Pond (Silver) - Displate Limited Edition', 'Tiger Pond (Silver)'],
  ['Displate Limited Edition Tiger Pond', null],
  // Another run is another plate.
  ['Displate Limited Edition Star Wars The Dark Side 5/1000', null],
  // Not one plate, or not a Limited Edition Displate.
  ['Displate Limited Edition Star Wars The Dark Side + Guardian of Gotham', null],
  ['Star Wars Limited Edition Displate Collection (7 Total)', null],
  ['Displate Limited Edition lot The Joker', null],
  // Two editions, or a name that's really a sibling's.
  ['Ultra Limited Edition Displate | Ghostly Sails & Surrounded', null],
  ['*NEW* Baldur’s Gate 3 – Shadowheart & Dame Aylin Limited Edition Displate ?/1000', null],
  ['Displate Limited Edition Dame Aylin 12/1000', 'Dame Aylin'],
  ['Displate Limited Edition Shadowheart & Aylin Baldur’s Gate Poster D&D 270/1000', 'Shadowheart & Aylin'],
  ['Displate - Ultra Limited Edition - Ghostly Sails - NEW & SEALED', 'Ghostly Sails'],
  ['Displate Limited Edition The Joker Star Wars', null],
  ['Lumino Displate Limited Edition The Dark Side Star Wars', null],
  // Luminos only when the title says so, and never anything else then.
  ['Displate Lumino Limited Edition Order 66 Star Wars OLED', 'Order 66'],
  ['Displate Lumino - Seduced by Night City - Cyberpunk 2077 Light Up Poster', 'Seduced by Night City'],
  ['Displate LUMINO Guardians vs Thanos #12/400 Marvel', 'Guardians vs Thanos'],
  ['Displate Limited Edition Order 66 Star Wars', null],
  ['Displate Lumino Limited Edition Cyberpunk 2077 Night City X/1000', null],
  ['Displate Limited Edition Cyberpunk 2077 Night City X/1000', 'Night City'],
  ['Displate Shard Limited Drop The Joker Batman', null],
  ['Displate Star Wars The Dark Side metal poster', null],
  ['The Dark Side Star Wars Limited Edition poster 5/1500', null],
  ['Displate Limited Edition The Joker box only', null],
  // "Meet the" is usually left off, and the plate says "Night City Gangs".
  ['Rare Displate Limited Edition - Cyberpunk 2077 Night City Gangs Tyger Claws', 'Meet the Tyger Claws'],
  ['Displate Limited Edition Cyberpunk 2077 Night City Gangs: Valentinos', 'Meet the Valentinos'],
  ['Displate Limited Edition Cyberpunk 2077 Meet the Valentinos 5/1000', 'Meet the Valentinos'],
  ['Displate Limited Edition Cyberpunk 2077 Night City Gangs Maelstrom', null],
  // Not said to be limited: only with the edition's own run.
  ['Displate Star Wars The Dark Side 1500 made', 'The Dark Side'],
  ['Displate Star Wars The Dark Side metal poster 1000', null],
  ['Displate Star Wars The Dark Side #12 sold out', null],
  ['Displate Cyberpunk 2077 Tyger Claws metal poster', null],
  ['Displate Order 66 Star Wars 1000', null],
];
let pass = 0, fail = 0;
for (const [title, want] of cases) {
  const got = name(match(title));
  if (got === want) pass++;
  else {
    fail++;
    console.log(`  FAIL ${title}\n       wanted ${want}, got ${got}`);
  }
}
// Every edition's own name, brand and run find it, or nothing: never another one.
for (const x of catalog) {
  const bare = x.title.replace(/\(\d.*\)/, '');
  for (const t of [`Displate Limited Edition ${x.maker_name} ${bare} X/${x.run_size}`, `${bare} Displate Limited Edition`]) {
    const got = match(t);
    if (got === null || got === x.displate_id) pass++;
    else {
      fail++;
      console.log(`  FAIL ${t}\n       got ${name(got)}`);
    }
  }
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
