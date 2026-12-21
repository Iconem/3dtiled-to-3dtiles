#!/usr/bin/env node
/**
 * uncovered.mjs — the cities of the coverage page that no scan covers, largest first, grouped by country.
 *
 *   node uncovered.mjs [1m|top20] [--min=0.5] [--json=<file>]
 *
 * Reads apps/docs/public/data/city-coverage-<mode>.json (written by scripts/coverage-stats/city-coverage.mjs). A city
 * counts as covered when a mesh, a point cloud or a splat tileset covers --min of its centre footprint, lidar blankets
 * hidden (the page's default). After a name: `*` when buildings cover it, `(n)` the best scan coverage in percent.
 * --json writes every city with its two figures, to compare two runs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mode = /^(1m|top20)$/.test(process.argv[2] ?? '') ? process.argv[2] : '1m';
const opt = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const MIN = Number(opt('min', 0.5));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const j = JSON.parse(fs.readFileSync(path.join(root, `apps/docs/public/data/city-coverage-${mode}.json`), 'utf8'));
// k[kind] = [metro, centre] (+ [metro, centre] without blankets when a blanket touches); each [fraction all, …]
const centre = (k, kind) => { const v = k[kind]; return v ? v[1 + (v.length > 2 ? 2 : 0)][0] : 0; };
const rows = j.cities.map((c) => ({
  name: c[1], country: j.countries[c[2]][0], iso3: j.countries[c[2]][1], pop: c[3], lon: c[5], lat: c[6],
  scan: Math.max(centre(c[11], 'mesh'), centre(c[11], 'pointcloud'), centre(c[11], 'splat')),
  buildings: Math.max(centre(c[11], 'lod1'), centre(c[11], 'lod2')),
}));
const un = rows.filter((r) => r.scan < MIN).sort((a, b) => b.pop - a.pop);
const by = {};
for (const r of un) (by[r.country] ??= []).push(`${r.name}${r.buildings >= MIN ? '*' : ''}${r.scan > 0.005 ? `(${Math.round(r.scan * 100)})` : ''}`);
for (const [c, l] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) console.log(`${c}: ${l.join(', ')}`);
console.log(`${mode}: ${rows.length} cities, ${rows.length - un.length} with a scan over ${MIN * 100} % of the centre, ${rows.filter((r) => Math.max(r.scan, r.buildings) >= MIN).length} with a scan or buildings`);
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(rows));
