// core/extract-core.js, the crop and extract shared by the server and the browser: the walk (ADD and REPLACE trees,
// external and implicit tilesets), the box test, and the writers. The tilesets are synthetic and served from memory.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, NodeIO } from '@gltf-transform/core';
import { enuMatrix, llhToEcef, ecefToLlh, implicitVolume, srgbToLinear, buildSpzBuffer, buildSpzGlb } from '../core/index.js';
import { walkTileset, extractLas, extractZip, extractTilesetJson, extractMeshDocument, extractSplats, parseBbox, crc32, orientBox, inBbox, zipStore } from '../core/extract-core.js';
import { zipDirectory, zipEntries } from '../sog-to-3dtiles/src/sogBundle.js';
import { crc32 as nodeCrc32 } from 'node:zlib';

const io = new NodeIO();
const LON = 2, LAT = 48, H = 100;
const ROOT_M = enuMatrix(LON, LAT, ...llhToEcef(LON, LAT, H));          // local East/North/Up metres → ECEF
const M_PER_DEG_LON = 111320 * Math.cos(LAT * Math.PI / 180), M_PER_DEG_LAT = 111132;
// A box in metres around the origin (east0, north0, east1, north1) → the geographic box, heights wide open.
const boxM = (e0, n0, e1, n1) => [LON + e0 / M_PER_DEG_LON, LAT + n0 / M_PER_DEG_LAT, -1e4, LON + e1 / M_PER_DEG_LON, LAT + n1 / M_PER_DEG_LAT, 1e4];
const EVERYWHERE = boxM(-5000, -5000, 5000, 5000);

/** A points tile: `pts` are [east, north, up] metres; the GLB is Y-up, so (e, n, u) is stored as (e, u, −n). */
async function pointsGlb(pts, color = [255, 0, 0]) {
  const doc = new Document(), buf = doc.createBuffer();
  const pos = new Float32Array(pts.flatMap(([e, n, u]) => [e, u, -n]));
  const col = new Uint8Array(pts.flatMap(() => [...color, 255]));
  const prim = doc.createPrimitive().setMode(0)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buf))
    .setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(col).setNormalized(true).setBuffer(buf));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return io.writeBinary(doc);
}
/** A mesh tile: one triangle at (east, north). */
async function triangleGlb(e, n) {
  const doc = new Document(), buf = doc.createBuffer();
  const pos = new Float32Array([e, 0, -n, e + 1, 0, -n, e, 0, -(n + 1)]);
  const prim = doc.createPrimitive().setMode(4).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buf));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return io.writeBinary(doc);
}
const box = (e, n, half) => [e, n, 0, half, 0, 0, 0, half, 0, 0, 0, 50];
const json = (o) => new TextEncoder().encode(JSON.stringify(o));

/** fetchBytes over a Map of url → bytes, counting what was asked. */
function memory(files) {
  const asked = [];
  const fetchBytes = async (url) => { asked.push(url); const b = files.get(url); if (!b) throw new Error(`404 ${url}`); return b; };
  return { fetchBytes, asked, deps: { fetchBytes, readGlb: (bytes) => io.readBinary(new Uint8Array(bytes)), Document } };
}
const B = 'https://x.test/';

/** An ADD point tree: a coarse root (3 points) over two finer children, west (2 points) and east (2 points). */
async function addTree() {
  return memory(new Map([
    [B + 'ts.json', json({ asset: { version: '1.1' }, geometricError: 20, root: {
      transform: ROOT_M, boundingVolume: { box: box(0, 0, 100) }, geometricError: 10, refine: 'ADD', content: { uri: 'root.glb' },
      children: [
        { boundingVolume: { box: box(-50, 0, 50) }, geometricError: 0, content: { uri: 'west.glb' } },
        { boundingVolume: { box: box(50, 0, 50) }, geometricError: 0, content: { uri: 'sub/east.glb' } },
      ] } })],
    [B + 'root.glb', await pointsGlb([[-60, 0, 0], [0, 0, 0], [60, 0, 0]])],
    [B + 'west.glb', await pointsGlb([[-70, 10, 0], [-30, -10, 0]], [0, 255, 0])],
    [B + 'sub/east.glb', await pointsGlb([[30, 10, 0], [70, -10, 5]], [0, 0, 255])],
  ]));
}
/** A REPLACE mesh tree: a root triangle, replaced by a west and an east triangle. */
async function replaceTree() {
  return memory(new Map([
    [B + 'ts.json', json({ asset: { version: '1.1' }, geometricError: 20, root: {
      transform: ROOT_M, boundingVolume: { box: box(0, 0, 100) }, geometricError: 10, refine: 'REPLACE', content: { uri: 'root.glb' },
      children: [
        { boundingVolume: { box: box(-50, 0, 50) }, geometricError: 0, content: { uri: 'west.glb' } },
        { boundingVolume: { box: box(50, 0, 50) }, geometricError: 0, content: { uri: 'east.glb' } },
      ] } })],
    [B + 'root.glb', await triangleGlb(0, 0)], [B + 'west.glb', await triangleGlb(-50, 0)], [B + 'east.glb', await triangleGlb(50, 0)],
  ]));
}
const visited = async (m, bb, o = {}) => { const got = []; await walkTileset(B + 'ts.json', bb, { ...o, fetchBytes: m.fetchBytes }, (url) => { got.push(url.slice(B.length)); }); return got; };
const chunksSink = (seekable = true) => {
  const chunks = [];
  const sink = { write: (b) => { chunks.push(Uint8Array.from(b)); } };
  if (seekable) sink.rewrite = (pos, b) => { assert.equal(pos, 0); chunks[0] = Uint8Array.from(b); };
  return { sink, bytes: () => Buffer.concat(chunks) };
};
/** The points of a LAS written here: [x, y, z, r, g, b] in file coordinates. */
function lasPoints(buf) {
  const count = Number(buf.readBigUInt64LE(247)), scale = [131, 139, 147].map((o) => buf.readDoubleLE(o)), offset = [155, 163, 171].map((o) => buf.readDoubleLE(o));
  assert.equal(buf.length, 375 + count * 36, 'the header count matches the file size');
  return Array.from({ length: count }, (_, i) => { const o = 375 + i * 36;
    return [0, 1, 2].map((k) => buf.readInt32LE(o + k * 4) * scale[k] + offset[k]).concat([30, 32, 34].map((k) => buf.readUInt16LE(o + k))); });
}

test('bbox parsing', () => {
  assert.deepEqual(parseBbox('1,2,3,4,5,6'), [1, 2, 3, 4, 5, 6]);
  assert.equal(parseBbox('1,2,3'), null); assert.equal(parseBbox('a,2,3,4,5,6'), null); assert.equal(parseBbox(null), null);
});

test('an ADD tree gives every level down to maxGE, a REPLACE tree only the frontier', async () => {
  const add = await addTree(), rep = await replaceTree();
  assert.deepEqual(await visited(add, EVERYWHERE, { maxGE: 0 }), ['root.glb', 'west.glb', 'sub/east.glb']);
  assert.deepEqual(await visited(add, EVERYWHERE, { maxGE: 10 }), ['root.glb'], 'the root is fine enough: no descent');
  assert.deepEqual(await visited(rep, EVERYWHERE, { maxGE: 0 }), ['west.glb', 'east.glb'], 'the root is replaced, not added to');
  assert.deepEqual(await visited(rep, EVERYWHERE, { maxGE: 10 }), ['root.glb']);
  assert.deepEqual(await visited(rep, EVERYWHERE, { maxGE: 0, maxDepth: 0 }), [], 'maxDepth cuts the walk');
});

test('tiles outside the box are not fetched', async () => {
  const add = await addTree();
  assert.deepEqual(await visited(add, boxM(20, -40, 90, 40)), ['root.glb', 'sub/east.glb']);
  const m = await addTree();
  await extractLas({ url: B + 'ts.json', bb: boxM(20, -40, 90, 40), deps: m.deps }, chunksSink().sink);
  assert.ok(!m.asked.includes(B + 'west.glb'));
});

test('LAS: the points inside the box, once each, in ECEF, with their colours', async () => {
  const m = await addTree(), out = chunksSink();
  const r = await extractLas({ url: B + 'ts.json', bb: boxM(-65, -40, 65, 40), deps: m.deps }, out.sink);
  // inside ±65 m east: root's three, west's −30, east's +30; the two at ±70 are out
  assert.equal(r.points, 5); assert.equal(r.tiles, 3);
  const pts = lasPoints(out.bytes());
  const local = pts.map(([x, y, z]) => { const [lon, lat, h] = ecefToLlh(x, y, z); return [Math.round((lon - LON) * M_PER_DEG_LON), Math.round((lat - LAT) * M_PER_DEG_LAT), Math.round(h - H)].map((v) => v + 0); });   // + 0: no −0
  assert.deepEqual(local.map((p) => p[0]).sort((a, b) => a - b), [-60, -30, 0, 30, 60]);
  assert.equal(new Set(local.map(String)).size, 5, 'no point twice');
  assert.deepEqual(pts.find((_, i) => local[i][0] === -30).slice(3), [0, 65535, 0], 'west is green');
  assert.deepEqual(pts.find((_, i) => local[i][0] === 30).slice(3), [0, 0, 65535], 'east is blue');
  const head = out.bytes();
  assert.ok(head.readDoubleLE(179) >= head.readDoubleLE(187), 'bounds written');
});

test('LAS: colours are written as the source held them, not as the linear values a glTF stores', async () => {
  const m = await addTree(), c = [200, 100, 20], out = chunksSink();
  const { buildPointsGlb } = await import('../core/index.js');
  const tile = await buildPointsGlb(new Float32Array([0, 0, 0]), new Float32Array([...c.map((v) => v / 255), 1]), 1);
  const fetchBytes = async (u) => (u.endsWith('.glb') ? tile : m.fetchBytes(u));
  await extractLas({ url: B + 'ts.json', bb: boxM(-5, -5, 5, 5), maxGE: 10, deps: { ...m.deps, fetchBytes } }, out.sink);
  lasPoints(out.bytes())[0].slice(3).forEach((v, k) => assert.ok(Math.abs(v - c[k] * 257) <= 64, `${v} for ${c[k] * 257}`));
});

test('LAS: one walk with a rewritten header and two walks give the same file; heights are clipped too', async () => {
  const bb = boxM(-500, -500, 500, 500), one = chunksSink(), two = chunksSink(false), forced = chunksSink();
  let counted = null;
  await extractLas({ url: B + 'ts.json', bb, deps: (await addTree()).deps }, one.sink);
  await extractLas({ url: B + 'ts.json', bb, deps: (await addTree()).deps, onCounted: (c) => { counted = c.points; } }, two.sink);
  await extractLas({ url: B + 'ts.json', bb, deps: (await addTree()).deps, twoPass: true }, forced.sink);
  assert.equal(counted, 7);
  assert.deepEqual(two.bytes(), one.bytes()); assert.deepEqual(forced.bytes(), one.bytes());
  const low = chunksSink(), lowBox = bb.slice(); lowBox[5] = H + 2;        // the point 5 m up is out
  assert.equal((await extractLas({ url: B + 'ts.json', bb: lowBox, deps: (await addTree()).deps }, low.sink)).points, 6);
  const enu = chunksSink();
  await extractLas({ url: B + 'ts.json', bb, enu: true, deps: (await addTree()).deps }, enu.sink);
  const east = lasPoints(enu.bytes()).map((p) => Math.round(p[0]) + 0).sort((a, b) => a - b);
  assert.deepEqual(east, [-70, -60, -30, 0, 30, 60, 70], 'the local frame is metres east of the box centre');
});

test('an external tileset and an implicit tiling are followed', async () => {
  const files = new Map([
    [B + 'ts.json', json({ asset: { version: '1.1' }, geometricError: 50, root: { transform: ROOT_M, boundingVolume: { box: box(0, 0, 200) }, geometricError: 40, refine: 'ADD',
      children: [
        { boundingVolume: { box: box(0, 0, 100) }, geometricError: 20, content: { uri: 'nested/inner.json' } },
        { boundingVolume: { box: box(0, 0, 64) }, geometricError: 16, refine: 'ADD', content: { uri: 'imp/{level}_{x}_{y}.glb' },
          implicitTiling: { subdivisionScheme: 'QUADTREE', subtreeLevels: 2, availableLevels: 2, subtrees: { uri: 'imp/{level}_{x}_{y}.subtree' } } },
      ] } })],
    [B + 'nested/inner.json', json({ asset: { version: '1.1' }, geometricError: 20, root: { boundingVolume: { box: box(0, 0, 100) }, geometricError: 0, refine: 'ADD', content: { uri: 'leaf.glb' } } })],
    [B + 'nested/leaf.glb', await pointsGlb([[1, 1, 0]])],
    [B + 'imp/0_0_0.subtree', json({ tileAvailability: { constant: 1 }, contentAvailability: [{ constant: 1 }], childSubtreeAvailability: { constant: 0 } })],
  ]);
  for (const [l, x, y] of [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 0, 1], [1, 1, 1]]) files.set(`${B}imp/${l}_${x}_${y}.glb`, await pointsGlb([[(x - 0.5) * 60 * l, (y - 0.5) * 60 * l, 0]]));
  const m = memory(files);
  const all = await visited(m, EVERYWHERE, { maxGE: 0 });
  assert.deepEqual(all, ['nested/leaf.glb', 'imp/0_0_0.glb', 'imp/1_0_0.glb', 'imp/1_1_0.glb', 'imp/1_0_1.glb', 'imp/1_1_1.glb']);
  assert.deepEqual(await visited(m, EVERYWHERE, { maxGE: 16 }), ['nested/leaf.glb', 'imp/0_0_0.glb'], 'the implicit root is fine enough');
  assert.deepEqual(await visited(m, boxM(5, 5, 60, 60), { maxGE: 0 }), ['nested/leaf.glb', 'imp/0_0_0.glb', 'imp/1_1_1.glb'], 'only the north-east cell touches the box');
});

test('meshes: the frontier primitives that touch the box, merged, in ECEF', async () => {
  const all = await extractMeshDocument({ url: B + 'ts.json', bb: EVERYWHERE, deps: (await replaceTree()).deps });
  assert.equal(all.primitives, 2); assert.equal(all.tiles, 2);
  const east = await extractMeshDocument({ url: B + 'ts.json', bb: boxM(40, -5, 60, 5), deps: (await replaceTree()).deps });
  assert.equal(east.primitives, 1);
  const back = await io.readBinary(await io.writeBinary(east.document));
  const p = back.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('POSITION').getElement(0, [0, 0, 0]);
  const [lon, lat] = ecefToLlh(...p);
  assert.ok(Math.abs((lon - LON) * M_PER_DEG_LON - 50) < 0.5 && Math.abs((lat - LAT) * M_PER_DEG_LAT) < 0.5, 'the east triangle, where it is on the globe');
});

test('zip and cropped tileset: the tiles untouched, placed by their world transform', async () => {
  const m = await addTree(), out = chunksSink(false);
  const r = await extractZip({ url: B + 'ts.json', bb: boxM(20, -40, 90, 40), deps: m.deps }, out.sink);
  const zip = out.bytes();
  assert.equal(r.tiles, 2); assert.equal(r.bytes, zip.length);
  const { count, dirOffset, dirSize } = zipDirectory(zip, zip.length);
  const entries = zipEntries(zip.subarray(dirOffset, dirOffset + dirSize), count);
  assert.deepEqual(entries.map((e) => e.name), ['tiles/tile_0.glb', 'tiles/tile_1.glb', 'tileset.json']);
  const data = (e) => zip.subarray(e.offset + 30 + e.name.length, e.offset + 30 + e.name.length + e.size);
  assert.deepEqual(Buffer.from(data(entries[1])), Buffer.from(await m.fetchBytes(B + 'sub/east.glb')), 'the tile as it was fetched');
  const ts = JSON.parse(data(entries[2]).toString('utf8'));
  assert.deepEqual(ts.root.children.map((c) => c.content.uri), ['tiles/tile_0.glb', 'tiles/tile_1.glb']);
  assert.deepEqual(ts.root.children[1].transform, ROOT_M);

  const { tileset, tiles } = await extractTilesetJson({ url: B + 'ts.json', bb: EVERYWHERE, deps: (await addTree()).deps });
  assert.equal(tiles, 3);
  assert.deepEqual(tileset.root.children.map((c) => c.content.uri), [B + 'root.glb', B + 'west.glb', B + 'sub/east.glb'], 'absolute tile urls');
  for (const s of ['', 'a', 'tileset.json', 'x'.repeat(5000)]) assert.equal(crc32(Buffer.from(s)), nodeCrc32(Buffer.from(s)) >>> 0);
});

test('a cancelled extract stops at the next tile; an unreadable tile is skipped', async () => {
  const m = await addTree(), ctl = new AbortController();
  const seen = [];
  await assert.rejects(walkTileset(B + 'ts.json', EVERYWHERE, { fetchBytes: m.fetchBytes, signal: ctl.signal }, (url) => { seen.push(url); ctl.abort(new Error('stop')); }), /stop/);
  assert.equal(seen.length, 1);
  const broken = await addTree();
  broken.deps.fetchBytes = async (url) => { if (/west/.test(url)) throw new Error('503'); return broken.fetchBytes(url); };
  const out = chunksSink();
  assert.equal((await extractLas({ url: B + 'ts.json', bb: EVERYWHERE, deps: broken.deps }, out.sink)).points, 5);
});

test('an oriented box: the same box turned about its centre', () => {
  // 200 m east-west by 20 m north-south, turned 45°: its long axis now runs from north-west to south-east
  const at = (e, n) => [LON + e / M_PER_DEG_LON, LAT + n / M_PER_DEG_LAT, 0];
  const plain = boxM(-100, -10, 100, 10);
  assert.equal(inBbox(...at(90, 0), plain), true);
  assert.equal(inBbox(...at(60, -60), plain), false);
  const turned = orientBox(boxM(-100, -10, 100, 10), 45);
  assert.equal(inBbox(...at(90, 0), turned), false, 'the old east end is outside');
  assert.equal(inBbox(...at(60, -60), turned), true, 'a compass heading of 45° swings the east end to the south-east');
  assert.equal(inBbox(...at(-60, 60), turned), true);
  assert.equal(inBbox(...at(60, 60), turned), false);
  assert.equal(inBbox(...at(60, -60).slice(0, 2), 2e4, turned), false, 'heights still clip');
  // the enclosing lon/lat box holds its corners, and a heading of 0 or 360 is the plain box
  const [w, s0, , e, n] = turned.outer;
  assert.ok(Math.abs((e - w) / 2 * M_PER_DEG_LON - 77.8) < 1.5 && Math.abs((n - s0) / 2 * M_PER_DEG_LAT - 77.8) < 1.5, 'half a diagonal each way');
  assert.equal(orientBox(boxM(-100, -10, 100, 10), 0).rot, undefined);
  assert.equal(orientBox(boxM(-100, -10, 100, 10), 360).rot, undefined);
});

test('an oriented box crops points and prunes tiles by its enclosing box', async () => {
  const pts = [[60, -60, 0], [90, 0, 0], [-60, 60, 0], [0, 0, 0]];
  const files = { 'ts.json': json({ asset: { version: '1.1' }, geometricError: 10, root: { transform: ROOT_M, boundingVolume: { box: box(0, 0, 120) }, geometricError: 0, refine: 'ADD', content: { uri: 'a.glb' } } }),
    'a.glb': await pointsGlb(pts) };
  const fetchBytes = async (u) => files[u.split('/').pop()];
  const readGlb = (b) => io.readBinary(b);
  const chunks = [];
  const r = await extractLas({ url: 'http://x/ts.json', bb: orientBox(boxM(-100, -10, 100, 10), 45), maxGE: 0, twoPass: true, deps: { fetchBytes, readGlb } }, { write: (b) => { chunks.push(b); } });
  assert.equal(r.points, 3, 'the three points along the turned axis; (90, 0) is out');
});

test('zip: more than 65 535 entries end with the ZIP64 records, fewer do not', async () => {
  const run = async (n) => {
    const parts = []; const zip = zipStore((b) => { parts.push(Buffer.from(b)); });
    const one = new Uint8Array([7]);
    for (let i = 0; i < n; i++) await zip.add(`t/${i}`, one);
    const end = await zip.end();
    return { end, file: Buffer.concat(parts) };
  };
  const small = await run(3);
  assert.equal(small.end.zip64, false);
  assert.equal(small.file.readUInt32LE(small.file.length - 22), 0x06054b50);
  assert.equal(small.file.readUInt16LE(small.file.length - 22 + 10), 3);
  const big = await run(70000);
  assert.equal(big.end.zip64, true);
  const f = big.file, eocd = f.length - 22, loc = eocd - 20, z = loc - 56;
  assert.equal(f.readUInt16LE(eocd + 10), 0xffff, 'the 16-bit count is the marker');
  assert.equal(f.readUInt32LE(loc), 0x07064b50);
  assert.equal(Number(f.readBigUInt64LE(loc + 8)), z, 'the locator points at the ZIP64 end record');
  assert.equal(f.readUInt32LE(z), 0x06064b50);
  assert.equal(Number(f.readBigUInt64LE(z + 32)), 70000);
  const cdStart = Number(f.readBigUInt64LE(z + 48));
  assert.equal(f.readUInt32LE(cdStart), 0x02014b50, 'the central directory is where the record says');
  assert.equal(f.readUInt32LE(eocd + 16), cdStart, 'and still fits the 32-bit field here');
});

// ── implicit tilesets bounded by a region (pg2b3dm writes those) ────────────────────────────────────────────────────
const RAD = Math.PI / 180;
/** One point at (lon, lat, h), as a tile whose vertices are ECEF minus the tileset's origin. */
const pointTile = (o, lon, lat, h) => { const p = llhToEcef(lon, lat, h), [x, y, z] = [0, 1, 2].map((i) => p[i] - o[i]); return pointsGlb([[x, y, z]]); };
/** An implicit tree of `levels` levels over a region (degrees): one point at the centre of every cell of the last level. */
async function regionTree(scheme, levels, [w, s, e, n, h0, h1]) {
  const octree = scheme === 'OCTREE', origin = llhToEcef(w, s, h0), files = new Map(), N = 2 ** (levels - 1);
  const transform = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...origin, 1];
  files.set(B + 'ts.json', json({ asset: { version: '1.1' }, geometricError: 100, root: { transform, refine: 'ADD', geometricError: 64,
    boundingVolume: { region: [w * RAD, s * RAD, (e > 180 ? e - 360 : e) * RAD, n * RAD, h0, h1] }, content: { uri: 'c/{level}/{x}/{y}/{z}.glb' },
    implicitTiling: { subdivisionScheme: scheme, subtreeLevels: levels, availableLevels: levels, subtrees: { uri: 's/{level}.{x}.{y}.{z}.subtree' } } } }));
  // every tile there, content on the last level only
  const kids = octree ? 8 : 4, first = (kids ** (levels - 1) - 1) / (kids - 1), total = (kids ** levels - 1) / (kids - 1);
  const bits = new Uint8Array(8 * Math.ceil(total / 64)); for (let i = first; i < total; i++) bits[i >> 3] |= 1 << (i & 7);
  files.set(B + 's/0.0.0.0.subtree', json({ buffers: [{ uri: 'a.bin', byteLength: bits.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bits.length }],
    tileAvailability: { constant: 1 }, contentAvailability: [{ bitstream: 0 }], childSubtreeAvailability: { constant: 0 } }));
  files.set(B + 's/a.bin', bits);
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < (octree ? N : 1); z++)
    files.set(`${B}c/${levels - 1}/${x}/${y}/${z}.glb`, await pointTile(origin, w + (x + 0.5) * (e - w) / N, s + (y + 0.5) * (n - s) / N, octree ? h0 + (z + 0.5) * (h1 - h0) / N : (h0 + h1) / 2));
  return memory(files);
}

test('an implicit QUADTREE bounded by a region: the crop reads the cells in the box, whatever its heights', async () => {
  const R = [4, 52, 4.08, 52.04, 0, 80], m = await regionTree('QUADTREE', 4, R);          // 8 × 8 cells of 0.01° × 0.005°
  const all = chunksSink();
  assert.equal((await extractLas({ url: B + 'ts.json', bb: [3, 51, -10, 5, 53, 100], deps: m.deps }, all.sink)).points, 64);
  m.asked.length = 0;
  const out = chunksSink(), r = await extractLas({ url: B + 'ts.json', bb: [4.021, 52.011, 30, 4.039, 52.019, 50], deps: m.deps }, out.sink);
  assert.equal(r.points, 4);                                 // cells x 2 and 3, y 2 and 3
  assert.deepEqual(m.asked.filter((u) => u.endsWith('.glb')).map((u) => u.slice(B.length)).sort(), ['c/3/2/2/0.glb', 'c/3/2/3/0.glb', 'c/3/3/2/0.glb', 'c/3/3/3/0.glb']);
  // the cropped tileset gives each tile its own region, heights whole
  const { tileset } = await extractTilesetJson({ url: B + 'ts.json', bb: [4.021, 52.011, 30, 4.029, 52.014, 50], deps: m.deps });
  const [child] = tileset.root.children, want = [4.02, 52.01, 4.03, 52.015].map((v) => v * RAD);
  assert.equal(tileset.root.children.length, 1);
  want.forEach((v, i) => assert.ok(Math.abs(child.boundingVolume.region[i] - v) < 1e-12));
  assert.deepEqual(child.boundingVolume.region.slice(4), [0, 80]);
});

test('an implicit OCTREE bounded by a region is cut in height too', async () => {
  const m = await regionTree('OCTREE', 3, [4, 52, 4.08, 52.04, 0, 80]);                  // 4 × 4 × 4 cells, 20 m high
  const out = chunksSink(), r = await extractLas({ url: B + 'ts.json', bb: [4.001, 52.001, 21, 4.019, 52.009, 39], deps: m.deps }, out.sink);
  assert.equal(r.points, 1);
  assert.deepEqual(m.asked.filter((u) => u.endsWith('.glb')), [B + 'c/2/0/0/1.glb']);
});

test('an implicit region across the antimeridian is cut across it', async () => {
  const m = await regionTree('QUADTREE', 2, [179.9, -17, 180.1, -16.9, 0, 80]);          // east is written −179.9
  const west = chunksSink(), east = chunksSink();
  assert.equal((await extractLas({ url: B + 'ts.json', bb: [179.9, -17, -10, 180, -16.9, 100], deps: m.deps }, west.sink)).points, 2);
  assert.equal((await extractLas({ url: B + 'ts.json', bb: [-180, -17, -10, -179.9, -16.9, 100], deps: m.deps }, east.sink)).points, 2);
});

test('implicitVolume: a turned box is cut along its own axes, a QUADTREE keeps the third one', () => {
  const box = [10, 20, 30, 0, 8, 0, -4, 0, 0, 0, 0, 6];      // turned 90°: x axis along +y, y axis along −x
  assert.deepEqual(implicitVolume({ box }, 'QUADTREE', 1, 1, 0, 0).box, [12, 24, 30, 0, 4, 0, -2, 0, 0, 0, 0, 6]);
  assert.deepEqual(implicitVolume({ box }, 'OCTREE', 1, 1, 0, 1).box, [12, 24, 33, 0, 4, 0, -2, 0, 0, 0, 0, 3]);
});

test('LAS: a box as wide as the world does not overflow the coordinates', async () => {
  const m = await addTree(), all = [-180, -90, -1e4, 180, 90, 1e4], out = chunksSink();
  const r = await extractLas({ url: B + 'ts.json', bb: all, deps: m.deps }, out.sink);
  assert.equal(r.points, 7);
  for (const [x, y, z] of lasPoints(out.bytes())) { const [lon, lat] = ecefToLlh(x, y, z); assert.ok(Math.abs(lon - LON) < 0.01 && Math.abs(lat - LAT) < 0.01, `${lon}, ${lat}`); }
});

// ── splats → LAS ──────────────────────────────────────────────────────────────────────────────────────────────────

const SPLATS = [[-60, 0, 2], [10, 5, 1], [20, -5, 3]];                    // east, north, up; the first one outside the box
const SPLAT_RGB = [[1, 0, 0], [0.5, 0.25, 0.75], [0, 1, 0]], SPLAT_OPACITY = [1, 0.5, 1];
const yUp = ([e, n, u]) => [e, u, -n];

/** The same splats as our converters write them: an SPZ payload in a GLB that REQUIRES the splat extensions. */
async function spzGlb() {
  const n = SPLATS.length, pos = Float32Array.from(SPLATS.flatMap(yUp));
  const spz = await buildSpzBuffer(pos, Float32Array.from(SPLAT_OPACITY), Float32Array.from(SPLAT_RGB.flat()), new Float32Array(n * 3).fill(0.1), Float32Array.from(SPLATS.flatMap(() => [0, 0, 0, 1])), n);
  return buildSpzGlb(spz, n, { minX: -60, minY: 0, minZ: -5, maxX: 60, maxY: 5, maxZ: 5 });
}
/** And uncompressed: KHR_gaussian_splatting with one accessor per attribute, under a node that moves them. */
function plainSplatGlb({ withDc = true } = {}) {
  const C0 = 0.28209479177387814, n = SPLATS.length;
  const cols = [SPLATS.flatMap((p) => yUp([p[0] - 5, p[1], p[2]])), withDc ? SPLAT_RGB.flat().map((v) => (v - 0.5) / C0) : SPLAT_RGB.flat().map(srgbToLinear), SPLAT_OPACITY].map((a) => Float32Array.from(a));
  const bin = Buffer.concat(cols.map((a) => Buffer.from(a.buffer))); let at = 0;
  const gltf = { asset: { version: '2.0' }, extensionsUsed: ['KHR_gaussian_splatting'], extensionsRequired: ['KHR_gaussian_splatting'],
    buffers: [{ byteLength: bin.length }], bufferViews: cols.map((a) => { const v = { buffer: 0, byteOffset: at, byteLength: a.byteLength }; at += a.byteLength; return v; }),
    accessors: cols.map((a, i) => ({ bufferView: i, componentType: 5126, count: n, type: i === 2 ? 'SCALAR' : 'VEC3' })),
    meshes: [{ primitives: [{ mode: 0, attributes: { POSITION: 0, [withDc ? 'KHR_gaussian_splatting:SH_DEGREE_0_COEF_0' : 'COLOR_0']: 1, 'KHR_gaussian_splatting:OPACITY': 2 }, extensions: { KHR_gaussian_splatting: { kernel: 'ellipse' } } }] }],
    nodes: [{ children: [1], translation: [2, 0, 0] }, { mesh: 0, translation: [3, 0, 0] }], scenes: [{ nodes: [0] }], scene: 0 };
  const js = Buffer.from(JSON.stringify(gltf)), jp = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(20); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + jp.length + bin.length, 8); head.writeUInt32LE(jp.length, 12); head.write('JSON', 16);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4);
  return new Uint8Array(Buffer.concat([head, jp, bh, bin]));
}
const splatTree = (glb, name = 'ts.json') => memory(new Map([
  [B + name, json({ asset: { version: '1.1' }, geometricError: 20, root: { transform: ROOT_M, boundingVolume: { box: box(0, 0, 100) }, geometricError: 0, refine: 'ADD', content: { uri: 'splats.glb' } } })],
  [B + 'splats.glb', new Uint8Array(glb)],
]));

for (const [name, make] of [['SPZ in glTF', spzGlb], ['KHR_gaussian_splatting', plainSplatGlb], ['KHR_gaussian_splatting with only COLOR_0', () => plainSplatGlb({ withDc: false })]]) {
  test(`LAS from splats (${name}): a point per centre in the box, its colour, its opacity as intensity`, async () => {
    const m = splatTree(await make()), out = chunksSink(), skipped = [];
    const r = await extractLas({ url: B + 'ts.json', bb: boxM(-40, -40, 40, 40), enu: true, deps: m.deps, onSkip: (u, e) => skipped.push(e.message) }, out.sink);
    assert.deepEqual(skipped, []); assert.equal(r.points, 2);
    const buf = out.bytes(), pts = lasPoints(buf), near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} for ${b}`);
    near(pts[1][0] - pts[0][0], 10, 0.01, 'east'); near(pts[1][1] - pts[0][1], -10, 0.01, 'north'); near(pts[1][2] - pts[0][2], 2, 0.01, 'up');
    SPLAT_RGB.slice(1).forEach((rgb, i) => rgb.forEach((v, k) => near(pts[i][3 + k] / 65535, v, 0.01, 'colour')));
    near(buf.readUInt16LE(375 + 12) / 65535, 0.5, 0.01, 'opacity'); assert.equal(buf.readUInt16LE(375 + 36 + 12), 65535);
  });
}

test('splats are placed the same way whatever format the tileset was streamed from', async () => {
  const glb = await spzGlb(), splat = await import('@playcanvas/splat-transform');
  for (const name of ['ts.json', 'ts.json?format=lcc', 'ts.json?format=sog', 'ts.json?format=rad']) {
    const m = splatTree(glb, name);
    const r = await extractSplats({ url: B + name, bb: [...boxM(-40, -40, 40, 40).slice(0, 2), H + 0.5, ...boxM(-40, -40, 40, 40).slice(3, 5), H + 4], format: 'ply', deps: { ...m.deps, splat } });
    assert.equal(r?.splats, 2, name);
  }
});
