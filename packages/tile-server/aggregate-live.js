/**
 * aggregate-live.js — MosaicJSON/STAC-style **meta-tileset** endpoint: point it at N tileset URLs and
 * it serves ONE 3D Tiles tileset whose children external-reference each of them, with per-child
 * bounding volumes derived from each child's own root (fetched once, cached). 3D Tiles supports this
 * natively (a tile's `content.uri` may be another tileset.json), so "all our datasets in a single
 * endpoint" is just: fetch each child root, compute an enclosing bounding sphere IN THE PARENT (ECEF /
 * identity) frame from the child's root boundingVolume × root transform, and emit an ADD-refine root.
 *
 * Children can be ANY 3D-Tiles-serving URL — including this server's own /stream, /convert, /bing or
 * /3dtiles-self-contained endpoints, so one meta-tileset can mix COPC + Potree + LCC + RAD + …, and a
 * LOCAL child can be globe-placed first via /stream's &lon=&lat= placement params (see stream-live).
 *
 *   GET /aggregate/tileset.json?urls=<u1>,<u2>,…     (each URL-encoded; commas separate)
 *   GET /aggregate/tileset.json?url=<u1>&url=<u2>…   (repeated form, equivalent)
 *   …&nest=auto|mercator|geodetic|flat   &bv=sphere|region   &ttl=<seconds>
 *   …&cut=auto|<depth>|0  &cell=<key>       external tilesets every <depth> group levels (see the depth cut below)
 *   …&format=  &only=  &exclude=  &hide=<id>  &latest=1  &from=YYYY[-MM]  &to=YYYY[-MM]
 *   …&lean=1|normals  &transform=meshopt|…   passed on to the children this server streams (childOutput below)
 *
 *   GET /aggregate/tileset.json?vpc=<url of a .vpc>  a PDAL/QGIS virtual point cloud as the set: its COPC
 *                                                    items, placed from their own extents (vpc-live.js)
 *
 * Child fetch failures don't kill the aggregate: failed children are skipped and listed in
 * `asset.extras.failed` (with the error), so a mosaic of 40 datasets survives one dead host.
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { generator } from '../core/generator.js';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { datasetGroundSamples, offsetFromSamples, sceneOffsetFromSamples } from '../core/dataset-ground.js';
import { sampleTerrain, TERRAINS } from '../core/terrain.js';
import { llhToEcef, ecefToLlh, placementParam, httpStatusOf, geRuleParam } from '../core/index.js';
import { vpcSet, sniffParam, planOverview, overviewParam, leafErrorParam } from './vpc-live.js';
import { PROXY_TILESET_PATH, proxyDirectPath, needsUpstreamHelp } from './proxy-live.js';
import { shareAvailable, vendorShareUrlFor } from './vendor-share-live.js';
import { repairTileset, isBlocking, EARTH_RADIUS, UNDERGROUND_RADIUS, LOCAL_FRAME_RADIUS } from './tileset-health.js';
import { localSourcesAllowed } from '../core/source-fetch.js';
import { placementOf, placementTransform } from './aggregate-placement.js';
import { NAME_PARAM, nameParam, readableNameFromUrl, sourceName, stampName, withNameParam } from './tileset-name.js';
import { outputQuery } from './tile-output.js';
import { extentKm, sizeTest, sizeRuleOfQuery, SPLIT_KM } from './aggregate-size.js';
import { licenceTest } from './aggregate-licence.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

/**
 * Time-bounded memo. Deliberately NOT core's `memoizeAsync`, whose cache is permanent: that is right
 * for an adapter's per-source ctx (the source file is immutable for the life of the process) and
 * wrong here, because every child of an aggregate is a REMOTE tileset that can be re-tiled or
 * re-published underneath us. A day-scale TTL is the useful middle: assembling 500 children costs 500
 * round-trips, so it must not happen per request, but a mosaic that can never notice a child moved is
 * a stale-data bug waiting to happen. Failures get a much shorter TTL so one dead host doesn't pin a
 * degraded mosaic for a whole day.
 */
const DEFAULT_TTL_MS = 24 * 3600 * 1000;
const FAILURE_TTL_MS = 60 * 1000;

// Where persisted caches live: next to the local manifests, git-ignored (the keys are share-link
// URLs, i.e. credentials). Override with AGGREGATE_CACHE_DIR.
const CACHE_DIR = process.env.AGGREGATE_CACHE_DIR || fileURLToPath(new URL('../../.local/aggregate-cache/', import.meta.url));

/**
 * In-memory TTL cache, optionally mirrored to disk (`persist`: a file name under CACHE_DIR).
 *
 * A persisted cache survives restarts and deploys: the child roots of a 700-dataset mosaic no longer
 * have to be re-fetched from the share-link API before the first client sees a tree (60+ s cold on
 * prod, and the "server stalls on the open mosaic" family of reports). An entry older than its TTL is
 * still served when it comes from disk — stale-while-revalidate: the builder runs in the background
 * and replaces it, so the mosaic is instant and a day old at worst, never blocked. Failures are never
 * persisted. Writes are debounced; a corrupt or missing file is an empty cache.
 *
 * Entries measured on a point cloud this server places itself carry PLACEMENT_VERSION, and one of another version is
 * dropped when the file is read: bump it when the same source lands somewhere else. The other entries (a tileset read
 * as it is published) are kept, so a mosaic of hundreds of them is not read again.
 */
// 2: heights in the vertical unit the source advertises; a COPC's geoid correction
// 3: that unit for a 3MX or OSGB whose CRS is a code too (`EPSG:2263+6360`), and any EPSG code placed
const PLACEMENT_VERSION = 3;
const isPlacedHere = (key) => /[?&]format=(copc|ept|potree|vpc|threemx|osgb)\b/.test(key);
function ttlCache(builder, { persist = null, normalize = null } = {}) {
  const cache = new Map();                       // key → { at, ttl, value | error, fromDisk? }
  const file = persist ? path.join(CACHE_DIR, persist) : null;
  let loaded = !persist, saveTimer = null;
  const load = async () => {
    if (loaded) return; loaded = true;
    try {
      const entries = JSON.parse(await readFile(file, 'utf8'));
      for (const [k, e] of Object.entries(entries)) { const key = normalize ? normalize(k) : k; if (e && e.value !== undefined && !(isPlacedHere(key) && e.placement !== PLACEMENT_VERSION) && !cache.has(key)) cache.set(key, { at: e.at, ttl: e.ttl, value: e.value, fromDisk: true }); }
      console.log(`[aggregate] ${persist}: ${Object.keys(entries).length} entries from disk`);
    } catch { /* no cache yet */ }
  };
  const save = () => {
    if (!file || saveTimer) return;
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      const entries = {};
      for (const [key, e] of cache) if (e.value !== undefined && !e.error) entries[key] = { at: e.at, ttl: e.ttl, value: e.value, ...(isPlacedHere(key) ? { placement: PLACEMENT_VERSION } : {}) };
      try { await mkdir(CACHE_DIR, { recursive: true }); await writeFile(file, JSON.stringify(entries)); }
      catch (err) { console.warn(`[aggregate] could not write ${file}: ${err.message}`); }
    }, 2000);
  };
  const refreshing = new Set();
  const inflight = new Map();                    // key → the build under way: a second caller joins it
  const build = (key, ttlMs) => {
    if (!(ttlMs > 0)) return run(key, ttlMs);
    let p = inflight.get(key);
    if (!p) { p = run(key, ttlMs).finally(() => inflight.delete(key)); inflight.set(key, p); }
    return p;
  };
  const run = async (key, ttlMs) => {
    try {
      const value = await builder(key);
      if (ttlMs > 0) { cache.set(key, { at: Date.now(), ttl: ttlMs, value }); save(); }
      return value;
    } catch (error) {
      if (ttlMs > 0) cache.set(key, { at: Date.now(), ttl: Math.min(ttlMs, FAILURE_TTL_MS), error });
      throw error;
    }
  };
  const get = async (key, ttlMs = DEFAULT_TTL_MS) => {
    await load();
    // ttl=0 must bypass the cache in BOTH directions. Skipping only the write would still serve a
    // previously-cached mosaic, which defeats the one thing `&ttl=0` exists for: forcing a re-read
    // while a dataset is being re-tiled underneath you.
    const hit = ttlMs > 0 ? cache.get(key) : undefined;
    if (hit && Date.now() - hit.at < hit.ttl) {
      if (hit.error) throw hit.error;
      return hit.value;
    }
    if (hit && hit.fromDisk && !hit.error) {
      // stale from disk: serve it, refresh behind
      if (!refreshing.has(key)) { refreshing.add(key); build(key, ttlMs).catch(() => {}).finally(() => refreshing.delete(key)); }
      return hit.value;
    }
    return build(key, ttlMs);
  };
  get.isWarm = (key, ttlMs = DEFAULT_TTL_MS) => {
    const hit = ttlMs > 0 ? cache.get(key) : undefined;
    return !!hit && (Date.now() - hit.at < hit.ttl || (hit.fromDisk && !hit.error));
  };
  get.load = load;
  return get;
}

// ── enclosing sphere [cx,cy,cz,r] of a child root boundingVolume, in the child tileset frame ──
function sphereOfVolume(bv) {
  if (bv.sphere) return bv.sphere.slice(0, 4);
  if (bv.box) {
    const b = bv.box, c = [b[0], b[1], b[2]];
    const ax = b.slice(3, 6), ay = b.slice(6, 9), az = b.slice(9, 12);
    let r = 0;                                    // max corner distance over the 4 sign-distinct corners
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
      r = Math.max(r, Math.hypot(sx*ax[0]+sy*ay[0]+az[0], sx*ax[1]+sy*ay[1]+az[1], sx*ax[2]+sy*ay[2]+az[2]));
    return [c[0], c[1], c[2], r];
  }
  if (bv.region) {                                // [W,S,E,N,minH,maxH] radians — sample a lon/lat/h grid
    const [w, s, e, n, h0, h1] = bv.region;
    const pts = [];
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) for (const h of [h0, h1])
      pts.push(llhToEcef((w + (e - w) * i / 2) * 180 / Math.PI, (s + (n - s) * j / 2) * 180 / Math.PI, h));
    const c = [0, 1, 2].map(k => pts.reduce((a, p) => a + p[k], 0) / pts.length);
    const r = Math.max(...pts.map(p => Math.hypot(p[0]-c[0], p[1]-c[1], p[2]-c[2])));
    return [c[0], c[1], c[2], r * 1.05];          // 5% slack for surface bulge between samples
  }
  throw new Error('unsupported boundingVolume (need box, sphere, or region)');
}

// Transform a child-frame sphere by the child's root transform (column-major 4×4) → parent frame.
// Region volumes are ALREADY in ECEF per spec — the root transform does not apply to them.
/** A 3D Tiles box under `transform`, in the parent frame: the centre moved, the half-axes turned (exact for any affine map). */
export function boxToParent(box, transform) {
  if (!transform) return box.slice();
  const t = transform, p = (x, y, z, w) => [0, 1, 2].map((k) => t[k] * x + t[4 + k] * y + t[8 + k] * z + w * t[12 + k]);
  return [...p(box[0], box[1], box[2], 1), ...p(box[3], box[4], box[5], 0), ...p(box[6], box[7], box[8], 0), ...p(box[9], box[10], box[11], 0)];
}

function sphereToParent(sphere, transform, isRegion) {
  if (!transform || isRegion) return sphere;
  const t = transform, [x, y, z, r] = sphere;
  const cx = t[0]*x + t[4]*y + t[8]*z + t[12];
  const cy = t[1]*x + t[5]*y + t[9]*z + t[13];
  const cz = t[2]*x + t[6]*y + t[10]*z + t[14];
  const scale = Math.max(Math.hypot(t[0],t[1],t[2]), Math.hypot(t[4],t[5],t[6]), Math.hypot(t[8],t[9],t[10]));
  return [cx, cy, cz, r * scale];
}

/**
 * The child-root cache key, and the URL the probe fetches: the child URL without `cache=` or
 * `prefetch=`. The root a
 * mosaic places is the same whether the client later streams the hierarchy lazily or eagerly, and
 * probing with cache=hierarchy would make /stream drain a child's WHOLE hierarchy before answering
 * (measured cold on Iconem share links: 183 s for one cloud, over 300 s for the next) just to read
 * one bounding volume. Without `cache=`, /stream is lazy.
 */
function infoKey(url) {
  if (!/\/stream\/tileset\.json\?/.test(url)) return url;
  return url.replace(/&(cache|prefetch|name)=[^&]*/g, '').replace(/\?(cache|prefetch|name)=[^&]*&?/, '?');
}

/**
 * The entries a set takes from one set it includes: all of them, or those its licence rule keeps (`licence`: `open`
 * leaves out the open sets' entries of unknown licence, `licence-unknown` keeps only them; see aggregate-licence.js).
 * A set with `regional: false` also leaves out the entries flagged `regional` (national or state-wide lidar, or a coarse
 * region-wide survey, inside the open and non-open sets, see DEMO_SETS below).
 */
const includedEntries = (v, sets, name) => {
  let entries = sets[name]?.entries ?? [];
  if (v.regional === false) entries = entries.filter((e) => !e.regional);
  return v.licence ? entries.filter(licenceTest(v.licence)) : entries;
};

/**
 * Every entry a set holds: its own, then those of the sets it includes (by its licence rule), kept by the set's size
 * rule (`size`, the size-split sets: see aggregate-size.js). An entry without baked bounds has an unknown size.
 */
function setMembers(v, sets, { noUpgrade = false, direct = false } = {}) {
  let all = [...v.entries, ...(v.include || []).flatMap((i) => includedEntries(v, sets, i))];
  if (noUpgrade) all = all.filter((e) => !e.upgrade);
  if (direct) all = all.filter((e) => readableDirect(e, direct));
  if (!v.size) return all;
  const keep = sizeTest(v.size);
  return all.filter((e) => keep(e.bounds ? extentKm(e.bounds) : null));
}

/** An entry without its baked ground outlines and heights: what lists of sets send (the outlines are for coverage maps, read from the manifest). */
const withoutFootprint = (e) => (e?.bounds?.footprint || e?.bounds?.footprints || e?.bounds?.heights ? { ...e, bounds: (({ footprint, footprints, heights, ...b }) => b)(e.bounds) } : e);

/**
 * A set's counts as /aggregate/demo.json lists them, from its manifest (included sets too): `formats`, its
 * entries by source format, and `externalTilesets`, `datasets` (one per entry) and `groups`, the cut groups of
 * the root tileset.json, 0 below the automatic cut's threshold, else null: known once the tree is built
 * (tileset.json and index.json then say).
 */
function setCounts(v, sets, opts) {
  const all = setMembers(v, sets, opts);
  const formats = {};
  for (const e of all) { const f = e.format || '3dtiles'; formats[f] = (formats[f] ?? 0) + 1; }
  return { formats: Object.fromEntries(Object.entries(formats).sort(([a], [b]) => a.localeCompare(b))),
    externalTilesets: { datasets: all.length, groups: all.length < CUT_AUTO_MIN ? 0 : null } };
}

/**
 * The ground extent of a root bounding volume, or null for a sphere (a sphere says nothing about the ground, and no circle
 * is made up for it) and for a box in a local frame:
 *   • `footprint`: a closed ring of [lon, lat] degrees, counter-clockwise (RFC 7946). A region gives its rectangle; a box
 *     its 4 ground corners: the face across its most vertical axis (against the local up at its centre) at the bottom,
 *     corners through the root transform to ECEF, then to geodetic.
 *   • `heights`: [min, max] ellipsoidal metres: a region's own; for a box, over a 5 × 5 grid of every face, so the rise
 *     of a wide flat box's corners above the curved ground (about 14 km for 600 km across) is counted.
 *   • `region`: [w, s, e, n, minH, maxH] radians enclosing the volume, from the same samples (padded 2 % for the bow of
 *     straight edges between samples): what a mosaic's groups are built from in place of the leaf's sphere.
 */
export function groundOfVolume(bv, transform) {
  const round = (ring) => ring.map(([lon, lat]) => [+lon.toFixed(6), +lat.toFixed(6)]);
  const ccw = (ring) => {
    let a = 0;
    for (let i = 0; i < ring.length; i++) { const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length]; a += x0 * y1 - x1 * y0; }
    return a < 0 ? ring.slice().reverse() : ring;
  };
  const close = (ring) => [...ring, ring[0]];
  if (bv?.region?.length >= 6 || (bv?.region?.length >= 4 && !bv.box)) {
    const [w, s, e, n, h0 = 0, h1 = 0] = bv.region;
    if (![w, s, e, n, h0, h1].every(Number.isFinite)) return null;
    const D = 180 / Math.PI;
    return { footprint: close(round([[w * D, s * D], [e * D, s * D], [e * D, n * D], [w * D, n * D]])), heights: [+h0.toFixed(1), +h1.toFixed(1)], region: [w, s, e, n, h0, h1] };
  }
  if (bv?.box?.length !== 12) return null;
  const b = bv.box, T = Array.isArray(transform) && transform.length === 16 ? transform : null;
  const toEcef = (p) => (T ? [0, 1, 2].map((k) => T[k] * p[0] + T[4 + k] * p[1] + T[8 + k] * p[2] + T[12 + k]) : p);
  const at = (u, v, w) => toEcef([0, 1, 2].map((k) => b[k] + u * b[3 + k] + v * b[6 + k] + w * b[9 + k]));
  const c = at(0, 0, 0);
  if (Math.hypot(...c) < 1e6) return null;                // a local frame: not on the globe
  // the most vertical of the three half-axes, in ECEF, against the geodetic up at the centre
  const [clon, clat] = ecefToLlh(...c);
  const lo = clon * Math.PI / 180, la = clat * Math.PI / 180;
  const up = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const axis = (i) => { const o = at(0, 0, 0), p = at(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0); return [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; };
  const dots = [0, 1, 2].map((i) => { const a = axis(i), n = Math.hypot(...a) || 1; return (a[0] * up[0] + a[1] * up[1] + a[2] * up[2]) / n; });
  const vi = dots.map(Math.abs).indexOf(Math.max(...dots.map(Math.abs)));
  const down = dots[vi] > 0 ? -1 : 1;                     // the bottom face along that axis
  const [i1, i2] = [0, 1, 2].filter((i) => i !== vi);
  const uvw = (s1, s2, s3) => { const q = [0, 0, 0]; q[i1] = s1; q[i2] = s2; q[vi] = s3; return at(...q); };
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s1, s2]) => ecefToLlh(...uvw(s1, s2, down)));
  if (!corners.every((p) => p.every(Number.isFinite))) return null;
  // heights and the enclosing region over a grid of every face
  let h0 = Infinity, h1 = -Infinity, w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  const G = [-1, -0.5, 0, 0.5, 1];
  for (let f = 0; f < 3; f++) for (const side of [-1, 1]) for (const g1 of G) for (const g2 of G) {
    const q = [0, 0, 0]; const [a1, a2] = [0, 1, 2].filter((i) => i !== f);
    q[f] = side; q[a1] = g1; q[a2] = g2;
    const [lon, lat, h] = ecefToLlh(...at(...q));
    h0 = Math.min(h0, h); h1 = Math.max(h1, h);
    w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
  }
  const R = Math.PI / 180;
  // across the antimeridian: no region (the leaf's sphere is used), the footprint still drawn
  const region = e - w > 180 ? null : (() => {
    const pw = (e - w) * 0.02 + 1e-6, ps = (n - s) * 0.02 + 1e-6;
    return [(w - pw) * R, Math.max(-90, s - ps) * R, (e + pw) * R, Math.min(90, n + ps) * R, h0, h1];
  })();
  return { footprint: close(round(ccw(corners.map(([lon, lat]) => [lon, lat])))), heights: [+h0.toFixed(1), +h1.toFixed(1)], region };
}

/** The footprint ring alone (older callers): see groundOfVolume. */
export const footprintOfVolume = (bv, transform) => groundOfVolume(bv, transform)?.footprint ?? null;

/** A baked or probed `bounds` → its tight region (radians), when it carries a footprint and heights: groups are built from it. */
function regionOfBounds(bounds) {
  const ring = bounds?.footprint, hs = bounds?.heights;
  if (!Array.isArray(ring) || ring.length < 4 || !Array.isArray(hs) || hs.length !== 2) return null;
  const lons = ring.map((p) => p[0]), lats = ring.map((p) => p[1]);
  let w = Math.min(...lons), e = Math.max(...lons), s = Math.min(...lats), n = Math.max(...lats);
  if (e - w > 180) return null;
  // the footprint is the ground corners: pad 2 % for the top face and the bow of edges (as groundOfVolume's region)
  const pw = (e - w) * 0.02 + 1e-6, ps = (n - s) * 0.02 + 1e-6;
  const R = Math.PI / 180;
  return [(w - pw) * R, Math.max(-90, s - ps) * R, (e + pw) * R, Math.min(90, n + ps) * R, hs[0], hs[1]];
}

// One child's meta entry: fetch its tileset.json (cached per URL, persisted to disk), derive sphere + GE.
const childInfo = ttlCache(async (url) => {
  // Only the root is read here, so ask our own /stream for just that (`depth=0`): a curved COPC
  // child otherwise builds and serialises its whole 15–25 k-tile tree, ~1 s of CPU each (8 s on
  // prod), 113 times for the flai set, on the event loop — the "server stalls on the open mosaic".
  const infoUrl = /\/stream\/tileset\.json\?/.test(url) && !/[?&]depth=/.test(url) ? `${url}&depth=0` : url;
  const r = await fetch(infoUrl);
  if (!r.ok) throw new Error(`fetch ${url} → ${r.status}`);
  const raw = await r.json();
  // The root's defects (tileset-health.js), repaired before the sphere and GE are read from it: a planet-sized root box
  // over sound children becomes the sphere around them, a MAX_VALUE GE a size. Only the levels this request returned
  // are looked at (one for /stream's depth=0). `repair` lists what was changed: the dataset is then handed out through
  // the repairing /proxy (childUrlFor), so the renderer reads the repaired tree too, not only the mosaic leaf. Only the
  // defects that stop finer tiles from loading count (isBlocking): Skyline's 1e30 roots stay direct.
  // `ge-cap` (16 × the radius, tileset-health.js) counts too: Skyline's 1e30 roots and the Ruhr meshes' 2 200 km GEs
  // made CesiumJS load them from anywhere on the planet, which starved the views around them (NRW).
  const { tileset: ts, repairs, unrepaired } = repairTileset(raw, { maxDepth: 2, capRadius: 'root' });
  const root = ts.root || {};
  // A Potree root (potree-live) is the octree's cube, as tall as the cloud is wide; `extras.tight.box`, in the same
  // frame, is the box the points fill: the sphere, outline and heights are measured on it (Mont-Dore's top: 2,993 m).
  const tight = root.extras?.tight?.box?.length === 12 && root.extras.tight.box.every(Number.isFinite) ? { box: root.extras.tight.box } : null;
  const placedVolume = tight ?? root.boundingVolume;
  const sphere = sphereToParent(sphereOfVolume(placedVolume || {}), root.transform, !!placedVolume?.region);
  // The reference tile's GE gates when the renderer LOADS the child tileset, so it has to mean "the
  // error of not showing this dataset at all" — which is its SIZE. Trusting the child's own tileset GE
  // alone breaks on real data: Iconem's Angkor site tilesets declare GE √3 ≈ 1.73 at both tileset and
  // root level for ~240 m sites, so the reference tile (and every group above it, which doubles from
  // there) only refined within ~100 m of the camera — the Angkor mosaic loaded nothing from any
  // sensible viewpoint. max() keeps well-formed tilesets as they were (GE ≥ radius already) and lifts
  // degenerate ones to their bounding radius; ≥ the child root's GE keeps refinement monotonic.
  const declared = [ts.geometricError, root.geometricError].filter(Number.isFinite);
  const geometricError = Math.max(sphere[3] || 0, ...declared, declared.length ? 0 : 1e6);
  const ground = groundOfVolume(placedVolume, root.transform);
  const codes = (list) => [...new Set(list.map((i) => i.code))];
  // the tight box in the leaf's frame: a native leaf's content box (NativeLeavesPlugin draws it with it, not the sphere)
  const contentBox = tight ? boxToParent(tight.box, root.transform).map((v) => +v.toFixed(4)) : null;
  return { sphere, geometricError, native: nativeSource(url, root), ...(contentBox ? { contentBox } : {}), ...(ground ? { footprint: ground.footprint, heights: ground.heights } : {}),
    ...(repairs.some(servedRepaired) ? { repair: codes(repairs.filter(servedRepaired)) } : {}), ...(unrepaired.length ? { defects: codes(unrepaired) } : {}) };
}, { persist: 'child-roots.json', normalize: infoKey });

// ── &native=1: leaves a renderer may load in their SOURCE format ─────────────────────────────────
//
// Every leaf stays a /stream 3D Tiles child — `content.uri` is untouched, so CesiumJS and every spec
// client render exactly what they did. With &native=1 a leaf whose /stream root reports its native
// frame (root.extras.native, see potree-live's nativeInfo) also carries the source itself:
//
//   content.extensions.ICONEM_content_source = { format, version, encoding, uri, transform }
//
// `transform` (column-major 4×4) maps the source's OWN coordinates — what 3DTRjs's PotreePlugin
// draws — to the leaf's frame: the child root transform (CRS georef, &crs=, &lon=&lat= placement)
// composed with translate(−origin). Listed in `extensionsUsed`, never `extensionsRequired`: a client
// that does not know it falls back to content.uri. Prior art: MAXAR_content_geojson.
const NATIVE_EXT = 'ICONEM_content_source';
function nativeSource(url, root) {
  const n = root.extras?.native;
  if (!n || !Array.isArray(n.origin)) return null;
  let src;
  try { src = new URL(url).searchParams.get('url'); } catch { return null; }
  if (!src) return null;
  const T = Array.isArray(root.transform) && root.transform.length === 16 ? root.transform : [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const [ox, oy, oz] = n.origin;
  const M = T.slice();
  for (let r = 0; r < 3; r++) M[12 + r] = T[12 + r] - (T[r] * ox + T[4 + r] * oy + T[8 + r] * oz);
  return { format: n.format, version: n.version, encoding: n.encoding, uri: src, transform: M };
}

// ── spatial auto-nesting ─────────────────────────────────────────────────────────────────────────
//
// A FLAT root is fine for a dozen datasets and wrong for 500: every child sits directly under the
// root, so as soon as the root refines, all 500 child `tileset.json`s are candidates. Nesting gives
// the renderer something to cull. The tree is built from nothing but each child's root bounding
// volume — centre and radius — which is all we can know without opening the datasets.
//
// Each dataset is placed at the DEEPEST level whose cell still comfortably contains it, so a 200 m
// scan lands deep (its own city cell) while a country-wide dataset stays shallow — a dataset is never
// forced into a cell smaller than itself. The trie is then path-compressed, so you get continent →
// country → city only where datasets actually diverge, not 20 levels of single-child nodes.
//
// Culling does the work at render time, but the GEOMETRIC ERROR is what stops the fetch: an internal
// node's GE is 2× its children's, so from a world view the SSE of a site-sized node is a fraction of
// a pixel and the renderer never traverses into it. Zoom to Paris and only the nodes whose bounding
// spheres intersect the frustum refine — so only Paris's tilesets are fetched.
//
// ── TWO SCHEMES, because "Morton order" and "web-mercator quadtree" are NOT the same thing ────────
//
// Morton (Z-order) is an ADDRESSING scheme — interleave the bits of a cell's x/y — and it says
// nothing about which projection those cells live in. Two different trees both use it:
//
//   mercator  Bing/OSM/slippy-map tiling. Level L is a 2^L × 2^L grid over the WEB-MERCATOR square,
//             latitude clamped at ±85.05°. A Bing quadkey is exactly the base-4 Morton code of the
//             cell. Cells are square on screen; their ground size shrinks with cos(lat).
//
//   geodetic  What 3D Tiles implicit tiling actually does, and therefore what Cesium walks. The
//             spec subdivides the ROOT BOUNDING VOLUME in its own coordinate space — for a `region`,
//             "`x`, `y`, `z` refer to `longitude`, `latitude`, `height`" and each child extent is a
//             plain arithmetic bisection of that range. So it is a GEODETIC quadtree (Cesium's
//             GeographicTilingScheme: 2×1 cells at level 0, lon/lat halved per level), with tiles
//             *within a level* ordered along the Morton Z-curve. No mercator anywhere.
//
// Both are offered because they answer different questions: `mercator` lines a mosaic's grouping up
// with the raster basemap and with /bing's own quadkeys, while `geodetic` lines it up with how a
// 3D Tiles client subdivides a region — so a group's cell is the cell an implicit tileset would have
// used. The grouping is a pure BVH either way, so neither is "wrong"; they just cut different seams.
const EARTH_CIRCUMFERENCE = 40075017;
const METERS_PER_DEG_LAT = 111320;
const MAX_NEST_LEVEL = 16;          // ~600 m cells at the equator; deeper separates nothing useful
const NEST_THRESHOLD = 8;           // below this, a flat root is simpler and just as cullable
const CELL_SLACK = 4;               // a cell must be ≥4× the dataset radius before we descend into it

/** Interleave x/y bits → Morton (Z-order) index, the ordering 3D Tiles uses within a level. */
function mortonIndex(x, y, level) {
  let m = 0;
  for (let i = 0; i < level; i++) m |= ((x >> i) & 1) << (2 * i) | ((y >> i) & 1) << (2 * i + 1);
  return m;
}

/** Path digits (base-4, coarsest first) from a level's x/y — identical maths to a Bing quadkey. */
function digitsFromXY(x, y, level, rootDigits = '') {
  let s = rootDigits;
  for (let i = level; i > 0; i--) {
    const mask = 1 << (i - 1);
    s += ((x & mask) ? 1 : 0) + ((y & mask) ? 2 : 0);
  }
  return s;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const SCHEMES = {
  // Web-mercator / Bing-quadkey grid: 2^L × 2^L over the mercator square.
  mercator: {
    cellMeters: (level, latDeg) => (EARTH_CIRCUMFERENCE * Math.max(0.05, Math.cos(latDeg * Math.PI / 180))) / 2 ** level,
    cellAt(lonDeg, latDeg, level) {
      const n = 2 ** level;
      const x = clamp(Math.floor(((lonDeg + 180) / 360) * n), 0, n - 1);
      const latRad = clamp(latDeg * Math.PI / 180, -1.4844, 1.4844);   // ±85.05°, the mercator cutoff
      const y = clamp(Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n), 0, n - 1);
      return { x, y, key: digitsFromXY(x, y, level), morton: mortonIndex(x, y, level) };
    },
  },
  // Geodetic quadtree: 2×1 root cells, lon/lat bisected per level — Cesium's GeographicTilingScheme
  // and the subdivision a 3D Tiles implicit `region` tileset performs.
  geodetic: {
    // Cells are 360/2^(L+1)° wide and 180/2^L° tall; the binding constraint is whichever is smaller
    // on the ground, which flips from lat-bound to lon-bound as you approach the poles.
    cellMeters: (level, latDeg) => Math.min(
      (360 / 2 ** (level + 1)) * METERS_PER_DEG_LAT * Math.max(0.05, Math.cos(latDeg * Math.PI / 180)),
      (180 / 2 ** level) * METERS_PER_DEG_LAT,
    ),
    cellAt(lonDeg, latDeg, level) {
      const nx = 2 ** (level + 1), ny = 2 ** level;                   // 2:1 at level 0
      const x = clamp(Math.floor(((lonDeg + 180) / 360) * nx), 0, nx - 1);
      const y = clamp(Math.floor(((latDeg + 90) / 180) * ny), 0, ny - 1);
      // The extra lon bit selects the root cell (W/E hemisphere); the remaining `level` lon bits and the
      // `level` lat bits bisect in lockstep. (Passing `x >> 1` here, as this once did, re-encoded the
      // hemisphere bit and dropped the finest lon bit: cells were twice as wide as their key said.)
      const key = digitsFromXY(x & ((1 << level) - 1), y, level, String(x >> level));
      return { x, y, key, morton: mortonIndex(x, y, level + 1) };
    },
  },
};

/**
 * Lon/lat bounds (degrees) of the cell a path key names — the inverse of `cellAt`. Path digits are
 * base 4, coarsest first: bit 0 = the x half, bit 1 = the y half (see digitsFromXY).
 */
function cellBounds(schemeName, key) {
  if (schemeName === 'geodetic') {
    if (!key) return { west: -180, south: -90, east: 180, north: 90 };
    let west = -180 + 180 * Number(key[0]), south = -90, w = 180, h = 180;
    for (const ch of key.slice(1)) {
      const d = Number(ch);
      w /= 2; h /= 2;
      if (d & 1) west += w;
      if (d & 2) south += h;                   // geodetic y grows northwards
    }
    return { west, south, east: west + w, north: south + h };
  }
  let x = 0, y = 0;
  for (const ch of key) { const d = Number(ch); x = x * 2 + (d & 1); y = y * 2 + ((d >> 1) & 1); }
  const n = 2 ** key.length;
  const lat = (row) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / n))) * 180) / Math.PI;
  return { west: (x / n) * 360 - 180, east: ((x + 1) / n) * 360 - 180, north: lat(y), south: lat(y + 1) };   // mercator y grows southwards
}

/** Deepest level whose cell still comfortably contains a sphere of this radius. */
function levelForRadius(scheme, radiusM, latDeg) {
  if (!(radiusM > 0)) return MAX_NEST_LEVEL;
  for (let L = MAX_NEST_LEVEL; L >= 0; L--) {
    if (scheme.cellMeters(L, latDeg) >= radiusM * CELL_SLACK) return L;
  }
  return 0;
}

/** Normalize the `nest` param into { enabled-decision, scheme name }. */
function parseNest(nest) {
  const v = String(nest ?? 'auto').toLowerCase();
  if (v === '0' || v === 'false' || v === 'flat' || v === 'none') return { mode: 'off' };
  if (v === 'auto' || v === '' ) return { mode: 'auto', scheme: 'mercator' };
  if (v === '1' || v === 'true' || v === 'mercator' || v === 'webmerc' || v === 'quadtree') return { mode: 'on', scheme: 'mercator' };
  if (v === 'geodetic' || v === 'morton' || v === 'implicit' || v === 'cesium') return { mode: 'on', scheme: 'geodetic' };
  return { mode: 'auto', scheme: 'mercator' };                        // unknown value → the default
}

/** Minimal sphere enclosing two spheres (same maths the flat root already used). */
function unionSphere(a, b) {
  if (!a) return b;
  if (!b) return a;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (d + b[3] <= a[3]) return a;
  if (d + a[3] <= b[3]) return b;
  const R = (d + a[3] + b[3]) / 2, k = (R - a[3]) / d;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, R];
}

/**
 * A `region` [west, south, east, north, minH, maxH] (radians, metres) enclosing an ECEF sphere.
 *
 * The angular half-extent is asin(r/|c|) — the cone a ball subtends from the Earth's centre — plus 1%
 * for the gap between geocentric and geodetic latitude (≤0.19°, at most a ~1% change of scale).
 * Longitude widens by 1/cos of the most poleward latitude the ball reaches; a ball that reaches a pole
 * or crosses the antimeridian gets the full longitude range, which is loose but never wrong.
 */
function sphereToRegion([x, y, z, r]) {
  const d = Math.hypot(x, y, z);
  const [lonDeg, latDeg, h] = ecefToLlh(x, y, z);
  const lon = lonDeg * Math.PI / 180, lat = latDeg * Math.PI / 180;
  const a = r >= d ? Math.PI : Math.asin(r / d) * 1.01;
  const south = Math.max(-Math.PI / 2, lat - a), north = Math.min(Math.PI / 2, lat + a);
  const polar = Math.max(Math.abs(south), Math.abs(north));
  const dLon = polar >= Math.PI / 2 - 1e-6 ? Math.PI * 2 : a / Math.cos(polar);
  let west = lon - dLon, east = lon + dLon;
  if (west < -Math.PI || east > Math.PI) { west = -Math.PI; east = Math.PI; }
  return [west, south, east, north, h - r, h + r];
}

/**
 * An oriented `box` around a set of spheres, aligned with the local east/north/up frame at their
 * union's centre: the tightest simple box for datasets spread over the ground (flat and wide), where
 * a sphere is mostly empty sky and rock. Null when there is no meaningful "up" (a centre near the
 * Earth's core, i.e. a continent-spanning group), in which case the caller keeps a sphere.
 */
function boxAround(spheres, centreSphere) {
  const [cx, cy, cz] = centreSphere;
  if (Math.hypot(cx, cy, cz) < 1e6) return null;
  const [lon, lat] = ecefToLlh(cx, cy, cz);
  const lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
  const E = [-Math.sin(lo), Math.cos(lo), 0];
  const N = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const U = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [x, y, z, r] of spheres) {
    const d = [x - cx, y - cy, z - cz];
    [E, N, U].forEach((ax, i) => {
      const t = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
      min[i] = Math.min(min[i], t - r);
      max[i] = Math.max(max[i], t + r);
    });
  }
  const mid = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
  const half = [0, 1, 2].map((i) => Math.max((max[i] - min[i]) / 2, 1e-3));
  const c = [0, 1, 2].map((k) => [cx, cy, cz][k] + mid[0] * E[k] + mid[1] * N[k] + mid[2] * U[k]);
  return [...c, ...E.map((v) => v * half[0]), ...N.map((v) => v * half[1]), ...U.map((v) => v * half[2])];
}

/**
 * The volumes `&bv=` can emit for groups; `cell` is the default — the group IS its quadtree cell.
 * Leaves always keep their own root's sphere, and each dataset keeps its own volumes below that.
 */
const BV_MODES = ['cell', 'sphere', 'region', 'box'];
const DEFAULT_BV = 'cell';

/**
 * &snap=<terrain> — put each dataset on the ground. The offset comes from the dataset's own top geometry
 * (core/dataset-ground.js: 8×8 bins, each read from below and from above; the median over the bins where the two
 * agree, open ground) against open terrain (core/terrain.js), and is applied as the leaf tile's `transform`: a
 * translation along the local up, which chains into the external tileset below it. The leaf's bounding sphere stays
 * as it is — it is expressed in the leaf's own (translated) frame. Cached per dataset like the child roots.
 *
 * The datasets of one platform scene (`group`, scene:<id>) move together, by ONE offset measured over all their
 * bins (sceneOffsetFromSamples): they were registered together, and separate offsets slid the pieces of one site
 * up and down against each other (a facade scan 2 m under the drone survey of its square).
 */
const FETCH_CONCURRENCY = 16;   // why 16: see pooledSettled below
const snapSamples = ttlCache((url) => datasetGroundSamples(url));   // per dataset, whatever the terrain
// Two stages, two limits. Reading a dataset's own geometry stays at FETCH_CONCURRENCY (the hosts of the datasets,
// often one, and our own loopback). The elevation tiles come from a CDN, about one z14 tile per dataset, each a
// cache miss of 1.4 to 2.9 s on first use (measured 2026-12-03: 12 tiles one after the other 14.9 s, together 3.3 s),
// so that stage runs SNAP_CONCURRENCY datasets wide. A tile is asked once per dataset and the offset is then kept on
// disk, so a 671-dataset set costs the terrain host about 671 small requests, once.
const SNAP_CONCURRENCY = Math.max(FETCH_CONCURRENCY, Math.min(128, Number(process.env.SNAP_CONCURRENCY) || 48));
const sampleSlots = { free: FETCH_CONCURRENCY, waiting: [] };
async function withSampleSlot(fn) {
  if (sampleSlots.free > 0) sampleSlots.free--; else await new Promise((go) => sampleSlots.waiting.push(go));
  try { return await fn(); } finally { const next = sampleSlots.waiting.shift(); if (next) next(); else sampleSlots.free++; }
}
// The bins of a dataset and the terrain under them, per terrain: a scene's offset is measured over its datasets' bins
// together. Kept on disk like the offsets (64 bins a dataset).
const snapMeasure = ttlCache(async (key) => {
  const { url, terrain, ttlMs } = JSON.parse(key);
  const samples = await withSampleSlot(() => snapSamples(url, ttlMs));
  if (!samples) return null;
  const heights = await Promise.all(samples.map((s) => sampleTerrain(terrain, s.lon, s.lat)));
  return { samples, heights };
}, { persist: 'snap-measures.json' });
const snapOffset = ttlCache(async (key) => {
  const { ttlMs } = JSON.parse(key);
  const m = await snapMeasure(key, ttlMs);
  return m ? offsetFromSamples(m.samples, m.heights) : null;
}, { persist: 'snap-offsets-v2.json' });

/** The leaf's local up at its sphere centre, and how far its placement transform already moved it along it. */
function leafLift(c) {
  const [x, y, z] = c.boundingVolume.sphere;
  const n = Math.hypot(x, y, z);
  const [lon, lat] = ecefToLlh(x, y, z);
  const lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
  const up = n ? [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)] : [0, 0, 0];
  const P = c.transform;
  const lift = P ? up[0] * (P[0]*x + P[4]*y + P[8]*z + P[12] - x) + up[1] * (P[1]*x + P[5]*y + P[9]*z + P[13] - y) + up[2] * (P[2]*x + P[6]*y + P[10]*z + P[14] - z) : 0;
  return { up, lift };
}

/** Bins read where the leaf is: their centre within the leaf's sphere (plus 1 km), else they belong to no scene. */
function binsInLeaf(c, samples) {
  if (!samples?.length) return false;
  const [x, y, z, r] = c.boundingVolume.sphere;
  let lon = 0, lat = 0, h = 0;
  for (const s of samples) { lon += s.lon; lat += s.lat; h += s.h; }
  const [px, py, pz] = llhToEcef(lon / samples.length, lat / samples.length, h / samples.length);
  return Math.hypot(px - x, py - y, pz - z) <= r + 1000;
}

/**
 * GET /aggregate/snap.ndjson?<same query as the snapped mosaic> — the offsets of &snap=, one line per
 * dataset as each resolves, after a first line { total }. The offsets land in the cache the mosaic reads,
 * so a viewer can show the unsnapped mosaic at once and ask for the snapped one when this ends.
 */
async function streamSnapOffsets(res, tree, items, terrain, ttlMs) {
  const byUrl = new Map(items.map((it) => [it.url, it]));
  const leaves = [];
  (function walk(t) { if (t.content?.uri) leaves.push(t); for (const c of t.children || []) walk(c); })(tree.root);
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', ...CORS });
  res.write(`${JSON.stringify({ total: leaves.length })}\n`);
  await pooledSettled(leaves, async (t) => {
    if (res.destroyed) return;
    const r = await snapOffset(JSON.stringify({ url: t.content.uri, terrain, ttlMs }), ttlMs).catch(() => null);
    const [x, y, z] = t.boundingVolume.sphere;
    const dz = r ? +r.dz.toFixed(2) : null;
    res.write(`${JSON.stringify({
      id: byUrl.get(t.content.uri)?.id ?? idOf(t.content.uri),
      height: +(ecefToLlh(x, y, z)[2] + (dz ?? 0)).toFixed(1),
      snap: r ? { terrain, dz, bins: r.used, spread: +r.spread.toFixed(1) } : { terrain, dz: null },
    })}\n`);
  }, SNAP_CONCURRENCY);
  res.end();
}

/**
 * A leaf's tight region (from its footprint and heights, regionOfBounds), for the groups built above it: a leaf's
 * sphere is what its root says, and a wide one (Spain's PNOA urban cores, 327 km) turned into a region reached 330 km
 * up and down, a height range every group above it inherited. A leaf moved by a transform (a placement, a snap) keeps
 * its sphere's region, which the transform's widening already accounts for.
 */
const leafRegion = new WeakMap();
const leafRegionOf = (t) => (t.transform ? null : leafRegion.get(t) ?? null);

function unionRegion(a, b) {
  if (!a) return b;
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3]),
    Math.min(a[4], b[4]), Math.max(a[5], b[5])];
}

/**
 * Build the nested tile tree from leaf entries [{ key, tile }]. Returns a 3D Tiles tile.
 *
 * Each emitted group carries `extras.cell` — its path digits, level and Morton index — so the
 * grouping a mosaic chose is inspectable from the tileset alone (and by /stats, which walks it like
 * any other tileset). Nothing renders off it; it is there so "why did this dataset end up here" has
 * an answer that doesn't require re-running the server.
 */
function nestLeaves(leaves, schemeName, bv = 'sphere') {
  // Groups may be emitted as regions, but unions are always computed from the children's spheres:
  // a sphere enclosing a region's corners would be far looser than the union of the original balls.
  const sphereOf = new Map();
  // What a group is called (its `metadata`, class `group`): the datasets below it, counted, and their country
  // when they share one. `below`: group → { n, country } (`country` null once two differ or one has none).
  const below = new Map();
  const tally = (t) => below.get(t) ?? { n: 1, country: t.metadata?.properties?.country ?? null };
  const sph = (t) => sphereOf.get(t) ?? t.boundingVolume.sphere;
  const reg = (t) => t.boundingVolume.region ?? leafRegionOf(t) ?? sphereToRegion(t.boundingVolume.sphere);
  // trie over path digits; a node holds the datasets whose own cell stops at that node's level
  const root = { kids: new Map(), here: [], path: '' };
  for (const lf of leaves) {
    let node = root;
    for (const digit of lf.key) {
      if (!node.kids.has(digit)) node.kids.set(digit, { kids: new Map(), here: [], path: node.path + digit });
      node = node.kids.get(digit);
    }
    node.here.push(lf.tile);
  }

  const build = (node) => {
    // path-compress: a node with no datasets of its own and exactly one child adds no information
    while (!node.here.length && node.kids.size === 1) node = [...node.kids.values()][0];

    const children = [...node.here];
    for (const kid of node.kids.values()) {
      const t = build(kid);
      if (t) children.push(t);
    }
    if (!children.length) return null;
    if (children.length === 1) return children[0];        // don't wrap a lone child in a group

    const sphere = children.reduce((acc, c) => unionSphere(acc, sph(c)), null);
    // Parent GE must exceed every child's (3D Tiles requires monotonic decrease on refine); 2× keeps
    // it monotonic while staying small enough that a distant group is never traversed.
    const geometricError = groupGe(Math.max(...children.map(c => c.geometricError)));
    // The geodetic path's first digit is the 2×1 root-cell selector, so its level is one shorter.
    const level = schemeName === 'geodetic' ? Math.max(0, node.path.length - 1) : node.path.length;
    const union = () => children.reduce((acc, c) => unionRegion(acc, reg(c)), null);
    let volume;
    if (bv === 'region') volume = { region: union() };
    else if (bv === 'cell') {
      // The quadtree cell itself — what an implicit QUADTREE tileset would use — widened where a
      // dataset near the cell's edge pokes out (it is placed by its centre), and given the
      // children's height range. Exactly the cell whenever everything fits.
      const u = union();
      const c = cellBounds(schemeName, node.path);
      const D = Math.PI / 180;
      volume = { region: [Math.min(u[0], c.west * D), Math.min(u[1], c.south * D), Math.max(u[2], c.east * D), Math.max(u[3], c.north * D), u[4], u[5]] };
    } else if (bv === 'box') {
      const box = boxAround(children.map(sph), sphere);
      volume = box ? { box } : { sphere };
    } else volume = { sphere };
    const tallies = children.map(tally);
    const n = tallies.reduce((a, t) => a + t.n, 0);
    const country = tallies.every((t) => t.country && t.country === tallies[0].country) ? tallies[0].country : null;
    const group = {
      boundingVolume: volume,
      geometricError,
      refine: 'ADD',
      metadata: { class: 'group', properties: { name: groupName(n, country, schemeName, node.path) } },
      extras: { cell: { scheme: schemeName, key: node.path || '(root)', level } },
      children,
    };
    below.set(group, { n, country });
    sphereOf.set(group, sphere);
    return group;
  };
  const tree = build(root);
  return tree && { tree, sphere: sph(tree) };
}

// ── the depth cut: external tilesets per group ───────────────────────────────────────────────────
//
// The nested tree is a quadtree, but the ROOT carries all of it inline: 616 bytes per dataset, so a
// country of 1 km LiDAR tiles is a 6 MB root at 10 000 tiles, 62 MB at 100 000, 208 MB at 337 000
// (IGN's LiDAR HD, measured). A 3D Tiles client cannot show the first tile before it has parsed the
// whole thing. So past `cut` group levels a group is emitted as a tile whose CONTENT is another
// tileset.json, this same endpoint with `&cell=<its key>`, and no children: the one form the spec
// allows for an external tileset. That request answers with the group as a root, cut again the same
// way, so every tileset.json on the way down holds a few hundred tiles at most whatever the size of
// the set, and a client fetches only the branches it looks at.
//
// The cut is a VIEW of the one cached tree: the subtree is the same node, so geometric errors and
// bounding volumes are the ones the inline tree had, and index.json still walks every leaf. The
// default (`cut=auto`) leaves a set under 1 024 datasets as it was, byte for byte.
const CUT_AUTO_MIN = 1024;          // datasets: below this the whole tree stays inline
const CUT_AUTO_DEPTH = 4;           // then every 4 group levels are their own tileset.json
const CUT_MIN_DATASETS = 8;         // a group with fewer datasets below is inlined whole: not worth a round-trip

/** `cut=` of a request → the depth to cut at, 0 for none. */
export function parseCut(v, datasets) {
  const s = String(v ?? 'auto').toLowerCase();
  if (['0', 'off', 'false', 'none', 'no', 'flat'].includes(s)) return 0;
  const n = Math.trunc(Number(s));
  if (Number.isInteger(n) && n >= 1) return n;
  return datasets >= CUT_AUTO_MIN ? CUT_AUTO_DEPTH : 0;                   // 'auto', '', unknown
}

/** Datasets (content tiles) at or below a tile. */
export const datasetsBelow = (t) => (t.children ? t.children.reduce((n, c) => n + datasetsBelow(c), 0) : t.content?.uri ? 1 : 0);

/** Datasets at or below a tile, counted by source format (`{ "3dtiles": n, "i3s": n, … }`, keys sorted). */
export function formatsBelow(root) {
  const n = {};
  (function walk(t) {
    if (t.children) { for (const c of t.children) walk(c); return; }
    if (!t.content?.uri) return;
    const f = t.metadata?.properties?.format || formatOfUrl(t.content.uri);
    n[f] = (n[f] ?? 0) + 1;
  })(root);
  return Object.fromEntries(Object.entries(n).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The external tilesets a mosaic file points at: `datasets`, every dataset root below it (each one is
 * its own tileset); `groups`, the cut groups this file links to (&cell=, see cutTree); `inline`, the
 * dataset roots written in this file itself (the rest sit below the groups).
 */
export function externalTilesets(root, groups = 0) {
  let inline = 0;
  (function walk(t) { if (t.children) { for (const c of t.children) walk(c); return; } if (t.content?.uri && !/[?&]cell=/.test(t.content.uri)) inline++; })(root);
  return { datasets: datasetsOfCut(root), groups, inline };
}
/** Datasets below a cut tree: a cut group carries its count in `extras.datasets`. */
const datasetsOfCut = (t) => (t.children ? t.children.reduce((n, c) => n + datasetsOfCut(c), 0)
  : /[?&]cell=/.test(t.content?.uri ?? '') ? (t.extras?.datasets ?? 0) : t.content?.uri ? 1 : 0);

/**
 * The tree cut at `depth` group levels (the root is depth 0): a group at that depth or deeper, with
 * at least CUT_MIN_DATASETS datasets below it, becomes a childless tile whose content is `uriFor(its
 * cell key)`. Nodes above the cut are shallow copies; the tree given is not touched. Returns
 * `{ root, externals }`; with `depth` 0 the tree as it is.
 */
export function cutTree(root, depth, uriFor) {
  if (!(depth > 0) || !root.children) return { root, externals: 0 };
  let externals = 0;
  const walk = (t, d) => {
    if (!t.children) return t;
    const key = t.extras?.cell?.key;
    if (d >= depth && key && key !== '(root)') {
      const n = datasetsBelow(t);
      if (n >= CUT_MIN_DATASETS) {
        externals++;
        const { children, ...rest } = t;
        return { ...rest, extras: { ...t.extras, datasets: n }, content: { uri: uriFor(key) } };
      }
    }
    return { ...t, children: t.children.map((c) => walk(c, d + 1)) };
  };
  return { root: walk(root, 0), externals };
}

/** The group whose cell key is `key`, anywhere under `root`, or null. */
export function subtreeOf(root, key) {
  let found = null;
  (function walk(t) {
    if (found || !t.children) return;
    if (t.extras?.cell?.key === key) { found = t; return; }
    for (const c of t.children) walk(c);
  })(root);
  return found;
}

/**
 * A group of a built mosaic as a tileset of its own, cut again at `depth`: what `&cell=<key>` answers.
 * The root tile is the group itself (volume and geometric error unchanged, so the parent's external
 * tile and this root agree), and `asset.extras` says which cell this is and how many datasets it holds.
 */
export function subtreeTileset(ts, node, depth, uriFor, key) {
  const { root, externals } = cutTree(node, depth, uriFor);
  return {
    asset: { ...ts.asset, extras: { ...ts.asset.extras, datasets: datasetsBelow(node), formats: formatsBelow(node), externalTilesets: externalTilesets(root, externals), cell: key, cut: { depth, externals } } },
    schema: ts.schema,
    ...(ts.metadata ? { metadata: ts.metadata } : {}),
    ...(ts.extensionsUsed ? { extensionsUsed: ts.extensionsUsed } : {}),
    geometricError: groupGe(node.geometricError),
    root,
  };
}

/**
 * Bounded-concurrency `Promise.allSettled`.
 *
 * MEASURED, not defensive: firing all 500 children at once with a plain `Promise.allSettled` loses
 * more than half of them — a 500-dataset mosaic came back with 232 datasets and 268 bare
 * "fetch failed" entries, and still answered 200, because failed children degrade into
 * `asset.extras.failed` by design. The mosaic looked fine and was missing half the world. Worse, the
 * survivors varied run to run, so the tree shape was not reproducible.
 *
 * A small pool fixes it outright and costs nothing: the children are independent round-trips, so 16
 * in flight already saturates the link, and going wider only buys socket exhaustion — against our own
 * loopback here, and against whatever remote host is serving a real mosaic's children.
 */
/** max over an array, as a loop: `Math.max(...arr)` overflows the call stack past ~125 000 children (337 206 IGN tiles did). */
const maxOf = (arr, f) => { let m = -Infinity; for (const x of arr) { const v = f(x); if (v > m) m = v; } return m; };


async function pooledSettled(items, worker, limit = FETCH_CONCURRENCY) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (let i = next++; i < items.length; i = next++) {
      try { out[i] = { status: 'fulfilled', value: await worker(items[i]) }; }
      catch (reason) { out[i] = { status: 'rejected', reason }; }
    }
  }));
  return out;
}

/**
 * 3D Tiles 1.1 metadata, so a mosaic is self-describing: any 1.1 client can read which dataset a tile is
 * (Cesium: `tile.metadata.getProperty('name')`, the Blender add-on: the property with the NAME semantic)
 * without the side-channel index.json, and what the whole mosaic is called (`tileset.metadata`, class
 * `mosaic`). Every property is optional; entities carry only the ones they know.
 */
// `id`, `name` and `description` carry the 3D Tiles 1.1 general semantics ID, NAME and DESCRIPTION, so a
// reader that knows the standard (rather than this schema's property names) finds them.
const SEMANTICS = { id: 'ID', name: 'NAME', description: 'DESCRIPTION' };
const stringProperties = (keys) => Object.fromEntries(keys.map((k) => [k, { type: 'STRING', ...(SEMANTICS[k] ? { semantic: SEMANTICS[k] } : {}) }]));
const DATASET_PROPERTIES = ['id', 'name', 'description', 'project', 'scene', 'date', 'format', 'licence', 'provider', 'attribution', 'country'];
const DATASET_SCHEMA = {
  id: 'aggregate',
  classes: {
    dataset: {
      description: 'One source dataset referenced by an /aggregate mosaic',
      properties: stringProperties(DATASET_PROPERTIES),
    },
    mosaic: {
      description: 'An /aggregate mosaic as a whole: the set it was built from',
      properties: stringProperties(['name', 'description', 'provider', 'attribution']),
    },
    group: {
      description: 'A group tile of a nested mosaic: the datasets of one quadtree cell',
      properties: stringProperties(['name']),
    },
  },
};

/**
 * The name of a group tile of a nested mosaic. Short, as it is repeated per group: "Estonia: 113 datasets" when
 * every dataset below is of one country, else the count and the quadtree cell, "12 datasets (mercator 1202)".
 */
function groupName(n, country, scheme, key) {
  const count = `${n} dataset${n === 1 ? '' : 's'}`;
  if (country) return `${COUNTRY_NAMES[country] ?? country}: ${count}`;
  return key ? `${count} (${scheme} ${key})` : count;
}

/** Non-empty values as strings, the rest dropped: the `properties` of a metadata entity. */
const metadataProperties = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]));

/**
 * The reference tile's GE: the error of not showing the dataset at all, i.e. its size (see childInfo). Capped at
 * LEAF_GE_PER_RADIUS times the radius: Macao's 3D Map meshes declare geometricError = Number.MAX_VALUE, every group
 * above doubled it to Infinity, JSON wrote that as null, and a client then never refined the mosaic root. Half the
 * world set (2 030 datasets, Strasbourg's among them) was unreachable from every view. Non-finite: the radius.
 */
const LEAF_GE_PER_RADIUS = 16;
export function referenceGe(ge, radius) {
  const r = Number.isFinite(radius) && radius > 0 ? radius : 1;
  return Number.isFinite(ge) && ge > 0 ? Math.min(ge, r * LEAF_GE_PER_RADIUS) : r;
}
/** A group's GE: twice its children's largest, and always a finite number (JSON has no Infinity). */
const groupGe = (max) => (Number.isFinite(max * 2) ? max * 2 : Number.MAX_VALUE);

/** A child sphere larger than this (the Earth's diameter, in metres) is broken data, not a dataset. */
export const MAX_CHILD_RADIUS = 2 * 6378137;

export async function buildAggregate(urls, { nest = 'auto', ttlMs = DEFAULT_TTL_MS, bv = DEFAULT_BV, labels = {}, snap = null, native = false, known = {}, title = null, placements = {}, sceneGroups = {} } = {}) {
  // Timings are part of the output because they are the whole cost story of a mosaic: fetching every
  // child root dominates a cold build by orders of magnitude, while the tree itself takes milliseconds.
  const t0 = performance.now();
  await childInfo.load();
  // `known`: bounds baked into the manifest (scripts/aggregate-bake-bounds.mjs) — no probe at all.
  const baked = urls.filter((u) => known[u]).length;
  const cold = urls.filter((u) => !known[u] && !childInfo.isWarm(infoKey(u), ttlMs)).length;
  const results = await pooledSettled(urls, (u) => known[u] ? Promise.resolve(known[u]) : childInfo(infoKey(u), ttlMs));
  const t1 = performance.now();
  const children = [], failed = [], unplaced = [], repaired = [];
  results.forEach((res, i) => {
    if (res.status === 'rejected') { failed.push({ url: urls[i], error: String(res.reason?.message || res.reason) }); return; }
    const { sphere, geometricError, native: nativeSrc, contentBox, footprint, footprints, heights, repair, defects } = res.value;
    // A sphere with NaN in it (a broken probe or bake) places nothing: every test below would pass or fail by accident.
    if (!Array.isArray(sphere) || sphere.length < 4 || !sphere.slice(0, 4).every(Number.isFinite) || sphere[3] < 0) {
      unplaced.push({ url: urls[i], reason: 'bounds not finite' });
      return;
    }
    // Defects the dataset's root has that no edit can fix (tileset-health.js UNREPAIRABLE: a singular transform…).
    if (defects?.some((c) => /^tf-/.test(c))) {
      unplaced.push({ url: urls[i], reason: `broken root transform (${defects.join(', ')})` });
      return;
    }
    // A dataset in its own local frame (no georeference, no root transform) has its centre near the
    // ECEF origin — i.e. inside the Earth. Mosaicking it is worse than useless: ecefToLlh of a point
    // at the core yields an arbitrary lon/lat, so it lands in a random quadtree cell, and its sphere
    // drags the root bound past the planet's own radius (observed: 32 of 692 Iconem datasets, root
    // radius 9 235 km). Same 1 000 km rule as isEcefPlaced. Reported, not silently dropped — place
    // them with /stream's &lon=&lat= and they become regular children.
    if (Math.hypot(sphere[0], sphere[1], sphere[2]) < 1e6) {
      unplaced.push({ url: urls[i], reason: 'no georeference — centre is at the ECEF origin' });
      return;
    }
    // Bounds larger than the planet: the dataset's own boxes are broken (Lota_House_HR_SL, an I3S house whose root
    // box reached 424 000 km). Every camera on Earth is inside such a sphere, so a client finds it in view and
    // refines it from everywhere: in the world mosaic its 6 800 tiles filled the download queue and the tile cache
    // on every view, and nothing else drew. Reported with the others, not mosaicked.
    if (!(sphere[3] <= MAX_CHILD_RADIUS)) {
      unplaced.push({ url: urls[i], reason: `bounds larger than the Earth (radius ${Math.round(sphere[3] / 1000)} km)` });
      return;
    }
    // Wholly deep inside the planet (Estonia's and Spain CNIG's root spheres were): never in any camera's view, so never
    // loaded. The bake re-centres such a sphere on the data's outline; one that is still underground is reported.
    const dist = Math.hypot(sphere[0], sphere[1], sphere[2]);
    if (dist > LOCAL_FRAME_RADIUS && dist + sphere[3] < UNDERGROUND_RADIUS) {
      unplaced.push({ url: urls[i], reason: `bounds deep inside the Earth (${Math.round((EARTH_RADIUS - dist - sphere[3]) / 1000)} km below the surface)` });
      return;
    }
    // What was repaired, said: the leaf's own GE (referenceGe) and the dataset's tree (`repair`, from the probe or the bake)
    const leafGe = referenceGe(geometricError, sphere[3]);
    const fixes = [...(repair || [])];
    const num = (v) => (!Number.isFinite(v) ? String(v ?? null) : Math.abs(v) >= 1e6 ? v.toExponential(2) : String(+v.toFixed(2)));
    if (leafGe !== geometricError) fixes.push(`leaf GE ${num(geometricError)} → ${num(leafGe)}`);
    if (fixes.length) repaired.push({ url: urls[i], repairs: fixes, ...(repair?.length ? { servedRepaired: /\/(proxy|3dtiles-tools)\/tileset\.json\?|\/proxy\/d\//.test(urls[i]) } : {}) });
    const props = metadataProperties(labels[urls[i]]);
    children.push({
      boundingVolume: { sphere },
      geometricError: leafGe,
      refine: 'ADD',
      // &native=1: the box the points fill (a Potree or COPC root's `extras.tight`), as the content's own volume: the
      // leaf's sphere encloses the octree's cube, as tall as the cloud is wide. A renderer that reads the source draws
      // the leaf with it (frustum, error, occlusion); spec-wise it bounds the content, which the leaf's volume encloses.
      content: { uri: urls[i], ...(native && nativeSrc && Array.isArray(contentBox) && contentBox.length === 12 ? { boundingVolume: { box: contentBox } } : {}),
        ...(native && nativeSrc ? { extensions: { [NATIVE_EXT]: nativeSrc } } : {}) },
      ...(Object.keys(props).length ? { metadata: { class: 'dataset', properties: props } } : {}),
      // the dataset's ground outline (its root volume: a region's rectangle, a box's 4 ground corners; none for a
      // sphere) as a GeoJSON geometry, and its height range: what a client draws next to its marker
      ...(Array.isArray(footprint) && footprint.length >= 4 ? { extras: {
        // several disjoint patches (bounds.footprints, baked from the dataset's own tiles): one polygon each
        footprint: Array.isArray(footprints) && footprints.length > 1
          ? { type: 'MultiPolygon', coordinates: footprints.map((r) => [r]) } : { type: 'Polygon', coordinates: [footprint] },
        ...(Array.isArray(heights) && heights.length === 2 ? { heights } : {}),
      } } : {}),
    });
    const tight = regionOfBounds({ footprint, heights });
    if (tight) leafRegion.set(children[children.length - 1], tight);
    // The platform's own alignment of this dataset (aggregate-placement.js): a leaf transform, ECEF → ECEF,
    // above the child's root transform. The sphere stays in the leaf's frame, widened by how far the
    // dataset moves, so the groups built from it in the parent frame still enclose it.
    const placed = placementTransform(placements[urls[i]], { sphere, native: nativeSrc });
    if (placed) {
      const c = children[children.length - 1];
      c.transform = placed.transform;
      c.boundingVolume = { sphere: [sphere[0], sphere[1], sphere[2], sphere[3] + placed.moved] };
      c.extras = { ...(c.extras || {}), placement: { ...placed.extras, moved: +placed.moved.toFixed(2) } };
    }
  });
  if (!children.length) {
    const err = new Error(`no placeable children (${failed.length} failed, ${unplaced.length} without georeference${failed.length ? ': ' + failed.map(f => f.error).join('; ') : ''})`);
    // A client-side problem (bad URLs, or datasets that need &lon=&lat= placement first), not a
    // server fault — the handler maps this to 422 with the lists attached.
    err.status = 422;
    err.detail = { failed, unplaced };
    throw err;
  }

  if (snap) {
    const keyOf = (c) => JSON.stringify({ url: c.content.uri, terrain: snap, ttlMs });
    const measures = await pooledSettled(children, (c) => snapMeasure(keyOf(c), ttlMs), SNAP_CONCURRENCY);
    const lifts = children.map(leafLift);
    // one offset per scene: the datasets of a group whose bins were read where they stand, measured together
    const sceneOf = new Map();
    const byGroup = new Map();
    children.forEach((c, i) => {
      const g = sceneGroups[c.content.uri];
      const m = measures[i].status === 'fulfilled' ? measures[i].value : null;
      if (!g || !m || !binsInLeaf(c, m.samples)) return;
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(i);
    });
    for (const [g, idx] of byGroup) {
      if (idx.length < 2) continue;
      const r = sceneOffsetFromSamples(idx.map((i) => ({ samples: measures[i].value.samples, terrain: measures[i].value.heights, lift: lifts[i].lift })));
      if (r) for (const i of idx) sceneOf.set(i, { ...r, group: g });
    }
    const offsets = await pooledSettled(children.map((c, i) => [c, i]), ([c, i]) => sceneOf.has(i) ? null : snapOffset(keyOf(c), ttlMs), SNAP_CONCURRENCY);
    children.forEach((c, i) => {
      const scene = sceneOf.get(i);
      const r = scene ?? (offsets[i].status === 'fulfilled' ? offsets[i].value : null);
      if (!r) { c.extras = { ...(c.extras || {}), snap: { terrain: snap, dz: null } }; return; }
      const { up, lift } = lifts[i];
      // dz was measured on the dataset as it is: on top of a placement, only what the placement has not
      // already moved it along the up remains to do. A scene's offset is already that remainder, for every dataset.
      const dz = scene ? +(r.dz + lift).toFixed(2) : +r.dz.toFixed(2);
      const T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, up[0] * (dz - lift), up[1] * (dz - lift), up[2] * (dz - lift), 1];
      const P = c.transform;
      c.transform = P ? T.map((v, k) => k < 12 ? P[k] : v + P[k] - (k === 15 ? 1 : 0)) : T;
      c.extras = { ...(c.extras || {}), snap: { terrain: snap, dz, bins: r.used, spread: +r.spread.toFixed(1), by: r.by,
        ...(scene ? { scene: { group: scene.group, datasets: scene.datasets } } : {}) } };
    });
  }

  const want = parseNest(nest);
  const doNest = want.mode === 'on' || (want.mode === 'auto' && children.length >= NEST_THRESHOLD);

  let root, rootSphere, nesting = { mode: 'flat' };
  if (doNest) {
    const schemeName = want.scheme;
    const scheme = SCHEMES[schemeName];
    const leaves = children.map((tile) => {
      const [cx, cy, cz, r] = tile.boundingVolume.sphere;
      const [lon, lat] = ecefToLlh(cx, cy, cz);
      const cell = scheme.cellAt(lon, lat, levelForRadius(scheme, r, lat));
      // Stamp each dataset with the cell it landed in — the "why is this grouped here" breadcrumb.
      tile.extras = { ...(tile.extras || {}), cell: { scheme: schemeName, key: cell.key, morton: cell.morton } };
      return { key: cell.key, tile };
    });
    const nested = nestLeaves(leaves, schemeName, bv);
    root = nested?.tree;
    rootSphere = nested?.sphere;
    nesting = { mode: 'quadtree', scheme: schemeName, bv };
  }
  if (!root) {                                   // flat: one root, every dataset a direct child
    rootSphere = children.reduce((acc, ch) => unionSphere(acc, ch.boundingVolume.sphere), null);
    root = {
      boundingVolume: { sphere: rootSphere },
      // ×2, not max(): 3D Tiles requires geometric error to DECREASE on refine, and plain max() ties
      // the root to its largest child — so the root and that child become selectable at the same SSE.
      // The nested path has always doubled; this keeps the flat path consistent with it.
      geometricError: groupGe(maxOf(children, (c) => c.geometricError)),
      refine: 'ADD',
      children,
    };
  }

  // A mosaic spread across continents is better bounded by an EARTH-CENTRED sphere than by the greedy
  // pairwise union (whose centre drifts and whose radius overshoots: 9 526 km for the Iconem set,
  // larger than the planet). Both enclose every child; keep whichever is smaller.
  // A lone child is its own root and keeps its own volume. With bv=region the root is a region too.
  if (root.children) {
    const earthR = maxOf(children, (c) => { const [x, y, z, r] = c.boundingVolume.sphere; return Math.hypot(x, y, z) + r; });
    // union of the children's regions — the nested root already is one; a region around the union
    // SPHERE would be useless (that sphere can be larger than the planet)
    const regionOf = (c) => c.boundingVolume.region ?? leafRegionOf(c) ?? sphereToRegion(c.boundingVolume.sphere ?? sphereOfVolume(c.boundingVolume));
    if (bv === 'region' || bv === 'cell') {
      root.boundingVolume = { region: root.boundingVolume.region ?? root.children.reduce((acc, c) => unionRegion(acc, regionOf(c)), null) };
    } else if (bv === 'box' && root.boundingVolume.box) {
      // a box that is looser than the Earth-centred sphere (a world mosaic) falls back to the sphere
      const [, , , ...axes] = root.boundingVolume.box;
      const boxR = Math.hypot(...axes.slice(0, 3)) + Math.hypot(...axes.slice(3, 6)) + Math.hypot(...axes.slice(6, 9));
      if (earthR < boxR) root.boundingVolume = { sphere: [0, 0, 0, earthR] };
    } else if (earthR < rootSphere[3]) root.boundingVolume = { sphere: [0, 0, 0, earthR] };
  }

  // depth/fanout of what we produced — cheap to compute, and the only way to see the nesting worked
  const shape = (t, d = 0) => t.children
    ? t.children.reduce((a, c) => { const s = shape(c, d + 1); return { depth: Math.max(a.depth, s.depth), groups: a.groups + s.groups }; },
                        { depth: d, groups: 1 })
    : { depth: d, groups: 0 };
  const { depth, groups } = shape(root);
  const t2 = performance.now();
  // `title`: { name, description?, provider?, attribution? } of the set, as its manifest states them
  // A set that states no name is called by what it holds: never by its file name (that of an unlisted set is its secret).
  const mosaicProps = { ...metadataProperties(title) };
  mosaicProps.name ??= children.length === 1 && children[0].metadata?.properties?.name
    ? children[0].metadata.properties.name : `Mosaic of ${children.length} dataset${children.length === 1 ? '' : 's'}`;

  return {
    asset: {
      version: '1.1',
      generator: generator('aggregate'),
      extras: {
        name: mosaicProps.name,
        datasets: children.length,
        // the datasets by source format, and the external tilesets this file points at (cut groups: see cutTree)
        formats: formatsBelow(root),
        externalTilesets: externalTilesets(root),
        build: {
          builtAt: new Date().toISOString(),
          childRoots: urls.length,
          childRootsFetched: cold,          // the rest came from the child-root cache or the manifest
          childRootsBaked: baked,           // bounds read from the manifest itself
          fetchConcurrency: FETCH_CONCURRENCY,
          fetchMs: Math.round(t1 - t0),
          treeMs: +(t2 - t1).toFixed(2),
        },
        nesting: nesting.mode === 'flat' ? nesting
          : { ...nesting, depth, groups, rootFanout: root.children?.length ?? 0 },
        ...(failed.length ? { failed } : {}),
        ...(unplaced.length ? { unplaced } : {}),
        // datasets placed after a repair (tileset-health.js): what was wrong, and whether the renderer reads the repaired
        // tree (through /proxy) or only the mosaic leaf was fixed (re-bake the manifest to route it through /proxy)
        ...(repaired.length ? { repaired } : {}),
      },
    },
    schema: DATASET_SCHEMA,
    metadata: { class: 'mosaic', properties: mosaicProps },
    ...(children.some((c) => c.content?.extensions?.[NATIVE_EXT]) ? { extensionsUsed: [NATIVE_EXT] } : {}),
    geometricError: groupGe(root.geometricError),
    root,
  };
}

// ── demo sets ────────────────────────────────────────────────────────────────────────────────────
//
// Curated, ready-to-open mosaics so `/aggregate` can be SEEN rather than described. Defined here, on
// the server, rather than in the viewer: the desktop app, the docs and the hierarchy explorer all
// want the same list, and three copies of 30 URLs would drift apart within a week.
//
// Every entry is a real, public, key-less tileset.json that was probed before being added.

// ── countries ────────────────────────────────────────────────────────────────────────────────────
//
// Every dataset row carries the ISO 3166-1 alpha-3 of its country when it can be known: from an
// explicit `country` on the manifest entry, else from an "(XX)" alpha-2 in its project or name (the
// flai manifest's "Maa_amet (EE)", RESOURCES.md's "Soest 3D mesh (DE)"). The viewer's picker groups
// by it — country → agency → site, the way a national catalogue (STAC, Terria) is laid out.
const ISO2_TO_3 = {
  AT: 'AUT', AU: 'AUS', BE: 'BEL', CA: 'CAN', CH: 'CHE', DE: 'DEU', DK: 'DNK', EE: 'EST', ES: 'ESP', FI: 'FIN',
  FR: 'FRA', GB: 'GBR', UK: 'GBR', IE: 'IRL', IT: 'ITA', JP: 'JPN', KH: 'KHM', LU: 'LUX', LV: 'LVA', MM: 'MMR',
  MX: 'MEX', NL: 'NLD', NO: 'NOR', PL: 'POL', PT: 'PRT', RU: 'RUS', SE: 'SWE', SI: 'SVN', US: 'USA', AM: 'ARM', IN: 'IND',
};
export const COUNTRY_NAMES = {
  AUT: 'Austria', AUS: 'Australia', BEL: 'Belgium', CAN: 'Canada', CHE: 'Switzerland', DEU: 'Germany', DNK: 'Denmark',
  EST: 'Estonia', ESP: 'Spain', FIN: 'Finland', FRA: 'France', GBR: 'United Kingdom', IRL: 'Ireland', ITA: 'Italy',
  JPN: 'Japan', KHM: 'Cambodia', LUX: 'Luxembourg', LVA: 'Latvia', MMR: 'Myanmar', MEX: 'Mexico', NLD: 'Netherlands',
  NOR: 'Norway', POL: 'Poland', PRT: 'Portugal', RUS: 'Russia', SWE: 'Sweden', SVN: 'Slovenia', USA: 'United States',
  ARM: 'Armenia', IND: 'India',
};
/** ISO alpha-3 of a manifest / code-set entry, or null. */
export function countryOf(e) {
  if (!e) return null;
  const c = String(e.country ?? '').trim().toUpperCase();
  if (c.length === 3) return c;
  if (c.length === 2 && ISO2_TO_3[c]) return ISO2_TO_3[c];
  const m = /\(([A-Z]{2})\)/.exec(`${e.project ?? ''} ${e.name ?? e.label ?? ''}`);
  return m && ISO2_TO_3[m[1]] ? ISO2_TO_3[m[1]] : null;
}
const countryFields = (iso) => (iso ? { country: iso, countryName: COUNTRY_NAMES[iso] ?? null } : {});

/**
 * Open data from the 3D Tiles spec's own RESOURCES.md: nine datasets on four continents. The list's tenth, the Utrecht
 * integrated mesh hosted by Esri, left on 2026-12-23: its item says "Copyright © 2021 Kavel10/ ESRI. All rights
 * reserved." The same mesh is in `restricted-meshes` (its WGS84 service), so it stays in `world`, not in `open`.
 */
const OPEN_DATA = [
  { id: 'strasbourg', provider: "Eurométropole de Strasbourg", country: 'FRA', attribution: "© Eurométropole de Strasbourg, Od@CiT", label: 'Strasbourg Od@CiT (FR)', url: 'https://s3.eu-west-2.wasabisys.com/ems-sgct-photomaillage/ODACIT/EMS_PM2022/tileset.json' },
  { id: 'clermont', provider: "CRAIG", country: 'FRA', attribution: "© CRAIG / Clermont Auvergne Métropole", label: 'Clermont-Ferrand (FR)', url: 'https://3d.craig.fr/datasets/Clermont/3dtiles/tileset.json' },
  { id: 'st-etienne', provider: "CRAIG", country: 'FRA', attribution: "© CRAIG / Saint-Étienne Métropole", label: 'Saint-Étienne (FR)', url: 'https://3d.craig.fr/datasets/St-Etienne/3dtiles/tileset.json' },
  { id: 'lille', provider: "Métropole Européenne de Lille", country: 'FRA', attribution: "© Métropole Européenne de Lille", label: 'Métropole de Lille (FR)', url: 'https://webimaging.lillemetropole.fr/externe/maillage/2016_mel_10cm/3dtiles/tileset.json', upgrade: true },
  { id: 'angkor-planet', provider: "Planet", country: 'KHM', attribution: "© Planet Labs PBC, SkySat; 3D by geofox.ai", label: 'Angkor Wat — Planet SkySat (KH)', url: 'https://storage.googleapis.com/open-cogs/planet-stac/angkor-wat/3d-geofox.ai/3DTiles/tileset.json' },
  { id: 'soest', provider: "Stadt Soest", country: 'DEU', attribution: "© Stadt Soest, virtualcitySYSTEMS", label: 'Soest 3D mesh (DE)', url: 'https://soest.virtualcitymap.de/datasource-data/HOSTING-Soest/3D-Mesh_2023/tileset.json' },
  { id: 'aarhus', provider: "SDFI", country: 'DNK', attribution: "© Klimadatastyrelsen (SDFI) / Aarhus Kommune", label: 'Aarhus mesh (DK)', url: 'https://sdfe-hosting.virtualcitymap.de/Aarhus/datasource-data/Aarhus_Mesh/tileset.json' },
  { id: 'agi-hq', provider: "Cesium", country: 'USA', attribution: "© Cesium (AGI)", label: 'AGI Headquarters (US)', url: 'https://pelican-public.s3.amazonaws.com/3dtiles/agi-hq/tileset.json' },
  { id: 'minato', provider: "Project PLATEAU", country: 'JPN', attribution: "© MLIT Japan, Project PLATEAU", label: 'Tokyo Minato-ku LOD4 — PLATEAU (JP)', url: 'https://assets.cms.plateau.reearth.io/assets/99/e2a800-7d75-4d11-94e1-bef604c39d01/13103_minato-ku_pref_2023_citygml_1_op_bldg_3dtiles_13103_minato-ku_lod4/tileset.json' },
];
// Their baked bounds (sphere, GE, footprint, heights: what a manifest entry carries), kept in opendata-bounds.json so
// the bake script can write them (`node scripts/aggregate-bake-bounds.mjs packages/tile-server/opendata-bounds.json
// --server=… --fresh`) and terrain viewers read these entries like the others. Merged by url; a missing file is no error.
try {
  const baked = new Map(JSON.parse(readFileSync(new URL('./opendata-bounds.json', import.meta.url), 'utf8')).entries.map((e) => [e.url, e.bounds]));
  for (const d of OPEN_DATA) if (baked.get(d.url)?.sphere) d.bounds = baked.get(d.url);
} catch { /* unbaked: probed at first use, as before */ }

// Iconem's own public set (`iconem-public`: the datasets of the projects public on app.iconem.com) is NOT here: its URLs
// are Iconem share links, which stay out of the repository. It lives as a machine-local manifest (iconem-public.json, beside
// iconem.json, the shape scripts/iconem-share-links.mjs writes; scripts/iconem-public-set.mjs derives it) in a sets folder outside the repository (.local/aggregate-sets/
// or a shared folder), and appears only where that file exists. Everything committed below is open or evaluation data from outside Iconem.

/**
 * The committed sets, in three licence classes. `open` holds every open dataset: the entries of the open sets whose
 * source states an open licence or grant (its `licence: 'open'` rule; each entry says what its source says). Vendor
 * demos and data under restricting terms are not in those sets: the reviews of 2026-12-22 and 23 moved them to
 * vendor-meshes, vendor-scans and restricted-meshes. The entries of the open sets whose source states no licence and no
 * term at all (an empty ArcGIS licence field, a disclaimer, "not stated": aggregate-licence.js) are the third class,
 * "licence unknown": out of `open`, served alone by `licence-unknown` (since 2026-12-21). `world` is `open` plus that
 * class plus what is not open data: `open-nc`, vendor demos, data whose terms restrict use, and sales previews. So
 * `world` always extends `open`, and a set is listed once.
 *
 * `open-nc` (since 2026-12-23) holds the entries of the open sets under a Creative Commons licence with a
 * non-commercial or no-derivatives clause (CC BY-NC, BY-NC-SA, BY-ND, BY-NC-ND): Open Heritage 3D's 427 scans, the two
 * funes.world splats, a few city meshes and point clouds. A rule on OPEN_SETS like `licence-unknown` (`licence: 'nc'`),
 * not a file: they are in the restricted class (a term restricts use), so never in `open`. Every entry of the open
 * sets is in exactly one of `open`, `open-nc` and `licence-unknown`, but for the small scans under other restricting
 * terms (see `small-scans` below), which `world` alone takes.
 *
 * `esri-sites` (ArcGIS integrated meshes under 5 km², single sites) is open on the same terms as photomeshes-world: it
 * holds only public bodies and personal accounts; the small vendor demos and restricted meshes of the same crawl went to
 * vendor-meshes and restricted-meshes, so they stay out of `open`.
 *
 * `esri-pointclouds` (ArcGIS point-cloud scene layers with real colour, single surveys) follows the same rule: public
 * bodies, universities and personal accounts only; the uploads of vendors and survey firms, point clouds and splats, are
 * in `vendor-scans`, which is in `world` only. `plateau` (PLATEAU's textured city models, CC BY 4.0) is open.
 * `esri-pointclouds-intensity` holds the public ArcGIS point clouds without colour that carry a lidar intensity or a
 * classification (each entry says which in `pointAttributes`); open on the same terms. Their streams are asked for those
 * attributes (`&attributes=`, see childStreamAttributes), so a viewer can shade them.
 *
 * `funes` (two funes.world splat scenes, CC BY-NC 4.0) and `openheritage3d` (CC BY-NC-SA, BY-NC, BY-NC-ND and BY-ND on
 * 427 of its 441 scans) are listed with the open sets, so their entries are read one by one: `open-nc` serves the
 * non-commercial ones, `open` the 14 Open Heritage 3D scans under CC BY or CC BY-SA.
 *
 * `small-scans` (since 2026-12-23) holds interiors, building models, objects, homes and scans under 20 m, which the
 * review took out of the other sets. It keeps its own endpoint (`set=small-scans`), and since 2026-12-24 it is listed
 * with the open sets, so its entries are read one by one like theirs: `open` takes the ones with an open licence,
 * `open-nc` the Creative Commons NC/ND ones, `licence-unknown` the ones that state nothing. It is the one open set that
 * also holds entries under other restricting terms (they stayed with the small scans instead of moving to
 * restricted-meshes): no licence rule takes those, so they are in `world` (which has no licence rule) and its size
 * halves and `world-all` only. No entry is copied: these are rules on the one file.
 *
 * `lidar-usa` (USGS 3DEP projects and NOAA Digital Coast data sets under 50 km, public domain and NOAA open data, one
 * EPT each) and `lidar-usa-regional` (the same two archives' surveys of 50 km and more) are open data, but regional
 * lidar: since 2026-12-25 both are blankets like `flai`, in none of `open`, `open-nc`, `licence-unknown`, `world` and
 * its size halves. `world-all` and `open-regional` add them, and `set=lidar-usa` still serves the surveys under 50 km alone.
 *
 * `flai` (113 national LiDAR COPC overviews, each a whole country or region) is in neither: it would bury the site-scale
 * datasets under country-wide clouds. `world-all` is `world` plus `flai`, and `set=flai` still serves it alone.
 *
 * `open-regional` is `open` plus `lidar-usa` and `lidar-usa-regional`: every open dataset with the US lidar, flai left
 * out, by the same licence rule. A set of its own: `open` and `world` (and their counts, the docs' open stats and Sankey) are unchanged.
 *
 * Regional lidar inside the other sets (since 2026-12-26): an entry flagged `regional: true` (with a short
 * `regionalReason`) is a block of a national or state-wide lidar programme (Slovenia's CLSS, AHN provinces, the
 * Connecticut and Delaware statewide lidar…) or a region-wide survey that is coarse (a few points per m² over
 * thousands of km²), the same kind of data as the blankets above, one entry at a time. Town-, city- and county-wide
 * lidar is not flagged: it stays in `open` and `world` (the owner's decision, round 5). The sets with `regional: false` (`open`, `open-nc`,
 * `licence-unknown`, `world` and its size halves) leave them out; `open-regional` (by its licence rule) and
 * `world-all` keep them, and so does each set served alone. The flags are written by
 * scripts/photomesh-search/curation/round4.mjs and narrowed by round5.mjs, with the list of every flagged entry and why (regional.jsonl).
 */
const OPEN_SETS = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'funes', 'small-scans'];
// open data kept out of `open` and `world` for their extent: country-wide and regional lidar (see above); `world-all` adds them
const BLANKET_SETS = ['flai', 'lidar-usa', 'lidar-usa-regional'];
// the US lidar blankets, which `open-regional` adds to `open`
const US_LIDAR_SETS = ['lidar-usa', 'lidar-usa-regional'];
const NON_OPEN_SETS = ['vendor-meshes', 'vendor-scans', 'restricted-meshes', 'aerometrex', 'vexcel'];
// the third class: the entries of OPEN_SETS whose licence states nothing (aggregate-licence.js). Not a file: a rule on
// OPEN_SETS, so each entry keeps its set (its provider, its attributes). `open` leaves them out, `licence-unknown` serves them.
// `open-nc` is the same kind of rule: the open sets' entries under a Creative Commons NC/ND licence.
const UNKNOWN_SETS = ['licence-unknown'];
const NC_SETS = ['open-nc'];
const WORLD_SETS = [...OPEN_SETS, ...NON_OPEN_SETS];

/**
 * The size split, as terrain viewers do it: one mosaic of the small datasets (a site, a city: footprint under SPLIT_KM on
 * its longer side) and one of the large ones (a region, a country), each defined by a size rule on the baked bounds
 * (aggregate-size.js), not by a copy of the entries. A dataset whose size is unknown (no baked bounds) goes with the
 * small ones, so the two halves always add up to the whole. The RESOURCES.md cities (OPEN_DATA, baked in
 * opendata-bounds.json) are all under 37 km: `world-large` leaves them out by construction.
 */
const SMALL = { belowKm: SPLIT_KM, unknown: 'keep' };
const LARGE = { minKm: SPLIT_KM };

export const DEMO_SETS = {
  opendata: {
    label: '3D Tiles RESOURCES.md open data — 9 datasets, 4 continents',
    urls: OPEN_DATA.map((d) => d.url),
    entries: OPEN_DATA,
  },
  /** Every dataset from outside Iconem whose source states an open licence or grant (the small scans' open ones included): the demo app's "Open data" pill. */
  open: {
    label: 'Open data — RESOURCES.md + national/city photomeshes, worldwide city photomeshes, ArcGIS single-site meshes, Gaussian-splat tilesets, colour point clouds (Japan, worldwide, ArcGIS single surveys), ArcGIS lidar without colour (intensity or classes), 3D buildings, PLATEAU textured city models, Esri meshes, heritage meshes, Open Heritage 3D (its CC BY scans); datasets under a non-commercial licence (open-nc) or whose licence states nothing (licence-unknown), the lidar blankets (flai, US lidar) and the national and state-wide lidar blocks (regional entries) left out',
    urls: OPEN_DATA.map((d) => d.url),
    entries: OPEN_DATA,
    include: OPEN_SETS,
    licence: 'open',
    regional: false,
  },
  /** The open sets' datasets under a Creative Commons licence with a non-commercial or no-derivatives clause. */
  'open-nc': {
    label: 'Open, non-commercial — datasets of the open sets under a Creative Commons NC or ND licence (CC BY-NC, BY-NC-SA, BY-ND, BY-NC-ND): Open Heritage 3D scans, funes.world splats, a few meshes and point clouds; free to view and share with credit, not for commercial use',
    urls: [],
    entries: [],
    include: OPEN_SETS,
    licence: 'nc',
    regional: false,
  },
  /** The open sets' datasets whose licence states nothing (no licence, a disclaimer, "not stated"): neither open nor restricted. */
  'licence-unknown': {
    label: 'Licence unknown — public datasets of the open sets whose source states no licence and no term (mostly ArcGIS Online items): neither open nor restricted',
    urls: [],
    entries: [],
    include: OPEN_SETS,
    licence: 'unknown',
    regional: false,
  },
  /** `open` plus the US lidar surveys (lidar-usa and lidar-usa-regional) and the open sets' regional lidar entries: open data with the regional blankets, flai left out, by the same licence rule. */
  'open-regional': {
    label: 'Open data + regional lidar — Open data, the USGS 3DEP / NOAA lidar surveys (public domain) and the open national and state-wide lidar blocks that Open data leaves out',
    urls: OPEN_DATA.map((d) => d.url),
    entries: OPEN_DATA,
    include: [...OPEN_SETS, ...US_LIDAR_SETS],
    licence: 'open',
  },
  /** Everything committed at once — the "one endpoint, heterogeneous sources, whole planet" pitch. */
  world: {
    label: 'World — every committed dataset: Open data + open non-commercial (CC NC/ND) + licence unknown + small scans + vendor demo meshes + vendor point clouds and splats + restricted meshes + Aerometrex + Vexcel; the lidar blankets and the regional lidar entries left out (world-all)',
    urls: OPEN_DATA.map((d) => d.url),
    entries: OPEN_DATA,
    // Aerometrex's US city previews come from the committed manifest (proxied, with its attribution)
    include: WORLD_SETS,
    regional: false,
  },
  /** `world` split by size: footprint under 50 km on its longer side (sites, cities), or 50 km and more (regions). */
  'world-small': {
    label: 'World, small datasets — footprint under 50 km on its longer side (sites, cities)',
    urls: OPEN_DATA.map((d) => d.url),
    entries: OPEN_DATA,
    include: WORLD_SETS,
    size: SMALL,
    regional: false,
  },
  'world-large': {
    label: 'World, large datasets — footprint of 50 km or more on its longer side (regions, countries)',
    urls: [],
    entries: [],
    include: WORLD_SETS,
    size: LARGE,
    regional: false,
  },
  /** `world` plus the lidar blankets (flai's 113 national overviews, the US lidar surveys) and the regional lidar entries of the other sets: every committed dataset. */
  'world-all': {
    label: 'World + flai + regional lidar — every committed dataset, the national LiDAR overviews, the USGS 3DEP / NOAA lidar surveys and the national and state-wide lidar blocks of the other sets included',
    urls: OPEN_DATA.map((d) => d.url),
    entries: OPEN_DATA,
    include: [...WORLD_SETS, ...BLANKET_SETS],
  },
  'photomeshes-world-small': {
    label: 'Worldwide photomeshes, small datasets — footprint under 50 km on its longer side',
    urls: [],
    entries: [],
    include: ['photomeshes-world'],
    size: SMALL,
  },
  'photomeshes-world-large': {
    label: 'Worldwide photomeshes, large datasets — footprint of 50 km or more on its longer side',
    urls: [],
    entries: [],
    include: ['photomeshes-world'],
    size: LARGE,
  },
};

/**
 * Assembled mosaics are cached whole, keyed by the exact child set + nesting scheme. Without this,
 * every client that opens a 500-dataset mosaic pays 500 tileset.json round-trips before seeing a
 * single tile — and a 3D Tiles client re-requests the root more than once per session.
 */
const aggregateCached = ttlCache(async (key) => {
  const { urls, nest, ttlMs, bv, labels, snap, native, known, title, placements, sceneGroups } = JSON.parse(key);
  return buildAggregate(urls, { nest, ttlMs, bv, labels, snap, native, known, title, placements, sceneGroups });
});

// ── local sets ───────────────────────────────────────────────────────────────────────────────────
//
// Machine-local mosaics, read from `.local/aggregate-sets/<name>.json` (gitignored; override the
// directory with AGGREGATE_SETS_DIR). This is where `scripts/iconem-share-links.mjs` writes its
// manifest (iconem-full.json), so `?set=iconem-full` becomes "every Iconem dataset with a single-meta-tileset share link".
//
// They live on disk rather than in DEMO_SETS because their URLs are share links — bearer credentials
// that must never be committed — and because hundreds of them could not travel in a query string
// anyway (that would blow straight past the HTTP header size limit).
//
// Manifest shape: { label, unlisted?, entries: [{ url, format: 'potree'|'copc'|'ept'|'3dtiles', name?, project?, scene? }] }
//
// `unlisted: true` keeps a set out of demo.json and out of every "try one of …" message: only who knows
// its file name can open it. That makes a durable private mosaic: put the manifest on the server under
// an unguessable name (`iconem-<random>.json`), and `?set=iconem-<random>` works with no expiry and
// survives restarts, while the share links inside stay as unlisted as the name.
const LOCAL_SETS_DIR = process.env.AGGREGATE_SETS_DIR
  || fileURLToPath(new URL('../../.local/aggregate-sets/', import.meta.url));
// Committed manifests of PUBLIC data, same shape (flai open LiDAR, Aerometrex previews): no secrets,
// so their URLs may be listed, and they exist on every deployment.
const PUBLIC_SETS_DIR = fileURLToPath(new URL('./aggregate-sets/', import.meta.url));

/** The name and description a manifest gives itself (`label`, else `title`), for the mosaic's `tileset.metadata`. */
function setTitle(m) {
  if (!m || Array.isArray(m)) return {};
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const title = str(m.label) ?? str(m.title), description = str(m.description);
  return { ...(title ? { title } : {}), ...(description ? { description } : {}) };
}

async function readSetsDir(dir, local) {
  let files = [];
  try { files = (await readdir(dir)).filter((f) => f.endsWith('.json')); }
  catch { return {}; }                             // no directory = no sets, not an error
  const sets = {};
  for (const f of files) {
    try {
      const m = JSON.parse(await readFile(path.join(dir, f), 'utf8'));
      // a set that needs a secret (VEXCEL_API_KEY …) only exists where that secret is configured
      if (m.requiresEnv && !process.env[m.requiresEnv]) continue;
      // `title`: the label the manifest states, never the file name (that of an unlisted set is its secret)
      // an entry streamed through a vendor share (`share`) only where VENDOR_SHARES_FILE holds its token (vendor-share-live.js)
      if (Array.isArray(m.entries)) sets[f.replace(/\.json$/, '')] = { label: m.label ?? f, ...setTitle(m), entries: m.entries.filter(shareAvailable), manifest: true, local,
        provider: m.provider ?? null, attribution: m.attribution ?? null, ...(m.unlisted ? { unlisted: true } : {}) };
    } catch (e) { console.warn(`[aggregate] ignoring unreadable set ${f}: ${e.message}`); }
  }
  return sets;
}

// More folders of local sets, named in a small JSON file ({ "dirs": ["Z:/shared/3d/sets"] }) that
// AGGREGATE_SETS_EXTRA points to: the desktop app writes it from its Settings (a folder shared on a NAS), and it is
// read at each request like the sets themselves, so a folder chosen there serves at once. Same rules as
// AGGREGATE_SETS_DIR (names and counts only in demo.json); a name in AGGREGATE_SETS_DIR wins over the same name here.
async function extraSetsDirs() {
  const file = process.env.AGGREGATE_SETS_EXTRA;
  if (!file) return [];
  try {
    const dirs = JSON.parse(await readFile(file, 'utf8'))?.dirs;
    return Array.isArray(dirs) ? dirs.filter((d) => typeof d === 'string' && path.isAbsolute(d)) : [];
  } catch { return []; }                           // no file yet = no extra folder
}

/**
 * A committed set resolved into one manifest of the readSetsDir shape (scripts/export-aggregate-set.mjs): every entry of
 * the set, those of its included sets and its size rule applied, each carrying its set's provider and attribution and
 * the name of the set it comes from (`set`). Machine-local sets are not read: only what is committed.
 */
export async function resolveCommittedSet(name) {
  const sets = { ...DEMO_SETS, ...(await readSetsDir(PUBLIC_SETS_DIR, false)) };
  const v = sets[name];
  if (!v) throw new Error(`unknown set "${name}" — committed sets: ${Object.keys(sets).join(', ')}`);
  const stamp = (e, from, m) => ({ ...e, provider: e.provider ?? m.provider ?? undefined, attribution: e.attribution ?? m.attribution ?? undefined, set: from });
  const all = [...v.entries.map((e) => stamp(e, name, v)), ...(v.include || []).flatMap((i) => includedEntries(v, sets, i).map((e) => stamp(e, i, sets[i])))];
  const keep = v.size ? sizeTest(v.size) : null;
  const entries = keep ? all.filter((e) => keep(e.bounds ? extentKm(e.bounds) : null)) : all;
  return { label: v.label, ...(v.size ? { size: v.size } : {}), ...(v.include ? { include: v.include } : {}), ...(v.licence ? { licence: v.licence } : {}), ...(v.regional === false ? { regional: false } : {}), entries };
}

/** Read on every request: a regenerated manifest is picked up without a restart. Local names win. */
async function loadLocalSets() {
  const extra = {};
  for (const dir of await extraSetsDirs()) Object.assign(extra, await readSetsDir(dir, true));
  const sets = { ...(await readSetsDir(PUBLIC_SETS_DIR, false)), ...extra, ...(await readSetsDir(LOCAL_SETS_DIR, true)) };
  // The full Iconem manifest was iconem.json (set `iconem`) until 2026-12-09, now iconem-full.json: old links and the Blender
  // add-on's `set=iconem` still open it (unlisted, so demo.json lists the set once).
  if (sets['iconem-full'] && !sets.iconem) sets.iconem = { ...sets['iconem-full'], unlisted: true };
  return sets;
}

/**
 * A manifest entry → the URL the mosaic's child should reference. Source formats (a Potree cloud.js,
 * a .copc.laz) are not 3D Tiles, so they are wrapped through THIS server's /stream — absolute, since
 * the child URI is resolved by the client, not by us.
 */
/** A repair the mosaic hands a dataset out through /proxy for: one that stops finer tiles from loading, or the GE cap. */
const servedRepaired = (r) => isBlocking(r) || r.code === 'ge-cap';

function childUrlFor(entry, origin, cache = 'none', prefetch = null) {
  const fmt = entry.format || '3dtiles';
  // `proxy`: a host that sends no CORS (Aerometrex). /proxy is tileset-aware — it rewrites every child
  // content.uri to come back through itself — so the whole tree, not just the root, becomes readable.
  // `upgrade`: tiles in glTF 1.0, which cesium-native refuses ("Only binary glTF version 2 is supported"): handed out
  // through /3dtiles-tools?tool=upgrade, which serves them as glTF 2.0. It fetches as /proxy does (key, Referer) and
  // answers with open CORS, so it takes the source URL even for a proxied entry. scripts/aggregate-probe-gltf.mjs sets it.
  // `r`: the dataset's radius from the bake, for the GE cap both routes apply (tileset-health.js repairTileset)
  const capR = entry.bounds?.sphere?.[3] > 0 ? Math.round(entry.bounds.sphere[3]) : null;
  if (fmt === '3dtiles' && entry.upgrade) return upgradeUrlFor(entry.url, origin, capR);
  // `share`: a Pix4D, DroneDeploy or iTwin public share, whose short-lived key this server fetches (/vendor/…). `url` is
  // the dataset's own address, for reference: it cannot be read without that key.
  if (fmt === '3dtiles' && entry.share) return vendorShareUrlFor(entry.share, origin);
  // A tileset whose address has no `.json` path (an OGC API `…/3dtiles?f=json`) goes through it too: 3DTilesRendererJS
  // recognises an external tileset by that extension only, and fetched it as a binary tile.
  // `bounds.repair`: the bake found defects in the dataset's own tree (tileset-health.js) that stop a renderer from loading
  // finer tiles: the repairing /proxy serves it, so what the renderer reads is the repaired tree.
  // A repaired dataset whose host sends CORS and whose address has no query of its own: only its tileset JSON comes
  // through /proxy/d/ (repaired, capped); its tiles stay on their host (proxyDirectPath).
  if (fmt === '3dtiles' && entry.bounds?.repair?.length && !entry.proxy && hasJsonPath(entry.url) && !/[?#]/.test(entry.url)) return `${origin}${proxyDirectPath(entry.url, capR)}`;
  if (fmt === '3dtiles') return entry.proxy || entry.bounds?.repair?.length || !hasJsonPath(entry.url) ? `${origin}${PROXY_TILESET_PATH}?url=${encodeURIComponent(entry.url)}${capR ? `&r=${capR}` : ''}` : entry.url;
  // `crs`: for point clouds whose file declares none (flai's COPC overviews).
  // `lon`/`lat` (+ `alt`, `heading`): placement for clouds in a LOCAL frame (Open Heritage 3D's TLS
  // scans) — /stream's own &lon=&lat= placement, which a real georeference always overrides.
  const place = Number.isFinite(entry.lon) && Number.isFinite(entry.lat)
    ? `&lon=${entry.lon}&lat=${entry.lat}` + (entry.alt != null ? `&alt=${entry.alt}` : '') + (entry.heading != null ? `&heading=${entry.heading}` : '') : '';
  // `params`: further query parameters the entry's stream is given (a nested VPC's `overview=0&leafError=`)
  const params = Object.entries(entry.params ?? {}).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
  const attrs = entry.params?.attributes == null ? childStreamAttributes(entry) : '';
  return `${origin}/stream/tileset.json?format=${encodeURIComponent(fmt)}&url=${encodeURIComponent(entry.url)}&cache=${cache}`
    + (prefetch != null ? `&prefetch=${prefetch}` : '')
    + (entry.crs ? `&crs=${encodeURIComponent(entry.crs)}` : '') + place + params + (attrs ? `&attributes=${attrs}` : '');
}

/**
 * `&attributes=` for an entry's point stream: what its `pointAttributes` says it can be shaded by (`intensity`,
 * `classification`; a cloud without colour, set esri-pointclouds-intensity), as /stream names them. '' for the others.
 */
export function childStreamAttributes(entry) {
  const has = Array.isArray(entry?.pointAttributes) ? entry.pointAttributes : [];
  return [has.includes('intensity') && 'Intensity', has.includes('classification') && 'Classification'].filter(Boolean).join(',');
}

const hasJsonPath = (url) => { try { return /\.json$/i.test(new URL(url).pathname); } catch { return true; } };

/** A child served through the glTF 1.0 upgrade route, and the query that leaves those out (`&upgrade=0`). */
const UPGRADE_CHILD = /\/3dtiles-tools\/tileset\.json\?(?:[^#]*&)?tool=upgrade(?:&|$)/;
const isNoUpgrade = (q) => ['0', 'false', 'no'].includes((q.get('upgrade') ?? '').toLowerCase());
/**
 * &direct=1: every 3D Tiles member at its producer's own address, nothing of this server in between (no /proxy, /proxy/d/,
 * /3dtiles-tools, /stream or /vendor). For readers that need neither CORS nor a `.json` path (cesium-native). Left out:
 * other formats, glTF 1.0 members (`upgrade`), vendor shares (`share`, a key the server fetches) and hosts this server
 * adds a key or a referring page for, and members whose own tree the bake found defective (`bounds.repair`, tileset-health.js):
 * read as they are, they load no finer tiles or load from much too far. The codes that do no harm read raw stay in.
 * &direct=browser: the same, for a web page (3DTilesRendererJS, CesiumJS): also leaves out the hosts that send no CORS
 * (`proxy`) and the addresses without a `.json` path (3DTilesRendererJS takes them for a binary tile).
 */
const isDirect = (q) => { const v = (q.get('direct') ?? '').toLowerCase(); return v === 'browser' ? 'browser' : ['1', 'true', 'yes'].includes(v) ? 'any' : false; };
const HARMLESS_RAW = new Set(['ge-root-below', 'ge-child-above', 'replace-empty-root']);
const readableDirect = (e, mode = 'any') => (e.format || '3dtiles') === '3dtiles' && !e.upgrade && !e.share && !needsUpstreamHelp(e.url)
  && !(e.bounds?.repair ?? []).some((c) => !HARMLESS_RAW.has(c))
  && (mode !== 'browser' || (!e.proxy && hasJsonPath(e.url)));

/** The /3dtiles-tools upgrade URL of a 3D Tiles source whose tiles are glTF 1.0. */
export function upgradeUrlFor(url, origin, capR = null) {
  return `${origin}/3dtiles-tools/tileset.json?tool=upgrade&url=${encodeURIComponent(url)}${capR ? `&r=${capR}` : ''}`;
}

/** Source format of an ad-hoc ?url= child: this server's /stream URLs say so; anything else is 3D Tiles. */
function formatOfUrl(x) {
  try {
    const u = new URL(x);
    if (/\/(stream|tiles|convert)\/tileset\.json$/.test(u.pathname)) return (u.searchParams.get('format') || '3dtiles').toLowerCase();
  } catch { /* not absolute — treat as a tileset */ }
  return '3dtiles';
}

// ── drafts: hand-built mosaics from the viewer's Aggregate Builder ─────────────────────────────────
//
// The builder assembles a tileset.json client-side. To PREVIEW it, a renderer needs a URL, and a
// blob: URL does not work: every child content.uri is absolute already, but Cesium and 3DTRjs both
// resolve the root through fetch + URL maths that a blob: base breaks, and the search overlay needs an
// index.json next to it. So the draft is parked here, in memory, under an unguessable id.
//
// In memory on purpose: a draft is a preview, not a publication — a restart losing it is fine, and
// nothing on disk has to be cleaned up. Bounded three ways (count, size, age) because the endpoint
// accepts writes from anyone who can reach the server.
//
//   POST /aggregate/draft                         body = tileset.json → { id, url }
//   GET  /aggregate/draft/<id>/tileset.json       [&hide=] [&format=] [&from=] [&to=] [&latest=1]
//   GET  /aggregate/draft/<id>/index.json         same rows as /aggregate/index.json
const DRAFT_MAX = 50;
const DRAFT_TTL_MS = 24 * 3600 * 1000;
const DRAFT_MAX_BYTES = 5 * 1024 * 1024;
const drafts = new Map();                          // id → { at, tileset }; Map order = LRU order
const DRAFT_PATH = /^\/aggregate\/draft\/([0-9a-f-]{36})\/(tileset|index)\.json$/;

function getDraft(id) {
  const d = drafts.get(id);
  if (!d) return null;
  if (Date.now() - d.at > DRAFT_TTL_MS) { drafts.delete(id); return null; }
  drafts.delete(id);                               // re-insert: most recently used goes last
  drafts.set(id, d);
  return d.tileset;
}

function putDraft(tileset) {
  const now = Date.now();
  for (const [id, d] of drafts) if (now - d.at > DRAFT_TTL_MS) drafts.delete(id);
  while (drafts.size >= DRAFT_MAX) drafts.delete(drafts.keys().next().value);
  const id = randomUUID();
  drafts.set(id, { at: now, tileset });
  return id;
}

async function readJsonBody(req, limit) {
  if (Number(req.headers['content-length']) > limit) throw Object.assign(new Error(`draft larger than ${limit} bytes`), { status: 413 });
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > limit) throw Object.assign(new Error(`draft larger than ${limit} bytes`), { status: 413 });
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch (e) { throw Object.assign(new Error(`body is not JSON: ${e.message}`), { status: 400 }); }
}

/**
 * One row per content tile of a draft, in the /aggregate/index.json shape. `group` is the builder
 * group path, so the viewer's picker lists a hand-made group's datasets together, as it does a site.
 */
function draftRows(ts) {
  const rows = [];
  (function walk(t, groupPath) {
    const props = t.metadata?.properties || {};
    if (t.content?.uri) {
      const bv = t.boundingVolume || {};
      const [x, y, z, r] = sphereToParent(sphereOfVolume(bv), t.transform, !!bv.region);
      const [lon, lat, height] = ecefToLlh(x, y, z);
      rows.push({ tile: t, row: {
        id: props.id || idOf(t.content.uri), name: props.name || readableNameFromUrl(t.content.uri),
        project: props.project, scene: props.scene, group: groupPath || null, date: props.date || null,
        ...(props.licence ? { licence: props.licence } : {}), format: props.format || formatOfUrl(t.content.uri),
        provider: props.provider ?? null, ...(props.attribution ? { attribution: props.attribution } : {}),
        ...countryFields(props.country || null),
        url: t.content.uri, lon: +lon.toFixed(6), lat: +lat.toFixed(6), height: +height.toFixed(1), radius: +r.toFixed(1),
      } });
    }
    // The root's own name is the project's, not a grouping — only groups below it make a path.
    const here = t === ts.root ? '' : (groupPath ? `${groupPath}/` : '') + (props.name || '');
    for (const c of t.children || []) walk(c, t.content?.uri ? groupPath : here);
  })(ts.root, '');
  return rows;
}

/**
 * The picker params (&hide= &format= &from= &to= &latest=) applied to a draft, so the viewer's
 * show/hide panel works on a preview exactly as on a server-built mosaic. Pruned groups keep their
 * original bounds: still enclosing, merely looser — recomputing them is the builder's job.
 */
function selectDraft(ts, u) {
  const rows = draftRows(ts);
  const formats = u.searchParams.getAll('format').flatMap((s) => s.split(',')).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const hide = new Set(u.searchParams.getAll('hide').flatMap((s) => s.split(',')).map((s) => s.trim()).filter(Boolean));
  const from = u.searchParams.get('from'), to = u.searchParams.get('to');
  let kept = rows.filter(({ row }) => (!formats.length || formats.includes(row.format)) && !hide.has(row.id)
    && (!from || !row.date || dateSpan(row.date)[1] >= dateSpan(from)[0])
    && (!to || !row.date || dateSpan(row.date)[0] <= dateSpan(to)[1]));
  if (['1', 'true'].includes(u.searchParams.get('latest') ?? '')) {
    const pts = kept.filter((k) => k.row.date).map((k) => ({ it: k, s: sphereToParent(sphereOfVolume(k.tile.boundingVolume), k.tile.transform, !!k.tile.boundingVolume.region), date: k.row.date }));
    const dropped = supersededSet(pts);
    kept = kept.filter((k) => !dropped.has(k));
  }
  if (kept.length === rows.length) return { tileset: ts, rows: kept.map((k) => k.row) };
  const keep = new Set(kept.map((k) => k.tile));
  const prune = (t) => {
    const children = (t.children || []).map(prune).filter(Boolean);
    const hasContent = !!t.content?.uri && keep.has(t);
    if (!hasContent && !children.length) return null;
    const out = { ...t, children };
    if (!children.length) delete out.children;
    if (t.content?.uri && !hasContent) delete out.content;
    return out;
  };
  // A root that pruned to nothing still has to be a valid tileset: keep it, childless and empty.
  const root = prune(ts.root) ?? { ...ts.root, children: [] };
  if (root.content && !keep.has(ts.root)) delete root.content;
  return { tileset: { ...ts, root }, rows: kept.map((k) => k.row) };
}

async function handleDraft(req, res, u, origin) {
  if (u.pathname === '/aggregate/draft') {
    if (req.method === 'OPTIONS') {                // server.js answers preflights first; kept for direct use
      res.writeHead(204, { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' });
      res.end();
      return;
    }
    if (req.method !== 'POST') { res.writeHead(405, { ...CORS, Allow: 'POST' }); res.end('POST a tileset.json'); return; }
    let ts;
    try { ts = await readJsonBody(req, DRAFT_MAX_BYTES); }
    catch (e) { res.writeHead(e.status || 400, CORS); res.end(e.message); return; }
    if (!ts || typeof ts !== 'object' || typeof ts.asset !== 'object' || !ts.asset || typeof ts.root !== 'object' || !ts.root) {
      res.writeHead(400, CORS); res.end('not a tileset: needs an `asset` and a `root` object'); return;
    }
    const id = putDraft(ts);
    res.writeHead(201, { 'Content-Type': 'application/json', ...CORS });
    res.end(JSON.stringify({ id, url: `${origin}/aggregate/draft/${id}/tileset.json`, expiresInS: DRAFT_TTL_MS / 1000 }));
    return;
  }
  const m = DRAFT_PATH.exec(u.pathname);
  const ts = m && getDraft(m[1]);
  if (!ts) { res.writeHead(404, CORS); res.end('no such draft (drafts live in memory for 24 h, and a restart clears them)'); return; }
  const sel = selectDraft(ts, u);
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS });
  res.end(JSON.stringify(m[2] === 'tileset' ? sel.tileset
    : { count: sel.rows.length, datasets: sel.rows, unplaced: [], failed: [] }));
}

// ── uploaded manifests: a local set, sent from the browser ───────────────────────────────────────
//
// The same manifest shape as `.local/aggregate-sets/<name>.json`, POSTed by the viewer's "manifest"
// button, so a deployment that has none of your local files can still mosaic your datasets:
//
//   POST /aggregate/set            body = { label?, entries: [{ url, format, name?, … }] } (or the bare array)
//                                  → { set: 'upload-<hash>', url, count, expiresInS }
//   GET  /aggregate/tileset.json?set=upload-<hash>&…   every selection param works, as for any set
//
// The name is a hash of the manifest: re-sending the same file gives the same URL, so a client that
// kept the file can restore a mosaic link after a server restart just by POSTing it again. Without the
// file the hash is unguessable, and uploads are never listed in demo.json or in error messages —
// their URLs are share links. Bounded like drafts (count, size), kept a week since last use, and
// saved to disk so a restart keeps them.
const UPLOAD_MAX = 50;
const UPLOAD_TTL_MS = 7 * 24 * 3600 * 1000;       // a week since the mosaic was last opened
const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const UPLOAD_FORMATS = new Set(['potree', 'copc', 'ept', '3dtiles']);
const uploads = new Map();                         // name → { at, set }; Map order = LRU order
const UPLOAD_NAME = /^upload-[0-9a-f]{32}$/;
// Mirrored to disk, so a restart or a new image keeps every link alive. The file holds share links:
// it lives under CACHE_DIR, next to the cached child roots, which hold the same URLs already. In
// Docker, mount a volume on that directory (AGGREGATE_CACHE_DIR) or a new container starts empty.
const UPLOADS_FILE = path.join(CACHE_DIR, 'uploads.json');
const UPLOAD_SAVE_MS = 60 * 1000;                  // a sliding expiry rewritten at most once a minute
let uploadsLoaded = null, uploadsSaveTimer = null;

function loadUploads() {
  uploadsLoaded ??= (async () => {
    try {
      const saved = JSON.parse(await readFile(UPLOADS_FILE, 'utf8'));
      const now = Date.now();
      for (const [name, d] of [...Object.entries(saved)].sort((a, b) => a[1].at - b[1].at)) {
        if (UPLOAD_NAME.test(name) && d?.set && now - d.at <= UPLOAD_TTL_MS && !uploads.has(name)) uploads.set(name, { at: d.at, set: d.set });
      }
    } catch { /* no file yet, or unreadable: start empty */ }
  })();
  return uploadsLoaded;
}

function saveUploads(now = false) {
  if (uploadsSaveTimer && !now) return;
  clearTimeout(uploadsSaveTimer);
  const write = async () => {
    uploadsSaveTimer = null;
    try { await mkdir(CACHE_DIR, { recursive: true }); await writeFile(UPLOADS_FILE, JSON.stringify(Object.fromEntries(uploads))); }
    catch (e) { console.warn(`[aggregate] could not save uploads: ${e.message}`); }
  };
  if (now) { uploadsSaveTimer = null; return write(); }
  uploadsSaveTimer = setTimeout(write, UPLOAD_SAVE_MS);
  uploadsSaveTimer.unref?.();
}

async function getUpload(name) {
  await loadUploads();
  const d = uploads.get(name);
  if (!d) return null;
  if (Date.now() - d.at > UPLOAD_TTL_MS) { uploads.delete(name); saveUploads(); return null; }
  uploads.delete(name);
  uploads.set(name, { ...d, at: Date.now() });     // sliding expiry: a mosaic in use stays
  saveUploads();
  return d.set;
}

/** A manifest body → a set, or a message saying why not. Unknown entry fields pass through. */
function manifestToSet(m) {
  const entries = Array.isArray(m) ? m : m?.entries;
  if (!Array.isArray(entries) || !entries.length) return { error: 'expected { entries: [{ url, format }, …] } or a bare array of entries' };
  for (const [i, e] of entries.entries()) {
    if (!e || typeof e.url !== 'string' || !/^https?:\/\//.test(e.url)) return { error: `entry ${i}: needs an absolute http(s) \`url\`` };
    if (e.format != null && !UPLOAD_FORMATS.has(e.format)) return { error: `entry ${i}: format "${e.format}" is not one of ${[...UPLOAD_FORMATS].join(', ')}` };
  }
  return { set: { label: (!Array.isArray(m) && m.label) || 'Uploaded manifest', ...setTitle(m), entries, manifest: true, local: true,
    provider: (!Array.isArray(m) && m.provider) || null, attribution: (!Array.isArray(m) && m.attribution) || null } };
}

async function handleUpload(req, res, origin) {
  if (req.method !== 'POST') { res.writeHead(405, { ...CORS, Allow: 'POST' }); res.end('POST a set manifest'); return; }
  let m;
  try { m = await readJsonBody(req, UPLOAD_MAX_BYTES); }
  catch (e) { res.writeHead(e.status || 400, CORS); res.end(e.message); return; }
  const { set, error } = manifestToSet(m);
  if (error) { res.writeHead(400, CORS); res.end(error); return; }
  // `bounds` is left out of the hash: baking a manifest (scripts/aggregate-bake-bounds.mjs) keeps its
  // set name, so links and the browser's stored copy keep working; the newest upload's bounds win.
  const name = 'upload-' + createHash('sha256').update(JSON.stringify(set.entries.map(({ bounds, ...e }) => e))).digest('hex').slice(0, 32);
  await loadUploads();
  const now = Date.now();
  for (const [k, d] of uploads) if (now - d.at > UPLOAD_TTL_MS) uploads.delete(k);
  uploads.delete(name);
  while (uploads.size >= UPLOAD_MAX) uploads.delete(uploads.keys().next().value);
  uploads.set(name, { at: now, set });
  await saveUploads(true);
  res.writeHead(201, { 'Content-Type': 'application/json', ...CORS });
  res.end(JSON.stringify({ set: name, label: set.label, count: set.entries.length,
    url: `${origin}/aggregate/tileset.json?set=${name}&nest=geodetic`, expiresInS: UPLOAD_TTL_MS / 1000 }));
}

// ── a manifest named by its address: ?manifest=<url or path> ─────────────────────────────────────
//
// A manifest kept elsewhere (a NAS, a web endpoint that writes one, a file on this machine) opened in place, the way
// ?vpc= opens a virtual point cloud: /aggregate/tileset.json?manifest=<url>&nest=geodetic. The manifest is read again
// after a minute, so a regenerated one shows; it is never listed, as uploads are not, since its URLs are share links.
// A path on this machine is read only where the server reads local sources (the desktop app), never on a public
// server. The set takes a name from the address (`manifest-<hash>`), which the mosaic's own follow-up requests carry
// beside ?manifest= (a ?set= that names another set is an error).
const MANIFEST_TTL_MS = 60 * 1000;
const manifestsRead = new Map();                   // address → { at, promise }
async function readManifest(src) {
  const local = !/^https?:\/\//i.test(src);
  if (local) {
    if (!localSourcesAllowed()) throw Object.assign(new Error('this server does not read files on its own disk: give the manifest as an http(s) URL'), { status: 403 });
    const file = /^file:/i.test(src) ? fileURLToPath(src) : src;
    if (!path.isAbsolute(file)) throw Object.assign(new Error('a manifest on this machine is given by its absolute path'), { status: 400 });
    return JSON.parse(await readFile(file, 'utf8'));
  }
  const r = await fetch(src, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw Object.assign(new Error(`the manifest answered HTTP ${r.status}`), { status: 502 });
  const text = await r.text();
  if (text.length > UPLOAD_MAX_BYTES) throw Object.assign(new Error(`the manifest is over ${UPLOAD_MAX_BYTES / 1024 / 1024} MB`), { status: 413 });
  return JSON.parse(text);
}
async function manifestSet(src) {
  const now = Date.now();
  let hit = manifestsRead.get(src);
  if (!hit || now - hit.at > MANIFEST_TTL_MS) {
    hit = { at: now, promise: readManifest(src) };
    manifestsRead.set(src, hit);
    hit.promise.catch(() => manifestsRead.delete(src));   // a failed read is tried again at the next request
    if (manifestsRead.size > 64) manifestsRead.delete(manifestsRead.keys().next().value);
  }
  const { set, error } = manifestToSet(await hit.promise);
  if (error) throw Object.assign(new Error(`not a set manifest: ${error}`), { status: 400 });
  const name = 'manifest-' + createHash('sha256').update(src).digest('hex').slice(0, 16);
  const fileName = src.split(/[\\/]/).pop()?.replace(/\.json$/i, '') || 'manifest';
  return { name, set: { ...set, label: set.label === 'Uploaded manifest' ? fileName : set.label, unlisted: true } };
}

const gzipAsync = promisify(gzip);
/**
 * A JSON answer, gzipped when the client takes it. The server sends no compression of its own, nor
 * does the production proxy (checked 2026-11-24), and mosaic roots and indexes are JSON that shrinks
 * several times over. Asynchronous: a large root compressed in line would hold the event loop.
 */
async function sendJson(req, res, status, headers, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const base = { 'Content-Type': 'application/json', ...CORS, ...headers, Vary: 'Accept-Encoding' };
  if (text.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    const z = await gzipAsync(text, { level: 6 });
    res.writeHead(status, { ...base, 'Content-Encoding': 'gzip', 'Content-Length': z.length });
    res.end(z);
    return;
  }
  res.writeHead(status, base);
  res.end(text);
}

/** Set names that may be shown: uploads and `unlisted` manifests are opened by name only. */
const listedSets = (sets) => Object.keys(sets).filter((k) => !sets[k].unlisted && !UPLOAD_NAME.test(k));

/** Try to handle an /aggregate/* request. Returns true iff it owned the response. */
export async function handleAggregate(req, res, u) {
  // Before the set lookup: drafts never need the manifests read from disk.
  if (u.pathname === '/aggregate/draft' || u.pathname.startsWith('/aggregate/draft/')) {
    const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    await handleDraft(req, res, u, `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`);
    return true;
  }
  if (u.pathname === '/aggregate/set') {
    const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    await handleUpload(req, res, `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`);
    return true;
  }
  const localSets = await loadLocalSets();
  const sets = { ...DEMO_SETS, ...localSets };
  // an uploaded manifest joins the lookup only when asked for by name: never listed
  let setParam = u.searchParams.get('set') ?? '';
  if (UPLOAD_NAME.test(setParam)) {
    const up = await getUpload(setParam);
    if (!up) { res.writeHead(404, CORS); res.end('no such uploaded manifest (an upload lives a week after it was last opened): POST it to /aggregate/set again'); return true; }
    sets[setParam] = up;
  }

  // Machine-readable index of the available sets, so a UI can list them without hardcoding contents.
  // Local sets report counts and names only: their URLs are share links, and this index is a far
  // easier place to scrape them from than a mosaic. AGGREGATE_LIST_UNLISTED=1 lists the unlisted local sets too
  // (flagged `unlisted`, names and counts only as any local set): the desktop app sets it, its server answering
  // this machine alone (HOST=127.0.0.1), so that its own sets show for a demo. Uploads stay out.
  if (u.pathname === '/aggregate/demo.json') {
    const shown = ([k, v]) => !UPLOAD_NAME.test(k) && (!v.unlisted || (v.local && process.env.AGGREGATE_LIST_UNLISTED === '1'));
    // &upgrade=0: counts and entries without the glTF 1.0 members (`upgrade: true`), as tileset.json gives them with it
    const noUpgrade = isNoUpgrade(u.searchParams), direct = isDirect(u.searchParams);
    const own = (v) => v.entries.filter((e) => (!noUpgrade || !e.upgrade) && (!direct || readableDirect(e, direct)));
    res.writeHead(200, { 'Content-Type': 'application/json', ...CORS });
    res.end(JSON.stringify(Object.fromEntries(Object.entries(sets).filter(shown).map(([k, v]) => {
      const counts = setCounts(v, sets, { noUpgrade, direct });
      return [k, v.local
        ? { label: v.label, count: v.entries.length, ...counts, local: true, names: v.entries.map((e) => e.name ?? null), ...(v.unlisted ? { unlisted: true } : {}) }
        : { label: v.label, count: counts.externalTilesets.datasets, ...counts, entries: own(v).map(withoutFootprint), ...(v.include ? { include: v.include } : {}),
          ...(v.size ? { size: v.size } : {}), ...(v.licence ? { licence: v.licence } : {}) }];
    }))));
    return true;
  }
  const isTileset = u.pathname === '/aggregate/tileset.json';
  const isGeojson = u.pathname === '/aggregate/index.geojson';
  const isFootprints = u.pathname === '/aggregate/footprints.geojson';
  const isIndex = u.pathname === '/aggregate/index.json' || isGeojson || isFootprints;
  const isSnapStream = u.pathname === '/aggregate/snap.ndjson';
  if (!isTileset && !isIndex && !isSnapStream) return false;

  // ?manifest=<url or path>: a set read from that manifest (see manifestSet), under a name the follow-ups carry too
  const manifestSrc = u.searchParams.get('manifest');
  if (manifestSrc) {
    let named;
    try { named = await manifestSet(manifestSrc); }
    catch (e) { res.writeHead(e.status || (e instanceof SyntaxError ? 400 : 502), CORS); res.end(e instanceof SyntaxError ? `the manifest is not JSON: ${e.message}` : e.message); return true; }
    if (setParam && setParam !== named.name) { res.writeHead(400, CORS); res.end('?manifest= and ?set= are two ways of naming the children: give one'); return true; }
    sets[named.name] = named.set;
    u.searchParams.set('set', named.name);
    setParam = named.name;
  }

  // ?vpc=<url of a .vpc>: a PDAL/QGIS virtual point cloud is a set read from that one file (vpc-live.js),
  // its COPC items placed from their own extents. It takes the place of ?set=, and composes with ?url=.
  let vpc = null;
  const vpcUrl = u.searchParams.get('vpc');
  if (vpcUrl) {
    if (setParam) { res.writeHead(400, CORS); res.end('?vpc= and ?set= are two ways of naming the children: give one'); return true; }
    const ttlQ = u.searchParams.get('ttl');
    try {
      vpc = { ...(await vpcSet(vpcUrl, { ttlMs: ttlQ == null ? DEFAULT_TTL_MS : Math.max(0, Number(ttlQ) || 0) * 1000, sniff: sniffParam(u.searchParams.get('sniff')) })) };
    } catch (e) {
      const status = e.status ?? httpStatusOf(e);
      res.writeHead(status, { 'Content-Type': 'application/json', ...CORS });
      res.end(JSON.stringify({ error: status === 404 ? `no .vpc at ${vpcUrl.split('?')[0]}` : String(e.message || e), ...(e.detail ?? {}) }));
      return true;
    }
    // The overview of the whole set, when the VPC names one, is placed as a leaf beside the groups, and
    // the file leaves open at the error the overview leaves (&overview=0 drops it, &leafError=<m> sets
    // the error by hand). See planOverview in vpc-live.js and the VPC docs page.
    const plan = await planOverview(vpc.set, vpc.report, { overview: overviewParam(u.searchParams.get('overview')), leafError: leafErrorParam(u.searchParams.get('leafError')), density: geRuleParam(u.searchParams.get('ge')) === 'density' });
    vpc.set = plan.set;
    sets.vpc = vpc.set;
    u = new URL(u.href);
    u.searchParams.set('set', 'vpc');
    const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    const origin = `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const r = vpc.report;
    vpc.extras = { ...r, ...(r.overviews ? { overviews: r.overviews.map((o) => ({ url: o, stream: childUrlFor({ format: 'copc', url: o, crs: vpc.set.entries[0]?.crs }, origin) })) } : {}), ...plan.extras };
    vpc.headers = {
      'X-VPC-Items': String(r.items), 'X-VPC-Streamed': String(r.streamed), 'X-VPC-Skipped': String(r.skipped),
      ...(r.skipped ? { 'X-VPC-Skipped-Reasons': Object.entries(r.skippedReasons).map(([k, n]) => `${n} ${k}`).join('; ').replace(/[^\x20-\x7e]/g, '?') } : {}),
      'Access-Control-Expose-Headers': 'X-VPC-Items, X-VPC-Streamed, X-VPC-Skipped, X-VPC-Skipped-Reasons',
    };
  }

  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const origin = `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  // A &cell= request (a subtree of a cut mosaic) never comes first: the root request has just derived
  // the mosaic's cache key from this same selection. The key is remembered by request (minus &cell=)
  // and reused, instead of being derived again from every item: 0.8 s per subtree at 100 000 items.
  const cell = isTileset ? u.searchParams.get('cell') : null;
  const viewKey = viewKeyOf(u, origin);
  // A VPC's ROOT request reuses it too, for as long as the mosaic lives: the set comes whole from one URL (itself kept
  // a day), so the same request selects the same items, and deriving the key again costs 10 s at 337 206 items.
  const rootMemo = !!vpcUrl && isTileset && !cell;
  const memo = cell || rootMemo ? viewMemo.get(viewKey) : null;
  let key, ttlMs, sel = null, items = null;
  if (memo && Date.now() - memo.at < (rootMemo ? Math.max(VIEW_MEMO_MS, memo.ttlMs) : VIEW_MEMO_MS)) ({ key, ttlMs } = memo);
  else {
    sel = selectChildren(req, u, sets);
    if (sel.error) { res.writeHead(400, CORS); res.end(sel.error); return true; }
    if (isSnapStream && !sel.snap) { res.writeHead(400, CORS); res.end('snap.ndjson needs &snap=<terrain>'); return true; }
    const { nest, bv } = sel;
    ({ ttlMs, items } = sel);
    // &latest=1 needs every dataset's footprint, so it runs after selection, on the cached child roots.
    if (sel.latest) items = await keepLatest(items, ttlMs);
    // &placement=none|frame|curved (or the older &curved=on|off): every /stream child of this server carries it
    // (the ellipsoid placement rule of copc and potree); the child URLs change, so the mosaic cache key does too.
    const pointPlacement = placementParam(u.searchParams.get('placement'), u.searchParams.get('curved'));
    if (pointPlacement) items = items.map((it) => /\/stream\/tileset\.json\?/.test(it.url) ? { ...it, url: `${it.url}&placement=${pointPlacement}` } : it);
    const urls = items.map((it) => it.url);
    // `name` (NAME semantic) falls back to the scene, then to a readable piece of the URL: never a share-link token
    const labels = Object.fromEntries(items.map((it) => [it.url, {
      id: it.id, name: it.name || it.scene || readableNameFromUrl(it.url), description: it.description, project: it.project, scene: it.scene, date: it.date, format: it.fmt, licence: it.licence, kind: it.kind,
      provider: it.provider, attribution: it.attribution, country: it.country ?? null,
    }]));

    // Baked bounds are trusted unless the request forces a re-read (&ttl=0) or changes placement (&placement=, &curved=).
    const known = ttlMs > 0 && !pointPlacement ? Object.fromEntries(items.filter((it) => it.bounds).map((it) => [it.url, it.bounds])) : {};
    // Platform alignments carried by manifest entries (shift, Google / Cesium offsets): leaf transforms.
    const placements = Object.fromEntries(items.filter((it) => it.placement).map((it) => [it.url, it.placement]));
    // Platform scenes (scene:<id>): a snapped mosaic moves the datasets of one scene by one offset. Only in the key of
    // a snapped mosaic, so an unsnapped one keeps its cache entry.
    const snapGroups = sel.snap && !isSnapStream ? Object.fromEntries(items.filter((it) => it.group).map((it) => [it.url, it.group])) : undefined;
    key = JSON.stringify({ urls, nest, ttlMs, bv, labels, snap: isSnapStream ? null : sel.snap, native: sel.native, known, title: sel.title, placements, ...(snapGroups ? { sceneGroups: snapGroups } : {}) });
    if (isTileset && ttlMs > 0) {
      viewMemo.delete(viewKey);
      viewMemo.set(viewKey, { at: Date.now(), key, ttlMs });
      while (viewMemo.size > VIEW_MEMO_MAX) viewMemo.delete(viewMemo.keys().next().value);
    }
  }
  let ts;
  try {
    ts = await aggregateCached(key, ttlMs);
  } catch (e) {
    if (e.status !== 422) throw e;
    res.writeHead(422, { 'Content-Type': 'application/json', ...CORS });
    res.end(JSON.stringify({ error: e.message, ...e.detail,
      hint: 'datasets without a georeference can be placed first: /stream/tileset.json?…&lon=<deg>&lat=<deg>' }));
    return true;
  }

  if (isSnapStream) { await streamSnapOffsets(res, ts, items, sel.snap, ttlMs); return true; }

  if (isIndex) {
    // Same selection and the same cached mosaic as tileset.json, flattened into one row per PLACED
    // dataset: what a client needs for a search box and for "there is data here" markers, without
    // walking the tree or opening a single child. Built from the mosaic's own leaves so positions are
    // exactly what the renderer sees.
    const byUrl = new Map(items.map((it) => [it.url, it]));
    const datasets = [];
    const outlines = [];
    // &max_km=<km> / &min_km=<km>: only the datasets up to / from that wide, those of unknown size left out: the Blender
    // add-on's own filter (it hides the rest by id on tileset.json). The selection already applied it on the baked bounds
    // (children without any are left out there); the placed leaves are checked again by the same rule (footprint's longer
    // side, else the sphere's diameter: aggregate-size.js), as a re-probe (&ttl=0) may have moved a dataset's bounds.
    const sizeQ = sizeRuleOfQuery(u.searchParams);
    const keepSize = sizeQ ? sizeTest(sizeQ) : null;
    const fits = (t) => !keepSize || keepSize(extentKm({ footprint: t.extras?.footprint, sphere: t.boundingVolume?.sphere }));
    (function walk(t, depth = 0) {
      if (t.content?.uri && !fits(t)) { /* outside min_km / max_km */ }
      else if (t.content?.uri && isFootprints) {
        // the ground outlines alone: datasets whose root is a sphere (or in a local frame) have none and are left out
        const it = byUrl.get(t.content.uri) || {};
        if (t.extras?.footprint) outlines.push({ type: 'Feature', id: it.id ?? idOf(t.content.uri), geometry: t.extras.footprint, properties: {
          id: it.id ?? idOf(t.content.uri), name: it.name || readableNameFromUrl(t.content.uri), format: it.fmt || '3dtiles', url: t.content.uri,
          ...(t.extras.heights ? { heights: t.extras.heights } : {}), ...(it.approx ? { placement: it.approx } : {}),
        } });
      } else if (t.content?.uri) {
        const [x, y, z, r] = t.boundingVolume.sphere;
        const [lon, lat, h0] = ecefToLlh(x, y, z);
        const height = h0 + (t.extras?.snap?.dz ?? 0);          // where the dataset IS once snapped
        const it = byUrl.get(t.content.uri) || {};
        datasets.push({
          id: it.id ?? idOf(t.content.uri),
          name: it.name || readableNameFromUrl(t.content.uri), project: it.project, scene: it.scene,
          // `group` is the platform scene when known: datasets sharing one are either a diachronic
          // series (show the latest) or pieces of one site (show them all) — a UI decides which.
          group: it.group ?? null, date: it.date ?? null, ...(it.licence ? { licence: it.licence } : {}),
          // who the data comes from — the library/picker filter on it, and viewers show `attribution`
          provider: it.provider ?? null, set: it.set ?? null, ...(it.attribution ? { attribution: it.attribution } : {}),
          ...countryFields(it.country ?? null),
          // what the dataset is (mesh, points, splats), where its manifest says so: a 3D Tiles source does not tell
          ...(it.kind ? { kind: it.kind } : {}),
          // where a click on it should look, when its own sphere is a poor view (lon, lat, height, radius), and its page
          ...(Array.isArray(it.focus) && it.focus.length === 4 ? { focus: it.focus } : {}), ...(it.page ? { page: it.page } : {}),
          // where the dataset's external root sits in the mosaic: its quadtree cell, and its depth
          ...(t.extras?.cell ? { cell: t.extras.cell } : {}), depth,
          ...(t.extras?.snap ? { snap: t.extras.snap } : {}),
          ...(it.approx ? { placement: it.approx } : {}),
          format: it.fmt || '3dtiles', url: t.content.uri,
          lon: +lon.toFixed(6), lat: +lat.toFixed(6), height: +height.toFixed(1), radius: +r.toFixed(1),
        });
      }
      for (const c of t.children || []) walk(c, depth + 1);
    })(ts.root);
    if (isFootprints) {
      // One Polygon per dataset that has a footprint (RFC 7946, lon/lat degrees, counter-clockwise), the same selection and
      // filters as index.json (set=, format=, max_km=, hide= …): what a map or the Blender add-on draws beside the markers.
      await sendJson(req, res, 200, { 'Content-Type': 'application/geo+json', ...(vpc?.headers ?? {}) }, { type: 'FeatureCollection', features: outlines });
      return true;
    }
    if (isGeojson) {
      // The same rows as a GeoJSON FeatureCollection (RFC 7946: lon, lat, ellipsoidal height in metres),
      // for a GIS, a map library or a Blender add-on that wants the dataset roots as points.
      await sendJson(req, res, 200, { 'Content-Type': 'application/geo+json', ...(vpc?.headers ?? {}) }, {
        type: 'FeatureCollection',
        features: datasets.map(({ lon, lat, height, ...props }) => ({ type: 'Feature', id: props.id, geometry: { type: 'Point', coordinates: [lon, lat, height] }, properties: props })),
      });
      return true;
    }
    // the same counts as the root tileset.json would carry for this request (its &cut= included)
    const cut = cutTree(ts.root, parseCut(u.searchParams.get('cut'), ts.asset.extras.datasets), () => '?cell=');
    await sendJson(req, res, 200, vpc?.headers ?? {}, {
      count: datasets.length, formats: formatsBelow(ts.root), externalTilesets: externalTilesets(cut.root, cut.externals),
      build: ts.asset.extras.build, ...(vpc ? { vpc: vpc.extras } : {}), datasets,
      unplaced: ts.asset.extras.unplaced ?? [], failed: ts.asset.extras.failed ?? [],
    });
    return true;
  }

  // The depth cut (see cutTree): groups past `cut` levels become external tilesets, each this same URL
  // with &cell=<key>; a &cell= request answers with that group as a root, cut the same way. Both are
  // views of the one cached tree, so a set below the threshold is served exactly as before.
  const cutDepth = parseCut(u.searchParams.get('cut'), ts.asset.extras.datasets);
  const self = new URL(u.pathname + u.search, origin);
  if (vpcUrl) self.searchParams.delete('set');               // ?vpc= named the children; ?set=vpc was our own alias
  const uriFor = (k) => { const x = new URL(self.href); x.searchParams.set('cell', k); return x.href; };
  let out = ts;
  if (cell) {
    const node = subtreeOf(ts.root, cell);
    if (!node) { res.writeHead(404, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify({ error: `no group with cell key "${cell}" in this mosaic (keys are in each group's extras.cell)` })); return true; }
    out = subtreeTileset(ts, node, cutDepth, uriFor, cell);
  } else if (cutDepth) {
    const { root, externals } = cutTree(ts.root, cutDepth, uriFor);
    if (externals) out = { ...ts, asset: { ...ts.asset, extras: { ...ts.asset.extras, externalTilesets: externalTilesets(root, externals), cut: { depth: cutDepth, externals } } }, root };
  }
  // the mosaic is cached and shared: a VPC's report (items streamed, skipped and why) goes on a copy
  if (vpc) out = { ...out, asset: { ...out.asset, extras: { ...out.asset.extras, vpc: vpc.extras } } };
  // `&name=` renames the mosaic on a copy too: the cached tree and its key do not know the name.
  const asked = nameParam(u.searchParams);
  if (asked) out = stampName({ ...out }, asked, { className: 'mosaic' });
  await sendJson(req, res, 200, vpc?.headers ?? {}, JSON.stringify(out, childNamer(origin, childOutput(u.searchParams))));
  return true;
}

/**
 * How a dataset's name reaches the tileset its leaf points at: as `&name=` on the leaf's URI, added here, while the
 * answer is written. The tree, the mosaic's cache key and the child-root, snap and placement caches (some kept on
 * disk) all hold the child URL WITHOUT a name: a name there would empty them at the next deploy and keep a dataset
 * twice, once named and once not. Only children served by this server get it (/stream, /tiles, /convert, /proxy,
 * which read it and never pass it on); a tileset on another host is asked exactly what the manifest says.
 * Left out when the child would find the same name itself (its file's name), which keeps a 100 000-file VPC small.
 */
const OWN_CHILD = /^\/(?:(?:stream|tiles|convert|proxy)\/tileset\.json|proxy)\?/;
function childNamer(origin, output = null) {
  return function (k, v) {
    if (k !== 'content' || !v || typeof v.uri !== 'string' || this.metadata?.class !== 'dataset') return v;
    let uri = output && v.uri.startsWith(origin) ? withOutput(v.uri, v.uri.slice(origin.length), output) : v.uri;
    const name = this.metadata.properties?.name;
    if (name && uri.startsWith(origin) && OWN_CHILD.test(uri.slice(origin.length)) && !nameIsInUrl(name, uri)) uri = withNameParam(uri, name);
    return uri === v.uri ? v : { ...v, uri };
  };
}

/**
 * What shapes the tiles (tile-output.js), asked of the mosaic and passed on to the datasets this server streams, so
 * that a client asks once for the whole set: `&lean=` and `&transform=` on /aggregate/tileset.json. A mosaic only
 * hands out its children's URLs, so without this a client could not have them (the Blender add-on asks `lean` by what
 * it reads, and `transform=meshopt`).
 *
 *   /stream, /tiles, /convert children: `transform=` (meshopt, draco, ktx, ktx-uastc, decompress with its `tex`) and
 *     `lean=1`. `lean=normals` is taken as `lean=1` there: a lean stream tile keeps its feature ids already;
 *   /buildings children: `lean=1|normals|ids` as asked, and `transform=meshopt` (the only one /buildings takes).
 *
 * A child that says one of them already keeps its own. Children on another host are asked exactly what the
 * manifest says. Added when the mosaic is written, as the names are: the cached tree, its key and the child-root
 * caches (on disk) keep the URLs without them, so asking for meshopt reads nothing again. A cut mosaic's &cell=
 * subtrees are this same request with &cell=, so they pass them on too. Null when the request asks for neither.
 */
export function childOutput(sp) {
  const lean = sp.get('lean'), transform = sp.get('transform');
  const asStream = new URLSearchParams(sp);
  if (lean === 'normals') asStream.set('lean', '1');
  const stream = outputQuery(asStream).slice(1);
  const buildings = [['1', 'normals', 'ids'].includes(lean) ? `lean=${lean}` : '', transform === 'meshopt' ? 'transform=meshopt' : ''].filter(Boolean).join('&');
  return stream || buildings ? { stream, buildings } : null;
}
const STREAM_CHILD = /^\/(?:stream|tiles|convert)\/tileset\.json\?/;
const BUILDINGS_CHILD = /^\/buildings\/tileset\.json(?:\?|$)/;
/** `uri` (`path` is it without the origin) with the output parameters its kind takes and does not say already. */
function withOutput(uri, path, output) {
  const q = STREAM_CHILD.test(path) ? output.stream : BUILDINGS_CHILD.test(path) ? output.buildings : '';
  if (!q) return uri;
  const has = (key) => new RegExp(`[?&]${key}=`).test(uri);
  const add = q.split('&').filter((kv) => !has(kv.split('=')[0]) && !(kv.startsWith('tex=') && has('transform')));
  return add.length ? `${uri}${uri.includes('?') ? '&' : '?'}${add.join('&')}` : uri;
}

/**
 * Whether a /stream child would name itself after the same file anyway: `name` is its source file's name or stem,
 * and the format holds no name of its own (a Potree cloud may, so it is always told).
 */
function nameIsInUrl(name, uri) {
  if (!uri.includes('/stream/tileset.json?') || !/[?&]format=(?!potree(&|$))/.test(uri)) return false;
  const m = /[?&]url=([^&]*)/.exec(uri);
  if (!m) return false;
  let file;
  try { file = decodeURIComponent(decodeURIComponent(m[1]).split(/[?#]/)[0].split('/').pop()); } catch { return false; }
  return file === name || sourceName(file) === name;
}

// The mosaic cache key a request derived, by request: what a &cell= subtree request reuses (see handleAggregate).
const VIEW_MEMO_MS = 10 * 60 * 1000;
const VIEW_MEMO_MAX = 16;
const viewMemo = new Map();                        // origin + path + query without &cell= → { at, key, ttlMs }
const viewKeyOf = (u, origin) => `${origin}${u.pathname}?${[...u.searchParams].filter(([k]) => k !== 'cell' && k !== NAME_PARAM).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('&')}`;

/** Stable short id of a child — hashed from its SOURCE url, so it survives a change of server origin. */
const idOf = (x) => createHash('sha1').update(x).digest('hex').slice(0, 10);

/**
 * "2012" → ["2012-01-01", "2012-12-31"]; "2015-10" → ["2015-10-01", "2015-10-31"]; an ISO 8601
 * interval "2021-01-01/2025-01-01" (a multi-year national campaign) → its two ends.
 */
function dateSpan(d) {
  const slash = String(d).indexOf('/');
  if (slash > 0) return [dateSpan(d.slice(0, slash))[0], dateSpan(d.slice(slash + 1))[1]];
  const [y, m, day] = String(d).split('-');
  if (day) return [d, d];
  if (m) return [`${y}-${m}-01`, `${y}-${m}-31`];
  return [`${y}-01-01`, `${y}-12-31`];
}

/**
 * &latest=1 — among datasets covering the SAME ground at different dates, keep only the newest.
 *
 * "Same ground" is geometric, not a naming rule: centres closer than 0.3× the larger radius and radii
 * within a factor of two. That separates a yearly re-scan of one site (Mes Aynak 2010…2022) from a
 * detail capture nested in a wider one (Piazza San Marco inside the Venice airborne scan, which has
 * a hole cut for it and must stay). Undated datasets are never superseded: there is nothing to compare.
 */
async function keepLatest(items, ttlMs) {
  const dated = items.filter((it) => it.date);
  const infos = await pooledSettled(dated, (it) => it.bounds && ttlMs > 0 ? Promise.resolve(it.bounds) : childInfo(infoKey(it.url), ttlMs));
  const pts = dated.map((it, i) => ({ it, date: it.date, s: infos[i].status === 'fulfilled' ? infos[i].value.sphere : null })).filter((p) => p.s);
  const dropped = supersededSet(pts);
  return items.filter((it) => !dropped.has(it));
}

/** The `it`s of `pts` ([{ it, s: sphere, date }]) that a newer capture of the same ground supersedes. */
function supersededSet(pts) {
  const parent = pts.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i].s, b = pts[j].s;
      const rMax = Math.max(a[3], b[3]), rMin = Math.min(a[3], b[3]);
      if (rMin < rMax / 2) continue;
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.3 * rMax) parent[find(i)] = find(j);
    }
  }
  // Superseded = ended before the newest capture STARTED. Comparing start to end keeps mixed precision
  // honest: "2022-05" and "2022-05-19" overlap, so neither replaces the other.
  const newest = new Map();
  pts.forEach((p, i) => {
    const r = find(i), start = dateSpan(p.date)[0];
    if (!newest.has(r) || start > newest.get(r)) newest.set(r, start);
  });
  return new Set(pts.filter((p, i) => dateSpan(p.date)[1] < newest.get(find(i))).map((p) => p.it));
}

/**
 * Resolve ?set= / ?url= / ?urls= plus &format= / &only= / &exclude= into the child list. Shared by
 * tileset.json and index.json so the two can never disagree about which datasets a URL means.
 */
function selectChildren(req, u, sets) {
  // ?set=<name> expands to a curated or local list; it composes with ?url= so you can add your own
  // dataset to a demo mosaic without retyping the other 33.
  const setName = u.searchParams.get('set');
  if (setName && !sets[setName]) return { error: `unknown set "${setName}" — try one of: ${listedSets(sets).join(', ')}` };
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const origin = `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  // Every /stream child of a mosaic opens lazily: a child is never asked for cache=hierarchy, which
  // drains the whole hierarchy before the root answers (183 s and over 300 s for two Iconem share
  // links, cold) — for every dataset the client merely sees from afar.
  //   &cache=none (default) [&prefetch=N]  children cache=none, prefetching N levels (/stream's default 1)
  //   &cache=hierarchy                      children cache=refine: nothing prefetched at open; the first
  //                                         tile request below a child's root drains that child's whole
  //                                         hierarchy in the background. Only datasets someone zooms
  //                                         into are drained, and no request waits on it.
  const wantsHierarchy = /^(hierarchy|refine)$/.test(u.searchParams.get('cache') || '');
  const prefetchQ = u.searchParams.has('prefetch') ? Math.trunc(Number(u.searchParams.get('prefetch')) || 0) : null;
  // &direct=1: a member readable at its own address is handed out there; any other is marked and left out below
  const direct = isDirect(u.searchParams);
  const childUrl = (e) => (direct ? (readableDirect(e, direct) ? e.url : null)
    : wantsHierarchy ? childUrlFor(e, origin, 'refine') : childUrlFor(e, origin, 'none', prefetchQ));
  // `bounds` ({ sphere, geometricError, native? }) baked into a manifest entry: the mosaic places the
  // dataset without fetching its root (scripts/aggregate-bake-bounds.mjs writes them).
  const boundsOf = (e) => (e.bounds && Array.isArray(e.bounds.sphere) && e.bounds.sphere.length === 4 ? e.bounds : null);
  // `placement` on an entry (api-rectangle | api-scene-point | api-shared-frame): a local-frame dataset put on the globe
  // from its platform's rectangle or pin (scripts/lib/iconem-local-placement.mjs), approximate: said in index.json
  const approxOf = (e) => (typeof e.placement === 'string' && e.placement ? e.placement : null);

  // Each child carries the text filters match against. For share links that must include the dataset
  // NAME: a share URL is an opaque token (/s/<token>/cloud.js), so `only=_d2024` could never match it.
  // Each also knows its source FORMAT, so `&format=` can split one mosaic into per-format variants,
  // and a display NAME for the index.
  const set = setName ? sets[setName] : null;
  const labelByUrl = new Map((set && !set.manifest ? set.entries : []).map((e) => [e.url, e.label || e.id]));
  const fromManifest = (entries, m) => entries.map((e) => ({ id: idOf(e.url), url: childUrl(e), fmt: e.format || '3dtiles', bounds: boundsOf(e), placement: placementOf(e), approx: approxOf(e),
        name: entryName(e), description: e.description, project: e.project, scene: e.scene, date: e.date ?? null, licence: e.licence, kind: e.kind, focus: e.focus, page: e.page,
        provider: e.provider ?? m.provider ?? null, attribution: e.attribution ?? m.attribution ?? null, set: m.name, country: countryOf(e),
        group: e.sceneId != null ? `scene:${e.sceneId}` : e.scene ? `scene:${e.project ?? ''}/${e.scene}` : null,
        text: [e.url, entryName(e), e.project, e.scene, e.date, e.provider ?? m.provider].filter(Boolean).join(' ') }));
  const fromSet = !set ? [] : set.manifest
    ? set.entries.map((e) => ({ id: idOf(e.url), url: childUrl(e), fmt: e.format || '3dtiles', bounds: boundsOf(e), placement: placementOf(e), approx: approxOf(e),
        name: entryName(e), description: e.description, project: e.project, scene: e.scene, date: e.date ?? null, licence: e.licence, kind: e.kind, focus: e.focus, page: e.page,
        provider: e.provider ?? set.provider ?? null, attribution: e.attribution ?? set.attribution ?? null, set: setName, country: countryOf(e),
        group: e.sceneId != null ? `scene:${e.sceneId}` : e.scene ? `scene:${e.project ?? ''}/${e.scene}` : null,
        text: [e.url, entryName(e), e.project, e.scene, e.date, e.provider ?? set.provider].filter(Boolean).join(' ') }))
    : [
        // a code-set entry with a `format` is a point cloud: wrapped by /stream like a manifest entry
        ...set.entries.map((e) => ({ id: idOf(e.url), url: direct || e.format || e.upgrade ? childUrl(e) : e.url, fmt: e.format || '3dtiles', bounds: boundsOf(e), name: e.label || e.id,
          provider: e.provider ?? null, attribution: e.attribution ?? null, set: setName, country: countryOf(e),
          text: [e.url, e.label, e.provider].filter(Boolean).join(' ') })),
        // code sets may pull in public manifests (the world set includes Aerometrex, through /proxy)
        ...(set.include || []).flatMap((name) => (sets[name]?.manifest ? fromManifest(includedEntries(set, sets, name), { ...sets[name], name }) : [])),
      ];
  // A `&name=` on a child URL of this server is its label, not part of what it is: taken off the URL (the identity
  // every cache is keyed by) and put back when the mosaic is written (childNamer).
  const adhoc = (given) => {
    const { url: x, name } = splitChildName(given, origin);
    return { id: idOf(x), url: x, fmt: formatOfUrl(x), name: name ?? readableNameFromUrl(x) ?? undefined, text: x };
  };
  let items = [
    ...fromSet,
    ...u.searchParams.getAll('url').map(adhoc),
    ...(u.searchParams.get('urls') || '').split(',').map(s => s.trim()).filter(Boolean).map(decodeURIComponent).map(adhoc),
  ];
  if (!items.length) return { error: `missing ?urls=<u1>,<u2>,… (each URL-encoded), repeated ?url=, or ?set=<${listedSets(sets).join('|')}>` };

  // ── selection ──────────────────────────────────────────────────────────────────────────────────
  //
  // Overlapping captures are the motivating case: a site re-scanned yearly gives N tilesets covering
  // the SAME ground, and you usually want one. Filtering happens here rather than client-side so the
  // emitted tileset genuinely contains only the chosen datasets — the URL is the whole state, which
  // means a filtered view is still a plain 3D Tiles endpoint you can paste into Unreal.
  //
  // Matching is a case-insensitive substring over the child URL, repeatable, `only` before `exclude`.
  // Substring rather than regex on purpose: these go in query strings that people edit by hand.
  // &format=potree|copc|ept|3dtiles (repeatable) — "only the 3D Tiles", "only the point clouds", … without
  // maintaining a manifest per variant.
  const formats = u.searchParams.getAll('format').flatMap(s => s.split(',')).map(s => s.trim().toLowerCase()).filter(Boolean);
  if (formats.length) items = items.filter(it => formats.includes(it.fmt));
  // &upgrade=0: leave out the 3D Tiles whose tiles are glTF 1.0 (entries marked `upgrade: true`, served through the
  // /3dtiles-tools upgrade route): only what cesium-native loads as it is. Also an added ?url= of that route.
  if (isNoUpgrade(u.searchParams)) items = items.filter((it) => !UPGRADE_CHILD.test(it.url));
  // &direct=1: members only this server can read are out (an added ?url= stays as given)
  if (direct) items = items.filter((it) => it.url != null);
  const only = u.searchParams.getAll('only').filter(Boolean).map(s => s.toLowerCase());
  const exclude = u.searchParams.getAll('exclude').filter(Boolean).map(s => s.toLowerCase());
  if (only.length) items = items.filter(it => only.some(s => it.text.toLowerCase().includes(s)));
  if (exclude.length) items = items.filter(it => !exclude.some(s => it.text.toLowerCase().includes(s)));
  // &hide=<id> (repeatable / comma-separated) — the ids index.json reports; what a show/hide picker sets.
  const hide = new Set(u.searchParams.getAll('hide').flatMap(s => s.split(',')).map(s => s.trim()).filter(Boolean));
  if (hide.size) items = items.filter(it => !hide.has(it.id));
  // &id=<id> (repeatable / comma-separated) — the opposite: keep only these datasets. One member of a set as a 3D Tiles
  // tileset whose address names no source URL (a share link stays inside the set): what a STAC item's asset points to.
  const ids = new Set(u.searchParams.getAll('id').flatMap(s => s.split(',')).map(s => s.trim()).filter(Boolean));
  if (ids.size) items = items.filter(it => ids.has(it.id));
  // &from= / &to= (YYYY, YYYY-MM or YYYY-MM-DD) keep datasets whose capture date overlaps the range.
  // Undated datasets are kept — a timeline must not silently empty a mosaic that is half undated.
  const from = u.searchParams.get('from'), to = u.searchParams.get('to');
  if (from) items = items.filter(it => !it.date || dateSpan(it.date)[1] >= dateSpan(from)[0]);
  if (to) items = items.filter(it => !it.date || dateSpan(it.date)[0] <= dateSpan(to)[1]);
  // Size: a size-split set's own rule (`size`, on the set's entries only: an added ?url= is kept), then &min_km= / &max_km=
  // on every child, both measured on the baked bounds (aggregate-size.js). The query leaves out children of unknown size.
  const sizeOf = (it) => (it.bounds ? extentKm(it.bounds) : null);
  if (set?.size) { const keep = sizeTest(set.size); const ofSet = new Set(fromSet); items = items.filter((it) => !ofSet.has(it) || keep(sizeOf(it))); }
  const sizeQ = sizeRuleOfQuery(u.searchParams);
  if (sizeQ) { const keep = sizeTest(sizeQ); items = items.filter((it) => keep(sizeOf(it))); }
  if (!items.length) return { error: `no children left after format=[${formats}] only=[${only}] exclude=[${exclude}] hide=${hide.size} id=${ids.size} from=${from ?? ''} to=${to ?? ''}`
    + (set?.size || sizeQ ? ` size=${JSON.stringify({ ...set?.size, ...sizeQ })}` : '') };
  const nest = u.searchParams.get('nest') ?? 'auto';
  // &ttl=<seconds>; ttl=0 bypasses the cache entirely (both the mosaic and its child roots), which is
  // what you want while iterating on a dataset that is actively being re-tiled.
  const ttlParam = u.searchParams.get('ttl');
  const ttlMs = ttlParam == null ? DEFAULT_TTL_MS : Math.max(0, Number(ttlParam) || 0) * 1000;
  const bv = BV_MODES.includes(u.searchParams.get('bv')) ? u.searchParams.get('bv') : DEFAULT_BV;
  const snapParam = u.searchParams.get('snap');
  const snap = !snapParam || snapParam === '0' ? null : TERRAINS[snapParam] ? snapParam : 'mapterhorn-ellipsoid';
  const latest = ['1', 'true'].includes(u.searchParams.get('latest') ?? '');
  // &native=1: leaves also carry their source (Potree …) for renderers that read it directly
  const native = ['1', 'true'].includes(u.searchParams.get('native') ?? '');
  // the mosaic's name in `tileset.metadata`: a manifest's own label (never its file name), a code set's label
  const title = set ? { name: set.title ?? (set.manifest ? null : set.label), description: set.description,
    provider: set.provider, attribution: set.attribution } : null;
  return { items, nest, ttlMs, bv, latest, snap, native, title };
}

/** A child URL of this server given with `&name=` → the URL without it, and the name. Any other URL is left as it is. */
function splitChildName(x, origin) {
  if (!x.startsWith(origin) || !OWN_CHILD.test(x.slice(origin.length)) || !/[?&]name=/.test(x)) return { url: x, name: null };
  let name = null;
  try { name = nameParam(new URL(x).searchParams); } catch { /* left unnamed */ }
  return { url: x.replace(/&name=[^&]*/g, '').replace(/\?name=[^&]*&?/, '?'), name };
}

/** A manifest entry's display name: `name`, else `label`, else `title`. */
function entryName(e) {
  for (const k of ['name', 'label', 'title']) if ((typeof e[k] === 'string' && e[k].trim()) || typeof e[k] === 'number') return String(e[k]).trim();
  return undefined;
}

/** Internals exposed for scripts/debug-aggregate-nesting.mjs. */
export const __test = { cellBounds, SCHEMES, infoKey, viewKeyOf, childNamer, childOutput, splitChildName, childUrlFor, selectChildren };

/**
 * For scripts/aggregate-bake-bounds.mjs: the bounds /aggregate would compute for a manifest entry, via
 * a running server's /stream at `origin` (and the persisted child-root cache, so a warm cache bakes
 * without a single request). `fresh` re-probes.
 */
export async function probeEntryBounds(entry, origin, { fresh = false } = {}) {
  return childInfo(entryProbeUrl(entry, origin), fresh ? 0 : DEFAULT_TTL_MS);
}

/** The URL a manifest entry is read at for its bounds: the tileset itself, or this server's /stream (and /proxy) of it. */
export function entryProbeUrl(entry, origin) {
  return infoKey((entry.format || '3dtiles') === '3dtiles' && !entry.proxy && !entry.share ? entry.url : childUrlFor(entry, origin));
}
