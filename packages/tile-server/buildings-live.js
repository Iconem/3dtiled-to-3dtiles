/**
 * buildings-live.js — buildings made on request: **Overture Maps footprints → OGC 3D Tiles**, extruded when a tile
 * is asked for, so any 3D Tiles client gets city-wide buildings without a preprocessing step.
 *
 *   GET /buildings/tileset.json[?release=<YYYY-MM-DD.N>][&terrain=<id>|none][&dz=<m>][&roofs=flat]
 *                              [&colors=plain][&facade=<rrggbb>][&parents=thin|none][&transform=meshopt][&lean=1|normals|ids][&landmarks=1|all][&landmarks_lod=low]
 *                              [&source=<template with {z}/{x}/{y} | TileJSON URL>&bbox=<w,s,e,n>
 *                               [&layer=][&minzoom=][&maxzoom=][&buffer=][&height=][&height_attr=][&min_height_attr=][&attribution=]]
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
 * `&lean=1` leaves the normals, the feature ids and the attribute table out of every tile (`normals` or `ids`: one
 * of the two): 16 bytes per vertex instead of 32, for a client that shades faces itself and picks no building.
 * Blender does; CesiumJS draws a tile without normals unlit.
 *
 * `&landmarks=1` puts the models of Open Landmarks in place of the footprints they replace (buildings/landmarks.js),
 * in the full-detail tiles: the reviewed ones; `all` those in review too. `&landmarks_lod=low` takes their lighter version. Their list may change, so nothing is then `immutable`.
 *
 * A release of Overture never changes. A tileset asked for without `release` resolves the latest one and names it
 * in every URI it hands out, so fragments and tiles are cached for good (`immutable`), by the client and here.
 *
 * `&source=` reads the footprints from another vector tile source instead (buildings/xyz-source.js): an XYZ template
 * with `&bbox=`, or a TileJSON. Such a source may change, so nothing of
 * it is `immutable`: every answer is kept for an hour, by the client and here.
 *
 * Every tileset below the root says so: `asset.extras.part = { of: <root name>, z, x, y }`. A client that lists
 * datasets then knows a piece of one from a dataset.
 *
 * Licence: Overture's buildings theme is ODbL (OpenStreetMap and others). The attribution is in the tileset's and
 * every tile's `asset.copyright`.
 */
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { CORS, sendErr, sizedLru, tilePoolFor, runTileTaskOr } from '../core/index.js';
import { TERRAINS, terrainPatch } from '../core/terrain.js';
import { isTile, BUFFER } from './buildings/grid.js';
import { latestRelease, isRelease, hasBuildings, tileEntry, tileBytes, MAX_ZOOM } from './buildings/source.js';
import { buildFragment, CUTS, MIN_CONTENT_ZOOM } from './buildings/tileset.js';
import { buildingsTileTask, BUILDINGS_TASKS } from './buildings/tile-task.js';
import { ATTRIBUTION, writeBuildingsGlb } from './buildings/glb.js';
import { parseSource, resolveSource, sourceTile, tileMeetsBbox, sourceCopyright, MAX_FEATURES } from './buildings/xyz-source.js';
import { landmarksFor, landmarksCredit } from './buildings/landmarks.js';
import { nameParam, stampName, NAME_PARAM } from './tileset-name.js';

/** What the root tileset is called (tileset-name.js); `&name=` on the request replaces it. */
const BUILDINGS_NAME = 'Buildings (Overture Maps)';

const gzipAsync = promisify(gzip);

export const DEFAULT_TERRAIN = 'mapterhorn-ellipsoid';
const FOREVER = { 'Cache-Control': 'public, max-age=31536000, immutable' };
const AN_HOUR = { 'Cache-Control': 'public, max-age=3600' };
const A_MINUTE = { 'Cache-Control': 'public, max-age=60' };   // a tile built without something it asked for
const HOUR_MS = 3600 * 1000;

const tiles = sizedLru(256 * 1024 * 1024);       // finished GLBs (and their gzip), by release, tile and options
const fragments = sizedLru(32 * 1024 * 1024);    // tileset JSON text
const patches = sizedLru(64 * 1024 * 1024);      // terrain patches of fragment roots

const one = (u, name, values) => {
  const v = u.searchParams.get(name) || values[0];
  if (!values.includes(v)) throw Object.assign(new Error(`unknown ${name} "${v}" — ${values.join(', ')}`), { status: 400 });
  return v;
};

/**
 * What a request asks for: { release, named, terrain, dz, roofs, colors, facade, parents, meshopt, normals, ids, query }; throws a
 * 400 on a bad value. `terrain=none` is `wgs84`: no elevation tile is fetched, buildings stand on the ellipsoid.
 */
async function options(u) {
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
  const asked = u.searchParams.get('release');
  // another source than Overture: no release, and nothing of it is kept for good
  const parsed = parseSource(u.searchParams);
  const source = parsed ? await resolveSource(parsed) : null;
  if (!source && asked && asked !== 'latest' && !isRelease(asked)) throw bad(`release "${asked}" is not an Overture release (YYYY-MM-DD.N), nor "latest"`);
  const named = !source && !!asked && asked !== 'latest';
  const release = source ? null : named ? asked : await latestRelease();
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
  const lean = one(u, 'lean', ['0', '1', 'normals', 'ids']);
  const asLandmarks = one(u, 'landmarks', ['0', '1', 'all']), lod = one(u, 'landmarks_lod', ['detail', 'low']);
  const landmarks = asLandmarks === '0' ? null : { channel: asLandmarks === 'all' ? 'preview' : 'latest', lod };
  // a source's coarse tiles are read only when asked for
  const parents = source ? one(u, 'parents', ['none', 'full', 'thin']) : one(u, 'parents', ['full', 'thin', 'none']);
  // every URI below the root names the release, so what it points to never changes
  const query = (source ? `?${source.query}` : `?release=${release}`) + (terrain !== DEFAULT_TERRAIN ? `&terrain=${terrain}` : '') + (dz ? `&dz=${dz}` : '') + (roofs ? '' : '&roofs=flat')
    + (colors ? '' : '&colors=plain') + (facade ? `&facade=${facade}` : '') + ((source ? u.searchParams.has('parents') : parents !== 'full') ? `&parents=${parents}` : '') + (transform ? `&transform=${transform}` : '') + (lean !== '0' ? `&lean=${lean}` : '') + (landmarks ? `&landmarks=${asLandmarks}` + (lod !== 'detail' ? `&landmarks_lod=${lod}` : '') : '');
  return { release, named, terrain, dz, roofs, colors, facade, parents, meshopt: transform === 'meshopt', normals: lean !== '1' && lean !== 'normals', ids: lean !== '1' && lean !== 'ids', landmarks, query, source,
    rootName: source ? source.name : BUILDINGS_NAME };
}

/** What is kept of a source that may change (or with landmark models) is kept for the hour it was read in; Overture's, for good. */
const keyOf = (o, z, x, y) => (o.source || o.landmarks ? `${o.query}|${Math.floor(Date.now() / HOUR_MS)}|${z}/${x}/${y}` : `${o.query}|${z}/${x}/${y}`);

/** Mark a tileset below the root as a piece of the root's dataset (see the file comment). */
export function stampPart(ts, of, z, x, y) {
  ts.asset = { ...ts.asset, extras: { ...(ts.asset?.extras || {}), part: { of, z, x, y } } };
  return ts;
}

/** `&name=` on every tileset URI of a fragment, so that the pieces below know what the root was called. */
export function carryName(ts, name) {
  const walk = (n) => {
    if (n.content?.uri && /\.json(\?|$)/.test(n.content.uri)) n.content.uri += `${n.content.uri.includes('?') ? '&' : '?'}${NAME_PARAM}=${encodeURIComponent(name)}`;
    for (const c of n.children || []) walk(c);
  };
  walk(ts.root);
  return ts;
}

async function fragmentText(z, x, y, o) {
  const text = await fragments(keyOf(o, z, x, y), async () => {
    const flat = !!TERRAINS[o.terrain].flat;
    // ground heights for the tile regions, where tiles are small enough for it to matter
    const patch = !flat && z >= 8 ? await patches(`${o.terrain}|${z}/${x}/${y}`, () => terrainPatch(o.terrain, z, x, y, { cells: 128, margin: 2, own: true }).catch(() => null), (p) => p?.heights.byteLength ?? 0) : null;
    const s = o.source;
    const ts = await buildFragment(s ? { z, x, y, query: o.query, flat, patch, dz: o.dz,
      has: async (tz, tx, ty) => tileMeetsBbox(tz, tx, ty, s.bbox),
      // the tree cannot ask a template which coarse tiles it has: every one in the source's zooms is there
      hasContent: async (tz) => o.parents !== 'none' && tz >= s.minzoom,
      margin: Math.max(BUFFER, s.buffer / 4096), copyright: sourceCopyright(s),
      extras: { source: s.label, attribution: sourceCopyright(s), terrain: o.terrain },
    } : { z, x, y, query: o.query, flat, patch, dz: o.dz,
      has: (tz, tx, ty) => hasBuildings(o.release, tz, tx, ty),
      hasContent: async (tz, tx, ty) => o.parents !== 'none' && !!(await tileEntry(o.release, tz, tx, ty)),
      extras: { source: 'Overture Maps buildings', release: o.release, license: 'ODbL-1.0', attribution: ATTRIBUTION, terrain: o.terrain } });
    if (ts && o.landmarks) { ts.asset.copyright += `, ${landmarksCredit([])}, each tile names its own`; ts.asset.extras = { ...ts.asset.extras, landmarks: 'Open Landmarks' }; }
    if (ts && z === 0) stampName(ts, o.rootName);   // the root only: the tilesets below it are its parts
    else if (ts) stampPart(ts, o.rootName, z, x, y);
    return ts ? JSON.stringify(ts) : '';
  });
  return text || null;
}

/** One tile: { glb, gz } (gz filled on first use), or null when the archive has no such tile. */
function tile(z, x, y, o) {
  return tiles(keyOf(o, z, x, y), async () => {
    // the models that meet a full-detail tile; when they cannot be read, the tile is built without and not kept
    let landmarks = null, partial = false;
    if (o.landmarks && z === MAX_ZOOM) landmarks = await landmarksFor(z, x, y, o.landmarks).catch((e) => { console.warn(`[buildings] landmarks for ${z}/${x}/${y}: ${e.message}; without`); partial = true; return null; });
    const done = (t) => { if (t && partial) throw Object.assign(new Error('partial'), { partial: { ...t, partial: true } }); return t; };
    if (o.source) return done(await sourceTileGlb(z, x, y, o, landmarks));
    const [mvt, patch] = await Promise.all([
      tileBytes(o.release, z, x, y),
      terrainPatch(o.terrain, z, x, y, { own: true }).catch((e) => { console.warn(`[buildings] terrain for ${z}/${x}/${y}: ${e.message}; on the ellipsoid`); return null; }),
    ]);
    if (!mvt) return null;
    const args = { mvt, z, x, y, patch, dz: o.dz, roofs: o.roofs, colors: o.colors, facade: o.facade, thin: o.parents === 'thin', meshopt: o.meshopt, normals: o.normals, ids: o.ids, release: o.release, landmarks: landmarks?.length ? landmarks : null };
    const here = () => buildingsTileTask(args);
    const pool = tilePoolFor(BUILDINGS_TASKS);
    const out = pool ? await runTileTaskOr(pool, BUILDINGS_TASKS, 'buildingsTileTask', args, undefined, here) : await here();
    return done({ glb: Buffer.from(out.buffer, out.byteOffset, out.byteLength), gz: null });
  }, (v) => (v ? v.glb.length * 1.3 : 0)).catch((e) => { if (e.partial) return e.partial; throw e; });
}

/** One tile of a source that is not Overture's. A tile the source lacks is an empty one: the tree said it exists. */
async function sourceTileGlb(z, x, y, o, landmarks = null) {
  const s = o.source, copyright = sourceCopyright(s);
  if (!tileMeetsBbox(z, x, y, s.bbox) || z < s.minzoom) return null;
  const [mvt, patch] = await Promise.all([
    sourceTile(s, z, x, y),
    terrainPatch(o.terrain, z, x, y, { own: true }).catch((e) => { console.warn(`[buildings] terrain for ${z}/${x}/${y}: ${e.message}; on the ellipsoid`); return null; }),
  ]);
  const extras = { source: s.label, tile: `${z}/${x}/${y}` };
  if (!mvt) { const empty = await writeBuildingsGlb({ featureIds: [], indices: [] }, { copyright, extras }); return { glb: Buffer.from(empty.buffer, empty.byteOffset, empty.byteLength), gz: null }; }
  const args = { mvt, z, x, y, patch, dz: o.dz, roofs: o.roofs, colors: o.colors, facade: o.facade, thin: o.parents === 'thin', meshopt: o.meshopt, normals: o.normals, ids: o.ids, landmarks: landmarks?.length ? landmarks : null,
    source: { label: s.label, copyright, layers: s.layers, buffer: s.buffer, maxFeatures: MAX_FEATURES, height: s.height, heightAttr: s.heightAttr, minHeightAttr: s.minHeightAttr } };
  const here = () => buildingsTileTask(args);
  const pool = tilePoolFor(BUILDINGS_TASKS);
  const out = pool ? await runTileTaskOr(pool, BUILDINGS_TASKS, 'buildingsTileTask', args, undefined, here) : await here();
  return { glb: Buffer.from(out.buffer, out.byteOffset, out.byteLength), gz: null };
}

const acceptsGzip = (req) => /\bgzip\b/.test(req.headers['accept-encoding'] || '');

/** Try to handle a /buildings/* request. Returns true iff it owned the response. */
export async function handleBuildings(req, res, u) {
  if (!u.pathname.startsWith('/buildings/')) return false;
  try {
    const o = await options(u);
    const lasting = o.named && !o.landmarks ? FOREVER : AN_HOUR;   // a source that is not Overture's is never `named`: an hour
    const asked = nameParam(u.searchParams);   // not in `o.query`: the kept text is the same under any name
    const none = o.source ? 'no buildings here: outside the source\'s bbox' : null;

    if (u.pathname === '/buildings/tileset.json') {
      const text = await fragmentText(0, 0, 0, o);
      if (!text) { sendErr(res, 404, none ?? 'no buildings in this release'); return true; }
      // the root names the release it resolved: it may change when Overture publishes
      res.writeHead(200, { 'Content-Type': 'application/json', ...CORS, ...lasting });
      res.end(asked ? JSON.stringify(carryName(stampName(JSON.parse(text), asked), asked)) : text); return true;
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
      // a root asked for with `&name=` hands its name down: this piece is part of a dataset of that name
      res.end(asked ? JSON.stringify(carryName(stampPart(JSON.parse(text), asked, z, x, y), asked)) : text); return true;
    }

    if (z < MIN_CONTENT_ZOOM || z > MAX_ZOOM) { sendErr(res, 404, `building tiles are at zooms ${MIN_CONTENT_ZOOM} to ${MAX_ZOOM}`); return true; }
    if (z < MAX_ZOOM && o.parents === 'none') { sendErr(res, 404, 'parents=none: only zoom 14 has tiles'); return true; }
    const t = await tile(z, x, y, o);
    if (!t) { sendErr(res, 404, none ?? 'no buildings in this tile'); return true; }
    const head = { 'Content-Type': 'model/gltf-binary', ...CORS, ...(t.partial ? A_MINUTE : lasting), Vary: 'Accept-Encoding' };
    // an uncompressed tile is mostly floats that gzip to a quarter; a meshopt one still halves (its streams are
    // filtered to compress well, as the format intends)
    if (t.glb.length > 4096 && acceptsGzip(req)) {
      // level 1: level 5 took as long as building the tile, for 3 % fewer bytes
      const gz = await (t.gz ??= gzipAsync(t.glb, { level: 1 }));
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
