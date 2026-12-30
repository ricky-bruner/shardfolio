// Checks how eBay listing titles are matched to shards (ebay-sync/match.ts),
// using titles like ones seen on eBay.
//
//   npm run test:match
import { matcher } from '../functions/ebay-sync/match.ts';

let n = 0;
const s = (creator, display_name, rarity_code, design_id, aliases = [], set = {}) =>
  ({ shard_id: ++n, item_code: `T-${n}-SD`, design_id, design_name: display_name, display_name, creator, rarity_code, aliases,
     set_id: 100 + design_id, set_name: 'Other', drop_type_code: 'SD', ...set });
const tarot = { set_id: 7, set_name: 'The Chaos Tarot Drop', drop_type_code: 'LD' };
const runners = { set_id: 8, set_name: 'Cyberpunk Edgerunner II', drop_type_code: 'LD' };
const catalog = [
  s('Call of Duty', 'Speed Cola', 'R', 1),
  s('Call of Duty', 'Double Tap', 'R', 2),
  s('Fallout', 'Nuka Cola', 'C', 3),
  s('Fallout', 'Nuka Cola Orange', 'C', 4, ['Nuka Orange']),
  s('Fallout', 'Fallout: New Vegas – The Courier’s Arrival', 'C', 5),
  s('Fallout', 'NCR New Vegas', 'C', 6),
  s('Sonic the Hedgehog', 'Knuckles', 'C', 7),
  s('Sonic the Hedgehog', 'Sonic', 'R', 8),
  s('The Witcher', 'Ciri', 'R', 9),
  s('The Witcher', 'Ciri of Cintra', 'C', 10),
  s('Transformers', 'Smokescreen', 'C', 11),
  s('Cyberpunk 2077', 'Talia Yang', 'C', 12),
  s('Cyberpunk 2077', 'Talia Yang', 'R', 12),
  s('Destiny', 'Titan Emblem', 'C', 13),
  s('Diablo', 'Demon Hunter', 'C', 14),
  s('StarCraft', 'Mengsk Addresses the Terran Forces', 'C', 15),
  ...['C', 'R', 'U'].map((r) => s('Warhammer', 'VIII - The Blood God', r, 16, [], tarot)),
  ...['C', 'R', 'U'].map((r) => s('Warhammer', 'XII - Crusade', r, 17, [], tarot)),
  ...['C', 'R', 'U'].map((r) => s('Cyberpunk 2077', 'Cyberpunk: EDGERUNNERS 2', r, 18, [], runners)),
  s('Star Wars', 'Beskar Bar', 'C', 20, ['Beskar']),
  s('Star Wars', 'Mandalorian Graffitti', 'C', 21),
  s('Star Wars', 'Mandalorian Stained Glass', 'C', 22),
  ...['C', 'R', 'U'].map((r) => s('Cyberpunk 2077', 'Lucy', r, 19, [], runners)),
];
const m = matcher(catalog);
const name = (t) => {
  const r = m(t);
  if (!r) return null;
  if (r.how === 'set') return `set ${r.set_id} ${r.rarity ?? '?'}`;
  const c = catalog.find((x) => x.shard_id === r.shard_id);
  return c.display_name + ' ' + c.rarity_code;
};

let pass = 0, fail = 0;
const expect = (title, want) => {
  const got = name(title);
  if (got === want) { pass++; console.log('  ok  ', title, '->', got); }
  else { fail++; console.log('  FAIL', title, '->', got, 'wanted', want); }
};

expect('Call of Duty Displate Shard Speed Cola Rare Secret Drop Iconic FPP', 'Speed Cola R');
expect('Displate Shard Secret Drop Series 1 Transformers Smoke Screen Out Of Box', 'Smokescreen C');
expect('Displate SHARD Sonic the Hedgehog Knuckles Secret Drop Mini Metal Print', 'Knuckles C');
expect('Displate Mini Metal Print Shard - The Witcher "Ciri of Cintra"', 'Ciri of Cintra C');
expect('The Witcher Displate Shard Ciri Rare Secret Drop Fantasy Collection', 'Ciri R');
expect('SDCC 2026 Event Exclusive Displate Star Wars Mandalorian Beskar Shard 3D Metal ', 'Beskar Bar C');
expect('Displate Shard Secret Drop Destiny Titan', 'Titan Emblem C');
expect('Fallout Displate NUKA ORANGE Shard Official Target Exclusive', 'Nuka Cola Orange C');
expect('Cyberpunk 2077 Displate Shard Talia Yang Rare Holo', 'Talia Yang R');
expect('Displate Shard StarCraft Series 001 - Mengsk Addresses Terran Forces Revealed', 'Mengsk Addresses the Terran Forces C');
// Limited Drops: whole sets by the finish, and cards named by set alone.
expect('Warhammer Rare Displate Shard Set | The Chaos Tarot | Holographic Finish', 'set 7 R');
expect('Cyberpunk Edgerunners II RARE Displate Shard Set', 'set 8 R');
expect('Displate Limited Edition Shards Warhammer Chaos Tarot RARE Drop', 'set 7 R');
expect('Displate Chaos Tarot Complete Set', 'set 7 ?');
expect('Displate Chaos Tarot The Blood God Ultra Rare Shard', 'VIII - The Blood God U');
expect('Displate Edgerunners 2 Shard Lucy Rare', 'Lucy R');
expect('Cyberpunk Edgerunners 2 Displate shard Rare - you choose', null);
expect('Displate Cyberpunk Edgerunners II Rare Holo Shard', null);
expect('Displate Shard Set Call of Duty Iconic FPP Complete Common', null);
// Not one identifiable shard: stay unmatched.
expect('Cyberpunk 2077 Displate Shard Talia Yang', null);
expect('Fallout New Vegas Displate Shard | NCR Ranger #1 Common', null);
expect('Fallout Nuka Cola Displate Shard - Nuka Cola and Nuka Orange', null);
expect('Displate Shard Mini Metal Print- Call of Duty Secret Drop-Series 001', null);
expect('Displate SHARD Secret Drop Series 001 Mini Metal Prints Lot of 4 Sealed', null);
expect('Call of Duty Displate Shard Speed Cola Double Tap Rare', null);
expect('Displate Shard Speed Cola x3', null);
expect('Displate Shard | Halo | Fallout | Call of Duty | Destiny', null);
expect('Sealed Call of Duty Displate Shard Blind Box', null);
expect('Displate Shard Speed Cola', null); // no brand
expect('Diablo Displate Shard Titan', null); // right name, wrong brand

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
