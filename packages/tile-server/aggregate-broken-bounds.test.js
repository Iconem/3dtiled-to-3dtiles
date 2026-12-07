// One dataset with broken bounds must not sink a mosaic. Lota_House_HR_SL (an I3S house in Brisbane on
// tiles.arcgis.com) declares node boxes of 400 to 5 600 km and a root of 162 744 km for a 5 km layer: in the world
// set its /stream root had a 424 000 km sphere, every camera on Earth was inside it, and its 6 800 tiles filled the
// viewer's queues and cache on every view. Two guards: the I3S reader caps node boxes to the layer's extent, and the
// mosaic reports a child larger than the Earth instead of mosaicking it. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAggregate, MAX_CHILD_RADIUS, referenceGe } from './aggregate-live.js';
import { i3sObbCap, clampObb } from './i3s-live.js';
import { llhToEcef } from '../core/index.js';

const at = (lon, lat, r = 300) => ({ sphere: [...llhToEcef(lon, lat, 100), r], geometricError: r });

test('a child sphere larger than the Earth is reported as unplaced, the others are mosaicked', async () => {
  const urls = ['https://a.example/ok/tileset.json', 'https://b.example/broken/tileset.json', 'https://c.example/country/tileset.json'];
  const known = { [urls[0]]: at(7.75, 48.58), [urls[1]]: at(153.18, -27.46, 424684098), [urls[2]]: at(2.5, 46.5, 1.07e6) };
  const ts = await buildAggregate(urls, { nest: 'off', known });
  const uris = [];
  (function walk(t) { if (t.content?.uri) uris.push(t.content.uri); for (const c of t.children || []) walk(c); })(ts.root);
  assert.deepEqual(uris.sort(), [urls[0], urls[2]].sort());
  const un = ts.asset.extras.unplaced;
  assert.equal(un.length, 1);
  assert.equal(un[0].url, urls[1]);
  assert.match(un[0].reason, /larger than the Earth/);
  assert.ok(ts.root.boundingVolume.sphere ? ts.root.boundingVolume.sphere[3] < MAX_CHILD_RADIUS : true);
});

test('a global dataset (a sphere about the size of the Earth) is kept', async () => {
  const urls = ['https://g.example/world/tileset.json', 'https://a.example/ok/tileset.json'];
  // centred 2 000 km up (a centre near the ECEF origin is the older "no georeference" rule), radius 11 000 km
  const known = { [urls[0]]: { sphere: [...llhToEcef(0, 0, 2e6), 1.1e7], geometricError: 1e7 }, [urls[1]]: at(7.75, 48.58) };
  const ts = await buildAggregate(urls, { nest: 'off', known });
  assert.equal(ts.asset.extras.unplaced, undefined);
});

test('a child declaring geometricError = Number.MAX_VALUE leaves every GE of the mosaic finite (JSON has no Infinity)', async () => {
  // Macao's 3D Map meshes: the groups above doubled MAX_VALUE to Infinity, JSON wrote null, the root never refined
  const urls = Array.from({ length: 6 }, (_, i) => `https://m${i}.example/tileset.json`);
  const known = Object.fromEntries(urls.map((u, i) => [u, at(113.54 + i * 0.01, 22.19 + i * 0.01, 2000)]));
  known[urls[0]].geometricError = Number.MAX_VALUE;
  known[urls[1]].geometricError = 1e30;
  const ts = JSON.parse(JSON.stringify(await buildAggregate(urls, { nest: 'auto', known })));
  const ges = [];
  (function walk(t) { ges.push(t.geometricError); for (const c of t.children || []) walk(c); })(ts.root);
  ges.push(ts.geometricError);
  assert.ok(ges.every((g) => typeof g === 'number' && Number.isFinite(g)), `GEs ${ges}`);
  assert.ok(ts.root.geometricError < 1e7, `root GE ${ts.root.geometricError}`);
});

test('referenceGe: the size wins over a huge or missing declared GE', () => {
  assert.equal(referenceGe(Number.MAX_VALUE, 1000), 16000);
  assert.equal(referenceGe(Infinity, 1000), 1000);
  assert.equal(referenceGe(undefined, 1000), 1000);
  assert.equal(referenceGe(2500, 1000), 2500);
  assert.equal(referenceGe(5, NaN), 5);                      // no radius: 1 m, cap 16
});

test('I3S node boxes are capped to the layer extent', () => {
  // Lota_House_HR_SL's layer: WGS84, store.extent 0.05° × 0.05° around Brisbane
  const sl = { store: { extent: [153.1537566187434, -27.48084434923883, 153.20356264511065, -27.431038322871593] } };
  const cap = i3sObbCap(sl, true);
  assert.ok(cap > 5000 && cap < 20000, `cap ${cap}`);
  const leaf = { center: [153.1639, -27.4475, 8], halfSize: [443678.8, 443678.8, 443678.8], quaternion: [0, 0, 0, 1] };
  clampObb(leaf, cap);
  assert.deepEqual(leaf.halfSize, [cap, cap, cap]);
  // a sane node is untouched
  const ok = { center: [153.1639, -27.4475, 8], halfSize: [12, 30, 8], quaternion: [0, 0, 0, 1] };
  clampObb(ok, cap);
  assert.deepEqual(ok.halfSize, [12, 30, 8]);
});

test('I3S cap: projected extents in CRS units, the height range, a floor, and no extent = no cap', () => {
  assert.equal(i3sObbCap({ store: { extent: [500000, 5000000, 500200, 5000100] } }, false), 1000);        // floor 1 km
  assert.equal(i3sObbCap({ fullExtent: { xmin: 0, ymin: 0, xmax: 30000, ymax: 40000, zmin: 0, zmax: 10 } }, false), 50000);
  assert.equal(i3sObbCap({ fullExtent: { xmin: 0, ymin: 0, xmax: 100, ymax: 100, zmin: -50, zmax: 2950 } }, false), 3000);
  assert.equal(i3sObbCap({}, true), null);
  assert.equal(i3sObbCap({ store: { extent: [0, 0, 0, 0] } }, true), null);
  assert.equal(i3sObbCap({ store: { extent: [500000, 5000000, 500200, 5000100] } }, true), null);          // not degrees
  const o = { halfSize: [5, 5, 5] };
  assert.equal(clampObb(o, null), o);
});

test('the proxy names a tileset by its path (3DTRjs tells an external tileset by the .json of the path only)', async () => {
  const { proxyPathFor, PROXY_TILESET_PATH } = await import('./proxy-live.js');
  assert.equal(PROXY_TILESET_PATH, '/proxy/tileset.json');
  assert.equal(proxyPathFor('https://demo3d.aerometrex.com/USA/x/Scene/Cesium_Brooklyn.json'), '/proxy/tileset.json');
  assert.equal(proxyPathFor('https://h.example/a/tileset.json?v=2'), '/proxy/tileset.json');
  assert.equal(proxyPathFor('https://demo3d.aerometrex.com/USA/x/Scene/Cesium_Brooklyn.b3dm'), '/proxy');
  assert.equal(proxyPathFor('https://h.example/tiles/0/0/0.glb'), '/proxy');
});
