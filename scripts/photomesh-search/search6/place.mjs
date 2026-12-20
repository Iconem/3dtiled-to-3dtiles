#!/usr/bin/env node
/**
 * place.mjs — after the bake of the staged manifests, check each entry's bounds, name it, and write it into its set.
 *
 *   node ../esri-catalogue/bake-chunks.mjs --server=http://[::1]:<port> --staged=<work>/staged.json --work=<work>/bake
 *   node ../../aggregate-bake-bounds.mjs <work>/plateau-staged.json --server=http://[::1]:<port> --fresh
 *   node place.mjs --work=<dir> [--dry-run]
 *     → the set files, <work>/drops.jsonl (stage "bounds" added), <work>/geocache.json, <work>/placed.json
 *
 * Bounds (the rules of esri-catalogue/place.mjs): dropped when none, a non-finite GE, a sphere centre more than 50 km
 * below or 100 km above the ellipsoid, a centre at 0°, 0° (or on the equator when the item has no usable extent), no footprint, or a footprint under 20 m². Twins of an entry of the same type
 * (point cloud, splat, mesh) that a set already holds, or of another new one (footprint centre within ~300 m, area
 * within 3 %), are dropped too.
 * Name: "<place> — <item title>", place and ISO3 country from Esri's World geocoder at the footprint's centre.
 * Sets:
 *   point clouds   public → esri-pointclouds (new, open) · vendor → vendor-scans (new, world only)
 *   splats         public → splats-world (open)          · vendor → vendor-scans
 *   meshes         public → photomeshes-world (5 km² and more) or esri-sites · vendor → vendor-meshes
 *   restricted terms, any type → restricted-meshes
 *   PLATEAU textured city models → plateau (new, open)
 *   point clouds without colour (classify.mjs --kinds=pci), public → esri-pointclouds-intensity (new, open);
 *   vendor uploads → vendor-scans and restricted terms → restricted-meshes (classify.mjs --shade-groups=vendor,restricted),
 *   each with `pointAttributes`
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, root, setDir, inline, readJsonl, UA } from './lib.mjs';
import { ecefToLlh } from '../../../packages/core/index.js';

const dry = Boolean(args['dry-run']);
const SITE_KM2 = 5, TODAY = new Date().toISOString().slice(0, 10);
const staged = JSON.parse(fs.readFileSync(path.join(work, 'staged.json'), 'utf8'));
const groups = JSON.parse(fs.readFileSync(path.join(work, 'groups.json'), 'utf8'));
const plateauFile = path.join(work, 'plateau-staged.json');
const plateau = fs.existsSync(plateauFile) ? JSON.parse(fs.readFileSync(plateauFile, 'utf8')) : { entries: [] };

const ringKm2 = (ring) => {
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length * Math.PI / 180;
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(a) / 2 * Math.cos(lat0) * 111.32 * 111.32;
};
const ringCentre = (ring) => { const p = ring.slice(0, -1); return [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length]; };
const areaOf = (b) => (b.footprints?.length ? b.footprints.reduce((s, r) => s + ringKm2(r), 0) : ringKm2(b.footprint));
const boundsFaults = (b, g) => {
  const why = [];
  if (!b?.sphere) return ['no bounds (no georeference, or the bake could not read it)'];
  const llh = ecefToLlh(b.sphere[0], b.sphere[1], b.sphere[2]);
  const h = Array.isArray(llh) ? llh[2] : llh.height ?? llh.h;
  if (!Number.isFinite(b.geometricError)) why.push(`GE ${b.geometricError}`);
  if (h < -50000) why.push(`centre ${Math.round(h / 1000)} km below the ellipsoid`);
  if (h > 100000) why.push(`centre ${Math.round(h / 1000)} km above the ellipsoid`);
  if (Math.abs(llh[0]) < 0.1 && Math.abs(llh[1]) < 0.1) why.push('placed at 0°, 0°: no georeference');
  // projected coordinates read under a wrong grid land on the equator; believed only when the item's own extent agrees
  else if (g && !g.centre && Math.abs(llh[1]) < 0.2) why.push('placed on the equator, and the item has no usable extent: the layer’s grid is wrong');
  if (!b.footprint) why.push('no footprint');
  else if (areaOf(b) < 0.00002) why.push(`footprint ${(areaOf(b) * 1e6).toFixed(0)} m²`);
  return why;
};

// what the sets hold already, by type, for the twin test
const TYPE_OF_SET = { 'pointclouds-world': 'pc', 'japan-pointclouds': 'pc', openheritage3d: 'pc', flai: 'pc', 'esri-pointclouds': 'pc', 'esri-pointclouds-intensity': 'pc', 'splats-world': 'splat', funes: 'splat' };
const grid = new Map();
const cellOf = (t, c) => `${t}|${Math.round(c[0] / 0.01)},${Math.round(c[1] / 0.01)}`;
const addGrid = (t, c, km2, label) => { const k = cellOf(t, c); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ c, km2, label }); };
const twinOf = (t, c, km2) => {
  const [gx, gy] = [Math.round(c[0] / 0.01), Math.round(c[1] / 0.01)];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const k of grid.get(`${t}|${gx + dx},${gy + dy}`) || []) {
    if (Math.hypot((k.c[0] - c[0]) * Math.cos(c[1] * Math.PI / 180), k.c[1] - c[1]) < 0.003 && Math.abs(k.km2 - km2) / Math.max(k.km2, km2) < 0.03) return k.label;
  }
  return null;
};
const stagedUrls = new Set([...staged.entries, ...plateau.entries].map((e) => e.url));
for (const f of fs.readdirSync(setDir).filter((f) => f.endsWith('.json') && f !== 'world-sampler.json')) {
  const set = f.replace('.json', '');
  for (const e of JSON.parse(fs.readFileSync(path.join(setDir, f), 'utf8')).entries) {
    if (e.bounds?.footprint && !stagedUrls.has(e.url)) addGrid(TYPE_OF_SET[set] ?? 'mesh', ringCentre(e.bounds.footprint), areaOf(e.bounds), `${set}: ${e.name}`);
  }
}

const drops = readJsonl(path.join(work, 'drops.jsonl')).filter((d) => d.stage !== 'bounds');
const ok = [];
for (const e of staged.entries) {
  const g = groups[e.url] || {};
  const why = boundsFaults(e.bounds, g);
  if (!why.length) {
    const c = ringCentre(e.bounds.footprint), km2 = areaOf(e.bounds);
    const t = twinOf(g.type, c, km2);
    if (t) why.push(`twin of ${t}: same place, same footprint`);
    else { addGrid(g.type, c, km2, `new: ${e.name}`); ok.push({ e, g, c, km2 }); continue; }
  }
  drops.push({ stage: 'bounds', kind: g.type, title: e.name, owner: g.owner, itemId: g.itemId, url: e.url, reason: why.join('; ') });
}
const plateauOk = [];
for (const e of plateau.entries) {
  const why = boundsFaults(e.bounds);
  if (why.length) drops.push({ stage: 'bounds', kind: 'plateau', title: e.name, url: e.url, reason: why.join('; ') });
  else plateauOk.push(e);
}

// ── geocode the footprint centres (cache: this pass's, seeded with the 2026-12-08 import's) ─────────────────
const cacheFile = path.join(work, 'geocache.json');
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8'))
  : JSON.parse(fs.readFileSync(path.join(root, 'scripts/photomesh-search/esri-only/geocache.json'), 'utf8'));
const key = (c) => `${c[0].toFixed(3)},${c[1].toFixed(3)}`;
const todo = [...new Set(ok.map((x) => key(x.c)))].filter((k) => !cache[k]);
console.error(`geocoding ${todo.length}`);
let gi = 0, geocoded = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (gi < todo.length) {
    const k = todo[gi++];
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&langCode=en&location=${k}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
        if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
        const a = (await r.json()).address || {};
        cache[k] = { cc: a.CountryCode || null, city: a.City || a.Subregion || a.Region || null, region: a.Region || null, district: a.District || a.Neighborhood || null };
        if (++geocoded % 200 === 0) { fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1) + '\n'); console.error(`  geocoded ${geocoded}/${todo.length}`); }
        break;
      } catch { await new Promise((res) => setTimeout(res, 2000 * 2 ** attempt)); }
    }
  }
}));
fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1) + '\n');

const setOf = (g, km2) => {
  if (g.shade && g.group === 'public') return 'esri-pointclouds-intensity';
  if (g.group === 'restricted') return 'restricted-meshes';
  if (g.type === 'mesh') return g.group === 'vendor' ? 'vendor-meshes' : km2 >= SITE_KM2 ? 'photomeshes-world' : 'esri-sites';
  if (g.group === 'vendor') return 'vendor-scans';
  return g.type === 'splat' ? 'splats-world' : 'esri-pointclouds';
};
const out = { 'esri-pointclouds': [], 'esri-pointclouds-intensity': [], 'vendor-scans': [], 'splats-world': [], 'photomeshes-world': [], 'esri-sites': [], 'vendor-meshes': [], 'restricted-meshes': [], plateau: plateauOk };
for (const { e, g, c, km2 } of ok) {
  const geo = cache[key(c)] || {};
  const scene = geo.city || geo.region || null;
  const { format, name, date, bounds, ...rest } = e;
  const entry = { format, name: scene ? `${scene} — ${name}` : name, country: geo.cc || null, scene: scene || undefined, date, ...rest, bounds };
  for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
  out[setOf(g, km2)].push(entry);
}
for (const v of Object.values(out)) v.sort((a, b) => String(a.country).localeCompare(String(b.country)) || a.name.localeCompare(b.name));
fs.writeFileSync(path.join(work, 'placed.json'), JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.map(({ bounds, ...x }) => x)])), null, 1) + '\n');
fs.writeFileSync(path.join(work, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');

// ── write the sets ────────────────────────────────────────────────────────────────────────────────────────
const fmtN = (n) => n.toLocaleString('en-US');
const bakedAt = staged.boundsBakedAt || new Date().toISOString();
const NEW_HEAD = {
  'esri-pointclouds': (n) => ({
    label: `ArcGIS colour point clouds, single surveys (${fmtN(n)}) — public point-cloud scene layers with real colour from ArcGIS Online: drone, terrestrial and airborne surveys of a site, a road, a district (${TODAY})`,
    provider: 'ArcGIS Online (each item’s owner)',
    attribution: '© the item’s owner on ArcGIS Online',
    source: 'ArcGIS Online public search type:"Scene Service" typekeywords:"PointCloud", every item (12,541 on 2026-12-18), deduplicated by service and against the other sets, each layer probed (the RGB attribute of two nodes decoded) and baked (scripts/photomesh-search/search6)',
    note: 'Public bodies, universities and personal accounts; each entry carries its item’s licence, most state none. Kept only with real colour (32 distinct colours or more in the nodes read, not grey only). Grids of tiles and route segments published as one layer each are left out; vendor uploads are in vendor-scans, restricted terms in restricted-meshes. I3S through /stream?format=i3s.',
  }),
  'esri-pointclouds-intensity': (n) => ({
    label: `ArcGIS point clouds without colour, single surveys (${fmtN(n)}) — public lidar point-cloud scene layers from ArcGIS Online that carry intensity or a classification but no RGB: airborne, mobile and terrestrial surveys of a site, a road, a district (${TODAY})`,
    provider: 'ArcGIS Online (each item’s owner)',
    attribution: '© the item’s owner on ArcGIS Online',
    source: 'The point clouds the ArcGIS Online crawl of 2026-12-18 dropped for having no real colour (scripts/photomesh-search/search6), read again: the intensity and classification attributes of two nodes decoded (intensity.mjs), then the same filters and bake as esri-pointclouds',
    note: 'No colour: each entry says in `pointAttributes` what it can be shaded by (intensity: 16 distinct values or more in the nodes read; classification: 2 classes or more; grey: an RGB attribute that holds greys, intensity written as colour). The tile server sends the I3S intensity and classification of a layer without RGB by default, so a viewer shades these instead of drawing them white. In Open data and world. Public bodies, universities and personal accounts only; the vendor uploads of the same pass are in vendor-scans, those under restricting terms in restricted-meshes. I3S through /stream?format=i3s.',
  }),
  'vendor-scans': (n) => ({
    label: `Vendor point clouds and splats (${fmtN(n)}) — colour point clouds and Gaussian-splat tilesets streamed publicly on ArcGIS Online by survey, drone and engineering firms and Esri staff, not declared open data (${TODAY})`,
    provider: 'ArcGIS Online (each item’s owner)',
    attribution: '© the item’s owner on ArcGIS Online',
    source: 'The ArcGIS Online crawls of 2026-12-18: type:"Scene Service" typekeywords:"PointCloud" and type:"3DTiles Service" (scripts/photomesh-search/search6); the uploads of vendor, survey-firm and Esri staff accounts',
    note: 'In world, not in Open data: every entry is a vendor demo or a firm’s project upload, not declared open data; it may disappear or change without notice. Point clouds are I3S through /stream?format=i3s, splats are 3D Tiles 1.1 (KHR_gaussian_splatting + SPZ).',
  }),
  plateau: (n) => ({
    label: `PLATEAU textured 3D city models (${fmtN(n)}) — textured buildings (LOD2 to LOD4), bridges and roads of Japanese cities and wards, 3D Tiles, CC BY 4.0 (Project PLATEAU, MLIT)`,
    provider: 'PLATEAU (MLIT Japan)',
    attribution: '© Project PLATEAU / MLIT Japan, CC BY 4.0',
    source: 'PLATEAU VIEW data catalogue (https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets, 2026-12-18): 3D Tiles marked textured, the \`latest\` tileset of each city or ward: buildings and bridges of LOD2 and above, roads of LOD3; kept when a texture was found in the tiles read, up to 25 (scripts/photomesh-search/search6/plateau.mjs)',
    note: 'Direct references (CORS open). Each URL is a wrapper tileset on the catalogue API that points at the current asset, so it follows PLATEAU’s yearly updates. LOD3 and LOD4 cover a district of their city. The national LOD1 tileset is in buildings-3d.',
  }),
};
for (const [set, entries] of Object.entries(out)) {
  if (!entries.length) continue;
  const file = path.join(setDir, `${set}.json`);
  if (!fs.existsSync(file)) {
    if (!NEW_HEAD[set]) throw new Error(`no header for the new set ${set}`);
    const head = { ...NEW_HEAD[set](entries.length), boundsBakedAt: bakedAt, footprintsBakedAt: bakedAt };
    const txt = JSON.stringify(head, null, 2).replace(/\n}$/, '') + `,\n  "entries": [\n${entries.map((e) => '    ' + inline(e)).join(',\n')}\n  ]\n}\n`;
    JSON.parse(txt);
    if (!dry) fs.writeFileSync(file, txt);
    console.log(set, `new set, ${entries.length}`);
    continue;
  }
  let txt = fs.readFileSync(file, 'utf8');
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  const before = JSON.parse(txt).entries;
  const have = new Set(before.map((e) => e.url));
  const fresh = entries.filter((e) => !have.has(e.url));
  if (!fresh.length) { console.log(set, 'nothing new'); continue; }
  const end = txt.lastIndexOf(`${eol}  ]`);
  if (end < 0) throw new Error(`${set}: no closing entries bracket`);
  txt = txt.slice(0, end) + ',' + fresh.map((e) => `${eol}    ${inline(e)}`).join(',') + txt.slice(end);
  // the count the label states, when it states the old one
  const labelLine = /^(\s*"label":\s*".*)$/m.exec(txt)?.[1];
  if (labelLine?.includes(fmtN(before.length))) txt = txt.replace(labelLine, labelLine.replace(fmtN(before.length), fmtN(before.length + fresh.length)));
  JSON.parse(txt);
  if (!dry) fs.writeFileSync(file, txt);
  console.log(set, `+${fresh.length} (${before.length + fresh.length})`);
}
const by = {}; for (const d of drops.filter((d) => d.stage === 'bounds')) { const r = d.reason.replace(/ of .*| -?\d.*|:.*/, ''); by[r] = (by[r] || 0) + 1; }
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), 'bounds drops', by);
