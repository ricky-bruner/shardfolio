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
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, created_at timestamptz default now(),
    last_sign_in_at timestamptz, banned_until timestamptz);
  create table auth.sessions (id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users (id) on delete cascade);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  -- Supabase's pg_cron, pg_net and Vault, as far as the syncs use them. Their tables have
  -- every column the real ones do: a missing one hides a clash with a function's variables.
  create schema cron;
  create table cron.job (jobid bigint primary key, jobname text, schedule text, command text, active boolean default true,
    nodename text, nodeport integer, database text, username text);
  create function cron.alter_job(job_id bigint, schedule text default null, command text default null) returns void language sql as
    $$ update cron.job j set schedule = coalesce($2, j.schedule), command = coalesce($3, j.command) where j.jobid = $1 $$;
  insert into cron.job values (1, 'ebay-sync', '17 * * * *', 'old'), (2, 'edition-sync', '11 * * * *', 'old'),
    (3, 'artist-sync', '1-59/10 * * * *', 'old'), (4, 'plate-link-check', '41 * * * *', 'old');
  create schema net;
  create table net.calls (id bigint generated always as identity, url text, headers jsonb);
  create table net._http_response (id bigint, status_code integer, content text, timed_out boolean, error_msg text,
    created timestamptz default now(), content_type text, headers jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
    timeout_milliseconds integer default 5000) returns bigint language sql as
    $$ insert into net.calls (url, headers) values ($1, $4) returning id $$;
  create schema vault;
  create table vault.decrypted_secrets (name text, decrypted_secret text, id uuid, description text, secret text,
    key_id uuid, nonce bytea, created_at timestamptz, updated_at timestamptz);
  insert into vault.decrypted_secrets values ('edition_sync_url', 'https://x.example/functions/v1/edition-sync'), ('edition_sync_secret', 'shh');
  -- Like Supabase: new tables, sequences and functions in public are fully
  -- granted to anon and authenticated unless a migration revokes them.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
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

  insert into public.creators (name, code, displate_brand_slug) values ('Cyberpunk 2077', 'CP', 'cyberpunk-2077');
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
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned, qty_for_trade, offer)
               select '${ALICE}', id, 2, 1, 'trade' from public.shards where item_code = 'CP-NF-C1-SD'`);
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
ok('anon cannot read notes', (await db.query(`select count(*)::int n from public.user_shard_notes`)).rows[0].n === 0);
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
await db.exec(`insert into public.misprints (shard_id, kind, label) select id, 'prototype', 'Textra XS' from public.shards where item_code = 'CP-NF-C1-SD'`);
ok('a prototype can be listed too', (await db.query(`delete from public.misprints where kind = 'prototype' returning label`)).rows[0].label === 'Textra XS');
await errs('pictures must be our own',
  `update public.misprints set pictures = '{https://static.displate.com/x.jpg}'`, 'check');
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

console.log('\nset ideas');
await asOwner();
await db.exec(`
  -- 1-6: licensed Cyberpunk designs; 11-13 by one artist; 21 by another; 31 another brand.
  insert into public.design_refs (displate_id, name, artist_name, artist_nick, brand_slug, brand_name, image_url)
  select g, 'Design ' || g, 'Cyberpunk 2077 Official', 'cyberpunk', 'cyberpunk-2077', 'Cyberpunk 2077 Official', 'https://cdn.displate.com/artwork/857x1200/d' || g || '.jpg'
  from generate_series(1, 6) g;
  insert into public.design_refs (displate_id, name, artist_name, artist_nick, image_url)
  select g, 'Art ' || g, 'Some Artist', 'someartist', 'https://cdn.displate.com/artwork/857x1200/a' || g || '.jpg'
  from generate_series(11, 13) g;
  insert into public.design_refs (displate_id, name, artist_name, artist_nick, image_url)
  values (21, 'Other art', 'Other Artist', 'otherartist', 'https://cdn.displate.com/artwork/857x1200/o.jpg');
  insert into public.design_refs (displate_id, name, artist_name, artist_nick, brand_slug, brand_name, image_url)
  values (31, 'Ciri', 'Witcher 3', 'witcher3', 'the-witcher', 'Witcher 3', 'https://cdn.displate.com/artwork/857x1200/w.jpg');
`);
const SD = `(select id from public.drop_types where code = 'SD')`;
const EE = `(select id from public.drop_types where code = 'EE')`;
const ref = (n) => `(select id from public.design_refs where displate_id = ${n})`;
await as('authenticated', ALICE);
await errs('users cannot add designs directly',
  `insert into public.design_refs (displate_id, name, image_url) values (99, 'x', 'https://cdn.displate.com/x.jpg')`, 'permission denied|row-level security');
const ideaA = (await db.query(`insert into public.set_ideas (author_id, title, theme, drop_type_id)
  values ('${ALICE}', 'Neon Folklore', 'Old myths, city lights', ${SD}) returning id`)).rows[0].id;
await errs('cannot post an idea as someone else',
  `insert into public.set_ideas (author_id, title, drop_type_id) values ('${BOB}', 'x', ${SD})`, 'row-level security');
await errs('cannot publish with empty slots',
  `update public.set_ideas set status = 'published' where id = ${ideaA}`, 'fill every slot');
await db.exec(`insert into public.set_idea_slots (idea_id, position, shard_id)
  select ${ideaA}, 1, id from public.shards where item_code = 'CP-NF-C1-SD'`);
await errs('same artwork twice in one idea is refused',
  `insert into public.set_idea_slots (idea_id, position, shard_id)
   select ${ideaA}, 2, id from public.shards where item_code = 'CP-NF-C1-SD'`, 'unique');
await errs('a slot needs exactly one artwork',
  `insert into public.set_idea_slots (idea_id, position) values (${ideaA}, 2)`, 'check');
await errs('brand ideas refuse independent artists',
  `insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${ideaA}, 2, ${ref(11)})`, 'one licensed brand');
await errs('brand ideas refuse other brands',
  `insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${ideaA}, 2, ${ref(31)})`, 'same brand');
for (let p = 2; p <= 6; p++)
  await db.exec(`insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${ideaA}, ${p}, ${ref(p)})`);
ok('catalog shard and Displate designs of one brand mix', (await db.query(`select count(*)::int n from public.set_idea_slots where idea_id = ${ideaA}`)).rows[0].n === 6);
const AD = `(select id from public.drop_types where code = 'AD')`;
const adIdea = (await db.query(`insert into public.set_ideas (author_id, title, drop_type_id) values ('${ALICE}', 'Artist set', ${AD}) returning id`)).rows[0].id;
await errs('artist ideas refuse licensed designs',
  `insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${adIdea}, 1, ${ref(1)})`, 'independent artists');
await errs('artist ideas refuse a second artist, even in one statement',
  `insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${adIdea}, 1, ${ref(11)}), (${adIdea}, 2, ${ref(21)})`, 'same artist');
await db.exec(`insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${adIdea}, 1, ${ref(11)}), (${adIdea}, 2, ${ref(12)})`);
ok('one artist fills an artist idea', (await db.query(`select count(*)::int n from public.set_idea_slots where idea_id = ${adIdea}`)).rows[0].n === 2);
await errs('switching an artist idea to a brand drop type is refused',
  `update public.set_ideas set drop_type_id = ${SD} where id = ${adIdea}`, 'clear the slots');
ok('card names the artist', (await db.query(`select maker_kind, maker_name from public.set_idea_cards where id = ${adIdea}`)).rows[0].maker_name === 'Some Artist');
await db.exec(`delete from public.set_ideas where id = ${adIdea}`);
await errs('cannot set published_at yourself', `update public.set_ideas set published_at = now() where id = ${ideaA}`, 'permission denied');
await errs('cannot hide your own idea', `update public.set_ideas set hidden = true where id = ${ideaA}`, 'permission denied');
await as('anon');
ok('drafts are private', (await db.query(`select count(*)::int n from public.set_idea_cards`)).rows[0].n === 0);
await as('authenticated', ALICE);
await db.exec(`update public.set_ideas set status = 'published' where id = ${ideaA}`);
ok('publishing stamps published_at', (await db.query(`select published_at from public.set_ideas where id = ${ideaA}`)).rows[0].published_at !== null);
await db.exec(`update public.set_idea_slots set design_ref_id = ${ref(1)} where idea_id = ${ideaA} and position = 2`);
ok('slots are locked once published', (await db.query(`select design_ref_id = ${ref(2)} as same from public.set_idea_slots where idea_id = ${ideaA} and position = 2`)).rows[0].same === true);
const rows = (await db.query(`select count(*)::int n from public.set_idea_slots where idea_id = ${ideaA}`)).rows[0].n;
await db.exec(`delete from public.set_idea_slots where idea_id = ${ideaA}`);
ok('published slots cannot be removed', (await db.query(`select count(*)::int n from public.set_idea_slots where idea_id = ${ideaA}`)).rows[0].n === rows && rows === 6);
const eeIdea = (await db.query(`insert into public.set_ideas (author_id, title, drop_type_id) values ('${ALICE}', 'Five', ${EE}) returning id`)).rows[0].id;
await errs('event exclusive ideas have five slots',
  `insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${eeIdea}, 6, ${ref(1)})`, 'fewer slots');
await errs('cannot like your own idea',
  `insert into public.set_idea_likes (user_id, idea_id) values ('${ALICE}', ${ideaA})`, 'row-level security');

await as('anon');
const card = (await db.query(`select * from public.set_idea_cards`)).rows;
ok('visitors see published ideas only', card.length === 1 && card[0].id === ideaA);
ok('card names the catalog brand', card[0].maker_kind === 'brand' && card[0].maker_name === 'Cyberpunk 2077');
ok('card shows author, drop type and likes', card[0].author_username === 'alice' && card[0].drop_type_code === 'SD' && card[0].like_count === 0 && card[0].is_mine === false);
ok('visitors see published slots', (await db.query(`select count(*)::int n from public.set_idea_slots`)).rows[0].n === 6);
await errs('visitors cannot read likes', `select * from public.set_idea_likes`, 'permission denied');

await as('authenticated', BOB);
await db.exec(`insert into public.set_idea_likes (user_id, idea_id) values ('${BOB}', ${ideaA})`);
const bobCard = (await db.query(`select like_count, liked_by_me from public.set_idea_cards where id = ${ideaA}`)).rows[0];
ok('likes are counted', bobCard.like_count === 1 && bobCard.liked_by_me === true);
await errs('cannot like a draft',
  `insert into public.set_idea_likes (user_id, idea_id) values ('${BOB}', ${eeIdea})`, 'row-level security');
await db.exec(`update public.set_ideas set title = 'Hijacked' where id = ${ideaA}`);
await db.exec(`delete from public.set_ideas where id = ${ideaA}`);
await as('anon');
ok('others cannot edit or delete an idea', (await db.query(`select title from public.set_idea_cards where id = ${ideaA}`)).rows[0]?.title === 'Neon Folklore');

await as('authenticated', BOB);
await db.exec(`insert into public.set_idea_reports (idea_id, reporter_id, reason) values (${ideaA}, '${BOB}', 'Not shard art')`);
ok('reporters cannot read reports', (await db.query(`select count(*)::int n from public.set_idea_reports`)).rows[0].n === 0);
await errs('only admins can hide ideas', `select public.set_idea_hidden(${ideaA}, true)`, 'only admins');
// Bob's profile is private, but publishing shows his username.
const ideaB = (await db.query(`insert into public.set_ideas (author_id, title, drop_type_id) values ('${BOB}', 'Bob set', ${EE}) returning id`)).rows[0].id;
for (let p = 1; p <= 5; p++)
  await db.exec(`insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${ideaB}, ${p}, ${ref(p)})`);
await asOwner();
await db.exec(`update public.profiles set username = null where id = '${BOB}'`);
await as('authenticated', BOB);
await errs('a username is needed to publish', `update public.set_ideas set status = 'published' where id = ${ideaB}`, 'username');
await asOwner();
await db.exec(`update public.profiles set username = 'bob' where id = '${BOB}'`);
await as('authenticated', BOB);
await db.exec(`update public.set_ideas set status = 'published' where id = ${ideaB}`);
await as('anon');
ok('private profiles still show their username on ideas', (await db.query(`select author_username from public.set_idea_cards where id = ${ideaB}`)).rows[0]?.author_username === 'bob');
ok('private profile itself stays hidden', (await db.query(`select count(*)::int n from public.profiles where id = '${BOB}'`)).rows[0].n === 0);

await as('authenticated', ADMIN);
ok('admins read reports', (await db.query(`select count(*)::int n from public.set_idea_reports`)).rows[0].n === 1);
await db.exec(`select public.set_idea_hidden(${ideaA}, true)`);
await as('anon');
ok('hidden ideas disappear', (await db.query(`select count(*)::int n from public.set_idea_cards where id = ${ideaA}`)).rows[0].n === 0);
await as('authenticated', ALICE);
ok('authors still see their hidden idea', (await db.query(`select hidden from public.set_idea_cards where id = ${ideaA}`)).rows[0]?.hidden === true);

await as('authenticated', BOB);
let capped = false;
try {
  for (let i = 0; i < 20; i++)
    await db.exec(`insert into public.set_ideas (author_id, title, drop_type_id) values ('${BOB}', 'Spam ${i}', ${SD})`);
} catch (e) { capped = /too many/i.test(e.message); }
ok('at most 20 new ideas a day', capped);
await db.exec(`delete from public.set_ideas where title like 'Spam %'`);

console.log('\ncollector cards (community directory)');
await as('anon');
const cardsOf = async () => (await db.query(`select * from public.collector_cards order by username`)).rows;
let cards = await cardsOf();
ok('only public collectors are listed', cards.map(c => c.username).join(',') === 'alice');
ok('counts owned and duplicate shards', cards[0].unique_owned === 1 && cards[0].duplicates === 1);
ok('half a set is not complete', cards[0].sets_complete === 0);
const c1 = (await db.query(`select id from public.shards where item_code = 'CP-NF-C1-SD'`)).rows[0].id;
const u1 = (await db.query(`select id from public.shards where item_code = 'CP-NF-U1-SD'`)).rows[0].id;
ok('showcase starts with favorites', JSON.stringify(cards[0].showcase_ids.map(Number)) === JSON.stringify([Number(c1)]));
ok('idea count matches published ideas',
  cards[0].idea_count === (await (async () => { await asOwner();
    const n = (await db.query(`select count(*)::int n from public.set_ideas where author_id = '${ALICE}' and status = 'published' and not hidden`)).rows[0].n;
    await as('anon'); return n; })()));
await as('authenticated', ALICE);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned) values ('${ALICE}', ${u1}, 1)`);
cards = await cardsOf();
ok('owning every design completes the set', cards[0].sets_complete === 1 && cards[0].unique_owned === 2);
await db.exec(`update public.user_shards set on_wishlist = true where user_id = '${ALICE}' and shard_id = ${u1}`);
await as('anon');
cards = await cardsOf();
ok('card lists spares for trade matching', JSON.stringify(cards[0].spare_ids.map(Number)) === JSON.stringify([Number(c1)]));
ok('card lists the wishlist for trade matching', JSON.stringify(cards[0].wish_ids.map(Number)) === JSON.stringify([Number(u1)]));
await as('authenticated', ALICE);
await db.exec(`update public.user_shards set on_wishlist = false where user_id = '${ALICE}' and shard_id = ${u1}`);
await asOwner();
await db.exec(`update public.series set status = 'teased' where code = 'NF'`);
await as('anon');
cards = await cardsOf();
ok('teased shards are not counted', cards[0].unique_owned === 0 && cards[0].sets_complete === 0);
await asOwner();
await db.exec(`update public.series set status = 'released' where code = 'NF'`);
await db.exec(`update public.user_shards set is_favorite = false, favorite_rank = null where user_id = '${ALICE}'`);
await as('anon');
cards = await cardsOf();
ok('without favorites the showcase is rarest first',
  JSON.stringify(cards[0].showcase_ids.map(Number)) === JSON.stringify([Number(u1), Number(c1)]));
await errs('directory is read-only', `delete from public.collector_cards`, 'permission|cannot');
ok('card follows the showcase layout by default',
  cards[0].card_style === cards[0].showcase_style && cards[0].card_background === 'night');
await as('authenticated', ALICE);
await db.exec(`update public.profiles set card_style = 'chaos', card_background = 'holo' where id = '${ALICE}'`);
await as('anon');
cards = await cardsOf();
ok('collector can pick a card layout and background', cards[0].card_style === 'chaos' && cards[0].card_background === 'holo');
await as('authenticated', ALICE);
await db.exec(`update public.profiles set card_background = 'synthwave' where id = '${ALICE}'`);
await errs('malformed card background rejected', `update public.profiles set card_background = '<script>' where id = '${ALICE}'`, 'check');
await errs('unknown card layout rejected', `update public.profiles set card_style = 'spiral' where id = '${ALICE}'`, 'check');
await as('anon');
await as('authenticated', BOB);
ok("a private collector doesn't see themself listed",
  (await db.query(`select count(*)::int n from public.collector_cards where username = 'bob'`)).rows[0].n === 0);
await db.exec(`update public.profiles set is_public = true where id = '${BOB}'`);
ok('going public lists the collector',
  (await db.query(`select count(*)::int n from public.collector_cards where username = 'bob'`)).rows[0].n === 1);
await db.exec(`update public.profiles set is_public = false where id = '${BOB}'`);
await asOwner();
await db.exec(`delete from public.user_shards where user_id = '${ALICE}' and shard_id = ${u1}`);

console.log('\ncommunity activity');
const activity = async () => {
  await as('anon');
  return (await db.query(`select * from public.community_activity order by at desc`)).rows;
};
await as('authenticated', ALICE);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned) values ('${ALICE}', ${u1}, 1)`);
let feed = await activity();
const addsOfU1 = () => feed.filter(a => a.kind === 'added' && a.username === 'alice' && Number(a.shard_id) === Number(u1)).length;
const addsBefore = addsOfU1();
ok('adding a shard shows in the feed',
  feed.some(a => a.kind === 'added' && a.username === 'alice' && Number(a.shard_id) === Number(u1)));
ok('completing a set shows in the feed', feed.filter(a => a.kind === 'completed' && a.username === 'alice').length === 1);
await as('authenticated', ALICE);
await db.exec(`update public.user_shards set qty_owned = 2 where user_id = '${ALICE}' and shard_id = ${u1}`);
await db.exec(`update public.user_shards set on_wishlist = true where user_id = '${ALICE}' and shard_id = ${u1}`);
await db.exec(`update public.user_shards set qty_owned = 0 where user_id = '${ALICE}' and shard_id = ${u1}`);
await db.exec(`update public.user_shards set qty_owned = 1 where user_id = '${ALICE}' and shard_id = ${u1}`);
feed = await activity();
ok('extra copies and wishlist changes are not logged, re-adding is', addsOfU1() === addsBefore + 1);
ok('a set is only completed once', feed.filter(a => a.kind === 'completed' && a.username === 'alice').length === 1);
ok('public collectors joining show in the feed', feed.some(a => a.kind === 'joined' && a.username === 'alice'));
await as('authenticated', BOB);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned) values ('${BOB}', ${u1}, 1)
  on conflict (user_id, shard_id) do update set qty_owned = 1`);
feed = await activity();
await asOwner();
const bobIdeas = (await db.query(`select count(*)::int n from public.set_ideas where author_id = '${BOB}' and status = 'published' and not hidden`)).rows[0].n;
ok("nothing from a private collector shows in the feed, ideas included", bobIdeas > 0 && !feed.some(a => a.username === 'bob'));
await as('authenticated', BOB);
await db.exec(`update public.profiles set is_public = true where id = '${BOB}'`);
feed = await activity();
ok('ideas by public collectors show in the feed', feed.filter(a => a.kind === 'idea' && a.username === 'bob' && a.title).length === bobIdeas);
await as('authenticated', BOB);
await db.exec(`update public.profiles set is_public = false where id = '${BOB}'`);
await as('anon');
await errs('the event log is not readable directly', `select * from public.collector_events`, 'permission');
await errs('the feed is read-only', `delete from public.community_activity`, 'permission|cannot');
await as('authenticated', BOB);
await errs('collectors cannot write events themselves',
  `insert into public.collector_events (user_id, kind, shard_id) values ('${BOB}', 'added', ${u1})`, 'permission');
await asOwner();
await db.exec(`delete from public.user_shards where shard_id = ${u1} and user_id in ('${ALICE}', '${BOB}')`);

console.log('\nshard sales and values');
const sale = (uid, shard, price, day, extra = '') => db.exec(`insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue${extra ? ', listing_url' : ''})
  values ('${uid}', ${shard}, ${price}, '${day}', 'ebay'${extra ? `, '${extra}'` : ''})`);
await as('authenticated', ALICE);
for (const [p, d] of [[20, '2026-10-01'], [25, '2026-10-05'], [30, '2026-10-09'], [400, '2026-10-12'], [22, '2026-10-15'], [5, '2025-01-01']]) await sale(ALICE, c1, p, d);
await as('anon');
let val = (await db.query(`select * from public.shard_values where shard_id = ${c1}`)).rows[0];
ok('value is the median of the last five sales', Number(val.value) === 25 && val.sales === 6, JSON.stringify(val));
ok('low, high and last sale are reported', Number(val.low) === 5 && Number(val.high) === 400 && String(val.last_sold_on).includes('2026') );
const pub = (await db.query(`select * from public.shard_sales_public where shard_id = ${c1}`)).rows;
ok('visitors see sales without who reported them', pub.length === 6 && !('reporter_id' in pub[0]) && pub.every(r => r.is_mine === false));
await errs('visitors cannot read the reports table', `select * from public.shard_sales`, 'permission');
await errs('visitors cannot report sales', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${ALICE}', ${c1}, 9, '2026-10-01', 'ebay')`, 'permission');
await as('authenticated', BOB);
await errs('nobody reports as someone else', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${ALICE}', ${c1}, 9, '2026-10-01', 'ebay')`, 'row-level security');
ok('collectors only see their own reports', (await db.query(`select count(*)::int n from public.shard_sales`)).rows[0].n === 0);
await errs('a sale cannot be in the future', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${BOB}', ${c1}, 9, current_date + 5, 'ebay')`, 'future');
await errs('prices must be positive', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${BOB}', ${c1}, 0, '2026-10-01', 'ebay')`, 'check');
await errs('venue must be known', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${BOB}', ${c1}, 9, '2026-10-01', 'craigslist')`, 'check');
await errs('links must be https', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue, listing_url) values ('${BOB}', ${c1}, 9, '2026-10-01', 'ebay', 'javascript:alert(1)')`, 'check');
await sale(BOB, u1, 150, '2026-11-01', 'https://www.ebay.com/itm/1');
await errs('the same listing only counts once', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue, listing_url) values ('${BOB}', ${u1}, 155, '2026-11-02', 'ebay', 'https://www.ebay.com/itm/1')`, 'duplicate|unique');
await errs('the same report twice is refused', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${BOB}', ${u1}, 150, '2026-11-01', 'mercari')`, 'duplicate|unique');
await errs('reporters cannot hide or edit reports', `update public.shard_sales set price = 1`, 'permission');
await asOwner();
await db.exec(`update public.series set status = 'announced' where code = 'NF'`);
await as('authenticated', BOB);
await errs('unreleased shards cannot have sales', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${BOB}', ${c1}, 9, '2026-10-01', 'ebay')`, 'out yet');
await asOwner();
await db.exec(`update public.series set status = 'released' where code = 'NF'`);
await as('authenticated', BOB);
ok('your own reports are marked as yours', (await db.query(`select bool_and(is_mine) b from public.shard_sales_public where shard_id = ${u1}`)).rows[0].b === true);
await errs('only admins hide sales', `select public.shard_sale_hidden((select id from public.shard_sales_public where price = 400), true)`, 'admins');
await as('authenticated', ADMIN);
await db.exec(`select public.shard_sale_hidden((select id from public.shard_sales_public where price = 400), true)`);
await as('anon');
val = (await db.query(`select * from public.shard_values where shard_id = ${c1}`)).rows[0];
ok('hidden sales drop out of values and lists', Number(val.value) === 22 && val.sales === 5 && (await db.query(`select count(*)::int n from public.shard_sales_public where price = 400`)).rows[0].n === 0, JSON.stringify(val));
await as('authenticated', BOB);
await db.exec(`insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue, quantity) values ('${BOB}', ${u1}, 160, '2026-11-03', 'ebay', 3)`);
await as('anon');
const uv = (await db.query(`select * from public.shard_values where shard_id = ${u1}`)).rows[0];
ok('a report of several copies counts every copy as a sale', uv.sales === 4 && uv.reports === 2, JSON.stringify(uv));
ok('but counts once towards the value', Number(uv.value) === 155);
ok('visitors see the quantity', (await db.query(`select quantity from public.shard_sales_public where shard_id = ${u1} and price = 160`)).rows[0].quantity === 3);
await as('authenticated', BOB);
await errs('quantity is at least one', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue, quantity) values ('${BOB}', ${u1}, 170, '2026-11-04', 'ebay', 0)`, 'check');
await errs('quantity is at most 50', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue, quantity) values ('${BOB}', ${u1}, 170, '2026-11-04', 'ebay', 51)`, 'check');
await as('authenticated', ALICE);
await db.exec(`delete from public.shard_sales where price = 5`);
ok('collectors can delete their own reports', (await db.query(`select count(*)::int n from public.shard_sales`)).rows[0].n === 5);
await as('authenticated', BOB);
const bobDel = await db.query(`delete from public.shard_sales where reporter_id = '${ALICE}' returning id`);
ok("collectors cannot delete others' reports", bobDel.rows.length === 0);
await asOwner();
await db.exec(`delete from public.shard_sales where reporter_id = '${ALICE}'`);
await db.exec(`set request.jwt.claim.sub = '${ALICE}'`);
for (let i = 0; i < 30; i++) await db.exec(`insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${ALICE}', ${c1}, ${10 + i}, '2026-10-01', 'ebay')`);
await errs('at most 30 reports a day', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${ALICE}', ${c1}, 99, '2026-10-01', 'ebay')`, 'most sales');
await db.exec(`delete from public.shard_sales where reporter_id = '${ALICE}'`);

await as('authenticated', ADMIN);
for (let i = 0; i < 31; i++) await db.exec(`insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${ADMIN}', ${c1}, ${10 + i}, '2026-10-02', 'ebay')`);
ok('admins are not held to the daily cap', (await db.query(`select count(*)::int n from public.shard_sales where reporter_id = '${ADMIN}'`)).rows[0].n === 31);
await db.exec(`delete from public.shard_sales where reporter_id = '${ADMIN}'`);
await asOwner();

console.log('\noffers');
await as('authenticated', ALICE);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned) values ('${ALICE}', ${c1}, 3)
  on conflict (user_id, shard_id) do update set qty_owned = 3, offer = null, qty_for_trade = 0, asking_price = null`);
await errs('offered copies need an offer type', `update public.user_shards set qty_for_trade = 1 where user_id = '${ALICE}' and shard_id = ${c1}`, 'check');
await errs('an offer needs copies', `update public.user_shards set offer = 'trade' where user_id = '${ALICE}' and shard_id = ${c1}`, 'check');
await errs('cannot offer more copies than owned', `update public.user_shards set offer = 'trade', qty_for_trade = 4 where user_id = '${ALICE}' and shard_id = ${c1}`, 'check');
await errs('trade-only offers have no asking price', `update public.user_shards set offer = 'trade', qty_for_trade = 1, asking_price = 20 where user_id = '${ALICE}' and shard_id = ${c1}`, 'check');
await db.exec(`update public.user_shards set offer = 'sale', qty_for_trade = 2, asking_price = 22.5 where user_id = '${ALICE}' and shard_id = ${c1}`);
await db.exec(`update public.user_shards set listing_url = 'https://www.mercari.com/us/item/m12345678901/' where user_id = '${ALICE}' and shard_id = ${c1}`);
await errs('listing links are Mercari or eBay item pages',
  `update public.user_shards set listing_url = 'https://evil.example/us/item/m12345678901/' where user_id = '${ALICE}' and shard_id = ${c1}`, 'check');
await errs('listing links come tidied',
  `update public.user_shards set listing_url = 'https://www.ebay.com/itm/123456789012?hash=x' where user_id = '${ALICE}' and shard_id = ${c1}`, 'check');
await db.exec(`update public.user_shards set listing_url = 'https://www.ebay.com/itm/123456789012' where user_id = '${ALICE}' and shard_id = ${c1}`);
await errs('trade-only offers have no listing link',
  `update public.user_shards set offer = 'trade', asking_price = null where user_id = '${ALICE}' and shard_id = ${c1}`, 'check');
await as('anon');
ok('visitors see the listing link', (await db.query(`select listing_url from public.shard_offers where shard_id = ${c1}`)).rows[0]?.listing_url === 'https://www.ebay.com/itm/123456789012');
await as('authenticated', ALICE);
await db.exec(`update public.profiles set ships_from = 'US' where id = '${ALICE}'`);
await errs('ships from is a country code', `update public.profiles set ships_from = 'usa' where id = '${ALICE}'`, 'check');
await as('anon');
let offers = (await db.query(`select * from public.shard_offers where shard_id = ${c1}`)).rows;
ok('visitors see who has a shard on offer', offers.length === 1 && offers[0].username === 'alice' && offers[0].offer === 'sale'
  && offers[0].quantity === 2 && Number(offers[0].asking_price) === 22.5 && offers[0].ships_from === 'US', JSON.stringify(offers));
ok('a sale-only offer is not a trade spare', !(await cardsOf()).find(c => c.username === 'alice').spare_ids.map(Number).includes(Number(c1)));
await as('authenticated', BOB);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned, offer, qty_for_trade) values ('${BOB}', ${c1}, 2, 'trade', 1)
  on conflict (user_id, shard_id) do update set qty_owned = 2, offer = 'trade', qty_for_trade = 1`);
await as('anon');
offers = (await db.query(`select username from public.shard_offers where shard_id = ${c1}`)).rows;
ok('private collectors are not listed', offers.length === 1 && offers[0].username === 'alice');
await as('authenticated', ALICE);
await db.exec(`update public.user_shards set offer = 'either', qty_for_trade = 1 where user_id = '${ALICE}' and shard_id = ${c1}`);
ok('offers for trade become trade spares', (await cardsOf()).find(c => c.username === 'alice').spare_ids.map(Number).includes(Number(c1)));
ok('your own offers are marked as yours', (await db.query(`select is_mine from public.shard_offers where shard_id = ${c1}`)).rows[0].is_mine === true);
await db.exec(`update public.user_shards set offer = null, qty_for_trade = 0, asking_price = null, listing_url = null where user_id = '${ALICE}' and shard_id = ${c1}`);
await as('anon');
ok('withdrawn offers disappear', (await db.query(`select count(*)::int n from public.shard_offers`)).rows[0].n === 0);
await asOwner();
await db.exec(`delete from public.user_shards where shard_id = ${c1} and user_id = '${BOB}'`);

console.log('\nset offers');
const nfSet = (await db.query(`select id from public.sets where slug = 'cyberpunk-2077-neo-futures'`)).rows[0].id;
const rarC = (await db.query(`select id from public.rarities where code = 'C'`)).rows[0].id;
await as('authenticated', ALICE);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned) values ('${ALICE}', ${u1}, 0)
  on conflict (user_id, shard_id) do update set qty_owned = 0, offer = null, qty_for_trade = 0, asking_price = null`);
await errs('cannot offer a set you do not own in full', `insert into public.set_offers (set_id, offer) values (${nfSet}, 'trade')`, 'every shard');
await db.exec(`update public.user_shards set qty_owned = 1 where user_id = '${ALICE}' and shard_id = ${u1}`);
await db.exec(`insert into public.set_offers (set_id, offer, price) values (${nfSet}, 'sale', 150)`);
ok('a full set can be offered, owner filled in', (await db.query(`select user_id from public.set_offers`)).rows[0].user_id === ALICE);
await errs('one offer per set', `insert into public.set_offers (set_id, offer) values (${nfSet}, 'trade')`, 'unique|duplicate');
await errs('trade-only set offers have no price', `update public.set_offers set offer = 'trade' where set_id = ${nfSet}`, 'check');
await errs('cannot offer more sets than owned', `update public.set_offers set quantity = 2 where set_id = ${nfSet}`, 'every shard');
await errs('cannot offer as someone else', `insert into public.set_offers (user_id, set_id, offer) values ('${BOB}', ${nfSet}, 'trade')`, 'permission|policy');
await db.exec(`insert into public.set_offers (set_id, rarity_id, offer) values (${nfSet}, ${rarC}, 'trade')`);
ok('one rarity of a set can be offered on its own', (await db.query(`select count(*)::int n from public.set_offers`)).rows[0].n === 2);
await as('anon');
let sets = (await db.query(`select * from public.set_offers_public order by id`)).rows;
ok('visitors see set offers', sets.length === 2 && sets[0].username === 'alice' && sets[0].set_slug === 'cyberpunk-2077-neo-futures'
  && Number(sets[0].price) === 150 && sets[0].rarity_code === null && sets[1].rarity_code === 'C', JSON.stringify(sets));
await as('authenticated', ALICE);
await db.exec(`update public.user_shards set qty_owned = 0 where user_id = '${ALICE}' and shard_id = ${u1}`);
await as('anon');
sets = (await db.query(`select rarity_code from public.set_offers_public`)).rows;
ok('a set offer drops off once the set is no longer complete', sets.length === 1 && sets[0].rarity_code === 'C', JSON.stringify(sets));
await as('authenticated', ALICE);
await db.exec(`update public.profiles set is_public = false where id = '${ALICE}'`);
await as('anon');
ok('private collectors\' set offers are hidden', (await db.query(`select count(*)::int n from public.set_offers_public`)).rows[0].n === 0);
await as('authenticated', ALICE);
await db.exec(`update public.profiles set is_public = true where id = '${ALICE}'`);
await db.exec(`delete from public.set_offers`);
ok('set offers can be withdrawn', (await db.query(`select count(*)::int n from public.set_offers`)).rows[0].n === 0);
await asOwner();


console.log('\ncontact handles');
await as('authenticated', ALICE);
await db.exec(`insert into public.profile_contacts (ebay, discord, note) values ('alice_shards', 'alice.d', 'Ships weekly')`);
await errs('handles are checked', `update public.profile_contacts set ebay = 'not a handle' where user_id = '${ALICE}'`, 'check');
await errs('discord names are lowercase', `update public.profile_contacts set discord = 'Alice' where user_id = '${ALICE}'`, 'check');
await errs('notes are short', `update public.profile_contacts set note = repeat('x', 161) where user_id = '${ALICE}'`, 'check');
await errs('cannot add contacts for someone else', `insert into public.profile_contacts (user_id, ebay) values ('${BOB}', 'bobby')`, 'permission|policy');
await as('anon');
await errs('visitors who are signed out cannot see contacts', `select * from public.profile_contacts`, 'permission');
await as('authenticated', BOB);
let contacts = (await db.query(`select * from public.profile_contacts`)).rows;
ok("signed-in collectors see public collectors' contacts", contacts.length === 1 && contacts[0].ebay === 'alice_shards' && contacts[0].note === 'Ships weekly', JSON.stringify(contacts));
await db.exec(`insert into public.profile_contacts (reddit) values ('bob_trades')`);
await db.exec(`update public.profile_contacts set ebay = 'hijacked' where user_id = '${ALICE}'`);
await as('authenticated', ALICE);
ok("cannot edit someone else's contacts", (await db.query(`select ebay from public.profile_contacts where user_id = '${ALICE}'`)).rows[0].ebay === 'alice_shards');
ok("private collectors' contacts are hidden", (await db.query(`select count(*)::int n from public.profile_contacts where user_id = '${BOB}'`)).rows[0].n === 0);
await db.exec(`update public.profiles set is_public = false where id = '${ALICE}'`);
await as('authenticated', BOB);
ok('contacts hide when a collection goes private', (await db.query(`select count(*)::int n from public.profile_contacts where user_id = '${ALICE}'`)).rows[0].n === 0);
await as('authenticated', ALICE);
ok('you always see your own contacts', (await db.query(`select count(*)::int n from public.profile_contacts`)).rows[0].n === 1);
await db.exec(`update public.profile_contacts set ebay = 'alice2', mercari = '123456', reddit = null, discord = 'alice.d', instagram = 'alice.ig', note = 'hi' where user_id = '${ALICE}'`);
ok('saving every field updates your contacts (as the app does)', (await db.query(`select ebay from public.profile_contacts where user_id = '${ALICE}'`)).rows[0].ebay === 'alice2');
await db.exec(`delete from public.profile_contacts where user_id = '${ALICE}'`);
await db.exec(`insert into public.profile_contacts (ebay, mercari, reddit, discord, instagram, note) values ('alice_shards', null, null, 'alice.d', null, 'Ships weekly')`);
ok('clearing then adding contacts again works (as the app does)', (await db.query(`select count(*)::int n from public.profile_contacts where user_id = '${ALICE}'`)).rows[0].n === 1);
await db.exec(`update public.profiles set is_public = true where id = '${ALICE}'`);
await asOwner();

await as('authenticated', BOB);

console.log('\ndelete my account (bob)');
await db.exec(`select public.delete_my_account()`);
await asOwner();
const bobGone = (await db.query(`select (select count(*) from auth.users where id = '${BOB}')::int a,
                          (select count(*) from public.profiles where id = '${BOB}')::int p,
                          (select count(*) from public.user_shards where user_id = '${BOB}')::int u,
                          (select count(*) from public.user_misprints where user_id = '${BOB}')::int m`)).rows[0];
ok('bob account, profile, collection and misprints gone', bobGone.a + bobGone.p + bobGone.u + bobGone.m === 0);
ok('bob\'s sale reports gone with his account', (await db.query(`select count(*)::int n from public.shard_sales where reporter_id = '${BOB}'`)).rows[0].n === 0);
ok("bob's contact handles gone with his account", (await db.query(`select count(*)::int n from public.profile_contacts where user_id = '${BOB}'`)).rows[0].n === 0);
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
await db.exec(`update public.shards set finish = 'textured + holo + chrome' where item_code = 'CP-NF-U1-SD'`);
const fin = Object.fromEntries((await db.query(`select item_code, finish from public.shard_catalog`)).rows.map(r => [r.item_code, r.finish]));
ok("a shard's own finish overrides its rarity's", fin['CP-NF-U1-SD'] === 'textured + holo + chrome');
ok("other shards keep their rarity's finish", fin['CP-NF-C1-SD'] === '3D textured');
await db.exec(`update public.shards set finish = null where item_code = 'CP-NF-U1-SD'`);
await as('authenticated', ALICE);
await errs('only admins set finishes', `update public.shards set finish = 'chrome' where item_code = 'CP-NF-C1-SD' returning 1/0`, 'permission|division');
await as('authenticated', ADMIN);
await errs('collected shard cannot be deleted (use status instead)',
  `delete from public.shards where item_code = 'CP-NF-C1-SD'`, 'foreign key');
await db.exec(`update public.shard_images set status = 'removed'`);
await as('anon');
ok('removed images hidden from visitors', (await db.query(`select count(*)::int n from public.shard_images`)).rows[0].n === 0);

await asOwner();
console.log('\nebay listings: written by the sync job, readable by all');
await db.exec(`insert into public.ebay_listings (item_id, shard_id, matched_by, title, price, shipping, url, image_url, country)
  select 'v1|111|0', id, 'code', 'Displate Shard CP-NF-C1-SD', 12.50, 4.99, 'https://www.ebay.com/itm/111', 'https://i.ebayimg.com/images/g/a/s-l500.jpg', 'US'
  from public.shards where item_code = 'CP-NF-C1-SD'`);
await db.exec(`insert into public.ebay_listings (item_id, title, price, url) values ('v1|222|0', 'Displate shard lot of 5', 40, 'https://www.ebay.com/itm/222')`);
await errs('listing urls must be eBay item pages',
  `insert into public.ebay_listings (item_id, title, price, url) values ('v1|333|0', 'x', 1, 'https://evil.example/itm/333')`, 'check');
await errs('a shard needs how it was matched',
  `insert into public.ebay_listings (item_id, shard_id, title, price, url) select 'v1|444|0', id, 'x', 1, 'https://www.ebay.com/itm/444' from public.shards limit 1`, 'check');
await errs('item ids look like the Browse API',
  `insert into public.ebay_listings (item_id, title, price, url) values ('555', 'x', 1, 'https://www.ebay.com/itm/555')`, 'check');
await as('anon');
ok('visitors see listings', (await db.query(`select count(*)::int n from public.ebay_listings`)).rows[0].n === 2);
await errs('visitors cannot add listings',
  `insert into public.ebay_listings (item_id, title, price, url) values ('v1|666|0', 'x', 1, 'https://www.ebay.com/itm/666')`, 'permission');
await as('authenticated', BOB);
await errs('collectors cannot change listings', `update public.ebay_listings set price = 1`, 'permission');
await errs('collectors cannot delete listings', `delete from public.ebay_listings`, 'permission');
await asOwner();

await asOwner();
const anySet = (await db.query(`select id from public.sets limit 1`)).rows[0].id;
await db.exec(`insert into public.ebay_listings (item_id, matched_by, set_id, set_rarity, title, price, url) values ('v1|777|0', 'set', ${anySet}, 'R', 'Chaos Tarot Rare set', 300, 'https://www.ebay.com/itm/777')`);
await errs('a set match names its set',
  `insert into public.ebay_listings (item_id, matched_by, title, price, url) values ('v1|778|0', 'set', 'x', 1, 'https://www.ebay.com/itm/778')`, 'check');
await errs('a shard match has no set',
  `insert into public.ebay_listings (item_id, shard_id, matched_by, set_id, title, price, url) select 'v1|779|0', id, 'name', ${anySet}, 'x', 1, 'https://www.ebay.com/itm/779' from public.shards limit 1`, 'check');
await db.exec(`insert into public.ebay_listings (item_id, title, price, currency, price_usd, country, url) values ('v1|888|0', 'Displate shard UK', 20, 'GBP', 26.02, 'GB', 'https://www.ebay.co.uk/itm/888')`);
ok('UK listings link to eBay UK', (await db.query(`select price_usd from public.ebay_listings where item_id = 'v1|888|0'`)).rows[0]?.price_usd == 26.02);
await errs('listing links stay on eBay sites',
  `insert into public.ebay_listings (item_id, title, price, url) values ('v1|889|0', 'x', 1, 'https://www.ebay.ru/itm/889')`, 'check');

await db.exec(fs.readFileSync(new URL('../migrations/20270105000000_ebay_set_listings.sql', import.meta.url), 'utf8'));
ok('the set listings migration re-runs', true);
await as('anon');
ok('visitors see set listings', (await db.query(`select set_rarity from public.ebay_listings where item_id = 'v1|777|0'`)).rows[0]?.set_rarity === 'R');
await asOwner();

await as('anon');
ok('visitors see design aliases', (await db.query(`select count(*)::int n from public.design_aliases`)).rows.length === 1);
await as('authenticated', BOB);
await errs('collectors cannot add aliases',
  `insert into public.design_aliases (design_id, alias) select id, 'Nick' from public.designs limit 1`, 'row-level|permission');
await as('authenticated', ADMIN);
await db.exec(`insert into public.design_aliases (design_id, alias) select id, 'Nick' from public.designs limit 1`);
await errs('an alias is added once per design',
  `insert into public.design_aliases (design_id, alias) select id, 'NICK' from public.designs limit 1`, 'duplicate|unique');
await asOwner();

console.log('\nadmin: add a whole set');
const newSet = (slug, code) => JSON.stringify({
  drop_type_code: 'LD',
  status: 'teased',
  creator: { name: 'Test Brand', code: 'TB' },
  series: { name: 'Spartan Drop', code: 'SPD', release_date: '2027-02-01' },
  set: { name: 'Spartan Drop', slug },
  designs: [
    { design_no: 1, name: 'Chief', shards: [
      { rarity_code: 'C', item_code: code, variant_no: 1, image_url: 'https://cdn.displate.com/artwork/270x380/a.jpg' },
      { rarity_code: 'R', item_code: 'TB-SPD-R1-LD', variant_no: 1 },
    ] },
    { design_no: 2, name: 'Cortana', shards: [
      { rarity_code: 'C', item_code: 'TB-SPD-C2-LD', variant_no: 2, in_stock: true },
    ] },
  ],
}).replace(/'/g, "''");
await as('authenticated', BOB);
await errs('collectors cannot add sets', `select public.admin_add_set('${newSet('tb-spartan-drop', 'TB-SPD-C1-LD')}')`, 'only admins');
await as('anon');
await errs('visitors cannot add sets', `select public.admin_add_set('${newSet('tb-spartan-drop', 'TB-SPD-C1-LD')}')`, 'permission');
await as('authenticated', ADMIN);
ok('admins add a set and get its slug',
  (await db.query(`select public.admin_add_set('${newSet('tb-spartan-drop', 'TB-SPD-C1-LD')}') slug`)).rows[0].slug === 'tb-spartan-drop');
await as('anon');
const added = (await db.query(`select item_code, shard_status, series_status, in_stock, image_url
  from public.shard_catalog where set_slug = 'tb-spartan-drop' order by item_code`)).rows;
ok('the set shows in the catalog with all its shards', added.map((r) => r.item_code).join() === 'TB-SPD-C1-LD,TB-SPD-C2-LD,TB-SPD-R1-LD');
ok('new shards and series take the chosen status', added.every((r) => r.shard_status === 'teased' && r.series_status === 'teased'));
ok('images and stock are saved', added[0].image_url?.endsWith('/a.jpg') && added[1].in_stock && !added[2].image_url);
await as('authenticated', ADMIN);
await errs('a clashing item code adds nothing',
  `select public.admin_add_set('${newSet('tb-spartan-drop-2', 'CP-NF-C1-SD')}')`, 'duplicate|unique');
await asOwner();
ok('nothing half-added after a clash',
  (await db.query(`select count(*)::int n from public.sets where slug = 'tb-spartan-drop-2'`)).rows[0].n === 0
  && (await db.query(`select count(*)::int n from public.creators where code = 'TB'`)).rows[0].n === 1);

console.log('\nadmin: eBay match review');
await asOwner();
// The set listings migration re-ran above; this one widens its checks again.
for (const m of ['20270108000000_ebay_match_review.sql', '20270109000000_ebay_lots.sql']) {
  await db.exec(fs.readFileSync(new URL(`../migrations/${m}`, import.meta.url), 'utf8'));
}
ok('the match review and lot migrations re-run', true);
await db.exec(`insert into public.ebay_listings (item_id, title, price, url)
  values ('v1|901|0', 'Displate shard lot', 5, 'https://www.ebay.com/itm/901')`);
const shardC1 = (await db.query(`select id from public.shards where item_code = 'CP-NF-C1-SD'`)).rows[0].id;
const listing = async () => (await db.query(`select shard_id, set_id, set_rarity, matched_by from public.ebay_listings where item_id = 'v1|901|0'`)).rows[0];
await as('authenticated', BOB);
await errs('collectors cannot match listings', `select public.admin_match_listing('v1|901|0', ${shardC1})`, 'only admins');
await as('anon');
await errs('visitors cannot match listings', `select public.admin_match_listing('v1|901|0', ${shardC1})`, 'permission');
await as('authenticated', ADMIN);
await db.exec(`select public.admin_match_listing('v1|901|0', ${shardC1})`);
let l = await listing();
ok('a listing matched by hand shows its shard now', l.shard_id == shardC1 && l.matched_by === 'manual' && l.set_id === null);
const reviewSet = (await db.query(`select id from public.sets limit 1`)).rows[0].id;
await db.exec(`select public.admin_match_listing('v1|901|0', null, ${reviewSet}, 'R')`);
l = await listing();
ok('or a whole set, in one rarity', l.shard_id === null && l.set_id == reviewSet && l.set_rarity === 'R' && l.matched_by === 'manual');
const lotIds = (await db.query(`select id from public.shards order by id limit 3`)).rows.map((r) => r.id);
await db.exec(`select public.admin_match_listing('v1|901|0', p_lot => array[${lotIds.join(',')}, ${lotIds[0]}]::bigint[])`);
l = (await db.query(`select shard_id, set_id, lot_shard_ids, matched_by from public.ebay_listings where item_id = 'v1|901|0'`)).rows[0];
ok('or a lot of several shards, each listed once',
  l.shard_id === null && l.set_id === null && l.matched_by === 'manual' && l.lot_shard_ids.length === 3);
ok('a shard finds the lots it is in',
  (await db.query(`select count(*)::int n from public.ebay_listings where lot_shard_ids @> array[${lotIds[1]}]::bigint[]`)).rows[0].n === 1);
await errs('a lot needs two different shards',
  `select public.admin_match_listing('v1|901|0', p_lot => array[${lotIds[0]}, ${lotIds[0]}]::bigint[])`, 'at least two');
await errs('a lot only holds catalog shards',
  `select public.admin_match_listing('v1|901|0', p_lot => array[${lotIds[0]}, 999999]::bigint[])`, 'in the catalog');
await db.exec(`select public.admin_match_listing('v1|901|0', p_ignore => true)`);
l = (await db.query(`select lot_shard_ids from public.ebay_listings where item_id = 'v1|901|0'`)).rows[0];
ok('ignoring clears the lot', l.lot_shard_ids === null);
l = await listing();
ok('ignoring a listing unmatches it', l.shard_id === null && l.set_id === null && l.matched_by === null);
ok('admins see their decisions',
  (await db.query(`select ignored from public.ebay_manual_matches where item_id = 'v1|901|0'`)).rows[0]?.ignored === true);
await as('authenticated', BOB);
ok('collectors cannot see decisions', (await db.query(`select count(*)::int n from public.ebay_manual_matches`)).rows[0].n === 0);
await as('authenticated', ADMIN);
await db.exec(`select public.admin_clear_listing_match('v1|901|0')`);
ok('clearing a decision forgets it',
  (await db.query(`select count(*)::int n from public.ebay_manual_matches`)).rows[0].n === 0 && (await listing()).matched_by === null);
await db.exec(`select public.admin_match_listing('v1|901|0', ${shardC1})`);
await asOwner();
await errs('a hand match needs a shard or a set',
  `insert into public.ebay_manual_matches (item_id) values ('v1|777|0')`, 'check');
await db.exec(`delete from public.ebay_listings where item_id = 'v1|901|0'`);
ok('decisions go when the listing ends',
  (await db.query(`select count(*)::int n from public.ebay_manual_matches where item_id = 'v1|901|0'`)).rows[0].n === 0);

console.log('\nlisting helper');
await asOwner();
// The test catalog loads after migrations, so price it the way the migration does.
await db.exec(fs.readFileSync(new URL('../migrations/20270110000000_listing_helper.sql', import.meta.url), 'utf8'));
ok('Secret Drop boxes are priced at retail',
  (await db.query(`select count(*)::int n from public.series s join public.drop_types d on d.id = s.drop_type_id
    where d.code = 'SD' and s.store_price is distinct from 14.99`)).rows[0].n === 0);
await as('authenticated', ADMIN);
await db.exec(`update public.creators set ebay_category = 'Video Game Merchandise',
  ebay_specifics = '{"Video Game Series": "Cyberpunk 2077"}' where code = 'CP'`);
ok("admins set a brand's eBay details",
  (await db.query(`select ebay_specifics->>'Video Game Series' v from public.creators where code = 'CP'`)).rows[0].v === 'Cyberpunk 2077');
await errs('eBay specifics must be an object', `update public.creators set ebay_specifics = '[1]' where code = 'CP'`, 'check');
await as('authenticated', ALICE);
ok('collectors cannot change brand eBay details',
  (await db.query(`update public.creators set ebay_category = 'x' where code = 'CP' returning id`)).rows.length === 0);
await db.exec(`insert into public.listing_defaults (seller_notes, shipping) values ('Opened to reveal the art.', 'Ships boxed.')`);
ok('collectors save their listing defaults',
  (await db.query(`select shipping from public.listing_defaults`)).rows[0]?.shipping === 'Ships boxed.');
await errs('but only their own', `insert into public.listing_defaults (user_id, closing) values ('${ADMIN}', 'x')`, 'permission');
await as('authenticated', ADMIN);
ok('nobody else reads them, admins included',
  (await db.query(`select count(*)::int n from public.listing_defaults`)).rows[0].n === 0);
await as('anon');
await errs('visitors cannot read listing defaults', `select * from public.listing_defaults`, 'permission');

console.log('\nachievements');
await as('authenticated', ALICE);
await db.exec(`insert into public.collector_achievements (user_id, code) values ('${ALICE}', 'shards_1')`);
await db.exec(`insert into public.collector_achievements (user_id, code, at_launch) values ('${ALICE}', 'founding', true)`);
await errs('collectors cannot award themselves', `insert into public.collector_achievements (user_id, code) values ('${ALICE}', 'catalog_helper')`, 'row-level security');
await errs('nor record for someone else', `insert into public.collector_achievements (user_id, code) values ('${ADMIN}', 'shards_1')`, 'row-level security');
await errs('nor backdate one', `insert into public.collector_achievements (user_id, code, earned_at) values ('${ALICE}', 'sets_1', '2020-01-01')`, 'permission');
await errs('nor change one', `update public.collector_achievements set code = 'x1' where user_id = '${ALICE}'`, 'permission');
await errs('codes are tidy', `insert into public.collector_achievements (user_id, code) values ('${ALICE}', 'Bad Code!')`, 'check');
ok('set completions are readable by their owner', Array.isArray((await db.query(`select * from public.my_set_completions()`)).rows));
await errs('only admins award', `select public.admin_award('${ALICE}', 'catalog_helper', 'x')`, 'only admins');
await as('authenticated', ADMIN);
await errs('earned achievements cannot be awarded', `select public.admin_award('${ALICE}', 'shards_1', 'x')`, 'earned, not awarded');
await db.exec(`select public.admin_award('${ALICE}', 'catalog_helper', 'Fixed a set name')`);
await as('anon');
const achs = (await db.query(`select code, awarded_by is not null aw from public.collector_achievements where user_id = '${ALICE}' order by code`)).rows;
ok("a public collector's achievements are visible", achs.map(a => a.code).join() === 'catalog_helper,founding,shards_1' && achs[0].aw);
const feedAch = (await db.query(`select title from public.community_activity where kind = 'achievement' and username = 'alice' order by title`)).rows.map(r => r.title).join();
ok('the feed shows new achievements but not ones earned at launch', feedAch === 'catalog_helper,shards_1', feedAch);
console.log('\npage customization');
await as('authenticated', ALICE);
await db.exec(`update public.profiles set page_background = 'nebula', page_accent = 'teal', page_default_tab = 'sets',
  page_hidden_tabs = '{wishlist,misprints}', page_title = 'catalog_helper' where id = '${ALICE}'`);
ok('collectors set their page look', (await db.query(`select page_accent, page_title from public.profiles where id = '${ALICE}'`)).rows[0].page_title === 'catalog_helper');
await errs('a title must be an achievement they have', `update public.profiles set page_title = 'brand_wh_4' where id = '${ALICE}'`, 'earned');
await errs('accents come from the list', `update public.profiles set page_accent = 'neon' where id = '${ALICE}'`, 'check');
await errs('only some tabs can be hidden', `update public.profiles set page_hidden_tabs = '{owned}' where id = '${ALICE}'`, 'check');
await errs('trades cannot be hidden', `update public.profiles set page_hidden_tabs = '{trades}' where id = '${ALICE}'`, 'check');
await errs('visitors cannot land on a hidden tab', `update public.profiles set page_default_tab = 'wishlist' where id = '${ALICE}'`, 'check');
await errs('backgrounds are tidy names', `update public.profiles set page_background = 'url(x)' where id = '${ALICE}'`, 'check');
await db.exec(`update public.profiles set wall_picks = '{7154557,1}', wall_style = 'shelf', wall_room = 'brick', wall_nameplates = false where id = '${ALICE}'`);
ok('collectors arrange their wall', (await db.query(`select wall_picks from public.profiles where id = '${ALICE}'`)).rows[0].wall_picks.length === 2);
await db.exec(`update public.profiles set wall_picks = array(select generate_series(1, 24)::bigint) where id = '${ALICE}'`);
await errs('a wall holds 24', `update public.profiles set wall_picks = array(select generate_series(1, 25)::bigint) where id = '${ALICE}'`, 'check');
await errs('an unset wall is null, not empty', `update public.profiles set wall_picks = '{}' where id = '${ALICE}'`, 'check');
await errs('walls have no gaps', `update public.profiles set wall_picks = '{1,null}' where id = '${ALICE}'`, 'check');
await db.exec(`update public.profiles set wall_spots = '{3000,1289,7154557,400,600,135,1,900,600,100}' where id = '${ALICE}'`);
ok('collectors place each plate', (await db.query(`select wall_spots from public.profiles where id = '${ALICE}'`)).rows[0].wall_spots.length === 10);
await errs('a place is four numbers', `update public.profiles set wall_spots = '{3000,1289,1,400,600}' where id = '${ALICE}'`, 'check');
await errs('places are on the wall', `update public.profiles set wall_spots = '{3000,1289,1,-400,600,100}' where id = '${ALICE}'`, 'check');
await errs('places have no gaps', `update public.profiles set wall_spots = '{3000,1289,1,null,600,100}' where id = '${ALICE}'`, 'check');
await errs('no more places than plates', `update public.profiles set wall_spots = array(select generate_series(1, 102)::bigint) where id = '${ALICE}'`, 'check');
await db.exec(`update public.profiles set wall_gap = 0 where id = '${ALICE}'`);
ok('collectors set the gap in a row', (await db.query(`select wall_gap from public.profiles where id = '${ALICE}'`)).rows[0].wall_gap === 0);
await errs('a gap is 40 cm at most', `update public.profiles set wall_gap = 41 where id = '${ALICE}'`, 'check');
await errs('and never less than none', `update public.profiles set wall_gap = -1 where id = '${ALICE}'`, 'check');
await db.exec(`update public.profiles set wall_lines = '{7154557,2,0,1}' where id = '${ALICE}'`);
ok('collectors set the lines of a row', (await db.query(`select wall_lines from public.profiles where id = '${ALICE}'`)).rows[0].wall_lines.length === 4);
await errs('no more lines than plates', `update public.profiles set wall_lines = array(select generate_series(1, 48)::bigint) where id = '${ALICE}'`, 'check');
await errs('lines have no gaps', `update public.profiles set wall_lines = '{1,null}' where id = '${ALICE}'`, 'check');
await errs('rooms are tidy names', `update public.profiles set wall_room = 'url(x)' where id = '${ALICE}'`, 'check');
await errs('so are wall styles', `update public.profiles set wall_style = 'a b' where id = '${ALICE}'`, 'check');
await as('anon');
ok('visitors read a public wall', (await db.query(`select wall_style from public.profiles where id = '${ALICE}'`)).rows[0]?.wall_style === 'shelf');
await as('authenticated', ALICE);
await db.exec(`update public.profiles set page_accent = 'amber', wall_room = 'neon' where id = '${ADMIN}'`);
ok('nobody changes someone else\'s wall', (await asOwner(), (await db.query(`select wall_room from public.profiles where id = '${ADMIN}'`)).rows[0].wall_room === null));
ok('nobody changes someone else\'s page', (await asOwner(), (await db.query(`select page_accent from public.profiles where id = '${ADMIN}'`)).rows[0].page_accent === null));
await as('authenticated', ADMIN);
await errs('revoking needs a reason', `select public.admin_revoke_award('${ALICE}', 'catalog_helper', '')`, 'reason');
await db.exec(`select public.admin_revoke_award('${ALICE}', 'catalog_helper', 'Given by mistake')`);
ok('a revoked award stops being their title', (await db.query(`select page_title from public.profiles where id = '${ALICE}'`)).rows[0].page_title === null);
await as('authenticated', ALICE);
await db.exec(`update public.profiles set page_title = 'founding' where id = '${ALICE}'`);
await as('authenticated', ADMIN);
await errs('only awards can be revoked', `select public.admin_revoke_award('${ALICE}', 'shards_1', 'x')`, 'have that award');
ok('awards are logged', (await db.query(`select count(*)::int n from public.moderation_actions where action in ('award', 'revoke_award') and username = 'alice'`)).rows[0].n === 2);
ok('the export lists achievements', (await db.query(`select public.admin_export_collector('${ALICE}') d`)).rows[0].d.achievements.length === 2);

console.log('\nsales loggers');
await as('authenticated', ALICE);
ok('collectors are not sales loggers', (await db.query(`select public.is_sales_logger() b`)).rows[0].b === false);
await errs('collectors cannot make themselves loggers', `insert into public.sales_loggers (user_id) values ('${ALICE}')`, 'permission');
await errs('nor through the admin function', `select public.admin_set_sales_logger('${ALICE}', true, null)`, 'admin');
await as('authenticated', ADMIN);
ok('admins count as loggers', (await db.query(`select public.is_sales_logger() b`)).rows[0].b === true);
await db.exec(`select public.admin_set_sales_logger('${ALICE}', true, null)`);
await errs('adding a logger twice says so', `select public.admin_set_sales_logger('${ALICE}', true, null)`, 'already');
ok('the export says they log sales', (await db.query(`select public.admin_export_collector('${ALICE}') d`)).rows[0].d.sales_logger !== null);
await as('authenticated', ALICE);
ok('a logger is a logger', (await db.query(`select public.is_sales_logger() b`)).rows[0].b === true);
ok('and can see that they are', (await db.query(`select count(*)::int n from public.sales_loggers`)).rows[0].n === 1);
const before31 = (await db.query(`select count(*)::int n from public.shard_sales where reporter_id = '${ALICE}' and created_at > now() - interval '1 day'`)).rows[0].n;
for (let i = 0; i < 31 - before31; i++) {
  await db.exec(`insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue, sale_format)
    values ('${ALICE}', ${u1}, ${100 + i}, '2026-09-01', 'ebay', 'auction')`);
}
ok('loggers can log more than 30 sales a day', (await db.query(`select count(*)::int n from public.shard_sales where reporter_id = '${ALICE}' and created_at > now() - interval '1 day'`)).rows[0].n === 31);
await errs('sale format must be known', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue, sale_format) values ('${ALICE}', ${u1}, 9, '2026-09-02', 'ebay', 'swap')`, 'check');
ok('the public list says how a sale went', (await db.query(`select count(*)::int n from public.shard_sales_public where sale_format = 'auction'`)).rows[0].n >= 1);
await as('authenticated', ADMIN);
await errs('removing a logger needs a reason', `select public.admin_set_sales_logger('${ALICE}', false, '')`, 'reason');
await db.exec(`select public.admin_set_sales_logger('${ALICE}', false, 'Stepping back')`);
ok('removed loggers are collectors again', (await db.query(`select count(*)::int n from public.sales_loggers`)).rows[0].n === 0);
ok('adding and removing loggers is logged', (await db.query(`select count(*)::int n from public.moderation_actions where action in ('add_logger', 'remove_logger') and username = 'alice'`)).rows[0].n === 2);
await as('authenticated', ALICE);
await errs('back at the collector cap', `insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue) values ('${ALICE}', ${u1}, 9, '2026-09-03', 'ebay')`, 'most sales');
await asOwner();
await db.exec(`delete from public.shard_sales where reporter_id = '${ALICE}' and sold_on = '2026-09-01'`);

console.log('\nfollows');
await as('authenticated', ADMIN);
await db.exec(`select public.follow_collector('alice', true)`);
await db.exec(`select public.follow_collector('alice', true)`); // twice is fine
ok('collectors follow public collections', (await db.query(`select username from public.my_following()`)).rows.map(r => r.username).join() === 'alice');
await errs('you cannot follow yourself', `select public.follow_collector('admin', true)`, 'private or doesn|yourself');
await as('authenticated', ALICE);
await errs('private collections cannot be followed', `select public.follow_collector('admin', true)`, 'private');
await errs('nor by inserting directly', `insert into public.collector_follows (follower_id, followed_id) values ('${ALICE}', '${ADMIN}')`, 'row-level security');
ok('nobody sees who follows them', (await db.query(`select count(*)::int n from public.collector_follows`)).rows[0].n === 0);
await errs('nor can they follow on someone else\'s behalf',
  `insert into public.collector_follows (follower_id, followed_id) values ('${ADMIN}', '${ALICE}')`, 'row-level security|duplicate');
await as('anon');
await errs('visitors cannot read follows', `select * from public.collector_follows`, 'permission');
await errs('visitors cannot follow', `select public.follow_collector('alice', true)`, 'permission');
await as('authenticated', ALICE);
await db.exec(`update public.profiles set is_public = false where id = '${ALICE}'`);
await as('authenticated', ADMIN);
ok('a follow goes quiet while the collection is private', (await db.query(`select count(*)::int n from public.my_following()`)).rows[0].n === 0);
await as('authenticated', ALICE);
await db.exec(`update public.profiles set is_public = true where id = '${ALICE}'`);
await as('authenticated', ADMIN);
ok('and comes back when it is public again', (await db.query(`select count(*)::int n from public.my_following()`)).rows[0].n === 1);
ok('the export lists who you follow', (await db.query(`select public.admin_export_collector('${ADMIN}') d`)).rows[0].d.following?.[0]?.username === 'alice');
await db.exec(`select public.follow_collector('alice', false)`);
ok('collectors unfollow', (await db.query(`select count(*)::int n from public.my_following()`)).rows[0].n === 0);

console.log('\ninterest pings');
const DAVE = '00000000-0000-0000-0000-0000000000d0';
await asOwner();
await db.exec(`insert into auth.users (id) values ('${DAVE}')`);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned, offer, qty_for_trade) values ('${ALICE}', ${c1}, 2, 'trade', 1)
  on conflict (user_id, shard_id) do update set qty_owned = 2, offer = 'trade', qty_for_trade = 1, asking_price = null, listing_url = null`);
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned)
  select '${ALICE}', s.shard_id, 1 from public.set_offer_shards(${nfSet}, null) s
  on conflict (user_id, shard_id) do update set qty_owned = greatest(public.user_shards.qty_owned, 1);
  insert into public.set_offers (user_id, set_id, offer, price) values ('${ALICE}', ${nfSet}, 'sale', 150) on conflict do nothing`);
const aliceSetOffer = (await db.query(`select count(*)::int n from public.set_offers_public where username = 'alice' and set_id = ${nfSet}`)).rows[0].n;
await as('authenticated', DAVE);
await errs('pinging needs a username', `select public.send_interest('alice', ${c1}, null, null, 'trade')`, 'Pick a username');
await db.exec(`update public.profiles set username = 'dave' where id = '${DAVE}'`);
await errs('pinging needs a Discord username', `select public.send_interest('alice', ${c1}, null, null, 'trade')`, 'Discord');
await db.exec(`insert into public.profile_contacts (discord) values ('bob.collects')`);
await errs('only for what they offer', `select public.send_interest('alice', ${u1}, null, null, 'trade')`, 'offering');
await errs('and how they offer it', `select public.send_interest('alice', ${c1}, null, null, 'buy')`, 'trade only');
await errs('trades only offer shards you own', `select public.send_interest('alice', ${c1}, null, null, 'trade', array[${u1}]::bigint[])`, 'only offer shards you own');
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned) values ('${DAVE}', ${u1}, 1)`);
await errs('each shard once', `select public.send_interest('alice', ${c1}, null, null, 'trade', array[${u1}, ${u1}]::bigint[])`, 'only offer shards you own');
const ping = (await db.query(`select public.send_interest('ALICE', ${c1}, null, null, 'trade', array[${u1}]::bigint[]) id`)).rows[0].id;
ok('collectors ping an offer', !!ping);
await errs('once per offer', `select public.send_interest('alice', ${c1}, null, null, 'trade')`, 'already');
ok('(alice offers a full set)', aliceSetOffer === 1);
await errs('buy pings carry no shards', `select public.send_interest('alice', null, ${nfSet}, null, 'buy', array[${u1}]::bigint[])`, 'Only trades');
{
  await db.exec(`select public.send_interest('alice', null, ${nfSet}, null, 'buy')`);
  ok('set offers can be pinged', (await db.query(`select count(*)::int n from public.my_interest_sent() where set_id = ${nfSet}`)).rows[0].n === 1);
}
await errs('pings cannot be read directly', `select * from public.interest_pings`, 'permission');
await errs('nor written directly', `insert into public.interest_pings (sender_id, recipient_id, shard_id, want, discord) values ('${DAVE}', '${ALICE}', ${c1}, 'trade', 'x.y')`, 'permission');
const sent = (await db.query(`select * from public.my_interest_sent()`)).rows;
ok('senders see their pings but not the discord handle field', sent.length >= 1 && !('discord' in sent[0]) && sent[0].status === 'open');
await as('authenticated', ADMIN);
await errs('private collectors cannot be pinged', `select public.send_interest('dave', ${c1}, null, null, 'trade')`, 'available|Discord');
ok('other collectors see none of it', (await db.query(`select count(*)::int n from public.my_interest_received()`)).rows[0].n === 0);
await as('authenticated', ALICE);
ok('the offerer has an unread ping', (await db.query(`select public.my_interest_unread() n`)).rows[0].n >= 1);
const got = (await db.query(`select * from public.my_interest_received() where shard_id = ${c1}`)).rows[0];
ok('with the Discord username it was sent with', got?.discord === 'bob.collects' && got.username === 'dave' && got.want === 'trade');
ok('and whether their page can be linked', got?.sender_public === false);
ok("and the shards they'd put in", got?.offering?.length === 1 && Number(got.offering[0]) === Number(u1));
await db.exec(`select public.mark_interest_seen()`);
ok('seen pings stop counting as new', (await db.query(`select public.my_interest_unread() n`)).rows[0].n === 0);
await errs('only the offerer answers', `select public.answer_interest(${ping} + 1000, 'contacted')`, 'No such');
await db.exec(`select public.answer_interest(${ping}, 'contacted')`);
await as('authenticated', DAVE);
await errs('senders cannot answer their own', `select public.answer_interest(${ping}, 'declined')`, 'No such');
ok('the sender sees it was answered', (await db.query(`select status from public.my_interest_sent() where id = ${ping}`)).rows[0].status === 'contacted');
{
  const unread = async () => (await db.query(`select public.my_interest_unread() n`)).rows[0].n;
  const news = async () => (await db.query(`select news from public.my_interest_sent() where id = ${ping}`)).rows[0].news;
  ok('and gets a notice when the offerer has messaged them', (await unread()) === 1 && (await news()) === true);
  await db.exec(`select public.mark_interest_answers_seen()`);
  ok('which clears once they look', (await unread()) === 0 && (await news()) === false);
  const answer = async (a) => {
    await as('authenticated', ALICE);
    await db.exec(`select public.answer_interest(${ping}, '${a}')`);
    await as('authenticated', DAVE);
  };
  await answer('declined');
  ok('passing stays quiet', (await unread()) === 0);
  await answer('contacted');
  const again = await unread();
  await answer('open');
  ok('undoing a "messaged" clears the notice', again === 1 && (await unread()) === 0);
}
await as('authenticated', ALICE);
await db.exec(`select public.block_interest('dave', true)`);
ok('blocking hides their pings', (await db.query(`select count(*)::int n from public.my_interest_received()`)).rows[0].n === 0);
await asOwner();
await db.exec(`delete from public.interest_pings where sender_id = '${DAVE}'`);
await as('authenticated', DAVE);
await errs('and stops new ones', `select public.send_interest('alice', ${c1}, null, null, 'trade')`, 'taking pings');
await as('authenticated', ALICE);
await db.exec(`select public.block_interest('dave', false)`);
await db.exec(`update public.profiles set accepts_interest = false where id = '${ALICE}'`);
await as('authenticated', DAVE);
await errs('collectors can turn pings off', `select public.send_interest('alice', ${c1}, null, null, 'trade')`, 'taking pings');
await as('authenticated', ALICE);
await db.exec(`update public.profiles set accepts_interest = true where id = '${ALICE}'`);
await as('authenticated', DAVE);
const p2 = (await db.query(`select public.send_interest('alice', ${c1}, null, null, 'trade') id`)).rows[0].id;
await db.exec(`select public.withdraw_interest(${p2})`);
ok('senders can take a ping back', (await db.query(`select count(*)::int n from public.my_interest_sent()`)).rows[0].n === 0);
await as('anon');
await errs('visitors cannot ping', `select public.send_interest('alice', ${c1}, null, null, 'trade')`, 'permission');
await as('authenticated', ADMIN);
await db.exec(`select public.send_interest('alice', ${c1}, null, null, 'trade')`).catch(() => {});
ok('the export lists pings', Array.isArray((await db.query(`select public.admin_export_collector('${ALICE}') d`)).rows[0].d.interest_received));

console.log('\nadmin extras');
await asOwner();
await db.exec(`insert into public.ebay_sync_runs (started_at, listings, matched, removed) values (now() - interval '1 hour', 40, 30, 2);
  insert into public.ebay_sync_runs (started_at, error) values (now(), 'browse: 500')`);
await as('authenticated', ADMIN);
{
  const s = (await db.query(`select public.admin_ebay_sync_status() s`)).rows[0].s;
  ok('admins see the eBay sync runs, newest first', s.runs.length === 2 && s.runs[0].error === 'browse: 500' && s.runs[1].matched === 30);
  ok('with what the listings table holds', typeof s.listings === 'number' && typeof s.matched === 'number');
}
await as('authenticated', ALICE);
await errs('collectors cannot see sync status', `select public.admin_ebay_sync_status()`, 'Admins only');
await errs('nor read the runs', `select * from public.ebay_sync_runs`, 'permission');
await db.exec(`update public.creators set name = 'X' where code = 'CP'`);
ok('brand edits by collectors change nothing', (await db.query(`select count(*)::int n from public.creators where name = 'X'`)).rows[0].n === 0);
await as('anon');
await errs('visitors cannot see sync status', `select public.admin_ebay_sync_status()`, 'permission');
await as('authenticated', ADMIN);
{
  const before = (await db.query(`select name from public.series order by id limit 1`)).rows[0].name;
  await db.exec(`update public.series set notes = 'checked' where id = (select min(id) from public.series)`);
  ok('admins edit series', (await db.query(`select notes from public.series order by id limit 1`)).rows[0].notes === 'checked' && !!before);
  const m = (await db.query(`insert into public.misprints (shard_id, kind, label) values (${c1}, 'box', 'Test label') returning id`)).rows[0].id;
  await db.exec(`update public.misprints set replaced = true where id = ${m}`);
  await db.exec(`delete from public.misprints where id = ${m}`);
  ok('admins add, edit and remove misprints', (await db.query(`select count(*)::int n from public.misprints where id = ${m}`)).rows[0].n === 0);
}

console.log('\ncollector reports and warnings');
await asOwner();
await db.exec(`delete from public.interest_pings where sender_id = '${DAVE}'`);
await as('authenticated', DAVE);
const dPing = (await db.query(`select public.send_interest('alice', ${c1}, null, null, 'trade') id`)).rows[0].id;
await as('authenticated', ALICE);
await errs('reports need a few words', `select public.report_collector('dave', 'never_shipped', 'bad')`, 'sentence or two');
await errs('nobody reports themselves', `select public.report_collector('alice', 'other', 'This is about me somehow.')`, 'yourself');
await errs('reports need a reason from the list', `select public.report_collector('dave', 'rude', 'They were rude to me on Discord.')`, 'Pick what happened');
{
  const other = (await db.query(`select id from public.my_interest_received() where username <> 'dave' limit 1`)).rows[0]?.id;
  if (other) await errs('a ping must be between the two of you', `select public.report_collector('dave', 'other', 'Something odd happened here.', ${other})`, 'between the two');
}
const rep = (await db.query(`select public.report_collector('DAVE', 'never_shipped', 'I paid on Dec 1 and nothing arrived.', ${dPing}) id`)).rows[0].id;
ok('collectors report each other about a ping', !!rep);
await errs('once a day per collector', `select public.report_collector('dave', 'other', 'Another note about the same deal.')`, 'already reported');
await errs('reports cannot be read directly', `select * from public.collector_reports`, 'permission');
await errs('collectors cannot list reports', `select * from public.admin_collector_reports()`, 'Only admins');
await as('authenticated', DAVE);
await errs('nor see who reported them', `select * from public.admin_collector_reports()`, 'Only admins');
await as('anon');
await errs('visitors cannot report', `select public.report_collector('dave', 'other', 'Something odd happened here.')`, 'permission');
await as('authenticated', ADMIN);
{
  const rows = (await db.query(`select * from public.admin_collector_reports()`)).rows;
  const d = rows.find((r) => r.reported_username === 'dave');
  ok('admins see reports grouped by collector, with the ping', d?.open_reports === 1 && d.reports[0].reporter === 'alice' && d.reports[0].ping?.from_reporter === false && !!d.reports[0].ping.item);
  await errs('warnings need a suspension first', `select public.admin_warn_contacts('${DAVE}', 'scam')`, 'Suspend them first');
  const contacts = (await db.query(`select * from public.admin_ping_contacts('${DAVE}')`)).rows[0];
  ok('admins see how many collectors to warn', contacts.contacts >= 1 && contacts.warned === 0);
  await db.exec(`select public.admin_set_suspended('${DAVE}', true, 'Did not ship after payment')`);
  const warned = (await db.query(`select public.admin_warn_contacts('${DAVE}', 'Did not ship after payment') n`)).rows[0].n;
  ok('suspending then warning reaches their ping contacts', warned === contacts.contacts);
  ok('nobody is warned twice', (await db.query(`select public.admin_warn_contacts('${DAVE}', 'again') n`)).rows[0].n === 0);
  ok('and it goes in the log', (await db.query(`select count(*)::int n from public.moderation_actions where user_id = '${DAVE}' and action = 'warn_contacts'`)).rows[0].n === 2);
  ok('admins close reports', (await db.query(`select public.admin_close_collector_reports('${DAVE}', 'Suspended') n`)).rows[0].n === 1);
  await errs('only open ones', `select public.admin_close_collector_reports('${DAVE}', 'again')`, 'No open reports');
  ok('closed reports drop off the list', !(await db.query(`select * from public.admin_collector_reports()`)).rows.some((r) => r.reported_username === 'dave'));
  ok('but stay in the record', (await db.query(`select * from public.admin_collector_reports(true)`)).rows.some((r) => r.reported_username === 'dave'));
}
await as('authenticated', ALICE);
{
  const w = (await db.query(`select * from public.my_interest_warnings()`)).rows;
  ok('the warned collector sees who and what about', w.length === 1 && w[0].about_username === 'dave' && Number(w[0].shard_id) === Number(c1) && w[0].seen === false);
  const before = (await db.query(`select public.my_interest_unread() n`)).rows[0].n;
  await db.exec(`select public.mark_interest_warnings_seen()`);
  ok('warnings count in the bell until seen', before - (await db.query(`select public.my_interest_unread() n`)).rows[0].n === 1);
}
await as('authenticated', ADMIN);
ok('the export lists reports made', (await db.query(`select public.admin_export_collector('${ALICE}') d`)).rows[0].d.collector_reports_made.length === 1);
await db.exec(`select public.admin_set_suspended('${DAVE}', false, 'Test over')`);

console.log('\nguides seen');
await as('authenticated', ALICE);
await db.exec(`insert into public.guides_seen (user_id, guide) values ('${ALICE}', 'tour') on conflict do nothing`);
await db.exec(`insert into public.guides_seen (user_id, guide) values ('${ALICE}', 'tour') on conflict do nothing`);
ok('collectors mark guides seen, once each', (await db.query(`select count(*)::int n from public.guides_seen`)).rows[0].n === 1);
await errs('guide names are short slugs', `insert into public.guides_seen (user_id, guide) values ('${ALICE}', 'Not A Slug!')`, 'check');
await errs('nobody marks guides for someone else', `insert into public.guides_seen (user_id, guide) values ('${ADMIN}', 'tour')`, 'row-level security');
await as('authenticated', DAVE);
ok("nor sees anyone else's", (await db.query(`select count(*)::int n from public.guides_seen`)).rows[0].n === 0);
await as('anon');
await errs('visitors have no access', `select * from public.guides_seen`, 'permission');
await as('authenticated', ALICE);
await db.exec(`delete from public.guides_seen where guide = 'tour'`);
ok('collectors can reset their guides', (await db.query(`select count(*)::int n from public.guides_seen`)).rows[0].n === 0);
await db.exec(`insert into public.guides_seen (user_id, guide) values ('${ALICE}', 'checklist')`);
await as('authenticated', ADMIN);
ok('the export lists guides seen', (await db.query(`select public.admin_export_collector('${ALICE}') d`)).rows[0].d.guides_seen.length === 1);

console.log('\nmoderation');
const CAROL = '00000000-0000-0000-0000-0000000000c0';
await asOwner();
await db.exec(`insert into auth.users (id, email) values ('${CAROL}', 'carol@example.com');
  update public.profiles set username = 'carol', is_public = true, bio = 'Trading shards!' where id = '${CAROL}';
  insert into auth.sessions (user_id) values ('${CAROL}');
  insert into public.profile_contacts (user_id, ebay) values ('${CAROL}', 'carolsells');`);
await as('authenticated', CAROL);
const ideaC = (await db.query(`insert into public.set_ideas (author_id, title, drop_type_id) values ('${CAROL}', 'Carol set', ${EE}) returning id`)).rows[0].id;
for (let p = 1; p <= 5; p++)
  await db.exec(`insert into public.set_idea_slots (idea_id, position, design_ref_id) values (${ideaC}, ${p}, ${ref(p)})`);
await db.exec(`update public.set_ideas set status = 'published' where id = ${ideaC}`);
const carolSale = (await db.query(`insert into public.shard_sales (reporter_id, shard_id, price, sold_on, venue)
  values ('${CAROL}', ${u1}, 999, '2026-11-02', 'ebay') returning id`)).rows[0].id;

await as('authenticated', ALICE);
await errs('collectors cannot look people up', `select * from public.admin_find_collectors('carol')`, 'only admins');
await errs('collectors cannot suspend anyone', `select public.admin_set_suspended('${CAROL}', true, 'x')`, 'only admins');
await errs('collectors cannot read the moderation log', `insert into public.moderation_actions (action) values ('note')`, 'permission');
await db.exec(`insert into public.set_idea_reports (idea_id, reporter_id, reason) values (${ideaC}, '${ALICE}', 'Copied from my set')`);
ok('collectors see no suspensions', (await db.query(`select count(*)::int n from public.account_suspensions`)).rows[0].n === 0);

await as('authenticated', ADMIN);
const recent = (await db.query(`select * from public.admin_recent_sales(365)`)).rows;
ok('recent sales come with the shard and its typical price', recent.length > 0 && recent.every(r => r.item_code && 'typical' in r), JSON.stringify(recent.slice(0,2)));
const reports = (await db.query(`select * from public.admin_idea_reports()`)).rows;
ok('reported ideas are listed with reasons', reports.length >= 1 && Array.isArray(reports[0].reports) && reports[0].reports[0].reason, JSON.stringify(reports));
await db.exec(`select public.admin_dismiss_idea_reports(${reports[0].idea_id}, 'Fine')`);
ok('dismissing clears the reports', (await db.query(`select count(*)::int n from public.set_idea_reports where idea_id = ${reports[0].idea_id}`)).rows[0].n === 0);

await as('authenticated', ADMIN);
let found = (await db.query(`select * from public.admin_find_collectors('EXAMPLE.com')`)).rows;
ok('admins find collectors by email', found.length === 1 && found[0].username === 'carol' && found[0].email === 'carol@example.com');
ok('an empty search lists accounts', (await db.query(`select count(*)::int n from public.admin_find_collectors('')`)).rows[0].n >= 3);
await errs('admins cannot suspend themselves', `select public.admin_set_suspended('${ADMIN}', true, 'x')`, 'own account');
await errs('a suspension needs a reason', `select public.admin_set_suspended('${CAROL}', true, '  ')`, 'reason');

const carolSales = async () => (await db.query(`select count(*)::int n from public.shard_sales_public where shard_id = ${u1}`)).rows[0].n;
await as('anon');
const salesBefore = await carolSales();
ok('before: carol is public with an idea', (await db.query(`select count(*)::int n from public.set_idea_cards where id = ${ideaC}`)).rows[0].n === 1
  && (await db.query(`select count(*)::int n from public.profiles where id = '${CAROL}'`)).rows[0].n === 1);

await as('authenticated', ADMIN);
await db.exec(`select public.admin_set_suspended('${CAROL}', true, 'Fake sale reports')`);
await errs('cannot suspend twice', `select public.admin_set_suspended('${CAROL}', true, 'again')`, 'already');
await asOwner();
const banned = (await db.query(`select banned_until > now() + interval '50 years' b,
  (select count(*) from auth.sessions where user_id = '${CAROL}')::int s from auth.users where id = '${CAROL}'`)).rows[0];
ok('suspending bans sign-in and ends sessions', banned.b === true && banned.s === 0);
await as('anon');
ok('a suspended profile goes private', (await db.query(`select count(*)::int n from public.profiles where id = '${CAROL}'`)).rows[0].n === 0);
ok('their ideas disappear', (await db.query(`select count(*)::int n from public.set_idea_cards where id = ${ideaC}`)).rows[0].n === 0
  && (await db.query(`select count(*)::int n from public.set_ideas where id = ${ideaC}`)).rows[0].n === 0);
ok('their sales stop counting', (await carolSales()) === salesBefore - 1);
await as('authenticated', CAROL);
await db.exec(`update public.profiles set is_public = true where id = '${CAROL}'`);
ok('a suspended collector cannot go public again',
  (await db.query(`select is_public from public.profiles where id = '${CAROL}'`)).rows[0].is_public === false);

await as('authenticated', ADMIN);
await db.exec(`select public.admin_set_suspended('${CAROL}', false, 'Appeal accepted')`);
await asOwner();
ok('unsuspending lifts the ban and restores public',
  (await db.query(`select (select banned_until from auth.users where id = '${CAROL}') is null b,
    (select is_public from public.profiles where id = '${CAROL}') p`)).rows.every(r => r.b && r.p));
await as('anon');
ok('and brings back their ideas and sales', (await db.query(`select count(*)::int n from public.set_idea_cards where id = ${ideaC}`)).rows[0].n === 1
  && (await carolSales()) === salesBefore);

await as('authenticated', ALICE);
await db.exec(`insert into public.set_idea_reports (idea_id, reporter_id, reason) values (${ideaC}, '${ALICE}', 'Copied from my set')`);
await as('authenticated', ADMIN);
await db.exec(`select public.admin_remove('${CAROL}', 'bio', null, 'Spam link in bio')`);
await db.exec(`select public.admin_remove('${CAROL}', 'contacts', null, 'Scam handle')`);
await db.exec(`select public.admin_remove('${CAROL}', 'sale', ${carolSale}, 'False report')`);
await db.exec(`select public.admin_remove('${CAROL}', 'idea', ${ideaC}, 'Offensive title')`);
await errs('removing needs a reason', `select public.admin_remove('${CAROL}', 'bio', null, '')`, 'reason');
await errs('nothing left to clear', `select public.admin_remove('${CAROL}', 'bio', null, 'again')`, 'nothing');
await errs('unknown kinds are refused', `select public.admin_remove('${CAROL}', 'role', null, 'x')`, 'unknown');
await errs('a sale must be theirs', `select public.admin_remove('${CAROL}', 'sale', -1, 'x')`, 'no such');
await asOwner();
const cleared = (await db.query(`select (select bio from public.profiles where id = '${CAROL}') bio,
  (select count(*) from public.profile_contacts where user_id = '${CAROL}')::int c,
  (select count(*) from public.shard_sales where id = ${carolSale})::int s,
  (select hidden from public.set_ideas where id = ${ideaC}) h,
  (select count(*) from public.set_idea_reports where idea_id = ${ideaC})::int r`)).rows[0];
ok('removals clear the bio, contacts and sale, and hide the idea', cleared.bio === null && cleared.c === 0 && cleared.s === 0 && cleared.h === true && cleared.r === 0);

await as('authenticated', ADMIN);
await db.exec(`select public.admin_add_note('${CAROL}', 'warning', 'Second false report')`);
await errs('notes are a note or a warning', `select public.admin_add_note('${CAROL}', 'ban', 'x')`, 'note or a warning');
const detail = (await db.query(`select public.admin_collector('${CAROL}') d`)).rows[0].d;
ok('the collector page shows email, sales and the log',
  detail.profile.email === 'carol@example.com' && Array.isArray(detail.sales) && detail.log.length === 8
  && detail.log[0].action === 'warning' && detail.log.some(l => l.details?.was === 'Trading shards!'), JSON.stringify(detail.log.map(l => l.action)));
const exported = (await db.query(`select public.admin_export_collector('${CAROL}') d`)).rows[0].d;
ok('the export has their account and collection', exported.account.email === 'carol@example.com'
  && Array.isArray(exported.collection) && Array.isArray(exported.set_ideas) && !('role' in exported.profile));
ok('exports are logged', (await db.query(`select count(*)::int n from public.moderation_actions where action = 'export' and username = 'carol'`)).rows[0].n === 1);


await errs('admins cannot be deleted here', `select public.admin_delete_collector('${ADMIN}', 'x')`, 'own account');
await db.exec(`select public.admin_delete_collector('${CAROL}', 'Repeat infringer')`);
await asOwner();
ok('deleting removes the account', (await db.query(`select count(*)::int n from auth.users where id = '${CAROL}'`)).rows[0].n === 0);
const kept = (await db.query(`select count(*)::int n, bool_and(user_id is null) gone from public.moderation_actions where username = 'carol'`)).rows[0];
ok('the log keeps the username after deletion', kept.n === 10 && kept.gone === true, JSON.stringify(kept));

await asOwner();
console.log('\nnews');
await as('authenticated', ADMIN);
await db.exec(`insert into public.news_posts (slug, title, summary, body, published_at) values
  ('welcome', 'Welcome to Shardfolio', 'Hello', '# Hi', now() - interval '1 hour'),
  ('draft-post', 'A draft', '', '', null),
  ('later', 'Scheduled', '', '', now() + interval '1 day')`);
ok('admins can write and see every post', (await db.query(`select count(*)::int n from public.news_posts`)).rows[0].n === 3);
await db.exec(`update public.news_posts set title = 'Welcome!' where slug = 'welcome'`);
ok('admins can edit posts', (await db.query(`select title from public.news_posts where slug = 'welcome'`)).rows[0].title === 'Welcome!');
await errs('slugs must be lowercase words and dashes', `insert into public.news_posts (slug, title) values ('Bad Slug', 'x')`, 'check');
await errs('titles cannot be blank', `insert into public.news_posts (slug, title) values ('blank', '  ')`, 'check');
await errs('slugs are unique', `insert into public.news_posts (slug, title) values ('welcome', 'again')`, 'unique|duplicate');
await as('anon');
const anonNews = (await db.query(`select slug from public.news_posts`)).rows.map(r => r.slug);
ok('visitors see only published posts', anonNews.length === 1 && anonNews[0] === 'welcome', JSON.stringify(anonNews));
await errs('visitors cannot post', `insert into public.news_posts (slug, title) values ('spam', 'x')`, 'permission|row-level');
await as('authenticated', BOB);
ok('collectors see only published posts', (await db.query(`select count(*)::int n from public.news_posts`)).rows[0].n === 1);
await errs('collectors cannot post', `insert into public.news_posts (slug, title) values ('spam', 'x')`, 'row-level');
await db.exec(`update public.news_posts set title = 'Hacked'`);
await db.exec(`delete from public.news_posts`);
await asOwner();
ok('collectors cannot edit or delete posts',
  (await db.query(`select count(*)::int n from public.news_posts where title = 'Welcome!'`)).rows[0].n === 1);
await as('authenticated', ADMIN);
await db.exec(`delete from public.news_posts where slug in ('draft-post', 'later')`);
ok('admins can delete posts', (await db.query(`select count(*)::int n from public.news_posts`)).rows[0].n === 1);

await asOwner();
console.log('\nbacking plates');
const NONAME = '00000000-0000-0000-0000-0000000000e0';
const BEA = '00000000-0000-0000-0000-0000000000be';
await db.exec(`
  insert into auth.users (id) values ('${NONAME}');
  insert into auth.users (id) values ('${BEA}');
  update public.profiles set username = 'bea' where id = '${BEA}';
  insert into public.design_refs (displate_id, name, artist_name, artist_nick, image_url)
    values (9001, 'Night Skyline', 'Some Artist', 'someartist', 'https://cdn.displate.com/artwork/270x380/a.jpg'),
           (9002, 'Purple Haze', 'Other Artist', 'other', 'https://cdn.displate.com/artwork/270x380/b.jpg');
  insert into public.sets (series_id, creator_id, name, slug)
    select series_id, creator_id, 'Second Set', 'second-set' from public.sets where slug = 'cyberpunk-2077-neo-futures';
`);
const D1 = (await db.query(`select id from public.design_refs where displate_id = 9001`)).rows[0].id;
const D2 = (await db.query(`select id from public.design_refs where displate_id = 9002`)).rows[0].id;
const S1 = (await db.query(`select id from public.sets where slug = 'cyberpunk-2077-neo-futures'`)).rows[0].id;
const S2 = (await db.query(`select id from public.sets where slug = 'second-set'`)).rows[0].id;
const save = (plate, design, sets, extra = {}) => {
  const o = { size: 'M', finish: 'matte', orientation: 'landscape', tags: '{dark}', note: 'Purple sky', ...extra };
  return `select public.save_backing_plate(${plate ?? 'null'}, ${design}, '${o.size}', '${o.finish}',
    '${o.orientation}', '${o.tags}', '${o.note}', array[${sets.join(',')}]::bigint[]) id`;
};

await as('authenticated', ALICE);
const PLATE = (await db.query(save(null, D1, [S1, S2]))).rows[0].id;
ok('a collector can add a plate for several sets',
  (await db.query(`select cardinality(set_ids) n from public.backing_plate_cards where id = ${PLATE}`)).rows[0]?.n === 2);
await errs('a plate needs a set', save(null, D2, []), 'at least one set');
await errs('tags come from the list', save(null, D2, [S1], { tags: '{spooky}' }), 'check');
await errs('at most three tags', save(null, D2, [S1], { tags: '{dark,bright,retro,minimal}' }), 'check');
await errs('sizes are M, L or XL', save(null, D2, [S1], { size: 'XXL' }), 'check');
await db.query(save(PLATE, D1, [S1], { size: 'XL', note: 'Edited' }));
const edited = (await db.query(`select size, note, set_ids from public.backing_plate_cards where id = ${PLATE}`)).rows[0];
ok('authors can edit a plate and its sets', edited.size === 'XL' && edited.note === 'Edited' && edited.set_ids.length === 1,
  JSON.stringify(edited));
const withLayout = (layout) => `select public.save_backing_plate(${PLATE}, ${D1}, 'XL', 'matte', 'landscape', '{dark}', 'Edited',
  array[${S1}]::bigint[], '${JSON.stringify(layout)}'::jsonb)`;
await db.query(withLayout([{ s: 1, x: 0.1, y: 0.2 }, { s: 2, x: 0.5, y: 0.5 }]));
const laid = (await db.query(`select layout from public.backing_plate_cards where id = ${PLATE}`)).rows[0].layout;
ok('a plate keeps its shard layout', laid.length === 2 && laid[1].x === 0.5, JSON.stringify(laid));
await errs('layout positions stay on the plate', withLayout([{ s: 1, x: 1.5, y: 0 }]), 'check');
await errs('layout entries are only shard and position', withLayout([{ s: 1, x: 0, y: 0, img: 'x' }]), 'check');
await errs('layouts are lists', withLayout({ s: 1 }), 'check');
await errs('layouts hold at most 40 shards', withLayout(Array.from({ length: 41 }, (_, i) => ({ s: i, x: 0, y: 0 }))), 'check');
ok('saving without a layout keeps the plate valid', (await db.query(save(PLATE, D1, [S1], { size: 'XL', note: 'Edited' }))).rows[0].id === PLATE);
await errs('authors cannot like their own plate', `insert into public.backing_plate_likes (user_id, plate_id) values ('${ALICE}', ${PLATE})`, 'row-level');

await as('anon');
const anonPlate = (await db.query(`select author_username, design_name, image_url, like_count from public.backing_plate_cards`)).rows;
ok('visitors see plates with their design and author', anonPlate.length === 1 && anonPlate[0].author_username === 'alice'
  && anonPlate[0].design_name === 'Night Skyline', JSON.stringify(anonPlate));
await errs('visitors cannot add plates', save(null, D2, [S1]), 'permission');

await as('authenticated', BEA);
await errs('the same design cannot be suggested twice for a set', save(null, D1, [S1]), 'already a backing plate idea');
ok('but it can for another set', (await db.query(save(null, D1, [S2]))).rows[0].id > 0);
await errs('others cannot edit a plate', save(PLATE, D1, [S1], { note: 'Mine now' }), 'No such plate');
await errs('collectors cannot unhide or hide plates directly', `update public.backing_plates set hidden = true where id = ${PLATE}`, 'permission');
await db.exec(`delete from public.backing_plates where id = ${PLATE}`);
await db.exec(`insert into public.backing_plate_likes (user_id, plate_id) values ('${BEA}', ${PLATE})`);
const liked = (await db.query(`select like_count, liked_by_me from public.backing_plate_cards where id = ${PLATE}`)).rows[0];
ok('others cannot delete a plate, but can like it', liked?.like_count === 1 && liked.liked_by_me === true, JSON.stringify(liked));
await db.exec(`insert into public.backing_plate_reports (plate_id, reporter_id, reason) values (${PLATE}, '${BEA}', 'Not a Displate')`);
await errs('admin tools are for admins', `select public.admin_hide_plate(${PLATE}, true, 'x')`, 'admin');

await as('authenticated', ALICE);
ok('likes stay private', (await db.query(`select count(*)::int n from public.backing_plate_likes`)).rows[0].n === 0);
ok('reporters stay private', (await db.query(`select count(*)::int n from public.backing_plate_reports`)).rows[0].n === 0);

await as('authenticated', NONAME);
await errs('adding a plate needs a username', save(null, D2, [S1]), 'username');

await as('authenticated', ADMIN);
const preports = (await db.query(`select * from public.admin_plate_reports()`)).rows;
ok('admins see plate reports', preports.length === 1 && preports[0].plate_id === PLATE && preports[0].reports[0].reporter === 'bea',
  JSON.stringify(preports));
await db.exec(`select public.admin_hide_plate(${PLATE}, true, 'Not a real Displate')`);
ok('hiding clears reports and is logged',
  (await db.query(`select count(*)::int n from public.backing_plate_reports`)).rows[0].n === 0
  && (await db.query(`select count(*)::int n from public.moderation_actions where action = 'remove' and details->>'kind' = 'plate'`)).rows[0].n === 1);
await as('anon');
ok('hidden plates leave the gallery',
  (await db.query(`select count(*)::int n from public.backing_plate_cards where id = ${PLATE}`)).rows[0].n === 0);
await as('authenticated', ALICE);
ok('their author still sees a hidden plate',
  (await db.query(`select hidden from public.backing_plate_cards where id = ${PLATE}`)).rows[0]?.hidden === true);
await as('authenticated', BEA);
ok('a hidden plate frees its design for that set', (await db.query(save(null, D1, [S1]))).rows[0].id > 0);
await as('authenticated', ADMIN);
await db.exec(`select public.admin_set_suspended('${ALICE}', true, 'Testing plates')`);
await db.exec(`select public.admin_hide_plate(${PLATE}, false, 'Restored')`);
await as('anon');
ok("a suspended collector's plates are hidden",
  (await db.query(`select count(*)::int n from public.backing_plate_cards where author_username = 'alice'`)).rows[0].n === 0);
await as('authenticated', ADMIN);
await db.exec(`select public.admin_set_suspended('${ALICE}', false, 'Test over')`);
await as('anon');
ok('restored plates come back',
  (await db.query(`select count(*)::int n from public.backing_plate_cards where id = ${PLATE}`)).rows[0].n === 1);

await asOwner();
console.log('\nartist links');
await as('authenticated', NONAME);
await errs('linking an artist page needs a username', `insert into public.artist_links (artist_nick) values ('someartist')`, 'username');
await as('authenticated', BEA);
await db.exec(`insert into public.artist_links (artist_nick) values ('SomeArtist')`);
ok('a new artist link waits for review',
  (await db.query(`select status from public.artist_links where user_id = '${BEA}'`)).rows[0]?.status === 'pending');
await errs('collectors cannot approve their own link', `update public.artist_links set status = 'approved' where user_id = '${BEA}'`, 'permission');
await errs('nor link someone else', `insert into public.artist_links (user_id, artist_nick) values ('${ALICE}', 'x')`, 'permission');
await errs('artist names look like Displate ones', `update public.artist_links set artist_nick = 'has space' where user_id = '${BEA}'`, 'check');
await errs('review is for admins', `select * from public.admin_artist_links()`, 'admin');
await as('authenticated', ALICE);
await db.exec(`insert into public.artist_links (artist_nick) values ('someartist')`);
ok("collectors don't see others' waiting links",
  (await db.query(`select count(*)::int n from public.artist_links`)).rows[0].n === 1);
await as('anon');
ok('waiting links stay private', (await db.query(`select count(*)::int n from public.artist_links`)).rows[0].n === 0);
ok('plates credit nobody before approval',
  (await db.query(`select count(*)::int n from public.backing_plate_cards where artist_username is not null`)).rows[0].n === 0);

await as('authenticated', ADMIN);
const links = (await db.query(`select * from public.admin_artist_links()`)).rows;
ok('admins see waiting links with matching designs and plates',
  links.length === 2 && links.every((l) => l.status === 'pending' && l.designs >= 1 && l.plates >= 2), JSON.stringify(links));
await errs('turning a link down needs a note', `select public.admin_review_artist_link('${ALICE}', false, '')`, 'reason');
await db.exec(`select public.admin_review_artist_link('${BEA}', true, null)`);
await errs('only one collector per artist', `select public.admin_review_artist_link('${ALICE}', true, null)`, 'already approved');
ok('the review list names who holds the artist',
  (await db.query(`select taken_by from public.admin_artist_links() where username = 'alice'`)).rows[0].taken_by === 'bea');
await db.exec(`select public.admin_review_artist_link('${ALICE}', false, 'This artist is already linked to another collector')`);
ok('reviews are logged',
  (await db.query(`select count(*)::int n from public.moderation_actions where details->>'kind' = 'artist_link'`)).rows[0].n === 2);

await as('anon');
ok('approved links are public', (await db.query(`select artist_nick from public.artist_links`)).rows.map((r) => r.artist_nick).join() === 'SomeArtist');
const credited = (await db.query(`select distinct artist_username from public.backing_plate_cards where design_ref_id = ${D1}`)).rows;
ok("plates of the artist's designs credit them", credited.length === 1 && credited[0].artist_username === 'bea', JSON.stringify(credited));

await as('authenticated', ALICE);
const turned = (await db.query(`select status, review_note from public.artist_links where user_id = '${ALICE}'`)).rows[0];
ok('collectors see why their link was turned down', turned.status === 'rejected' && /already linked/.test(turned.review_note));
await db.exec(`update public.artist_links set artist_nick = artist_nick where user_id = '${ALICE}'`);
ok('saving it again asks for another look',
  (await db.query(`select status, review_note from public.artist_links where user_id = '${ALICE}'`)).rows[0].status === 'pending');

await as('authenticated', BEA);
await db.exec(`update public.artist_links set artist_nick = 'other' where user_id = '${BEA}'`);
ok('changing an approved link sends it back for review',
  (await db.query(`select status from public.artist_links where user_id = '${BEA}'`)).rows[0].status === 'pending');
await as('anon');
ok('and its credit goes until then',
  (await db.query(`select count(*)::int n from public.backing_plate_cards where artist_username is not null`)).rows[0].n === 0);
await as('authenticated', BEA);
await db.exec(`delete from public.artist_links where user_id = '${BEA}'`);
ok('collectors can remove their link', (await db.query(`select count(*)::int n from public.artist_links where user_id = '${BEA}'`)).rows[0].n === 0);

await asOwner();
await db.exec(`delete from public.artist_links`);

console.log('\nremoved Displate designs and notices');
{
await as('authenticated', ALICE);
await errs('only the checker records checks', `select public.record_design_check(${D1}, 404)`, 'permission');
await errs('nor lists designs to check', `select * from public.designs_to_check(10)`, 'permission');
await as('service_role');
const due = (await db.query(`select design_id from public.designs_to_check(10)`)).rows.map((r) => Number(r.design_id));
ok('designs with plates are due a check', due.includes(D1) && !due.includes(D2), JSON.stringify(due));
const check = async (status) => (await db.query(`select public.record_design_check(${D1}, ${status}) r`)).rows[0].r;
ok('a live design checks out', (await check(200)) === 'ok');
ok('and is not due again for a day', !(await db.query(`select design_id from public.designs_to_check(10)`)).rows.some((r) => Number(r.design_id) === D1));
ok('Displate being down proves nothing', (await check(503)) === 'skipped');
ok('nor does being blocked', (await check(403)) === 'skipped');
ok('a 404 marks a design missing', (await check(404)) === 'missing');
ok('a second 404 the same day is not enough', (await check(404)) === 'missing');
await asOwner();
ok('plates stay up while a design is only missing',
  (await db.query(`select count(*)::int n from public.backing_plates where design_ref_id = ${D1} and removed_at is not null`)).rows[0].n === 0);
await db.exec(`update public.design_refs set missing_since = now() - interval '21 hours' where id = ${D1}`);
await as('service_role');
ok('a 404 a day later removes it', (await check(404)) === 'removed');
await asOwner();
const gone = (await db.query(`select count(*)::int n, count(distinct author_id)::int a from public.backing_plates where design_ref_id = ${D1} and removed_at is not null`)).rows[0];
const told = (await db.query(`select count(*)::int n, count(distinct user_id)::int a from public.notices where kind = 'plate_removed'`)).rows[0];
ok("every plate of the design is taken down, and each suggester is told",
  gone.n >= 2 && told.n === gone.n && told.a === gone.a, JSON.stringify({ gone, told }));
await as('service_role');
ok('removed designs are not checked again',
  !(await db.query(`select design_id from public.designs_to_check(10)`)).rows.some((r) => Number(r.design_id) === D1));
await db.exec(`select public.log_link_check_run(now() - interval '1 minute', 3, 1, 1, 1, null)`);

await as('anon');
ok('removed plates leave the gallery',
  (await db.query(`select count(*)::int n from public.backing_plate_cards where design_ref_id = ${D1}`)).rows[0].n === 0);
await as('authenticated', ALICE);
const mine = (await db.query(`select removed_at from public.backing_plate_cards where id = ${PLATE}`)).rows[0];
ok('their suggester still sees them, marked removed', mine && mine.removed_at !== null);
const notes = (await db.query(`select kind, subject, seen from public.my_notices() where kind = 'plate_removed'`)).rows;
ok('the bell has a notice naming the design', notes.length === 1 && notes[0].kind === 'plate_removed'
  && notes[0].subject === 'Night Skyline' && !notes[0].seen, JSON.stringify(notes));
const bell = async () => (await db.query(`select public.my_interest_unread() n`)).rows[0].n;
ok('and counts it', (await bell()) >= 1);
const bellBefore = await bell();
const unseenNotices = (await db.query(`select count(*)::int n from public.my_notices() where not seen`)).rows[0].n;
await db.exec(`select public.mark_notices_seen()`);
ok('seeing notices clears them from the bell', (await bell()) === bellBefore - unseenNotices);
await errs('notices are private', `select * from public.notices`, 'permission');
await as('authenticated', BEA);
await errs('a removed design cannot be suggested again', save(null, D1, [S1]), 'removed this design');
await errs('the checks are for admins', `select public.admin_link_checks()`, 'admin');
await errs('and so is restoring', `select public.admin_restore_plate(${PLATE}, 'x')`, 'admin');

await as('authenticated', ADMIN);
const status = (await db.query(`select public.admin_link_checks() s`)).rows[0].s;
ok('admins see removed plates and recent runs', status.removed.length === gone.n && status.runs.length === 1
  && status.runs[0].removed === 1, JSON.stringify(status).slice(0, 300));
await db.exec(`select public.admin_restore_plate(${PLATE}, 'Still on Displate')`);
await asOwner();
ok('restoring brings back every plate of the design',
  (await db.query(`select count(*)::int n from public.backing_plates where design_ref_id = ${D1} and removed_at is not null`)).rows[0].n === 0);
ok('tells their suggesters',
  (await db.query(`select count(*)::int n from public.notices where kind = 'plate_restored'`)).rows[0].n === gone.n);
ok('and stops checking that design', (await db.query(`select link_checks_off, removed_at from public.design_refs where id = ${D1}`)).rows[0].link_checks_off === true);
await as('service_role');
ok('so a false alarm cannot repeat', (await check(404)) === 'skipped');

await as('authenticated', BEA);
await db.exec(`insert into public.artist_links (artist_nick) values ('someartist')`);
await as('authenticated', ADMIN);
await db.exec(`select public.admin_review_artist_link('${BEA}', true, null)`);
await as('authenticated', BEA);
ok('artist link reviews come with a notice',
  (await db.query(`select kind, subject from public.my_notices() where kind like 'artist_%'`)).rows[0]?.kind === 'artist_approved');

await asOwner();
await db.exec(`delete from public.artist_links; delete from public.notices;`);
}

console.log('\nexports include backing plates, artist links and notices');
{
await asOwner();
await db.exec(`insert into public.artist_links (user_id, artist_nick) values ('${BEA}', 'someartist');
  insert into public.notices (user_id, kind, subject) values ('${BEA}', 'artist_approved', 'someartist');`);
await as('authenticated', ADMIN);
const ex = (await db.query(`select public.admin_export_collector('${BEA}') x`)).rows[0].x;
ok('the export lists their backing plates with sets and layout',
  ex.backing_plates.length >= 1 && Array.isArray(ex.backing_plates[0].sets) && 'layout' in ex.backing_plates[0],
  JSON.stringify(ex.backing_plates).slice(0, 200));
ok('the plates they liked', ex.plates_liked.length >= 1 && ex.plates_liked[0].design === 'Night Skyline', JSON.stringify(ex.plates_liked));
ok('their artist link and notices', ex.artist_link?.artist_nick === 'someartist' && ex.notices.length === 1
  && !('user_id' in ex.notices[0]), JSON.stringify([ex.artist_link, ex.notices]));
ok('and plate reports (none left after a hide)', Array.isArray(ex.plates_reported));
await asOwner();
await db.exec(`insert into public.artist_links (user_id, artist_nick) values ('${ALICE}', 'aliceart');
  insert into public.notices (user_id, kind, subject) values ('${ALICE}', 'plate_removed', 'Night Skyline');`);
}

console.log('\nlimited editions: sync, access and admin corrections');
{
const ED = { displate_id: 7154557, title: 'Atropos (3 out of 3)', tier: 'ultra', maker_name: 'Anna Podedworna', maker_nick: 'akreon',
  licensed: false, run_size: 300, amount_left: 12, status: 'active', released_at: '2024-03-03T23:00:00Z', ends_at: null, size_code: 'L',
  long_cm: 67.5, short_cm: 48, orientation: 'portrait', price_cents: 29900, currency: 'USD', features: ['3D-printed wolves', "Gold 'glitter'"],
  image_url: 'https://cdn.displate.com/static.displate.com/560x784/limited/2024-02-26/ed8a_f671.jpg', photos: [] };
const saveEd = async (o = {}) => (await db.query(`select public.save_edition($1::jsonb) r`, [JSON.stringify({ ...ED, ...o })])).rows[0].r;
const plan = async () => (await db.query(`select * from public.edition_sync_plan()`)).rows[0];
const due = async () => (await db.query(`select array_agg(displate_id::int) ids from public.editions_to_read(30)`)).rows[0].ids ?? [];
{
  const r = (await db.query(`select * from public.editions order by released_at, displate_id`)).rows;
  const tail = r.find((e) => e.title === 'Tail of the Past');
  const gone = r.filter((e) => e.by_hand && e.tier !== 'lumino');
  const lum = r.filter((e) => e.tier === 'lumino');
  const fair = r.filter((e) => e.event);
  ok('the removed editions are in, with their art', gone.length === 20 && gone.every((e) => e.page_gone && e.image_url && e.size_code === (e.tier === 'ultra' ? 'L' : 'M')));
  ok('released at midnight in Poland', tail.run_size === 500 && new Date(tail.released_at).toISOString() === '2024-01-03T23:00:00.000Z' && r[0].photos.length === 8, JSON.stringify(tail));
  ok('the 15 Luminos too, two with a run', r.length === 40 && lum.length === 15 && lum.every((e) => e.by_hand && e.page_gone && e.photos.length === 6 && e.glow_photo === e.photos[0] && !e.features.some((f) => /cop(y|ies)/.test(f)))
    && lum.filter((e) => e.run_size).map((e) => e.run_size).sort().join() === '1111,500', JSON.stringify(lum.map((e) => [e.title, e.run_size])));
  ok('and the event exclusives, for the sync to look after', fair.length === 4 && fair.every((e) => e.tier === 'standard' && !e.by_hand && !e.page_gone && e.run_size === 1000));
  ok('a new database still fills itself', (await plan()).fill === true);
}
await db.exec(`delete from public.editions`);
await as('service_role');
ok('the first run fills and looks for editions', JSON.stringify(await plan()) === '{"fill":true,"discover":true,"rebuild":false}');
await saveEd({ displate_id: 7000009, event: 'Anime Expo 2025' });
await saveEd({ displate_id: 7000009, event: null });
await asOwner();
ok('the event stays with it', (await db.query(`select event from public.editions where displate_id = 7000009`)).rows[0].event === 'Anime Expo 2025');
await db.exec(`delete from public.editions`);
await as('service_role');
ok('found editions are queued once', (await db.query(`select public.queue_editions(array[7154557, 7154557, 5, 9]) n`)).rows[0].n === 3
  && (await db.query(`select public.queue_editions(array[5]) n`)).rows[0].n === 0);
ok('newest waiting first', JSON.stringify(await due()) === '[7154557,9,5]', JSON.stringify(await due()));
ok('a read edition is added and leaves the queue', (await saveEd()) === 'added' && !(await due()).includes(7154557));
ok('no rebuild while others wait', (await plan()).rebuild === false && (await plan()).fill === false);
for (let i = 0; i < 3; i++) await db.exec(`select public.miss_edition(5, '404', true); select public.miss_edition(9, '404', true)`);
ok('given up after three tries, then a rebuild is due', (await due()).length === 0 && (await plan()).rebuild === true);
{
  const soon = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
  await asOwner();
  const stale = () => db.exec(`update public.editions set checked_at = now() - interval '1 hour' where displate_id in (7000101, 7000102)`);
  await saveEd({ displate_id: 7000101, title: 'Tomorrow', status: 'upcoming', amount_left: 300, released_at: soon(20) });
  await saveEd({ displate_id: 7000102, title: 'Next week', status: 'upcoming', amount_left: 300, released_at: soon(170) });
  await stale();
  ok('a drop about to open is read every hour, a later one is not', JSON.stringify(await due()) === '[7000101]', JSON.stringify(await due()));
  const changed = async () => (await db.query(`select changed_at from public.editions where displate_id = 7000101`)).rows[0].changed_at;
  const at = (await db.query(`select released_at from public.editions where displate_id = 7000101`)).rows[0].released_at.toISOString();
  await saveEd({ displate_id: 7000101, title: 'Tomorrow', status: 'upcoming', amount_left: 300, released_at: at });
  const before = await changed();
  await saveEd({ displate_id: 7000101, title: 'Tomorrow', status: 'early', amount_left: 200, released_at: at });
  ok('going on sale early asks for a rebuild', before === null && (await changed()) !== null);
  await db.exec(`delete from public.editions where displate_id in (7000101, 7000102)`);
  await as('service_role');
}
await db.exec(`select public.log_edition_sync_run(now(), true, 3, 1, 2, true, null)`);
ok('after a run: nothing to look for or rebuild', JSON.stringify(await plan()) === '{"fill":false,"discover":false,"rebuild":false}');
ok('a second read updates stock but keeps the first price', (await saveEd({ amount_left: 0, status: 'sold_out', price_cents: 1, currency: 'EUR' })) === 'updated');
await errs('a bad page saves nothing', `select public.save_edition('${JSON.stringify({ ...ED, displate_id: 77, run_size: 0, features: [] })}'::jsonb)`, 'check');
await errs('images only from Displate', `select public.save_edition('${JSON.stringify({ ...ED, displate_id: 77, features: [], image_url: 'https://evil.example/x.jpg' })}'::jsonb)`, 'check');
await asOwner();
const row = (await db.query(`select * from public.editions where displate_id = 7154557`)).rows[0];
ok('facts saved', row.price_cents === 29900 && row.currency === 'USD' && row.amount_left === 0 && row.features.length === 2, JSON.stringify(row));
await db.exec(`update public.editions set checked_at = now() - interval '2 days' where displate_id = 7154557`);
await as('service_role');
ok('the latest edition is read daily even when sold out', JSON.stringify(await due()) === '[7154557]');
await saveEd({ displate_id: 8000000, released_at: '2026-12-01T23:00:00Z' });
ok('older sold out ones are left alone', (await due()).length === 0);
await db.exec(`select public.miss_edition(8000000, '404', true)`);

await as('anon');
ok('visitors see editions', (await db.query(`select count(*)::int n from public.editions`)).rows[0].n === 2);
ok('a page taken down ends its sale', (await db.query(`select status from public.editions where displate_id = 8000000`)).rows[0].status === 'ended');
await errs('visitors cannot see the queue', `select * from public.edition_queue`, 'permission');
await errs('visitors cannot sync', `select public.save_edition('{}'::jsonb)`, 'permission');
await as('authenticated', ALICE);
await errs('collectors cannot sync', `select public.queue_editions(array[1])`, 'permission');
await errs('collectors cannot use the admin tools', `select public.admin_edition_sync()`, 'admins');
await errs('or queue editions', `select public.admin_queue_edition(12)`, 'admins');
await errs('or add series', `insert into public.edition_series (name) values ('Mine')`, 'row-level');
await db.exec(`update public.editions set hidden = true`);
await asOwner();
ok('collectors cannot hide editions', (await db.query(`select count(*)::int n from public.editions where hidden`)).rows[0].n === 0);
await as('authenticated', ADMIN);
await errs('admins cannot change the facts', `update public.editions set run_size = 5 where displate_id = 7154557`, 'permission');
await db.exec(`insert into public.edition_series (name) values ('The Fates');
  update public.editions set display_name = 'Atropos', series_no = 3, series_id = (select id from public.edition_series where name = 'The Fates')
  where displate_id = 7154557; update public.editions set hidden = true where displate_id = 8000000;
  select public.admin_queue_edition(5);`);
await errs('an edition already here is not queued', `select public.admin_queue_edition(7154557)`, 'already');
const s = (await db.query(`select public.admin_edition_sync() s`)).rows[0].s;
ok('admins see the sync', s.waiting === 1 && s.given_up.length === 1 && s.runs.length === 1, JSON.stringify(s));
await as('service_role');
await saveEd({ title: 'Atropos new' });
await as('anon');
const kept = (await db.query(`select display_name, series_no, title from public.editions`)).rows;
ok('corrections survive the sync, and hidden ones are gone', kept.length === 1 && kept[0].display_name === 'Atropos' && kept[0].series_no === 3 && kept[0].title === 'Atropos new', JSON.stringify(kept));

// Photos of plates that glow or react to a blacklight.
const pic = (n) => `https://cdn.displate.com/static.displate.com/1200x1200/limited/2024-02-26/p${n}.jpg`;
const lit = { displate_id: 7000001, released_at: '2023-01-01T23:00:00Z', status: 'sold_out', photos: undefined };
const shot = async () => (await asOwner(), await db.query(`select photos, glow_photo, uv_photo from public.editions where displate_id = 7000001`)).rows[0];
await as('service_role');
await saveEd({ ...lit, features: ['Glows in the dark'] });
ok('a plate without photos is read again', (await due()).includes(7000001));
await saveEd({ ...lit, displate_id: 7000002, features: ['Juvenile dragon'] });
ok('whatever its finishes', (await due()).includes(7000002));
await saveEd({ ...lit, features: ['Glows in the dark'], photos: [pic(1), pic(2)] });
ok('once is enough', !(await due()).includes(7000001) && (await shot()).photos.length === 2);
await as('service_role');
await errs('photos only from Displate', `select public.save_edition('${JSON.stringify({ ...ED, ...lit, features: [], photos: [pic(1), 'https://evil.example/x.jpg'] })}'::jsonb)`, 'check');
await as('authenticated', ALICE);
await db.exec(`update public.editions set glow_photo = '${pic(1)}'`);
ok('collectors cannot pick photos', (await shot()).glow_photo === null);
await as('authenticated', ADMIN);
await errs('only one of its photos can be picked', `update public.editions set glow_photo = '${pic(9)}' where displate_id = 7000001`, 'check');
await errs('nor one for a plate without photos', `update public.editions set glow_photo = '${pic(1)}' where displate_id = 7000002`, 'check');
await errs('admins cannot change the photos', `update public.editions set photos = '{}' where displate_id = 7000001`, 'permission');
await db.exec(`update public.editions set glow_photo = '${pic(2)}', uv_photo = '' where displate_id = 7000001`);
await as('service_role');
await saveEd({ ...lit, features: [], photos: [] });
await saveEd({ ...lit, features: [] });
ok('a page without photos keeps the known ones', (await shot()).photos.length === 2 && (await shot()).glow_photo === pic(2) && (await shot()).uv_photo === '');
await as('service_role');
await saveEd({ ...lit, features: [], photos: [pic(3)] });
ok('a picked photo that is gone is picked again', (await shot()).glow_photo === null && (await shot()).uv_photo === '');
await as('service_role');
await saveEd({ ...lit, displate_id: 7000003, features: ['Blacklight effect'] });
await db.exec(`select public.miss_edition(7000003, '404', true)`);
ok('a missing page is not asked again for photos', !(await due()).includes(7000003));

// Editions outlive their Displate page.
const one = async (id) => (await asOwner(), await db.query(`select * from public.editions where displate_id = ${id}`)).rows[0];
const aged = async (id, days) => { await asOwner(); await db.exec(`update public.editions set checked_at = now() - interval '${days} days' where displate_id = ${id}`); await as('service_role'); };
const built = async () => { await as('service_role'); await db.exec(`select public.log_edition_sync_run(now(), true, 0, 0, 0, true, null)`); await db.exec(`select pg_sleep(0.01)`); };
ok('a taken down page is remembered, and the edition stays', (await one(7000003)).page_gone === true && (await one(7000003)).status === 'sold_out');
await asOwner();
await db.exec(`delete from public.edition_queue where tries < 3`);
await built();
ok('nothing to rebuild', (await plan()).rebuild === false);
await aged(7000001, 29);
ok('a sold out page is left alone for a month', !(await due()).includes(7000001));
await aged(7000001, 31);
ok('then looked at again', (await due()).includes(7000001));
await db.exec(`select public.miss_edition(7000001, 'x', false)`);
ok('an unreadable page is not a gone one', (await one(7000001)).page_gone === false);
await as('service_role');
ok('and needs no rebuild', (await plan()).rebuild === false);
await db.exec(`select public.miss_edition(7000001, '404', true)`);
ok('a page newly gone is due a rebuild', (await plan()).rebuild === true && (await one(7000001)).page_gone === true);
await built();
await aged(7000001, 8);
ok('a gone page is looked for weekly', (await due()).includes(7000001));
await db.exec(`select public.miss_edition(7000001, '404', true)`);
ok('still gone is no news', (await plan()).rebuild === false);
await saveEd({ ...lit, features: [] });
ok('one that comes back is listed again', (await plan()).rebuild === true && (await one(7000001)).page_gone === false);

const TAIL = { title: ' Tail of the Past ', tier: 'standard', maker_name: 'Jonna Hyttinen', licensed: false, run_size: 500, released: '2024-01-17', released_to: 'month', sold_out: true };
const hand = async (o = {}, id = null) => Number((await db.query(`select public.admin_save_edition($1::jsonb, $2::bigint) id`, [JSON.stringify({ ...TAIL, ...o }), id])).rows[0].id);
const handErr = (label, o, what, id = 'null') => errs(label, `select public.admin_save_edition('${JSON.stringify({ ...TAIL, ...o })}'::jsonb, ${id})`, what);
await as('anon');
await handErr('visitors cannot add editions', {}, 'permission');
await as('authenticated', ALICE);
await handErr('nor can collectors', {}, 'admins');
await built();
await as('authenticated', ADMIN);
const tail = await hand();
ok('an admin adds one Displate no longer lists', tail === 9000000001);
const tr = await one(tail);
ok('with its facts, no art, and a month for a date', tr.title === 'Tail of the Past' && tr.image_url === null && tr.page_gone && tr.by_hand && tr.status === 'sold_out'
  && Number(tr.long_cm) === 45 && tr.released_to === 'month' && new Date(tr.released_at).toISOString() === '2023-12-31T23:00:00.000Z', JSON.stringify(tr));
await as('service_role');
ok('it is due a rebuild', (await plan()).rebuild === true);
await aged(tail, 400);
ok('the sync never looks for its page', !(await due()).includes(tail));
await db.exec(`select public.miss_edition(${tail}, '404', true); select public.queue_editions(array[4591243])`);
await as('authenticated', ADMIN);
await handErr('not twice', { title: 'tail of the past' }, 'already');
await handErr('nor from the future', { title: 'Later', released: '2999-01-01' }, 'future');
await handErr('nor without a run', { title: 'Later', run_size: null }, 'how many');
await handErr('nor of an unknown kind', { title: 'Later', tier: 'mega' }, 'Lumino');
{
  const lumArt = 'https://cdn.displate.com/static.displate.com/560x784/lumino/2024-10-18/a_b.jpg';
  const id = await hand({ title: 'Order 66', tier: 'lumino', run_size: null, image_url: lumArt });
  const l = await one(id);
  ok('but a Lumino may have none', l.run_size === null && l.size_code === 'M' && l.image_url === lumArt);
  await db.exec(`insert into public.user_editions (user_id, displate_id, copy_no) values ('${ADMIN}', ${id}, 1500)`);
  ok('and any copy number', true);
  await asOwner();
  await db.exec(`delete from public.user_editions where displate_id = ${id}; delete from public.editions where displate_id = ${id}`);
  await as('authenticated', ADMIN);
}
await handErr('nor under a number already here', { title: 'Later', displate_id: 7000001 }, 'already');
ok('a known Displate number is kept', (await hand({ title: 'Tiger Dreams', displate_id: 4591243 })) === 4591243);
ok('the next without one follows on', (await hand({ title: 'The Phoenix', tier: 'ultra' })) === 9000000002 && Number((await one(9000000002)).long_cm) === 67.5);
await as('service_role');
ok('and it is no longer waiting to be read', !(await due()).includes(4591243));
await as('authenticated', ADMIN);
await hand({ run_size: 400, released_to: 'day' }, tail);
ok('an admin can put it right', (await one(tail)).run_size === 400 && (await one(tail)).released_to === 'day');
await as('authenticated', ADMIN);
await handErr("but not change Displate's facts", { title: 'Other' }, 'by hand', 7000001);
await as('authenticated', ALICE);
await db.exec(`insert into public.user_editions (user_id, displate_id) values ('${ALICE}', ${tail}); insert into public.edition_wishes (user_id, displate_id) values ('${ALICE}', 9000000002)`);
ok('collectors can own and want them like any other', (await db.query(`select count(*)::int n from public.user_editions where displate_id = ${tail}`)).rows[0].n === 1);
await asOwner();
await errs('only ones added by hand go without art', `update public.editions set image_url = null where displate_id = 7000001`, 'check');
await db.exec(`delete from public.user_editions where displate_id = ${tail}; delete from public.edition_wishes where displate_id = 9000000002; delete from public.editions where by_hand`);
await asOwner();
}

console.log('\nlimited editions: owned copies and wishlists');
{
const ID = 7154557; // a run of 300, sold out
const BOB = '00000000-0000-0000-0000-0000000000b9'; // the first Bob has been deleted by now
await db.exec(`insert into auth.users (id) values ('${BOB}'); update public.profiles set username = 'bobby' where id = '${BOB}'`);
await db.exec(`update public.editions set hidden = false; update public.profiles set is_public = true where id = '${ALICE}';
  update public.profiles set is_public = false where id = '${BOB}'`);
await as('service_role');
await db.query(`select public.save_edition($1::jsonb)`, [JSON.stringify({ displate_id: 6000001, title: 'Soon', tier: 'standard', maker_name: 'X', licensed: true,
  run_size: 10, amount_left: 10, status: 'upcoming', released_at: '2030-01-01T00:00:00Z', orientation: 'portrait', features: [], photos: [],
  image_url: 'https://cdn.displate.com/static.displate.com/560x784/limited/2024-02-26/ed8a_f671.jpg' })]);
const add = (uid, no, extra = '') => `insert into public.user_editions (user_id, displate_id, copy_no${extra && ', show_number'}) values ('${uid}', ${ID}, ${no}${extra && ', true'})`;
const n = async (sql) => (await db.query(sql)).rows[0].n;

await as('authenticated', ALICE);
await db.exec(add(ALICE, 127));
await db.exec(add(ALICE, 9, 'shown'));
await db.exec(add(ALICE, 'null') + ';' + add(ALICE, 'null'));
ok('several copies of one edition', await n(`select count(*)::int n from public.user_editions`) === 4);
await db.exec(`update public.user_editions set price_paid = 149.50, condition = 'sealed', has_box = true where copy_no = 127`);
await errs('the same number twice is refused', add(ALICE, 127), 'unique');
await errs('no number past the run', add(ALICE, 301), 'Only 300');
await errs('nor when edited', `update public.user_editions set copy_no = 999 where copy_no = 127`, 'Only 300');
await errs('or below one', add(ALICE, 0), 'check');
await errs('unknown condition refused', `update public.user_editions set condition = 'mint' where copy_no = 127`, 'check');
await errs('not before it is out', `insert into public.user_editions (user_id, displate_id) values ('${ALICE}', 6000001)`, 'out yet');
await asOwner();
await db.exec(`update public.editions set status = 'early' where displate_id = 6000001`);
await as('authenticated', ALICE);
await db.exec(`insert into public.user_editions (user_id, displate_id) values ('${ALICE}', 6000001); delete from public.user_editions where displate_id = 6000001`);
ok('early access copies can be listed', true);
await asOwner();
await db.exec(`update public.editions set status = 'upcoming' where displate_id = 6000001`);
await as('authenticated', ALICE);
await errs('a copy cannot become another edition', `update public.user_editions set displate_id = 6000001`, 'permission');
await errs('nor be given to someone', `update public.user_editions set user_id = '${BOB}'`, 'permission');
await errs('nor added for someone else', add(BOB, 5), 'row-level');
await db.exec(`insert into public.edition_wishes (user_id, displate_id) values ('${ALICE}', 6000001)`);
ok('one not out yet can be wished for', await n(`select count(*)::int n from public.edition_wishes`) === 1);
await errs('nor wished for someone else', `insert into public.edition_wishes (user_id, displate_id) values ('${BOB}', ${ID})`, 'row-level');

await as('authenticated', BOB);
await db.exec(add(BOB, 127));
ok('someone else can claim the same number', await n(`select count(*)::int n from public.user_editions`) === 1);
const seen = (await db.query(`select * from public.collector_editions where user_id = '${ALICE}' order by id`)).rows;
ok('others see a public collection', seen.length === 4 && seen[0].condition === 'sealed' && seen[0].has_box === true);
ok('but only numbers that are shown', seen[0].copy_no === null && seen[1].copy_no === 9);
ok('and never what was paid', !('price_paid' in seen[0]) && !('show_number' in seen[0]));
ok('a hidden number cannot be searched for', await n(`select count(*)::int n from public.collector_editions where user_id = '${ALICE}' and copy_no = 127`) === 0);
ok('nor other people edited', (await db.query(`update public.user_editions set price_paid = 1 where user_id = '${ALICE}'`)).affectedRows === 0);
await db.exec(`insert into public.edition_wishes (user_id, displate_id) values ('${BOB}', ${ID})`);
ok('you see your own private page', await n(`select count(*)::int n from public.collector_editions where user_id = '${BOB}'`) === 1);

await as('anon');
await errs('visitors cannot read the copies table', `select * from public.user_editions`, 'permission');
ok('visitors see public copies and wishes only', await n(`select count(*)::int n from public.collector_editions`) === 4
  && await n(`select count(*)::int n from public.edition_wishes`) === 1);
await errs('visitors cannot change them through the view', `delete from public.collector_editions`, 'permission|cannot');
await as('authenticated', ALICE);
await errs('nor collectors', `update public.collector_editions set condition = 'good'`, 'permission|cannot');
await db.exec(`update public.profiles set page_hidden_tabs = '{editions}' where id = '${ALICE}'`);
await errs('cannot land on a hidden editions tab', `update public.profiles set page_default_tab = 'editions' where id = '${ALICE}'`, 'check');
await db.exec(`update public.profiles set page_hidden_tabs = '{}', page_default_tab = 'editions' where id = '${ALICE}'`);
await errs('other tabs are still checked', `update public.profiles set page_hidden_tabs = '{nope}' where id = '${ALICE}'`, 'check');
await as('authenticated', ADMIN);
const d = (await db.query(`select public.admin_export_collector('${ALICE}') d`)).rows[0].d;
ok('the export lists copies and wishes', d.limited_editions.length === 4 && d.limited_editions.some((c) => c.price_paid === 149.5) && d.edition_wishlist.length === 1);
await asOwner();
for (let i = 0; i < 46; i++) await db.exec(add(ALICE, 'null'));
await errs('at most 50 copies of one edition', add(ALICE, 'null'), 'up to 50');
}

console.log('\nlimited editions: offers, matching and pings');
{
const ID = 7154557;
const OTHER = 7154558;
const BOB = '00000000-0000-0000-0000-0000000000b9';
const n = async (sql) => (await db.query(sql)).rows[0].n;
const one = async (sql) => (await db.query(sql)).rows[0];
await asOwner();
await db.query(`insert into public.editions (displate_id, title, tier, maker_name, licensed, run_size, amount_left, status, released_at, orientation, image_url)
  select ${OTHER}, 'Another', tier, maker_name, licensed, 1000, 0, 'sold_out', released_at, orientation, image_url from public.editions where displate_id = ${ID}`);
await db.exec(`update public.profiles set is_public = true, accepts_interest = true where id in ('${ALICE}', '${BOB}');
  delete from public.interest_blocks;
  insert into public.profile_contacts (user_id, discord) values ('${BOB}', 'bobby.b') on conflict (user_id) do update set discord = 'bobby.b';
  insert into public.user_editions (user_id, displate_id, copy_no) values ('${BOB}', ${OTHER}, 44)`);
const copy = async (no) => (await one(`select id from public.user_editions where user_id = '${ALICE}' and copy_no = ${no}`)).id;
const c127 = await copy(127), c9 = await copy(9);
const bobCopy = (await one(`select id from public.user_editions where user_id = '${BOB}' and displate_id = ${OTHER}`)).id;
const ping = (id, want, extra = '') => `select public.send_interest('alice', null, null, null, '${want}', p_copy => ${id}${extra}) id`;

await as('authenticated', ALICE);
await errs('a price needs a sale offer', `update public.user_editions set asking_price = 90 where id = ${c127}`, 'check');
await errs('trade offers have no price', `update public.user_editions set offer = 'trade', asking_price = 90 where id = ${c127}`, 'check');
await errs('nor a listing', `update public.user_editions set offer = 'trade', listing_url = 'https://www.ebay.com/itm/123456789012' where id = ${c127}`, 'check');
await errs('only real listing links', `update public.user_editions set offer = 'sale', listing_url = 'https://evil.example/itm/123456789012' where id = ${c127}`, 'check');
await errs('no made-up offer types', `update public.user_editions set offer = 'gift' where id = ${c127}`, 'check');
await db.exec(`update public.user_editions set offer = 'sale', asking_price = 199.99, listing_url = 'https://www.ebay.com/itm/123456789012' where id = ${c127};
  update public.user_editions set offer = 'trade' where id = ${c9}`);
ok('your own offers are marked as yours', await n(`select count(*)::int n from public.edition_offers where is_mine`) === 2);

await as('anon');
const offers = (await db.query(`select * from public.edition_offers order by id`)).rows;
ok('visitors see what is on offer', offers.length === 2 && offers[0].username === 'alice' && Number(offers[0].asking_price) === 199.99 && offers[0].is_mine === false);
ok('offers keep hidden numbers hidden', offers[0].copy_no === null && offers[1].copy_no === 9);
ok('and never say what was paid', !('price_paid' in offers[0]) && !('user_id' in offers[0]));
ok('collector pages show offers too', await n(`select count(*)::int n from public.collector_editions where offer is not null`) === 2);
await errs('visitors cannot change offers', `update public.edition_offers set asking_price = 1`, 'permission|cannot');
await errs('visitors cannot ping about editions', ping(c9, 'trade'), 'permission');

await as('authenticated', BOB);
const card = await one(`select * from public.collector_cards where username = 'alice'`);
ok('the directory lists editions for trade only', card.edition_spare_ids.map(Number).join() === String(ID));
ok('and wished-for editions', card.edition_wish_ids.length === 1);
ok('cards count each edition once and show some off', card.edition_count === 1 && card.edition_showcase_ids.map(Number).join() === String(ID));
await asOwner();
await db.exec(`update public.profiles set page_default_tab = null, page_hidden_tabs = '{editions}' where id = '${ALICE}'`);
await as('authenticated', BOB);
const quiet = await one(`select edition_count, edition_showcase_ids from public.collector_cards where username = 'alice'`);
ok('unless they hide that tab', quiet.edition_count === 0 && quiet.edition_showcase_ids.length === 0);
await asOwner();
await db.exec(`update public.profiles set page_hidden_tabs = '{}', updated_at = '2020-01-01' where id = '${BOB}';
  update public.profiles set page_hidden_tabs = '{}' where id = '${ALICE}'`);
await as('authenticated', BOB);
ok('marking an edition counts as active', (await one(`select last_active_at > now() - interval '1 day' a from public.collector_cards where username = 'bobby'`)).a);
await asOwner();
await db.exec(`update public.user_editions set offer = 'sale', asking_price = 500, listing_url = 'https://www.ebay.com/itm/123456789012', copy_no = 7, show_number = false
  where id = (select min(id) from public.user_editions where user_id = '${BOB}')`);
const adminCopy = Number((await one(`select min(id) id from public.user_editions where user_id = '${BOB}'`)).id);
await as('authenticated', BOB);
await errs('only admins take edition offers down', `select public.admin_remove('${ALICE}', 'edition_offer', ${adminCopy}, 'x')`, 'admin');
await as('authenticated', ADMIN);
const bobAdmin = (await one(`select public.admin_collector('${BOB}') d`)).d;
const bobOffer = bobAdmin.edition_offers.find((o) => Number(o.id) === adminCopy);
ok('admins see edition offers and copies', bobAdmin.counts.editions >= 1 && Number(bobOffer.asking_price) === 500 && !!bobOffer.listing_url);
ok('but not a hidden number or the price paid', bobOffer.copy_no === null && !('price_paid' in bobOffer));
await errs('an edition offer must be theirs', `select public.admin_remove('${ALICE}', 'edition_offer', ${adminCopy}, 'x')`, 'no such');
await db.exec(`select public.admin_remove('${BOB}', 'edition_offer', ${adminCopy}, 'Scam link')`);
await errs('nor taken down twice', `select public.admin_remove('${BOB}', 'edition_offer', ${adminCopy}, 'x')`, 'no such');
await asOwner();
const cleared = await one(`select offer, asking_price, listing_url, copy_no from public.user_editions where id = ${adminCopy}`);
ok('the offer goes and the copy stays', cleared.offer === null && cleared.asking_price === null && cleared.listing_url === null && cleared.copy_no === 7);
const lastLog = await one(`select details from public.moderation_actions where user_id = '${BOB}' and action = 'remove' order by id desc limit 1`);
ok('and the log keeps what it was', lastLog.details.listing_url.includes('ebay') && !('price_paid' in lastLog.details));
await as('authenticated', BOB);
ok('the older card columns are still there', Array.isArray(card.spare_ids) && Array.isArray(card.wish_ids) && Array.isArray(card.showcase_ids));
await errs('only the way it is offered', ping(c127, 'trade'), 'for sale only');
await errs('not your own copy as someone else\'s', ping(bobCopy, 'trade'), 'offering');
const idle = (await db.query(`select id from public.collector_editions where user_id = '${ALICE}' and offer is null limit 1`)).rows[0].id;
await errs('not a copy that is not offered', ping(idle, 'trade'), 'offering');
await errs('one thing at a time', `select public.send_interest('alice', 1, null, null, 'trade', p_copy => ${c9})`, 'Pick a shard');
await errs('trades only put in editions you own', ping(c9, 'trade', `, p_offering_editions => array[6000001]::bigint[]`), 'editions you own');
await errs('each edition once', ping(c9, 'trade', `, p_offering_editions => array[${OTHER}, ${OTHER}]::bigint[]`), 'editions you own');
await errs('buying puts nothing in', ping(c127, 'buy', `, p_offering_editions => array[${OTHER}]::bigint[]`), 'Only trades');
await errs('shards and editions share the limit of ten', ping(c9, 'trade', `, p_offering => array[1,2,3,4,5,6,7,8,9,10]::bigint[], p_offering_editions => array[${OTHER}]::bigint[]`), 'up to 10');
const shard = (await one(`select id from public.shards where status not in ('teased', 'announced') order by id limit 1`)).id;
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned) values ('${BOB}', ${shard}, 1) on conflict (user_id, shard_id) do update set qty_owned = 1`);
const id = (await one(ping(c9, 'trade', `, p_offering => array[${shard}]::bigint[], p_offering_editions => array[${OTHER}]::bigint[]`))).id;
ok('a shard and an edition for an edition', id > 0);
await errs('once per edition, whichever copy', ping(c127, 'buy'), 'already');
const sentRow = (await db.query(`select * from public.my_interest_sent()`)).rows[0];
ok('sent pings name the edition, not the copy', Number(sentRow.displate_id) === ID && !('copy_id' in sentRow) && sentRow.shard_id === null);

await as('authenticated', ALICE);
const got = (await db.query(`select * from public.my_interest_received()`)).rows.find((r) => r.id === id);
ok('the owner sees which copy and what is put in', Number(got.copy_id) === c9 && Number(got.displate_id) === ID
  && got.offering.map(Number).join() === String(shard) && got.offering_editions.map(Number).join() === String(OTHER));
await db.exec(`select public.answer_interest(${id}, 'contacted')`);
await errs('you cannot ping yourself', ping(c9, 'trade'), 'your own offer');

// An edition can also be put in for a shard.
await db.exec(`insert into public.user_shards (user_id, shard_id, qty_owned, offer, qty_for_trade) values ('${ALICE}', ${shard}, 2, 'trade', 1)
  on conflict (user_id, shard_id) do update set qty_owned = 2, offer = 'trade', qty_for_trade = 1, asking_price = null, listing_url = null`);
await as('authenticated', BOB);
ok('an edition for a shard', (await one(`select public.send_interest('alice', ${shard}, null, null, 'trade', null, null, array[${OTHER}]::bigint[]) id`)).id > 0);
await db.exec(`select public.report_collector('alice', 'fake_offer', 'They never had this one.', ${id})`);

await as('authenticated', ADMIN);
const rep = (await db.query(`select * from public.admin_collector_reports(false) where reported_username = 'alice'`)).rows[0];
ok('reports name the edition', rep.reports.some((r) => /Limited Edition/.test(r.ping?.item ?? '')), JSON.stringify(rep.reports).slice(0, 200));
await db.exec(`select public.admin_set_suspended('${BOB}', true, 'Testing warnings')`);
await db.exec(`select public.admin_warn_contacts('${BOB}', 'Testing warnings')`);
await as('authenticated', ALICE);
ok('warnings still reach them', (await db.query(`select * from public.my_interest_warnings() where about_username = 'bobby'`)).rows.length === 1);

await db.exec(`delete from public.user_editions where id = ${c9}`);
await asOwner();
const kept = await one(`select copy_id, displate_id from public.interest_pings where id = ${id}`);
ok('removing the copy keeps the ping', kept.copy_id === null && Number(kept.displate_id) === ID);
await db.exec(`update public.editions set hidden = true where displate_id = ${ID}`);
await as('anon');
ok('hidden editions are not on offer', await n(`select count(*)::int n from public.edition_offers`) === 0);
await asOwner();
await db.exec(`update public.editions set hidden = false where displate_id = ${ID}; update public.profiles set is_public = false where id = '${ALICE}'`);
await as('anon');
ok('nor are private collections', await n(`select count(*)::int n from public.edition_offers`) === 0);
await asOwner();
}

console.log('\nlimited editions: sale reports and values');
{
const ID = 7154557;
const BOB = '00000000-0000-0000-0000-0000000000b9';
const one = async (sql) => (await db.query(sql)).rows[0];
await asOwner();
await db.exec(`delete from public.sales_loggers; delete from public.account_suspensions where user_id = '${BOB}';
  delete from public.shard_sales where reporter_id in ('${ALICE}', '${BOB}');
  update public.editions set released_at = '2024-03-04T23:00:00Z', status = 'sold_out', hidden = false where displate_id = ${ID}`);
const sale = (who, price, on, extra = {}) => {
  const row = { displate_id: ID, reporter_id: who, price, sold_on: on, venue: 'ebay', ...extra };
  return `insert into public.edition_sales (${Object.keys(row).join(', ')}) values (${Object.values(row).map((v) => `'${v}'`).join(', ')})`;
};
await as('anon');
await errs('signed-out visitors cannot report', sale(ALICE, 100, '2026-01-01'), 'permission');
await as('authenticated', ALICE);
await errs('nor report as someone else', sale(BOB, 100, '2026-01-01'), 'row-level');
await errs('no free sales', sale(ALICE, 0, '2026-01-01'), 'check');
await errs('no future sales', sale(ALICE, 100, '2999-01-01'), 'future');
await errs('none before early access', sale(ALICE, 100, '2024-03-02'), 'out yet');
await errs('no plain http links', sale(ALICE, 100, '2026-01-01', { listing_url: 'http://x.example/1' }), 'check');
await errs('no made-up conditions', sale(ALICE, 100, '2026-01-01', { condition: 'mint' }), 'check');
await db.exec(sale(ALICE, 300, '2024-03-05')); // release day in Poland
await errs('the same report twice', sale(ALICE, 300, '2024-03-05'), 'duplicate');
const link = 'https://www.ebay.com/itm/123456789012';
await db.exec(sale(ALICE, 500, '2026-01-02', { listing_url: link, condition: 'sealed', sale_format: 'auction' }));
await as('authenticated', BOB);
await errs('a listing counts once, whoever reports it', sale(BOB, 510, '2026-01-02', { listing_url: link }), 'duplicate');
for (const [p, d] of [[200, '2026-01-03'], [220, '2026-01-04'], [240, '2026-01-05'], [9000, '2026-01-06']]) await db.exec(sale(BOB, p, d));
ok('reporters only read their own', (await one('select count(*)::int n from public.edition_sales')).n === 4);
const values = () => one(`select value::float, sales, low::float, high::float from public.edition_values where displate_id = ${ID}`);
await as('anon');
let v = await values();
ok('value is the median of the last five', v.value === 240 && v.sales === 6 && v.low === 200 && v.high === 9000, JSON.stringify(v));
await errs('nobody sees who reported', 'select reporter_id from public.edition_sales_public', 'does not exist');
ok('sales show their condition', (await one(`select condition c from public.edition_sales_public where listing_url = '${link}'`)).c === 'sealed');
await as('authenticated', BOB);
ok('your own are marked', (await one('select count(*) filter (where is_mine)::int n from public.edition_sales_public')).n === 4);
await db.exec('delete from public.edition_sales where price = 500');
await errs('only admins review reports', 'select * from public.admin_recent_edition_sales(365)', 'admin');
await as('authenticated', ADMIN);
ok('you cannot delete someone else\'s', (await one('select count(*)::int n from public.edition_sales where price = 500')).n === 1);
const odd = await one('select * from public.admin_recent_edition_sales(365) where price = 9000');
ok('admins see it against the usual price', Number(odd.typical) === 240 && odd.others === 5 && !!odd.name);
const seen = (await one(`select public.admin_collector('${BOB}') d`)).d.edition_sales;
ok('and on the collector', seen.length === 4);
await errs('a report must be theirs', `select public.admin_remove('${ALICE}', 'edition_sale', ${odd.id}, 'x')`, 'no such');
await db.exec(`select public.admin_remove('${BOB}', 'edition_sale', ${odd.id}, 'Typo')`);
v = await values();
ok('removing one changes the value', v.sales === 5 && v.high === 500 && v.value === 240, JSON.stringify(v));
ok('exports include them', (await one(`select public.admin_export_collector('${BOB}') d`)).d.edition_sale_reports.length === 3);
await db.exec(`select public.admin_set_suspended('${BOB}', true, 'test')`);
await as('anon');
ok('a suspended reporter\'s sales do not count', (await values()).sales === 2);
await as('authenticated', ADMIN);
await db.exec(`select public.admin_set_suspended('${BOB}', false, 'test')`);
// The daily limit covers shards and editions together.
await asOwner();
const shard = (await one(`select shard_id from public.shard_sales_public limit 1`))?.shard_id
  ?? (await one(`select sh.id shard_id from public.shards sh where sh.status not in ('teased', 'announced') limit 1`)).shard_id;
await as('authenticated', ALICE);
for (let i = 1; i <= 28; i++) await db.exec(sale(ALICE, i, '2026-02-01'));
await errs('thirty a day', sale(ALICE, 77, '2026-02-02'), 'most sales');
await errs('shards included', `insert into public.shard_sales (shard_id, reporter_id, price, sold_on, venue) values (${shard}, '${ALICE}', 5, '2026-02-02', 'ebay')`, 'most sales');
await asOwner();
await db.exec(`update public.editions set hidden = true where displate_id = ${ID}`);
await as('anon');
ok('hidden editions have no value', !(await values()));
await asOwner();
await db.exec(`update public.editions set hidden = false where displate_id = ${ID}`);
}

console.log('\nlimited editions: eBay listings');
{
const ID = 7154557;
const one = async (sql) => (await db.query(sql)).rows[0];
const count = async (sql) => (await one(`select count(*)::int n from ${sql}`)).n;
const row = (n, edition) => `('v1|${n}|0', ${edition ?? 'null'}, ${edition ? "'name'" : 'null'}, 'Displate Limited Edition ${n}', 200, 'https://www.ebay.com/itm/${n}')`;
const add = (rows) => `insert into public.edition_listings (item_id, displate_id, matched_by, title, price, url) values ${rows}`;
await as('service_role');
await db.exec(add(`${row(111, ID)}, ${row(222)}`));
await errs('only eBay links', add(row(333)).replace('www.ebay.com', 'evil.example'), 'check');
await as('anon');
ok('visitors only see matched listings', (await count('public.edition_listings')) === 1);
await errs('and cannot add any', add(row(444)), 'permission');
await errs('nor read nicknames', 'select * from public.edition_aliases', 'permission');
await as('authenticated', ALICE);
await errs('collectors cannot match', `select public.admin_match_edition_listing('v1|222|0', ${ID})`, 'admin');
await errs('nor add nicknames', `insert into public.edition_aliases (displate_id, alias) values (${ID}, 'Fate')`, 'row-level');
await as('authenticated', ADMIN);
ok('admins see the rest', (await count('public.edition_listings')) === 2);
await db.exec(`select public.admin_match_edition_listing('v1|222|0', ${ID}); select public.admin_match_edition_listing('v1|111|0');
  insert into public.edition_aliases (displate_id, alias) values (${ID}, 'Third Fate')`);
const by = async (n) => one(`select displate_id::int d, matched_by m from public.edition_listings where item_id = 'v1|${n}|0'`);
ok('matching by hand', (await by(222)).d === ID && (await by(222)).m === 'manual');
ok('and marking one as not an edition', (await by(111)).d === null && (await by(111)).m === null);
await errs('the same nickname twice', `insert into public.edition_aliases (displate_id, alias) values (${ID}, 'third fate')`, 'duplicate');
await db.exec(`select public.admin_clear_edition_match('v1|222|0')`);
ok('forgetting a decision', (await by(222)).d === null && (await count('public.edition_manual_matches')) === 1);
await as('service_role');
ok('the sync reads decisions and nicknames', (await count('public.edition_manual_matches')) === 1 && (await count('public.edition_aliases')) >= 1);
await db.exec(`delete from public.edition_listings`);
await asOwner();
ok('decisions go with their listing', (await count('public.edition_manual_matches')) === 0);
await db.exec(`insert into public.ebay_sync_runs (started_at, listings, matched, edition_listings, edition_error) values (now(), 5, 3, 0, 'eBay said no')`);
await as('authenticated', ADMIN);
ok('the log keeps editions apart', (await one('select public.admin_ebay_sync_status() s')).s.runs[0].edition_error === 'eBay said no');
await asOwner();
}

console.log('\nlimited editions: community feed');
{
const ID = 7154557;
const CAROL = '00000000-0000-0000-0000-0000000000c7';
const feed = async () => {
  await as('anon');
  const { rows } = await db.query(`select * from public.community_activity where kind = 'edition' and username = 'carol_le'`);
  await asOwner();
  return rows;
};
const add = (no) => db.exec(`insert into public.user_editions (user_id, displate_id, copy_no, price_paid) values ('${CAROL}', ${ID}, ${no}, 99)`);
await asOwner();
await db.exec(`insert into auth.users (id) values ('${CAROL}');
  update public.profiles set username = 'carol_le', is_public = false where id = '${CAROL}';
  update public.editions set hidden = false where displate_id = ${ID}`);
await add(41);
ok('a private collection stays out of the feed', (await feed()).length === 0);
await db.exec(`update public.profiles set is_public = true where id = '${CAROL}'`);
await add(42);
const rows = await feed();
ok('an added edition shows once, however many copies', rows.length === 1 && Number(rows[0].displate_id) === ID);
ok('without its number or price', !/\b(41|42|99)\b/.test(JSON.stringify({ ...rows[0], at: null })), JSON.stringify(rows[0]));
await as('anon');
ok('the rest of the feed still works', (await db.query(`select count(*)::int n from public.community_activity where kind = 'joined' and displate_id is null`)).rows[0].n > 0);
await asOwner();
await db.exec(`update public.editions set hidden = true where displate_id = ${ID}`);
ok('hidden editions stay out', (await feed()).length === 0);
await db.exec(`update public.editions set hidden = false where displate_id = ${ID};
  update public.user_editions set created_at = now() - interval '61 days' where user_id = '${CAROL}' and copy_no = 41`);
ok('another copy later is not news', (await feed()).length === 0);
await db.exec(`delete from public.user_editions where user_id = '${CAROL}'`);
ok('and a removed copy leaves the feed', (await feed()).length === 0);
await db.exec(`delete from auth.users where id = '${CAROL}'`);
}

console.log('\nsign-up: deleting an account removes profile and collection');
await db.exec(`delete from auth.users where id = '${ALICE}'`);
const gone = (await db.query(`select (select count(*) from public.profiles where id = '${ALICE}')::int p,
                          (select count(*) from public.user_shards where user_id = '${ALICE}')::int u,
                          (select count(*) from public.user_shard_notes where user_id = '${ALICE}')::int n`)).rows[0];
ok('alice profile, collection and notes gone', gone.p + gone.u + gone.n === 0);
const goneToo = (await db.query(`select (select count(*) from public.backing_plates where author_id = '${ALICE}')::int b,
                          (select count(*) from public.artist_links where user_id = '${ALICE}')::int l,
                          (select count(*) from public.notices where user_id = '${ALICE}')::int n`)).rows[0];
ok('and their backing plates, artist link and notices', goneToo.b + goneToo.l + goneToo.n === 0, JSON.stringify(goneToo));

ok('and their editions and edition wishlist', (await db.query(`select (select count(*) from public.user_editions where user_id = '${ALICE}')::int
  + (select count(*) from public.edition_sales where reporter_id = '${ALICE}')::int
  + (select count(*) from public.edition_wishes where user_id = '${ALICE}')::int n`)).rows[0].n === 0);

console.log('\nthe Beskar Bar: a shard sold on its own');
{
  await asOwner();
  const U = '00000000-0000-0000-0000-0000000000d7';
  const q1 = async (sql) => (await db.query(sql)).rows[0];
  await db.exec(`insert into public.creators (name, code) values ('Star Wars', 'SW') on conflict (code) do nothing;
    insert into public.series (drop_type_id, name, code) select id, 'Star Wars Light Sabers', 'SWLS' from public.drop_types where code = 'EE';
    insert into public.sets (series_id, creator_id, name, slug) select se.id, c.id, 'Star Wars Light Sabers', 'star-wars-light-sabers'
      from public.series se, public.creators c where se.code = 'SWLS' and c.code = 'SW'`);
  const mig = fs.readFileSync(path.join(migrationsDir, '20270217000000_beskar_bar.sql'), 'utf8');
  await db.exec(mig);
  await db.exec(mig); // running it twice changes nothing
  const bar = await q1(`select * from public.shard_catalog where item_code = 'SW-SWBB-C1-EE'`);
  ok('listed once, without a Displate link', bar.display_name === 'Beskar Bar' && bar.displate_art_url === null && bar.image_url.endsWith('/art/beskar-bar.jpg')
    && (await q1(`select count(*)::int n from public.design_aliases where alias = 'Beskar'`)).n === 1, JSON.stringify(bar));
  ok('the lightsabers name their event', (await q1(`select se.name from public.sets s join public.series se on se.id = s.series_id where s.slug = 'star-wars-light-sabers'`)).name === 'San Diego Comic-Con 2026');
  await db.exec(`insert into auth.users (id) values ('${U}'); update public.profiles set username = 'barfan', is_public = true where id = '${U}';
    insert into public.user_shards (user_id, shard_id, qty_owned) values ('${U}', ${bar.shard_id}, 1)`);
  const card = await q1(`select unique_owned, sets_complete from public.collector_cards where username = 'barfan'`);
  ok('owning it counts as a shard, not a set', card.unique_owned === 1 && card.sets_complete === 0, JSON.stringify(card));
  ok('nor is a completed set logged', (await db.query(`select kind from public.collector_events where user_id = '${U}'`)).rows.map((r) => r.kind).join() === 'added');
}

console.log('\nthe Textra XS prototype');
{
  await asOwner();
  const q1 = async (sql) => (await db.query(sql)).rows[0];
  // The database here is seeded after the migrations, so list it again on Vader's shard.
  await db.exec(`insert into public.designs (set_id, name, design_no) select id, 'Darth Vader''s Lightsaber', 5 from public.sets where slug = 'star-wars-light-sabers' on conflict do nothing;
    insert into public.shards (design_id, rarity_id, variant_no, item_code) select d.id, r.id, 5, 'SW-SWLS-C5-EE' from public.designs d join public.sets s on s.id = d.set_id, public.rarities r
      where s.slug = 'star-wars-light-sabers' and d.design_no = 5 and r.code = 'C' on conflict do nothing`);
  const mig = fs.readFileSync(path.join(migrationsDir, '20270219000000_oddity_pictures.sql'), 'utf8');
  const insert = mig.slice(mig.indexOf('insert into public.misprints'), mig.indexOf('commit;'));
  await db.exec(insert);
  await db.exec(insert); // running it twice changes nothing
  const m = await q1(`select count(*)::int n, min(cardinality(pictures)) pictures from public.misprints where kind = 'prototype'`);
  ok('listed once, with its picture', m.n === 1 && m.pictures === 1, JSON.stringify(m));
}

console.log('\nAI art reports: private, sourced and reviewed');
{
  await asOwner();
  const [OLD, NEW] = ['00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2'];
  await db.exec(`insert into auth.users (id) values ('${OLD}'), ('${NEW}');
    update public.profiles set username = 'oldhand', created_at = now() - interval '30 days' where id = '${OLD}';
    update public.profiles set username = 'newhand' where id = '${NEW}'`);
  const ids = [];
  for (let i = 0; i < 7; i++) ids.push((await db.query(`insert into public.design_refs (displate_id, name, artist_nick, image_url)
    values (${8800001 + i}, 'Test design ${i}', 'someartist', 'https://cdn.displate.com/artwork/x.jpg') returning id`)).rows[0].id);
  const MARKER = `'{"result":"SynthID watermark detected","image_from":"displate","width":857,"height":1200,"checked_on":"2026-12-01","junk":"x"}'::jsonb`;
  const send = (d, basis = 'artist_says_ai', src = "'https://example.com/post'", tool = 'null', details = 'They say so in this post.') =>
    `select public.report_ai_art(${d}, '${basis}', ${src}, ${tool}, '${details}'${basis === 'marker' ? `, ${MARKER}` : ''})`;

  await as('authenticated', OLD);
  await errs('nobody but admins can report while it is hidden', `select public.report_ai_art(${ids[0]}, 'artist_says_ai', 'https://example.com/post', null, 'They say so in this post.')`, 'open yet');
  await asOwner();
  await db.exec('update public.ai_settings set is_open = true');
  await as('anon');
  await errs('visitors cannot send one', send(ids[0]), 'permission');
  await errs('or read them', 'select * from public.ai_reports', 'permission');
  await as('authenticated', NEW);
  await errs('new accounts wait a week', send(ids[0]), 'after a week');
  await as('authenticated', OLD);
  await errs('a statement needs its link', send(ids[0], 'artist_says_ai', 'null'), 'link');
  await errs('an https one', send(ids[0], 'artist_says_ai', "'javascript:alert(1)'"), 'https');
  await errs('"looks like AI" is not a basis', send(ids[0], 'looks_like_ai'), 'Pick what you found');
  await errs('a marker needs its tool', send(ids[0], 'marker', 'null'), 'tool');
  await errs('and some detail', send(ids[0], 'marker', 'null', "'openai_verify'", 'yes'), 'sentence');
  await db.exec(send(ids[0]));
  await errs('one waiting report per design', send(ids[0]), 'already waiting');
  await db.exec(send(ids[1], 'marker', 'null', "'openai_verify'"));
  await db.exec(send(ids[2], 'artist_says_no_ai'));
  await db.exec(send(ids[3]));
  await db.exec(send(ids[4]));
  await errs('five a day', send(ids[5]), 'most you can send');
  await errs('collectors cannot read the table', 'select * from public.ai_reports', 'permission');
  await errs('or the queue', 'select * from public.admin_ai_reports()', 'Only admins');
  await errs('or decide', 'select public.admin_review_ai_report(1, \'sourced\', \'x\')', 'Only admins');
  const mine = (await db.query('select * from public.my_ai_reports()')).rows;
  ok('they see their own, still waiting', mine.length === 5 && mine.every((r) => r.decision === null));
  await as('authenticated', NEW);
  ok('and nobody else\'s', (await db.query('select * from public.my_ai_reports()')).rows.length === 0);

  await as('authenticated', ADMIN);
  const queue = (await db.query('select * from public.admin_ai_reports()')).rows;
  ok('admins see them by design', queue.length === 5 && queue.every((q) => q.waiting === 1 && q.reports[0].reporter === 'oldhand'), JSON.stringify(queue[0]));
  const id = queue.find((q) => Number(q.design_ref_id) === Number(ids[0])).reports[0].id;
  await errs('a decision needs a reason', `select public.admin_review_ai_report(${id}, 'sourced', ' ')`, 'reason');
  await errs('and must be one of the two', `select public.admin_review_ai_report(${id}, 'is_ai', 'x')`, 'Pick a decision');
  await db.exec(`select public.admin_review_ai_report(${id}, 'sourced', 'Read the post')`);
  await db.exec(`select public.admin_review_ai_report(${id}, 'not_enough', 'Not the same artist')`);
  ok('a decided report leaves the queue', (await db.query('select * from public.admin_ai_reports()')).rows.length === 4);
  ok('but stays in the record', (await db.query('select * from public.admin_ai_reports(true)')).rows.length === 5);
  const log = (await db.query(`select username, details from public.moderation_actions where action = 'review_ai_report' order by id`)).rows;
  ok('each decision is logged, naming no collector', log.length === 2 && log.every((l) => l.username === null) && log[1].details.from === 'sourced', JSON.stringify(log));
  ok('the export lists reports made', (await db.query(`select public.admin_export_collector('${OLD}') d`)).rows[0].d.ai_reports_made.length === 5);

  await asOwner();
  await db.exec(`delete from auth.users where id = '${OLD}'`);
  ok('reports outlive the account, without its name', (await db.query('select count(*)::int n from public.ai_reports where reporter_id is null')).rows[0].n === 5);
}

console.log('\nAI markers: every detail, from a big enough image');
{
  await asOwner();
  const DEV = '00000000-0000-0000-0000-0000000000f9';
  await db.exec(`update public.ai_settings set is_open = true;
    insert into auth.users (id) values ('${DEV}');
    update public.profiles set username = 'checker', created_at = now() - interval '30 days' where id = '${DEV}';
    insert into public.design_refs (displate_id, name, image_url) values (8700001, 'Marked', 'https://cdn.displate.com/artwork/x.jpg')`);
  const id = (await db.query('select id from public.design_refs where displate_id = 8700001')).rows[0].id;
  const base = { result: 'Watermark detected', image_from: 'displate', width: 857, height: 1200, checked_on: '2026-12-01' };
  const send = (f, tool = 'google_synthid') =>
    `select public.report_ai_art(${id}, 'marker', null, '${tool}', 'Ran it twice, same result.', ${f === null ? 'null' : `'${JSON.stringify(f)}'::jsonb`}) r`;
  await as('authenticated', DEV);
  await errs('a marker needs its details', send(null), 'exactly what the tool');
  await errs('what the tool said', send({ ...base, result: '' }), 'exactly what the tool');
  await errs('where the image came from', send({ ...base, image_from: 'dunno' }), 'where the image');
  await errs('its size', send({ ...base, width: 'big' }), 'size in pixels');
  await errs('a big enough image', send({ ...base, width: 400, height: 560 }), 'too small');
  await errs('a real date', send({ ...base, checked_on: '2026-02-31' }), 'when it was checked');
  await errs('not one in the future', send({ ...base, checked_on: '2099-01-01' }), 'when it was checked');
  await errs('and a name for another tool', send(base, 'other'), 'Name the tool');
  const r = (await db.query(send({ ...base, junk: 'x' }))).rows[0].r;
  await as('authenticated', ADMIN);
  const q = (await db.query('select * from public.admin_ai_reports()')).rows.find((d) => Number(d.displate_id) === 8700001);
  ok('admins see the details, and nothing extra', q.reports[0].finding.width === 857 && !('junk' in q.reports[0].finding));
  await db.exec(`select public.admin_review_ai_report(${r}, 'sourced', 'Ran it again')`);
  await errs('a label cannot shrink the image', `select public.admin_save_ai_label(${r}, 'https://example.com/r', 'The tool reported a watermark.', '${JSON.stringify({ ...base, width: 100, height: 100 })}'::jsonb)`, 'too small');
  await db.exec(`select public.admin_save_ai_label(${r}, 'https://example.com/r', 'The tool reported a watermark.')`);
  await as('anon');
  const [l] = (await db.query('select * from public.ai_labels_for(8700001)')).rows;
  ok('the label shows them all', l.finding.result === 'Watermark detected' && l.finding.height === 1200 && l.finding.checked_on === '2026-12-01');
  await errs('the checker is internal', "select public.ai_clean_finding('{}'::jsonb, 'other')", 'permission');
  await asOwner();
  await db.exec('delete from public.ai_labels where source_url = \'https://example.com/r\'; update public.ai_settings set is_open = false');
  await db.exec(`delete from public.ai_reports where id = ${r}`);
}

console.log('\nAI labels: sourced, answerable and hidden until opened');
{
  await asOwner();
  await db.exec('update public.ai_settings set is_open = false');
  const row = async (q) => (await db.query(q)).rows[0];
  const D = 8800003; // 'Test design 2', reported as "artist says no AI"
  const rep = (await row(`select r.id from public.ai_reports r join public.design_refs d on d.id = r.design_ref_id where d.displate_id = ${D}`)).id;
  const seen = async () => (await db.query(`select * from public.ai_labels_for(${D})`)).rows;
  const answer = (l, kind = 'dispute', role = 'artist', contact = 'artist@example.com', msg = 'That post is not mine at all.') =>
    `select public.answer_ai_label(${l}, '${kind}', '${role}', '${contact}', '${msg}') r`;
  const waiting = async () => (await row('select id from public.ai_answers where resolved_at is null order by id limit 1')).id;

  await as('authenticated', ADMIN);
  const save = (src = 'https://example.com/post', words = 'The artist says the piece is painted by hand.') =>
    `select public.admin_save_ai_label(${rep}, '${src}', '${words}') id`;
  await errs('no label before its source is checked', save(), 'Check its source');
  await db.exec(`select public.admin_review_ai_report(${rep}, 'sourced', 'Read it')`);
  await errs('no label without a link', save(''), 'needs a link');
  const L = (await row(save())).id;
  ok('changing the words keeps one label', (await row(save('https://example.com/post', 'The artist says it is painted by hand.'))).id === L);
  ok('admins can see it while hidden', (await seen()).length === 1);
  for (const [who, uid] of [['anon', null], ['authenticated', BOB]]) {
    await as(who, uid);
    ok(`${who} cannot, while hidden`, (await seen()).length === 0);
    await errs('nor answer it', answer(L), 'open yet');
    await errs('nor read the tables', 'select * from public.ai_labels', 'permission');
    await errs('nor the answers', 'select * from public.ai_answers', 'permission');
    await errs('nor the switch', 'select * from public.ai_settings', 'permission');
  }
  await as('authenticated', BOB);
  await errs('collectors cannot write labels', save(), 'Only admins');
  await errs('or settle answers', "select public.admin_settle_ai_answer(1, true, false, 'x')", 'Only admins');
  await errs('or withdraw them', `select public.admin_withdraw_ai_label(${L}, 'x')`, 'Only admins');

  await asOwner();
  await db.exec('update public.ai_settings set is_open = true');
  await as('anon');
  ok('once open, visitors see it with its source', (await seen())[0]?.source_url === 'https://example.com/post');
  await errs('an answer needs an email', answer(L, 'dispute', 'artist', 'nope'), 'email');
  ok('someone else disputing does not hide it', (await row(answer(L, 'dispute', 'other'))).r === 'waiting' && (await seen()).length === 1);
  ok('the artist disputing does, without an account', (await row(answer(L))).r === 'hidden' && (await seen()).length === 0);
  await as('authenticated', ADMIN);
  await db.exec(save());
  ok('editing does not bring back a disputed label', (await seen()).length === 0);
  await asOwner(); let a = await waiting(); await as('authenticated', ADMIN);
  await db.exec(`select public.admin_settle_ai_answer(${a}, true, false, 'Not the artist')`);
  ok('nor does settling somebody else\'s dispute', (await seen()).length === 0);
  await asOwner(); a = await waiting(); await as('authenticated', ADMIN);
  await db.exec(`select public.admin_settle_ai_answer(${a}, true, false, 'It is their account')`);
  ok('a kept label shows again', (await seen()).length === 1);
  await asOwner();
  ok('emails go once dealt with', (await row('select count(*)::int n from public.ai_answers where contact is not null')).n === 0);
  await as('anon');
  ok('a checked label is not hidden twice', (await row(answer(L))).r === 'waiting' && (await seen()).length === 1);
  await db.exec(answer(L, 'reply', 'artist', 'artist@example.com', 'Here is how I made it.'));
  await asOwner(); a = await waiting(); await as('authenticated', ADMIN);
  await errs('a dispute is never published', `select public.admin_settle_ai_answer(${a}, true, true, 'x')`, 'Only a reply');
  await db.exec(`select public.admin_settle_ai_answer(${a}, true, false, 'Same as before')`);
  await asOwner(); a = await waiting(); await as('authenticated', ADMIN);
  await db.exec(`select public.admin_settle_ai_answer(${a}, true, true, 'Really them')`);
  await as('anon');
  ok('a reply shows as written', (await seen())[0].reply === 'Here is how I made it.');
  for (let i = 0; i < 5; i++) await db.exec(answer(L));
  await errs('answers are capped', answer(L), 'email us');
  await as('authenticated', ADMIN);
  await db.exec(`select public.admin_review_ai_report(${rep}, 'not_enough', 'The post was taken down')`);
  ok('a label goes when its source stops holding up', (await seen()).length === 0 && (await db.query('select * from public.admin_ai_labels()')).rows.length === 0);
  await asOwner();
  ok('and its waiting answers are settled, emails removed', (await row('select count(*)::int n from public.ai_answers where resolved_at is null or contact is not null')).n === 0);
  await db.exec('update public.ai_settings set is_open = false');
}

console.log('\nAI statements: artists about their own work');
{
  await asOwner();
  const [ART, FAN] = ['00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2'];
  await db.exec(`insert into auth.users (id) values ('${ART}'), ('${FAN}');
    update public.profiles set username = 'painter' where id = '${ART}';
    update public.profiles set username = 'fan' where id = '${FAN}';
    insert into public.design_refs (displate_id, name, artist_nick, image_url) values
      (8900001, 'Mine', 'ThePainter', 'https://cdn.displate.com/artwork/x.jpg'),
      (8900002, 'Mine too', 'thepainter', 'https://cdn.displate.com/artwork/x.jpg'),
      (8900003, 'Not mine', 'someoneelse', 'https://cdn.displate.com/artwork/x.jpg');
    insert into public.artist_links (user_id, artist_nick) values ('${ART}', 'thepainter')`);
  const say = (d, uses, note = 'null') => `select public.save_ai_statement(${d}, ${uses === null ? 'null' : `'${uses}'`}, ${note})`;
  const shown = async (d) => (await db.query(`select * from public.ai_statement_for(${d})`)).rows[0];

  await as('authenticated', ART);
  await errs('nobody can make one while it is hidden', say(8900001, 'none'), 'open yet');
  await asOwner();
  await db.exec('update public.ai_settings set is_open = true');
  await as('anon');
  await errs('visitors cannot make one', say(8900001, 'none'), 'permission');
  await as('authenticated', ART);
  await errs('nor an artist whose page is not approved', say(8900001, 'none'), 'Link your Displate');
  await asOwner();
  await db.exec(`update public.artist_links set status = 'approved' where user_id = '${ART}'`);
  await as('authenticated', FAN);
  await errs('nor another collector', say(8900001, 'yes'), 'Link your Displate');
  await as('authenticated', ART);
  await errs('nor about somebody else\'s design', say(8900003, 'yes'), 'on your artist page');
  await errs('one design is yes or no', say(8900001, 'some'), 'Pick an answer');
  await db.exec(say('null', 'none', "'Painted by hand'"));
  await db.exec(say(8900001, 'yes'));
  await as('anon');
  const one = await shown(8900001), two = await shown(8900002);
  ok('what they say about a design wins', one.about_design && one.uses_ai === 'yes');
  ok('otherwise what they say about all their work', !two.about_design && two.uses_ai === 'none' && two.note === 'Painted by hand');
  ok('it never spreads to other artists', (await shown(8900003)) === undefined);
  await errs('the table is closed', 'select * from public.ai_statements', 'permission');
  await as('authenticated', ART);
  await db.exec(say(8900001, 'none'));
  ok('they can change their mind', (await shown(8900001)).uses_ai === 'none' && (await db.query('select * from public.my_ai_statements()')).rows.length === 2);
  await db.exec(say(8900001, null));
  ok('and take it back', (await shown(8900001)).about_design === false);
  await as('authenticated', FAN);
  await errs('collectors cannot hide them', "select public.admin_hide_ai_statement(1, true, 'x')", 'Only admins');
  await as('authenticated', ADMIN);
  const [st] = (await db.query('select * from public.admin_ai_statements()')).rows;
  ok('admins see them', st.username === 'painter' && st.stands === true);
  await db.exec(`select public.admin_hide_ai_statement(${st.id}, true, 'Spam')`);
  await as('authenticated', ART);
  await db.exec(say('null', 'some'));
  ok('a hidden one stays hidden when edited', (await shown(8900002)) === undefined);
  await errs('nor can it be taken back and posted again', say('null', null), 'hidden this');
  await as('authenticated', ADMIN);
  await db.exec(`select public.admin_hide_ai_statement(${st.id}, false, 'Fixed')`);
  ok('until it is brought back', (await shown(8900002)).uses_ai === 'some');
  ok('the export lists them', (await db.query(`select public.admin_export_collector('${ART}') d`)).rows[0].d.ai_statements.length === 1);
  await as('authenticated', ART);
  await db.exec(`update public.artist_links set artist_nick = 'someoneelse' where user_id = '${ART}'`);
  ok('changing their artist page stops it showing', (await shown(8900002)) === undefined && (await shown(8900003)) === undefined);
  await asOwner();
  await db.exec(`update public.artist_links set artist_nick = 'thepainter' where user_id = '${ART}'; update public.artist_links set status = 'approved' where user_id = '${ART}';
    update public.ai_settings set is_open = false`);
  await as('anon');
  ok('and closing the records hides them all', (await shown(8900002)) === undefined);

  // Step 4: editions and shard art, matched by number.
  await asOwner();
  await db.exec(`insert into public.editions (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status, released_at, orientation, image_url) values
      (8900101, 'Painted', 'standard', 'The Painter', 'ThePainter', false, 100, 0, 'sold_out', now(), 'portrait', 'https://cdn.displate.com/static.displate.com/560x784/limited/a/b.jpg'),
      (8900102, 'Branded', 'standard', 'Brand', 'thepainter', true, 100, 0, 'sold_out', now(), 'portrait', 'https://cdn.displate.com/static.displate.com/560x784/limited/a/b.jpg');
    insert into public.creators (name, code, kind, displate_url) values ('The Painter', 'TPNT', 'artist', 'https://displate.com/artist/thepainter');
    update public.designs set displate_art_url = 'https://displate.com/displate/8900103', artist_id = (select id from public.creators where code = 'TPNT')
      where id = (select min(id) from public.designs)`);
  const design = async (d) => (await db.query(`select * from public.ai_edition_design(${d})`)).rows;
  await as('authenticated', FAN);
  ok('an edition gets no record while hidden', (await design(8900101)).length === 0);
  await asOwner();
  await db.exec('update public.ai_settings set is_open = true');
  await as('anon');
  await errs('visitors cannot start one', 'select * from public.ai_edition_design(8900101)', 'permission');
  ok('an edition shows what its artist says about all their work', (await shown(8900101))?.uses_ai === 'some');
  ok('a licensed one does not', (await shown(8900102)) === undefined);
  ok('nor a design nobody knows', (await shown(8900999)) === undefined);
  ok('a shard shows what its credited artist says', (await shown(8900103))?.uses_ai === 'some');
  await as('authenticated', FAN);
  const [painted] = await design(8900101), [again] = await design(8900101), [branded] = await design(8900102);
  ok('looking one up gives it a design, once', painted.artist_nick === 'ThePainter' && again.id === painted.id);
  ok('a licensed one names the brand, not an artist', branded.brand_name === 'Brand' && branded.artist_nick === null);
  ok('and only editions we list', (await design(8900001)).length === 0 && (await design(8900999)).length === 0);
  await as('authenticated', ART);
  await errs('nobody speaks for the brand', say(8900102, 'yes'), 'on your artist page');
  await db.exec(say(8900101, 'none'));
  await as('anon');
  ok('the artist can answer for their edition', (await shown(8900101)).about_design && (await shown(8900101)).uses_ai === 'none');
  ok('without it reaching the shard', (await shown(8900103)).uses_ai === 'some');
  await as('authenticated', ART);
  await db.exec(say(8900101, null));
  await asOwner();
  await db.exec('update public.ai_settings set is_open = false');

  await as('authenticated', ART);
  await db.exec(say('null', null));
  await asOwner();
  ok('they can still take one back then', (await db.query('select 1 from public.ai_statements')).rows.length === 0);
}

// --- Verified artists ----------------------------------------------------------
{
  console.log('\nverified artists');
  const art = (id, nick, display_name, position, over = {}) => ({ author_id: id, nick, display_name, avatar_url: null, artworks_count: 10,
    samples: [{ id: id * 10, title: 'Piece', image_url: 'https://cdn.displate.com/artwork/270x380/a.jpg', wide: false }], position, ...over });
  const save = (sweep, page, total, list) => db.query(`select public.save_artists($1, $2, $3, $4) done`, [sweep, page, total, JSON.stringify(list)]).then((r) => r.rows[0].done);
  const next = async () => (await db.query('select * from public.artist_sync_plan()')).rows[0];
  const find = async (q, sort = 'displate', skip = 0, n = 24) => (await db.query('select * from public.search_artists($1, $2, $3, $4)', [q, sort, skip, n])).rows;
  const names = async (...a) => (await find(...a)).map((r) => r.nick).join();

  await as('service_role');
  const s1 = await next();
  ok('the first sweep starts at page 1', s1.page === 1);
  ok('asking again carries on with it', (await next()).sweep === s1.sweep);
  await save(s1.sweep, 1, 4, [art(1, 'zed', 'Zed Señor', 1), art(2, 'moonfox', 'Moon Fox', 2, { artworks_count: 90 })]);
  ok('then the next page', (await next()).page === 2);
  let msg = ''; try { await save(s1.sweep, 1, 4, []); } catch (e) { msg = e.message; }
  ok('a page is only saved in turn', /isn't next/.test(msg), msg);
  msg = ''; try { await save(s1.sweep, 2, 4, []); } catch (e) { msg = e.message; }
  ok('a list that ends early is refused', /2 of 4/.test(msg), msg);
  await db.query('select public.fail_artist_sweep($1, $2)', [s1.sweep, msg]);
  await save(s1.sweep, 2, 4, [art(3, 'ann', 'Ann Moon', 3), art(3, 'ann', 'Ann Moon', 4), art(4, 'percent_', '100% Art', 5)]);
  ok('an empty page finishes it', (await save(s1.sweep, 3, 0, [])) === true);
  ok('and there is nothing to do for a week', (await next()) === undefined);

  await as('anon');
  ok('everyone can browse, in Displate order', (await names('')) === 'zed,moonfox,ann,percent_');
  ok('accents don\'t matter either way', (await names('senor')) === 'zed' && (await names('SEÑOR zed')) === 'zed');
  ok('names starting with it come first', (await names('ann')) === 'ann' && (await names('moon')) === 'moonfox,ann');
  ok('every word has to match', (await names('moon fox')) === 'moonfox' && (await names('moon zed')) === '');
  ok('signs are just letters', (await names('%')) === 'percent_' && (await names('_')) === 'percent_');
  ok('by name and by artworks', (await names('', 'name')) === 'percent_,ann,moonfox,zed' && (await names('', 'works')).startsWith('moonfox'));
  const two = await find('', 'displate', 1, 2);
  ok('a page at a time, with the total', two.map((r) => r.nick).join() === 'moonfox,ann' && Number(two[0].total) === 4);
  await errs('visitors can\'t change artists', `update public.artists set verified = false`, 'permission');
  await errs('or see the sweeps', `select * from public.artist_sweeps`, 'permission');
  await errs('or run the sync', `select * from public.artist_sync_plan()`, 'permission');

  await as('authenticated', ALICE);
  await errs('collectors can\'t hide artists', `select public.admin_hide_artist(1, true, 'x')`, 'admins');
  await errs('or see how the sync is going', `select public.admin_artist_sync()`, 'admins');
  await as('authenticated', ADMIN);
  await errs('hiding needs a reason', `select public.admin_hide_artist(1, true, ' ')`, 'reason');
  await db.exec(`select public.admin_hide_artist(1, true, 'They asked')`);
  const st = (await db.query('select public.admin_artist_sync() s')).rows[0].s;
  ok('admins see the count, who is hidden and the sweep', st.artists === 3 && st.hidden[0].nick === 'zed' && st.sweep.added === 4 && st.sweep.error === null, JSON.stringify(st));
  // Their artworks. Zed (1) is hidden; Moon Fox (2), Ann (3) and percent_ (4) are waiting.
  {
    const work = (id, title, position, over = {}) => ({ displate_id: id, title, image: '2026-01-01/ab', wide: false, textra: false, position, ...over });
    const keep = (artist, page, total, last, list) => db.query('select public.save_artworks($1, $2, $3, $4, $5)', [artist, page, total, last, JSON.stringify(list)]);
    const due = async () => (await db.query('select * from public.artist_works_plan()')).rows[0];
    const works = async (...a) => (await db.query('select * from public.artist_artworks($1, $2, $3, $4, $5, $6)', [...a, ...['', 'displate', false, 0, 48].slice(a.length - 1)])).rows;
    const ids = async (...a) => (await works(...a)).map((r) => Number(r.displate_id)).join();
    const page = async (n) => (await db.query('select * from public.get_artist($1)', [n])).rows[0];
    const fails = async (name, p, match) => { try { await p; ok(name, false, '(no error)'); } catch (e) { ok(name, match.test(e.message), e.message); } };

    await as('service_role');
    let d = await due();
    ok('hidden artists are skipped, the rest go in order', d.nick === 'moonfox' && d.page === 1);
    await keep(2, 1, 3, false, [work(501, 'Red Moon', 1), work(502, 'Blue Café', 2, { textra: true })]);
    d = await due();
    ok('one begun is carried on with', d.nick === 'moonfox' && d.page === 2);
    await fails('pages come in turn', keep(2, 1, 3, false, []), /isn't next/);
    await as('anon');
    ok('what is in shows meanwhile, marked as not all', (await ids(2)) === '501,502' && (await page('MoonFox')).works_read === false);
    await as('service_role');
    await keep(2, 2, 3, true, [work(503, 'Moon Café', 3, { wide: true })]);
    ok('then the next artist', (await due()).nick === 'ann');
    await db.query('select public.miss_artworks(3, $1)', ['Displate answered 500']);
    ok('one that failed waits', (await due()).nick === 'percent_');
    await fails('too few artworks are refused', keep(4, 1, 10, true, [work(601, 'One', 1)]), /1 of 10/);
    await keep(4, 1, 0, true, []);
    ok('an artist can have none, and nobody is left to read', (await due()) === undefined);

    await as('anon');
    ok('an artist\'s page', (await page('moonfox')).works_read === true && (await page('nobody')) === undefined && (await page('zed')) === undefined);
    ok('search their titles', (await ids(2, 'cafe')) === '502,503' && (await ids(2, 'CAFÉ moon')) === '503' && (await ids(2, 'dog')) === '');
    ok('newest, by name, Textra only', (await ids(2, '', 'new')) === '503,502,501' && (await ids(2, '', 'name')) === '502,503,501' && (await ids(2, '', 'displate', true)) === '502');
    const second = await works(2, '', 'displate', false, 1, 1);
    ok('a page at a time, with the total', Number(second[0].displate_id) === 502 && Number(second[0].total) === 3);
    ok('one artwork by its number, only under its artist', (await db.query('select * from public.get_artwork(2, 503)')).rows[0].wide && (await db.query('select * from public.get_artwork(4, 503)')).rows.length === 0);
    await errs('visitors can\'t reach the tables', `select * from public.artworks`, 'permission');
    await errs('or how reading is going', `select * from public.artist_works`, 'permission');
    await errs('or save artworks', `select public.save_artworks(2, 1, 0, true, '[]')`, 'permission');
    await errs('or see what\'s next', `select * from public.artist_works_plan()`, 'permission');

    await asOwner();
    await db.exec(`update public.artists set artworks_count = 2 where author_id = 2; update public.artworks set seen_at = seen_at - interval '1 hour'; update public.artist_works set read_at = read_at - interval '1 hour'`);
    await as('service_role');
    ok('a changed count is read again', (await due()).nick === 'moonfox');
    await keep(2, 1, 2, true, [work(503, 'Moon Café', 1), work(504, 'New', 2)]);
    ok('and then it is done', (await due()) === undefined);
    await as('anon');
    ok('artworks that left are gone', (await ids(2)) === '503,504');
    await asOwner();
    await db.exec(`update public.artist_works set read_at = now() - interval '61 days' where author_id = 4`);
    await as('service_role');
    ok('and everyone is looked at again in time', (await due()).nick === 'percent_');

    // Collections. Moon Fox has 503 and 504; 999 isn't one of theirs here.
    const find = async () => (await db.query('select public.collections_to_find() n')).rows[0].n;
    const nextc = async () => (await db.query('select * from public.collections_plan()')).rows[0];
    const keepc = (id, page, total, last, name, first, list) => db.query('select public.save_collection($1, $2, $3, $4, $5, $6, $7)', [id, page, total, last, name, first, list]);
    const cols = async (a) => (await db.query('select * from public.artist_collections($1)', [a])).rows;
    const inc = async (slug, sort = 'displate') => (await db.query('select * from public.artist_artworks(2, $2, $3, false, 0, 48, $1)', [slug, '', sort])).rows.map((r) => Number(r.displate_id)).join();
    ok('artists to look for, hidden ones left out', JSON.stringify((await find()).sort()) === '["ann","moonfox","percent_"]');
    const queued = (await db.query('select public.queue_collections($1) n', [JSON.stringify([['moonfox', 'moons'], ['moonfox', 'posters-1'], ['zzz', 'x']])])).rows[0].n;
    ok('collections of theirs are queued', queued === 2);
    await db.query('select public.queue_named_collections(2, $1)', [['moons', 'posters', 'small-one']]);
    await asOwner();
    ok('ones their page names too, unless known', (await db.query(`select string_agg(slug, ',' order by slug) s from public.collections`)).rows[0].s === 'moons,posters-1,small-one');
    await as('service_role');
    await db.query('select public.collections_found($1)', ['no answer']);
    ok('a failed look waits a day', (await find()) === null);
    await asOwner();
    ok('and is tried again after it', (await db.query(`update public.collection_finds set tried_at = now() - interval '1 day' returning found_at`)).rows[0].found_at === null);
    await as('service_role');
    ok('then', (await find()) !== null);
    await db.query('select public.collections_found(null)');
    ok('a good one lasts a week', (await find()) === null);
    let c = await nextc();
    ok('the first is next', c.slug === 'moons' && c.nick === 'moonfox' && c.page === 1);
    await keepc(c.collection, 1, 3, false, 'Moons', 1, [504, 999]);
    await as('anon');
    ok('nothing shows until it is all in', (await cols(2)).length === 0 && (await inc('moons')) === '');
    await as('service_role');
    c = await nextc();
    ok('one begun is carried on with', c.slug === 'moons' && c.page === 2);
    await keepc(c.collection, 2, 3, true, 'Moons', 3, [503, 503]);
    await as('anon');
    const [m] = await cols(2);
    ok('a collection, counting what is here', m.name === 'Moons' && Number(m.artworks_count) === 2 && m.samples.length === 2, JSON.stringify(m));
    ok('its artworks in its own order, or sorted', (await inc('moons')) === '504,503' && (await inc('moons', 'name')) === '503,504' && (await inc('nope')) === '' && (await inc(null)) === '503,504');
    ok('the collections an artwork is in', (await db.query('select * from public.artwork_collections(2, 503)')).rows.map((r) => r.slug).join() === 'moons');
    await errs('visitors can\'t reach the tables behind them', `select * from public.collections`, 'permission');
    await errs('or queue any', `select public.queue_collections('[]')`, 'permission');
    await errs('or read what\'s next', `select * from public.collections_plan()`, 'permission');
    await as('service_role');
    c = await nextc();
    await fails('too few artworks are refused', keepc(c.collection, 1, 10, true, 'Posters', 1, [503]), /1 of 10/);
    await db.query('select public.miss_collection($1, $2, false)', [c.collection, 'no answer']);
    c = await nextc();
    ok('one that failed waits', c.slug === 'small-one');
    await db.query('select public.miss_collection($1, $2, true)', [c.collection, '404']);
    ok('one that doesn\'t exist is forgotten', (await nextc()) === undefined);
    await asOwner();
    ok('leaving the others', (await db.query('select 1 from public.collections')).rows.length === 2);
    await db.exec(`update public.collections set read_at = now() - interval '31 days' where slug = 'moons'; update public.collection_artworks set seen_at = seen_at - interval '1 hour'`);
    await as('service_role');
    c = await nextc();
    await keepc(c.collection, 1, 1, true, 'Moons!', 1, [504]);
    await as('anon');
    ok('read again in time: new name, left ones gone', c.slug === 'moons' && (await cols(2))[0].name === 'Moons!' && (await inc('moons')) === '504');

    await as('authenticated', ADMIN);
    const all = (await db.query('select public.admin_artist_sync() s')).rows[0].s;
    ok('admins see the collections', all.collections.known === 2 && all.collections.read === 1 && all.collections.error === null && all.works.failing.some((f) => f.nick === 'moonfox/posters-1'), JSON.stringify(all));
    const w = { ...all.works, failing: all.works.failing.filter((f) => !f.nick.includes('/')) };
    ok('admins see how the artworks are going', w.artworks === 2 && w.read === 2 && w.failing.length === 1 && w.failing[0].nick === 'ann', JSON.stringify(w));
    await db.exec(`select public.admin_hide_artist(2, true, 'Test')`);
    await as('anon');
    ok('and their collections', (await cols(2)).length === 0 && (await db.query('select * from public.artwork_collections(2, 504)')).rows.length === 0);
    ok('hiding an artist hides their artworks', (await ids(2)) === '' && (await db.query('select * from public.get_artwork(2, 503)')).rows.length === 0);
    await as('authenticated', ADMIN);
    await db.exec(`select public.admin_hide_artist(2, false, 'Test')`);
  }

  await as('anon');
  ok('a hidden artist is gone', (await names('zed')) === '' && (await db.query('select 1 from public.artists where author_id = 1')).rows.length === 0);

  // The AI Free seal. Fox links Moon Fox's page (2); percent_ (4) gets one from an admin.
  {
    const FOX = '00000000-0000-0000-0000-0000000000c9';
    const seal = async (n) => (await db.query('select ai_free s, ai_free_since t from public.get_artist($1)', [n])).rows[0]?.s ?? null;
    const sealed = async () => (await db.query(`select string_agg(nick, ',' order by nick) s from public.search_artists('', 'displate', 0, 24, true)`)).rows[0].s;
    const mine = async () => (await db.query('select * from public.my_ai_free()')).rows[0];
    const link = async (status, nick = 'MoonFox') => { await asOwner(); await db.exec(`delete from public.artist_links where user_id = '${FOX}' or lower(artist_nick) = lower('${nick}');
      insert into public.artist_links (user_id, artist_nick) values ('${FOX}', '${nick}'); update public.artist_links set status = '${status}' where user_id = '${FOX}'`); await as('authenticated', FOX); };
    await asOwner();
    await db.exec(`insert into auth.users (id, email) values ('${FOX}', 'fox@example.com')`);
    await db.exec(`update public.profiles set username = 'foxy' where id = '${FOX}'`);
    await link('pending');
    await errs('the seal needs an approved page', `select public.save_ai_free(true)`, 'approved link');
    ok('and nothing is offered before that', (await mine()) === undefined);
    await link('approved');
    ok('then it is theirs to say', (await mine()).display_name === 'Moon Fox' && (await mine()).source === null && (await mine()).said_at === null);
    await db.exec('select public.save_ai_free(true)');
    ok('their page carries it, in their name', (await seal('moonfox')) === 'artist' && (await mine()).said_at !== null);
    const first = (await mine()).said_at; await db.exec('select public.save_ai_free(true)');
    ok('saying it twice changes nothing', String((await mine()).said_at) === String(first));
    await errs('only admins give seals', `select public.admin_set_ai_free(4, 'give', 'x')`, 'admins');
    await errs('or see the list', `select * from public.admin_ai_free()`, 'admins');
    await errs('the tables are closed', `select * from public.ai_free_attestations`, 'permission');
    await as('anon');
    ok('the search can show only them', (await sealed()) === 'moonfox' && (await names('')).includes('ann'));
    ok('with who it comes from on each', (await find('')).map((r) => r.ai_free).join() === 'artist,,');
    await errs('visitors can\'t say it', `select public.save_ai_free(true)`, 'permission');
    await link('pending');
    await as('anon');
    ok('it goes while their page isn\'t approved', (await seal('moonfox')) === null);
    await link('approved', 'ann');
    await as('anon');
    ok('and doesn\'t move to another page', (await seal('ann')) === null && (await seal('moonfox')) === null);
    await link('approved');
    await asOwner();
    await db.exec(`insert into public.ai_statements (user_id, artist_nick, uses_ai) values ('${FOX}', 'moonfox', 'some')`);
    await as('anon');
    ok('no seal for someone who says they use AI', (await seal('moonfox')) === null);
    await as('authenticated', FOX);
    await errs('nor can they say both', `select public.save_ai_free(true)`, 'use AI');
    await asOwner();
    await db.exec(`delete from public.ai_statements where user_id = '${FOX}'`);

    await as('authenticated', ADMIN);
    await errs('giving one needs a reason', `select public.admin_set_ai_free(4, 'give', ' ')`, 'reason');
    await db.exec(`select public.admin_set_ai_free(4, 'give', 'I know them')`);
    await errs('only once', `select public.admin_set_ai_free(4, 'give', 'x')`, 'already');
    ok('an admin\'s says so', (await seal('percent_')) === 'admin');
    await db.exec(`select public.admin_set_ai_free(2, 'give', 'I know them too')`);
    ok('the artist\'s own word comes first', (await seal('moonfox')) === 'artist');
    const list = (await db.query('select * from public.admin_ai_free()')).rows;
    ok('admins see them all', list.length === 2 && list.find((r) => r.nick === 'moonfox').said_by !== null && list.find((r) => r.nick === 'percent_').showing === 'admin', JSON.stringify(list));
    await as('authenticated', FOX);
    await db.exec('select public.save_ai_free(false)');
    ok('taking back their word leaves the admin\'s', (await seal('moonfox')) === 'admin' && (await mine()).source === 'admin');
    await db.exec('select public.save_ai_free(true)');
    await as('authenticated', ADMIN);
    const out = (await db.query(`select public.admin_export_collector('${FOX}') e`)).rows[0].e;
    ok('what they said is in their export', out.seal_statement.artist_nick === 'MoonFox' && !('author_id' in out.seal_statement), JSON.stringify(out.seal_statement));
    await db.exec(`select public.admin_set_ai_free(2, 'remove', 'Not true')`);
    ok('removing takes both', (await seal('moonfox')) === null);
    await errs('once', `select public.admin_set_ai_free(2, 'remove', 'x')`, 'have the seal');
    await as('authenticated', FOX);
    await errs('they can\'t put it back', `select public.save_ai_free(true)`, 'removed your seal');
    await errs('or clear the removal', `select public.save_ai_free(false)`, 'removed your seal');
    ok('and are told', (await mine()).removed === true);
    await as('authenticated', ADMIN);
    await db.exec(`select public.admin_set_ai_free(2, 'allow', 'Sorted')`);
    await errs('allowed once', `select public.admin_set_ai_free(2, 'allow', 'x')`, 'Nothing');
    ok('allowing isn\'t saying it for them', (await seal('moonfox')) === null);
    await as('authenticated', FOX);
    await db.exec('select public.save_ai_free(true)');
    ok('but they can again', (await seal('moonfox')) === 'artist');
    await asOwner();
    ok('all of it is logged', (await db.query(`select string_agg(action, ',' order by id) s from public.moderation_actions where action like '%\\_seal'`)).rows[0].s === 'give_seal,give_seal,remove_seal,allow_seal');
    await as('authenticated', ADMIN);
    await db.exec(`select public.admin_set_ai_free(4, 'remove', 'Test over')`);
    await asOwner();
    await db.exec(`delete from public.artist_links where user_id = '${FOX}'`);
    await as('anon');
    ok('unlinking the page ends it', (await sealed()) === null);
  }

  // Weekly sweeps: Ann isn't listed again.
  const sweep = async () => {
    await asOwner();
    await db.exec(`update public.artist_sweeps set started_at = started_at - interval '8 days', finished_at = finished_at - interval '8 days';
      update public.artists set seen_at = seen_at - interval '8 days';`);
    await as('service_role');
    const s = await next();
    await save(s.sweep, 1, 3, [art(1, 'zed', 'Zed', 1), art(2, 'moonfox2', 'Moon Fox', 2), art(4, 'percent_', '100% Art', 3)]);
    await save(s.sweep, 2, 0, []);
    await as('anon');
  };
  await sweep();
  ok('missing once is forgiven, new page names are followed', (await names('ann')) === 'ann' && (await names('fox')) === 'moonfox2');
  ok('a sweep keeps hidden artists hidden', (await names('zed')) === '');
  await sweep();
  ok('missing twice loses the verified mark', (await names('ann')) === '');
  await asOwner();
  ok('but not the artist', (await db.query('select verified from public.artists where author_id = 3')).rows[0].verified === false);
  ok('hiding is logged', (await db.query(`select 1 from public.moderation_actions where action = 'hide_artist' and details ->> 'nick' = 'zed'`)).rows.length === 1);
}

// --- Starting the syncs ----------------------------------------------------------
{
  console.log('\nrunning the syncs');
  const one = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
  const now = (job) => one(`select public.admin_sync_now('${job}')`);
  const answer = (content, over = '') => db.exec(`insert into net._http_response (id, status_code, content, timed_out, error_msg)
    select id, ${over || `200, '${content}', false, null`} from net.calls order by id desc limit 1`);
  await asOwner();
  const jobs = (await db.query('select * from cron.job order by jobid')).rows;
  ok('the schedules start them from here now', jobs[0].command === "select public.start_sync('ebay')" && jobs[1].command === "select public.start_sync('editions')" && jobs[2].command === "select public.start_sync('artists')");
  ok('as often as before, others untouched', jobs[2].schedule === '1-59/10 * * * *' && jobs[3].command === 'old');
  await as('authenticated', BEA);
  await errs('collectors can\'t run them', `select public.admin_run_sync('editions')`, 'admins');
  await errs('or see them', `select public.admin_sync_now('editions')`, 'admins');
  await errs('or go round that', `select public.start_sync('editions')`, 'permission');
  await errs('the record is closed', `select * from public.sync_starts`, 'permission');
  await as('anon');
  await errs('nor can visitors', `select public.admin_run_sync('editions')`, 'permission');
  await as('authenticated', ADMIN);
  await errs('only ones there are', `select public.admin_run_sync('nope')`, 'No such sync');
  await errs('a sync that isn\'t set up says so', `select public.admin_run_sync('ebay')`, 'set up in the Vault');
  ok('nothing yet', (await now('editions')).last === null && (await now('editions')).schedule === '11 * * * *');

  await asOwner();
  await db.exec(`delete from public.edition_queue; insert into public.edition_sync_runs (started_at, discovered) values (now() - interval '1 hour', true);
    update public.edition_sync_runs set finished_at = started_at;
    update public.editions set checked_at = now() - interval '2 hours', photos = coalesce(photos, '{}'), released_at = now() - interval '9 days'`);
  const selling = await one(`select count(*)::int from public.editions where status in ('upcoming', 'early', 'active') and not by_hand`);
  const plan = async () => (await db.query('select * from public.edition_sync_plan()')).rows[0];
  const due = async () => (await db.query('select * from public.editions_to_read(100)')).rows;
  const planned = async () => { await asOwner(); return [(await plan()).discover, (await due()).length]; };
  const quiet = await planned();
  ok('the daily look is done', quiet[0] === false);
  await as('authenticated', ADMIN);
  await db.exec(`select public.admin_run_sync('editions')`);
  let n = await now('editions');
  ok('it runs, by hand', n.last.running === true && n.last.by_hand === true);
  await errs('not twice at once', `select public.admin_run_sync('editions')`, 'already going');
  await asOwner();
  const call = (await db.query('select * from net.calls order by id desc limit 1')).rows[0];
  ok('called with its secret', call.url.endsWith('/edition-sync') && call.headers['x-sync-secret'] === 'shh');
  ok('the schedule is skipped meanwhile', (await one(`select public.start_sync('editions')`)) === null);
  const asked = await planned();
  ok('it looks for new ones and reads all on sale', asked[0] === true && selling > 0 && asked[1] >= selling && asked[1] > quiet[1], JSON.stringify([quiet, asked, selling]));
  await asOwner();
  await db.exec(`insert into public.edition_sync_runs (started_at, discovered) values (now(), true); update public.editions set checked_at = now() + interval '1 second'`);
  ok('once', (await planned())[0] === false && (await planned())[1] === quiet[1]);
  await answer('{"read": 5}');
  await as('authenticated', ADMIN);
  n = await now('editions');
  ok('then shows how it went', n.last.running === false && n.last.status_code === 200 && JSON.parse(n.last.reply).read === 5);
  ok('artists run alongside', (await db.exec(`select public.admin_run_sync('artists')`)) && (await now('artists')).last.running === true);
  await asOwner();
  ok('at their own address', (await one('select url from net.calls order by id desc limit 1')).endsWith('/artist-sync'));
  await answer('', `null, null, true, 'Timeout'`);
  await as('authenticated', ADMIN);
  n = await now('artists');
  ok('no answer in time still counts as going', n.last.running === true && /two minutes/.test(n.last.error), JSON.stringify(n.last));
  await asOwner();
  await db.exec(`update public.sync_starts set started_at = started_at - interval '3 minutes', finished_at = finished_at - interval '3 minutes' where job = 'artists'`);
  ok('but not for ever', (await one(`select public.start_sync('artists')`)) !== null);
  await as('authenticated', ADMIN);
  ok('from the schedule, and said so', (await now('artists')).last.by_hand === false);
  await asOwner();
  await db.exec(`insert into vault.decrypted_secrets values ('ebay_sync_url', 'https://x.example/ebay-sync'), ('ebay_sync_secret', 'e');
    insert into public.sync_starts (job, by_hand, started_at, finished_at) select 'ebay', true, now() - interval '2 hours', now() - interval '1 hour' from generate_series(1, 20)`);
  await as('authenticated', ADMIN);
  await errs('eBay has a daily most by hand', `select public.admin_run_sync('ebay')`, '20 eBay runs');
  await asOwner();
  ok('which the schedule doesn\'t count', (await one(`select public.start_sync('ebay')`)) !== null);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
