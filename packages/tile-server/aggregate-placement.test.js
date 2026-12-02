// aggregate-placement.js: a platform's stored alignment (asset shift, scene Google / Cesium offset) → leaf transform.
import assert from 'node:assert/strict';
import test from 'node:test';
import { placementOf, placementTransform } from './aggregate-placement.js';
import { buildAggregate } from './aggregate-live.js';
import { llhToEcef, ecefToLlh, georefFromCrs, mat4Multiply } from '../core/index.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);
const apply = (m, [x, y, z]) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

// A synthetic site in UTM 33N (EPSG:32633): native centre (500 100, 4 980 000, 120 m).
const NATIVE_CENTRE = [500100, 4980000, 120];
const ORIGIN = [500000, 4979900, 100];                        // what /stream would subtract
const ROOT = georefFromCrs(ORIGIN, 'EPSG:32633');
const NATIVE_TO_ECEF = mat4Multiply(ROOT, T(-ORIGIN[0], -ORIGIN[1], -ORIGIN[2]));
const centre = apply(NATIVE_TO_ECEF, NATIVE_CENTRE);
const sphere = [...centre, 80];
const heightOf = (p) => ecefToLlh(...p)[2];
const zShift = (dz) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, dz, 1];

test('placementOf keeps only what moves a dataset', () => {
  assert.equal(placementOf({ format: 'potree' }), null);
  assert.equal(placementOf({ format: 'potree', shift: zShift(0), useCrsTransform: true }), null);       // identity
  assert.equal(placementOf({ format: 'potree', cesiumOffset: -974, cesiumOffsetSource: 'auto' }), null); // automatic: aligns nothing
  assert.deepEqual(placementOf({ format: 'potree', cesiumOffset: 12, cesiumOffsetSource: 'manual', epsg: '32633' }),
    { cesiumOffset: 12, epsg: '32633', format: 'potree' });
  assert.deepEqual(placementOf({ format: 'copc', googleOffset: -20 }), { googleOffset: -20, format: 'copc' });
});

test('a Google offset moves the data by MINUS the offset along the up (Google stays put)', () => {
  // the platform raised Google by −53 m (lowered it) to meet the data: the data really sits 53 m higher
  const r = placementTransform({ format: 'potree', googleOffset: -53 }, { sphere });
  near(heightOf(apply(r.transform, centre)) - heightOf(centre), 53, 1e-3, 'height change');
  near(r.moved, 53, 1e-6, 'moved');
  const lo = ecefToLlh(...centre), hi = ecefToLlh(...apply(r.transform, centre));
  near(hi[0], lo[0], 1e-9, 'lon'); near(hi[1], lo[1], 1e-9, 'lat');
});

test('a manual Cesium offset moves the data by PLUS the offset (the data is what Cesium mode moves)', () => {
  const r = placementTransform({ format: 'potree', cesiumOffset: 104 }, { sphere });
  near(heightOf(apply(r.transform, centre)) - heightOf(centre), 104, 1e-3, 'height change');
});

test('a Potree shift applies in the native frame: a +Z shift is a rise along the up', () => {
  const r = placementTransform({ format: 'potree', shift: zShift(45.65), useCrsTransform: false }, { sphere, native: { transform: NATIVE_TO_ECEF } });
  near(heightOf(apply(r.transform, centre)) - heightOf(centre), 45.65, 1e-3, 'height change');
  // a native +X shift moves along the grid's x axis (not exactly east: grid convergence)
  const rx = placementTransform({ format: 'potree', shift: T(10, 0, 0) }, { sphere, native: { transform: NATIVE_TO_ECEF } });
  const expect = apply(NATIVE_TO_ECEF, [NATIVE_CENTRE[0] + 10, NATIVE_CENTRE[1], NATIVE_CENTRE[2]]);
  apply(rx.transform, centre).forEach((v, i) => near(v, expect[i], 1e-6, `x shift axis ${i}`));
});

test('without a native frame, the shift frame is rebuilt from the scene EPSG code', () => {
  const r = placementTransform({ format: 'copc', shift: T(10, -5, 2), epsg: '32633' }, { sphere });
  const expect = apply(NATIVE_TO_ECEF, [NATIVE_CENTRE[0] + 10, NATIVE_CENTRE[1] - 5, NATIVE_CENTRE[2] + 2]);
  apply(r.transform, centre).forEach((v, i) => near(v, expect[i], 1e-3, `axis ${i}`));
});

test('a 3D Tiles shift is in the tileset (ECEF) frame, and dropped without useCrsTransform as on the platform', () => {
  const s = T(1, 2, 3);
  assert.equal(placementTransform({ format: '3dtiles', shift: s, useCrsTransform: false }, { sphere }), null);
  const r = placementTransform({ format: '3dtiles', shift: s, useCrsTransform: true }, { sphere });
  apply(r.transform, centre).forEach((v, i) => near(v, centre[i] + [1, 2, 3][i], 1e-6, `axis ${i}`));
});

test('shift then Google offset compose: the offset is taken along the up at the shifted centre', () => {
  const r = placementTransform({ format: 'potree', shift: zShift(-2.34), googleOffset: 20 }, { sphere, native: { transform: NATIVE_TO_ECEF } });
  near(heightOf(apply(r.transform, centre)) - heightOf(centre), -2.34 - 20, 1e-3, 'height change');
});

test('buildAggregate gives a placed child a leaf transform and a sphere that still encloses it', async () => {
  const url = 'https://example.invalid/synthetic/tileset.json', other = 'https://example.invalid/other/tileset.json';
  const known = { [url]: { sphere, geometricError: 160 }, [other]: { sphere: [...llhToEcef(12, 45, 50), 40], geometricError: 80 } };
  const ts = await buildAggregate([url, other], { nest: 'flat', ttlMs: 60_000, known, placements: { [url]: { format: '3dtiles', googleOffset: 30 } } });
  const leaf = ts.root.children.find((c) => c.content.uri === url);
  const plain = ts.root.children.find((c) => c.content.uri === other);
  assert.equal(plain.transform, undefined);
  near(heightOf(apply(leaf.transform, centre)) - heightOf(centre), -30, 1e-3, 'leaf lowers the dataset by the offset');
  near(leaf.boundingVolume.sphere[3], 80 + 30, 1e-6, 'radius widened by the move');
  assert.equal(leaf.extras.placement.googleOffset, 30);
});
