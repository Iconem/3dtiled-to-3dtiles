#!/usr/bin/env node
/**
 * aggregate-sets-flow.mjs — which aggregate set holds which, for the Sankey diagram of the docs (guide/aggregate-sources).
 *
 * Resolves the committed composite sets the way the tile server does (aggregate-live.js resolveCommittedSet: included
 * sets, size rule) and follows every dataset from the biggest set down to its leaf. Writes
 * apps/docs/public/data/aggregate-sets-flow.json: nodes in columns and links whose value is a number of datasets.
 *
 *   node scripts/aggregate-sets-flow.mjs            # no network: the set files and baked bounds only
 *   node scripts/aggregate-sets-flow.mjs --out=x.json
 *
 * The flow conserves datasets from left to right:
 *   world-all → world-small | world-large | flai → open | non-open → thematic group → leaf
 * A thematic group is the section of the Sources page (cities, buildings, heritage…). The leaves are the source sets,
 * with esri-sites and esri-3d drawn as one "Esri" leaf, and the vendor demos (vendor-meshes with vendor-scans and aerometrex) split by
 * vendor: the top five, then "others". Every column is checked to add up to world-all.
 * Only committed sets are read: machine-local ones (iconem-full, iconem-public) never appear. A set that needs a secret
 * the environment lacks (vexcel: VEXCEL_API_KEY) is left out, as the server leaves it out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCommittedSet } from '../packages/tile-server/aggregate-live.js';
import { SPLIT_KM } from '../packages/tile-server/aggregate-size.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const OUT = typeof args.out === 'string' ? path.resolve(args.out) : path.join(ROOT, 'apps/docs/public/data/aggregate-sets-flow.json');

// The sections of the Sources page, as scripts/aggregate-sources-stats.mjs SET_INFO gives them. `opendata` (the
// RESOURCES.md cities, no set file) goes with the cities.
const SECTION = {
  opendata: 'cities', cities: 'cities', 'photomeshes-world': 'cities', 'esri-3d': 'cities', 'esri-sites': 'cities',
  'buildings-3d': 'buildings', plateau: 'buildings', 'heritage-meshes': 'heritage', openheritage3d: 'heritage',
  'japan-pointclouds': 'pointclouds', 'pointclouds-world': 'pointclouds', 'esri-pointclouds': 'pointclouds', 'esri-pointclouds-intensity': 'pointclouds', 'lidar-usa': 'pointclouds', 'splats-world': 'splats',
  'vendor-meshes': 'vendor', 'vendor-scans': 'vendor', aerometrex: 'vendor', vexcel: 'vendor', 'restricted-meshes': 'restricted', funes: 'restricted',
};
const SECTIONS = [['cities', 'Cities'], ['buildings', 'Buildings'], ['heritage', 'Heritage'], ['pointclouds', 'Point clouds'],
  ['splats', 'Splats'], ['vendor', 'Vendor demos'], ['restricted', 'Restricted']];
const LEAF_OF_SET = { 'esri-sites': 'esri', 'esri-3d': 'esri' };

/** A vendor demo's vendor, from its provider text: the platform or company, not the account that published it. */
function vendorOf(provider = '') {
  if (/ArcGIS Online|^Esri|via Esri|hkgisportal/.test(provider)) return 'ArcGIS Online / Esri';
  if (/Skyline|\bIGO\b/.test(provider)) return 'Skyline';
  if (/^Construkted/.test(provider)) return 'Construkted Reality';
  if (/pix4d/i.test(provider)) return 'Pix4D';
  if (/Mars3D|marsgis/i.test(provider)) return 'Mars3D';
  if (/Maxar|Vricon/.test(provider)) return 'Maxar';
  if (/^Aerometrex/.test(provider)) return 'Aerometrex';
  if (/^Vexcel/.test(provider)) return 'Vexcel';
  return null;                                       // web searches, unknown hosts and one-offs: "others"
}

const [open, world, worldAll, small, large] = await Promise.all(['open', 'world', 'world-small', 'world-large', 'world-all']
  .map((n) => resolveCommittedSet(n))).then(([o, w, s, l, a]) => [o, w, a, s, l]);
const openSets = new Set(open.entries.map((e) => (e.set === 'open' ? 'opendata' : e.set)));
const setOf = (e, composite) => (e.set === composite ? 'opendata' : e.set);

// top five vendors over every vendor demo of world
const vendorCount = {};
for (const e of world.entries) if (SECTION[setOf(e, 'world')] === 'vendor') { const v = vendorOf(e.provider); if (v) vendorCount[v] = (vendorCount[v] ?? 0) + 1; }
const topVendors = Object.entries(vendorCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([v]) => v);

const leafOf = (set, e) => {
  if (SECTION[set] === 'vendor') { const v = vendorOf(e.provider); return `vendor:${topVendors.includes(v) ? v : 'others'}`; }
  return LEAF_OF_SET[set] ?? set;
};

// every dataset of world, by size half: size → open|non-open → section → leaf
const counts = new Map();                            // "a>b" → datasets
const add = (a, b) => counts.set(`${a}>${b}`, (counts.get(`${a}>${b}`) ?? 0) + 1);
const leafValue = {}, leafSets = {}, sectionValue = {};
for (const [half, s] of [['world-small', small], ['world-large', large]]) {
  for (const e of s.entries) {
    const set = setOf(e, half);
    const section = SECTION[set];
    if (!section) throw new Error(`set ${set} has no section: add it to SECTION`);
    const kind = openSets.has(set) ? 'open' : 'non-open';
    const leaf = leafOf(set, e);
    add(half, kind); add(kind, `section:${section}`); add(`section:${section}`, leaf);
    leafValue[leaf] = (leafValue[leaf] ?? 0) + 1;
    (leafSets[leaf] ??= {})[set] = (leafSets[leaf][set] ?? 0) + 1;
    sectionValue[section] = (sectionValue[section] ?? 0) + 1;
  }
}
// open data outside `world` for their size (aggregate-live.js BLANKET_SETS): drawn beside the two halves
const BLANKETS = [['flai', 'Flai — national LiDAR programmes', 'in world-all only: country-wide clouds would bury the sites'],
  ['lidar-usa-regional', 'USGS 3DEP and NOAA — US lidar surveys of 50 km and more', 'in world-all only: regional lidar would lie over every site of the country']];
const isBlanket = (id) => BLANKETS.some(([b]) => b === id);
const blanketCount = Object.fromEntries(BLANKETS.map(([b]) => [b, worldAll.entries.filter((e) => e.set === b).length]));
const flaiCount = blanketCount.flai, blanketTotal = Object.values(blanketCount).reduce((s, x) => s + x, 0);

// the checks: the diagram cannot lie
const sum = (a) => a.reduce((s, x) => s + x, 0);
const nonOpenTotal = world.entries.filter((e) => !openSets.has(setOf(e, 'world'))).length;
const inWorld = new Set(world.entries.map((e) => `${e.set === 'world' ? 'world-all' : e.set}|${e.url}`));
const extra = worldAll.entries.filter((e) => !inWorld.has(`${e.set}|${e.url}`));
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
check(open.entries.length + nonOpenTotal === world.entries.length, `open ${open.entries.length} + non-open ${nonOpenTotal} ≠ world ${world.entries.length}`);
check(small.entries.length + large.entries.length === world.entries.length, `world-small ${small.entries.length} + world-large ${large.entries.length} ≠ world ${world.entries.length}`);
check(extra.length === blanketTotal && extra.every((e) => isBlanket(e.set)), `world-all holds more than world + flai + lidar-usa-regional`);
check(world.entries.length + blanketTotal === worldAll.entries.length, `world ${world.entries.length} + blankets ${blanketTotal} ≠ world-all ${worldAll.entries.length}`);
check((counts.get('world-small>open') ?? 0) + (counts.get('world-large>open') ?? 0) === open.entries.length, 'the open shares of the two halves ≠ open');
check(sum(Object.values(sectionValue)) === world.entries.length, 'the sections ≠ world');
check(sum(Object.values(leafValue)) === world.entries.length, 'the leaves ≠ world');

const desc = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);
const nodes = [];
const links = [];
const node = (id, column, value, group, extra = {}) => nodes.push({ id, column, value, group, ...extra });
const sizeSub = { 'world-small': `< ${SPLIT_KM} km`, 'world-large': `≥ ${SPLIT_KM} km` };
const sizeNote = { 'world-small': `footprint under ${SPLIT_KM} km on its longer side (sites, cities)`, 'world-large': `footprint of ${SPLIT_KM} km or more on its longer side (regions, countries)` };

node('world-all', 0, worldAll.entries.length, 'world', { set: true });
for (const [half, s] of [['world-small', small], ['world-large', large]]) {
  const by = {};
  for (const e of s.entries) { const k = setOf(e, half); by[k] = (by[k] ?? 0) + 1; }
  node(half, 1, s.entries.length, 'world', { set: true, sub: sizeSub[half], note: sizeNote[half], breakdown: desc(by) });
  links.push({ source: 'world-all', target: half, value: s.entries.length, group: 'world' });
}
for (const [id, sub, note] of BLANKETS) {
  if (!blanketCount[id]) continue;
  node(id, 1, blanketCount[id], 'extra', { set: true, sub, note });
  links.push({ source: 'world-all', target: id, value: blanketCount[id], group: 'extra' });
}

node('open', 2, open.entries.length, 'open', { set: true });
node('non-open', 2, nonOpenTotal, 'non-open', { note: 'not a set: the part of world outside open' });
for (const half of ['world-small', 'world-large']) for (const kind of ['open', 'non-open']) {
  const v = counts.get(`${half}>${kind}`);
  if (v) links.push({ source: half, target: kind, value: v, group: kind });
}

for (const [section, label] of SECTIONS) {
  if (!sectionValue[section]) continue;
  const kind = section === 'vendor' || section === 'restricted' ? 'non-open' : 'open';
  node(`section:${section}`, 3, sectionValue[section], kind, section === 'vendor' ? { label: 'vendor-meshes', set: true, sub: '+ vendor-scans, aerometrex', note: 'Vendor demos: vendor-scans (point clouds and splats) and aerometrex drawn inside vendor-meshes' } : { label });
  links.push({ source: kind, target: `section:${section}`, value: counts.get(`${kind}>section:${section}`), group: kind });
  check(counts.get(`${kind}>section:${section}`) === sectionValue[section], `section ${section} is not all ${kind}`);
  const leaves = Object.keys(leafValue).filter((l) => counts.has(`section:${section}>${l}`))
    .sort((a, b) => (a === 'vendor:others') - (b === 'vendor:others') || leafValue[b] - leafValue[a]);
  for (const l of leaves) {
    const sets = desc(leafSets[l]);
    const extra = l === 'esri' ? { label: 'Esri', sub: 'esri-sites + esri-3d' }
      : l.startsWith('vendor:') ? { label: l.slice(7) }
      : l === 'opendata' ? { set: true, note: 'the RESOURCES.md cities, no set file' } : { set: true };
    node(l, 4, leafValue[l], kind, { ...extra, ...(sets.length > 1 || l.startsWith('vendor:') ? { breakdown: sets } : {}) });
    links.push({ source: `section:${section}`, target: l, value: counts.get(`section:${section}>${l}`), group: kind });
  }
}

// every node: what comes in = what goes out
for (const n of nodes) {
  const inV = sum(links.filter((l) => l.target === n.id).map((l) => l.value));
  const outV = sum(links.filter((l) => l.source === n.id).map((l) => l.value));
  check(n.column === 0 || inV === n.value, `${n.id}: in ${inV} ≠ ${n.value}`);
  check(n.column === 4 || isBlanket(n.id) || outV === n.value, `${n.id}: out ${outV} ≠ ${n.value}`);
}
for (const c of [1, 2, 3, 4]) {
  const v = sum(nodes.filter((n) => n.column === c || (c > 1 && isBlanket(n.id))).map((n) => n.value));
  check(v === worldAll.entries.length, `column ${c}: ${v} ≠ world-all ${worldAll.entries.length}`);
}

const totals = { 'world-all': worldAll.entries.length, world: world.entries.length, 'world-small': small.entries.length, 'world-large': large.entries.length, flai: flaiCount, 'lidar-usa-regional': blanketCount['lidar-usa-regional'], open: open.entries.length, 'non-open': nonOpenTotal };
const out = { generatedAt: new Date().toISOString(), splitKm: SPLIT_KM, totals, nodes, links };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`${path.relative(ROOT, OUT)}: ${nodes.length} nodes, ${links.length} links —`, JSON.stringify(totals));
process.exit(0);                                   // aggregate-live.js keeps timers alive
