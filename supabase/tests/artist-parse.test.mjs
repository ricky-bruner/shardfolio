// Checks how artist-sync reads Displate's list: npm run test:artists
// Pass a folder of saved pages (v_<page>.html) to try them too:
//   npm run test:artists -- C:/path/to/pages
import fs from 'node:fs';
import path from 'node:path';
import { parseArtistList, parseArtistPage, parseCollectionIndex, parseCollectionList, parseCollectionPage } from '../functions/artist-sync/parse.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(cond ? '  ok  ' : '  FAIL', name, cond ? '' : extra); };
const throws = (name, fn, match) => { try { fn(); ok(name, false, '(no error)'); } catch (e) { ok(name, match.test(e.message), e.message); } };
const page = (data) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { data } } })}</script>`;

const work = (n, over = {}) => ({ internalId: 1, externalId: n, title: ` Moon  ${n} `, orientation: 'vertical', imageCoreUrl: '2026-01-01/ab_cd', ...over });
const artist = { authorId: 7, nick: 'some.artist', displayName: ' Some  Artist ', avatarCoreUrl: '2026-01-01/av.jpg', artworksCount: 40,
  artworks: [work(11), work(12, { orientation: 'horizontal' }), work(13, { imageCoreUrl: 'x" y' }), work(14), work(15)] };

const { total, artists: [a, b] } = parseArtistList(page({ totalCount: 61, artists: [artist, { ...artist, authorId: 8, displayName: '', avatarCoreUrl: null, artworks: null }] }), 2);
ok('reads an artist', total === 61 && a.author_id === 7 && a.display_name === 'Some Artist' && a.artworks_count === 40);
ok('avatar on the CDN', a.avatar_url === 'https://cdn.displate.com/static.displate.com/avatars/2026-01-01/av.jpg');
ok('three artworks, odd images skipped', a.samples.map((s) => s.id).join() === '11,12,14' && a.samples[0].title === 'Moon 11', JSON.stringify(a.samples));
ok('wide art gets the wide picture', a.samples[1].wide && a.samples[1].image_url === 'https://cdn.displate.com/artwork/380x270/2026-01-01/ab_cd.jpg');
ok('place in the whole list', a.position === 31 && b.position === 32);
ok('no name, picture or art is fine', b.display_name === 'some.artist' && b.avatar_url === null && b.samples.length === 0);
ok('one odd artist is skipped', parseArtistList(page({ totalCount: 2, artists: [{ nick: 'x y' }, artist] }), 1).artists.length === 1);
ok('past the end is empty', parseArtistList(page({ totalCount: 0, artists: [] }), 9).artists.length === 0);
throws('a page without data', () => parseArtistList('<html></html>', 1), /no page data/);
throws('a page laid out differently', () => parseArtistList(page({ creators: [] }), 1), /no list/);
throws('nothing readable', () => parseArtistList(page({ totalCount: 1, artists: [{ id: 1 }] }), 1), /no readable/);

const own = (over = {}, meta = {}) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: {
  details: { nick: 'Some.Artist', seoData: { collections: ['Sci-Fi  Café!', '★', 'Posters'] } }, metadata: { totalPagesCount: 2, limit: 108, totalItemsCount: 111, ...meta },
  artworksOwned: [work(21, { labels: ['GIFTING', 'TEXTRA'] }), work(22, { orientation: 'horizontal', title: '', labels: null }), work(23, { imageCoreUrl: 'x" y' })], ...over } } })}</script>`;
const p2 = parseArtistPage(own(), 'some.artist', 2);
ok('reads artworks, odd ones skipped', p2.total === 111 && p2.artworks.map((w) => w.displate_id).join() === '21,22', JSON.stringify(p2));
ok('title, Textra, shape and place', p2.artworks[0].title === 'Moon 21' && p2.artworks[0].textra && !p2.artworks[1].textra && p2.artworks[1].wide && p2.artworks[1].title === 'Untitled' && p2.artworks[0].position === 109);
ok('slugs for the collections it names', p2.collections.join() === 'sci-fi-cafe,posters', p2.collections.join());
ok('knows the last page', p2.last && !parseArtistPage(own(), 'some.artist', 1).last);
ok('no artworks at all is the last page', parseArtistPage(own({ artworksOwned: [] }, { totalPagesCount: 0, totalItemsCount: 0 }), 'some.artist', 1).last);
throws('someone else\'s page', () => parseArtistPage(own(), 'other', 1), /not that artist/);
throws('an artist page laid out differently', () => parseArtistPage(own({ artworksOwned: null }), 'some.artist', 1), /no artworks/);

const col = (over = {}) => page({ name: ' Solar  System ', slug: 'solar-system', author: { nick: 'Some.Artist' }, artworks: [work(31), { title: 'x' }, work(32)],
  metadata: { totalPagesCount: 2, limit: 108, totalItemsCount: 110 }, ...over });
const c2 = parseCollectionPage(col(), 'some.artist', 'solar-system', 2);
ok('reads a collection', c2.name === 'Solar System' && c2.works.join() === '31,32' && c2.first_position === 109 && c2.total === 110 && c2.last, JSON.stringify(c2));
throws('another collection\'s page', () => parseCollectionPage(col(), 'some.artist', 'moons', 1), /not that collection/);
throws('a collection laid out differently', () => parseCollectionPage(col({ metadata: null }), 'some.artist', 'solar-system', 1), /no artworks/);
ok('the index, without the brands\' files', parseCollectionIndex('<loc>https://sitemaps.displate.com/sitemap-collections-licensed1.xml</loc><loc>https://sitemaps.displate.com/sitemap-collections-non-licensed2.xml</loc>').join() === 'https://sitemaps.displate.com/sitemap-collections-non-licensed2.xml');
ok('only the artists asked for', JSON.stringify(parseCollectionList('<loc>https://displate.com/artist/Some.Artist/moons</loc><loc>https://displate.com/artist/other/x</loc>', new Set(['some.artist']))) === '[["some.artist","moons"]]');

const folder = process.argv[2];
if (folder) {
  for (const f of fs.readdirSync(folder).filter((f) => /^v_\d+\.html$/.test(f))) {
    try { const r = parseArtistList(fs.readFileSync(path.join(folder, f), 'utf8'), parseInt(f.slice(2))); ok(`${f}: ${r.artists.length} of ${r.total}`, true); }
    catch (err) { ok(f, false, err.message); }
  }
}
if (folder) {
  for (const f of fs.readdirSync(folder).filter((f) => /^ar_[a-z]{2,}(_\d+)?\.html$/.test(f))) {
    const [, nick, n = '1'] = /^ar_([a-z]+)(?:_(\d+))?/.exec(f);
    try { const r = parseArtistPage(fs.readFileSync(path.join(folder, f), 'utf8'), nick, Number(n)); ok(`${f}: ${r.artworks.length} of ${r.total}, last ${r.last}`, true); }
    catch (err) { ok(f, false, err.message); }
  }
  for (const [f, nick, slug] of [['col1', 'vadimsadovski', 'solar-system'], ['col_mm', 'chungkong', 'minimal-movie-poster'], ['col_yf', 'elliemaplefox', 'your-fantasy']]) {
    try { const r = parseCollectionPage(fs.readFileSync(path.join(folder, f + '.html'), 'utf8'), nick, slug, 1); ok(`${f}: ${r.name}, ${r.works.length} of ${r.total}, last ${r.last}`, true); }
    catch (err) { ok(f, false, err.message); }
  }
  const t = Date.now();
  const n = [1, 2, 3].flatMap((i) => parseCollectionList(fs.readFileSync(path.join(folder, `cs${i}.xml`), 'utf8'), new Set(['vadimsadovski', 'chungkong']))).length;
  ok(`${n} collections in the saved lists, in ${Date.now() - t} ms`, n > 0);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
