// What every source format owes a client, tested on all of them: a read that fails once is retried, a read that keeps failing
// is an error and not an empty answer, a file the source lacks is a 404, and a healed host works again.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchSource, fetchSourceRange, httpStatusOf, hostLimit, memoizeAsync, buildSubtreeBuffer } from '../core/index.js';
import { handleStream, literalPlus } from './stream-live.js';
import { __test as i3sTest } from './i3s-live.js';
import { decodeDefaultGeometry } from '../i3s-to-3dtiles/src/i3sParse.js';
import { exportTileset } from './export-live.js';
import { encodeOsgb, quad } from '../osgb-to-3dtiles/test/osgb-fixture.js';

const quiet = (t) => { t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {}); };

/** A host serving `files` (path → Buffer | object), honouring Range unless `noRange`. `fail(path, req)` may answer with a status instead. */
async function host(t, files, { fail, noRange } = {}) {
  const hits = {};
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    hits[p] = (hits[p] ?? 0) + 1;
    const status = fail?.(p, req, hits[p]);
    if (status) { res.writeHead(status); return res.end('{"error":"not data"}'); }
    let body = files[p];
    if (body === undefined) { res.writeHead(404); return res.end(); }
    if (!Buffer.isBuffer(body)) body = Buffer.from(JSON.stringify(body));
    const m = !noRange && req.headers.range?.match(/bytes=(\d+)-(\d+)/);
    if (m) {
      const [b, e] = [Number(m[1]), Math.min(Number(m[2]), body.length - 1)];
      res.writeHead(206, { 'Content-Range': `bytes ${b}-${e}/${body.length}` });
      return res.end(body.subarray(b, e + 1));
    }
    res.end(body);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return { base: `http://127.0.0.1:${server.address().port}`, hits };
}

/** The /stream route behind the same error mapping as server.js. */
async function streamServer(t) {
  const server = http.createServer(async (req, res) => {
    try { if (!await handleStream(req, res, new URL(req.url, 'http://x'))) { res.writeHead(404); res.end(); } }
    catch (e) { res.writeHead(httpStatusOf(e)); res.end(String(e.message)); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
const get = async (url) => { const r = await fetch(url); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; };

// ── the read layer ───────────────────────────────────────────────────────────────────────────────

test('a + in a request query is a plus in a file name, not a space', () => {
  const q = '/stream/tileset.json?format=osgb&url=https%3A%2F%2Fhost%2FOSGB%2FTile_+005_+006_OSGB.zip';
  assert.equal(new URL(literalPlus(q), 'http://x').searchParams.get('url'), 'https://host/OSGB/Tile_+005_+006_OSGB.zip');
  assert.equal(new URL(q, 'http://x').searchParams.get('url'), 'https://host/OSGB/Tile_ 005_ 006_OSGB.zip', 'what URLSearchParams reads without it');
  assert.equal(literalPlus('/stream/tile/a%20b.glb?url=x'), '/stream/tile/a%20b.glb?url=x', 'a %20 space is untouched');
});

test('a source read retries a 503 and a 429, and gets the file', async (t) => {
  quiet(t);
  for (const status of [503, 429]) {
    const h = await host(t, { '/f': Buffer.from('data') }, { fail: (p, q, n) => (n === 1 ? status : 0) });
    assert.equal((await fetchSource(`${h.base}/f`)).toString(), 'data');
    assert.equal(h.hits['/f'], 2);
  }
});

test('a source read does not retry a 404, and marks what a retry might fix', async (t) => {
  quiet(t);
  const h = await host(t, {}, { fail: (p) => (p === '/busy' ? 503 : 0) });
  await assert.rejects(fetchSource(`${h.base}/none`), (e) => e.status === 404 && !e.transient);
  assert.equal(h.hits['/none'], 1);
  await assert.rejects(fetchSource(`${h.base}/busy`), (e) => e.status === 503 && e.transient);
  assert.equal(h.hits['/busy'], 3);
});

test('a dropped connection is retried like a 503', async (t) => {
  quiet(t);
  let n = 0;
  const server = http.createServer((req, res) => { if (++n === 1) return req.socket.destroy(); res.end('data'); }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  assert.equal((await fetchSource(`http://127.0.0.1:${server.address().port}/f`)).toString(), 'data');
});

test('a host that ignores Range is refused, unless the whole file fits in the range asked', async (t) => {
  const h = await host(t, { '/f': Buffer.from('0123456789') }, { noRange: true });
  await assert.rejects(fetchSourceRange(`${h.base}/f`, 3, 4), (e) => e.rangeIgnored === true && e.transient === false);
  assert.equal((await fetchSourceRange(`${h.base}/f`, 3, 7)).toString(), '3456789');
});

test('reads to one host are capped, however many are asked for', async (t) => {
  let active = 0, peak = 0;
  const server = http.createServer((req, res) => { peak = Math.max(peak, ++active); setTimeout(() => { active--; res.end('x'); }, 20); }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  await Promise.all(Array.from({ length: 200 }, (_, i) => fetchSource(`http://127.0.0.1:${server.address().port}/${i}`)));
  assert.ok(peak <= 32, `peak ${peak}`);
});

test('a host that fails under load is given fewer requests at a time, and gets them back as reads pass', async (t) => {
  quiet(t);
  let active = 0, peak = 0, failures = 0;
  const server = http.createServer((req, res) => {
    peak = Math.max(peak, ++active);
    setTimeout(() => { active--; if (req.url.startsWith('/busy') && Math.random() < 0.5) { failures++; res.writeHead(503); return res.end(); } res.end('x'); }, 5);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const host = `127.0.0.1:${server.address().port}`;
  assert.equal(hostLimit(host), 32);
  await Promise.allSettled(Array.from({ length: 120 }, (_, i) => fetchSource(`http://${host}/busy/${i}`)));
  assert.ok(failures > 0);
  assert.ok(hostLimit(host) < 32, `cap ${hostLimit(host)} after failures`);
  assert.ok(hostLimit(host) >= 4);
  const lowered = hostLimit(host);
  peak = 0;
  await Promise.all(Array.from({ length: 200 }, (_, i) => fetchSource(`http://${host}/ok/${i}`)));
  assert.ok(hostLimit(host) > lowered, `cap ${hostLimit(host)} climbed back from ${lowered}`);
});

test('a burst that fails counts once, and the cap then stays under the level that failed', async (t) => {
  quiet(t);
  let active = 0, refused = 0;
  const server = http.createServer((req, res) => {
    const over = ++active > 20;
    setTimeout(() => { active--; if (over) { refused++; res.writeHead(503); return res.end(); } res.end('x'); }, 10);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const host = `127.0.0.1:${server.address().port}`;
  await Promise.all(Array.from({ length: 32 }, (_, i) => fetchSource(`http://${host}/a/${i}`)));
  assert.ok(refused > 1, 'several reads of the burst were refused');
  assert.ok(hostLimit(host) >= 16, `lowered once, not once per refused read: ${hostLimit(host)}`);
  await Promise.all(Array.from({ length: 900 }, (_, i) => fetchSource(`http://${host}/b/${i}`)));
  assert.ok(hostLimit(host) <= 24, `the cap does not climb back to the level that failed: ${hostLimit(host)}`);
});

test('a failed build is not remembered for ever', async () => {
  let calls = 0;
  const load = memoizeAsync(async () => { if (++calls === 1) throw new Error('hung up'); return 'ok'; }, { failureTtlMs: 5 });
  await assert.rejects(load('k'));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(await load('k'), 'ok');
});

test('memoizeAsync keeps at most maxEntries contexts, the least recently used go first', async () => {
  const built = [];
  const load = memoizeAsync(async (k) => { built.push(k); return { k }; }, { maxEntries: 2 });
  const a = await load('a'); await load('b');
  assert.equal(await load('a'), a);            // a is now the most recent
  await load('c');                             // b goes
  assert.equal(await load('a'), a);
  await load('b');                             // rebuilt
  assert.deepEqual(built, ['a', 'b', 'c', 'b']);
});

test('every format reads its source through the shared layer', async () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  for (const f of ['copc-live', 'ept-live', 'potree-live', 'sog-live', 'lcc-live', 'lcc2-live', 'rad-live', 'i3s-live', 'threemx-live', 'osgb-live', 'geosplats-live', 'remote-zip', 'range-getter', '3dtiles-self-contained', 'sqlite-http', 'export-live']) {
    const code = (await readFile(path.join(dir, `${f}.js`), 'utf8')).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.ok(!/(^|[^.\w])fetch\(/m.test(code), `${f}.js calls fetch itself`);
  }
});

// ── the formats ──────────────────────────────────────────────────────────────────────────────────

const box = { min: [0, 0, 0], max: [1, 1, 1] };
const lcc = (points) => {
  const index = Buffer.alloc(4 + 16);                      // one unit, one level
  index.writeUInt32LE(points, 4); index.writeBigUInt64LE(32n, 8); index.writeUInt32LE(points * 32, 16);
  return {
    '/meta.lcc': { attributes: [{ name: 'scale', min: [0, 0, 0], max: [1, 1, 1] }], indexDataSize: 20, cellLengthX: 1, cellLengthY: 1, boundingBox: box },
    '/index.bin': index,
    '/data.bin': Buffer.alloc(32 + points * 32, 1),
  };
};
const threemxb = (nodes) => {
  const json = Buffer.from(JSON.stringify({ nodes, resources: [] }));
  const head = Buffer.alloc(9); head.write('3MXBO', 'latin1'); head.writeUInt32LE(json.length, 5);
  return Buffer.concat([head, json]);
};
const i3sNode = (index, children = []) => ({ index, obb: { center: [0, 0, 0], halfSize: [1, 1, 1], quaternion: [0, 0, 0, 1] }, children, mesh: { geometry: { resource: index } } });
const i3sLayer = { layerType: 'IntegratedMesh', nodePages: { nodesPerPage: 2 }, geometryDefinitions: [{ geometryBuffers: [{ offset: 8 }] }], store: { version: '2.0' } };

// format → its smallest source: the file a tileset read needs, and the one a tile read needs
const FORMATS = {
  sog: { files: { '/lod-meta.json': { filenames: ['a/meta.json'], tree: { bound: box, lods: { 0: { file: 0, offset: 0, count: 1 } } } } }, root: '/lod-meta.json', tile: '0_0_1', tileFile: '/a/meta.json' },
  lcc: { files: lcc(2), root: '/meta.lcc', tile: '32_64_2', tileFile: '/data.bin' },
  lcc2: { files: { '/a.lcc2': { totalLevels: 1, root: { boundingBox: box, splatFiles: ['data/3dgs/a.sog'], child: { 0: { boundingBox: box, data: { '3dgs': { name: 0, start: 0, count: 1 } } } } } } }, root: '/a.lcc2', tile: '0_0_1', tileFile: '/data/3dgs/a.sog' },
  threemx: { files: { '/root.3mxb': threemxb([{ bbMin: [0, 0, 0], bbMax: [1, 1, 1], maxScreenDiameter: 1, children: [], resources: ['g'] }]) }, root: '/root.3mxb', tile: `${encodeURIComponent('root.3mxb')}__0`, tileFile: '/root.3mxb', sharedFile: true },
  osgb: { files: { '/root.osgb': encodeOsgb({ type: 'Geode', drawables: [quad(0, 0, 1)] }) }, root: '/root.osgb', tile: `${encodeURIComponent('root.osgb')}__0`, tileFile: '/root.osgb', sharedFile: true },
  i3s: { files: { '/3dSceneLayer.json': i3sLayer, '/nodepages/0.json': { nodes: [i3sNode(0)] } }, root: '/3dSceneLayer.json', tile: '0', tileFile: '/nodes/0/geometries/0.bin', probeFiles: ['/nodes/0/geometries/0.bin.gz'] },
  copc: { root: '/a.copc.laz', files: { '/a.copc.laz': Buffer.alloc(16) } },
  ept: { root: '/ept.json', tile: '0-0-0-0', tileFile: '/ept-data/0-0-0-0.bin', files: {
    '/ept.json': { bounds: [0, 0, 0, 1, 1, 1], dataType: 'binary', hierarchyType: 'json', span: 16, schema: [{ name: 'X', type: 'float', size: 8 }, { name: 'Y', type: 'float', size: 8 }, { name: 'Z', type: 'float', size: 8 }] },
    '/ept-hierarchy/0-0-0-0.json': { '0-0-0-0': 1 },
    '/ept-data/0-0-0-0.bin': Buffer.from(new Float64Array([0.5, 0.5, 0.5]).buffer),
  } },
  potree: { root: '/metadata.json', files: { '/metadata.json': {} } },
  rad: { root: '/a.rad', files: { '/a.rad': Buffer.alloc(16) } },
};

for (const [fmt, { files, root }] of Object.entries(FORMATS)) {
  test(`${fmt}: a tileset whose first file keeps failing is an error, never an empty answer`, async (t) => {
    quiet(t);
    const h = await host(t, files, { fail: (p) => (p === root ? 503 : 0) });
    const s = await streamServer(t);
    const r = await get(`${s}/stream/tileset.json?format=${fmt}&url=${encodeURIComponent(h.base + root)}`);
    assert.equal(r.status, 502);
    assert.equal(h.hits[root], 3, 'three tries');
  });
  test(`${fmt}: a source that is not there is a 404`, async (t) => {
    quiet(t);
    const h = await host(t, {});
    const s = await streamServer(t);
    assert.equal((await get(`${s}/stream/tileset.json?format=${fmt}&url=${encodeURIComponent(h.base + root)}`)).status, 404);
  });
}

for (const [fmt, { files, root, tile, tileFile, sharedFile }] of Object.entries(FORMATS)) {
  if (!tile) continue;
  test(`${fmt}: a tileset read survives each file failing once`, async (t) => {
    quiet(t);
    const h = await host(t, files, { fail: (p, q, n) => (n === 1 ? 503 : 0) });
    const s = await streamServer(t);
    const r = await get(`${s}/stream/tileset.json?format=${fmt}&url=${encodeURIComponent(h.base + root)}`);
    assert.equal(r.status, 200);
    assert.ok(JSON.parse(r.body).root);
  });
  if (sharedFile) continue;
  test(`${fmt}: a tile whose data keeps failing is an error, never an empty tile`, async (t) => {
    quiet(t);
    let down = true;
    const h = await host(t, files, { fail: (p) => (down && p.startsWith(path.posix.dirname(tileFile)) && p !== root ? 503 : 0) });
    const s = await streamServer(t);
    const q = `format=${fmt}&url=${encodeURIComponent(h.base + root)}`;
    down = false;                                          // the tree first: LCC reads index.bin beside data.bin
    assert.equal((await get(`${s}/stream/tileset.json?${q}`)).status, 200);
    down = true;
    assert.equal((await get(`${s}/stream/tile/${tile}.glb?${q}`)).status, 502);
  });
}

test('lcc: a tile is cut from the right bytes on a host that ignores Range', async (t) => {
  quiet(t);
  const f = lcc(2);
  f['/data.bin'] = Buffer.concat([Buffer.alloc(32, 9), Buffer.alloc(64, 1)]);
  const [ranged, plain] = [await host(t, f), await host(t, f, { noRange: true })];
  const s = await streamServer(t);
  const tile = async (h) => (await get(`${s}/stream/tile/32_64_2.glb?format=lcc&url=${encodeURIComponent(`${h.base}/meta.lcc`)}`));
  assert.equal(Buffer.compare((await tile(ranged)).body, (await tile(plain)).body), 0);
});

test('i3s: a node page that fails does not end the pages, and the next read picks up from it', async (t) => {
  quiet(t);
  let down = true;
  const pages = { '/nodepages/0.json': { nodes: [i3sNode(0, [1, 2]), i3sNode(1)] }, '/nodepages/1.json': { nodes: [i3sNode(2, [3]), i3sNode(3)] }, '/nodepages/2.json': { nodes: [i3sNode(4)] } };
  const h = await host(t, { '/3dSceneLayer.json': i3sLayer, ...pages }, { fail: (p) => (down && p.includes('nodepages/1.json') ? 503 : 0) });
  const s = await streamServer(t);
  const q = `format=i3s&url=${encodeURIComponent(`${h.base}/3dSceneLayer.json`)}`;
  assert.equal((await get(`${s}/stream/tileset.json?${q}`)).status, 502, 'not a tree without the page');
  down = false;
  const ts = JSON.parse((await get(`${s}/stream/tileset.json?${q}`)).body);
  const count = (n) => 1 + (n.children ?? []).reduce((a, c) => a + count(c), 0);
  assert.equal(count(ts.root), 4);
  assert.equal(ts.asset.extras?.hierarchyIncomplete, undefined);
});

test('i3s: a node the source really lacks is an empty tile, not an error', async (t) => {
  quiet(t);
  const h = await host(t, FORMATS.i3s.files);
  const s = await streamServer(t);
  const r = await get(`${s}/stream/tile/0.glb?format=i3s&url=${encodeURIComponent(`${h.base}/3dSceneLayer.json`)}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.toString('latin1', 0, 4), 'glTF');
});

/** An uncompressed I3S geometry buffer: header, then the attributes in order, each a flat array of `type`. */
const i3sGeometry = (vertexCount, attrs) => Buffer.concat([
  Buffer.from(new Uint32Array([vertexCount, 0]).buffer),
  ...attrs.map(([Type, values]) => Buffer.from(new Type(values).buffer)),
]);

test('i3s: a tree past the budget is cut into fragments, read from only the node pages they need', async (t) => {
  quiet(t);
  i3sTest.budget({ root: 5 });
  t.after(() => i3sTest.budget({ root: 4000 }));
  // 0 → 1..4, each of those → 4 children (5..20), each of those → 1 child (21..36); two nodes a page
  const nodes = [i3sNode(0, [1, 2, 3, 4])];
  for (let i = 1; i <= 4; i++) nodes.push(i3sNode(i, [1, 2, 3, 4].map((j) => 4 * i + j)));
  for (let i = 5; i <= 20; i++) nodes.push(i3sNode(i, [i + 16]));
  for (let i = 21; i <= 36; i++) nodes.push(i3sNode(i));
  const files = { '/3dSceneLayer.json': i3sLayer };
  for (let p = 0; p * 2 < nodes.length; p++) files[`/nodepages/${p}.json`] = { nodes: nodes.slice(p * 2, p * 2 + 2) };
  const h = await host(t, files);
  const s = await streamServer(t);
  const q = `format=i3s&url=${encodeURIComponent(`${h.base}/3dSceneLayer.json`)}`;
  const ts = JSON.parse((await get(`${s}/stream/tileset.json?${q}`)).body);
  assert.equal(ts.root.children.length, 4, 'the root and its children fit');
  const pointer = ts.root.children[0].children;
  assert.equal(pointer.length, 1, 'node 1 points to the fragment under it');
  assert.match(pointer[0].content.uri, /^i3s\/node\/1\.json\?url=.*&pe=[\d.]+&format=i3s$/);
  assert.ok(Math.abs(pointer[0].geometricError - ts.root.children[0].geometricError) < 1e-6, 'with the error of node 1');
  assert.equal(h.hits['/nodepages/3.json'], undefined, 'the pages under the cut are not read');
  const frag = await get(`${s}/stream/${pointer[0].content.uri}`);
  assert.equal(frag.status, 200);
  const f = JSON.parse(frag.body);
  assert.equal(f.root.content, undefined, 'its root is node 1 again, without its content');
  assert.equal(f.root.geometricError, pointer[0].geometricError);
  assert.equal(f.root.transform, undefined, 'it inherits the root transform');
  assert.deepEqual(f.root.children.map((c) => c.content.uri.split('?')[0]), ['../../tile/5.glb', '../../tile/6.glb', '../../tile/7.glb', '../../tile/8.glb']);
  assert.match(f.root.children[0].content.uri, /&format=i3s$/);
  assert.equal(f.root.children[0].children[0].content.uri.split('?')[0], '../../tile/21.glb', 'and the levels below');
  assert.equal((await get(`${s}/stream/i3s/node/99.json?${q}`)).status, 404, 'a node that is not there');
});

test('i3s: a layer without node pages is read from its node documents', async (t) => {
  quiet(t);
  const doc = (id, children = [], geometry = true) => ({ id, mbs: [7, 51, 100, 50], lodSelection: [{ metricType: 'maxScreenThreshold', maxError: 100 }],
    children: children.map((c) => ({ id: c, href: `../${c}` })), ...(geometry ? { geometryData: [{ href: './geometries/0' }], textureData: [{ href: './textures/0_0' }] } : {}) });
  const layer = { layerType: 'IntegratedMesh', spatialReference: { wkid: 4326 }, store: { version: '1.5', rootNode: './nodes/root', textureEncoding: ['image/jpeg'],
    defaultGeometrySchema: { ordering: ['position'], vertexAttributes: { position: { valueType: 'Float32', valuesPerElement: 3 } } } } };
  const h = await host(t, {
    '/3dSceneLayer.json': layer,
    '/nodes/root/3dNodeIndexDocument.json': doc('root', ['0'], false),
    '/nodes/0/3dNodeIndexDocument.json': doc('0', ['0-1']),
    '/nodes/0-1/3dNodeIndexDocument.json': doc('0-1'),
    '/nodes/0-1/geometries/0.bin': i3sGeometry(3, [[Float32Array, [0, 0, 0, 0.0001, 0, 0, 0, 0.0001, 0]]]),
  });
  const s = await streamServer(t);
  const q = `format=i3s&url=${encodeURIComponent(`${h.base}/3dSceneLayer.json`)}`;
  const ts = JSON.parse((await get(`${s}/stream/tileset.json?${q}`)).body);
  assert.ok(ts.root.transform, 'placed on the globe');
  assert.equal(ts.root.content, undefined, 'the root has no geometry');
  const leaf = ts.root.children[0].children[0];
  assert.equal(leaf.content.uri.split('?')[0], 'tile/0-1.glb');
  assert.ok(leaf.boundingVolume.box[3] >= 50, 'its box holds its bounding sphere');
  const tile = await get(`${s}/stream/${leaf.content.uri}`);
  assert.equal(tile.status, 200);
  assert.ok(tile.body.length > 200, 'with its triangle');
});

test('i3s: a layer in a projected CRS is placed exactly, through its own root frame', async (t) => {
  quiet(t);
  // UTM 32N (EPSG:25832): one node 1 km wide near Essen, its triangle 100 m from the node centre
  const center = [362000, 5700000, 100];
  const layer = { layerType: 'IntegratedMesh', spatialReference: { wkid: 25832, latestWkid: 25832 }, nodePages: { nodesPerPage: 64 }, store: { version: '1.10' },
    geometryDefinitions: [{ geometryBuffers: [{ offset: 8, position: { type: 'Float32', component: 3 } }] }] };
  const node = { index: 0, obb: { center, halfSize: [500, 500, 50], quaternion: [0, 0, 0, 1] }, mesh: { geometry: { definition: 0, resource: 0 } } };
  const h = await host(t, { '/3dSceneLayer.json': layer, '/nodepages/0.json': { nodes: [node] },
    '/nodes/0/geometries/0.bin': i3sGeometry(3, [[Float32Array, [100, 0, 0, 100, 10, 0, 110, 0, 0]]]) });
  const s = await streamServer(t);
  const q = `format=i3s&url=${encodeURIComponent(`${h.base}/3dSceneLayer.json`)}`;
  const ts = JSON.parse((await get(`${s}/stream/tileset.json?${q}`)).body);
  const T = ts.root.transform;
  // geodetic latitude from ECEF (WGS84), close enough at 100 m: atan(z / (p (1 - e²)))
  const lon = Math.atan2(T[13], T[12]) * 180 / Math.PI, lat = Math.atan(T[14] / (Math.hypot(T[12], T[13]) * (1 - 6.69438e-3))) * 180 / Math.PI;
  assert.ok(Math.abs(lon - 7.01) < 0.02 && Math.abs(lat - 51.43) < 0.02, `root at ${lon}, ${lat}`);
  const box = ts.root.boundingVolume.box;
  assert.ok(Math.abs(box[3] - 500) < 2 && Math.abs(box[7] - 500) < 2, 'the box keeps its size in metres');
  const glb = (await get(`${s}/stream/tile/0.glb?${q}`)).body;
  const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const pos = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
  assert.ok(Math.abs(pos.min[0] - 100) < 0.5 && Math.abs(pos.max[0] - 110) < 0.5, `x from ${pos.min[0]} to ${pos.max[0]}`);
});

test("i3s: a geographic layer's normals are Earth-centred, and come out in the tile's own up", async (t) => {
  quiet(t);
  // Dresden (lat 51°): one flat triangle whose stored normal is the ellipsoid normal there, in ECEF axes
  const lon = 13.74, lat = 51.05, r = Math.PI / 180;
  const up = [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)];
  const layer = { layerType: '3DObject', spatialReference: { wkid: 4326 }, nodePages: { nodesPerPage: 64 }, store: { version: '1.10' },
    geometryDefinitions: [{ geometryBuffers: [{ offset: 8, position: { type: 'Float32', component: 3 }, normal: { type: 'Float32', component: 3 } }] }] };
  const node = { index: 0, obb: { center: [lon, lat, 100], halfSize: [50, 50, 10], quaternion: [0, 0, 0, 1] }, mesh: { geometry: { definition: 0, resource: 0 } } };
  const h = await host(t, { '/3dSceneLayer.json': layer, '/nodepages/0.json': { nodes: [node] },
    '/nodes/0/geometries/0.bin': i3sGeometry(3, [[Float32Array, [0, 0, 0, 0.0005, 0, 0, 0, 0.0005, 0]], [Float32Array, [...up, ...up, ...up]]]) });
  const s = await streamServer(t);
  const q = `format=i3s&url=${encodeURIComponent(`${h.base}/3dSceneLayer.json`)}`;
  const glb = (await get(`${s}/stream/tile/0.glb?${q}`)).body;
  const jl = glb.readUInt32LE(12), json = JSON.parse(glb.toString('utf8', 20, 20 + jl));
  const a = json.accessors[json.meshes[0].primitives[0].attributes.NORMAL], v = json.bufferViews[a.bufferView];
  const o = 20 + jl + 8 + (v.byteOffset || 0) + (a.byteOffset || 0);
  const n = [glb.readFloatLE(o), glb.readFloatLE(o + 4), glb.readFloatLE(o + 8)];
  assert.ok(n[1] > 0.999 && Math.abs(n[0]) < 0.01 && Math.abs(n[2]) < 0.01, `glTF normal ${n}: straight up (+Y), not tilted by 90° − latitude`);
});

test('geoid: EGM96 heights where the model is known', async () => {
  const { geoidHeight, i3sHeightsAreGravity, wktHeightsAreGravity } = await import('../core/geoid.js');
  for (const [lon, lat, n] of [[0, 0, 17.16], [2.35, 48.85, 44.6], [13.4, 52.52, 39.5], [10, 90, 13.61], [78, 5, -104.7]])
    assert.ok(Math.abs(geoidHeight(lon, lat) - n) < 0.15, `N(${lon}, ${lat}) = ${geoidHeight(lon, lat)}, expected ${n}`);
  assert.ok(Math.abs(geoidHeight(179.99, 10) - geoidHeight(-179.99, 10)) < 0.05, 'continuous across the date line');
  assert.equal(i3sHeightsAreGravity({ spatialReference: { wkid: 4326, vcsWkid: 5773 } }), true);
  assert.equal(i3sHeightsAreGravity({ heightModelInfo: { heightModel: 'ellipsoidal' }, spatialReference: { wkid: 4326, vcsWkid: 5773 } }), false);
  assert.equal(i3sHeightsAreGravity({ spatialReference: { wkid: 4326, vcsWkid: 115700 } }), false);
  assert.equal(i3sHeightsAreGravity({ spatialReference: { wkid: 4326 } }), false);
  assert.equal(wktHeightsAreGravity('COMPD_CS["RD New + NAP",PROJCS["Amersfoort / RD New"],VERT_CS["NAP height",VERT_DATUM["Normaal Amsterdams Peil",2005]]]'), true);
  assert.equal(wktHeightsAreGravity('PROJCS["RGF93 / Lambert-93"]'), false);
});

test('i3s: a layer with heights above sea level is raised by the geoid height', async (t) => {
  quiet(t);
  const center = [362000, 5700000, 100];
  const layer = { layerType: 'IntegratedMesh', heightModelInfo: { heightModel: 'gravity_related_height', heightUnit: 'meter' },
    spatialReference: { wkid: 25832, latestWkid: 25832, vcsWkid: 7837 }, nodePages: { nodesPerPage: 64 }, store: { version: '1.10' },
    geometryDefinitions: [{ geometryBuffers: [{ offset: 8, position: { type: 'Float32', component: 3 } }] }] };
  const node = { index: 0, obb: { center, halfSize: [500, 500, 50], quaternion: [0, 0, 0, 1] }, mesh: { geometry: { definition: 0, resource: 0 } } };
  const h = await host(t, { '/3dSceneLayer.json': layer, '/nodepages/0.json': { nodes: [node] } });
  const s = await streamServer(t);
  const q = `format=i3s&url=${encodeURIComponent(`${h.base}/3dSceneLayer.json`)}`;
  const T = JSON.parse((await get(`${s}/stream/tileset.json?${q}`)).body).root.transform;
  const { ecefToLlh } = await import('../core/ecef.js');
  const height = ecefToLlh(T[12], T[13], T[14])[2];
  assert.ok(Math.abs(height - (100 + 47.2)) < 1.5, `root origin ${height} m above the ellipsoid: 100 m above sea level + about 47 m of geoid`);
});

test('i3s geometry: a declared attribute the buffer lacks is dropped, and atlas regions are applied per triangle', () => {
  const schema = { ordering: ['position', 'normal', 'uv0', 'region'], vertexAttributes: {
    position: { valueType: 'Float32', valuesPerElement: 3 }, normal: { valueType: 'Float32', valuesPerElement: 3 },
    uv0: { valueType: 'Float32', valuesPerElement: 2 }, region: { valueType: 'UInt16', valuesPerElement: 4 } } };
  // no normals in the bytes; one triangle repeating its texture twice over (u from 1 to 1.5), in the right half of the atlas
  const half = [32768, 0, 65535, 65535];
  const g = decodeDefaultGeometry(i3sGeometry(3, [[Float32Array, [0, 0, 0, 1, 0, 0, 0, 1, 0]], [Float32Array, [1, 0, 1.5, 0, 1, 1]], [Uint16Array, [...half, ...half, ...half]]]), schema);
  assert.equal(g.normal, undefined);
  assert.equal(g.region, undefined, 'applied, then dropped');
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, `${a} ≈ ${b}`);
  near(g.uv0[0], 0.5); near(g.uv0[2], 0.75); near(g.uv0[4], 0.5); near(g.uv0[5], 1);
});

// ── the export over any of them ──────────────────────────────────────────────────────────────────

const tmp = async (t) => { const d = await mkdtemp(path.join(tmpdir(), 'contract-')); t.after(() => rm(d, { recursive: true, force: true })); return d; };
const tileset = (extras, uri) => ({ asset: { version: '1.1', ...(extras ? { extras } : {}) }, geometricError: 1, root: { boundingVolume: { box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] }, geometricError: 0, refine: 'ADD', ...(uri ? { content: { uri } } : {}) } });

test('an export asks again for a tree its server says is still partial', async (t) => {
  quiet(t);
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/t.glb') return res.end(Buffer.alloc(8));
    res.end(JSON.stringify(u.searchParams.get('cache') === 'hierarchy' ? tileset(null, 't.glb') : tileset({ hierarchyIncomplete: true })));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const r = await exportTileset(`http://127.0.0.1:${server.address().port}/tileset.json`, await tmp(t), { verify: 'off' });
  assert.equal(r.tilesWritten, 1);
});

test('an export of a mosaic that lost a child says so, and stops unless told to carry on', async (t) => {
  quiet(t);
  const h = await host(t, { '/tileset.json': tileset({ failed: [{ url: 'http://dead/x', error: 'fetch failed' }] }, 't.glb'), '/t.glb': Buffer.alloc(8) });
  await assert.rejects(exportTileset(`${h.base}/tileset.json`, await tmp(t), { verify: 'off' }), /could not be read/);
  const r = await exportTileset(`${h.base}/tileset.json`, await tmp(t), { verify: 'off', hierarchyErrors: 'warn' });
  assert.equal(r.hierarchyFailures.length, 1);
  assert.equal(r.tilesWritten, 1);
});

test('an export that keeps implicit tiling downloads tiles while it is still reading the tree, and says how far it is', async (t) => {
  quiet(t);
  // Two subtrees of two levels each; the deeper one is held back until the first tile has been asked for.
  const avail = new Set(['0-0-0-0', '1-0-0-0', '2-0-0-0', '3-0-0-0']);
  const files = {
    '/tileset.json': { asset: { version: '1.1' }, geometricError: 4, root: {
      boundingVolume: { box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] }, geometricError: 2, refine: 'ADD',
      content: { uri: 'tiles/{level}-{x}-{y}-{z}.glb' },
      implicitTiling: { subdivisionScheme: 'OCTREE', subtreeLevels: 2, availableLevels: 4, subtrees: { uri: 'sub/{level}-{x}-{y}-{z}.subtree' } },
    } },
    '/sub/0-0-0-0.subtree': buildSubtreeBuffer('0-0-0-0', avail, 2),
    '/sub/2-0-0-0.subtree': buildSubtreeBuffer('2-0-0-0', avail, 2),
    ...Object.fromEntries([...avail].map((k) => [`/tiles/${k}.glb`, Buffer.from(k)])),
  };
  let tileBeforeTreeRead = false;
  const hits = {};
  const server = http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    hits[p] = (hits[p] ?? 0) + 1;
    if (p === '/sub/2-0-0-0.subtree') {
      for (let i = 0; i < 40 && !hits['/tiles/0-0-0-0.glb']; i++) await new Promise((r) => setTimeout(r, 50));
      tileBeforeTreeRead = !!hits['/tiles/0-0-0-0.glb'];
    }
    const body = files[p];
    if (body === undefined) { res.writeHead(404); return res.end(); }
    res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const reading = [];
  const out = await tmp(t);
  const r = await exportTileset(`http://127.0.0.1:${server.address().port}/tileset.json`, out, { verify: 'off', keepImplicit: true,
    onProgress: (p) => { if (p.stepLabel === 'Reading the tree') reading.push(p); } });
  assert.ok(tileBeforeTreeRead, 'the first tile was downloaded while the second subtree was still being read');
  assert.ok(reading.some((p) => p.stepDone >= 1 && p.tilesDiscovered > 0), 'the tree step counts the subtrees read and the files found');
  assert.equal(r.tilesWritten, 6, 'two subtrees and four tiles');
  assert.equal(r.implicitKept, 1);
  const ts = JSON.parse(await readFile(path.join(out, 'tileset.json'), 'utf8'));
  assert.match(ts.root.implicitTiling.subtrees.uri, /^implicit\/[0-9a-f]+\/subtrees\/\{level\}-\{x\}-\{y\}-\{z\}\.subtree$/);
  for (const k of avail) await readFile(path.join(out, 'implicit', ts.root.implicitTiling.subtrees.uri.split('/')[1], 'tiles', `${k}.glb`));
});

