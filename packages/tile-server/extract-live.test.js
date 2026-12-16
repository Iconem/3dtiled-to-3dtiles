// extract-live.js, the HTTP side: a tile that uses a glTF extension must reach the crop. @gltf-transform/extensions was
// once not declared here, so Node found 3d-tiles-tools' 3.10 next to core 4.4: every such tile failed to read, was
// skipped, and the crop came back empty with a 200.
import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import path from 'node:path';
import { handleExtract } from './extract-live.js';
import { enuMatrix, llhToEcef } from '../core/index.js';
import { detectTool } from '../tilers/index.js';

/** One triangle, 10 m wide, unlit and with quantized positions: two extensions nearly every tiler's output carries. */
function triangleGlb() {
  const bin = Buffer.alloc(24);
  [[0, 0, 0], [10, 0, 0], [0, 0, -10]].forEach((p, i) => p.forEach((v, k) => bin.writeInt16LE(v, i * 8 + k * 2)));
  const gltf = {
    asset: { version: '2.0' }, extensionsUsed: ['KHR_materials_unlit', 'KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ extensions: { KHR_materials_unlit: {} } }],
    accessors: [{ bufferView: 0, componentType: 5122, count: 3, type: 'VEC3', min: [0, 0, -10], max: [10, 0, 0] }],
    bufferViews: [{ buffer: 0, byteLength: 24, byteStride: 8, target: 34962 }], buffers: [{ byteLength: 24 }],
  };
  let json = Buffer.from(JSON.stringify(gltf)); json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  return Buffer.concat([u32(0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a), json, u32(bin.length, 0x004e4942), bin]);
}

test('/extract/glb reads tiles that use glTF extensions', async () => {
  const files = {
    '/tileset.json': JSON.stringify({ asset: { version: '1.1' }, geometricError: 10, root: {
      transform: Array.from(enuMatrix(2, 48, ...llhToEcef(2, 48, 100))), boundingVolume: { box: [0, 0, 0, 50, 0, 0, 0, 50, 0, 0, 0, 50] }, geometricError: 0, content: { uri: 't.glb' } } }),
    '/t.glb': triangleGlb(),
  };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://localhost');
    if (files[u.pathname]) return res.end(files[u.pathname]);
    if (!await handleExtract(req, res, u)) { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/extract/glb?url=${encodeURIComponent(`${base}/tileset.json`)}&bbox=1.99,47.99,-1000,2.01,48.01,1000`);
    await r.arrayBuffer();
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-extract-tiles'), '1');
    assert.equal(r.headers.get('x-extract-primitives'), '1');
    assert.equal(r.headers.get('x-extract-skipped'), '0');
    // nothing readable in the box: an error that says why, for each format
    files['/t.glb'] = Buffer.from('not a glb, whatever its name says');
    for (const kind of ['glb', 'las', 'las&stream=1']) {
      const [k, more = ''] = kind.split('&');
      const bad = await fetch(`${base}/extract/${k}?url=${encodeURIComponent(`${base}/tileset.json?2${k}${more}`)}&bbox=1.99,47.99,-1000,2.01,48.01,1000&${more}`);
      const text = await bad.text();
      assert.ok(bad.status >= 400, `${kind}: ${bad.status}`);
      assert.match(text, /none of the 1 tiles/);
    }
  } finally { server.closeAllConnections(); server.close(); }
});

/** One server with a three-point tile, handed to `fn` as the query of a crop around it. */
async function withPoints(fn) {
  const pos = Buffer.from(Float32Array.from([0, 0, 0, 10, 2, 0, 0, 0, -10]).buffer);
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ mode: 0, attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, -10], max: [10, 2, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }] }));
  const pad = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]), u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  const files = { '/t.glb': Buffer.concat([u32(0x46546c67, 2, 28 + pad.length + 36, pad.length, 0x4e4f534a), pad, u32(36, 0x004e4942), pos]),
    '/tileset.json': JSON.stringify({ asset: { version: '1.1' }, geometricError: 10, root: { transform: Array.from(enuMatrix(2, 48, ...llhToEcef(2, 48, 100))), boundingVolume: { box: [0, 0, 0, 50, 0, 0, 0, 50, 0, 0, 0, 50] }, geometricError: 0, content: { uri: 't.glb' } } }) };
  const server = http.createServer(async (req, res) => { const u = new URL(req.url, 'http://localhost'); if (files[u.pathname]) res.end(files[u.pathname]); else await handleExtract(req, res, u); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base, `url=${encodeURIComponent(`${base}/tileset.json`)}&bbox=1.99,47.99,-1000,2.01,48.01,1000`); } finally { server.closeAllConnections(); server.close(); }
}
async function withEnv(vars, fn) {
  const old = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const set = (o) => { for (const [k, v] of Object.entries(o)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  set(vars); try { return await fn(); } finally { set(old); }
}

test('/extract/copc without PDAL says where it was looked for, before any tile is read', async () => {
  await withEnv({ PDAL_BIN: '/no/such/pdal' }, () => withPoints(async (base, q) => {
    const r = await fetch(`${base}/extract/copc?${q}`);
    assert.equal(r.status, 501); assert.match(await r.text(), /needs PDAL: PDAL_BIN points to \/no\/such\/pdal.*extract\/las/);
  }));
});

const pdal = detectTool('pdal');
test('/extract/copc runs the PDAL the tiler finds', { skip: pdal.status === 'ready' ? false : 'no PDAL on this machine' }, async () => {
  await withPoints(async (base, q) => {
    const r = await fetch(`${base}/extract/copc?${q}`), b = Buffer.from(await r.arrayBuffer());
    assert.equal(r.status, 200, b.toString('utf8', 0, 300));
    assert.equal(b.toString('latin1', 377, 381), 'copc'); assert.equal(Number(b.readBigUInt64LE(247)), 3);
  });
});
// with nothing on PATH: what a machine whose only PDAL is QGIS's finds
const qgis = process.platform === 'win32' ? await withEnv({ PATH: path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32'), PDAL_BIN: undefined }, () => detectTool('pdal')) : null;
test("/extract/copc runs QGIS's PDAL, with its environment", { skip: qgis?.source === 'qgis' ? false : 'no QGIS on this machine' }, async () => {
  await withEnv({ PATH: path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32'), PDAL_BIN: undefined, PROJ_LIB: undefined, PROJ_DATA: undefined, GDAL_DATA: undefined }, () => withPoints(async (base, q) => {
    const r = await fetch(`${base}/extract/copc?${q}`), b = Buffer.from(await r.arrayBuffer());
    assert.equal(r.status, 200, b.toString('utf8', 0, 300));
    assert.equal(b.toString('latin1', 377, 381), 'copc'); assert.equal(Number(b.readBigUInt64LE(247)), 3);
  }));
});
