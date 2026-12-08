#!/usr/bin/env node
/**
 * place.mjs — after the bake of staged.json, check each entry's bounds, name it, and write it into its set.
 *
 *   node scripts/aggregate-bake-bounds.mjs scripts/photomesh-search/esri-catalogue/staged.json --server=http://[::1]:<port> --fresh
 *   node scripts/photomesh-search/esri-catalogue/place.mjs [--log=<bake log> …] [--dry-run]
 *     → esri-catalogue/new-entries.json, the set files (esri-sites.json created), drops.jsonl (stage "bounds")
 *
 * Bounds: dropped when none, a non-finite GE, a sphere centre more than 50 km below or 100 km above the ellipsoid (or a
 * root that sat deep in the planet, from the bake log), no footprint (every new entry must have a real outline), or a
 * footprint under 0.0005 km². Twins of an entry a set already holds, or of another new one (footprint centre within
 * ~300 m, area within 3 %), are dropped too: a mesh republished under another service name.
 * Name: "<place> — <item title>", place and ISO3 country from Esri's World geocoder at the footprint's centre (cached
 * in geocache.json; 4 requests at once).
 * Set: public meshes of 5 km² and more (baked footprint area) → photomeshes-world, under 5 km² → esri-sites (both
 * open); vendor → vendor-meshes; restricted → restricted-meshes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecefToLlh } from '../../../packages/core/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const setDir = path.resolve(here, '../../../packages/tile-server/aggregate-sets');
const dry = process.argv.includes('--dry-run');
const SITE_KM2 = 5;
const staged = JSON.parse(fs.readFileSync(path.join(here, 'staged.json'), 'utf8'));
const groups = JSON.parse(fs.readFileSync(path.join(here, 'groups.json'), 'utf8'));

const ringKm2 = (ring) => {
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length * Math.PI / 180;
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(a) / 2 * Math.cos(lat0) * 111.32 * 111.32;
};
const ringCentre = (ring) => { const p = ring.slice(0, -1); return [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length]; };
const areaOf = (b) => (b.footprints?.length ? b.footprints.reduce((s, r) => s + ringKm2(r), 0) : ringKm2(b.footprint));

const deepRoot = new Map();
for (const a of process.argv.filter((x) => x.startsWith('--log='))) {
  for (const m of fs.readFileSync(a.slice(6), 'utf8').matchAll(/^\s*sphere\s+(.+?): root sphere .*?\(centre at h = (-?\d+) km\)/gm)) {
    if (Number(m[2]) < -50) deepRoot.set(m[1], Number(m[2]));
  }
}

// what the sets hold already, for the twin test
const grid = new Map();
const cellOf = (c) => `${Math.round(c[0] / 0.01)},${Math.round(c[1] / 0.01)}`;
const addGrid = (c, km2, label) => { const k = cellOf(c); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ c, km2, label }); };
const twinOf = (c, km2) => {
  const [gx, gy] = cellOf(c).split(',').map(Number);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const k of grid.get(`${gx + dx},${gy + dy}`) || []) {
    if (Math.hypot((k.c[0] - c[0]) * Math.cos(c[1] * Math.PI / 180), k.c[1] - c[1]) < 0.003 && Math.abs(k.km2 - km2) / Math.max(k.km2, km2) < 0.03) return k.label;
  }
  return null;
};
// meshes only: a splat or a point cloud of the same site is other data, not a twin
const setFiles = fs.readdirSync(setDir).filter((f) => f.endsWith('.json') && !/^(splats-world|pointclouds-world|japan-pointclouds|openheritage3d|flai)\.json$/.test(f));
for (const f of setFiles) for (const e of JSON.parse(fs.readFileSync(path.join(setDir, f), 'utf8')).entries) {
  if (e.bounds?.footprint && !groups[e.url]) addGrid(ringCentre(e.bounds.footprint), areaOf(e.bounds), `${f.replace('.json', '')}: ${e.name}`);
}

const drops = fs.readFileSync(path.join(here, 'drops.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((d) => d.stage !== 'bounds');
const ok = [];
for (const e of staged.entries) {
  const g = groups[e.url] || {};
  const b = e.bounds, why = [];
  if (deepRoot.has(e.name)) why.push(`root sphere centre ${deepRoot.get(e.name)} km below the ellipsoid (tree volumes broken)`);
  if (!b?.sphere) why.push('no bounds (no georeference, or the bake could not read it)');
  else {
    const llh = ecefToLlh(b.sphere[0], b.sphere[1], b.sphere[2]);
    const h = Array.isArray(llh) ? llh[2] : llh.height ?? llh.h;
    if (!Number.isFinite(b.geometricError)) why.push(`GE ${b.geometricError}`);
    if (h < -50000) why.push(`centre ${Math.round(h / 1000)} km below the ellipsoid`);
    if (h > 100000) why.push(`centre ${Math.round(h / 1000)} km above the ellipsoid`);
    if (!b.footprint) why.push('no footprint');
    else if (areaOf(b) < 0.0005) why.push(`footprint ${areaOf(b).toFixed(5)} km²`);
  }
  if (!why.length) {
    const c = ringCentre(b.footprint), km2 = areaOf(b);
    const t = twinOf(c, km2);
    if (t) why.push(`twin of ${t}: same place, same footprint`);
    else { addGrid(c, km2, `new: ${e.name}`); ok.push({ e, g, c, km2 }); continue; }
  }
  drops.push({ stage: 'bounds', title: e.name, owner: g.owner, itemId: g.itemId, url: e.url, reason: why.join('; ') });
}

// geocode the footprint centres
const cacheFile = path.join(here, 'geocache.json');
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8'))
  : JSON.parse(fs.readFileSync(path.join(here, '../esri-only/geocache.json'), 'utf8'));
const key = (c) => `${c[0].toFixed(3)},${c[1].toFixed(3)}`;
const todo = [...new Set(ok.map((x) => key(x.c)))].filter((k) => !cache[k]);
console.error(`geocoding ${todo.length}`);
let gi = 0, geocoded = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (gi < todo.length) {
    const k = todo[gi++];
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&langCode=en&location=${k}`, { signal: AbortSignal.timeout(30000) });
        if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        const a = j.address || {};
        cache[k] = { cc: a.CountryCode || null, city: a.City || a.Subregion || a.Region || null, region: a.Region || null, district: a.District || a.Neighborhood || null };
        if (++geocoded % 200 === 0) { fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1) + '\n'); console.error(`  geocoded ${geocoded}/${todo.length}`); }
        break;
      } catch { await new Promise((res) => setTimeout(res, 2000 * 2 ** attempt)); }
    }
  }
}));
fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1) + '\n');

const out = { 'photomeshes-world': [], 'esri-sites': [], 'vendor-meshes': [], 'restricted-meshes': [] };
for (const { e, g, c, km2 } of ok) {
  const geo = cache[key(c)] || {};
  const scene = geo.city || geo.region || null;
  const set = g.group === 'vendor' ? 'vendor-meshes' : g.group === 'restricted' ? 'restricted-meshes' : km2 >= SITE_KM2 ? 'photomeshes-world' : 'esri-sites';
  const { format, name, date, bounds, ...rest } = e;
  const entry = { format, name: scene ? `${scene} — ${name}` : name, country: geo.cc || null, scene: scene || undefined, date, ...rest, bounds };
  for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
  out[set].push(entry);
}
for (const v of Object.values(out)) v.sort((a, b) => String(a.country).localeCompare(String(b.country)) || a.name.localeCompare(b.name));
fs.writeFileSync(path.join(here, 'new-entries.json'), JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.map(({ bounds, ...x }) => x)])), null, 1) + '\n');
fs.writeFileSync(path.join(here, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');

// ── write the sets ────────────────────────────────────────────────────────────────────────────────────────
const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
  : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`
  : JSON.stringify(v);
const CRLF = '\r\n';
const fmtN = (n) => n.toLocaleString('en-US');
const bakedAt = staged.boundsBakedAt || new Date().toISOString();
for (const [set, entries] of Object.entries(out)) {
  if (!entries.length) continue;
  const file = path.join(setDir, `${set}.json`);
  if (!fs.existsSync(file)) {
    const head = {
      label: `ArcGIS integrated meshes, single sites (${fmtN(entries.length)}) — public meshes under 5 km² from ArcGIS Online: drone and aerial captures of a building, a park, a quarry, a campus (2026-12-08)`,
      provider: 'ArcGIS Online (each item’s owner)',
      attribution: '© the item’s owner on ArcGIS Online',
      source: 'ArcGIS Online public search typekeywords:"IntegratedMesh", every item (11,856 on 2026-12-08), deduplicated by service and against the other sets, each layer probed and baked (scripts/photomesh-search/esri-catalogue)',
      note: 'Public bodies, universities and personal accounts; each entry carries its item’s licence, most state none. Footprint under 5 km² (larger public meshes are in photomeshes-world, vendor demos in vendor-meshes, restricted terms in restricted-meshes). I3S through /stream?format=i3s.',
      boundsBakedAt: bakedAt,
      footprintsBakedAt: staged.footprintsBakedAt || bakedAt,
    };
    const txt = JSON.stringify(head, null, 2).replace(/\n}$/, '') + `,\n  "entries": [\n${entries.map((e) => '    ' + inline(e)).join(',\n')}\n  ]\n}\n`;
    JSON.parse(txt);
    if (!dry) fs.writeFileSync(file, txt.replace(/\n/g, CRLF));
    console.log(set, `new set, ${entries.length}`);
    continue;
  }
  let txt = fs.readFileSync(file, 'utf8');
  const eol = txt.includes(CRLF) ? CRLF : '\n';
  const have = new Set(JSON.parse(txt).entries.map((e) => e.url));
  const fresh = entries.filter((e) => !have.has(e.url));
  if (!fresh.length) { console.log(set, 'nothing new'); continue; }
  const end = txt.lastIndexOf(`${eol}  ]`);
  if (end < 0) throw new Error(`${set}: no closing entries bracket`);
  txt = txt.slice(0, end) + ',' + fresh.map((e) => `${eol}    ${inline(e)}`).join(',') + txt.slice(end);
  JSON.parse(txt);
  if (!dry) fs.writeFileSync(file, txt);
  console.log(set, `+${fresh.length}`);
}
const by = {}; for (const d of drops.filter((d) => d.stage === 'bounds')) { const r = d.reason.replace(/ of .*| -?\d.*|:.*/, ''); by[r] = (by[r] || 0) + 1; }
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), 'bounds drops', by);
