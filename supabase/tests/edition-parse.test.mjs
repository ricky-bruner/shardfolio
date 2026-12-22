// Checks how edition-sync reads Displate's pages: npm run test:editions
// Pass a folder of saved pages (<id>.html) to try them too:
//   npm run test:editions -- C:/path/to/pages
import fs from 'node:fs';
import path from 'node:path';
import { parseEditionPage, parseSitemap, parseSitemapIndex } from '../functions/edition-sync/parse.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(cond ? '  ok  ' : '  FAIL', name, cond ? '' : extra); };
const throws = (name, fn, match) => { try { fn(); ok(name, false, '(no error)'); } catch (e) { ok(name, match.test(e.message), e.message); } };

const NOW = Date.parse('2026-12-22T12:00:00Z');
const general = {
  artworkId: 42, title: ' Moon  Fox ', type: 'ultra', format: 'L', size: 300, amountLeft: 7, status: 'active', orientation: 'vertical',
  startDate: '2026-12-01T23:00:00Z', endDate: '2027-01-09T23:00:00Z', author: { name: 'Some Artist', nick: 'someartist', isLicensed: false },
  sizes: [{ unit: 'cm', text: '67.5 cm / 48 cm' }, { unit: 'inch', text: "26.6'' / 18.9''" }],
  price: { currency: 'USD', amountInCurrency: 29900 }, images: { artwork: { coreUrl: '2026-11-01/ab_cd' } }, texts: { features: ['3D-printed fox', ''] },
};
const page = (over = {}, others = {}) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { limitedEdition: { general: { ...general, ...over }, otherLimitedEditions: others } } } })}</script></html>`;
const read = (over, others) => parseEditionPage(page(over, others), 42, NOW);

const { edition: e } = read();
ok('reads the facts', e.title === 'Moon Fox' && e.tier === 'ultra' && e.run_size === 300 && e.long_cm === 67.5 && e.short_cm === 48
  && e.price_cents === 29900 && e.features.length === 1 && e.status === 'active' && e.orientation === 'portrait', JSON.stringify(e));
ok('image on the CDN at 560 wide', e.image_url === 'https://cdn.displate.com/static.displate.com/560x784/limited/2026-11-01/ab_cd.jpg');
ok('sold out', read({ amountLeft: 0, status: 'sold_out' }).edition.status === 'sold_out');
ok('upcoming', read({ startDate: '2027-01-01T23:00:00Z', status: 'coming_soon', amountLeft: 0 }).edition.status === 'upcoming');
ok('ended with copies left', read({ endDate: '2026-12-20T23:00:00Z' }).edition.status === 'ended');
ok('other current drops', JSON.stringify(read({}, { active: [{ artworkId: 5 }, { artworkId: 42 }], comingSoon: [{ artworkId: 6 }] }).others) === '[5,6]');
throws('a page without data', () => parseEditionPage('<html></html>', 42), /no page data/);
throws('another edition', () => parseEditionPage(page(), 43), /no edition/);
throws('an unknown type', () => read({ type: 'mega' }), /unknown type "mega"/);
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
