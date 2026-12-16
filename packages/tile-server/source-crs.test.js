// The unit of the heights of a source whose CRS is only a code: the SRS of a 3MX or an OSGB export, the spatialReference of
// an I3S layer. A unit that is stated is used, from the CRS to the vertices; none is guessed.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { ecefToLlh, mat4Multiply } from '../core/index.js';
import { sourceCrs } from './source-crs.js';
import { osgbGeoref } from './osgb-live.js';
import { handleStream } from './stream-live.js';

const US = 1200 / 3937, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} for ${b}`);

test('a code is read through its horizontal part, and the unit of its vertical one is kept', async () => {
  assert.deepEqual((await sourceCrs('EPSG:2230+6360')).zUnit, US);
  assert.match((await sourceCrs('EPSG: 2230 + 6360')).crs, /units=us-ft/);
  assert.equal((await sourceCrs('EPSG:32650+5773')).zUnit, 1);
  assert.equal((await sourceCrs('EPSG:2230')).zUnit, 1, 'a horizontal unit says nothing about heights');
  // a code this server does not know: its definition is asked for, and what that says about heights is used
  const asked = [], define = async (c) => { asked.push(c); return '+proj=lcc +lat_0=41 +lon_0=-71.5 +lat_1=42.7 +lat_2=41.7 +datum=NAD83 +units=us-ft +vunits=us-ft +no_defs'; };
  assert.equal((await sourceCrs('EPSG:99998', { define })).zUnit, US); assert.deepEqual(asked, [99998]);
  await assert.rejects(sourceCrs('EPSG:99997', { define: async () => { throw new Error('none'); } }));
});

test('OSGB: EPSG:<h>+<v> in feet places the origin, and scales z', async () => {
  const at = [6300000, 1850000, 1000], T = await osgbGeoref({ srs: 'EPSG:2230+6360', origin: at }), m = await osgbGeoref({ srs: 'EPSG:2230+5703', origin: at });
  near(ecefToLlh(T[12], T[13], T[14])[2], 1000 * US, 1e-3, 'height'); near(Math.hypot(T[8], T[9], T[10]), US, 1e-9, 'z column');
  near(ecefToLlh(m[12], m[13], m[14])[2], 1000, 1e-3, 'height in metres');
});

async function served(files, fn) {
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://localhost'), body = files[u.pathname];
    if (body) return res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    if (!u.pathname.startsWith('/stream/') || !await handleStream(req, res, u)) { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.closeAllConnections(); server.close(); }
}

test('3MX: EPSG:<h>+<v> is placed, in the unit of its vertical part', async () => {
  const mx = (SRS) => ({ '3mxVersion': 1, layers: [{ type: 'meshPyramid', SRS, SRSOrigin: [6300000, 1850000, 1000], root: 'r.3mxb' }] });
  const header = Buffer.from(JSON.stringify({ version: 1, nodes: [{ id: 'n', bbMin: [-10, -10, 0], bbMax: [10, 10, 30], maxScreenDiameter: 100, children: [], resources: [] }], resources: [] }));
  const size = Buffer.alloc(4); size.writeUInt32LE(header.length);
  await served({ '/a/s.3mx': mx('EPSG:2230+6360'), '/b/s.3mx': mx('EPSG:2230'), '/a/r.3mxb': Buffer.concat([Buffer.from('3MXBO'), size, header]), '/b/r.3mxb': Buffer.concat([Buffer.from('3MXBO'), size, header]) }, async (base) => {
    for (const [d, unit] of [['a', US], ['b', 1]]) {
      const ts = await (await fetch(`${base}/stream/tileset.json?format=threemx&url=${encodeURIComponent(`${base}/${d}/s.3mx`)}`)).json(), T = ts.root.transform;
      near(ecefToLlh(T[12], T[13], T[14])[2], 1000 * unit, 1e-3, 'height'); near(Math.hypot(T[8], T[9], T[10]), unit, 1e-9, 'z column');
    }
  });
});

/** A one-node I3S mesh: a triangle that stands 100 units high, its centre at height 1000. */
function i3sLayer(spatialReference, more = {}) {
  const verts = [[-50, -50, -50], [50, -50, -50], [0, 50, 50]], center = [6300000, 1850000, 1000];
  const geometry = Buffer.alloc(8 + 36); geometry.writeUInt32LE(3, 0); geometry.writeUInt32LE(0, 4); verts.flat().forEach((v, i) => geometry.writeFloatLE(v, 8 + i * 4));
  return {
    '/l/3dSceneLayer.json': { layerType: 'IntegratedMesh', spatialReference, ...more, nodePages: { nodesPerPage: 64, lodSelectionMetricType: 'maxScreenThresholdSQ' },
      geometryDefinitions: [{ geometryBuffers: [{ offset: 8, position: { type: 'Float32', component: 3 } }] }],
      store: { version: '1.7', defaultGeometrySchema: { header: [{ property: 'vertexCount', type: 'UInt32' }, { property: 'featureCount', type: 'UInt32' }], ordering: ['position'], vertexAttributes: { position: { valueType: 'Float32', valuesPerElement: 3 } }, featureAttributeOrder: [], featureAttributes: {} } } },
    '/l/nodepages/0.json': { nodes: [{ index: 0, obb: { center, halfSize: [50, 50, 50], quaternion: [0, 0, 0, 1] }, mesh: { geometry: { definition: 0, resource: 0, vertexCount: 3 } } }] },
    '/l/nodes/0/geometries/0.bin': geometry,
  };
}
test('I3S in a projected CRS: heights are in the unit the layer states, box and vertices alike', async () => {
  for (const [sr, more, unit] of [
    [{ wkid: 2230, vcsWkid: 6360 }, { heightModelInfo: { heightModel: 'ellipsoidal', heightUnit: 'us-foot' } }, US],
    [{ wkid: 2230 }, { heightModelInfo: { heightModel: 'ellipsoidal', heightUnit: 'foot' } }, 0.3048],
    [{ wkid: 2230 }, {}, 1],
  ]) await served(i3sLayer(sr, more), async (base) => {
    const q = `format=i3s&url=${encodeURIComponent(`${base}/l/3dSceneLayer.json`)}`;
    const ts = await (await fetch(`${base}/stream/tileset.json?${q}`)).json(), T = ts.root.transform, b = ts.root.boundingVolume.box;
    const h = (p) => { const M = mat4Multiply(T, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...p, 1]); return ecefToLlh(M[12], M[13], M[14]); };
    const [lon, lat] = h([0, 0, 0]); near(lon, -117.2, 0.3, 'longitude'); near(lat, 32.9, 0.3, 'latitude');
    near(h([b[0], b[1], b[2] + b[11]])[2], 1050 * unit, 0.05, 'top of the box'); near(h([b[0], b[1], b[2] - b[11]])[2], 950 * unit, 0.05, 'bottom of the box');
    const glb = Buffer.from(await (await fetch(`${base}/stream/${ts.root.content?.uri ?? ts.root.children[0].content.uri}`)).arrayBuffer());
    const n = glb.readUInt32LE(12), j = JSON.parse(glb.toString('utf8', 20, 20 + n)), a = j.accessors[j.meshes[0].primitives[0].attributes.POSITION], o = 28 + n + (j.bufferViews[a.bufferView].byteOffset ?? 0);
    const node = j.nodes.find((x) => x.mesh === 0), t = node.translation ?? [0, 0, 0];
    const top = [0, 1, 2].map((k) => glb.readFloatLE(o + 24 + k * 4) + t[k]);            // glTF is Y up: (e, u, −n)
    near(h([top[0], -top[2], top[1]])[2], 1050 * unit, 0.05, 'the top vertex');
  });
});
