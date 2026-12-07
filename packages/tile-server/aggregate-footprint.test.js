// A dataset's footprint follows its data: the tiles a few levels down its tree, unioned on a grid, traced
// into rings. No network: the tilesets are served by a fake fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataFootprint, frontierNodes, unionOutlines, saneFootprint, singleRing, ringsExtentKm, ringsAreaKm2, geometryFootprint } from './aggregate-footprint.js';
import { llhToEcef } from '../core/index.js';

const R = Math.PI / 180;
/** A region volume [w, s, e, n] in degrees. */
const region = (w, s, e, n) => ({ region: [w * R, s * R, e * R, n * R, 0, 100] });
const square = (lon, lat, d) => [[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d]];
const inside = (ring, [x, y]) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
/** A fake fetch over a { url: json | ArrayBuffer } map, counting requests. */
function fakeFetch(files) {
  const f = async (url) => {
    f.calls.push(url);
    const v = files[url];
    if (v === undefined) return { ok: false, status: 404 };
    return { ok: true, status: 200, json: async () => v, arrayBuffer: async () => (v instanceof ArrayBuffer ? v : new TextEncoder().encode(JSON.stringify(v)).buffer) };
  };
  f.calls = [];
  return f;
}

test('two far apart patches are two rings; touching tiles make one', () => {
  const two = unionOutlines([square(2, 48, 0.1), square(2.1, 48, 0.1), square(3, 48.5, 0.1)]);
  assert.equal(two.length, 2);
  for (const r of two) assert.deepEqual(r[0], r[r.length - 1], 'closed ring');
  // the larger patch (two tiles side by side) comes first and contains both tiles' centres
  assert.ok(inside(two[0], [2.05, 48.05]) && inside(two[0], [2.15, 48.05]));
  assert.ok(inside(two[1], [3.05, 48.55]));
  assert.ok(!inside(two[0], [2.6, 48.3]) && !inside(two[1], [2.6, 48.3]), 'the gap between them is not covered');
  const one = unionOutlines([square(2, 48, 0.1), square(2.1, 48, 0.1), square(2.1, 48.1, 0.1)]);
  assert.equal(one.length, 1);
  // an L of three tiles: the missing corner stays out, give or take the one-cell growth
  assert.ok(!inside(one[0], [2.03, 48.17]));
});

test('a hole is filled, slivers under minFraction of the area are dropped', () => {
  const ring = [];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (i !== 2 || j !== 2) ring.push(square(i * 0.1, j * 0.1, 0.1));
  const out = unionOutlines([...ring, square(3, 3, 0.0001)], { minFraction: 0.05 });
  assert.equal(out.length, 1);
  assert.ok(inside(out[0], [0.25, 0.25]), 'the hole in the middle is filled');
});

test('the walk reads a level down per external tileset and stops before 512 tiles', async () => {
  // root (Europe-wide box of two towns) → two external tilesets, each with a 4 × 4 grid of small tiles
  const town = (lon, lat) => ({ asset: { version: '1.1' }, root: { boundingVolume: region(lon, lat, lon + 0.2, lat + 0.2), geometricError: 100, refine: 'REPLACE',
    children: Array.from({ length: 16 }, (_, k) => ({ boundingVolume: region(lon + (k % 4) * 0.05, lat + Math.floor(k / 4) * 0.05, lon + (k % 4 + 1) * 0.05, lat + (Math.floor(k / 4) + 1) * 0.05), geometricError: 1, content: { uri: `t${k}.glb` } })) } });
  const files = {
    'https://h/tileset.json': { asset: { version: '1.1' }, root: { boundingVolume: region(2, 45, 8, 50), geometricError: 1e5, refine: 'REPLACE',
      children: [{ boundingVolume: region(2, 45, 2.2, 45.2), geometricError: 1e4, content: { uri: 'a/tileset.json' } }, { boundingVolume: region(7.8, 49.8, 8, 50), geometricError: 1e4, content: { uri: 'b/tileset.json?x=1' } }] } },
    'https://h/a/tileset.json': town(2, 45),
    'https://h/b/tileset.json?x=1': town(7.8, 49.8),
  };
  const fetchImpl = fakeFetch(files);
  const { nodes, requests } = await frontierNodes('https://h/tileset.json', { fetchImpl });
  assert.equal(nodes.length, 32);
  assert.equal(requests, 3);
  const fp = await dataFootprint('https://h/tileset.json', { fetchImpl: fakeFetch(files) });
  assert.equal(fp.rings.length, 2);
  const [ew, ns] = ringsExtentKm([fp.rings[0]]);
  assert.ok(ew < 40 && ns < 40, `a town is ~16 × 22 km, grown by a cell of the 128-cell grid (~5 km here): ${ew} × ${ns}`);
  // the old outline was the root's 6° × 5° rectangle
  assert.ok(ringsAreaKm2(fp.rings) < 0.01 * ringsAreaKm2([singleRing([[...square(2, 45, 6), [2, 45]]])]));
  // with a budget of one request, the root alone is read: the two child volumes stand for their towns
  const one = await frontierNodes('https://h/tileset.json', { fetchImpl: fakeFetch(files), maxRequests: 1 });
  assert.equal(one.nodes.length, 2);
});

test('implicit tiling: the root subtree, then the child subtrees it says exist', async () => {
  const files = {
    'https://h/t.json': { asset: { version: '1.1' }, root: { boundingVolume: region(10, 50, 11, 51), geometricError: 1e4, refine: 'ADD', content: { uri: '{level}/{x}/{y}.glb' },
      implicitTiling: { subdivisionScheme: 'QUADTREE', subtreeLevels: 2, availableLevels: 4, subtrees: { uri: 's/{level}/{x}/{y}.json' } } } },
    // levels 0–1 all there, and child subtrees under every level-1 tile
    'https://h/s/0/0/0.json': { tileAvailability: { constant: 1 }, contentAvailability: [{ constant: 1 }], childSubtreeAvailability: { constant: 1 } },
  };
  // the level-2 subtrees: only the one at (2, 0, 0) holds tiles (all of its two levels)
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) files[`https://h/s/2/${x}/${y}.json`] = { tileAvailability: { constant: x === 0 && y === 0 ? 1 : 0 }, childSubtreeAvailability: { constant: 0 } };
  const fetchImpl = fakeFetch(files);
  const { nodes } = await frontierNodes('https://h/t.json', { fetchImpl });
  assert.ok(fetchImpl.calls.includes('https://h/s/0/0/0.json'));
  assert.ok(fetchImpl.calls.some((u) => /\/s\/2\//.test(u)), 'a child subtree was read');
  assert.equal(nodes.length, 19, 'level 3: 15 subtree roots that hold nothing more, and the 4 level-3 tiles of (2, 0, 0)');
});

test('a point cloud keeps its data, not the shallow node of a few stray points', async () => {
  // an additive octree: one leaf at depth 1 far away (strays), the data 4 levels down near (5°, 45°)
  const deep = (d, w, s, size) => d === 4 ? { boundingVolume: region(w, s, w + size, s + size), geometricError: 0, content: { uri: 'x.glb' } }
    : { boundingVolume: region(w, s, w + size, s + size), geometricError: 1, content: { uri: 'x.glb' }, children: [deep(d + 1, w, s, size / 2), deep(d + 1, w + size / 2, s, size / 2)] };
  const files = { 'https://h/p.json': { asset: { version: '1.1' }, root: { boundingVolume: region(0, 40, 40, 60), geometricError: 10, refine: 'ADD',
    children: [deep(1, 5, 45, 1), { boundingVolume: region(30, 55, 35, 60), geometricError: 0, content: { uri: 'stray.glb' } }] } } };
  const loose = await dataFootprint('https://h/p.json', { fetchImpl: fakeFetch(files) });
  assert.ok(ringsExtentKm(loose.rings)[0] > 1000);
  const tight = await dataFootprint('https://h/p.json', { fetchImpl: fakeFetch(files), strays: true });
  assert.ok(ringsExtentKm(tight.rings)[0] < 150, JSON.stringify(ringsExtentKm(tight.rings)));
});

test('sanity: an outline wider than the bounding sphere, or a continent, is rejected', () => {
  const ring = [...square(5, 45, 1), [5, 45]];                       // ~79 × 111 km
  assert.ok(saneFootprint([ring], [0, 0, 0, 80e3]));
  assert.ok(!saneFootprint([ring], [0, 0, 0, 20e3]), 'wider than the 40 km sphere');
  assert.ok(!saneFootprint([[...square(-170, -50, 300), [-170, -50]]], null));
  assert.ok(!saneFootprint([[[1, 2], [3, NaN], [1, 2], [1, 2]]], null));
  // several rings → one for older readers: their convex hull
  const hull = singleRing([ring, [...square(7, 45, 0.5), [7, 45]]]);
  assert.ok(inside(hull, [6.5, 45.4]));
});

// ── from the top tile's geometry ──
/** The column-major ENU → ECEF matrix at lon, lat (degrees), h = 0. */
function enu(lon, lat) {
  const lo = lon * R, la = lat * R;
  const [x, y, z] = llhToEcef(lon, lat, 0);
  return [-Math.sin(lo), Math.cos(lo), 0, 0, -Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la), 0,
    Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la), 0, x, y, z, 1];
}
const pad = (n, k) => Math.ceil(n / k) * k;
/** A pnts of quantized positions (east, north, up in metres, within the volume offset + scale). */
function quantizedPnts(points, offset, scale) {
  const ft = { POINTS_LENGTH: points.length, POSITION_QUANTIZED: { byteOffset: 0 }, QUANTIZED_VOLUME_OFFSET: offset, QUANTIZED_VOLUME_SCALE: scale };
  let json = JSON.stringify(ft);
  json += ' '.repeat(pad(28 + json.length, 8) - 28 - json.length);
  const bin = pad(points.length * 6, 8);
  const buf = new ArrayBuffer(28 + json.length + bin), dv = new DataView(buf);
  new Uint8Array(buf).set(new TextEncoder().encode('pnts'), 0);
  dv.setUint32(4, 1, true); dv.setUint32(8, buf.byteLength, true); dv.setUint32(12, json.length, true); dv.setUint32(16, bin, true);
  new Uint8Array(buf).set(new TextEncoder().encode(json), 28);
  points.forEach((p, i) => p.forEach((v, k) => dv.setUint16(28 + json.length + i * 6 + k * 2, Math.round(((v - offset[k]) / scale[k]) * 65535), true)));
  return buf;
}
/** A glb whose POSITION is normalized int16 (KHR_mesh_quantization), dequantized by its node's scale. */
function quantizedGlb(points, scale) {
  const bin = new ArrayBuffer(pad(points.length * 8, 4)), dv = new DataView(bin);
  points.forEach((p, i) => p.forEach((v, k) => dv.setInt16(i * 8 + k * 2, Math.round((v / scale) * 32767), true)));
  const json = { asset: { version: '2.0' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, scale: [scale, scale, scale] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5122, normalized: true, count: points.length, type: 'VEC3' }],
    bufferViews: [{ buffer: 0, byteLength: bin.byteLength, byteStride: 8 }], buffers: [{ byteLength: bin.byteLength }] };
  let js = JSON.stringify(json); js += ' '.repeat(pad(js.length, 4) - js.length);
  const out = new ArrayBuffer(12 + 8 + js.length + 8 + bin.byteLength), o = new DataView(out);
  o.setUint32(0, 0x46546c67, true); o.setUint32(4, 2, true); o.setUint32(8, out.byteLength, true);
  o.setUint32(12, js.length, true); o.setUint32(16, 0x4e4f534a, true); new Uint8Array(out).set(new TextEncoder().encode(js), 20);
  o.setUint32(20 + js.length, bin.byteLength, true); o.setUint32(24 + js.length, 0x004e4942, true); new Uint8Array(out).set(new Uint8Array(bin), 28 + js.length);
  return out;
}

test('a tree of spheres is flagged, and its geometry gives the outline: quantized pnts at the root', async () => {
  // an L of points 2 km east and 1 km north at Denver, heights 1 600 to 1 650 m
  const pts = [];
  for (let i = 0; i <= 40; i++) { pts.push([i * 50, 0, 1600 + (i % 5) * 10]); pts.push([0, i * 25, 1610]); }
  const T = enu(-105, 39.7);
  const files = {
    'https://h/t.json': { asset: { version: '1.0' }, geometricError: 100, root: { transform: T, boundingVolume: { sphere: [0, 0, 0, 3000] }, geometricError: 50, content: { uri: 'r.pnts' },
      children: [{ boundingVolume: { sphere: [1000, 0, 0, 1200] }, geometricError: 0, content: { uri: 'a.pnts' } }] } },
    'https://h/r.pnts': quantizedPnts(pts, [0, 0, 1500], [2000, 1000, 200]),
  };
  const tiles = await dataFootprint('https://h/t.json', { fetchImpl: fakeFetch(files) });
  assert.ok(tiles.spheresOnly, 'a sphere-only tree is flagged');
  const g = await geometryFootprint('https://h/t.json', { fetchImpl: fakeFetch(files) });
  assert.equal(g.files, 1);
  const [ew, ns] = ringsExtentKm(g.rings);
  assert.ok(Math.abs(ew - 2) < 0.05 && Math.abs(ns - 1) < 0.05, `the points' extent, not the sphere's: ${ew} × ${ns} km`);
  assert.ok(ringsAreaKm2(g.rings) < 1.1, 'the hull of an L is a triangle, about 1 km²');
  assert.ok(g.heights[0] >= 1595 && g.heights[0] <= 1601 && g.heights[1] >= 1639 && g.heights[1] <= 1645, `heights ${g.heights}`);
});

test('geometry: quantized glb on the first content level, every file read, or none when there are too many', async () => {
  const T = enu(2.35, 48.85);
  // Y-up glTF: x east, -z north
  const quad = (e, n) => quantizedGlb([[e, 0, -n], [e + 500, 0, -n], [e + 500, 30, -n - 500], [e, 30, -n - 500]], 4000);
  const files = { 'https://h/t.json': { asset: { version: '1.0' }, geometricError: 100, root: { transform: T, boundingVolume: { box: [0, 0, 0, 4000, 0, 0, 0, 4000, 0, 0, 0, 100] }, geometricError: 50,
    children: [0, 1, 2].map((i) => ({ boundingVolume: { box: [i * 1000, 0, 0, 500, 0, 0, 0, 500, 0, 0, 0, 50] }, geometricError: 10, content: { uri: `${i}.glb` } })) } } };
  [0, 1, 2].forEach((i) => { files[`https://h/${i}.glb`] = quad(i * 1000, 0); });
  const g = await geometryFootprint('https://h/t.json', { fetchImpl: fakeFetch(files) });
  assert.equal(g.files, 3);
  const [ew, ns] = ringsExtentKm(g.rings);
  assert.ok(Math.abs(ew - 2.5) < 0.05 && Math.abs(ns - 0.5) < 0.05, `${ew} × ${ns} km`);
  assert.ok(g.heights[0] >= -1 && g.heights[1] <= 31);
  assert.equal(await geometryFootprint('https://h/t.json', { fetchImpl: fakeFetch(files), maxFiles: 2 }), null, 'a hull of part of the level would be wrong');
});
