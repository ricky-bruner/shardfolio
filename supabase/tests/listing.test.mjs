// The eBay listings the listing helper writes.
//
//   npm run test:listing
import { buildListing, finishPhrase, features, listingTitle, shardOdds, STARTER_DEFAULTS } from '../../src/lib/listing.ts';

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('  ok  ', name); }
  else { fail++; console.log('  FAIL', name, '\n    got ', got, '\n    want', want); }
};
const has = (name, text, part) => eq(name, text.includes(part) ? part : text, part);
const lacks = (name, text, part) => eq(name, text.includes(part) ? part : null, null);

const ciri = {
  item_code: 'WIT-FAN-R1-SD', display_name: 'Ciri', rarity_code: 'R', finish: 'textured + holo',
  set_name: 'Fantasy Collection', series_name: 'Fantasy Collection', drop_type: 'Secret Drop',
  drop_type_code: 'SD', creator: 'The Witcher', artist: null, release_date: '2026-03-01',
};
const SD_SET = ['C', 'C', 'C', 'R', 'R', 'U'];
const witcher = { ebay_category: 'Video Game Merchandise', ebay_specifics: { 'Video Game Series': 'The Witcher', 'Video Game Name': 'Witcher 3: Wild Hunt' } };
const listing = (shard, extra = {}) => buildListing({
  shard, setRarities: SD_SET, brand: witcher, storePrice: 14.99, condition: 'open_box', defaults: STARTER_DEFAULTS, ...extra,
});

console.log('\ntitle');
eq('follows how sellers title shards', listingTitle(ciri), 'The Witcher Displate Shard Ciri Rare Secret Drop Fantasy Collection');
const long = { ...ciri, creator: 'Warhammer 40,000', display_name: 'Adeptus Custodes Shield-Captain', series_name: 'Iconic Heroes of the Imperium Collection' };
eq('drops the series, then the drop type, to fit 80 characters', listingTitle(long),
  'Warhammer 40,000 Displate Shard Adeptus Custodes Shield-Captain Rare Secret Drop');
eq('never runs past 80', listingTitle({ ...long, display_name: 'x'.repeat(90) }).length <= 80, true);
eq('Ultra-Rare is written the way buyers search', listingTitle({ ...ciri, rarity_code: 'U' }).includes('Ultra Rare'), true);

console.log('\nfinish and odds');
eq('a holo finish reads naturally', finishPhrase('textured + holo'), 'a textured finish with holographic foil');
eq('a plain finish', finishPhrase('3D textured'), 'a 3D textured finish');
eq('features come from the finish', features('textured + holo + gold'), ['Gold', 'Holo', 'Metal', 'Textured']);
eq('each of two Rares is a 4% chance, 25 boxes', [shardOdds('R', SD_SET).p, shardOdds('R', SD_SET).boxes], [0.04, 25]);
eq('the one Ultra-Rare is 2%, 50 boxes', shardOdds('U', SD_SET).boxes, 50);
eq('each of three Commons turns up about 1 box in 3', shardOdds('C', SD_SET).boxes, 3);

console.log('\nSecret Drop listing');
const l = listing(ciri);
eq('item specifics', l.specifics, [
  ['Brand', 'Displate'], ['Model', 'Secret Drop'], ['Year Manufactured', '2026'],
  ['Video Game Series', 'The Witcher'], ['Video Game Name', 'Witcher 3: Wild Hunt'],
  ['Country of Origin', 'Poland'], ['Type', 'Metal'], ['Features', 'Holo, Metal, Textured'], ['Product Line', 'Fantasy Collection'],
]);
eq('category and condition', [l.category, l.condition], ['Video Game Merchandise', 'Open box']);
has('heading', l.description, 'RARE DISPLATE SHARD – THE WITCHER "CIRI"\nWIT-FAN-R1-SD - Fantasy Collection – Secret Drop');
has('summary with pull rate and finish', l.description,
  'This is the Rare (8% pull rate) shard from The Witcher\'s Fantasy Collection, featuring the "Ciri" art. It has a textured finish with holographic foil.');
has('set make-up from the set itself', l.description, 'Each series has 6 designs: 3 Commons, 2 Rares and 1 Ultra Rare, with pull rates of 90% / 8% / 2%.');
has('price math for a Rare', l.description, "That's an average of 25 blind boxes, about $375 at retail, to pull this exact shard.");
has('the collector\'s own condition text', l.description, 'CONDITION\n' + STARTER_DEFAULTS.condition);
has('bold headings for eBay', l.descriptionHtml, '<b>WHY THIS PRICE</b>');
const ultra = listing({ ...ciri, rarity_code: 'U' }).description;
has('an Ultra-Rare costs 50 boxes', ultra, 'about $750 at retail');
has('and is the only one of its rarity', ultra, 'The Ultra Rare is a 2% chance per box. That');
has('an 8%, not a 8%', l.description, 'with an 8% combined pull rate');
const common = listing({ ...ciri, rarity_code: 'C' }).description;
has('a Common only gives its odds', common, 'Each Common turns up in about 1 box in 3.');
lacks('with no retail math', common, 'about $');
has('no series price falls back to $14.99 a box', listing(ciri, { storePrice: null }).description, 'about $375 at retail');

console.log('\nother drops');
const ld = listing({ ...ciri, drop_type: 'Limited Drop', drop_type_code: 'LD', item_code: 'CP-CE2-R1-LD' }).description;
has('Limited Drops sell out', ld, 'They typically sell out within minutes of release.');
lacks('and have no pull rates', ld, 'pull rate');
has('Event Exclusives name the event', listing({ ...ciri, drop_type: 'Event Exclusive', drop_type_code: 'EE', series_name: 'GDC 2026' }).description,
  'sold only at the event they\'re made for: GDC 2026.');

console.log('\nthe collector\'s wording');
const blank = listing(ciri, { defaults: { seller_notes: '', condition: '', shipping: '', closing: '' } }).description;
lacks('empty sections are left out', blank, 'SHIPPING');
eq('seller notes stay within eBay\'s limit', listing(ciri, { defaults: { ...STARTER_DEFAULTS, seller_notes: 'x'.repeat(1200) } }).sellerNotes.length, 1000);
eq('no brand details: no category, no franchise specifics',
  listing(ciri, { brand: { ebay_category: null, ebay_specifics: {} } }).specifics.some(([k]) => k.startsWith('Video Game')), false);
has('HTML is escaped', listing({ ...ciri, display_name: 'A <b> & C' }).descriptionHtml, 'A &lt;b&gt; &amp; C');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
