// Runs every migration in supabase/migrations on PGlite (real Postgres in
// WASM) with a minimal stand-in for Supabase's auth schema and roles, then
// checks that constraints and row-level security behave as intended.
//
//   npm run test:db
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const migrationFiles = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
const db = new PGlite();

// --- Supabase stand-ins ------------------------------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);

for (const f of migrationFiles) {
  await db.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
  console.log('applied', f);
}

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ok  ', name); }
  else { fail++; console.log('  FAIL', name, extra); }
};
const errs = async (name, sql, match) => {
  try { await db.exec(sql); ok(name, false, '(no error raised)'); }
  catch (e) { ok(name, !match || new RegExp(match, 'i').test(e.message), e.message); }
};
const as = async (role, uid) => {
  await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; set role ${role};`);
};
const asOwner = () => db.exec(`reset role; set request.jwt.claim.sub = '';`);

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const ALICE = '00000000-0000-0000-0000-0000000000a1';
const BOB   = '00000000-0000-0000-0000-0000000000b0';

// --- seed: users (profiles via trigger) and a small catalog --------------------
await db.exec(`
  insert into auth.users (id) values ('${ADMIN}'), ('${ALICE}'), ('${BOB}');
  update public.profiles set role = 'admin', username = 'admin' where id = '${ADMIN}';
  update public.profiles set username = 'alice', is_public = true where id = '${ALICE}';
  update public.profiles set username = 'bob' where id = '${BOB}';

  insert into public.creators (name, code) values ('Cyberpunk 2077', 'CP');
  insert into public.creators (name, code, kind) values ('Some Artist', 'ART', 'artist');
  insert into public.series (drop_type_id, name, code)
    select id, 'Neo Futures Collection', 'NF' from public.drop_types where code = 'SD';
  insert into public.sets (series_id, creator_id, name, slug)
    select s.id, c.id, 'Neo Futures Collection', 'cyberpunk-2077-neo-futures'
    from public.series s, public.creators c where s.code = 'NF' and c.code = 'CP';
  insert into public.designs (set_id, design_no, name) select id, 1, 'Festive at Night City' from public.sets;
  insert into public.designs (set_id, design_no, name) select id, 2, 'Reflection Male V' from public.sets;
  insert into public.shards (design_id, rarity_id, item_code, variant_no)
    select d.id, r.id, 'CP-NF-C1-SD', 1 from public.designs d, public.rarities r where d.design_no = 1 and r.code = 'C';
  insert into public.shards (design_id, rarity_id, item_code, variant_no)
    select d.id, r.id, 'CP-NF-U1-SD', 1 from public.designs d, public.rarities r where d.design_no = 2 and r.code = 'U';
  insert into public.shard_images (shard_id, source, url, is_primary)
    select id, 'displate_cdn', 'https://cdn.displate.com/artwork/270x380/x.jpg', true from public.shards where item_code = 'CP-NF-C1-SD';
`);

console.log('\nprofiles + seed');
ok('profiles created by sign-up trigger',
  (await db.query(`select count(*)::int n from public.profiles`)).rows[0].n === 3);
ok('new profiles start private',
  (await db.query(`select is_public from public.profiles where id = '${BOB}'`)).rows[0].is_public === false);
ok('lookup seeds present',
  (await db.query(`select (select count(*) from public.drop_types)::int d, (select count(*) from public.rarities)::int r`)).rows[0].d === 4);
ok('artist drop type seeded', (await db.query(`select count(*)::int n from public.drop_types where code = 'AD' and name = 'Artist Drop'`)).rows[0].n === 1);
ok('artist drop sorts before event exclusive', (await db.query(`select string_agg(code, ',' order by sort_order) s from public.drop_types`)).rows[0].s === 'SD,LD,AD,EE');

console.log('\nconstraints');
await errs('duplicate item code rejected',
  `insert into public.shards (design_id, rarity_id, item_code, variant_no)
   select d.id, r.id, 'CP-NF-C1-SD', 1 from public.designs d, public.rarities r where d.design_no = 2 and r.code = 'R'`, 'unique');
await errs('same design twice in one rarity rejected',
  `insert into public.shards (design_id, rarity_id, item_code, variant_no)
   select d.id, r.id, 'CP-NF-C9-SD', 9 from public.designs d, public.rarities r where d.design_no = 1 and r.code = 'C'`, 'unique');
await errs('lowercase / malformed item code rejected',
  `update public.shards set item_code = 'cp nf c1' where item_code = 'CP-NF-C1-SD'`, 'check');
await errs('artist credit must be an artist',
  `update public.designs set artist_id = (select id from public.creators where code = 'CP') where design_no = 1`, 'artist');
await db.exec(`update public.designs set artist_id = (select id from public.creators where code = 'ART') where design_no = 1`);
ok('artist credit to an artist accepted', true);
await errs('second primary image rejected',
  `insert into public.shard_images (shard_id, source, url, is_primary)
   select id, 'displate_cdn', 'https://x/y.jpg', true from public.shards where item_code = 'CP-NF-C1-SD'`, 'unique');
await errs('cdn image needs a url',
  `insert into public.shard_images (shard_id, source) select id, 'displate_cdn' from public.shards limit 1`, 'check');
await errs('bad username rejected',
  `update public.profiles set username = 'Has Spaces' where id = '${ALICE}'`, 'check');

const before = (await db.query(`select updated_at from public.shards where item_code = 'CP-NF-U1-SD'`)).rows[0].updated_at;
await new Promise(r => setTimeout(r, 20));
await db.exec(`update public.shards set in_stock = true where item_code = 'CP-NF-U1-SD'`);
const after = (await db.query(`select updated_at from public.shards where item_code = 'CP-NF-U1-SD'`)).rows[0].updated_at;
ok('updated_at trigger bumps timestamp', after > before);

console.log('\nview');
const v = (await db.query(`select * from public.shard_catalog order by item_code`)).rows;
ok('shard_catalog returns both shards', v.length === 2);
ok('shard_catalog joins everything', v[0].creator === 'Cyberpunk 2077' && v[0].drop_type === 'Secret Drop'
  && v[0].rarity === 'Common' && v[0].image_url && v[0].artist === 'Some Artist' && v[0].set_slug);

console.log('\nanonymous visitor');
await as('anon');
ok('anon can read catalog', (await db.query(`select count(*)::int n from public.shard_catalog`)).rows[0].n === 2);
await errs('anon cannot add catalog rows', `insert into public.creators (name, code) values ('X', 'X')`, 'permission|policy');
ok('anon sees only public profiles', (await db.query(`select username from public.profiles order by 1`)).rows.map(r => r.username).join() === 'alice');

console.log('\nsigned-in user (alice)');
await as('authenticated', ALICE);
await errs('user cannot add catalog rows', `insert into public.creators (name, code) values ('X', 'X')`, 'policy');
const upd = await db.query(`update public.shards set in_stock = false returning id`);
ok('user cannot edit catalog rows (0 rows changed)', upd.rows.length === 0);
await errs('user cannot make themselves admin', `update public.profiles set role = 'admin' where id = '${ALICE}'`, 'permission');
await db.exec(`update public.profiles set bio = 'hi' where id = '${ALICE}'`);
ok('user can edit own bio', (await db.query(`select bio from public.profiles where id = '${ALICE}'`)).rows[0].bio === 'hi');
await db.exec(`update public.profiles set showcase_style = 'stacked' where id = '${ALICE}'`);
ok('user can pick a showcase style', (await db.query(`select showcase_style from public.profiles where id = '${ALICE}'`)).rows[0].showcase_style === 'stacked');
await db.exec(`update public.profiles set showcase_style = 'binder' where id = '${ALICE}'`);
ok('newer showcase styles accepted', (await db.query(`select showcase_style from public.profiles where id = '${ALICE}'`)).rows[0].showcase_style === 'binder');
await errs('unknown showcase style rejected', `update public.profiles set showcase_style = 'spiral' where id = '${ALICE}'`, 'check');
const other = await db.query(`update public.profiles set bio = 'hacked' where id = '${BOB}' returning id`);
ok("user cannot edit someone else's profile", other.rows.length === 0);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned, qty_for_trade)
               select '${ALICE}', id, 2, 1 from public.shards where item_code = 'CP-NF-C1-SD'`);
ok('user can add to own collection', true);
await errs('user cannot add to someone else\'s collection',
  `insert into public.user_shards (user_id, shard_id, qty_owned) select '${BOB}', id, 1 from public.shards limit 1`, 'policy');
await db.exec(`insert into public.user_shard_notes (user_id, shard_id, notes)
               select '${ALICE}', id, 'paid too much' from public.shards where item_code = 'CP-NF-C1-SD'`);
ok('user can add a note to own shard', (await db.query(`select count(*)::int n from public.user_shard_notes`)).rows[0].n === 1);
await errs('user cannot add a note for someone else',
  `insert into public.user_shard_notes (user_id, shard_id, notes) select '${BOB}', id, 'x' from public.shards limit 1`, 'policy');
await db.exec(`update public.user_shards set is_favorite = true where user_id = '${ALICE}'`);
ok('user can favorite a shard', (await db.query(`select count(*)::int n from public.user_shards where is_favorite`)).rows[0].n === 1);
await db.exec(`update public.user_shards set favorite_rank = 3 where user_id = '${ALICE}'`);
ok('user can order favorites', (await db.query(`select favorite_rank from public.user_shards where user_id = '${ALICE}'`)).rows[0].favorite_rank === 3);
await errs('only favorites have a favorite order',
  `update public.user_shards set is_favorite = false where user_id = '${ALICE}'`, 'check');
await errs('cannot trade more than owned',
  `update public.user_shards set qty_for_trade = 5 where user_id = '${ALICE}'`, 'check');

console.log('\nprivate collections (bob)');
await as('authenticated', BOB);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned, on_wishlist)
               select '${BOB}', id, 0, true from public.shards where item_code = 'CP-NF-U1-SD'`);
ok('bob sees his own private collection', (await db.query(`select count(*)::int n from public.user_shards where user_id = '${BOB}'`)).rows[0].n === 1);
ok("bob sees alice's public collection", (await db.query(`select count(*)::int n from public.user_shards where user_id = '${ALICE}'`)).rows[0].n === 1);
await as('authenticated', ALICE);
ok("alice cannot see bob's private collection", (await db.query(`select count(*)::int n from public.user_shards where user_id = '${BOB}'`)).rows[0].n === 0);
await as('anon');
ok('anon sees only public collections', (await db.query(`select count(*)::int n from public.user_shards`)).rows[0].n === 1);
await errs('anon cannot read notes', `select * from public.user_shard_notes`, 'permission');
await errs('anon cannot delete accounts', `select public.delete_my_account()`, 'permission');
await as('authenticated', BOB);
ok("notes stay private even on a public collection",
  (await db.query(`select count(*)::int n from public.user_shard_notes`)).rows[0].n === 0);

console.log('\nmisprints');
await as('authenticated', ADMIN);
await db.exec(`insert into public.misprints (shard_id, kind, label, replaced)
               select id, 'shard', 'Festive at Nite City', true from public.shards where item_code = 'CP-NF-C1-SD'`);
ok('admin can add a misprint', (await db.query(`select count(*)::int n from public.misprints`)).rows[0].n === 1);
await errs('unknown misprint kind rejected',
  `insert into public.misprints (shard_id, kind, label) select id, 'sticker', 'x' from public.shards limit 1`, 'enum');
await errs('misprint source must be a https link',
  `update public.misprints set source_url = 'javascript:alert(1)'`, 'check');
await as('authenticated', ALICE);
await errs('user cannot add misprints',
  `insert into public.misprints (shard_id, kind, label) select id, 'box', 'x' from public.shards limit 1`, 'policy');
await db.exec(`insert into public.user_misprints (user_id, misprint_id, quantity) select '${ALICE}', id, 2 from public.misprints`);
ok('user can mark a misprint as owned', (await db.query(`select quantity from public.user_misprints`)).rows[0].quantity === 2);
await errs('misprint quantity must be positive', `update public.user_misprints set quantity = 0`, 'check');
await errs("user cannot add to someone else's misprints",
  `insert into public.user_misprints (user_id, misprint_id) select '${BOB}', id from public.misprints`, 'policy');
await as('authenticated', BOB);
await db.exec(`insert into public.user_misprints (user_id, misprint_id) select '${BOB}', id from public.misprints`);
await as('authenticated', ALICE);
ok("alice cannot see bob's private misprints", (await db.query(`select count(*)::int n from public.user_misprints where user_id = '${BOB}'`)).rows[0].n === 0);
await as('anon');
ok('anon can read misprints', (await db.query(`select count(*)::int n from public.misprints`)).rows[0].n === 1);
ok('anon sees only public owned misprints', (await db.query(`select count(*)::int n from public.user_misprints`)).rows[0].n === 1);
await as('authenticated', BOB);

console.log('\ndelete my account (bob)');
await db.exec(`select public.delete_my_account()`);
await asOwner();
const bobGone = (await db.query(`select (select count(*) from auth.users where id = '${BOB}')::int a,
                          (select count(*) from public.profiles where id = '${BOB}')::int p,
                          (select count(*) from public.user_shards where user_id = '${BOB}')::int u,
                          (select count(*) from public.user_misprints where user_id = '${BOB}')::int m`)).rows[0];
ok('bob account, profile, collection and misprints gone', bobGone.a + bobGone.p + bobGone.u + bobGone.m === 0);
ok('other accounts untouched', (await db.query(`select count(*)::int n from auth.users`)).rows[0].n === 2);

console.log('\nadmin');
await as('authenticated', ADMIN);
await db.exec(`insert into public.creators (name, code) values ('Halo', 'HALO')`);
ok('admin can add catalog rows', (await db.query(`select count(*)::int n from public.creators where code = 'HALO'`)).rows[0].n === 1);
await db.exec(`update public.shards set status = 'retired' where item_code = 'CP-NF-U1-SD'`);
ok('admin can edit catalog rows', (await db.query(`select status from public.shards where item_code = 'CP-NF-U1-SD'`)).rows[0].status === 'retired');
await db.exec(`update public.series set status = 'teased' where code = 'NF'`);
ok('series can be teased', (await db.query(`select status from public.series where code = 'NF'`)).rows[0].status === 'teased');
await db.exec(`update public.series set status = 'announced' where code = 'NF'`);
ok('announced still allowed', (await db.query(`select status from public.series where code = 'NF'`)).rows[0].status === 'announced');
await db.exec(`update public.series set status = 'released' where code = 'NF'`);
await errs('collected shard cannot be deleted (use status instead)',
  `delete from public.shards where item_code = 'CP-NF-C1-SD'`, 'foreign key');
await db.exec(`update public.shard_images set status = 'removed'`);
await as('anon');
ok('removed images hidden from visitors', (await db.query(`select count(*)::int n from public.shard_images`)).rows[0].n === 0);

await asOwner();
console.log('\nsign-up: deleting an account removes profile and collection');
await db.exec(`delete from auth.users where id = '${ALICE}'`);
const gone = (await db.query(`select (select count(*) from public.profiles where id = '${ALICE}')::int p,
                          (select count(*) from public.user_shards where user_id = '${ALICE}')::int u,
                          (select count(*) from public.user_shard_notes where user_id = '${ALICE}')::int n`)).rows[0];
ok('alice profile, collection and notes gone', gone.p + gone.u + gone.n === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
