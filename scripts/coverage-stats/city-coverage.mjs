#!/usr/bin/env node
/**
 * How much of the world's big cities the aggregate sets cover, by kind of 3D data.
 * Writes apps/docs/public/data/city-coverage.json for the docs page guide/city-coverage.
 *
 * Cities: Natural Earth (public domain) — populated places with pop_max >= 1,000,000 (ne_10m_populated_places_simple),
 * continents from ne_50m_admin_0_countries, footprints from ne_50m_urban_areas. Only what is needed is kept, in
 * scripts/coverage-stats/cities-1m.json (built by --fetch, or --ne-dir=<folder with the three .geojson files>).
 *
 * Footprint of a city: the Natural Earth urban-area polygon that holds the city point (or lies within 5 km of it),
 * cut to a circle of radius R = clamp(10 km · sqrt(pop / 1M), 10, 40) km around the point, so one conurbation polygon
 * (the Ruhr, the Pearl River Delta) does not make one city of many. No urban polygon: the circle alone.
 * The footprint is sampled on a grid (about 2,000 points); a kind covers the fraction of the samples that fall in the
 * footprint of at least one dataset of that kind. Dataset footprints are the baked root-volume outlines of the sets
 * (bounds.footprints, else bounds.footprint, else the bounding sphere as a circle): an outline, not the data itself.
 *
 * Kinds: scan meshes (photogrammetry), point clouds, buildings LoD1, buildings LoD2+ (roof shapes), splats. Dataset type
 * (mesh / point cloud / splat) comes from apps/docs/public/data/aggregate-sources.json where it lists the URL, else from
 * the format and set. Buildings are the buildings-3d and plateau sets (bridges, roads, tunnels, infrastructure left
 * out); LoD from the name (LoD1 / block model -> LoD1; LoD2, LoD3, LoD4, textured, 3D BAG -> LoD2+), a few named sources
 * known to carry roof shapes (BUILDINGS_LOD2), and LoD1 when nothing says otherwise.
 * Open: the sets of OPEN_SETS and BLANKET_SETS in packages/tile-server/aggregate-live.js; NON_OPEN_SETS are not open.
 *
 * Usage: node scripts/coverage-stats/city-coverage.mjs [--fetch | --ne-dir=<dir>]
 * Read-only on the set files; rerun at will.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SETS_DIR = path.join(ROOT, 'packages/tile-server/aggregate-sets');
const LIVE = path.join(ROOT, 'packages/tile-server/aggregate-live.js');
const SOURCES = path.join(ROOT, 'apps/docs/public/data/aggregate-sources.json');
const CITIES = path.join(ROOT, 'scripts/coverage-stats/cities-1m.json');
const OUT = path.join(ROOT, 'apps/docs/public/data/city-coverage.json');
const NE_BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';
const NE_FILES = ['ne_10m_populated_places_simple', 'ne_50m_admin_0_countries', 'ne_50m_urban_areas'];
const MIN_POP = 1_000_000;
const SAMPLES = 2000;
const KINDS = ['mesh', 'pointcloud', 'lod1', 'lod2', 'splat'];
const TOP = 6; // datasets listed per city and kind
const BUILDINGS_LOD2 = [/^swissBUILDINGS3D/i, /^3D Basisvoorziening/i];
const NOT_BUILDINGS = /bridge|road|tunnel|infrastructure|TLM3D/i;

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));

// ---- geometry ---------------------------------------------------------------------------------------------------------

const D2R = Math.PI / 180;
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const bboxOf = (rings) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) for (const [x, y] of r) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  return b;
};
const overlap = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const distKm = (lon1, lat1, lon2, lat2) => {
  const x = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * D2R), y = lat2 - lat1;
  return Math.hypot(x, y) * 111.32;
};
function circleRing(lon, lat, km, n = 48) {
  const ring = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    ring.push([lon + (km * Math.cos(a)) / (111.32 * Math.cos(lat * D2R)), lat + (km * Math.sin(a)) / 111.32]);
  }
  return ring;
}
function ecefToLonLat([x, y, z]) {
  const a = 6378137, e2 = 6.69437999014e-3, b = a * Math.sqrt(1 - e2), ep2 = (a * a - b * b) / (b * b);
  const p = Math.hypot(x, y), th = Math.atan2(z * a, p * b);
  const lat = Math.atan2(z + ep2 * b * Math.sin(th) ** 3, p - e2 * a * Math.cos(th) ** 3);
  return [Math.atan2(y, x) / D2R, lat / D2R];
}
// Sutherland-Hodgman: a ring cut to a box [minX, minY, maxX, maxY]
function clipRing(ring, [x0, y0, x1, y1]) {
  const edges = [
    (p) => p[0] >= x0, (p) => p[0] <= x1, (p) => p[1] >= y0, (p) => p[1] <= y1,
  ];
  const cut = [
    (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])],
    (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1],
  ];
  let out = ring.slice(0, -1);
  for (let k = 0; k < 4 && out.length; k++) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length], b = inp[i], ia = edges[k](a), ib = edges[k](b);
      if (ib) { if (!ia) out.push(cut[k](a, b)); out.push(b); } else if (ia) out.push(cut[k](a, b));
    }
  }
  return out.length >= 3 ? [...out, out[0]] : null;
}
// Douglas-Peucker on a ring, in degrees
function simplify(pts, tol) {
  if (pts.length < 5) return pts;
  const mid = pts.length >> 1; // a closed ring: two halves, or the chord from first to last point is empty
  const keep = new Uint8Array(pts.length); keep[0] = keep[mid] = keep[pts.length - 1] = 1;
  const stack = [[0, mid], [mid, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let max = 0, idx = -1;
    const [x1, y1] = pts[s], [x2, y2] = pts[e], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-12;
    for (let i = s + 1; i < e; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol && idx > 0) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// ---- cities (Natural Earth) -------------------------------------------------------------------------------------------

async function buildCities() {
  let dir = typeof args['ne-dir'] === 'string' ? args['ne-dir'] : null;
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ne-'));
    for (const f of NE_FILES) {
      const r = await fetch(`${NE_BASE}/${f}.geojson`);
      if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
      fs.writeFileSync(path.join(dir, `${f}.geojson`), Buffer.from(await r.arrayBuffer()));
      console.log(`fetched ${f}`);
    }
  }
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, `${f}.geojson`), 'utf8')).features;
  const [places, countries, urban] = NE_FILES.map(read);
  const continentOf = new Map();
  for (const c of countries) for (const k of ['ADM0_A3', 'ISO_A3', 'SOV_A3', 'ISO_A3_EH']) {
    const v = c.properties[k];
    if (v && v !== '-99' && !continentOf.has(v)) continentOf.set(v, c.properties.CONTINENT);
  }
  const polys = urban.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates))
    .map((p) => ({ ring: p[0], bbox: bboxOf([p[0]]) }));
  const cities = [];
  for (const f of places) {
    const p = f.properties;
    if (!(p.pop_max >= MIN_POP)) continue;
    const lon = p.longitude, lat = p.latitude;
    const radiusKm = Math.round(Math.min(40, Math.max(10, 10 * Math.sqrt(p.pop_max / 1e6))) * 10) / 10;
    let urb = polys.find((u) => overlap(u.bbox, [lon, lat, lon, lat]) && inRing(lon, lat, u.ring));
    if (!urb) {
      let best = null, bestD = 5;
      for (const u of polys) {
        if (!overlap(u.bbox, [lon - 0.1, lat - 0.1, lon + 0.1, lat + 0.1])) continue;
        for (const [x, y] of u.ring) { const d = distKm(lon, lat, x, y); if (d < bestD) { bestD = d; best = u; } }
      }
      urb = best;
    }
    let ring = null;
    if (urb) {
      const kx = 111.32 * Math.cos(lat * D2R), m = 1.02 * radiusKm;
      ring = clipRing(simplify(urb.ring, 0.003), [lon - m / kx, lat - m / 111.32, lon + m / kx, lat + m / 111.32]);
      ring = ring?.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]);
      if (ring && ring.length < 4) ring = null;
    }
    cities.push({
      id: p.ne_id, name: p.name, country: p.adm0name, iso3: p.adm0_a3, adm1: p.adm1name ?? null,
      continent: continentOf.get(p.adm0_a3) ?? continentOf.get(p.sov_a3) ?? null,
      pop: p.pop_max, capital: p.adm0cap === 1, lon: Math.round(lon * 1e5) / 1e5, lat: Math.round(lat * 1e5) / 1e5, radiusKm, urban: ring,
    });
  }
  cities.sort((a, b) => b.pop - a.pop);
  const missing = cities.filter((c) => !c.continent).map((c) => `${c.name} (${c.iso3})`);
  if (missing.length) console.warn('no continent for', missing.join(', '));
  const doc = {
    source: 'Natural Earth 1:10m populated places (pop_max >= 1,000,000), 1:50m urban areas and 1:50m admin-0 countries; public domain, naturalearthdata.com',
    builtAt: new Date().toISOString(), cities,
  };
  fs.writeFileSync(CITIES, JSON.stringify(doc).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  console.log(`${cities.length} cities -> ${path.relative(ROOT, CITIES)}`);
}

// ---- datasets ---------------------------------------------------------------------------------------------------------

function setLists() {
  const src = fs.readFileSync(LIVE, 'utf8');
  const list = (name) => {
    const m = src.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`));
    if (!m) throw new Error(`${name} not found in aggregate-live.js`);
    return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  };
  return { open: [...list('OPEN_SETS'), ...list('BLANKET_SETS')], nonOpen: list('NON_OPEN_SETS') };
}

function typeByUrl() {
  const m = new Map();
  if (!fs.existsSync(SOURCES)) return m;
  for (const r of JSON.parse(fs.readFileSync(SOURCES, 'utf8')).rows) m.set(`${r.set}|${r.url}`, r.type);
  return m;
}

function kindOf(set, e, types) {
  if (set === 'buildings-3d' || set === 'plateau') {
    const n = e.name ?? '';
    if (NOT_BUILDINGS.test(n)) return null;
    if (/\bLoD\s?[234]|LOD[234]|textured|3D BAG/i.test(n) || BUILDINGS_LOD2.some((r) => r.test(n))) return 'lod2';
    return 'lod1';
  }
  let t = types.get(`${set}|${e.url}`);
  if (!t) {
    if (set === 'splats-world' || e.format === 'sog') t = 'splat';
    else if (['potree', 'copc', 'ept'].includes(e.format) || /pointcloud|lidar/.test(set) || set === 'flai') t = 'pointcloud';
    else t = 'mesh';
  }
  return t === 'pointcloud' ? 'pointcloud' : t === 'splat' ? 'splat' : 'mesh';
}

function loadDatasets() {
  const { open, nonOpen } = setLists();
  const types = typeByUrl();
  const out = [];
  const skipped = {};
  for (const set of [...open, ...nonOpen]) {
    const file = path.join(SETS_DIR, `${set}.json`);
    if (!fs.existsSync(file)) { console.warn(`missing set ${set}`); continue; }
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const e of j.entries ?? []) {
      const kind = kindOf(set, e, types);
      if (!kind) { skipped[set] = (skipped[set] ?? 0) + 1; continue; }
      const b = e.bounds ?? {};
      let rings = b.footprints?.length ? b.footprints : b.footprint?.length ? [b.footprint] : null;
      if (!rings && b.sphere) { const [lon, lat] = ecefToLonLat(b.sphere); rings = [circleRing(lon, lat, b.sphere[3] / 1000)]; }
      if (!rings) { skipped[set] = (skipped[set] ?? 0) + 1; continue; }
      out.push({ set, open: open.includes(set), kind, name: e.name ?? e.scene ?? '?', rings, bbox: bboxOf(rings), lod2Named: kind === 'lod2' });
    }
  }
  return { datasets: out, skipped, open, nonOpen };
}

// ---- coverage ---------------------------------------------------------------------------------------------------------

function footprintSamples(c) {
  const kx = 111.32 * Math.cos(c.lat * D2R), ky = 111.32;
  const R = c.radiusKm;
  const step = Math.sqrt((Math.PI * R * R) / SAMPLES); // km
  const pts = [];
  for (let y = -R + step / 2; y < R; y += step) for (let x = -R + step / 2; x < R; x += step) {
    if (x * x + y * y > R * R) continue;
    const lon = c.lon + x / kx, lat = c.lat + y / ky;
    if (c.urban && !inRing(lon, lat, c.urban)) continue;
    pts.push([lon, lat]);
  }
  return { pts, cellKm2: step * step };
}

function cover(c, datasets) {
  let { pts, cellKm2 } = footprintSamples(c);
  let src = 'urban';
  if (!c.urban) src = 'circle';
  else if (pts.length < 20) { const was = c.urban; c.urban = null; ({ pts, cellKm2 } = footprintSamples(c)); c.urban = was; src = 'circle'; }
  const ring = src === 'urban' ? c.urban : circleRing(c.lon, c.lat, c.radiusKm);
  const R = c.radiusKm, kx = 111.32 * Math.cos(c.lat * D2R);
  const box = [c.lon - R / kx, c.lat - R / 111.32, c.lon + R / kx, c.lat + R / 111.32];
  const inside = (x, y) => distKm(c.lon, c.lat, x, y) <= R && (src === 'circle' || inRing(x, y, ring));
  const hitAll = Object.fromEntries(KINDS.map((k) => [k, new Uint8Array(pts.length)]));
  const hitOpen = Object.fromEntries(KINDS.map((k) => [k, new Uint8Array(pts.length)]));
  const list = Object.fromEntries(KINDS.map((k) => [k, []]));
  for (const d of datasets) {
    if (!overlap(d.bbox, box)) continue;
    let n = 0;
    const ha = hitAll[d.kind], ho = hitOpen[d.kind];
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      if (x < d.bbox[0] || x > d.bbox[2] || y < d.bbox[1] || y > d.bbox[3]) continue;
      let hit = false;
      for (const r of d.rings) if (inRing(x, y, r)) { hit = true; break; }
      if (hit) { n++; ha[i] = 1; if (d.open) ho[i] = 1; }
    }
    // a dataset smaller than a sample cell still counts as touching the city when a vertex lies inside the footprint
    let touch = n > 0;
    if (!touch) for (const r of d.rings) { for (const [x, y] of r) if (inside(x, y)) { touch = true; break; } if (touch) break; }
    if (!touch) {
      const cx = (d.bbox[0] + d.bbox[2]) / 2, cy = (d.bbox[1] + d.bbox[3]) / 2;
      touch = inside(cx, cy);
    }
    if (touch) list[d.kind].push({ name: d.name, set: d.set, open: d.open, f: pts.length ? n / pts.length : 0 });
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const frac = (a) => (pts.length ? a.reduce((s, v) => s + v, 0) / pts.length : 0);
  const k = {}, ds = {};
  for (const kind of KINDS) {
    const l = list[kind];
    if (!l.length) continue;
    k[kind] = [r3(frac(hitAll[kind])), r3(frac(hitOpen[kind])), l.length, l.filter((x) => x.open).length];
    ds[kind] = l.sort((a, b) => b.f - a.f || a.name.localeCompare(b.name)).slice(0, TOP).map((x) => [x.name, x.set, r3(x.f)]);
  }
  return { areaKm2: Math.round(pts.length * cellKm2), src, k, ds };
}

// ---- main -------------------------------------------------------------------------------------------------------------

if (args.fetch || args['ne-dir']) await buildCities();
if (!fs.existsSync(CITIES)) { console.error(`no ${path.relative(ROOT, CITIES)}: run with --fetch first`); process.exit(1); }
const { cities, source } = JSON.parse(fs.readFileSync(CITIES, 'utf8'));
const { datasets, skipped, open, nonOpen } = loadDatasets();
console.log(`${datasets.length} datasets from ${open.length + nonOpen.length} sets; skipped`, skipped);
const byKind = {};
for (const d of datasets) byKind[d.kind] = (byKind[d.kind] ?? 0) + 1;

const t0 = Date.now();
const rows = cities.map((c) => {
  const r = cover(c, datasets);
  return { id: c.id, name: c.name, country: c.country, iso3: c.iso3, continent: c.continent ?? 'Other', pop: c.pop, capital: c.capital || undefined, lon: c.lon, lat: c.lat, radiusKm: c.radiusKm, ...r };
});
const doc = {
  generatedAt: new Date().toISOString(),
  citySource: source,
  minPop: MIN_POP,
  kinds: KINDS,
  datasets: { total: datasets.length, byKind, openSets: open, nonOpenSets: nonOpen },
  cities: rows,
};
fs.writeFileSync(OUT, JSON.stringify(doc).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
const any = (kind) => rows.filter((r) => r.k[kind]).length;
const half = (kind) => rows.filter((r) => r.k[kind]?.[0] >= 0.5).length;
console.log(`${rows.length} cities in ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${path.relative(ROOT, OUT)}`);
for (const kind of KINDS) console.log(`  ${kind.padEnd(10)} touched ${String(any(kind)).padStart(3)}  >=50% ${String(half(kind)).padStart(3)}`);
