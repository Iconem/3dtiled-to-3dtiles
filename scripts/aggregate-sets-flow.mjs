#!/usr/bin/env node
/**
 * aggregate-sets-flow.mjs — which aggregate set holds which, for the Sankey diagram of the docs (guide/aggregate-sources).
 *
 * Resolves the committed composite sets the way the tile server does (aggregate-live.js resolveCommittedSet: included
 * sets, size rule) and counts, per composite, the datasets each source set brings. Writes
 * apps/docs/public/data/aggregate-sets-flow.json: nodes in columns and links whose value is a number of datasets.
 *
 *   node scripts/aggregate-sets-flow.mjs            # no network: the set files and baked bounds only
 *   node scripts/aggregate-sets-flow.mjs --out=x.json
 *
 * The flow conserves datasets from left to right:
 *   source sets → open | non-open (flai goes straight on) → world → world-small | world-large → world-all (+ flai)
 * Only committed sets are read: machine-local ones (iconem-full, iconem-public) never appear. A set that needs a secret
 * the environment lacks (vexcel: VEXCEL_API_KEY) is left out, as the server leaves it out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCommittedSet } from '../packages/tile-server/aggregate-live.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const OUT = typeof args.out === 'string' ? path.resolve(args.out) : path.join(ROOT, 'apps/docs/public/data/aggregate-sets-flow.json');

/** Per source set, the number of datasets a composite holds. Its own entries (RESOURCES.md cities) count as `opendata`. */
async function bySource(name) {
  const s = await resolveCommittedSet(name);
  const counts = {};
  for (const e of s.entries) { const k = e.set === name ? 'opendata' : e.set; counts[k] = (counts[k] ?? 0) + 1; }
  return { total: s.entries.length, counts, include: s.include ?? [] };
}

const [open, world, worldAll, small, large] = await Promise.all(['open', 'world', 'world-all', 'world-small', 'world-large'].map(bySource));

// open + non-open = world; world + flai = world-all; small + large = world: checked, so the diagram cannot lie
const nonOpenKeys = Object.keys(world.counts).filter((k) => !(k in open.counts));
const extraKeys = Object.keys(worldAll.counts).filter((k) => !(k in world.counts));
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const nonOpenTotal = sum(Object.fromEntries(nonOpenKeys.map((k) => [k, world.counts[k]])));
if (open.total + nonOpenTotal !== world.total) throw new Error(`open ${open.total} + non-open ${nonOpenTotal} ≠ world ${world.total}`);
if (small.total + large.total !== world.total) throw new Error(`world-small ${small.total} + world-large ${large.total} ≠ world ${world.total}`);
const extraTotal = sum(Object.fromEntries(extraKeys.map((k) => [k, worldAll.counts[k]])));
if (world.total + extraTotal !== worldAll.total) throw new Error(`world ${world.total} + ${extraKeys.join('+')} ≠ world-all ${worldAll.total}`);

const desc = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1]);
const nodes = [];
const links = [];
const node = (id, column, value, group, extra = {}) => nodes.push({ id, column, value, group, ...extra });

// column 0: the source sets, open ones first, then the non-open, then those only world-all holds (flai)
for (const [k, v] of desc(open.counts)) node(k, 0, v, 'open', k === 'opendata' ? { note: 'the RESOURCES.md cities, no set file' } : {});
for (const [k, v] of desc(Object.fromEntries(nonOpenKeys.map((k) => [k, world.counts[k]])))) node(k, 0, v, 'non-open');
for (const [k, v] of desc(Object.fromEntries(extraKeys.map((k) => [k, worldAll.counts[k]])))) node(k, 0, v, 'extra');
// column 1: open | non-open (a split of world, not a set of its own)
node('open', 1, open.total, 'open');
node('non-open', 1, nonOpenTotal, 'non-open', { note: 'not a set: the part of world outside open' });
node('world', 2, world.total, 'world');
node('world-small', 3, small.total, 'world', { breakdown: desc(small.counts) });
node('world-large', 3, large.total, 'world', { breakdown: desc(large.counts) });
node('world-all', 4, worldAll.total, 'world');

for (const [k, v] of Object.entries(open.counts)) links.push({ source: k, target: 'open', value: v, group: 'open' });
for (const k of nonOpenKeys) links.push({ source: k, target: 'non-open', value: world.counts[k], group: 'non-open' });
links.push({ source: 'open', target: 'world', value: open.total, group: 'open' });
links.push({ source: 'non-open', target: 'world', value: nonOpenTotal, group: 'non-open' });
links.push({ source: 'world', target: 'world-small', value: small.total, group: 'world' });
links.push({ source: 'world', target: 'world-large', value: large.total, group: 'world' });
links.push({ source: 'world-small', target: 'world-all', value: small.total, group: 'world' });
links.push({ source: 'world-large', target: 'world-all', value: large.total, group: 'world' });
for (const k of extraKeys) links.push({ source: k, target: 'world-all', value: worldAll.counts[k], group: 'extra' });

const out = { generatedAt: new Date().toISOString(), totals: { open: open.total, 'non-open': nonOpenTotal, world: world.total, 'world-small': small.total, 'world-large': large.total, 'world-all': worldAll.total }, nodes, links };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`${path.relative(ROOT, OUT)}: ${nodes.length} nodes, ${links.length} links —`, JSON.stringify(out.totals));
process.exit(0);                                   // aggregate-live.js keeps timers alive
