// EPT (Entwine Point Tile) read in place: a tiny EPT on a local host, two hierarchy pages, binary and zstandard tiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { zstdCompressSync } from 'node:zlib';
import { httpStatusOf, detectFormatByName } from '../core/index.js';
import { handleStream } from './stream-live.js';
import { eptHeightsAreGravity, eptVerticalUnit, eptColourDepth, eptCrs } from './ept-live.js';

const quiet = (t) => { t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {}); };

const SCHEMA = [
  { name: 'X', type: 'signed', size: 4, scale: 0.01, offset: 0 },
  { name: 'Y', type: 'signed', size: 4, scale: 0.01, offset: 0 },
  { name: 'Z', type: 'signed', size: 4, scale: 0.01, offset: 0 },
  { name: 'Intensity', type: 'unsigned', size: 2 },
  { name: 'Red', type: 'unsigned', size: 2 }, { name: 'Green', type: 'unsigned', size: 2 }, { name: 'Blue', type: 'unsigned', size: 2 },
];
/** Binary EPT records: [x, y, z, intensity, r, g, b] per point, little endian, in SCHEMA's order. */
function records(points, base = [0, 0, 0]) {
  const b = Buffer.alloc(points.length * 20);
  points.forEach(([x, y, z, i, r, g, bl], k) => {
    const o = k * 20;
    b.writeInt32LE(Math.round((x + base[0]) / 0.01), o); b.writeInt32LE(Math.round((y + base[1]) / 0.01), o + 4); b.writeInt32LE(Math.round((z + base[2]) / 0.01), o + 8);
    b.writeUInt16LE(i, o + 12); b.writeUInt16LE(r, o + 14); b.writeUInt16LE(g, o + 16); b.writeUInt16LE(bl, o + 18);
  });
  return b;
}

/**
 * Two levels of pages: the root page lists 0-0-0-0 and says 1-0-0-0 heads a page of its own, which lists 1-0-0-0 and
 * 2-0-0-0. `size` is the cube's width, `base` its corner.
 */
function ept({ size = 8, base = [0, 0, 0], dataType = 'binary', srs, schema = SCHEMA } = {}) {
  const enc = (b) => (dataType === 'zstandard' ? zstdCompressSync(b) : b);
  const ext = dataType === 'zstandard' ? 'zst' : 'bin';
  const s = size;
  return {
    '/ept.json': { bounds: [base[0], base[1], base[2], base[0] + s, base[1] + s, base[2] + s], boundsConforming: [base[0], base[1], base[2], base[0] + s, base[1] + s, base[2] + s / 8],
      dataType, hierarchyType: 'json', points: 6, schema, span: 16, version: '1.1.0', ...(srs ? { srs } : {}) },
    '/ept-hierarchy/0-0-0-0.json': { '0-0-0-0': 2, '1-0-0-0': -1 },
    '/ept-hierarchy/1-0-0-0.json': { '1-0-0-0': 3, '2-0-0-0': 1 },
    [`/ept-data/0-0-0-0.${ext}`]: enc(records([[s / 4, s / 4, 0.1, 10, 65535, 0, 0], [s * 3 / 4, s * 3 / 4, 0.2, 20, 0, 65535, 0]], base)),
    [`/ept-data/1-0-0-0.${ext}`]: enc(records([[s / 8, s / 8, 0.1, 1, 0, 0, 65535], [s / 4, s / 8, 0.1, 2, 0, 0, 65535], [s / 8, s / 4, 0.1, 3, 0, 0, 65535]], base)),
    [`/ept-data/2-0-0-0.${ext}`]: enc(records([[s / 16, s / 16, 0.05, 4, 30000, 30000, 30000]], base)),
  };
}

async function host(t, files) {
  const hits = {};
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    hits[p] = (hits[p] ?? 0) + 1;
    let body = files[p];
    if (body === undefined) { res.writeHead(404); return res.end(); }
    if (!Buffer.isBuffer(body)) body = Buffer.from(JSON.stringify(body));
    res.end(body);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return { base: `http://127.0.0.1:${server.address().port}`, hits };
}
async function streamServer(t) {
  const server = http.createServer(async (req, res) => {
    try { if (!await handleStream(req, res, new URL(req.url, 'http://x'))) { res.writeHead(404); res.end(); } }
    catch (e) { res.writeHead(httpStatusOf(e)); res.end(String(e.message)); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
const get = async (url) => { const r = await fetch(url); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; };

/** The JSON chunk and the POSITION / COLOR_0 arrays of a points GLB (the layout core/points-glb.js writes). */
function readGlb(b) {
  assert.equal(b.toString('latin1', 0, 4), 'glTF');
  const jl = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + jl));
  const bin = b.subarray(20 + jl + 8);
  const attr = (name) => {
    const a = json.accessors[json.meshes[0].primitives[0].attributes[name]], v = json.bufferViews[a.bufferView];
    const T = { 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const width = { VEC3: 3, VEC4: 4, SCALAR: 1 }[a.type];
    const at = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Array.from(new T(bin.buffer.slice(at, at + a.count * width * T.BYTES_PER_ELEMENT)));
  };
  return { json, count: json.accessors[json.meshes[0].primitives[0].attributes.POSITION].count, attr };
}

/** The availability bits of a subtree buffer: [tile, content, child subtree] as arrays of set bit indexes. */
function subtreeBits(buf) {
  const jl = buf.readUInt32LE(8), json = JSON.parse(buf.toString('utf8', 24, 24 + jl).trim());
  const binStart = 24 + jl;
  const bits = (view) => { const v = json.bufferViews[view]; const out = []; for (let i = 0; i < v.byteLength * 8; i++) if (buf[binStart + v.byteOffset + (i >> 3)] & (1 << (i & 7))) out.push(i); return out; };
  return [bits(json.tileAvailability.bitstream), bits(json.contentAvailability[0].bitstream), bits(json.childSubtreeAvailability.bitstream)];
}

test('ept: an ept.json is detected by its name', () => {
  assert.equal(detectFormatByName('ept.json'), 'ept');
  assert.equal(detectFormatByName('https://h/lidar/ept.json?x=1'.split('/').pop()), 'ept');
  assert.equal(detectFormatByName('concept.json'), null);
});

test('ept: the srs gives the CRS, and heights above sea level take the geoid', () => {
  assert.equal(eptHeightsAreGravity({ authority: 'EPSG', horizontal: '2154', vertical: '5720' }), true);
  assert.equal(eptHeightsAreGravity({ authority: 'EPSG', horizontal: '4326', vertical: '4979' }), false);
  assert.equal(eptHeightsAreGravity({ authority: 'EPSG', horizontal: '2154' }), false);
  assert.equal(eptHeightsAreGravity({ wkt: 'COMPD_CS["x",PROJCS["y"],VERT_CS["NAVD88",VERT_DATUM["North American Vertical Datum 1988",2005]]]' }), true);
  assert.match(eptCrs({ authority: 'EPSG', horizontal: '31983' }), /\+proj=utm \+zone=23 \+south/);
  assert.equal(eptCrs({ wkt: 'PROJCS["a"]', horizontal: '2154' }), 'PROJCS["a"]');
  assert.equal(eptCrs({}), null);
});

test('ept: the vertical unit comes from the WKT, else from the vertical code, else metres', () => {
  assert.equal(eptVerticalUnit({ authority: 'EPSG', horizontal: '2992', vertical: '6360' }), 1200 / 3937);
  assert.equal(eptVerticalUnit({ wkt: 'COMPD_CS["x",PROJCS["y"],VERT_CS["NAVD88",VERT_DATUM["North American Vertical Datum 1988",2005],UNIT["foot",0.3048]]]', vertical: '5703' }), 0.3048);
  assert.equal(eptVerticalUnit({ wkt: 'PROJCS["y",UNIT["foot",0.3048]]' }), 1, 'a horizontal unit says nothing about heights');
  assert.equal(eptVerticalUnit(undefined), 1);
});

test('ept: the colour depth comes from the schema statistics when it has them', () => {
  const rgb = (max) => ['Red', 'Green', 'Blue'].map((name) => ({ name, type: 'unsigned', size: 2, ...(max != null ? { maximum: max } : {}) }));
  assert.equal(eptColourDepth(rgb(0)), 'none');
  assert.equal(eptColourDepth(rgb(255)), true);
  assert.equal(eptColourDepth(rgb(65280)), false);
  assert.equal(eptColourDepth(rgb()), 'auto');
  assert.equal(eptColourDepth(SCHEMA.slice(0, 3)), false);
});

test('ept: an implicit tileset, subtrees read from the pages they need, tiles decoded from binary records', async (t) => {
  quiet(t);
  const h = await host(t, ept({ base: [1000, 2000, 30] }));
  const s = await streamServer(t);
  const q = `format=ept&url=${encodeURIComponent(`${h.base}/ept.json`)}`;
  const ts = JSON.parse((await get(`${s}/stream/tileset.json?${q}&prefetch=0`)).body);
  assert.ok(ts.root.implicitTiling, 'implicit by default');
  assert.equal(ts.root.implicitTiling.subdivisionScheme, 'OCTREE');
  assert.equal(ts.root.geometricError, 8 / 16, 'root spacing: cube width / span');
  assert.deepEqual(ts.root.boundingVolume.box, [0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 4]);
  assert.match(ts.root.content.uri, /&format=ept/);
  assert.equal(h.hits['/ept-hierarchy/1-0-0-0.json'], undefined, 'the second page is read when a subtree needs it');

  const sub = await get(`${s}/stream/subtrees/0-0-0-0.subtree?${q}`);
  assert.equal(sub.status, 200);
  assert.equal(h.hits['/ept-hierarchy/1-0-0-0.json'], 1);
  const [tiles, content] = subtreeBits(sub.body);
  // bit 0: 0-0-0-0, bit 1: 1-0-0-0 (first child), bit 9: 2-0-0-0 (first grandchild)
  assert.deepEqual(tiles, [0, 1, 9]);
  assert.deepEqual(content, [0, 1, 9]);

  const root = readGlb((await get(`${s}/stream/tile/0-0-0-0.glb?${q}`)).body);
  assert.equal(root.count, 2);
  const pos = root.attr('POSITION');
  // relative to the cube centre (1004, 2004, 34), glTF Y-up: (E, U, −N)
  assert.deepEqual(pos.slice(0, 3).map((v) => +v.toFixed(2)), [-2, -3.9, 2]);
  const col = root.attr('COLOR_0');
  assert.ok(col[0] > 60000 && col[1] === 0, 'a 16-bit red stays full red');
  assert.ok(col[4] === 0 && col[5] > 60000, 'and the green point green');

  const leaf = readGlb((await get(`${s}/stream/tile/2-0-0-0.glb?${q}`)).body);
  assert.equal(leaf.count, 1, 'a tile listed in the second page');
  assert.equal((await get(`${s}/stream/tile/3-0-0-0.glb?${q}`)).status, 404, 'a node no page lists');
});

test('ept: zstandard tiles decode to the same points as binary ones', async (t) => {
  quiet(t);
  const [hb, hz] = [await host(t, ept()), await host(t, ept({ dataType: 'zstandard' }))];
  const s = await streamServer(t);
  const tile = async (h) => (await get(`${s}/stream/tile/1-0-0-0.glb?format=ept&url=${encodeURIComponent(`${h.base}/ept.json`)}`)).body;
  await get(`${s}/stream/tileset.json?format=ept&url=${encodeURIComponent(`${hz.base}/ept.json`)}`);
  await get(`${s}/stream/subtrees/0-0-0-0.subtree?format=ept&url=${encodeURIComponent(`${hz.base}/ept.json`)}`);
  await get(`${s}/stream/subtrees/0-0-0-0.subtree?format=ept&url=${encodeURIComponent(`${hb.base}/ept.json`)}`);
  const [b, z] = [await tile(hb), await tile(hz)];
  assert.equal(readGlb(z).count, 3);
  assert.equal(Buffer.compare(b, z), 0);
});

test('ept: 16-bit colour fields holding 8-bit values are read as 8-bit', async (t) => {
  quiet(t);
  const files = ept({ schema: SCHEMA.map((d) => (['Red', 'Green', 'Blue'].includes(d.name) ? { ...d, maximum: 255 } : d)) });
  files['/ept-data/0-0-0-0.bin'] = records([[2, 2, 0.1, 0, 255, 128, 0]]);
  const h = await host(t, files);
  const s = await streamServer(t);
  const col = readGlb((await get(`${s}/stream/tile/0-0-0-0.glb?format=ept&url=${encodeURIComponent(`${h.base}/ept.json`)}`)).body).attr('COLOR_0');
  assert.equal(col[0], 65535, '255 of 255 is full red, not 255 of 65535');
});

test('ept: a wide EPT is placed on the ellipsoid, one external tileset per hierarchy page', async (t) => {
  quiet(t);
  // 40 km in UTM 31N around Paris (EPSG:32631), heights above sea level: curved placement and the geoid
  const files = ept({ size: 40000, base: [430000, 5390000, 0], srs: { authority: 'EPSG', horizontal: '32631', vertical: '5720' } });
  const h = await host(t, files);
  const s = await streamServer(t);
  const q = `format=ept&url=${encodeURIComponent(`${h.base}/ept.json`)}`;
  const ts = JSON.parse((await get(`${s}/stream/tileset.json?${q}`)).body);
  assert.equal(ts.root.implicitTiling, undefined, 'explicit');
  assert.equal(ts.root.transform.length, 16);
  assert.match(ts.root.content.uri, /^tile\/0-0-0-0\.glb\?url=.*&format=ept/);
  const page = ts.root.children.find((c) => c.content?.uri.startsWith('ept/page/1-0-0-0.json'));
  assert.ok(page, 'the head of the second page points at its page');
  assert.equal(page.children, undefined);
  assert.equal(h.hits['/ept-hierarchy/1-0-0-0.json'], undefined, 'not read until a client asks for it');
  // the box is cut to the data's heights (5 km), not the cube's 40 km
  assert.ok(ts.root.boundingVolume.box[11] < 4000, `half height ${ts.root.boundingVolume.box[11]}`);

  const pageUrl = new URL(page.content.uri, `${s}/stream/tileset.json`);
  assert.equal(pageUrl.pathname, '/stream/ept/page/1-0-0-0.json');
  const frag = JSON.parse((await get(pageUrl.href)).body);
  assert.equal(frag.root.transform, undefined, 'a page inherits the root frame');
  assert.match(frag.root.content.uri, /^\.\.\/\.\.\/tile\/1-0-0-0\.glb\?url=.*&format=ept/);
  assert.equal(frag.root.children.length, 1);
  const tileUrl = new URL(frag.root.content.uri, pageUrl);
  assert.equal(tileUrl.pathname, '/stream/tile/1-0-0-0.glb');
  const glb = readGlb((await get(tileUrl.href)).body);
  assert.equal(glb.count, 3);
  // every point inside its tile's box
  const box = frag.root.boundingVolume.box, pos = glb.attr('POSITION');
  for (let i = 0; i < pos.length; i += 3) {
    const d = [pos[i] - box[0], -pos[i + 2] - box[1], pos[i + 1] - box[2]];
    assert.ok(Math.abs(d[0]) <= box[3] && Math.abs(d[1]) <= box[7] && Math.abs(d[2]) <= box[11], `point ${i / 3} outside its box`);
  }
  assert.equal((await get(`${s}/stream/ept/page/2-0-0-0.json?${q}`)).status, 404, 'a key that heads no page');
});

test('ept: a folder that is not an EPT is an error, an absent one a 404', async (t) => {
  quiet(t);
  const h = await host(t, { '/ept.json': { hello: 'world' } });
  const s = await streamServer(t);
  assert.equal((await get(`${s}/stream/tileset.json?format=ept&url=${encodeURIComponent(`${h.base}/ept.json`)}`)).status, 502);
  assert.equal((await get(`${s}/stream/tileset.json?format=ept&url=${encodeURIComponent(`${h.base}/none/ept.json`)}`)).status, 404);
});

test('ept: a cloud without colour fields says so on its tiles when attributes are asked for, a coloured one does not', async (t) => {
  quiet(t);
  const grey = SCHEMA.map((d) => (['Red', 'Green', 'Blue'].includes(d.name) ? { ...d, name: `Pad${d.name}` } : d));
  const [hc, hg] = [await host(t, ept()), await host(t, ept({ schema: grey }))];
  const s = await streamServer(t);
  const prim = async (h, extra = '') => readGlb((await get(`${s}/stream/tile/0-0-0-0.glb?format=ept&url=${encodeURIComponent(`${h.base}/ept.json`)}${extra}`)).body).json.meshes[0].primitives[0];
  const flagged = await prim(hg, '&attributes=Intensity');
  assert.ok('_INTENSITY' in flagged.attributes);
  assert.equal(flagged.extras?.colorless, true);
  assert.match(flagged.extras.layer, /^[0-9a-f]{8}$/, 'one id per cloud, so the viewer scales intensity over the whole cloud');
  assert.equal((await prim(hg)).extras?.colorless, undefined, 'no attributes asked: nothing to shade by');
  const coloured = await prim(hc, '&attributes=Intensity');
  assert.ok('_INTENSITY' in coloured.attributes);
  assert.equal(coloured.extras?.colorless, undefined);
});
