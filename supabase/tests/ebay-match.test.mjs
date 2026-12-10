// Checks how eBay listing titles are matched to shards (ebay-sync/match.ts),
// using titles like ones seen on eBay.
//
//   npm run test:match
import { matcher } from '../functions/ebay-sync/match.ts';

let n = 0;
const s = (creator, display_name, rarity_code, design_id, aliases = []) =>
  ({ shard_id: ++n, item_code: `T-${n}-SD`, design_id, design_name: display_name, display_name, creator, rarity_code, aliases });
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
];
const m = matcher(catalog);
const name = (t) => { const r = m(t); return r ? catalog.find((c) => c.shard_id === r.shard_id).display_name + ' ' + catalog.find((c) => c.shard_id === r.shard_id).rarity_code : null; };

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
expect('Displate Shard Secret Drop Destiny Titan', 'Titan Emblem C');
expect('Fallout Displate NUKA ORANGE Shard Official Target Exclusive', 'Nuka Cola Orange C');
expect('Cyberpunk 2077 Displate Shard Talia Yang Rare Holo', 'Talia Yang R');
expect('Displate Shard StarCraft Series 001 - Mengsk Addresses Terran Forces Revealed', 'Mengsk Addresses the Terran Forces C');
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
