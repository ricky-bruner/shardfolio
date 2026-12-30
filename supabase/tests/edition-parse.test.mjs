// Checks how edition-sync reads Displate's pages: npm run test:editions
// Pass a folder of saved pages (<id>.html) to try them too:
//   npm run test:editions -- C:/path/to/pages
import fs from 'node:fs';
import path from 'node:path';
import { editionLamps, editionLights, listedLamps } from '../../src/lib/edition-finishes.ts';
import { parseEditionPage, parseSitemap, parseSitemapIndex } from '../functions/edition-sync/parse.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(cond ? '  ok  ' : '  FAIL', name, cond ? '' : extra); };
const throws = (name, fn, match) => { try { fn(); ok(name, false, '(no error)'); } catch (e) { ok(name, match.test(e.message), e.message); } };

const NOW = Date.parse('2026-12-22T12:00:00Z');
const general = {
  artworkId: 42, title: ' Moon  Fox ', type: 'ultra', format: 'L', size: 300, amountLeft: 7, status: 'active', orientation: 'vertical',
  startDate: '2026-12-01T23:00:00Z', endDate: '2027-01-09T23:00:00Z', author: { name: 'Some Artist', nick: 'someartist', isLicensed: false },
  sizes: [{ unit: 'cm', text: '67.5 cm / 48 cm' }, { unit: 'inch', text: "26.6'' / 18.9''" }],
  price: { currency: 'USD', amountInCurrency: 29900 }, images: { artwork: { coreUrl: '2026-11-01/ab_cd' }, product: [{ coreUrl: '2026-11-01/p1' }, { coreUrl: 'x" y' }, {}], detail: [{ coreUrl: '2026-11-01/d1' }] }, texts: { features: ['3D-printed fox', ''] },
};
const page = (over = {}, others = {}) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { limitedEdition: { general: { ...general, ...over }, otherLimitedEditions: others } } } })}</script></html>`;
const read = (over, others) => parseEditionPage(page(over, others), 42, NOW);

const { edition: e } = read();
ok('reads the facts', e.title === 'Moon Fox' && e.tier === 'ultra' && e.run_size === 300 && e.long_cm === 67.5 && e.short_cm === 48
  && e.price_cents === 29900 && e.features.length === 1 && e.status === 'active' && e.orientation === 'portrait', JSON.stringify(e));
ok('image on the CDN at 560 wide', e.image_url === 'https://cdn.displate.com/static.displate.com/560x784/limited/2026-11-01/ab_cd.jpg');
ok('photos on the CDN, odd ones skipped', e.photos.join() === ['1200x1200/limited/2026-11-01/p1', '600x600/limited/2026-11-01/d1'].map((p) => `https://cdn.displate.com/static.displate.com/${p}.jpg`).join(), e.photos.join());
ok('no photos is fine', read({ images: { artwork: { coreUrl: 'a/b' } } }).edition.photos.length === 0);
ok('sold out', read({ amountLeft: 0, status: 'sold_out' }).edition.status === 'sold_out');
ok('upcoming', read({ startDate: '2027-01-01T23:00:00Z', status: 'coming_soon', amountLeft: 0 }).edition.status === 'upcoming');
ok('early access: selling the day before', read({ startDate: '2026-12-23T11:00:00Z', status: 'upcoming' }).edition.status === 'early');
ok('nothing sold yet is still upcoming', read({ startDate: '2026-12-23T11:00:00Z', status: 'upcoming', amountLeft: 300 }).edition.status === 'upcoming');
ok('some set aside weeks ahead is not early access', read({ startDate: '2027-01-20T23:00:00Z', status: 'upcoming' }).edition.status === 'upcoming');
ok('ended with copies left', read({ endDate: '2026-12-20T23:00:00Z' }).edition.status === 'ended');
const lights = (...f) => editionLights(f).map((l) => l.effect).join('+');
ok('finishes: the two strongest', lights('Selective gloss varnish', 'Metallic background', 'Golden glitter finish', 'Silver holo background') === 'holo+glitter');
ok('finishes: colors', editionLights(['Red glitter detailing'])[0].tint !== editionLights(['Golden glitter finish'])[0].tint);
ok('finishes: a character is not a finish', lights('3D-printed Silver Surfer') === 'soft');
ok('finishes: nothing only seen in the dark', lights('UV magenta underprint', 'UV glitter', 'Glows in the dark', 'Phosphorescent varnish') === 'soft');
const lamp = (...f) => { const l = listedLamps(f); return (l.glow ? 'glow' : '') + (l.uv ? 'uv' : ''); };
ok('lamps: glow', ['Glows in the dark', 'Glow-in-the dark effect', 'Phosphorescent varnish', 'Skulls that glow in the dark'].every((f) => lamp(f) === 'glow'));
ok('lamps: blacklight', ['Blacklight effect', 'Selective UV varnish', 'Printed with neon inks', 'Glows under black light', 'Underprint glows in UV light', 'Glowing UV orange underprint'].every((f) => lamp(f) === 'uv'));
ok('lamps: neither', lamp('Officially licensed DARK SOULS', 'Glossy dark waters', 'Neon pink glow') === '');
const real = (o) => Object.entries(editionLamps({ features: ['Blacklight finish'], glow_photo: null, uv_photo: null, ...o })).filter(([, on]) => on).map(([k]) => k).join();
ok('lamps: what an admin picked wins', real({}) === 'uv' && real({ glow_photo: 'x' }) === 'glow,uv' && real({ glow_photo: 'x', uv_photo: '' }) === 'glow' && real({ uv_photo: '' }) === '');
ok('other current drops', JSON.stringify(read({}, { active: [{ artworkId: 5 }, { artworkId: 42 }], comingSoon: [{ artworkId: 6 }] }).others) === '[5,6]');
throws('a page without data', () => parseEditionPage('<html></html>', 42), /no page data/);
throws('another edition', () => parseEditionPage(page(), 43), /no edition/);
throws('an unknown type', () => read({ type: 'mega' }), /unknown type "mega"/);
const fair = (main) => read({ type: 'event_exclusive', texts: { main } }).edition;
ok('an event exclusive is an LE, with its event', fair('Available in our booth SH1008, Anime Expo, 3-6 July').tier === 'standard' && fair('At Anime Expo, 3-6 July').event === 'Anime Expo 2026'
  && fair('From the Outer Rim to San Diego Comic-Con 2025').event === 'San Diego Comic-Con 2026' && fair('Come see us').event === 'an event' && e.event === null);
throws('no run size', () => read({ size: null }), /run size/);
throws('an odd image path', () => read({ images: { artwork: { coreUrl: '../x?y' } } }), /image/);
ok('sitemaps', parseSitemapIndex('<loc>https://sitemaps.displate.com/sitemap-products-limited-2021-01-1.xml</loc><loc>https://sitemaps.displate.com/sitemap-products-limited-2020-04-1.xml</loc><loc>https://evil.example/a.xml</loc>').join().endsWith('2021-01-1.xml')
  && parseSitemap('<loc>https://displate.com/limited-edition/displate/7</loc><loc>https://displate.com/limited-edition/displate/7</loc>').join() === '7');

const folder = process.argv[2];
if (folder) {
  for (const f of fs.readdirSync(folder).filter((f) => /^\d+\.html$/.test(f))) {
    try { parseEditionPage(fs.readFileSync(path.join(folder, f), 'utf8'), parseInt(f)); ok(f, true); }
    catch (err) { ok(f, false, err.message); }
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
