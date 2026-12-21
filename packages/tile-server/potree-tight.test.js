// Potree heights, outline and sphere from the box the points fill, not from the octree's cube: the cube of a cloud 3 km
// wide is 3 km tall, so a bake read its top 3 km up (Mont-Dore: 2,993 m).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';

process.env.AGGREGATE_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'potree-tight-'));
const { potreeTileset, potreeTightBox } = await import('./potree-live.js');
const { groundOfVolume, probeEntryBounds } = await import('./aggregate-live.js');

async function serve(t, files) {
  const server = http.createServer((req, res) => {
    const body = files[new URL(req.url, 'http://localhost').pathname];
    if (!body) { res.writeHead(404); res.end(); return; }
    res.writeHead(200); res.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('Potree 1.x: the stream root carries the tight box, and the aggregate probe measures heights and sphere on it', async (t) => {
  t.mock.method(console, 'log', () => {});
  // a 3 km cube in UTM 31N whose points lie between 100 m and 300 m
  const cloud = {
    version: '1.8', octreeDir: 'data', hierarchyStepSize: 5, spacing: 10, scale: 0.01,
    boundingBox: { lx: 500000, ly: 5000000, lz: 0, ux: 503000, uy: 5003000, uz: 3000 },
    tightBoundingBox: { lx: 500000, ly: 5000000, lz: 100, ux: 503000, uy: 5003000, uz: 300 },
    pointAttributes: [{ name: 'POSITION_CARTESIAN', size: 12 }, { name: 'RGBA_PACKED', size: 4 }],
  };
  const hrc = Buffer.alloc(5); hrc.writeUInt32LE(1, 1);
  const origin = await serve(t, { '/c/cloud.js': Buffer.from(JSON.stringify(cloud)), '/c/data/r/r.hrc': hrc });
  const ts = await potreeTileset(`${origin}/c/cloud.js`, { prefetch: 0, crs: 'EPSG:32631' });
  const tight = ts.root.extras.tight?.box;
  assert.equal(tight?.length, 12);
  const cube = groundOfVolume(ts.root.boundingVolume, ts.root.transform).heights;
  const fill = groundOfVolume({ box: tight }, ts.root.transform).heights;
  assert.ok(cube[1] > 2900, `cube top ${cube[1]}`);
  assert.ok(Math.abs(fill[0] - 100) < 2 && Math.abs(fill[1] - 300) < 2, `tight heights ${fill}`);

  // the aggregate's probe of that tileset (what the bake writes): heights and sphere from the tight box
  const tsOrigin = await serve(t, { '/tileset.json': Buffer.from(JSON.stringify(ts)) });
  const info = await probeEntryBounds({ url: `${tsOrigin}/tileset.json` }, tsOrigin, { fresh: true });
  assert.ok(Math.abs(info.heights[0] - 100) < 2 && Math.abs(info.heights[1] - 300) < 2, `probed heights ${info.heights}`);
  assert.ok(info.sphere[3] < 2200, `sphere r ${info.sphere[3]} (the cube's is 2,598 m)`);
  assert.ok(info.geometricError >= info.sphere[3]);
});

test('Potree 2: the tight box is the position attribute\'s min and max, clipped to the cube', () => {
  const rootBox = { min: [0, 0, 0], max: [100, 100, 100] };
  assert.deepEqual(potreeTightBox({ rootBox, meta: { attributes: [{ name: 'position', min: [10, -5, 20], max: [90, 80, 40] }] } }),
    { min: [10, 0, 20], max: [90, 80, 40] });
  assert.equal(potreeTightBox({ rootBox, meta: { attributes: [{ name: 'intensity', min: [0], max: [1] }] } }), null);
  assert.equal(potreeTightBox({ rootBox, src: { meta: { tightBoundingBox: { lx: 0, ly: 0, lz: 50, ux: 1, uy: 1, uz: 40 } } } }), null);
});

test('Potree 1.x explicit tree: node boxes are the octants cut to the box the points fill', async (t) => {
  t.mock.method(console, 'log', () => {});
  // a 3 km cube whose points lie between 100 m and 300 m; the root and one child (octant 0: the low x, y and z corner)
  const cloud = {
    version: '1.8', octreeDir: 'data', hierarchyStepSize: 5, spacing: 10, scale: 0.01,
    boundingBox: { lx: 0, ly: 0, lz: 0, ux: 3000, uy: 3000, uz: 3000 },
    tightBoundingBox: { lx: 0, ly: 0, lz: 100, ux: 2000, uy: 3000, uz: 300 },
    pointAttributes: [{ name: 'POSITION_CARTESIAN', size: 12 }, { name: 'RGBA_PACKED', size: 4 }],
  };
  const hrc = Buffer.alloc(10); hrc.writeUInt8(1, 0); hrc.writeUInt32LE(5, 1); hrc.writeUInt32LE(3, 6);
  const origin = await serve(t, { '/x/cloud.js': Buffer.from(JSON.stringify(cloud)), '/x/data/r/r.hrc': hrc });
  const ts = await potreeTileset(`${origin}/x/cloud.js`, { prefetch: 0, tiling: 'explicit', placement: 'none' });
  const half = (b) => [b[3], b[7], b[11]];
  assert.deepEqual(half(ts.root.boundingVolume.box), [1000, 1500, 100]);      // the cube's are 1500, 1500, 1500
  const kid = ts.root.children?.[0];
  assert.ok(kid, 'the child is in the tree');
  assert.deepEqual(half(kid.boundingVolume.box), [750, 750, 100]);          // octant 0: 1500 wide, its z cut to 100..300
  // the boxes are in the same frame as before: the centre z is the points' mid-height less the origin's
  assert.equal(ts.root.boundingVolume.box[2], kid.boundingVolume.box[2]);
});

test('boxToParent: a box under a transform keeps its shape, its centre moved and its axes turned', async () => {
  const { boxToParent } = await import('./aggregate-live.js');
  const box = [1, 2, 3, 10, 0, 0, 0, 20, 0, 0, 0, 5];
  // a quarter turn about z, then a move of (100, 0, 0)
  const T = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1];
  assert.deepEqual(boxToParent(box, T), [98, 1, 3, 0, 10, 0, -20, 0, 0, 0, 0, 5]);
  assert.deepEqual(boxToParent(box, null), box);
});
