// I3S point clouds: the intensity (LEPCC "Intensity" blob) and the classification (CLASS_CODE bytes) of a node, decoded
// and written into its tile as `_INTENSITY` / `_CLASSIFICATION`, and the `&attributes=` an aggregate entry's stream gets.
import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeIO } from '@gltf-transform/core';
import { decodeLepccIntensity, fletcher32 } from '../i3s-to-3dtiles/src/lepccDecode.js';
import { buildGlb } from '../i3s-to-3dtiles/src/glbBuild.js';
import { i3sNodeGlb, i3sPointAttributes } from './mesh-tile.js';
import { i3sTileTask } from './tile-tasks-mesh.js';
import { i3sPointAttributeInfo, i3sTileAttributes } from './i3s-live.js';
import { childStreamAttributes } from './aggregate-live.js';

/** A LEPCC Intensity blob as Esri's encoder writes it: 16 or 8 bits a point raw, else one BitStuffer2 array (simple mode). */
function intensityBlob(values, bpp, scale = 1) {
  const n = values.length;
  let body;
  if (bpp === 16) { body = Buffer.alloc(n * 2); values.forEach((v, i) => body.writeUInt16LE(v, i * 2)); }
  else if (bpp === 8) body = Buffer.from(values);
  else {
    // header byte: bits a value, and in its top two bits how the count is stored (1 → uint16); then the count, then
    // the values packed from the low bit of consecutive little-endian words
    const packed = Buffer.alloc(Math.ceil(n * bpp / 8));
    let acc = 0n, have = 0n, o = 0;
    for (const v of values) { acc |= BigInt(v) << have; have += BigInt(bpp); while (have >= 8n) { packed[o++] = Number(acc & 255n); acc >>= 8n; have -= 8n; } }
    if (have > 0n) packed[o++] = Number(acc & 255n);
    const head = Buffer.alloc(3); head[0] = bpp | (1 << 6); head.writeUInt16LE(n, 1);
    body = Buffer.concat([head, packed]);
  }
  const blob = Buffer.alloc(32 + body.length);
  blob.write('Intensity ', 0, 'latin1'); blob.writeUInt16LE(1, 10);
  blob.writeBigInt64LE(BigInt(blob.length), 16); blob.writeUInt32LE(n, 24); blob.writeUInt16LE(scale, 28); blob[30] = bpp;
  body.copy(blob, 32);
  blob.writeUInt32LE(fletcher32(blob, 16, blob.length), 12);
  return blob;
}
const rnd = (seed) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

test('decodeLepccIntensity: 16 and 8 bits a point, and bit-stuffed widths, give the values back', () => {
  const r = rnd(7);
  for (const [bpp, n] of [[16, 1000], [8, 333], [11, 14998], [1, 70], [5, 31], [12, 32], [15, 4097]]) {
    const values = Array.from({ length: n }, () => Math.floor(r() * 2 ** bpp));
    const d = decodeLepccIntensity(intensityBlob(values, bpp));
    assert.equal(d.vertexCount, n);
    assert.ok(d.intensity instanceof Uint16Array);
    assert.deepEqual([...d.intensity], values, `${bpp} bits`);
  }
});

test('decodeLepccIntensity: the scale factor multiplies, capped at 65535; a blob that is not one is refused', () => {
  assert.deepEqual([...decodeLepccIntensity(intensityBlob([0, 3, 200, 255], 8, 16)).intensity], [0, 48, 3200, 4080]);
  assert.deepEqual([...decodeLepccIntensity(intensityBlob([1, 4095], 12, 100)).intensity], [100, 65535]);
  const blob = intensityBlob([1, 2, 3], 16);
  assert.throws(() => decodeLepccIntensity(Buffer.from('ClusterRGB' + '\0'.repeat(30), 'latin1')), /fileKey/);
  const bad = Buffer.from(blob); bad[33] ^= 1;
  assert.throws(() => decodeLepccIntensity(bad), /checksum/);
  assert.throws(() => decodeLepccIntensity(blob.subarray(0, 34)), /exceeds buffer/);
});

test('i3sPointAttributeInfo: the intensity and class attributes of a layer, by glTF name', () => {
  // the attributeStorageInfo of an ArcGIS lidar scene layer
  const sl = { attributeStorageInfo: [
    { key: '1', name: 'ELEVATION', attributeValues: { valueType: 'Float32', valuesPerElement: 1 }, encoding: 'embedded-elevation' },
    { key: '2', name: 'INTENSITY', ordering: ['attributeValues'], attributeValues: { valueType: 'UInt16', valuesPerElement: 1 }, encoding: 'lepcc-intensity' },
    { key: '4', name: 'RGB', attributeValues: { valueType: 'UInt8', valuesPerElement: 3 }, encoding: 'lepcc-rgb' },
    { key: '8', name: 'CLASS_CODE', ordering: ['attributeValues'], attributeValues: { valueType: 'UInt8', valuesPerElement: 1 } },
    { key: '32', name: 'RETURNS', ordering: ['attributeValues'], attributeValues: { valueType: 'UInt8', valuesPerElement: 1 } },
  ] };
  assert.deepEqual(i3sPointAttributeInfo(sl), {
    _INTENSITY: { key: '2', encoding: 'lepcc-intensity', valueType: 'UInt16' },
    _CLASSIFICATION: { key: '8', encoding: undefined, valueType: 'UInt8' },
  });
  assert.deepEqual(i3sPointAttributeInfo({ attributeStorageInfo: sl.attributeStorageInfo.slice(0, 1) }), {});
  assert.deepEqual(i3sPointAttributeInfo({}), {});
});

test('i3sPointAttributes: decoded per node; one that is missing, short or broken is left out', () => {
  const info = { _INTENSITY: { key: '2', encoding: 'lepcc-intensity', valueType: 'UInt16' }, _CLASSIFICATION: { key: '8', valueType: 'UInt8' } };
  const a = i3sPointAttributes({ _INTENSITY: intensityBlob([10, 2000, 30], 11), _CLASSIFICATION: Buffer.from([2, 6, 9]) }, info, 3);
  assert.deepEqual([...a._INTENSITY], [10, 2000, 30]);
  assert.ok(a._CLASSIFICATION instanceof Uint8Array);
  assert.deepEqual([...a._CLASSIFICATION], [2, 6, 9]);
  // not the node's point count, a failed read (null), a blob that does not decode
  assert.deepEqual(Object.keys(i3sPointAttributes({ _INTENSITY: intensityBlob([1, 2], 8), _CLASSIFICATION: Buffer.from([2, 6]) }, info, 3)), []);
  assert.deepEqual(Object.keys(i3sPointAttributes({ _INTENSITY: null, _CLASSIFICATION: Buffer.from([2, 6, 9]) }, info, 3)), ['_CLASSIFICATION']);
  assert.deepEqual(Object.keys(i3sPointAttributes({ _INTENSITY: Buffer.from('{"error":{"code":404}}'), _CLASSIFICATION: null }, info, 3)), []);
  // only what was asked for (the info), and plain uint16 values where a layer stores them so
  assert.deepEqual(Object.keys(i3sPointAttributes({ _INTENSITY: intensityBlob([1, 2, 3], 8), _CLASSIFICATION: Buffer.from([2, 6, 9]) }, { _CLASSIFICATION: info._CLASSIFICATION }, 3)), ['_CLASSIFICATION']);
  const raw = Buffer.alloc(6); [300, 2, 65535].forEach((v, i) => raw.writeUInt16LE(v, i * 2));
  assert.deepEqual([...i3sPointAttributes({ _INTENSITY: raw }, { _INTENSITY: { key: '2', valueType: 'UInt16' } }, 3)._INTENSITY], [300, 2, 65535]);
});

/** An uncompressed point node: header (vertexCount, featureCount), then positions. */
function pointNode(n) {
  const buf = Buffer.alloc(8 + n * 12);
  buf.writeUInt32LE(n, 0);
  for (let i = 0; i < n * 3; i++) buf.writeFloatLE(i * 0.5, 8 + i * 4);
  return buf;
}
const SPEC = { schema: { ordering: ['position'], vertexAttributes: { position: { valueType: 'Float32', valuesPerElement: 3 } } },
  isGeographic: false, isPoint: true, wantsRgb: false, originEcef: [0, 0, 0], EAST: [1, 0, 0], NORTH: [0, 1, 0], UP: [0, 0, 1] };
const INFO = { _INTENSITY: { key: '2', encoding: 'lepcc-intensity', valueType: 'UInt16' }, _CLASSIFICATION: { key: '8', valueType: 'UInt8' } };
const primitive = async (glb) => (await new NodeIO().readBinary(new Uint8Array(glb))).getRoot().listMeshes()[0].listPrimitives()[0];

test('an I3S point tile carries _INTENSITY and _CLASSIFICATION as raw scalars when asked, and says it has no colour', async () => {
  const n = 5, intensity = [0, 17, 4095, 300, 65535], classes = [2, 2, 5, 6, 9];
  const bufs = { _INTENSITY: intensityBlob(intensity, 16), _CLASSIFICATION: Buffer.from(classes) };
  const glb = await i3sNodeGlb(pointNode(n), { ...SPEC, attributes: INFO, layerId: 'abcd1234' }, async () => undefined, async () => null, async () => bufs);
  const prim = await primitive(glb);
  assert.equal(prim.getMode(), 0);
  assert.equal(prim.getAttribute('POSITION').getCount(), n);
  assert.equal(prim.getAttribute('COLOR_0'), null);
  const I = prim.getAttribute('_INTENSITY'), C = prim.getAttribute('_CLASSIFICATION');
  assert.deepEqual([...I.getArray()], intensity);
  assert.ok(I.getArray() instanceof Uint16Array);
  assert.equal(I.getNormalized(), false);
  assert.deepEqual([...C.getArray()], classes);
  assert.ok(C.getArray() instanceof Uint8Array);
  assert.deepEqual(prim.getExtras(), { colorless: true, layer: 'abcd1234' });

  // the same tile on a tile worker's task: the same bytes
  const viaTask = await i3sTileTask({ buf: new Uint8Array(pointNode(n)), spec: { ...SPEC, attributes: INFO, layerId: 'abcd1234' }, attrBufs: { _INTENSITY: new Uint8Array(bufs._INTENSITY), _CLASSIFICATION: new Uint8Array(bufs._CLASSIFICATION) } });
  assert.deepEqual(Buffer.from(viaTask), Buffer.from(glb));
});

test('an I3S point tile is as before when nothing is asked, and keeps its colours beside the attributes', async () => {
  const n = 4;
  let asked = 0;
  const plain = await i3sNodeGlb(pointNode(n), SPEC, async () => undefined, async () => null, async () => { asked++; return {}; });
  const p0 = await primitive(plain);
  assert.equal(asked, 0);
  assert.deepEqual(p0.listSemantics(), ['POSITION']);
  assert.deepEqual(p0.getExtras(), {});
  assert.deepEqual(Buffer.from(plain), Buffer.from(await buildGlb({ mode: 'POINTS', positions: (await primitive(plain)).getAttribute('POSITION').getArray() })));

  // colours in the geometry (four different ones), and the attributes: both in the tile, and no `colorless`
  const buf = Buffer.concat([pointNode(n), Buffer.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 255])]);
  const spec = { ...SPEC, schema: { ordering: ['position', 'color'], vertexAttributes: { ...SPEC.schema.vertexAttributes, color: { valueType: 'UInt8', valuesPerElement: 4 } } }, attributes: { _CLASSIFICATION: INFO._CLASSIFICATION } };
  const p1 = await primitive(await i3sNodeGlb(buf, spec, async () => undefined, async () => null, async () => ({ _CLASSIFICATION: Buffer.from([1, 2, 3, 4]) })));
  assert.deepEqual(p1.listSemantics().sort(), ['COLOR_0', 'POSITION', '_CLASSIFICATION']);
  assert.deepEqual(p1.getExtras(), {});
  // one colour for every point is no colour to show
  const flat = Buffer.concat([pointNode(n), Buffer.from(Array.from({ length: n }, () => [7, 7, 7, 255]).flat())]);
  const p2 = await primitive(await i3sNodeGlb(flat, spec, async () => undefined, async () => null, async () => ({ _CLASSIFICATION: Buffer.from([1, 2, 3, 4]) })));
  assert.deepEqual(p2.getExtras(), { colorless: true });
  // asked for, and the node has none that can be read: the tile without them, and without the flag
  const p3 = await primitive(await i3sNodeGlb(pointNode(n), { ...SPEC, attributes: INFO }, async () => undefined, async () => null, async () => ({ _INTENSITY: null, _CLASSIFICATION: null })));
  assert.deepEqual(p3.listSemantics(), ['POSITION']);
  assert.deepEqual(p3.getExtras(), {});
});

test('an aggregate entry without colour asks its stream for what it can be shaded by', () => {
  assert.equal(childStreamAttributes({ pointAttributes: ['intensity', 'classification'] }), 'Intensity,Classification');
  assert.equal(childStreamAttributes({ pointAttributes: ['classification', 'grey'] }), 'Classification');
  assert.equal(childStreamAttributes({ pointAttributes: ['grey'] }), '');
  assert.equal(childStreamAttributes({}), '');
});

test('a point layer without an RGB attribute sends intensity and classification by default; one with RGB only when asked', () => {
  const pointAttrs = { _INTENSITY: { key: '2', encoding: 'lepcc-intensity', valueType: 'UInt16' }, _CLASSIFICATION: { key: '8', valueType: 'UInt8' } };
  const lidar = { isPoint: true, rgbAttrKey: null, pointAttrs }, colour = { isPoint: true, rgbAttrKey: '4', pointAttrs };
  // no colour: both by default, what is asked when something is, nothing with `none`
  assert.deepEqual(i3sTileAttributes(lidar, undefined), ['_INTENSITY', '_CLASSIFICATION']);
  assert.deepEqual(i3sTileAttributes(lidar, ''), ['_INTENSITY', '_CLASSIFICATION']);
  assert.deepEqual(i3sTileAttributes(lidar, 'Classification'), ['_CLASSIFICATION']);
  assert.deepEqual(i3sTileAttributes(lidar, 'none'), []);
  assert.deepEqual(i3sTileAttributes(lidar, '0'), []);
  // only the ones the layer has
  assert.deepEqual(i3sTileAttributes({ isPoint: true, rgbAttrKey: null, pointAttrs: { _INTENSITY: pointAttrs._INTENSITY } }, undefined), ['_INTENSITY']);
  assert.deepEqual(i3sTileAttributes({ isPoint: true, rgbAttrKey: null, pointAttrs: {} }, undefined), []);
  // with RGB: off by default (a tile stays two requests), on when asked
  assert.deepEqual(i3sTileAttributes(colour, undefined), []);
  assert.deepEqual(i3sTileAttributes(colour, 'Intensity,Classification'), ['_INTENSITY', '_CLASSIFICATION']);
  assert.deepEqual(i3sTileAttributes(colour, 'all'), ['_INTENSITY', '_CLASSIFICATION']);
  assert.deepEqual(i3sTileAttributes(colour, 'none'), []);
  // a mesh layer has none
  assert.deepEqual(i3sTileAttributes({ isPoint: false, rgbAttrKey: null, pointAttrs }, 'all'), []);
  // the layer's own attributeStorageInfo decides: a lidar layer as ArcGIS publishes it, with and without RGB
  const info = [
    { key: '2', name: 'INTENSITY', attributeValues: { valueType: 'UInt16', valuesPerElement: 1 }, encoding: 'lepcc-intensity' },
    { key: '8', name: 'CLASS_CODE', attributeValues: { valueType: 'UInt8', valuesPerElement: 1 } },
  ];
  assert.deepEqual(i3sTileAttributes({ isPoint: true, rgbAttrKey: null, pointAttrs: i3sPointAttributeInfo({ attributeStorageInfo: info }) }), ['_INTENSITY', '_CLASSIFICATION']);
});
