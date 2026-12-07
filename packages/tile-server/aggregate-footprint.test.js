// A dataset's footprint follows its data: the tiles a few levels down its tree, unioned on a grid, traced
// into rings. No network: the tilesets are served by a fake fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataFootprint, frontierNodes, unionOutlines, saneFootprint, singleRing, ringsExtentKm, ringsAreaKm2 } from './aggregate-footprint.js';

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
