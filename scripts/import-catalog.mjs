#!/usr/bin/env node
// Builds a SQL file that loads the shard catalog from the workbook into the
// database. Run the SQL in Supabase's SQL editor (or any Postgres with the
// schema applied).
//
//   npm run import:catalog -- "C:\path\to\workbook.xlsx"
//
// Output: supabase/.generated/catalog.sql (git-ignored)
//
// PRIVACY: this script reads ONLY the columns named in COLUMNS below, by
// header text, from the sheets named in SHEETS. Every other column and sheet
// in the workbook is ignored and never copied anywhere.
//
// The SQL upserts on natural keys (item code, set slug, URLs...), so running
// it twice doesn't duplicate anything. It is meant for the initial load: once
// the catalog is being edited in Supabase, re-running it would overwrite those
// edits for every row it contains.

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHEETS = ['General', 'Limited Drops', 'Event Exclusives'];

// field -> header text in the workbook. Allow-list: nothing else is read.
const COLUMNS = {
  itemCode: 'Item Code',
  creator: 'Brand',
  series: 'Series',
  designNo: 'Design #', // Limited Drops / Event Exclusives only
  rarity: 'Rarity',
  name: 'Name',
  artUrl: 'Displate Art Link',
  imageUrl: 'Image URL',
  collectionName: 'Displate Collection Name',
  collectionUrl: 'Collection Link',
  inStock: 'In Stock',
};
const REQUIRED = ['itemCode', 'creator', 'series', 'rarity', 'name'];

const RARITY_CODES = { Common: 'C', Rare: 'R', 'Ultra-Rare': 'U' };
// Secret Drop sets are 3 Common, 2 Rare, 1 Ultra-Rare. A larger group under
// one creator + series (e.g. Warhammer Series 001) is several sets.
const SECRET_DROP_PER_SET = { C: 3, R: 2, U: 1 };
const SECRET_DROP_ORDER = ['C1', 'C2', 'C3', 'R1', 'R2', 'U1'];

// ---------------------------------------------------------------------------

const workbookPath = process.argv[2];
if (!workbookPath) {
  console.error('Usage: npm run import:catalog -- "<path to workbook.xlsx>"');
  process.exit(1);
}
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outPath = path.join(repoRoot, 'supabase', '.generated', 'catalog.sql');

const problems = [];
const problem = (msg) => problems.push(msg);

function cellText(cell) {
  let v = cell?.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if ('result' in v) v = v.result;              // formula
    else if ('text' in v) v = v.text;             // hyperlink
    else if ('richText' in v) v = v.richText.map((r) => r.text).join('');
    if (v && typeof v === 'object' && 'error' in v) return '';
  }
  return String(v ?? '').trim();
}

// ---------------------------------------------------------------------------
// Read the allow-listed columns
// ---------------------------------------------------------------------------

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(workbookPath);

const rows = [];
for (const sheetName of SHEETS) {
  const ws = wb.getWorksheet(sheetName);
  if (!ws) { problem(`Sheet "${sheetName}" not found`); continue; }

  const colIndex = {};
  ws.getRow(1).eachCell((cell, col) => {
    const header = cellText(cell);
    for (const [field, text] of Object.entries(COLUMNS)) {
      if (header === text) colIndex[field] = col;
    }
  });
  for (const f of REQUIRED) {
    if (!colIndex[f]) problem(`Sheet "${sheetName}" has no "${COLUMNS[f]}" column`);
  }

  ws.eachRow((row, rowNo) => {
    if (rowNo === 1) return;
    const r = { sheet: sheetName, rowNo };
    for (const [field, col] of Object.entries(colIndex)) r[field] = cellText(row.getCell(col));
    if (r.itemCode) rows.push(r);
  });
}

// ---------------------------------------------------------------------------
// Validate and shape
// ---------------------------------------------------------------------------

const CODE_RE = /^([A-Z0-9]+)-([A-Z0-9]+)-([A-Z])(\d+)-([A-Z]+)$/;
const seenCodes = new Set();

for (const r of rows) {
  const where = `${r.sheet} row ${r.rowNo} (${r.itemCode})`;
  const m = CODE_RE.exec(r.itemCode);
  if (!m) { problem(`${where}: item code isn't CREATOR-SERIES-<rarity><n>-TYPE`); continue; }
  [, r.creatorCode, r.seriesCode, r.rarityCode, r.variantNo, r.dropTypeCode] = m;
  r.variantNo = Number(r.variantNo);
  if (seenCodes.has(r.itemCode)) problem(`${where}: duplicate item code`);
  seenCodes.add(r.itemCode);
  if (RARITY_CODES[r.rarity] !== r.rarityCode) problem(`${where}: rarity "${r.rarity}" doesn't match code letter ${r.rarityCode}`);
  if (!['SD', 'LD', 'EE'].includes(r.dropTypeCode)) problem(`${where}: unknown drop type ${r.dropTypeCode}`);
  for (const f of REQUIRED) if (!r[f]) problem(`${where}: missing ${COLUMNS[f]}`);
  r.inStock = ['1', 'true', 'yes', 'TRUE'].includes(r.inStock);
}

// Each creator code / series code must map to exactly one name.
function checkOneName(codeField, nameField, label) {
  const names = new Map();
  for (const r of rows) {
    if (!r[codeField]) continue;
    const key = codeField === 'seriesCode' ? `${r.dropTypeCode}:${r[codeField]}` : r[codeField];
    if (!names.has(key)) names.set(key, new Set());
    names.get(key).add(r[nameField]);
  }
  for (const [code, set] of names) {
    if (set.size > 1) problem(`${label} code ${code} is used with several names: ${[...set].join(' / ')}`);
  }
}
checkOneName('creatorCode', 'creator', 'Brand');
checkOneName('seriesCode', 'series', 'Series');

if (problems.length) {
  console.error('Import stopped. Fix these in the workbook first:\n- ' + problems.join('\n- '));
  process.exit(1);
}

const slugify = (s) =>
  s.toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Group into sets.
const sets = new Map(); // key -> { creator, series, ..., rows }
for (const r of rows) {
  let setIndex = 0;
  if (r.dropTypeCode === 'SD') {
    setIndex = Math.floor((r.variantNo - 1) / SECRET_DROP_PER_SET[r.rarityCode]);
  }
  const key = `${r.creatorCode}|${r.dropTypeCode}|${r.seriesCode}|${setIndex}`;
  if (!sets.has(key)) {
    sets.set(key, {
      creatorCode: r.creatorCode, creator: r.creator,
      dropTypeCode: r.dropTypeCode, seriesCode: r.seriesCode, series: r.series,
      setIndex, rows: [],
    });
  }
  sets.get(key).rows.push(r);
}

// Name sets; split groups are named after their Displate collection.
const splitGroups = new Set(
  [...sets.values()].filter((s) => s.setIndex > 0)
    .map((s) => `${s.creatorCode}|${s.dropTypeCode}|${s.seriesCode}`),
);
const usedSlugs = new Set();
for (const s of sets.values()) {
  const isSplit = splitGroups.has(`${s.creatorCode}|${s.dropTypeCode}|${s.seriesCode}`);
  if (isSplit) {
    const counts = {};
    for (const r of s.rows) counts[r.collectionName] = (counts[r.collectionName] || 0) + 1;
    s.name = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] || `${s.series} (${s.setIndex + 1})`;
  } else {
    s.name = s.series;
  }
  // creator + set name, without repeating the creator:
  // "Star Wars" + "Star Wars Stained Glass" -> star-wars-stained-glass
  const creatorSlug = slugify(s.creator);
  let rest = slugify(isSplit ? s.name : s.series);
  if (rest === creatorSlug) rest = '';
  else if (rest.startsWith(creatorSlug + '-')) rest = rest.slice(creatorSlug.length + 1);
  s.slug = [creatorSlug, rest].filter(Boolean).join('-');
  if (usedSlugs.has(s.slug)) s.slug += `-${s.dropTypeCode.toLowerCase()}`;
  if (usedSlugs.has(s.slug)) { console.error(`Set slug clash: ${s.slug}`); process.exit(1); }
  usedSlugs.add(s.slug);
  s.sortOrder = s.setIndex;
}

// Designs within each set.
for (const s of sets.values()) {
  s.designs = new Map();
  if (s.dropTypeCode === 'SD') {
    // One design per shard, numbered C1..C3, R1, R2, U1 within the set.
    const local = (r) => `${r.rarityCode}${r.variantNo - s.setIndex * SECRET_DROP_PER_SET[r.rarityCode]}`;
    for (const r of s.rows) {
      const designNo = SECRET_DROP_ORDER.indexOf(local(r)) + 1;
      if (designNo === 0) { console.error(`Unexpected Secret Drop position ${r.itemCode}`); process.exit(1); }
      s.designs.set(designNo, { designNo, rows: [r] });
    }
  } else {
    for (const r of s.rows) {
      const designNo = Number(r.designNo) || r.variantNo;
      if (!s.designs.has(designNo)) s.designs.set(designNo, { designNo, rows: [] });
      s.designs.get(designNo).rows.push(r);
    }
  }
  for (const d of s.designs.values()) {
    const first = d.rows[0];
    d.name = first.name;
    d.artUrl = first.artUrl;
    d.collectionUrl = first.collectionUrl;
    const names = new Set(d.rows.map((r) => r.name));
    if (names.size > 1) problem(`Design ${d.designNo} in ${s.slug} has different names: ${[...names].join(' / ')}`);
  }
}
if (problems.length) {
  console.error('Import stopped:\n- ' + problems.join('\n- '));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Write SQL
// ---------------------------------------------------------------------------

const q = (v) => (v === null || v === undefined || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const out = [];
const emit = (s) => out.push(s);

emit(`-- Generated by scripts/import-catalog.mjs on ${new Date().toISOString()}`);
emit(`-- ${rows.length} shards in ${sets.size} sets. Safe to re-run (upserts).`);
emit('begin;');
emit('');

const creators = new Map();
for (const r of rows) creators.set(r.creatorCode, r.creator);
emit('-- creators');
for (const [code, name] of creators) {
  emit(`insert into public.creators (name, code) values (${q(name)}, ${q(code)})
  on conflict (code) do update set name = excluded.name;`);
}

const seriesMap = new Map();
for (const r of rows) seriesMap.set(`${r.dropTypeCode}|${r.seriesCode}`, r);
emit('\n-- series');
for (const r of seriesMap.values()) {
  emit(`insert into public.series (drop_type_id, name, code)
  values ((select id from public.drop_types where code = ${q(r.dropTypeCode)}), ${q(r.series)}, ${q(r.seriesCode)})
  on conflict (drop_type_id, code) do update set name = excluded.name;`);
}

const collections = new Map();
for (const r of rows) if (r.collectionUrl) collections.set(r.collectionUrl, r);
emit('\n-- Displate collections');
for (const [url, r] of collections) {
  emit(`insert into public.displate_collections (name, url, creator_id)
  values (${q(r.collectionName || url)}, ${q(url)}, (select id from public.creators where code = ${q(r.creatorCode)}))
  on conflict (url) do update set name = excluded.name, creator_id = excluded.creator_id;`);
}

const seriesId = (s) =>
  `(select se.id from public.series se join public.drop_types dt on dt.id = se.drop_type_id where dt.code = ${q(s.dropTypeCode)} and se.code = ${q(s.seriesCode)})`;
const setId = (s) => `(select id from public.sets where slug = ${q(s.slug)})`;

emit('\n-- sets');
for (const s of sets.values()) {
  emit(`insert into public.sets (series_id, creator_id, name, slug, sort_order)
  values (${seriesId(s)}, (select id from public.creators where code = ${q(s.creatorCode)}), ${q(s.name)}, ${q(s.slug)}, ${s.sortOrder})
  on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order;`);
}

emit('\n-- designs');
for (const s of sets.values()) {
  for (const d of s.designs.values()) {
    const coll = d.collectionUrl ? `(select id from public.displate_collections where url = ${q(d.collectionUrl)})` : 'null';
    emit(`insert into public.designs (set_id, design_no, name, displate_art_url, displate_collection_id)
  values (${setId(s)}, ${d.designNo}, ${q(d.name)}, ${q(d.artUrl)}, ${coll})
  on conflict (set_id, design_no) do update set name = excluded.name,
    displate_art_url = excluded.displate_art_url, displate_collection_id = excluded.displate_collection_id;`);
  }
}

emit('\n-- shards and their primary images');
for (const s of sets.values()) {
  for (const d of s.designs.values()) {
    const designId = `(select id from public.designs where set_id = ${setId(s)} and design_no = ${d.designNo})`;
    for (const r of d.rows) {
      emit(`insert into public.shards (design_id, rarity_id, item_code, variant_no, in_stock)
  values (${designId}, (select id from public.rarities where code = ${q(r.rarityCode)}), ${q(r.itemCode)}, ${r.variantNo}, ${r.inStock})
  on conflict (item_code) do update set design_id = excluded.design_id, rarity_id = excluded.rarity_id,
    variant_no = excluded.variant_no, in_stock = excluded.in_stock;`);
      if (r.imageUrl) {
        emit(`insert into public.shard_images (shard_id, source, url, is_primary)
  values ((select id from public.shards where item_code = ${q(r.itemCode)}), 'displate_cdn', ${q(r.imageUrl)}, true)
  on conflict (shard_id) where is_primary do update set url = excluded.url, source = excluded.source;`);
      }
    }
  }
}

emit('\ncommit;');

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, out.join('\n') + '\n');

const byType = {};
for (const r of rows) byType[r.dropTypeCode] = (byType[r.dropTypeCode] || 0) + 1;
console.log(`Read ${rows.length} shards (${Object.entries(byType).map(([k, v]) => `${k} ${v}`).join(', ')})`);
console.log(`${creators.size} creators, ${seriesMap.size} series, ${sets.size} sets, ${collections.size} Displate collections`);
const split = [...sets.values()].filter((s) => splitGroups.has(`${s.creatorCode}|${s.dropTypeCode}|${s.seriesCode}`));
if (split.length) console.log('Split into several sets: ' + split.map((s) => `${s.slug} (${s.rows.length})`).join(', '));
console.log(`Wrote ${path.relative(repoRoot, outPath)}`);
