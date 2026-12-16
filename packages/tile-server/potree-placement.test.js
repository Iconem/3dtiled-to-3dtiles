// The three placements of a projected point cloud (&placement=none|frame|curved, auto by default), on synthetic Potree
// clouds served by a local host: what the tileset and the tiles of each say, and where a far corner point lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { NodeIO } from '@gltf-transform/core';
import { httpStatusOf, georefFromCrs, ecefToLlh, placementParam } from '../core/index.js';
import { geoidHeight } from '../core/geoid.js';
import { handleStream } from './stream-live.js';
import { curvedMode } from './copc-live.js';

const quiet = (t) => { t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {}); };

/** A host serving `files` (path → Buffer | object), honouring Range. */
async function host(t, files) {
  const server = http.createServer((req, res) => {
    let body = files[new URL(req.url, 'http://x').pathname];
    if (body === undefined) { res.writeHead(404); return res.end(); }
    if (!Buffer.isBuffer(body)) body = Buffer.from(JSON.stringify(body));
    const m = req.headers.range?.match(/bytes=(\d+)-(\d+)/);
    if (m) {
      const [b, e] = [Number(m[1]), Math.min(Number(m[2]), body.length - 1)];
      res.writeHead(206, { 'Content-Range': `bytes ${b}-${e}/${body.length}` });
      return res.end(body.subarray(b, e + 1));
    }
    res.end(body);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}

/** The /stream route behind the same error mapping as server.js. */
async function streamServer(t) {
  const server = http.createServer(async (req, res) => {
    try { if (!await handleStream(req, res, new URL(req.url, 'http://x'))) { res.writeHead(404); res.end(); } }
    catch (e) { res.writeHead(httpStatusOf(e)); res.end(String(e.message)); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
const json = async (url) => { const r = await fetch(url); assert.equal(r.status, 200, `${url} → ${r.status}`); return r.json(); };

/** A tile's points in its tile frame (glTF is Y-up: (x, y, z) local = (X, −Z, Y)). */
async function tilePoints(url) {
  const r = await fetch(url);
  assert.equal(r.status, 200, `${url} → ${r.status}`);
  const a = (await new NodeIO().readBinary(new Uint8Array(await r.arrayBuffer()))).getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('POSITION').getArray();
  const out = [];
  for (let i = 0; i < a.length; i += 3) out.push([a[i], -a[i + 2], a[i + 1]]);
  return out;
}
const apply = (m, [x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
/** Longitude, latitude and ellipsoidal height of a tile-frame point under a root transform. */
const llh = (m, p) => ecefToLlh(...apply(m, p));
const inBox = (box, p) => [0, 1, 2].every((k) => Math.abs(p[k] - box[k]) <= Math.abs(box[3 + 4 * k]) + 1e-6);

// A 60 km cube in Lambert-93 over Lille. Points at 50 m: the centre, the low corner, the high corner (in the root), and
// one in child 0, which is a hierarchy chunk of its own (Potree 2: a proxy; 1.x: an .hrc boundary).
const MIN = [680000, 7035000, 0], SIZE = 60000;
const CENTRE = [710000, 7065000, 50], LOW = [680000, 7035000, 50], HIGH = [740000, 7095000, 50], CHILD = [681000, 7036000, 20];

function potree2Cloud({ size = SIZE, projection = '' } = {}) {
  const pts = (list) => { const b = Buffer.alloc(12 * list.length); list.forEach((p, i) => p.forEach((v, k) => b.writeInt32LE(Math.round((v - MIN[k]) / 0.01), i * 12 + k * 4))); return b; };
  const s = size / SIZE;
  const at = (p) => p.map((v, k) => (k < 2 ? MIN[k] + (v - MIN[k]) * s : v));
  const root = pts([CENTRE, LOW, HIGH].map(at)), child = pts([at(CHILD)]);
  const node = (type, mask, n, off, sz) => { const b = Buffer.alloc(22); b.writeUInt8(type, 0); b.writeUInt8(mask, 1); b.writeUInt32LE(n, 2); b.writeBigUInt64LE(BigInt(off), 6); b.writeBigUInt64LE(BigInt(sz), 14); return b; };
  const hierarchy = Buffer.concat([node(0, 0b1, 3, 0, root.length), node(2, 0, 1, 44, 22), node(1, 0, 1, root.length, child.length)]);
  const metadata = {
    version: '2.0', encoding: 'DEFAULT', spacing: size / 128, projection, name: 'lille-test',
    boundingBox: { min: MIN, max: [MIN[0] + size, MIN[1] + size, size] },
    scale: [0.01, 0.01, 0.01], offset: MIN, hierarchy: { firstChunkSize: 44, stepSize: 1, depth: 1 },
    attributes: [{ name: 'position', size: 12, numElements: 3, elementSize: 4, type: 'int32', min: [MIN[0], MIN[1], 0], max: [MIN[0] + size, MIN[1] + size, 100] }],
  };
  return { '/metadata.json': metadata, '/hierarchy.bin': hierarchy, '/octree.bin': Buffer.concat([root, child]) };
}

async function setup(t, files, dir = 'c') {
  quiet(t);
  const src = await host(t, Object.fromEntries(Object.entries(files).map(([k, v]) => [`/${dir}${k}`, v])));
  const stream = await streamServer(t);
  const metaName = files['/metadata.json'] ? 'metadata.json' : 'cloud.js';
  const q = `format=potree&url=${encodeURIComponent(`${src}/${dir}/${metaName}`)}`;
  return { stream, q, ts: (extra = '') => json(`${stream}/stream/tileset.json?${q}${extra}`) };
}

test('placement params: &placement= wins, &curved= is its older alias, anything else is auto', () => {
  assert.equal(placementParam('none'), 'none');
  assert.equal(placementParam('Curved', 'off'), 'curved');
  assert.equal(placementParam(null, 'on'), 'curved');
  assert.equal(placementParam(null, 'off'), 'frame');
  assert.equal(placementParam('bogus', null), null);
  assert.equal(placementParam(null, 'auto'), null);
  assert.equal(curvedMode({ placement: 'none' }), 'off');
  assert.equal(curvedMode({ placement: 'curved' }), 'on');
  assert.equal(curvedMode({ curved: 'on' }), 'on');
  assert.equal(curvedMode({}), null);
});

test('Potree 2, placement=none: no root transform, points in source coordinates less the origin', async (t) => {
  const { stream, ts, q } = await setup(t, potree2Cloud(), 'none');
  const tileset = await ts('&crs=EPSG:2154&placement=none');
  assert.equal(tileset.root.transform, undefined);
  assert.ok(tileset.root.implicitTiling, 'the implicit tree, as frame');
  const origin = tileset.root.extras.native.origin;
  const pts = await tilePoints(`${stream}/stream/tile/0-0-0-0.glb?${q}&crs=EPSG:2154&placement=none`);
  const low = pts.find((p) => p[0] < -29000 && p[1] < -29000);
  assert.ok(low, 'the low corner point');
  LOW.forEach((v, k) => assert.ok(Math.abs(low[k] - (v - origin[k])) < 0.02, `axis ${k}: ${low[k]}`));
  // a &lon=&lat= placement still applies to a cloud left unplaced
  const placed = await ts('&crs=EPSG:2154&placement=none&lon=2&lat=48');
  assert.equal(placed.root.transform.length, 16);
});

test('Potree 2, placement=frame: one root transform from the CRS, the far corners above the ellipsoid', async (t) => {
  const { stream, ts, q } = await setup(t, potree2Cloud(), 'frame');
  const tileset = await ts('&crs=EPSG:2154&placement=frame');
  assert.ok(tileset.root.implicitTiling);
  const origin = tileset.root.extras.native.origin;
  assert.deepEqual(tileset.root.transform.map((v) => +v.toFixed(6)), georefFromCrs(origin, 'EPSG:2154').map((v) => +v.toFixed(6)));
  const pts = await tilePoints(`${stream}/stream/tile/0-0-0-0.glb?${q}&crs=EPSG:2154&placement=frame`);
  const low = pts.find((p) => p[0] < -29000 && p[1] < -29000);
  const h = llh(tileset.root.transform, low)[2];
  // the tangent plane leaves the ellipsoid as d²/2R: 42 km from the centre, about 140 m
  assert.ok(h > 150 && h < 250, `frame height of the corner ${h}`);
});

test('Potree 2, placement=curved: explicit tree read chunk by chunk, every point on the ellipsoid', async (t) => {
  const { stream, ts, q } = await setup(t, potree2Cloud(), 'curved');
  const suffix = '&crs=EPSG:2154&placement=curved';
  const tileset = await ts(suffix);
  assert.equal(tileset.root.implicitTiling, undefined, 'explicit');
  const T = tileset.root.transform;
  assert.match(tileset.root.content.uri, /^tile\/r\.glb\?url=.*&format=potree&crs=EPSG%3A2154&placement=curved$/);
  const pointer = tileset.root.children[0];
  assert.match(pointer.content.uri, /^potree\/node\/r0\.json\?url=.*&placement=curved$/, 'the next chunk is an external tileset');
  assert.equal(pointer.geometricError, tileset.root.geometricError, 'with the error of its parent');

  const pts = await tilePoints(`${stream}/stream/${tileset.root.content.uri}`);
  const low = pts.find((p) => p[0] < -29000 && p[1] < -29000), high = pts.find((p) => p[0] > 29000 && p[1] > 29000);
  const centre = pts.find((p) => Math.abs(p[0]) < 1000 && Math.abs(p[1]) < 1000);
  for (const p of [low, high, centre]) {
    assert.ok(Math.abs(llh(T, p)[2] - 50) < 0.05, `curved height ${llh(T, p)[2]}`);
    assert.ok(inBox(tileset.root.boundingVolume.box, p), 'inside its tile box');
  }
  // near the centre, frame and curved agree
  const frame = await ts('&crs=EPSG:2154&placement=frame');
  const fc = (await tilePoints(`${stream}/stream/tile/0-0-0-0.glb?${q}&crs=EPSG:2154&placement=frame`)).find((p) => Math.abs(p[0]) < 1000 && Math.abs(p[1]) < 1000);
  const d = Math.hypot(...[0, 1, 2].map((k) => apply(frame.root.transform, fc)[k] - apply(T, centre)[k]));
  assert.ok(d < 0.02, `frame and curved ${d} m apart at the centre`);

  // the fragment: its root is the chunk's root node, its URIs relative to /stream/potree/node/ and carrying the query on
  const fragUrl = new URL(pointer.content.uri, `${stream}/stream/tileset.json`).href;
  const frag = await json(fragUrl);
  assert.equal(frag.root.transform, undefined, 'transforms chain through external tilesets');
  assert.match(frag.root.content.uri, /^\.\.\/\.\.\/tile\/r0\.glb\?url=.*&format=potree&crs=EPSG%3A2154&placement=curved$/);
  const child = (await tilePoints(new URL(frag.root.content.uri, fragUrl).href))[0];
  assert.ok(Math.abs(llh(T, child)[2] - 20) < 0.05, `child height ${llh(T, child)[2]}`);
  assert.ok(inBox(frag.root.boundingVolume.box, child));
  assert.equal((await fetch(`${stream}/stream/potree/node/r0.json?${q}&crs=EPSG:2154&placement=frame`)).status, 404, 'no fragment unless curved');
});

test('Potree 2, auto: curved past 20 km of extent, frame below; &curved=on|off still choose', async (t) => {
  const big = await setup(t, potree2Cloud(), 'auto-big');
  const auto = await big.ts('&crs=EPSG:2154');
  assert.equal(auto.root.implicitTiling, undefined, 'curved by default for 60 km');
  assert.doesNotMatch(auto.root.content.uri, /placement=/, 'auto stays auto on the tile URLs');
  const on = await big.ts('&crs=EPSG:2154&curved=on');
  assert.match(on.root.content.uri, /&placement=curved$/, '&curved=on tags tiles as placement=curved');
  const off = await big.ts('&crs=EPSG:2154&curved=off');
  assert.ok(off.root.implicitTiling);
  assert.equal(off.root.transform.length, 16);
  const small = await setup(t, potree2Cloud({ size: 1000 }), 'auto-small');
  assert.ok((await small.ts('&crs=EPSG:2154')).root.implicitTiling, 'frame by default for 1 km');
  assert.equal((await small.ts('&crs=EPSG:2154&placement=curved')).root.implicitTiling, undefined, 'curved when asked');
});

test('Potree 2: a CRS whose heights are above sea level gets the EGM96 geoid, frame and curved', async (t) => {
  const wkt = 'COMPD_CS["RGF93 / Lambert-93 + NGF-IGN69 height",PROJCS["RGF93 / Lambert-93",GEOGCS["RGF93",DATUM["Reseau_Geodesique_Francais_1993",SPHEROID["GRS 1980",6378137,298.257222101],TOWGS84[0,0,0,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["standard_parallel_1",49],PARAMETER["standard_parallel_2",44],PARAMETER["latitude_of_origin",46.5],PARAMETER["central_meridian",3],PARAMETER["false_easting",700000],PARAMETER["false_northing",6600000],UNIT["metre",1]],VERT_CS["NGF-IGN69 height",VERT_DATUM["Nivellement General de la France - IGN69",2005],UNIT["metre",1],AXIS["Up",UP]]]';
  const { stream, ts } = await setup(t, potree2Cloud({ projection: wkt }), 'geoid');
  const frame = await ts('&placement=frame');
  const [lon, lat, h] = ecefToLlh(...frame.root.transform.slice(12, 15));
  const oz = frame.root.extras.native.origin[2];
  assert.equal(oz, 50, 'the origin sits at the mid-height of the points, not of the cube');
  assert.ok(Math.abs(h - (oz + geoidHeight(lon, lat))) < 0.01, `origin height ${h}`);
  assert.ok(geoidHeight(lon, lat) > 40, 'about 45 m at Lille');
  const curved = await ts('&placement=curved');
  const low = (await tilePoints(`${stream}/stream/${curved.root.content.uri}`)).find((p) => p[0] < -29000 && p[1] < -29000);
  const [clon, clat, ch] = llh(curved.root.transform, low);
  assert.ok(Math.abs(ch - (50 + geoidHeight(clon, clat))) < 0.05, `corner height ${ch}`);
});

test('Potree 2, heights in feet: the tiles and the octree keep the source units, the root transform scales z', async (t) => {
  const FT = 0.3048006096012192;
  const metres = '+proj=lcc +lat_1=49 +lat_2=44 +lat_0=46.5 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
  const m = await setup(t, potree2Cloud({ projection: metres }), 'vm'), f = await setup(t, potree2Cloud({ projection: `${metres} +vunits=us-ft` }), 'vft');
  const a = await m.ts('&placement=frame'), b = await f.ts('&placement=frame');
  assert.deepEqual(b.root.boundingVolume, a.root.boundingVolume, 'the implicit cube is the source octree');
  assert.equal(b.root.geometricError, a.root.geometricError);
  const tile = (s) => tilePoints(`${s.stream}/stream/tile/0-0-0-0.glb?${s.q}&placement=frame`);
  const pts = await tile(f);
  assert.deepEqual(pts, await tile(m), 'the same tile');
  for (const p of pts) assert.ok(inBox(b.root.boundingVolume.box, p));
  const oz = b.root.extras.native.origin[2];
  assert.ok(Math.abs(ecefToLlh(...a.root.transform.slice(12, 15))[2] - oz) < 1e-3);
  assert.ok(Math.abs(ecefToLlh(...b.root.transform.slice(12, 15))[2] - oz * FT) < 1e-3);
  // curved, 60 km wide: every point at its height in metres, inside the box of its tile
  const c = await f.ts('&placement=curved');
  for (const p of await tilePoints(`${f.stream}/stream/${c.root.content.uri}`)) {
    assert.ok(inBox(c.root.boundingVolume.box, p), `${p} outside ${c.root.boundingVolume.box}`);
    assert.ok(Math.abs(llh(c.root.transform, p)[2] - 50 * FT) < 0.05, `height ${llh(c.root.transform, p)[2]}`);
  }
});

// Potree 1.x with a lazy .hrc hierarchy, one level per chunk: the root chunk, and child 0 in a chunk of its own.
function potree1Cloud() {
  const cloud = {
    version: '1.8', octreeDir: 'data', hierarchyStepSize: 1, spacing: SIZE / 128, scale: 0.01,
    boundingBox: { lx: MIN[0], ly: MIN[1], lz: 0, ux: MIN[0] + SIZE, uy: MIN[1] + SIZE, uz: SIZE },
    tightBoundingBox: { lx: MIN[0], ly: MIN[1], lz: 0, ux: MIN[0] + SIZE, uy: MIN[1] + SIZE, uz: 100 },
    pointAttributes: [{ name: 'POSITION_CARTESIAN', size: 12 }],
  };
  // 1.x positions are relative to the node's own box min
  const pts = (list, min) => { const b = Buffer.alloc(12 * list.length); list.forEach((p, i) => p.forEach((v, k) => b.writeUInt32LE(Math.round((v - min[k]) / 0.01), i * 12 + k * 4))); return b; };
  const rec = (mask, n) => { const b = Buffer.alloc(5); b[0] = mask; b.writeUInt32LE(n, 1); return b; };
  return {
    '/cloud.js': cloud,
    '/data/r/r.hrc': rec(0b1, 3), '/data/r/r.bin': pts([CENTRE, LOW, HIGH], MIN),
    '/data/r/0/r0.hrc': rec(0, 1), '/data/r/0/r0.bin': pts([CHILD], MIN),
  };
}

test('Potree 1.x (.hrc), placement=curved: the next .hrc chunk is a fragment, and points sit on the ellipsoid', async (t) => {
  const { stream, ts } = await setup(t, potree1Cloud(), 'p1');
  const tileset = await ts('&crs=EPSG:2154&placement=curved');
  assert.equal(tileset.root.implicitTiling, undefined);
  const T = tileset.root.transform;
  const low = (await tilePoints(`${stream}/stream/${tileset.root.content.uri}`)).find((p) => p[0] < -29000 && p[1] < -29000);
  assert.ok(Math.abs(llh(T, low)[2] - 50) < 0.05, `corner height ${llh(T, low)[2]}`);
  const pointer = tileset.root.children.find((c) => /potree\/node\/r0\.json/.test(c.content?.uri));
  assert.ok(pointer, 'child 0 is a chunk of its own');
  const fragUrl = new URL(pointer.content.uri, `${stream}/stream/tileset.json`).href;
  const frag = await json(fragUrl);
  const child = (await tilePoints(new URL(frag.root.content.uri, fragUrl).href))[0];
  assert.ok(Math.abs(llh(T, child)[2] - 20) < 0.05, `child height ${llh(T, child)[2]}`);
  // none and frame keep the implicit tree; none drops the transform
  const none = await ts('&crs=EPSG:2154&placement=none');
  assert.ok(none.root.implicitTiling);
  assert.equal(none.root.transform, undefined);
  assert.equal((await ts('&crs=EPSG:2154&placement=frame')).root.transform.length, 16);
});
