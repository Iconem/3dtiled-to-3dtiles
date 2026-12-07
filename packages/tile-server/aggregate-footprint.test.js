// Dataset footprints: the ground outline of each dataset's root volume (a region's rectangle, a box's 4 ground corners,
// nothing for a sphere) with its height range, baked in manifests, handed out on each leaf of /aggregate/tileset.json
// (`extras.footprint` as a GeoJSON Polygon, `extras.heights`) and in /aggregate/footprints.geojson, and used for the
// regions of the groups above the leaves instead of the leaves' spheres. No network: bounds are baked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildAggregate, groundOfVolume } from './aggregate-live.js';
import { llhToEcef, ecefToLlh } from '../core/index.js';

const MODULE = pathToFileURL(fileURLToPath(new URL('./aggregate-live.js', import.meta.url))).href;
const D = Math.PI / 180;

/** The east/north/up frame at lon/lat (unit vectors, ECEF). */
function enu(lon, lat) {
  const lo = lon * D, la = lat * D;
  return {
    E: [-Math.sin(lo), Math.cos(lo), 0],
    N: [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)],
    U: [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)],
  };
}
/** A box in ECEF at lon/lat, half-sizes along east, north, up (metres), the axes given in `order`. */
function boxAt(lon, lat, h, [he, hn, hu], order = ['E', 'N', 'U']) {
  const f = enu(lon, lat), c = llhToEcef(lon, lat, h);
  const half = { E: he, N: hn, U: hu };
  return [...c, ...order.flatMap((k) => f[k].map((v) => v * half[k]))];
}
const ringArea = (ring) => { let a = 0; for (let i = 0; i + 1 < ring.length; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a / 2; };

test('groundOfVolume: a region is its rectangle and heights; a sphere and a local box have none', () => {
  const g = groundOfVolume({ region: [2 * D, 48 * D, 3 * D, 49 * D, -10, 250] });
  assert.deepEqual(g.footprint, [[2, 48], [3, 48], [3, 49], [2, 49], [2, 48]]);
  assert.deepEqual(g.heights, [-10, 250]);
  assert.ok(ringArea(g.footprint) > 0, 'counter-clockwise');
  assert.equal(groundOfVolume({ sphere: [...llhToEcef(2, 48, 0), 500] }), null);
  assert.equal(groundOfVolume({ box: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10] }), null, 'local frame');
});

test('groundOfVolume: a box gives its 4 ground corners, counter-clockwise, whichever axis is up and through a transform', () => {
  // 2 km × 1 km, 100 m tall, at Lyon, up axis written first
  const box = boxAt(4.85, 45.75, 200, [1000, 500, 50], ['U', 'E', 'N']);
  const g = groundOfVolume({ box });
  assert.equal(g.footprint.length, 5);
  assert.deepEqual(g.footprint[0], g.footprint[4]);
  assert.ok(ringArea(g.footprint) > 0, 'counter-clockwise');
  const lons = g.footprint.map((p) => p[0]), lats = g.footprint.map((p) => p[1]);
  const dLon = 1000 / (6378137 * Math.cos(45.75 * D)) / D, dLat = 500 / 6367000 / D;
  assert.ok(Math.abs(Math.max(...lons) - (4.85 + dLon)) < 2e-4 && Math.abs(Math.min(...lons) - (4.85 - dLon)) < 2e-4);
  assert.ok(Math.abs(Math.max(...lats) - (45.75 + dLat)) < 2e-4 && Math.abs(Math.min(...lats) - (45.75 - dLat)) < 2e-4);
  // heights 150..250 m, the bottom face a little lower in its middle-free corners (curvature): within a metre
  assert.ok(Math.abs(g.heights[0] - 150) < 1 && Math.abs(g.heights[1] - 250.1) < 1, String(g.heights));
  // the same box in a local frame moved by a root transform (column-major, translation only)
  const c = box.slice(0, 3);
  const local = [0, 0, 0, ...box.slice(3)];
  const T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...c, 1];
  assert.deepEqual(groundOfVolume({ box: local }, T).footprint, g.footprint);
});

test('groundOfVolume: a wide flat box counts how far its corners rise above the curved ground', () => {
  // 600 km × 600 km, 1 km tall, at 40° N, sitting on the ellipsoid at its centre: a flat face 424 km from its middle
  // to a corner stands about 14 km above the ellipsoid there (d² / 2R)
  const g = groundOfVolume({ box: boxAt(-3.7, 40.4, 500, [300000, 300000, 500]) });
  assert.ok(Math.abs(g.heights[0]) < 1 && g.heights[1] > 14000, String(g.heights));
  // the enclosing region holds every sample of the box
  const [w, s, e, n] = g.region;
  const [lon, lat] = ecefToLlh(...llhToEcef(-3.7, 40.4 + 2.69, 0));
  assert.ok(lat * D < n && lat * D > s && lon * D > w && lon * D < e);
});

test('leaves carry extras.footprint (GeoJSON) and extras.heights; groups take their heights from them, not from the spheres', async () => {
  // a dataset as wide as Spain's PNOA (a 330 km sphere) and a city, both with a baked footprint and heights
  const urls = ['https://a.example/spain/tileset.json', 'https://b.example/city/tileset.json', 'https://c.example/sphere/tileset.json'];
  const spain = groundOfVolume({ region: [-9 * D, 36 * D, 3 * D, 43.5 * D, -50, 3400] });
  const city = groundOfVolume({ box: boxAt(-3.7, 40.4, 650, [8000, 8000, 100]) });
  const known = {
    [urls[0]]: { sphere: [...llhToEcef(-3, 40, 0), 330000], geometricError: 330000, footprint: spain.footprint, heights: spain.heights },
    [urls[1]]: { sphere: [...llhToEcef(-3.7, 40.4, 650), 11400], geometricError: 11400, footprint: city.footprint, heights: city.heights },
    [urls[2]]: { sphere: [...llhToEcef(-3.6, 40.5, 600), 500], geometricError: 500 },
  };
  const ts = await buildAggregate(urls, { nest: 'on', known });
  const leaves = [];
  (function walk(t) { if (t.content?.uri) leaves.push(t); (t.children || []).forEach(walk); })(ts.root);
  const byUri = Object.fromEntries(leaves.map((t) => [t.content.uri, t]));
  assert.deepEqual(byUri[urls[0]].extras.footprint, { type: 'Polygon', coordinates: [spain.footprint] });
  assert.deepEqual(byUri[urls[0]].extras.heights, [-50, 3400]);
  assert.deepEqual(byUri[urls[1]].extras.footprint.coordinates[0], city.footprint);
  assert.equal(byUri[urls[2]].extras?.footprint, undefined, 'a sphere: no footprint, no made-up circle');
  assert.ok(byUri[urls[0]].boundingVolume.sphere, 'leaves keep their sphere');
  // every group region's heights: the small sphere's ±500 m and the footprints' heights, never ±330 km
  (function walk(t) {
    if (t.children && t.boundingVolume.region) {
      const [, , , , h0, h1] = t.boundingVolume.region;
      assert.ok(h0 > -1000 && h1 < 5000, `group heights ${h0}..${h1}`);
    }
    (t.children || []).forEach(walk);
  })(ts.root);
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

test('/aggregate/footprints.geojson: one Polygon per dataset with a footprint, the filters of index.json (format=, hide=, max_km=)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agg-fp-'));
  const sets = path.join(dir, 'sets');
  await mkdir(sets);
  const env = { AGGREGATE_CACHE_DIR: dir, AGGREGATE_SETS_DIR: sets };
  const reg = (w, s, e, n) => groundOfVolume({ region: [w * D, s * D, e * D, n * D, 0, 100] });
  const sph = (lon, lat, r) => [...llhToEcef(lon, lat, 50), r];
  const entries = [
    { url: 'https://a.example/one/tileset.json', format: '3dtiles', name: 'One', bounds: { sphere: sph(2.5, 48.5, 40000), geometricError: 40000, ...(({ footprint, heights }) => ({ footprint, heights }))(reg(2, 48, 3, 49)) } },
    { url: 'https://a.example/two/tileset.json', format: '3dtiles', name: 'Two', bounds: { sphere: sph(4.05, 48.05, 4000), geometricError: 4000, ...(({ footprint, heights }) => ({ footprint, heights }))(reg(4, 48, 4.1, 48.1)) } },
    { url: 'https://a.example/ball/tileset.json', format: '3dtiles', name: 'Ball', bounds: { sphere: sph(5, 48, 300), geometricError: 300 } },
  ];
  try {
    await writeFile(path.join(sets, 'fp.json'), JSON.stringify({ label: 'Footprints', entries }));
    const r = await request(env, '/aggregate/footprints.geojson?set=fp');
    assert.equal(r.status, 200, r.body);
    assert.equal(r.headers['Content-Type'], 'application/geo+json');
    const fc = JSON.parse(r.body);
    assert.equal(fc.type, 'FeatureCollection');
    assert.deepEqual(fc.features.map((f) => f.properties.name).sort(), ['One', 'Two']);
    const one = fc.features.find((f) => f.properties.name === 'One');
    assert.deepEqual(one.geometry, { type: 'Polygon', coordinates: [[[2, 48], [3, 48], [3, 49], [2, 49], [2, 48]]] });
    assert.deepEqual(Object.keys(one.properties).sort(), ['format', 'heights', 'id', 'name', 'url']);
    assert.equal(one.properties.url, entries[0].url);
    assert.equal(one.properties.format, '3dtiles');
    // the ids are index.json's
    const index = JSON.parse((await request(env, '/aggregate/index.json?set=fp')).body);
    assert.equal(index.datasets.find((d) => d.name === 'One').id, one.properties.id);
    // hide= and max_km= (twice the radius): One is 80 km wide
    const hidden = JSON.parse((await request(env, `/aggregate/footprints.geojson?set=fp&hide=${one.properties.id}`)).body);
    assert.deepEqual(hidden.features.map((f) => f.properties.name), ['Two']);
    const small = JSON.parse((await request(env, '/aggregate/footprints.geojson?set=fp&max_km=20')).body);
    assert.deepEqual(small.features.map((f) => f.properties.name), ['Two']);
    assert.equal(JSON.parse((await request(env, '/aggregate/index.json?set=fp&max_km=20')).body).count, 2, 'Two and the 600 m ball');
    assert.equal((await request(env, '/aggregate/footprints.geojson?set=fp&format=copc')).status, 400, 'nothing left: as index.json');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
