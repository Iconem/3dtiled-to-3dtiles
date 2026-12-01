// Point tiles carry the source's scalar attributes as glTF custom attributes, raw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeIO } from '@gltf-transform/core';
import { buildPointsGlb, buildPointsGlbDocument, pickAttributes, wantedAttributes, attributesSpec } from '../core/index.js';
import { lasScalarAttributes } from './copc-live.js';

test('buildPointsGlb writes _INTENSITY and _CLASSIFICATION as raw scalar accessors', async () => {
  const n = 3;
  const glb = await buildPointsGlb(new Float32Array(n * 3), null, n, { attributes: { _INTENSITY: Uint16Array.from([7, 65535, 300]), _CLASSIFICATION: Uint8Array.from([2, 6, 2]), _SHORT: new Uint8Array(1) } });
  const prim = (await new NodeIO().readBinary(glb)).getRoot().listMeshes()[0].listPrimitives()[0];
  assert.deepEqual([...prim.getAttribute('_INTENSITY').getArray()], [7, 65535, 300]);
  assert.equal(prim.getAttribute('_INTENSITY').getNormalized(), false);
  assert.deepEqual([...prim.getAttribute('_CLASSIFICATION').getArray()], [2, 6, 2]);
  assert.equal(prim.getAttribute('_SHORT'), null, 'an attribute shorter than the points is left out');
  assert.ok(prim.getAttribute('COLOR_0'));
});

test('pickAttributes: none unless asked, by name or all, only what the source has', () => {
  const all = { _INTENSITY: new Uint16Array(2), _CLASSIFICATION: new Uint8Array(2) };
  assert.deepEqual(Object.keys(pickAttributes(all, null)), []);
  assert.deepEqual(Object.keys(pickAttributes(all, '')), []);
  assert.deepEqual(Object.keys(pickAttributes(all, 'intensity')), ['_INTENSITY']);
  assert.deepEqual(Object.keys(pickAttributes(all, 'classification, Intensity')), ['_INTENSITY', '_CLASSIFICATION']);
  assert.deepEqual(Object.keys(pickAttributes(all, 'all')), ['_INTENSITY', '_CLASSIFICATION']);
  assert.deepEqual(Object.keys(pickAttributes({ _INTENSITY: all._INTENSITY }, 'all')), ['_INTENSITY']);
  assert.deepEqual(Object.keys(pickAttributes(null, 'all')), []);
});

test('attributes are asked for by PDAL dimension name, in any case', () => {
  assert.deepEqual(wantedAttributes('intensity, Classification,GPSTIME,nope'), ['Intensity', 'Classification', 'GpsTime']);
  assert.deepEqual(wantedAttributes('ALL').length, 16);
  assert.deepEqual(wantedAttributes(''), []);
  assert.equal(attributesSpec('classification,intensity'), 'Classification,Intensity');
  assert.equal(attributesSpec('Intensity,all'), 'all');
  assert.equal(attributesSpec('nope'), '');
});

test('a LAS view gives the dimensions asked for; GpsTime is float32 relative to the tile, with the offset in extras', async () => {
  const dims = { Intensity: 1, GpsTime: 1, ReturnNumber: 1, EdgeOfFlightLine: 1 };
  const view = { pointCount: 3, dimensions: dims, getter: (k) => (i) => ({ Intensity: [5, 70000 & 0xffff, 9], GpsTime: [1.5e9 + 0.25, 1.5e9 + 1.75, 1.5e9 + 0.5], ReturnNumber: [1, 2, 1], EdgeOfFlightLine: [false, true, false] })[k][i] };
  const a = lasScalarAttributes(view, wantedAttributes('gpstime,intensity,edgeofflightline,classification'));
  assert.deepEqual(Object.keys(a).sort(), ['_EDGE_OF_FLIGHT_LINE', '_GPS_TIME', '_INTENSITY', 'extras']);
  assert.deepEqual([...a._GPS_TIME], [0, 1.5, 0.25]);
  assert.equal(a.extras.gpsTimeOffset, 1.5e9 + 0.25);
  assert.deepEqual([...a._EDGE_OF_FLIGHT_LINE], [0, 1, 0]);
  const glb = await buildPointsGlb(new Float32Array(9), null, 3, { attributes: a });
  const prim = (await new NodeIO().readBinary(glb)).getRoot().listMeshes()[0].listPrimitives()[0];
  assert.equal(prim.getExtras().gpsTimeOffset, 1.5e9 + 0.25);
  assert.equal(prim.getAttribute('_GPS_TIME').getArray().constructor, Float32Array);
  assert.equal(prim.getAttribute('extras'), null);
});

// buildPointsGlb writes its GLB itself; buildPointsGlbDocument is the same tile through glTF-Transform. A change to
// either (or a glTF-Transform upgrade that writes a document otherwise) shows here.
test('buildPointsGlb writes, byte for byte, the GLB glTF-Transform writes for the same tile', async () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const count of [1, 2, 7, 500]) {
    const origin = [500500.123, 4000400.9, 99.5];
    const world = Float64Array.from({ length: count * 3 }, (_, i) => origin[i % 3] + rnd() * 1000 - 500);
    const local = Float32Array.from(world, (v, i) => v - origin[i % 3]);
    const rgb8 = Uint8Array.from({ length: count * 3 }, () => rnd() * 256), rgb16 = Uint16Array.from({ length: count * 3 }, () => rnd() * 65536);
    const rgba = (rgb, full) => Float32Array.from({ length: count * 4 }, (_, i) => (i % 4 === 3 ? 1 : rgb[(i >> 2) * 3 + (i % 4)] / full));
    const wild = Float32Array.from({ length: count * 4 }, () => rnd() * 3 - 1);   // out of [0, 1], as splat centroids can be
    const attributes = { _INTENSITY: Uint16Array.from({ length: count + 2 }, () => rnd() * 65536), _CLASSIFICATION: Uint8Array.from({ length: count }, () => rnd() * 256),
      _GPS_TIME: Float32Array.from({ length: count }, rnd), _SHORT: new Uint8Array(count - 1), extras: { gpsTimeOffset: 1.5e9 } };
    const holes = Float32Array.from(local); holes[0] = NaN; if (count > 1) holes[4] = Infinity;
    for (const colors of ['u16', 'u8', 'f32', undefined]) for (const swizzle of [true, false]) {
      const o = { colors, swizzle };
      const cases = [
        [local, null, o], [local, rgba(rgb8, 255), o], [local, wild, o], [local, wild, { ...o, srgb: false }], [holes, null, o],
        [local, rgba(rgb16, 65535), { ...o, attributes }], [local, rgb8, o], [local, rgb16, { ...o, attributes }], [world, rgb8, { ...o, origin }],
      ];
      for (const [pos, col, opts] of cases) {
        assert.deepEqual(Buffer.from(await buildPointsGlb(pos, col, count, opts)), Buffer.from(await buildPointsGlbDocument(pos, col, count, opts)), `${count} points, ${colors}, swizzle ${swizzle}`);
      }
      // colours as the source stores them (integers, RGB) give the tile the float colours gave, and world coordinates with an origin the tile of the local ones
      assert.deepEqual(Buffer.from(await buildPointsGlb(world, rgb8, count, { ...o, origin })), Buffer.from(await buildPointsGlbDocument(local, rgba(rgb8, 255), count, o)));
      assert.deepEqual(Buffer.from(await buildPointsGlb(local, rgb16, count, o)), Buffer.from(await buildPointsGlbDocument(local, rgba(rgb16, 65535), count, o)));
    }
  }
});
