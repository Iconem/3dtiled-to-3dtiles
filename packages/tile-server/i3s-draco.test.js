// I3S mesh layers whose geometry is served only as Draco: the decoder (i3s-to-3dtiles/src/dracoDecode.js) and the
// /stream tile of a SceneServer that declares an uncompressed buffer but answers it with HTTP 200 and a JSON error body,
// as ArcGIS Online does for "San Francisco 3D color roofs 2023 Lidar" (the tile was an HTTP 500 before).
import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { once } from 'node:events';
import draco3d from 'draco3dgltf';
import { decodeI3sDraco, isDraco } from '../i3s-to-3dtiles/src/dracoDecode.js';
import { decodeDefaultGeometry } from '../i3s-to-3dtiles/src/i3sParse.js';
import { i3sTile, isJsonError } from './i3s-live.js';

/** A Draco mesh as Esri writes it: positions scaled by i3s-scale_x / i3s-scale_y (attribute metadata), RGBA colour. */
async function i3sDraco({ positions, colors, faces, scaleX, scaleY }) {
  const m = await draco3d.createEncoderModule();
  const builder = new m.MeshBuilder();
  const mesh = new m.Mesh();
  const n = positions.length / 3;
  builder.AddFacesToMesh(mesh, faces.length / 3, new Uint32Array(faces));
  const pos = builder.AddFloatAttribute(mesh, m.POSITION, n, 3, new Float32Array(positions.map((v, i) => (i % 3 === 0 ? v / scaleX : i % 3 === 1 ? v / scaleY : v))));
  const meta = new m.MetadataBuilder();
  const md = new m.Metadata();
  meta.AddDoubleEntry(md, 'i3s-scale_x', scaleX);
  meta.AddDoubleEntry(md, 'i3s-scale_y', scaleY);
  builder.SetMetadataForAttribute(mesh, pos, md);
  builder.AddUInt8Attribute(mesh, m.COLOR, n, 4, new Uint8Array(colors));
  const encoder = new m.Encoder();
  encoder.SetAttributeQuantization(m.POSITION, 20);
  const out = new m.DracoInt8Array();
  const len = encoder.EncodeMeshToDracoBuffer(mesh, out);
  assert.ok(len > 0, 'encoded');
  const bytes = Buffer.alloc(len);
  for (let i = 0; i < len; i++) bytes[i] = out.GetValue(i);
  m.destroy(out); m.destroy(encoder); m.destroy(mesh); m.destroy(builder); m.destroy(md); m.destroy(meta);
  return bytes;
}

// a quad of two triangles sharing an edge, 100 m × 80 m around a node centre at 37.7° N (offsets in degrees)
const DEG_E = 1 / (111320 * Math.cos(37.7 * Math.PI / 180)), DEG_N = 1 / 110574;
const QUAD = {
  positions: [-50 * DEG_E, -40 * DEG_N, 0, 50 * DEG_E, -40 * DEG_N, 0, 50 * DEG_E, 40 * DEG_N, 10, -50 * DEG_E, 40 * DEG_N, 10],
  colors: [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255],
  faces: [0, 1, 2, 0, 2, 3],
  scaleX: 1.1344955093992194e-5, scaleY: 9.0094527082629e-6,
};

test('decodeI3sDraco: an indexed Draco mesh → the unindexed DefaultGeometrySchema layout, i3s-scale applied', async () => {
  const bytes = await i3sDraco(QUAD);
  assert.ok(isDraco(bytes));
  const d = await decodeI3sDraco(bytes);
  assert.deepEqual(d.schema.ordering, ['position', 'color']);
  const g = decodeDefaultGeometry(d.buf, d.schema);
  assert.equal(g.vertexCount, 6, 'two faces, three vertices each');
  // Draco may reorder faces and the corners of a face: compare the triangles as sets, positions to the centimetre in
  // metres (so the scale is checked: without it they would be 1 / 1.1e-5 too wide), colours exactly
  const key = (x, y, z, rgba) => `${Math.round(x / DEG_E * 100)},${Math.round(y / DEG_N * 100)},${Math.round(z * 100)}|${rgba.join(',')}`;
  const triangles = (pos, col, corner) => Array.from({ length: 2 }, (_, t) => [0, 1, 2]
    .map((k) => { const v = corner(t * 3 + k); return key(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], [...col.slice(v * 4, v * 4 + 4)]); })
    .sort().join(' ')).sort();
  assert.deepEqual(triangles(g.position, g.color, (i) => i), triangles(QUAD.positions, QUAD.colors, (i) => QUAD.faces[i]));
  assert.equal(await decodeI3sDraco(Buffer.from('{"error":{"code":404}}')), null, 'not Draco');
});

test('isJsonError: an ArcGIS JSON error body, not geometry', () => {
  assert.ok(isJsonError(Buffer.from('{"error":{"code":404,"message":"Requested scene layer node resource not available.","details":null}}')));
  const geometry = Buffer.alloc(64); geometry.writeUInt32LE(123, 0);   // a vertex count whose low byte is "{"
  assert.ok(!isJsonError(geometry));
});

test('/stream tile of a SceneServer that answers its uncompressed buffer with a JSON error reads the Draco one', async (t) => {
  const draco = await i3sDraco(QUAD);
  const center = [-122.4, 37.7, 20];
  const layer = {
    id: 0, layerType: '3DObject', version: 'test', spatialReference: { wkid: 4326 },
    store: { defaultGeometrySchema: { topology: 'PerAttributeArray', ordering: ['position', 'normal', 'color'],
      vertexAttributes: { position: { valueType: 'Float32', valuesPerElement: 3 }, normal: { valueType: 'Float32', valuesPerElement: 3 }, color: { valueType: 'UInt8', valuesPerElement: 4 } } } },
    geometryDefinitions: [{ geometryBuffers: [
      { offset: 8, position: { type: 'Float32', component: 3 }, normal: { type: 'Float32', component: 3 }, color: { type: 'UInt8', component: 4 } },
      { compressedAttributes: { encoding: 'draco', attributes: ['position', 'color'] } },
    ] }],
    materialDefinitions: [{ doubleSided: true }],
    nodePages: { nodesPerPage: 64, lodSelectionMetricType: 'maxScreenThresholdSQ' },
  };
  const obb = { center, halfSize: [60, 50, 10], quaternion: [0, 0, 0, 1] };
  const page = { nodes: [
    { index: 0, obb, children: [1] },
    { index: 1, obb, lodThreshold: 1e9, mesh: { material: { definition: 0, resource: 7 }, geometry: { definition: 0, resource: 7, vertexCount: 6, featureCount: 1 } } },
  ] };
  const notThere = Buffer.from('{"error":{"code":404,"message":"Requested scene layer node resource not available.","details":null}}');
  const asked = [];
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    asked.push(p);
    const body = {
      '/x/SceneServer/layers/0': JSON.stringify(layer),
      '/x/SceneServer/layers/0/nodepages/0': JSON.stringify(page),
      '/x/SceneServer/layers/0/nodes/7/geometries/0': notThere,   // HTTP 200, as ArcGIS answers
      '/x/SceneServer/layers/0/nodes/7/geometries/1': draco,
    }[p];
    if (body === undefined) { res.writeHead(404); return res.end(); }
    res.end(body);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}/x/SceneServer/layers/0`;

  const glb = await i3sTile(url, '1');
  assert.equal(glb.readUInt32LE(0), 0x46546c67, 'a GLB');
  const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const prim = json.meshes[0].primitives[0];
  const acc = json.accessors[prim.attributes.POSITION];
  assert.equal(acc.count, 6);
  assert.ok(prim.attributes.COLOR_0 != null, 'the colours are kept');
  // glTF (east, up, −north) around the node centre: the quad's 100 m × 80 m, 10 m rise
  assert.ok(Math.abs(acc.max[0] - acc.min[0] - 100) < 0.5, `east span ${acc.max[0] - acc.min[0]}`);
  assert.ok(Math.abs(acc.max[2] - acc.min[2] - 80) < 0.5, `north span ${acc.max[2] - acc.min[2]}`);
  assert.ok(Math.abs(acc.max[1] - acc.min[1] - 10) < 0.5, `rise ${acc.max[1] - acc.min[1]}`);
  assert.ok(asked.includes('/x/SceneServer/layers/0/nodes/7/geometries/1'));

  // the layer is now known to serve Draco: the next node asks for it first, not after the JSON error
  asked.length = 0;
  await i3sTile(url, '1');
  assert.deepEqual(asked.filter((p) => p.includes('/geometries')), ['/x/SceneServer/layers/0/nodes/7/geometries/1']);
});
