// Local-frame datasets placed from their platform's rectangle or pin (scripts/lib/iconem-local-placement.mjs): the EWKB
// rectangle, the origin that puts a cloud's box on its pin, shared frames, the &lon=&lat=&alt= the entry's /stream URL
// carries, and the `placement` marker index.json and footprints.geojson hand out. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEwkbPolygon, ringCentre, originFor, anchorOf, sharedFrameOf, nativeAnchor } from '../../scripts/lib/iconem-local-placement.mjs';
import { entryProbeUrl } from './aggregate-live.js';
import { placementMatrix, mat4Multiply, ecefToLlh, llhToEcef } from '../core/index.js';

const MODULE = pathToFileURL(fileURLToPath(new URL('./aggregate-live.js', import.meta.url))).href;

/** EWKB of a polygon: little or big endian, with or without an SRID, optionally wrapped in a MultiPolygon. */
function ewkb(ring, { le = true, srid = 4326, multi = false } = {}) {
  const parts = [];
  const head = (type, withSrid) => {
    const b = Buffer.alloc(withSrid ? 9 : 5);
    b[0] = le ? 1 : 0;
    const t = type | (withSrid ? 0x20000000 : 0);
    if (le) b.writeUInt32LE(t >>> 0, 1); else b.writeUInt32BE(t >>> 0, 1);
    if (withSrid) { if (le) b.writeUInt32LE(srid, 5); else b.writeUInt32BE(srid, 5); }
    return b;
  };
  const u32 = (v) => { const b = Buffer.alloc(4); if (le) b.writeUInt32LE(v); else b.writeUInt32BE(v); return b; };
  const f64 = (v) => { const b = Buffer.alloc(8); if (le) b.writeDoubleLE(v); else b.writeDoubleBE(v); return b; };
  if (multi) parts.push(head(6, srid != null), u32(1));
  parts.push(head(3, !multi && srid != null), u32(1), u32(ring.length), ...ring.flatMap(([x, y]) => [f64(x), f64(y)]));
  return Buffer.concat(parts).toString('hex').toUpperCase();
}

const RING = [[2.3154876, 48.8550632], [2.3154812, 48.8555325], [2.3161924, 48.8555368], [2.3161988, 48.8550675], [2.3154876, 48.8550632]];

test('parseEwkbPolygon: the asset rectangle, whatever the byte order, SRID or Multi wrapping; other CRSs and garbage give null', () => {
  assert.deepEqual(parseEwkbPolygon(ewkb(RING)), RING);
  assert.deepEqual(parseEwkbPolygon(ewkb(RING, { le: false })), RING);
  assert.deepEqual(parseEwkbPolygon(ewkb(RING, { srid: null })), RING);
  assert.deepEqual(parseEwkbPolygon(ewkb(RING, { multi: true })), RING);
  assert.equal(parseEwkbPolygon(ewkb(RING, { srid: 3857 })), null);
  assert.equal(parseEwkbPolygon(null), null);
  assert.equal(parseEwkbPolygon('not hex'), null);
  assert.equal(parseEwkbPolygon(ewkb(RING).slice(0, 60)), null, 'truncated');
  const [lon, lat] = ringCentre(RING);
  assert.ok(Math.abs(lon - 2.31584) < 1e-5 && Math.abs(lat - 48.85530) < 1e-5);
});

test('originFor + anchorOf: the cloud box centre lands on the pin and its bottom on the ground', () => {
  // a cloud whose /stream frame puts native (1100, 2000, 80) at its origin, probed at lon = lat = alt = 0
  const box = [1026, 1936, 31, 1173, 2043, 129];
  const shift = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1100, -2000, -80, 1];
  const T = mat4Multiply(placementMatrix(0, 0, 0), shift);
  const anchor = anchorOf({ native: { transform: T } }, box);
  assert.ok(Math.abs(anchor.e - -0.5) < 1e-3 && Math.abs(anchor.n - -10.5) < 1e-3 && Math.abs(anchor.u - -49) < 1e-3, JSON.stringify(anchor));
  const pin = [2.3499, 48.853], ground = 81.5;
  const o = originFor(pin, ground, anchor);
  // the same cloud placed by /stream at that origin: its anchor point is at the pin, on the ground
  const placed = mat4Multiply(placementMatrix(o.lon, o.lat, o.alt), shift);
  const q = nativeAnchor(box);
  const p = [0, 1, 2].map((r) => placed[r] * q[0] + placed[4 + r] * q[1] + placed[8 + r] * q[2] + placed[12 + r]);
  const [lon, lat, h] = ecefToLlh(...p);
  assert.ok(Math.abs(lon - pin[0]) < 1e-6 && Math.abs(lat - pin[1]) < 1e-6, `${lon}, ${lat}`);
  assert.ok(Math.abs(h - ground) < 0.05, String(h));
  // without a native transform: the root outline and heights (a COPC)
  const fp = [[-0.0001, -0.0002], [0.0003, -0.0002], [0.0003, 0.0002], [-0.0001, 0.0002], [-0.0001, -0.0002]];
  const a2 = anchorOf({ footprint: fp, heights: [-12, 30] }, null);
  assert.ok(Math.abs(a2.e - 11.13) < 0.05 && Math.abs(a2.n) < 1e-6 && a2.u === -12, JSON.stringify(a2));
  assert.equal(anchorOf({}, box), null);
});

test('sharedFrameOf: a box away from the origin inside a sibling\'s box shares its frame; a centred one, or one outside, does not', () => {
  const host = { name: 'site', format: 'potree', sceneId: 's', nativeBox: [628, 1500, 5, 1473, 2472, 735] };
  const guest = { name: 'detail', format: 'potree', sceneId: 's2', nativeBox: [1026, 1936, 31, 1173, 2043, 129] };
  const centred = { name: 'small', format: 'potree', sceneId: 's', nativeBox: [-5, -5, 0, 5, 5, 3] };
  const big = { name: 'all', format: 'potree', sceneId: 's', nativeBox: [-3000, -3000, -100, 3000, 3000, 900] };
  const copc = { name: 'detail_convert-copc', format: 'copc', sceneId: 's2' };
  assert.equal(sharedFrameOf(guest, [host, guest, big]), host, 'the smallest box it fits in');
  assert.equal(sharedFrameOf(centred, [host, centred, big]), null, 'centred: nesting says nothing');
  assert.equal(sharedFrameOf({ ...guest, nativeBox: [5000, 5000, 0, 5100, 5100, 10] }, [host]), null, 'outside');
  assert.equal(sharedFrameOf(copc, [host, guest, copc]), guest, 'a converted COPC: the cloud its name starts with');
  // identical boxes: the first one hosts the second, never both each other
  const twin = { ...guest, name: 'detail bis' };
  assert.equal(sharedFrameOf(twin, [guest, twin]), guest);
  assert.equal(sharedFrameOf(guest, [guest, twin]), null);
});

test('entryProbeUrl: a placed Potree / COPC entry is read through /stream with its &lon=&lat=&alt=', () => {
  const url = entryProbeUrl({ format: 'potree', url: 'https://a.example/s/x/cloud.js', lon: 2.35, lat: 48.85, alt: 120.5, placement: 'api-scene-point' }, 'http://test');
  assert.match(url, /\/stream\/tileset\.json\?format=potree&/);
  assert.match(url, /&lon=2\.35&lat=48\.85&alt=120\.5/);
});

function request(env, url) {
  const script = `
    import { handleAggregate } from ${JSON.stringify(MODULE)};
    const req = { method: 'GET', headers: { host: 'test' }, async *[Symbol.asyncIterator]() {} };
    let status = 0, headers = {}, out = '';
    const res = { writeHead(s, h) { status = s; headers = h || {}; return res; }, setHeader() {}, write(c) { out += c; return true }, end(c) { if (c) out += c; process.stdout.write(JSON.stringify({ status, headers, body: out })); process.exit(0); } };
    await handleAggregate(req, res, new URL(${JSON.stringify(url)}, 'http://test'));`;
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, ...env }, timeout: 20000, maxBuffer: 64 << 20 }, (err, stdout) => {
      if (err && !stdout) return reject(err);
      try { resolve(JSON.parse(stdout)); } catch { reject(new Error(`no answer: ${stdout}`)); }
    });
  });
}

test('/aggregate index.json and footprints.geojson say which datasets are placed approximately (`placement`)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agg-local-'));
  const sets = path.join(dir, 'sets');
  await mkdir(sets);
  const env = { AGGREGATE_CACHE_DIR: dir, AGGREGATE_SETS_DIR: sets };
  const sph = (lon, lat, r) => [...llhToEcef(lon, lat, 50), r];
  const square = (lon, lat, d) => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];
  const entries = [
    { url: 'https://a.example/placed/tileset.json', format: '3dtiles', name: 'Placed', placement: 'api-rectangle',
      bounds: { sphere: sph(2.3158, 48.8553, 40), geometricError: 40, footprint: square(2.3158, 48.8553, 0.0003), heights: [80, 110] } },
    { url: 'https://a.example/own/tileset.json', format: '3dtiles', name: 'Own',
      bounds: { sphere: sph(4.05, 48.05, 400), geometricError: 400, footprint: square(4.05, 48.05, 0.003), heights: [0, 100] } },
  ];
  try {
    await writeFile(path.join(sets, 'loc.json'), JSON.stringify({ label: 'Local', entries }));
    const index = JSON.parse((await request(env, '/aggregate/index.json?set=loc')).body);
    assert.equal(index.datasets.find((d) => d.name === 'Placed').placement, 'api-rectangle');
    assert.equal(index.datasets.find((d) => d.name === 'Own').placement, undefined);
    const fc = JSON.parse((await request(env, '/aggregate/footprints.geojson?set=loc')).body);
    assert.equal(fc.features.find((f) => f.properties.name === 'Placed').properties.placement, 'api-rectangle');
    assert.equal(fc.features.find((f) => f.properties.name === 'Own').properties.placement, undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
