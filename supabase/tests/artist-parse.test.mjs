// Checks how artist-sync reads Displate's list: npm run test:artists
// Pass a folder of saved pages (v_<page>.html) to try them too:
//   npm run test:artists -- C:/path/to/pages
import fs from 'node:fs';
import path from 'node:path';
import { parseArtistList } from '../functions/artist-sync/parse.ts';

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

const folder = process.argv[2];
if (folder) {
  for (const f of fs.readdirSync(folder).filter((f) => /^v_\d+\.html$/.test(f))) {
    try { const r = parseArtistList(fs.readFileSync(path.join(folder, f), 'utf8'), parseInt(f.slice(2))); ok(`${f}: ${r.artists.length} of ${r.total}`, true); }
    catch (err) { ok(f, false, err.message); }
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
