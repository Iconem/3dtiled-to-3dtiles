// &snap= on a mosaic: the datasets of one platform scene (group) move by ONE offset, measured over all their bins;
// a dataset alone keeps its own. Local HTTP server, pnts tiles, the bare ellipsoid as terrain: no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { llhToEcef } from '../core/index.js';

const dir = await mkdtemp(path.join(tmpdir(), 'agg-snap-scene-'));
process.env.AGGREGATE_CACHE_DIR = dir;
const { buildAggregate } = await import('./aggregate-live.js');

const D = Math.PI / 180;
/** A pnts tile: a 40 × 40 grid of points over `size` metres at lon/lat, height h(e, n) (east/north metres). */
function pnts(lon, lat, size, h) {
  const rtc = llhToEcef(lon, lat, 0);
  const pts = [];
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
    const e = (i / 39 - 0.5) * size, n = (j / 39 - 0.5) * size;
    for (const z of [].concat(h(e, n))) {
      const p = llhToEcef(lon + e / (111320 * Math.cos(lat * D)), lat + n / 110540, z);
      pts.push(p[0] - rtc[0], p[1] - rtc[1], p[2] - rtc[2]);
    }
  }
  const count = pts.length / 3;
  let ft = JSON.stringify({ POINTS_LENGTH: count, POSITION: { byteOffset: 0 }, RTC_CENTER: rtc });
  while ((28 + ft.length) % 8) ft += ' ';
  const body = Buffer.alloc(count * 12);
  pts.forEach((v, k) => body.writeFloatLE(v, k * 4));
  const head = Buffer.alloc(28);
  head.write('pnts', 0); head.writeUInt32LE(1, 4); head.writeUInt32LE(28 + ft.length + body.length, 8);
  head.writeUInt32LE(ft.length, 12); head.writeUInt32LE(body.length, 16);
  return Buffer.concat([head, Buffer.from(ft), body]);
}

const LON = 12.49, LAT = 41.89;
const datasets = {
  // a square 10 m under the ellipsoid, with a building (walls from -10 to +12 m) over its east quarter
  a: { lon: LON, lat: LAT, size: 120, h: (e) => (e > 30 ? [-10, 0, 6, 12] : -10) },
  // the facade scan of the same site, its ground 6 m under
  b: { lon: LON + 0.0005, lat: LAT, size: 60, h: () => -6 },
  // another site, alone: its own offset
  c: { lon: LON + 0.2, lat: LAT, size: 80, h: () => -3 },
};

test('one offset per scene, its own for a dataset alone', async () => {
  const server = http.createServer((req, res) => {
    const [, name, file] = /^\/(\w)\/(.+)$/.exec(req.url) || [];
    const d = datasets[name];
    if (!d) { res.writeHead(404); res.end(); return; }
    if (file === 'tileset.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ asset: { version: '1.0' }, geometricError: 100, root: { boundingVolume: { sphere: [...llhToEcef(d.lon, d.lat, 0), d.size] }, geometricError: 0, refine: 'ADD', content: { uri: 'root.pnts' } } }));
    } else { res.writeHead(200); res.end(pnts(d.lon, d.lat, d.size, d.h)); }
  });
  await new Promise((go) => server.listen(0, '127.0.0.1', go));
  const base = `http://127.0.0.1:${server.address().port}`;
  const urls = ['a', 'b', 'c'].map((n) => `${base}/${n}/tileset.json`);
  const known = Object.fromEntries(['a', 'b', 'c'].map((n, i) => [urls[i], { sphere: [...llhToEcef(datasets[n].lon, datasets[n].lat, 0), datasets[n].size], geometricError: 100 }]));
  try {
    const groups = { [urls[0]]: 'scene:site', [urls[1]]: 'scene:site' };
    const ts = await buildAggregate(urls, { nest: 'off', known, snap: 'wgs84', ttlMs: 0, sceneGroups: groups });
    const leaves = [];
    (function walk(t) { if (t.content?.uri) leaves.push(t); (t.children || []).forEach(walk); })(ts.root);
    const snap = Object.fromEntries(leaves.map((t) => [t.content.uri, t.extras.snap]));
    assert.equal(snap[urls[0]].dz, snap[urls[1]].dz, 'one offset for the scene');
    assert.deepEqual(snap[urls[0]].scene, { group: 'scene:site', datasets: 2 });
    assert.equal(snap[urls[0]].by, 'open ground');
    // open bins: a's 48 at 10 m, b's 64 at 6 m → the median is b's 6 m; the building's bins are left out
    assert.ok(Math.abs(snap[urls[0]].dz - 6) < 0.3, `scene dz ${snap[urls[0]].dz}`);
    assert.equal(snap[urls[2]].scene, undefined);
    assert.ok(Math.abs(snap[urls[2]].dz - 3) < 0.3, `alone dz ${snap[urls[2]].dz}`);
    // without groups, each its own (a: its open ground, not the building)
    const ts2 = await buildAggregate(urls, { nest: 'off', known, snap: 'wgs84', ttlMs: 0 });
    const a2 = ts2.root.children.find((t) => t.content?.uri === urls[0]);
    assert.ok(Math.abs(a2.extras.snap.dz - 10) < 0.3, `a alone ${a2.extras.snap.dz}`);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
