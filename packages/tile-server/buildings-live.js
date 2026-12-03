/**
 * buildings-live.js — buildings made on request: **Overture Maps footprints → OGC 3D Tiles**, extruded when a tile
 * is asked for, so any 3D Tiles client gets city-wide buildings without a preprocessing step.
 *
 *   GET /buildings/tileset.json[?release=<YYYY-MM-DD.N>][&terrain=<id>|none][&dz=<m>][&roofs=flat]
 *                              [&colors=plain][&facade=<rrggbb>][&parents=thin|none][&transform=meshopt]
 *   GET /buildings/<z>/<x>/<y>.json   the external tileset under a cut tile (zooms 2, 5, 8, 11)
 *   GET /buildings/<z>/<x>/<y>.glb    one tile's buildings (zooms 12 to 14)
 *
 * The source is Overture's buildings PMTiles (buildings/source.js): one range read per tile. The tree is explicit
 * over the Web Mercator grid and built lazily (buildings/tileset.js). A tile's footprints become walls and a roof
 * standing on terrain (buildings/footprints.js, mesh.js), written as a GLB with a feature id per building and an
 * attribute table (buildings/glb.js). The work runs on a tile worker when TILED_WORKERS is set.
 *
 * `&dz=<m>` lifts (or lowers) every building: for a client whose own terrain sits higher or lower than the one
 * used here. It is the same parameter as on /stream; there it moves a placed dataset along one normal, here each
 * building along its own, since this tileset is the whole globe and has no single frame (hence no
 * `asset.extras.georeference` either: each tile carries its own transform).
 *
 * A release of Overture never changes. A tileset asked for without `release` resolves the latest one and names it
 * in every URI it hands out, so fragments and tiles are cached for good (`immutable`), by the client and here.
 *
 * Licence: Overture's buildings theme is ODbL (OpenStreetMap and others). The attribution is in the tileset's and
 * every tile's `asset.copyright`.
 */
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { CORS, sendErr, sizedLru, tilePoolFor, runTileTaskOr } from '../core/index.js';
import { TERRAINS, terrainPatch } from '../core/terrain.js';
import { isTile } from './buildings/grid.js';
import { latestRelease, isRelease, hasBuildings, tileEntry, tileBytes, MAX_ZOOM } from './buildings/source.js';
import { buildFragment, CUTS, MIN_CONTENT_ZOOM } from './buildings/tileset.js';
import { buildingsTileTask, BUILDINGS_TASKS } from './buildings/tile-task.js';
import { ATTRIBUTION } from './buildings/glb.js';
import { nameParam, stampName } from './tileset-name.js';

/** What the root tileset is called (tileset-name.js); `&name=` on the request replaces it. */
const BUILDINGS_NAME = 'Buildings (Overture Maps)';

const gzipAsync = promisify(gzip);

export const DEFAULT_TERRAIN = 'mapterhorn-ellipsoid';
const FOREVER = { 'Cache-Control': 'public, max-age=31536000, immutable' };
const AN_HOUR = { 'Cache-Control': 'public, max-age=3600' };

const tiles = sizedLru(256 * 1024 * 1024);       // finished GLBs (and their gzip), by release, tile and options
const fragments = sizedLru(32 * 1024 * 1024);    // tileset JSON text
const patches = sizedLru(64 * 1024 * 1024);      // terrain patches of fragment roots

const one = (u, name, values) => {
  const v = u.searchParams.get(name) || values[0];
  if (!values.includes(v)) throw Object.assign(new Error(`unknown ${name} "${v}" — ${values.join(', ')}`), { status: 400 });
  return v;
};

/**
 * What a request asks for: { release, named, terrain, dz, roofs, colors, facade, parents, meshopt, query }; throws a
 * 400 on a bad value. `terrain=none` is `wgs84`: no elevation tile is fetched, buildings stand on the ellipsoid.
 */
async function options(u) {
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
  const asked = u.searchParams.get('release');
  if (asked && asked !== 'latest' && !isRelease(asked)) throw bad(`release "${asked}" is not an Overture release (YYYY-MM-DD.N), nor "latest"`);
  const named = !!asked && asked !== 'latest';
  const release = named ? asked : await latestRelease();
  const terrainAsked = u.searchParams.get('terrain') || DEFAULT_TERRAIN, terrain = terrainAsked === 'none' ? 'wgs84' : terrainAsked;
  if (!TERRAINS[terrain]) throw bad(`unknown terrain "${terrain}" — none, ${Object.keys(TERRAINS).join(', ')}`);
  const transform = u.searchParams.get('transform') || '';
  if (transform && transform !== 'meshopt') throw bad(`unknown transform "${transform}" — meshopt`);
  const dz = u.searchParams.has('dz') ? Number(u.searchParams.get('dz')) : 0;
  if (!Number.isFinite(dz) || Math.abs(dz) > 10000) throw bad('dz is a number of metres');
  const roofs = one(u, 'roofs', ['shaped', 'flat']) !== 'flat';
  const colors = one(u, 'colors', ['source', 'plain']) !== 'plain';
  const facade = (u.searchParams.get('facade') || '').replace(/^#/, '').toLowerCase();
  if (facade && !/^[0-9a-f]{6}$/.test(facade)) throw bad('facade is a colour as rrggbb');
  const parents = one(u, 'parents', ['full', 'thin', 'none']);
  // every URI below the root names the release, so what it points to never changes
  const query = `?release=${release}` + (terrain !== DEFAULT_TERRAIN ? `&terrain=${terrain}` : '') + (dz ? `&dz=${dz}` : '') + (roofs ? '' : '&roofs=flat')
    + (colors ? '' : '&colors=plain') + (facade ? `&facade=${facade}` : '') + (parents !== 'full' ? `&parents=${parents}` : '') + (transform ? `&transform=${transform}` : '');
  return { release, named, terrain, dz, roofs, colors, facade, parents, meshopt: transform === 'meshopt', query };
}

async function fragmentText(z, x, y, o) {
  const text = await fragments(`${o.query}|${z}/${x}/${y}`, async () => {
    const flat = !!TERRAINS[o.terrain].flat;
    // ground heights for the tile regions, where tiles are small enough for it to matter
    const patch = !flat && z >= 8 ? await patches(`${o.terrain}|${z}/${x}/${y}`, () => terrainPatch(o.terrain, z, x, y, { cells: 128, margin: 2, own: true }).catch(() => null), (p) => p?.heights.byteLength ?? 0) : null;
    const ts = await buildFragment({ z, x, y, query: o.query, flat, patch, dz: o.dz,
      has: (tz, tx, ty) => hasBuildings(o.release, tz, tx, ty),
      hasContent: async (tz, tx, ty) => o.parents !== 'none' && !!(await tileEntry(o.release, tz, tx, ty)),
      extras: { source: 'Overture Maps buildings', release: o.release, license: 'ODbL-1.0', attribution: ATTRIBUTION, terrain: o.terrain } });
    if (ts && z === 0) stampName(ts, BUILDINGS_NAME);   // the root only: the tilesets below it are its parts
    return ts ? JSON.stringify(ts) : '';
  });
  return text || null;
}

/** One tile: { glb, gz } (gz filled on first use), or null when the archive has no such tile. */
function tile(z, x, y, o) {
  return tiles(`${o.query}|${z}/${x}/${y}`, async () => {
    const [mvt, patch] = await Promise.all([
      tileBytes(o.release, z, x, y),
      terrainPatch(o.terrain, z, x, y, { own: true }).catch((e) => { console.warn(`[buildings] terrain for ${z}/${x}/${y}: ${e.message}; on the ellipsoid`); return null; }),
    ]);
    if (!mvt) return null;
    const args = { mvt, z, x, y, patch, dz: o.dz, roofs: o.roofs, colors: o.colors, facade: o.facade, thin: o.parents === 'thin', meshopt: o.meshopt, release: o.release };
    const here = () => buildingsTileTask(args);
    const pool = tilePoolFor(BUILDINGS_TASKS);
    const out = pool ? await runTileTaskOr(pool, BUILDINGS_TASKS, 'buildingsTileTask', args, undefined, here) : await here();
    return { glb: Buffer.from(out.buffer, out.byteOffset, out.byteLength), gz: null };
  }, (v) => (v ? v.glb.length * 1.3 : 0));
}

const acceptsGzip = (req) => /\bgzip\b/.test(req.headers['accept-encoding'] || '');

/** Try to handle a /buildings/* request. Returns true iff it owned the response. */
export async function handleBuildings(req, res, u) {
  if (!u.pathname.startsWith('/buildings/')) return false;
  try {
    const o = await options(u);
    const lasting = o.named ? FOREVER : AN_HOUR;

    if (u.pathname === '/buildings/tileset.json') {
      const text = await fragmentText(0, 0, 0, o);
      if (!text) { sendErr(res, 404, 'no buildings in this release'); return true; }
      // the root names the release it resolved: it may change when Overture publishes
      res.writeHead(200, { 'Content-Type': 'application/json', ...CORS, ...lasting });
      const asked = nameParam(u.searchParams);   // not in `o.query`: the kept text and the URIs below are the same under any name
      res.end(asked ? JSON.stringify(stampName(JSON.parse(text), asked)) : text); return true;
    }

    const m = /^\/buildings\/(\d+)\/(\d+)\/(\d+)\.(json|glb)$/.exec(u.pathname);
    if (!m) { sendErr(res, 404, 'not found — /buildings/tileset.json, /buildings/<z>/<x>/<y>.json, /buildings/<z>/<x>/<y>.glb'); return true; }
    const z = +m[1], x = +m[2], y = +m[3];
    if (!isTile(z, x, y)) { sendErr(res, 404, 'no such tile'); return true; }

    if (m[4] === 'json') {
      if (!CUTS.includes(z)) { sendErr(res, 404, `tilesets start at zooms ${CUTS.join(', ')}`); return true; }
      const text = await fragmentText(z, x, y, o);
      if (!text) { sendErr(res, 404, 'no buildings under this tile'); return true; }
      res.writeHead(200, { 'Content-Type': 'application/json', ...CORS, ...lasting });
      res.end(text); return true;
    }

    if (z < MIN_CONTENT_ZOOM || z > MAX_ZOOM) { sendErr(res, 404, `building tiles are at zooms ${MIN_CONTENT_ZOOM} to ${MAX_ZOOM}`); return true; }
    if (z < MAX_ZOOM && o.parents === 'none') { sendErr(res, 404, 'parents=none: only zoom 14 has tiles'); return true; }
    const t = await tile(z, x, y, o);
    if (!t) { sendErr(res, 404, 'no buildings in this tile'); return true; }
    const head = { 'Content-Type': 'model/gltf-binary', ...CORS, ...lasting, Vary: 'Accept-Encoding' };
    // an uncompressed tile is mostly floats that gzip to a quarter; a meshopt one is left as it is
    if (!o.meshopt && t.glb.length > 4096 && acceptsGzip(req)) {
      const gz = await (t.gz ??= gzipAsync(t.glb, { level: 5 }));
      res.writeHead(200, { ...head, 'Content-Encoding': 'gzip', 'Content-Length': gz.length });
      res.end(gz); return true;
    }
    res.writeHead(200, { ...head, 'Content-Length': t.glb.length });
    res.end(t.glb);
  } catch (e) {
    if (!e.status) console.error('[buildings]', e.message);
    if (!res.headersSent) sendErr(res, e.status || 502, e.message); else res.end();
  }
  return true;
}
