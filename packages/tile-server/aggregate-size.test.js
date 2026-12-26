// The size rule of /aggregate (aggregate-size.js): a dataset's extent is its footprint's longer side, else its bounding
// sphere's diameter; the size-split sets (world-small / world-large, photomeshes-world-small / -large) and &min_km= /
// &max_km= select on it. Also the membership of world, open and world-all (flai only in world-all). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extentKm, ringsExtentKm, sizeTest, sizeRuleOfQuery, SPLIT_KM } from './aggregate-size.js';
import { __test, DEMO_SETS } from './aggregate-live.js';
import { licenceClass, licenceNonCommercial } from './aggregate-licence.js';
import { llhToEcef } from '../core/index.js';

const MODULE = pathToFileURL(fileURLToPath(new URL('./aggregate-live.js', import.meta.url))).href;
const box = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('extentKm: the footprint\'s longer side, else the sphere\'s diameter, else null', () => {
  // 1° of latitude ≈ 110.6 km; 1° of longitude at 60° N ≈ 55.7 km: the longer side is the north-south one
  near(extentKm({ footprint: box(10, 59.5, 11, 60.5), sphere: [0, 0, 0, 1] }), 110.6);
  // several rings: the box around all of them
  near(extentKm({ footprint: box(0, 0, 0.1, 0.1), footprints: [box(0, 0, 0.1, 0.1), box(0.4, 0, 0.5, 0.1)] }), 55.7);
  // a leaf's GeoJSON footprint, Polygon or MultiPolygon
  near(extentKm({ footprint: { type: 'Polygon', coordinates: [box(0, 0, 0.2, 0.1)] } }), 22.3);
  near(extentKm({ footprint: { type: 'MultiPolygon', coordinates: [[box(0, 0, 0.1, 0.1)], [box(0, 0.5, 0.1, 0.6)]] } }), 66.3);
  // no footprint: the sphere's diameter
  assert.equal(extentKm({ sphere: [1, 2, 3, 30000] }), 60);
  assert.equal(extentKm({}), null);
  assert.equal(extentKm(), null);
  // across the antimeridian: 179.9 E to 179.9 W is 0.2°, not 359.8°
  near(ringsExtentKm([box(179.9, 0, -179.9, 0.05)]), 22.3);
});

test('sizeTest: min_km inclusive, max_km inclusive, belowKm exclusive; unknown sizes kept only when asked', () => {
  const small = sizeTest({ belowKm: SPLIT_KM, unknown: 'keep' }), large = sizeTest({ minKm: SPLIT_KM });
  for (const km of [0.1, 49.99, 50, 50.01, 3000]) assert.notEqual(small(km), large(km), `${km} km is in exactly one half`);
  assert.equal(small(null), true);
  assert.equal(large(null), false);
  assert.equal(sizeTest({ maxKm: 20 })(20), true);
  assert.equal(sizeTest({ maxKm: 20 })(null), false);
  assert.equal(sizeTest({})(null), true, 'no bound: everything');
  assert.deepEqual(sizeRuleOfQuery(new URLSearchParams('min_km=5&max_km=x')), { minKm: 5, maxKm: undefined });
  assert.equal(sizeRuleOfQuery(new URLSearchParams('max_km=0')), null);
});

test('selectChildren: a size-split set keeps its half, &min_km= / &max_km= every child of known size', () => {
  const sph = (lon, lat, r) => [...llhToEcef(lon, lat, 0), r];
  const entries = [
    { url: 'https://a.example/site/tileset.json', name: 'Site', bounds: { sphere: sph(2, 48, 500), geometricError: 500, footprint: box(2, 48, 2.01, 48.01) } },
    { url: 'https://a.example/city/tileset.json', name: 'City', bounds: { sphere: sph(3, 48, 30000), geometricError: 30000, footprint: box(3, 48, 3.4, 48.3) } },
    // a 200 km region whose sphere alone would be 2 km wide: the footprint decides
    { url: 'https://a.example/region/tileset.json', name: 'Region', bounds: { sphere: sph(4, 46, 1000), geometricError: 1000, footprint: box(4, 45, 5, 46.8) } },
    // no footprint: a 120 km sphere
    { url: 'https://a.example/ball/tileset.json', name: 'Ball', bounds: { sphere: sph(5, 44, 60000), geometricError: 60000 } },
  ];
  const sets = {
    m: { label: 'M', entries, manifest: true },
    unknown: { label: 'U', entries: [{ url: 'https://a.example/nobounds/tileset.json', label: 'NoBounds' }] },
    small: { label: 'S', entries: [{ url: 'https://a.example/nobounds/tileset.json', label: 'NoBounds' }], include: ['m'], size: { belowKm: SPLIT_KM, unknown: 'keep' } },
    large: { label: 'L', entries: [], include: ['m'], size: { minKm: SPLIT_KM } },
  };
  const req = { headers: { host: 'test' } };
  const names = (q) => { const r = __test.selectChildren(req, new URL(`http://test/aggregate/tileset.json?${q}`), sets); return r.error ? r.error : r.items.map((it) => it.name).sort(); };
  assert.deepEqual(names('set=small'), ['City', 'NoBounds', 'Site']);
  assert.deepEqual(names('set=large'), ['Ball', 'Region']);
  assert.deepEqual(names('set=m&max_km=10'), ['Site']);
  assert.deepEqual(names('set=m&min_km=50'), ['Ball', 'Region']);
  assert.deepEqual(names('set=m&min_km=40&max_km=150'), ['Ball']);
  // the query leaves out a child of unknown size; a size-split set keeps it in its small half
  assert.match(String(names('set=unknown&max_km=10')), /no children left/);
  assert.deepEqual(names('set=small&max_km=10'), ['Site']);
  // a ?url= added to a size-split set is not subject to the set's rule
  assert.deepEqual(names('set=large&url=https://b.example/x/tileset.json').length, 3);
});

test('selectChildren: &id= keeps only the named datasets, the opposite of &hide=', () => {
  const entries = ['a', 'b', 'c'].map((n) => ({ url: `https://a.example/${n}/tileset.json`, name: n.toUpperCase() }));
  const sets = { m: { label: 'M', entries, manifest: true } };
  const req = { headers: { host: 'test' } };
  const sel = (q) => __test.selectChildren(req, new URL(`http://test/aggregate/tileset.json?${q}`), sets);
  const ids = sel('set=m').items.map((it) => it.id);
  assert.deepEqual(sel(`set=m&id=${ids[1]}`).items.map((it) => it.name), ['B']);
  assert.deepEqual(sel(`set=m&id=${ids[0]},${ids[2]}`).items.map((it) => it.name), ['A', 'C']);
  assert.deepEqual(sel(`set=m&id=${ids[0]}&id=${ids[1]}&hide=${ids[0]}`).items.map((it) => it.name), ['B']);
  assert.match(sel('set=m&id=nope').error, /id=1/);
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

test('set membership: flai, the US lidar and the regional entries out of world and open, world-all = world + them, each split adds up to its set, open + open-nc + licence-unknown + not open = world', async () => {
  const BLANKETS = ['flai', 'lidar-usa', 'lidar-usa-regional'];
  for (const name of ['open', 'open-nc', 'licence-unknown', 'world', 'world-small', 'world-large']) for (const b of BLANKETS) assert.ok(!DEMO_SETS[name].include.includes(b), `${name} has no ${b}`);
  assert.deepEqual(DEMO_SETS['world-all'].include, [...DEMO_SETS.world.include, ...BLANKETS]);
  // open-regional: open + the US lidar, under 50 km and of 50 km and more, a set of its own (open itself unchanged)
  assert.deepEqual(DEMO_SETS['open-regional'].include, [...DEMO_SETS.open.include, 'lidar-usa', 'lidar-usa-regional']);
  // the US lidar surveys under 50 km are regional lidar too (2026-12-25): a blanket, out of open; funes.world (CC BY-NC)
  // is read with the open sets, so open-nc serves it
  assert.ok(!DEMO_SETS.open.include.includes('lidar-usa') && DEMO_SETS['world-all'].include.includes('lidar-usa'));
  assert.ok(DEMO_SETS.open.include.includes('funes') && DEMO_SETS.world.include.filter((k) => k === 'funes').length === 1);
  // small-scans (interiors, building models, objects, homes, scans under 20 m) is read by every composite set, by its
  // licence rule (2026-12-24): listed once with the open sets, no entry copied
  for (const name of ['open', 'open-nc', 'licence-unknown', 'open-regional', 'world', 'world-small', 'world-large', 'world-all']) assert.equal(DEMO_SETS[name].include.filter((k) => k === 'small-scans').length, 1, `${name} reads small-scans once`);
  // regional lidar inside the other sets (2026-12-26, narrowed by round 5 to national and state-wide programmes and coarse
  // region-wide surveys): entries flagged `regional` leave open, open-nc, licence-unknown,
  // world and its halves; open-regional (by its licence rule) and world-all keep them
  for (const name of ['open', 'open-nc', 'licence-unknown', 'world', 'world-small', 'world-large']) assert.equal(DEMO_SETS[name].regional, false, `${name} leaves the regional entries out`);
  for (const name of ['open-regional', 'world-all']) assert.notEqual(DEMO_SETS[name].regional, false, `${name} keeps the regional entries`);
  const fileOf = (k) => JSON.parse(readFileSync(new URL(`./aggregate-sets/${k}.json`, import.meta.url), 'utf8')).entries;
  const regionalOf = (k, rule) => fileOf(k).filter((e) => e.regional && (!rule || licenceClass(e.licence) === rule)).length;
  const regionalAll = DEMO_SETS.world.include.reduce((s, k) => s + regionalOf(k), 0);
  const regionalOpen = DEMO_SETS.open.include.reduce((s, k) => s + regionalOf(k, 'open'), 0);
  assert.ok(regionalAll > 20 && regionalOpen > 0, 'the regional entries are flagged');
  for (const k of DEMO_SETS.world.include) for (const e of fileOf(k).filter((x) => x.regional)) assert.ok(typeof e.regionalReason === 'string' && e.regionalReason, `${k}: ${e.name} says why it is regional`);
  const dir = await mkdtemp(path.join(tmpdir(), 'agg-size-'));
  try {
    // no local sets, no shared folder: the committed manifests alone
    const env = { AGGREGATE_CACHE_DIR: dir, AGGREGATE_SETS_DIR: path.join(dir, 'none'), AGGREGATE_SETS_EXTRA: '' };
    const r = await request(env, '/aggregate/demo.json');
    assert.equal(r.status, 200, r.body);
    const demo = JSON.parse(r.body);
    const n = (k) => demo[k].count;
    assert.ok(n('flai') > 100, 'flai is still a set of its own');
    assert.ok(n('lidar-usa-regional') > 2000, 'the regional US lidar is a set of its own');
    assert.ok(n('lidar-usa') > 800, 'the US lidar surveys under 50 km are still a set of their own');
    assert.equal(n('world-all'), n('world') + n('flai') + n('lidar-usa') + n('lidar-usa-regional') + regionalAll);
    assert.equal(n('open-regional'), n('open') + n('lidar-usa') + n('lidar-usa-regional') + regionalOpen);
    assert.equal(n('world-small') + n('world-large'), n('world'));
    // a set served alone keeps its regional entries
    assert.equal(n('japan-pointclouds'), fileOf('japan-pointclouds').length);
    assert.equal(n('photomeshes-world-small') + n('photomeshes-world-large'), n('photomeshes-world'));
    assert.ok(n('world-large') > 0 && n('world-small') > n('world-large'));
    assert.ok(n('open') < n('world'));
    // three licence classes: open (its rule keeps open licences and grants alone), licence-unknown, not open: the sets
    // not open and open-nc (the open sets' entries under a Creative Commons NC/ND licence); world holds all, each entry once
    assert.equal(DEMO_SETS.open.licence, 'open');
    assert.equal(DEMO_SETS['open-regional'].licence, 'open');
    assert.deepEqual(DEMO_SETS['open-nc'].include, DEMO_SETS.open.include);
    assert.equal(demo['open-nc'].licence, 'nc');
    assert.ok(n('open-nc') > 400, 'Open Heritage 3D’s non-commercial scans are in open-nc');
    assert.ok(n('small-scans') > 200, 'small-scans is still a set of its own');
    assert.deepEqual(DEMO_SETS['licence-unknown'].include, DEMO_SETS.open.include);
    assert.equal(demo['licence-unknown'].licence, 'unknown');
    assert.ok(n('licence-unknown') > 1000, 'the public ArcGIS items of unstated licence are a class of their own');
    const notOpen = DEMO_SETS.world.include.filter((k) => !DEMO_SETS.open.include.includes(k));
    // the small scans under other restricting terms are in no licence class set: world alone takes them
    const smallRestricted = fileOf('small-scans').filter((e) => !e.regional && licenceClass(e.licence) === 'restricted' && !licenceNonCommercial(e.licence)).length;
    assert.ok(smallRestricted > 0);
    // the non-open sets' regional entries are in world-all, not world
    assert.equal(n('open') + n('open-nc') + n('licence-unknown') + smallRestricted + notOpen.reduce((sum, k) => sum + (demo[k]?.count ?? 0) - regionalOf(k), 0), n('world'));
    assert.deepEqual(demo['world-large'].size, { minKm: SPLIT_KM });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
