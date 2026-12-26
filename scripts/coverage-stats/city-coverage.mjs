#!/usr/bin/env node
/**
 * How much of the world's cities the aggregate sets cover, by kind of 3D data, for the docs page guide/city-coverage.
 * Writes apps/docs/public/data/city-coverage-1m.json and city-coverage-top20.json (one per mode, lazy-loaded by the page),
 * and city-coverage-datasets.json (the datasets the cities list, with their viewer links: loaded when a row opens).
 *
 * Two lists of cities (scripts/coverage-stats/, only the fields needed):
 *   - cities-1m.json: Natural Earth (public domain), the 1:10m populated places with pop_max >= 1,000,000; continents
 *     from ne_50m_admin_0_countries. Built by --fetch, or --ne-dir=<folder with the three Natural Earth .geojson files>.
 *   - cities-top20.json: GeoNames cities15000 (CC BY 4.0, geonames.org), the 20 most populous places of every country
 *     (populated places only: sections of a city, historical, abandoned and destroyed places left out); country names,
 *     ISO3 codes and continents from GeoNames countryInfo.txt. Natural Earth has fewer than 10 places in 100 of its 225
 *     countries, so it cannot give 20 a country. Built by --fetch, or --gn-dir=<folder with cities15000.txt and
 *     countryInfo.txt> (with --ne-dir for the urban areas).
 *
 * Two footprints a city:
 *   - metro: the Natural Earth 1:50m urban-area polygon that holds the city point (or lies within 5 km of it), cut to a
 *     circle of radius R = clamp(10 km · sqrt(pop / 1M), 2, 40) km, so one conurbation polygon (the Ruhr, the Pearl
 *     River Delta) does not make one city of many. No urban polygon: the circle alone.
 *   - centre: a circle of radius min(5 km, R / 2) around the city point (5 km for every city of 1M+).
 * Each is sampled on a grid (about 2,000 points for the metro, 600 for the centre); a kind covers the fraction of the
 * samples that fall in the footprint of at least one dataset of that kind.
 *
 * Dataset footprints: the outlines baked into the set files (bounds.footprints, else bounds.footprint: read from the
 * dataset's own tiles a few levels down by scripts/aggregate-bake-bounds.mjs, else its root volume; a bounding sphere as
 * a circle when nothing else). For the datasets that touch a listed city, are plain 3D Tiles and cover 20 km² or
 * more, in the open sets, --fetch-footprints walks the tileset down to the top-most tiles that hold content (external tilesets followed,
 * at most 40 requests and 4,000 tiles a dataset, one request every 150 ms per worker, 3 workers; when a level's external
 * tilesets would take more requests than are left, each is outlined by the bounding volume of the tile that points to it) and keeps the union
 * of those tiles' ground outlines when it is smaller than the baked outline. Results (and failures) are cached in
 * scripts/coverage-stats/content-footprints.json, so the default run is offline. URLs with a key, a token or a
 * signature in them and entries that go through a share link are never fetched. Each dataset says which metric it used
 * (`content`, `baked` or `sphere`).
 *
 * Kinds: scan meshes (photogrammetry), point clouds, buildings LoD1, buildings LoD2+ (roof shapes), splats. Dataset type
 * (mesh / point cloud / splat) from apps/docs/public/data/aggregate-sources.json where it lists the URL, else from the
 * format and set. Not scan meshes: subsurface models (BRO GTM, GeoTOP) and scans of scale models (plan-relief).
 * Buildings are the buildings-3d and plateau sets (bridges, roads, tunnels, infrastructure left out); LoD from the name
 * (LoD1 / block model -> LoD1; LoD2, LoD3, LoD4, textured, 3D BAG -> LoD2+), a few named sources known to carry roof
 * shapes (BUILDINGS_LOD2), and LoD1 when nothing says otherwise.
 *
 * Blankets (hidden by default on the page): low-density national or regional lidar. A point cloud is a blanket when its
 * set is one of BLANKET_SETS (flai's national programmes, the US lidar surveys of lidar-usa and lidar-usa-regional), when its entry is
 * flagged `regional` (national or state-wide lidar, or a coarse region-wide survey, in the other sets, since 2026-12-26), when its footprint is 2,500 km² or
 * more (50 × 50 km), or when its name names a national programme (BLANKET_NAMES: IGN LiDAR HD, AHN, PNOA LiDAR, …).
 * Density: a point cloud's `density` (pts/m²) or `quality` (USGS QL) from its set entry; a mesh's or a splat tileset's
 * `gsdCm` (the GSD its source states, in cm), else the GSD its name gives ("5 cm"). Carried into the dataset list.
 *
 * Licence, three classes as the tile server draws them: open, the entries of OPEN_SETS and BLANKET_SETS in
 * packages/tile-server/aggregate-live.js whose licence is an open licence or grant; licence unknown, their entries whose
 * licence states nothing (aggregate-licence.js, the `licence-unknown` set); not open, NON_OPEN_SETS and the entries of
 * the open sets under a Creative Commons NC/ND licence (the `open-nc` set: Open Heritage 3D's scans, mostly).
 *
 * Usage: node scripts/coverage-stats/city-coverage.mjs [--fetch | --ne-dir=<dir> --gn-dir=<dir>] [--fetch-footprints[=retry|list]]
 *   --fetch-footprints reads the datasets not in content-footprints.json yet; =retry also those that failed; =list only lists them.
 * Read-only on the set files; rerun at will.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { groundPoints, convexHull, ringsAreaKm2 } from '../../packages/tile-server/aggregate-footprint.js';
import { licenceUnknown, licenceClass } from '../../packages/tile-server/aggregate-licence.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HERE = path.join(ROOT, 'scripts/coverage-stats');
const SETS_DIR = path.join(ROOT, 'packages/tile-server/aggregate-sets');
const LIVE = path.join(ROOT, 'packages/tile-server/aggregate-live.js');
const SOURCES = path.join(ROOT, 'apps/docs/public/data/aggregate-sources.json');
const CITIES = { '1m': path.join(HERE, 'cities-1m.json'), top20: path.join(HERE, 'cities-top20.json') };
const CACHE = path.join(HERE, 'content-footprints.json');
const OUT = (mode) => path.join(ROOT, `apps/docs/public/data/city-coverage-${mode}.json`);
const NE_BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';
const NE_FILES = ['ne_10m_populated_places_simple', 'ne_50m_admin_0_countries', 'ne_50m_urban_areas'];
const GN_BASE = 'https://download.geonames.org/export/dump';
const MIN_POP = 1_000_000;
const TOP_N = 20;
const SAMPLES = { metro: 2000, centre: 600 };
const KINDS = ['mesh', 'pointcloud', 'lod1', 'lod2', 'splat'];
const TOP = 5; // datasets listed per city and kind (and up to 2 blankets)
const BUILDINGS_LOD2 = [/^swissBUILDINGS3D/i, /^3D Basisvoorziening/i];
const NOT_BUILDINGS = /bridge|road|tunnel|infrastructure|TLM3D/i;
const NOT_SCAN_MESH = /\bBRO[ _]GTM\b|GeoTOP|geotechni|ondergrond|subsurface|plan-relief|scale model/i;
const BLANKET_KM2 = 2500;
const BLANKET_NAMES = /LiDAR HD|\bAHN\s?\d?\b|Puntenwolk|CLSS national|national lidar|nationwide|province-wide|\bPNOA\b.*lidar|swisssurface3d|H(ø|o)jdemodel|Lantm(ä|a)teriet|Maanmittauslaitos/i;
const QL_DENSITY = { 'QL 0': '≥ 8 pts/m²', 'QL 1': '≥ 8 pts/m²', 'QL 2': '≥ 2 pts/m²', 'QL 3': '≥ 0.5 pts/m²' };
// never fetched, never linked: a key, a token or a signature in the URL
const SECRET_URL = /[?&](token|key|apikey|api_key|access_token|sig|signature|X-Amz-[A-Za-z]+|code)=|api\.iconem\.com\/s\/|AIza[0-9A-Za-z_-]{20,}|pk\.eyJ|sk\.eyJ|eyJhbGci[O]i|AKIA[0-9A-Z]{12,}/i;
const FETCH = { minKm2: 20, maxRequests: 40, maxTiles: 4000, workers: 3, gapMs: 150, timeoutMs: 20000 };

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
  const edges = [(p) => p[0] >= x0, (p) => p[0] <= x1, (p) => p[1] >= y0, (p) => p[1] <= y1];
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
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const metroKm = (pop) => Math.round(Math.min(40, Math.max(2, 10 * Math.sqrt(pop / 1e6))) * 10) / 10;
const centreKm = (R) => Math.min(5, R / 2);

// ---- cities -----------------------------------------------------------------------------------------------------------

async function download(base, files, ext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-'));
  for (const f of files) {
    const r = await fetch(`${base}/${f}${ext}`);
    if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
    fs.writeFileSync(path.join(dir, `${f}${ext}`), Buffer.from(await r.arrayBuffer()));
    console.log(`fetched ${f}${ext}`);
  }
  return dir;
}

function urbanIndex(neDir) {
  const urban = JSON.parse(fs.readFileSync(path.join(neDir, 'ne_50m_urban_areas.geojson'), 'utf8')).features;
  return urban.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates))
    .map((p) => ({ ring: p[0], bbox: bboxOf([p[0]]) }));
}

/** The urban polygon holding (or within 5 km of) the point, cut to the box of the metro circle; null when none. */
function urbanRing(polys, lon, lat, radiusKm) {
  let urb = polys.find((u) => overlap(u.bbox, [lon, lat, lon, lat]) && inRing(lon, lat, u.ring));
  if (!urb) {
    let best = null, bestD = 5;
    for (const u of polys) {
      if (!overlap(u.bbox, [lon - 0.1, lat - 0.1, lon + 0.1, lat + 0.1])) continue;
      for (const [x, y] of u.ring) { const d = distKm(lon, lat, x, y); if (d < bestD) { bestD = d; best = u; } }
    }
    urb = best;
  }
  if (!urb) return null;
  const kx = 111.32 * Math.cos(lat * D2R), m = 1.02 * radiusKm;
  let ring = clipRing(simplify(urb.ring, 0.003), [lon - m / kx, lat - m / 111.32, lon + m / kx, lat + m / 111.32]);
  ring = ring?.map(([x, y]) => [r4(x), r4(y)]);
  return ring && ring.length >= 4 ? ring : null;
}

function writeCities(file, source, cities) {
  cities.sort((a, b) => b.pop - a.pop);
  const doc = { source, builtAt: new Date().toISOString(), cities };
  fs.writeFileSync(file, JSON.stringify(doc).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  console.log(`${cities.length} cities -> ${path.relative(ROOT, file)}`);
}

function buildCities1m(neDir) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(neDir, `${f}.geojson`), 'utf8')).features;
  const places = read(NE_FILES[0]), countries = read(NE_FILES[1]);
  const continentOf = new Map();
  for (const c of countries) for (const k of ['ADM0_A3', 'ISO_A3', 'SOV_A3', 'ISO_A3_EH']) {
    const v = c.properties[k];
    if (v && v !== '-99' && !continentOf.has(v)) continentOf.set(v, c.properties.CONTINENT);
  }
  const polys = urbanIndex(neDir);
  const cities = [];
  for (const f of places) {
    const p = f.properties;
    if (!(p.pop_max >= MIN_POP)) continue;
    const lon = p.longitude, lat = p.latitude, radiusKm = metroKm(p.pop_max);
    cities.push({
      id: p.ne_id, name: p.name, country: p.adm0name, iso3: p.adm0_a3, adm1: p.adm1name ?? null,
      continent: continentOf.get(p.adm0_a3) ?? continentOf.get(p.sov_a3) ?? null,
      pop: p.pop_max, capital: p.adm0cap === 1, lon: r5(lon), lat: r5(lat), radiusKm, urban: urbanRing(polys, lon, lat, radiusKm),
    });
  }
  const missing = cities.filter((c) => !c.continent).map((c) => `${c.name} (${c.iso3})`);
  if (missing.length) console.warn('no continent for', missing.join(', '));
  writeCities(CITIES['1m'], 'Natural Earth 1:10m populated places (pop_max >= 1,000,000), 1:50m urban areas and 1:50m admin-0 countries; public domain, naturalearthdata.com', cities);
}

const GN_CONTINENT = { AF: 'Africa', AS: 'Asia', EU: 'Europe', NA: 'North America', OC: 'Oceania', SA: 'South America', AN: 'Antarctica' };
// populated places that are a city of their own: sections of a city (PPLX), historical, abandoned, destroyed, religious,
// farm and former capitals left out
const GN_SKIP = /^(PPLX|PPLH|PPLQ|PPLW|PPLR|PPLCH|PPLF|PPLL)$/;

function buildCitiesTop20(gnDir, neDir) {
  if (!fs.existsSync(path.join(gnDir, 'cities15000.txt'))) execFileSync('unzip', ['-o', '-q', 'cities15000.zip'], { cwd: gnDir });
  const countries = new Map();
  for (const line of fs.readFileSync(path.join(gnDir, 'countryInfo.txt'), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const c = line.split('\t');
    countries.set(c[0], { iso3: c[1], name: c[4], continent: GN_CONTINENT[c[8]] ?? null });
  }
  const byCountry = new Map();
  for (const line of fs.readFileSync(path.join(gnDir, 'cities15000.txt'), 'utf8').split('\n')) {
    if (!line) continue;
    const c = line.split('\t');
    const pop = Number(c[14]);
    if (c[6] !== 'P' || GN_SKIP.test(c[7]) || !(pop > 0)) continue;
    const l = byCountry.get(c[8]) ?? [];
    l.push({ id: Number(c[0]), name: c[1], lat: Number(c[4]), lon: Number(c[5]), code: c[7], cc: c[8], pop });
    byCountry.set(c[8], l);
  }
  const polys = urbanIndex(neDir);
  const cities = [];
  for (const [cc, l] of byCountry) {
    const ci = countries.get(cc);
    if (!ci) { console.warn(`no country ${cc}`); continue; }
    for (const p of l.sort((a, b) => b.pop - a.pop).slice(0, TOP_N)) {
      const radiusKm = metroKm(p.pop);
      cities.push({
        id: p.id, name: p.name, country: ci.name, iso3: ci.iso3, continent: ci.continent, pop: p.pop, capital: p.code === 'PPLC',
        lon: r5(p.lon), lat: r5(p.lat), radiusKm, urban: urbanRing(polys, p.lon, p.lat, radiusKm),
      });
    }
  }
  writeCities(CITIES.top20, 'GeoNames cities15000 (CC BY 4.0, geonames.org): the 20 most populous places of every country; countries and continents from GeoNames countryInfo; urban areas from Natural Earth 1:50m (public domain)', cities);
}

// ---- datasets ---------------------------------------------------------------------------------------------------------

function setLists() {
  const src = fs.readFileSync(LIVE, 'utf8');
  const list = (name) => {
    const m = src.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`));
    if (!m) throw new Error(`${name} not found in aggregate-live.js`);
    return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  };
  return { open: list('OPEN_SETS'), blanket: list('BLANKET_SETS'), nonOpen: list('NON_OPEN_SETS') };
}

function sourceRows() {
  const m = new Map();
  if (!fs.existsSync(SOURCES)) return m;
  for (const r of JSON.parse(fs.readFileSync(SOURCES, 'utf8')).rows) m.set(`${r.set}|${r.url}`, r);
  return m;
}

function kindOf(set, e, row) {
  if (set === 'buildings-3d' || set === 'plateau') {
    const n = e.name ?? '';
    if (NOT_BUILDINGS.test(n)) return null;
    if (/\bLoD\s?[234]|LOD[234]|textured|3D BAG/i.test(n) || BUILDINGS_LOD2.some((r) => r.test(n))) return 'lod2';
    return 'lod1';
  }
  let t = row?.type;
  if (!t) {
    if (set === 'splats-world' || e.format === 'sog') t = 'splat';
    else if (['potree', 'copc', 'ept'].includes(e.format) || /pointcloud|lidar/.test(set) || set === 'flai') t = 'pointcloud';
    else t = 'mesh';
  }
  if (t === 'pointcloud') return 'pointcloud';
  if (t === 'splat') return 'splat';
  return NOT_SCAN_MESH.test(e.name ?? '') ? null : 'mesh';
}

/** What the set entry says of its resolution: a point density, a USGS quality level, a stated GSD, a GSD in the name. */
function densityOf(e, kind) {
  if (Number.isFinite(e.density)) return `${Math.round(e.density * 10) / 10} pts/m²`;
  if (typeof e.quality === 'string' && QL_DENSITY[e.quality]) return `${e.quality.replace(' ', '')} (${QL_DENSITY[e.quality]})`;
  const n = e.name ?? '';
  const pts = n.match(/(\d+(?:[.,]\d+)?)\s?(?:pts|points|punten|pkt)\s?\/\s?m(?:2|²)/i);
  if (pts) return `${pts[1].replace(',', '.')} pts/m²`;
  if (kind !== 'pointcloud' && Number.isFinite(e.gsdCm)) return `GSD ${Math.round(e.gsdCm * 100) / 100} cm`;
  if (kind !== 'pointcloud') {
    const cm = n.match(/(?:^|[\s_(-])(\d+(?:[.,]\d+)?)\s?cm\b/i);
    if (cm && Number(cm[1].replace(',', '.')) <= 50) return `GSD ${cm[1].replace(',', '.')} cm`;
  }
  return null;
}

function loadDatasets() {
  const { open, blanket, nonOpen } = setLists();
  const rows = sourceRows();
  const openSets = [...open, ...blanket];
  const out = [];
  const skipped = {};
  for (const set of [...openSets, ...nonOpen]) {
    const file = path.join(SETS_DIR, `${set}.json`);
    if (!fs.existsSync(file)) { console.warn(`missing set ${set}`); continue; }
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const e of j.entries ?? []) {
      const row = rows.get(`${set}|${e.url}`);
      const kind = kindOf(set, e, row);
      if (!kind) { skipped[set] = (skipped[set] ?? 0) + 1; continue; }
      const b = e.bounds ?? {};
      let rings = b.footprints?.length ? b.footprints : b.footprint?.length ? [b.footprint] : null;
      let metric = 'baked';
      if (!rings && b.sphere) { const [lon, lat] = ecefToLonLat(b.sphere); rings = [circleRing(lon, lat, b.sphere[3] / 1000)]; metric = 'sphere'; }
      if (!rings) { skipped[set] = (skipped[set] ?? 0) + 1; continue; }
      const areaKm2 = ringsAreaKm2(rings);
      const isBlanket = kind === 'pointcloud' && (e.regional || blanket.includes(set) || areaKm2 >= BLANKET_KM2 || BLANKET_NAMES.test(`${e.name ?? ''} ${e.project ?? ''} ${e.provider ?? ''}`));
      const viewer = row?.viewer && !SECRET_URL.test(row.viewer) ? row.viewer : null;
      out.push({
        // licence unknown: an open set's entry whose licence states nothing; neither open nor not open
        key: `${set}|${e.url}`, set, url: e.url, format: e.format || '3dtiles', share: !!e.share, kind,
        open: openSets.includes(set) && licenceClass(e.licence) === 'open', unknown: openSets.includes(set) && licenceUnknown(e),
        name: e.name ?? e.scene ?? '?', rings, bbox: bboxOf(rings), areaKm2, metric, blanket: isBlanket, density: densityOf(e, kind), viewer,
      });
    }
  }
  return { datasets: out, skipped, open: openSets, nonOpen };
}

// ---- content footprints (--fetch-footprints) --------------------------------------------------------------------------

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a, b) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
};
const withT = (T, tile) => (Array.isArray(tile?.transform) && tile.transform.length === 16 ? mul(T, tile.transform) : T);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ground outlines of the top-most tiles that hold content (one convex ring a tile), walking external tilesets. */
async function contentFootprint(url) {
  let requests = 0;
  const get = async (u) => {
    if (++requests > FETCH.maxRequests) throw new Error('request budget');
    if (SECRET_URL.test(u)) throw new Error('a key in an external tileset URL');
    await sleep(FETCH.gapMs);
    const r = await fetch(u, { signal: AbortSignal.timeout(FETCH.timeoutMs), headers: { 'user-agent': 'city-coverage-stats/1.0 (docs statistics)' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const ts = await get(url);
  if (!ts?.root) throw new Error('not a tileset');
  let level = [{ tile: ts.root, T: withT(IDENTITY, ts.root), base: url }];
  const rings = [];
  const outline = (it) => {
    const bv = it.tile.content?.boundingVolume ?? it.tile.boundingVolume;
    const pts = groundPoints(bv, it.T);
    if (!pts?.length) throw new Error('a tile not on the globe');
    const h = convexHull(pts);
    rings.push([...h, h[0]].map(([x, y]) => [r4(x), r4(y)]));
  };
  for (let depth = 0; depth < 16 && level.length; depth++) {
    const next = [];
    const external = [];
    for (const it of level) {
      const t = it.tile;
      const c = t.content?.uri ?? t.content?.url ?? t.contents?.[0]?.uri ?? null;
      if (c && !/\.json(\?|$)/i.test(c)) { outline(it); continue; }
      if (t.implicitTiling) { outline(it); continue; }
      if (c) { external.push({ it, u: new URL(c, it.base).href }); continue; }
      for (const ch of t.children ?? []) next.push({ tile: ch, T: withT(it.T, ch), base: it.base });
    }
    // external tilesets: followed while the budget lasts for all of this level, else each one outlined by its own tile
    if (requests + external.length <= FETCH.maxRequests) {
      for (const { it, u } of external) {
        const sub = await get(u);
        if (sub?.root) next.push({ tile: sub.root, T: withT(it.T, sub.root), base: u });
      }
    } else for (const { it } of external) outline(it);
    if (rings.length + next.length > FETCH.maxTiles) throw new Error(`over ${FETCH.maxTiles} tiles`);
    level = next;
  }
  if (level.length) throw new Error('no content in 16 levels');
  if (!rings.length) throw new Error('no content');
  return { rings, tiles: rings.length, requests };
}

function readCache() {
  return fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : { items: {} };
}

async function fetchFootprints(candidates, retry) {
  const cache = readCache();
  const todo = candidates.filter((d) => !cache.items[d.key] || (retry && cache.items[d.key].failed));
  console.log(`content footprints: ${candidates.length} candidates, ${todo.length} to fetch`);
  let next = 0, ok = 0, failed = 0;
  await Promise.all(Array.from({ length: FETCH.workers }, async () => {
    while (next < todo.length) {
      const d = todo[next++];
      try {
        const r = await contentFootprint(d.url);
        cache.items[d.key] = { tiles: r.tiles, requests: r.requests, rings: r.rings };
        ok++;
      } catch (err) {
        cache.items[d.key] = { failed: String(err?.message ?? err).slice(0, 80) };
        failed++;
      }
      if ((ok + failed) % 25 === 0) console.log(`  ${ok + failed}/${todo.length} (${failed} failed)`);
    }
  }));
  cache.rule = `top-most tiles holding content (external tilesets followed), at most ${FETCH.maxRequests} requests and ${FETCH.maxTiles} tiles a dataset; one ring a tile, the ground outline of its (content) bounding volume`;
  cache.builtAt = new Date().toISOString();
  const keys = Object.keys(cache.items).sort();
  const body = keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(cache.items[k])}`).join(',\n');
  fs.writeFileSync(CACHE, `{"rule":${JSON.stringify(cache.rule)},"builtAt":${JSON.stringify(cache.builtAt)},"items":{\n${body}\n}}\n`);
  console.log(`content footprints: ${ok} read, ${failed} failed -> ${path.relative(ROOT, CACHE)}`);
}

/** Datasets whose cached content footprint is smaller than the baked outline use it. */
function applyCache(datasets) {
  const cache = readCache();
  let used = 0, larger = 0, failed = 0;
  for (const d of datasets) {
    const c = cache.items[d.key];
    if (!c) continue;
    if (c.failed) { failed++; continue; }
    const a = c.rings.reduce((s, r) => s + ringsAreaKm2([r]), 0); // a sum over the tiles: an upper bound of the union
    if (a < d.areaKm2 * 0.98) { d.rings = c.rings; d.bbox = bboxOf(c.rings); d.metric = 'content'; d.ringBoxes = c.rings.map((r) => bboxOf([r])); used++; } else larger++;
  }
  return { used, larger, failed };
}

// ---- coverage ---------------------------------------------------------------------------------------------------------

function samples(c, R, urban, n) {
  const kx = 111.32 * Math.cos(c.lat * D2R), ky = 111.32;
  const step = Math.sqrt((Math.PI * R * R) / n); // km
  const pts = [];
  for (let y = -R + step / 2; y < R; y += step) for (let x = -R + step / 2; x < R; x += step) {
    if (x * x + y * y > R * R) continue;
    const lon = c.lon + x / kx, lat = c.lat + y / ky;
    if (urban && !inRing(lon, lat, urban)) continue;
    pts.push([lon, lat]);
  }
  return { pts, cellKm2: step * step };
}

function footprints(c) {
  let metro = samples(c, c.radiusKm, c.urban, SAMPLES.metro), src = c.urban ? 'urban' : 'circle';
  if (c.urban && metro.pts.length < 20) { metro = samples(c, c.radiusKm, null, SAMPLES.metro); src = 'circle'; }
  const ck = centreKm(c.radiusKm);
  const centre = samples(c, ck, null, SAMPLES.centre);
  const R = c.radiusKm, kx = 111.32 * Math.cos(c.lat * D2R);
  return {
    src, centreKm: Math.round(ck * 10) / 10, metro, centre,
    box: [c.lon - R / kx, c.lat - R / 111.32, c.lon + R / kx, c.lat + R / 111.32],
    insideMetro: (x, y) => distKm(c.lon, c.lat, x, y) <= R && (src === 'circle' || inRing(x, y, c.urban)),
    insideCentre: (x, y) => distKm(c.lon, c.lat, x, y) <= ck,
  };
}

function hits(d, pts, arrays) {
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (x < d.bbox[0] || x > d.bbox[2] || y < d.bbox[1] || y > d.bbox[3]) continue;
    let hit = false;
    for (let k = 0; k < d.rings.length; k++) {
      const b = d.ringBoxes?.[k];
      if (b && (x < b[0] || x > b[2] || y < b[1] || y > b[3])) continue;
      if (inRing(x, y, d.rings[k])) { hit = true; break; }
    }
    if (hit) { n++; for (const a of arrays) a[i] = 1; }
  }
  return pts.length ? n / pts.length : 0;
}

/** A dataset smaller than a sample cell still touches a footprint when a vertex or its centre lies inside. */
function touches(d, n, inside) {
  if (n > 0) return true;
  for (const r of d.rings) for (const [x, y] of r) if (inside(x, y)) return true;
  return inside((d.bbox[0] + d.bbox[2]) / 2, (d.bbox[1] + d.bbox[3]) / 2);
}

const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Per kind: [metro, centre] or [metro, centre, metroNoBlankets, centreNoBlankets] (the last two only when a blanket
 * touches), each [fraction all, fraction open, datasets all, datasets open, fraction open or licence unknown].
 * Datasets: [index, fraction metro, fraction centre].
 */
function cover(c, datasets) {
  const fp = footprints(c);
  // all, open, all no blankets, open no blankets, open or licence unknown, the same no blankets
  const variants = (n) => Array.from({ length: 6 }, () => new Uint8Array(n));
  const H = { metro: {}, centre: {} };
  for (const kind of KINDS) { H.metro[kind] = variants(fp.metro.pts.length); H.centre[kind] = variants(fp.centre.pts.length); }
  const list = Object.fromEntries(KINDS.map((k) => [k, []]));
  for (const d of datasets) {
    if (!overlap(d.bbox, fp.box)) continue;
    const known = d.open || d.unknown;
    const pick = (arr) => arr.filter((_, i) => i === 0 || (i === 1 && d.open) || (i === 2 && !d.blanket) || (i === 3 && d.open && !d.blanket)
      || (i === 4 && known) || (i === 5 && known && !d.blanket));
    const fM = hits(d, fp.metro.pts, pick(H.metro[d.kind]));
    const fC = hits(d, fp.centre.pts, pick(H.centre[d.kind]));
    const tM = touches(d, fM * fp.metro.pts.length, fp.insideMetro), tC = touches(d, fC * fp.centre.pts.length, fp.insideCentre);
    if (!tM && !tC) continue;
    list[d.kind].push({ d, fM, fC, tM, tC });
  }
  const frac = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const k = {}, ds = {};
  for (const kind of KINDS) {
    const l = list[kind];
    if (!l.length) continue;
    const nb = l.filter((x) => !x.d.blanket);
    const counts = (fpName, sub) => [sub.filter((x) => x[fpName === 'metro' ? 'tM' : 'tC']).length, sub.filter((x) => x.d.open && x[fpName === 'metro' ? 'tM' : 'tC']).length];
    const row = (fpName, i0, sub) => [r3(frac(H[fpName][kind][i0])), r3(frac(H[fpName][kind][i0 + 1])), ...counts(fpName, sub), r3(frac(H[fpName][kind][4 + i0 / 2]))];
    k[kind] = [row('metro', 0, l), row('centre', 0, l)];
    if (l.some((x) => x.d.blanket)) k[kind].push(row('metro', 2, nb), row('centre', 2, nb));
    // the largest datasets, blankets after the others so that hiding them leaves a list
    const best = (sub) => sub.sort((a, b) => Math.max(b.fM, b.fC) - Math.max(a.fM, a.fC) || a.d.name.localeCompare(b.d.name)).slice(0, TOP);
    const chosen = [...best(nb), ...best(l.filter((x) => x.d.blanket)).slice(0, 2)];
    ds[kind] = chosen.map((x) => { x.d.used = true; return [x.d, r3(x.fM), r3(x.fC)]; });
  }
  return { areaKm2: Math.round(fp.metro.pts.length * fp.metro.cellKm2), centreKm: fp.centreKm, src: fp.src, k, ds };
}

// ---- main -------------------------------------------------------------------------------------------------------------

if (args.fetch || args['ne-dir'] || args['gn-dir']) {
  const neDir = typeof args['ne-dir'] === 'string' ? args['ne-dir'] : await download(NE_BASE, NE_FILES, '.geojson');
  buildCities1m(neDir);
  const gnDir = typeof args['gn-dir'] === 'string' ? args['gn-dir'] : await download(GN_BASE, ['cities15000', 'countryInfo'], '').then((d) => {
    fs.renameSync(path.join(d, 'cities15000'), path.join(d, 'cities15000.zip'));
    fs.renameSync(path.join(d, 'countryInfo'), path.join(d, 'countryInfo.txt'));
    return d;
  });
  buildCitiesTop20(gnDir, neDir);
}
for (const f of Object.values(CITIES)) if (!fs.existsSync(f)) { console.error(`no ${path.relative(ROOT, f)}: run with --fetch first`); process.exit(1); }
const lists = Object.fromEntries(Object.entries(CITIES).map(([m, f]) => [m, JSON.parse(fs.readFileSync(f, 'utf8'))]));
const { datasets, skipped, open, nonOpen } = loadDatasets();
console.log(`${datasets.length} datasets from ${open.length + nonOpen.length} sets; skipped`, skipped);

if (args['fetch-footprints']) {
  // the datasets that reach into a listed city's metro footprint, plain 3D Tiles fetched as they are, 20 km² or more
  const cand = new Set();
  for (const { cities } of Object.values(lists)) for (const c of cities) {
    const R = c.radiusKm, kx = 111.32 * Math.cos(c.lat * D2R);
    const box = [c.lon - R / kx, c.lat - R / 111.32, c.lon + R / kx, c.lat + R / 111.32];
    for (const d of datasets) if (overlap(d.bbox, box)) cand.add(d);
  }
  const fetchable = [...cand].filter((d) => (d.open || d.unknown) && d.format === '3dtiles' && !d.share && !SECRET_URL.test(d.url) && /^https:\/\//.test(d.url) && d.areaKm2 >= FETCH.minKm2);
  if (args['fetch-footprints'] === 'list') {
    for (const d of fetchable.sort((a, b) => b.areaKm2 - a.areaKm2)) console.log(`${String(Math.round(d.areaKm2)).padStart(7)} km²  ${d.set}  ${d.name}`);
    console.log(`${fetchable.length} datasets would be read`);
    process.exit(0);
  }
  await fetchFootprints(fetchable, args['fetch-footprints'] === 'retry');
}
const applied = applyCache(datasets);
console.log(`content footprints used for ${applied.used} datasets (${applied.larger} not smaller than the baked outline, ${applied.failed} failed: baked kept)`);

const VIEWER_PREFIX = 'https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=';
const SERVER = 'https://3dtiled.iconem.com';
for (const d of datasets) d.used = false;
const results = {};
for (const [mode, { cities }] of Object.entries(lists)) {
  const t0 = Date.now();
  results[mode] = cities.map((c) => ({ c, r: cover(c, datasets) }));
  console.log(`${mode}: ${cities.length} cities in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
// one dataset table for both modes (loaded by the page when a row opens): only the datasets some city lists
const used = datasets.filter((d) => d.used);
const index = new Map(used.map((d, i) => [d, i]));
const metricCount = (m) => datasets.filter((d) => d.metric === m).length;
// a viewer link is VIEWER_PREFIX + encodeURIComponent(the tile server URL): kept decoded, the server's origin as `~`
const link = (v) => {
  if (!v?.startsWith(VIEWER_PREFIX)) return null;
  const u = decodeURIComponent(v.slice(VIEWER_PREFIX.length));
  if (encodeURIComponent(u) !== v.slice(VIEWER_PREFIX.length)) return null;
  return u.startsWith(SERVER) ? `~${u.slice(SERVER.length)}` : u;
};
const dsDoc = {
  generatedAt: new Date().toISOString(),
  viewerPrefix: VIEWER_PREFIX, server: SERVER,
  // [name, set, kind index, flags (1 open, 2 blanket, 4 licence unknown), footprint metric (c content tiles, b baked outline, s sphere), density or GSD, viewer load URL (~ = server)]
  list: used.map((d) => [d.name, d.set, KINDS.indexOf(d.kind), (d.open ? 1 : 0) | (d.blanket ? 2 : 0) | (d.unknown ? 4 : 0), d.metric[0], d.density, link(d.viewer)]),
};
const dsOut = path.join(ROOT, 'apps/docs/public/data/city-coverage-datasets.json');
fs.writeFileSync(dsOut, JSON.stringify(dsDoc).replace(/\],\["/g, '],\n["') + '\n');
console.log(`${used.length} datasets listed -> ${path.relative(ROOT, dsOut)} (${Math.round(fs.statSync(dsOut).size / 1024)} KB)`);

for (const [mode, { source }] of Object.entries(lists)) {
  const rows = results[mode];
  const countries = [...new Map(rows.map(({ c }) => [c.country, [c.country, c.iso3, c.continent ?? 'Other']])).values()].sort((a, b) => a[0].localeCompare(b[0]));
  const ci = new Map(countries.map((c, i) => [c[0], i]));
  const doc = {
    generatedAt: new Date().toISOString(),
    mode,
    citySource: source,
    minPop: mode === '1m' ? MIN_POP : undefined,
    topPerCountry: mode === 'top20' ? TOP_N : undefined,
    kinds: KINDS,
    rules: {
      metro: 'the Natural Earth 1:50m urban area holding the city (or within 5 km of it), cut to a circle of radius clamp(10 km × √(population in millions), 2, 40) km; the circle alone where there is no urban area',
      centre: 'a circle of radius min(5 km, metro radius / 2) around the city point',
      blanket: `point clouds of ${setLists().blanket.join(' and ')}, those flagged regional (programme lidar of a town, county or region), of ${BLANKET_KM2.toLocaleString('en-US')} km² or more, or of a national programme by name (IGN LiDAR HD, AHN, PNOA LiDAR, CLSS, swissSURFACE3D, …)`,
    },
    datasets: {
      total: datasets.length,
      byKind: Object.fromEntries(KINDS.map((k) => [k, datasets.filter((d) => d.kind === k).length])),
      blankets: datasets.filter((d) => d.blanket).length,
      metric: { content: metricCount('content'), baked: metricCount('baked'), sphere: metricCount('sphere') },
      openSets: open, nonOpenSets: nonOpen, licenceUnknown: datasets.filter((d) => d.unknown).length,
    },
    // [name, ISO3, continent]
    countries,
    // [id, name, country index, population, capital (1/0), lon, lat, metro radius km, centre radius km, metro area km², metro footprint (u urban area, c circle), k, ds]
    // k: per kind, [metro, centre] (+ [metro, centre] without blankets when a blanket touches), each [fraction all, fraction open, datasets all, datasets open, fraction open or licence unknown]
    // ds: per kind, [dataset index, fraction of the metro, fraction of the centre]
    cities: rows.map(({ c, r }) => {
      const ds = Object.fromEntries(Object.entries(r.ds).map(([kind, l]) => [kind, l.map(([d, fM, fC]) => [index.get(d), fM, fC])]));
      return [c.id, c.name, ci.get(c.country), c.pop, c.capital ? 1 : 0, c.lon, c.lat, c.radiusKm, r.centreKm, r.areaKm2, r.src[0], r.k, ds];
    }),
  };
  const out = OUT(mode);
  fs.writeFileSync(out, JSON.stringify(doc).replace(/\],\[(\d)/g, '],\n[$1') + '\n');
  console.log(`${mode}: -> ${path.relative(ROOT, out)} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
  for (const fpi of [0, 1]) {
    const at = (r, kind, t) => { const v = r.k[kind]; if (!v) return false; const x = v[fpi + (v.length > 2 ? 2 : 0)]; return x[0] >= t; };
    const rs = rows.map(({ r }) => r);
    console.log(`  ${fpi ? 'centre' : 'metro '}  ` + KINDS.map((kind) => `${kind} ${rs.filter((r) => at(r, kind, 0.5)).length}`).join(' · ') + `  (>= 50 %, blankets hidden)  any ${rs.filter((r) => KINDS.some((k) => at(r, k, 0.5))).length}`);
  }
}
