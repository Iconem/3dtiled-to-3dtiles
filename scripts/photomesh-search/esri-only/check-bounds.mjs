#!/usr/bin/env node
/**
 * check-bounds.mjs — after aggregate-bake-bounds.mjs, flag the new entries (esri-only/new-entries.json) whose baked
 * bounds are not believable: none at all, a non-finite GE, a sphere centre deep in the planet or far above it, a
 * sphere over 60 km without a footprint, or a footprint under 0.01 km².
 *
 * A bake log (--log=<file>, repeatable) adds the entries whose ROOT sphere sat deep in the planet: the bake tightened
 * their sphere around the data, but their tree's own volumes stay wrong. --remove takes every flagged entry out of
 * its set and logs it in drops.jsonl (stage "bounds").
 *
 *   node scripts/photomesh-search/esri-only/check-bounds.mjs [--log=bake.log …] [--remove] [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecefToLlh } from '../../../packages/core/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const setDir = path.resolve(here, '../../../packages/tile-server/aggregate-sets');
const add = JSON.parse(fs.readFileSync(path.join(here, 'new-entries.json'), 'utf8'));
const ringKm2 = (ring) => {   // spherical-excess-free planar estimate, fine at these sizes
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length * Math.PI / 180;
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
    a += (x1 * Math.cos(lat0)) * y2 - (x2 * Math.cos(lat0)) * y1;
  }
  return Math.abs(a) / 2 * 111.32 * 111.32;
};
const deepRoot = new Map();
for (const a of process.argv.filter((x) => x.startsWith('--log='))) {
  for (const m of fs.readFileSync(a.slice(6), 'utf8').matchAll(/^\s*sphere\s+(.+?): root sphere .*?\(centre at h = (-?\d+) km\)/gm)) {
    if (Number(m[2]) < -50) deepRoot.set(m[1], Number(m[2]));
  }
}
const flagged = [];
const stats = {};
for (const [set, entries] of Object.entries(add)) {
  const urls = new Set(entries.map((e) => e.url));
  const m = JSON.parse(fs.readFileSync(path.join(setDir, `${set}.json`), 'utf8'));
  for (const e of m.entries.filter((x) => urls.has(x.url))) {
    const b = e.bounds, why = [];
    let km2 = null, h = null, r = null;
    if (deepRoot.has(e.name)) why.push(`root sphere centre ${deepRoot.get(e.name)} km below the ellipsoid (tree volumes broken)`);
    if (!b?.sphere) why.push('no bounds (no georeference or probe failed)');
    else {
      r = b.sphere[3];
      const llh = ecefToLlh(b.sphere[0], b.sphere[1], b.sphere[2]);
      h = Array.isArray(llh) ? llh[2] : llh.height ?? llh.h;
      if (!Number.isFinite(b.geometricError)) why.push(`GE ${b.geometricError}`);
      if (h < -50000) why.push(`centre ${Math.round(h / 1000)} km below the ellipsoid`);
      if (h > 100000) why.push(`centre ${Math.round(h / 1000)} km above the ellipsoid`);
      if (b.footprint) km2 = ringKm2(b.footprint);
      if (r > 60000 && !b.footprint) why.push(`sphere ${Math.round(r / 1000)} km, no footprint`);
      if (km2 != null && km2 < 0.01) why.push(`footprint ${km2.toFixed(4)} km²`);
    }
    stats[set] = stats[set] || { n: 0, flagged: 0 }; stats[set].n++;
    if (why.length) { stats[set].flagged++; flagged.push({ set, name: e.name, url: e.url, r, h, km2, why }); }
  }
}
if (process.argv.includes('--remove') && flagged.length) {
  const bySet = {};
  for (const f of flagged) (bySet[f.set] ||= new Set()).add(f.url);
  for (const [set, urls] of Object.entries(bySet)) {
    const file = path.join(setDir, `${set}.json`);
    const CRLF = String.fromCharCode(13, 10), eol = fs.readFileSync(file, 'utf8').includes(CRLF) ? CRLF : String.fromCharCode(10);
    let lines = fs.readFileSync(file, 'utf8').split(eol);
    lines = lines.filter((l) => { const m = l.match(/"url": "([^"]+)"/); return !(m && urls.has(m[1]) && /^\s*\{ "format"/.test(l)); });
    // the entry before the closing bracket loses its comma
    const close = lines.lastIndexOf('  ]');
    lines[close - 1] = lines[close - 1].replace(/,$/, '');
    const txt = lines.join(eol); JSON.parse(txt);
    fs.writeFileSync(file, txt);
  }
  fs.appendFileSync(path.join(here, 'drops.jsonl'), flagged.map((f) => JSON.stringify({ stage: 'bounds', name: f.name, url: f.url, set: f.set, reason: f.why.join('; ') })).join('\n') + '\n');
  console.error(`removed ${flagged.length}`);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(flagged, null, 1));
else for (const f of flagged) console.log(`${f.set}\t${f.name}\t${f.why.join('; ')}\tr=${f.r && Math.round(f.r)} km2=${f.km2?.toFixed(3)}`);
console.error(stats);
