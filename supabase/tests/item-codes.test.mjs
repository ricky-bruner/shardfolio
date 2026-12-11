// Item codes and slugs the admin page gives new sets.
//
//   npm run test:codes
import { itemCodes, setSlug } from '../../src/lib/itemCodes.ts';

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('  ok  ', name); }
  else { fail++; console.log('  FAIL', name, '\n    got ', got, '\n    want', want); }
};
const codes = (x) => x.map((d) => d.map((s) => s.code));

eq('a Secret Drop counts each rarity on its own',
  codes(itemCodes({ brand: 'CP', series: 'NF', dropType: 'SD' }, [['C'], ['C'], ['C'], ['R'], ['R'], ['U']], [])),
  [['CP-NF-C1-SD'], ['CP-NF-C2-SD'], ['CP-NF-C3-SD'], ['CP-NF-R1-SD'], ['CP-NF-R2-SD'], ['CP-NF-U1-SD']]);
eq('a second set in a series carries on from the codes in use',
  codes(itemCodes({ brand: 'CP', series: 'NF', dropType: 'SD' }, [['C'], ['R'], ['U']],
    ['CP-NF-C1-SD', 'CP-NF-C3-SD', 'CP-NF-R2-SD', 'CP-NF-U1-SD', 'AR-NF-C9-SD', 'CP-NF-C7-LD'])),
  [['CP-NF-C4-SD'], ['CP-NF-R3-SD'], ['CP-NF-U2-SD']]);
eq('a Limited Drop numbers each design the same in every rarity',
  codes(itemCodes({ brand: 'WH', series: 'CTD', dropType: 'LD' }, [['C', 'R', 'U'], ['C', 'R', 'U']], [])),
  [['WH-CTD-C1-LD', 'WH-CTD-R1-LD', 'WH-CTD-U1-LD'], ['WH-CTD-C2-LD', 'WH-CTD-R2-LD', 'WH-CTD-U2-LD']]);
eq('variant numbers come with the codes',
  itemCodes({ brand: 'EMF', series: 'S01', dropType: 'AD' }, [['R'], ['R']], []).flat().map((s) => s.variant),
  [1, 2]);
eq('slugs drop a repeated brand',
  [setSlug('Star Wars', 'Star Wars Stained Glass'), setSlug('Cyberpunk 2077', 'Neo Futures Collection'), setSlug('Halo', 'Halo'), setSlug("Dungeons & Dragons", "D&D Character's Drop")],
  ['star-wars-stained-glass', 'cyberpunk-2077-neo-futures-collection', 'halo', 'dungeons-and-dragons-d-and-d-characters-drop']);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
