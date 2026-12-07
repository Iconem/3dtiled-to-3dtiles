// glTF 1.0 aggregate members: the probe that reads a tile's glTF version, the `upgrade` flag that hands such a member
// out through /3dtiles-tools?tool=upgrade, and that route's caches (nested tileset.json, converted tiles), its
// upstream fetch (query carried to content) and its b3dm rewrap when the tables hold something.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { gltfVersionOfTile, resolveTileUri, probeGltfVersion } from './gltf-version.js';
import { DEMO_SETS, upgradeUrlFor, __test as agg } from './aggregate-live.js';
import { handle3dtilesTools, forgetUpgradeCaches, baseOfTileset } from './3dtiles-tools-live.js';
import { b3dmUpgrade, b3dmTables } from '3dtiles-tools';

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────

/** A minimal glTF 2.0 GLB (JSON chunk only). */
function glb2(json = { asset: { version: '2.0' }, scenes: [{ nodes: [] }], scene: 0 }) {
  let text = JSON.stringify(json);
  while (text.length % 4) text += ' ';
  const out = Buffer.alloc(20 + text.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length, 12); out.writeUInt32LE(0x4e4f534a, 16); out.write(text, 20);
  return out;
}
/** A glTF 1.0 GLB header (KHR_binary_glTF): 20 bytes, then the JSON scene. */
function glb1() {
  const text = JSON.stringify({ asset: { version: '1.0' }, scene: 'defaultScene', extensionsUsed: ['KHR_binary_glTF'] });
  const out = Buffer.alloc(20 + text.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(1, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length, 12); out.writeUInt32LE(0, 16); out.write(text, 20);
  return out;
}
const pad8 = (s, start) => { while ((start + s.length) % 8) s += ' '; return s; };
/** A spec b3dm (28-byte header) around `glb`, with a feature table JSON and a batch table JSON. */
function b3dm(glb, ft = '', bt = '') {
  const ftJ = ft ? pad8(ft, 28) : '';
  const btJ = bt ? pad8(bt, 28 + ftJ.length) : '';
  const head = Buffer.alloc(28);
  head.write('b3dm', 0, 'ascii'); head.writeUInt32LE(1, 4);
  head.writeUInt32LE(28 + ftJ.length + btJ.length + glb.length, 8);
  head.writeUInt32LE(ftJ.length, 12); head.writeUInt32LE(0, 16); head.writeUInt32LE(btJ.length, 20); head.writeUInt32LE(0, 24);
  return Buffer.concat([head, Buffer.from(ftJ), Buffer.from(btJ), glb]);
}

// ── probe ─────────────────────────────────────────────────────────────────────────────────────────

test('gltfVersionOfTile: b3dm with glTF 1.0 or 2.0, a legacy 24-byte header, pnts, glb, glTF JSON', () => {
  assert.deepEqual(gltfVersionOfTile(b3dm(glb1())), { kind: 'b3dm', glbVersion: 1, assetVersion: '1.0', gltf: 1 });
  assert.deepEqual(gltfVersionOfTile(b3dm(glb2(), '{"BATCH_LENGTH":0}')), { kind: 'b3dm', glbVersion: 2, assetVersion: '2.0', gltf: 2 });
  // Helsinki 2015's layout: magic, version, byteLength, batch table JSON length, batch length, then the GLB at 24
  const legacy = Buffer.concat([Buffer.from('b3dm'), Buffer.alloc(20), glb1()]);
  legacy.writeUInt32LE(1, 4);
  assert.equal(gltfVersionOfTile(legacy).gltf, 1);
  assert.deepEqual(gltfVersionOfTile(Buffer.from('pnts\x01\x00\x00\x00')), { kind: 'pnts', gltf: null });
  assert.equal(gltfVersionOfTile(glb2()).gltf, 2);
  assert.equal(gltfVersionOfTile(Buffer.from('{"asset":{"version":"1.0"},"meshes":{}}')).gltf, 1);
  assert.equal(gltfVersionOfTile(Buffer.from('{"asset":{"version":"2.0"},"meshes":[]}')).gltf, 2);
  assert.equal(gltfVersionOfTile(Buffer.from('{"asset":{"version":"1.0"},"geometricError":1,"root":{}}')).kind, 'tileset');
});

test('resolveTileUri: a relative uri inherits the tileset query; an absolute or queried one keeps its own', () => {
  assert.equal(resolveTileUri('Data/a.b3dm', 'https://h/t/tileset.json?embed=k'), 'https://h/t/Data/a.b3dm?embed=k');
  assert.equal(resolveTileUri('a.b3dm?x=1', 'https://h/t/tileset.json?embed=k'), 'https://h/t/a.b3dm?x=1');
  assert.equal(resolveTileUri('https://o/a.b3dm', 'https://h/t/tileset.json?embed=k'), 'https://o/a.b3dm');
  assert.equal(resolveTileUri('../b/tileset.json', 'https://h/t/p/'), 'https://h/t/b/tileset.json');
  assert.equal(baseOfTileset('https://h/t/tileset.json?embed=k'), 'https://h/t/?embed=k');
});

// ── aggregate routing ─────────────────────────────────────────────────────────────────────────────

test('childUrlFor: an `upgrade` 3D Tiles entry is handed out through the upgrade tool, from its source URL', () => {
  const o = 'https://3dtiled.example';
  const src = 'https://data.grandlyon.com/files/grandlyon/2023/mesh/tileset.json';
  assert.equal(agg.childUrlFor({ format: '3dtiles', url: src }, o), src);
  assert.equal(agg.childUrlFor({ format: '3dtiles', url: src, upgrade: true }, o), `${o}/3dtiles-tools/tileset.json?tool=upgrade&url=${encodeURIComponent(src)}`);
  // proxied too: the upgrade tool reads upstream as /proxy does, so the source URL, not a /proxy URL
  assert.equal(agg.childUrlFor({ url: src, upgrade: true, proxy: true }, o), upgradeUrlFor(src, o));
  assert.equal(agg.childUrlFor({ format: '3dtiles', url: src, proxy: true }, o), `${o}/proxy?url=${encodeURIComponent(src)}`);
});

test('the cities set hands out the upgrade URL for Lyon 2023 and Luxembourg 2020, the raw URL for glTF 2.0 members', () => {
  const cities = JSON.parse(readFileSync(new URL('./aggregate-sets/cities.json', import.meta.url), 'utf8'));
  const sets = { cities: { label: cities.label, entries: cities.entries, manifest: true }, opendata: DEMO_SETS.opendata };
  const req = { headers: { host: 'localhost:3001' } };
  const sel = agg.selectChildren(req, new URL('http://localhost:3001/aggregate/tileset.json?set=cities'), sets);
  const byName = new Map(sel.items.map((it) => [it.name, it.url]));
  const lyon = 'https://data.grandlyon.com/files/grandlyon/2023/mesh/tileset.json';
  const lux = 'https://acts3.geoportail.lu/3d-data/3d-tiles/mesh3D/mesh3D_2020_v2/Cesium/tileset.json';
  const find = (src) => sel.items.find((it) => it.url.includes(encodeURIComponent(src)) || it.url === src);
  assert.equal(find(lyon).url, upgradeUrlFor(lyon, 'http://localhost:3001'));
  assert.equal(find(lux).url, upgradeUrlFor(lux, 'http://localhost:3001'));
  assert.ok(!/3dtiles-tools/.test(byName.get('Helsinki photomesh 2024')));
  // the id (what &hide= names) stays the one of the source URL
  assert.equal(find(lyon).id, agg.selectChildren(req, new URL(`http://localhost:3001/aggregate/tileset.json?url=${encodeURIComponent(lyon)}`), sets).items[0].id);
  // the code set: Lille 2016 (RESOURCES.md) is glTF 1.0 too
  const open = agg.selectChildren(req, new URL('http://localhost:3001/aggregate/tileset.json?set=opendata'), sets);
  assert.match(open.items.find((it) => it.name === 'Métropole de Lille (FR)').url, /\/3dtiles-tools\/tileset\.json\?tool=upgrade&url=/);
});

// ── the upgrade route: caches, query, rewrap ──────────────────────────────────────────────────────

/** An upstream host: tileset.json → pyramid/tileset.json → tiles; every request counted; ?embed=k required. */
async function upstream(t) {
  const hits = new Map();
  const tiles = { 'a.b3dm': b3dm(glb2(), '{"BATCH_LENGTH":0}'), 'rtc.b3dm': b3dm(glb2(), '{"BATCH_LENGTH":0,"RTC_CENTER":[1,2,3]}') };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    hits.set(u.pathname, (hits.get(u.pathname) ?? 0) + 1);
    if (u.searchParams.get('embed') !== 'k') { res.writeHead(403); return res.end('no embed'); }
    const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/m/tileset.json') return json({ asset: { version: '0.0' }, geometricError: 100, root: { geometricError: 100, boundingVolume: { sphere: [0, 0, 0, 1] }, content: { uri: 'pyramid/tileset.json' } } });
    if (u.pathname === '/m/pyramid/tileset.json') return json({ asset: { version: '0.0' }, geometricError: 50, root: { geometricError: 50, boundingVolume: { sphere: [0, 0, 0, 1] },
      children: [{ geometricError: 0, boundingVolume: { sphere: [0, 0, 0, 1] }, content: { uri: '../Tile/a.b3dm' } }, { geometricError: 0, boundingVolume: { sphere: [0, 0, 0, 1] }, content: { uri: '../Tile/rtc.b3dm' } }] } });
    const tile = tiles[u.pathname.replace('/m/Tile/', '')];
    if (tile) { res.writeHead(200); return res.end(tile); }
    res.writeHead(404); res.end();
  });
  server.listen(0); await once(server, 'listening');
  t.after(() => server.close());
  return { origin: `http://127.0.0.1:${server.address().port}`, hits };
}

/** This server's /3dtiles-tools route alone. */
async function tools(t) {
  const server = http.createServer(async (req, res) => {
    if (!(await handle3dtilesTools(req, res, new URL(req.url, 'http://localhost')))) { res.writeHead(404); res.end(); }
  });
  server.listen(0); await once(server, 'listening');
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('upgrade route: nested tileset.json and tiles are read upstream once, the query reaches them, gzip on request', async (t) => {
  forgetUpgradeCaches();
  const up = await upstream(t);
  const me = await tools(t);
  const rootUrl = `${me}/3dtiles-tools/tileset.json?tool=upgrade&url=${encodeURIComponent(`${up.origin}/m/tileset.json?embed=k`)}`;
  const root = await (await fetch(rootUrl)).json();
  assert.equal(root.asset.version, '1.1');
  const nestedUrl = new URL(root.root.content.uri, rootUrl).href;
  const a = await fetch(nestedUrl);
  assert.equal(a.status, 200);
  const nested = await a.json();
  const again = await fetch(nestedUrl, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(again.headers.get('content-encoding'), 'gzip');   // fetch decodes it
  assert.deepEqual(await again.json(), nested);
  assert.equal(up.hits.get('/m/pyramid/tileset.json'), 1);
  assert.match(a.headers.get('cache-control') ?? '', /max-age=/);

  const [plain, rtc] = nested.root.children.map((c) => new URL(c.content.uri, nestedUrl).href);
  for (let i = 0; i < 3; i++) {
    const r = await fetch(plain);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'model/gltf-binary');
  }
  assert.equal(up.hits.get('/m/Tile/a.b3dm'), 1);
  // RTC_CENTER in the feature table: wrapped again as b3dm, the table kept
  const body = Buffer.from(await (await fetch(rtc)).arrayBuffer());
  assert.equal(body.toString('ascii', 0, 4), 'b3dm');
  assert.deepEqual(JSON.parse(body.toString('utf8', 28, 28 + body.readUInt32LE(12))), { BATCH_LENGTH: 0, RTC_CENTER: [1, 2, 3] });
  assert.equal(gltfVersionOfTile(body).gltf, 2);
});

test('upgrade route: an upstream 404 stays a 404, and is not kept', async (t) => {
  forgetUpgradeCaches();
  const up = await upstream(t);
  const me = await tools(t);
  const base = encodeURIComponent(`${up.origin}/m/Tile/?embed=k`);
  const r1 = await fetch(`${me}/3dtiles-tools/tile/missing.b3dm?tool=upgrade&url=${base}`);
  assert.equal(r1.status, 404);
  await fetch(`${me}/3dtiles-tools/tile/missing.b3dm?tool=upgrade&url=${base}`);
  assert.equal(up.hits.get('/m/Tile/missing.b3dm'), 2);
});

test('b3dmUpgrade: empty tables give a glb; RTC_CENTER or a batch table keep the b3dm, sections 8-byte aligned', async () => {
  assert.equal(b3dmTables(b3dm(glb2(), '{"BATCH_LENGTH":0}')), null);
  assert.equal((await b3dmUpgrade(b3dm(glb2()))).type, 'glb');
  const withBatch = b3dm(glb2(), '{"BATCH_LENGTH":2}', '{"name":["a","b"]}');
  const { body, type } = await b3dmUpgrade(withBatch);
  assert.equal(type, 'b3dm');
  const [ftJ, ftB, btJ, btB] = [12, 16, 20, 24].map((o) => body.readUInt32LE(o));
  const glbAt = 28 + ftJ + ftB + btJ + btB;
  assert.equal(glbAt % 8, 0);
  assert.equal(body.readUInt32LE(8), body.length);
  assert.deepEqual(JSON.parse(body.toString('utf8', 28 + ftJ + ftB, 28 + ftJ + ftB + btJ)), { name: ['a', 'b'] });
  assert.equal(body.readUInt32LE(glbAt), 0x46546c67);
});

test('probeGltfVersion follows nested tileset.json to the first tile', async (t) => {
  const up = await upstream(t);
  const r = await probeGltfVersion(`${up.origin}/m/tileset.json?embed=k`);
  assert.equal(r.kind, 'b3dm');
  assert.equal(r.gltf, 2);
  assert.equal(r.depth, 1);
  assert.match(r.tile, /\/m\/Tile\/a\.b3dm\?embed=k$/);
});
