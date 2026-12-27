// glTF 1.0 aggregate members: the probe that reads a tile's glTF version, the `upgrade` flag that hands such a member
// out through /3dtiles-tools?tool=upgrade, and that route: tileset.json kept in /stream's store (tiles are not kept),
// its upstream fetch (query carried to content) and b3dm tables turned into glTF metadata (EXT_structural_metadata).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { gltfVersionOfTile, resolveTileUri, probeGltfVersion } from './gltf-version.js';
import { DEMO_SETS, upgradeUrlFor, __test as agg } from './aggregate-live.js';
import { handle3dtilesTools, forgetUpgradeCaches, baseOfTileset } from './3dtiles-tools-live.js';
import { b3dmUpgrade, b3dmTables } from '3dtiles-tools';
import { tilesetJson } from './tileset-json-cache.js';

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
/** A glTF 2.0 GLB with one triangle per batch id: POSITION and _BATCHID (vertices 0-2 → batch 0, 3-5 → batch 1). */
function batchedGlb() {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0]);
  const ids = new Float32Array([0, 0, 0, 1, 1, 1]);
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(ids.buffer)]);
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, _BATCHID: 1 }, mode: 4 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }, { buffer: 0, byteOffset: pos.byteLength, byteLength: ids.byteLength }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 6, type: 'VEC3', min: [0, 0, 0], max: [3, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 6, type: 'SCALAR' },
    ],
  };
  let text = JSON.stringify(json);
  while (text.length % 4) text += ' ';
  const out = Buffer.alloc(12 + 8 + text.length + 8 + bin.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length, 12); out.writeUInt32LE(0x4e4f534a, 16); out.write(text, 20);
  out.writeUInt32LE(bin.length, 20 + text.length); out.writeUInt32LE(0x004e4942, 24 + text.length); bin.copy(out, 28 + text.length);
  return out;
}
/** The JSON chunk of a GLB. */
const glbJson = (b) => JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
/** `s` as UTF-8 bytes, padded with spaces so that `start` + its length is a multiple of 8. */
const pad8 = (s, start) => { const b = Buffer.from(s); return Buffer.concat([b, Buffer.alloc((8 - ((start + b.length) % 8)) % 8, 0x20)]); };
/** A spec b3dm (28-byte header) around `glb`, with a feature table JSON and a batch table JSON. */
function b3dm(glb, ft = '', bt = '') {
  const ftJ = ft ? pad8(ft, 28) : Buffer.alloc(0);
  const btJ = bt ? pad8(bt, 28 + ftJ.length) : Buffer.alloc(0);
  const head = Buffer.alloc(28);
  head.write('b3dm', 0, 'ascii'); head.writeUInt32LE(1, 4);
  head.writeUInt32LE(28 + ftJ.length + btJ.length + glb.length, 8);
  head.writeUInt32LE(ftJ.length, 12); head.writeUInt32LE(0, 16); head.writeUInt32LE(btJ.length, 20); head.writeUInt32LE(0, 24);
  return Buffer.concat([head, ftJ, btJ, glb]);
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
  assert.equal(agg.childUrlFor({ format: '3dtiles', url: src, proxy: true }, o), `${o}/proxy/tileset.json?url=${encodeURIComponent(src)}`);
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
  // `&r=`: the baked radius, for the GE cap (tileset-health.js)
  assert.equal(find(lyon).url.replace(/&r=\d+$/, ''), upgradeUrlFor(lyon, 'http://localhost:3001'));
  assert.equal(find(lux).url.replace(/&r=\d+$/, ''), upgradeUrlFor(lux, 'http://localhost:3001'));
  assert.ok(!/3dtiles-tools/.test(byName.get('Helsinki photomesh 2024')));
  // the id (what &hide= names) stays the one of the source URL
  assert.equal(find(lyon).id, agg.selectChildren(req, new URL(`http://localhost:3001/aggregate/tileset.json?url=${encodeURIComponent(lyon)}`), sets).items[0].id);
  // the code set: Lille 2016 (RESOURCES.md) is glTF 1.0 too
  const open = agg.selectChildren(req, new URL('http://localhost:3001/aggregate/tileset.json?set=opendata'), sets);
  assert.match(open.items.find((it) => it.name === 'Métropole de Lille (FR)').url, /\/3dtiles-tools\/tileset\.json\?tool=upgrade&url=/);
});

test('&upgrade=0 leaves out the glTF 1.0 members, in a manifest set, a code set and an added ?url=', () => {
  const cities = JSON.parse(readFileSync(new URL('./aggregate-sets/cities.json', import.meta.url), 'utf8'));
  const sets = { cities: { label: cities.label, entries: cities.entries, manifest: true }, opendata: DEMO_SETS.opendata };
  const req = { headers: { host: 'localhost:3001' } };
  const sel = (q) => agg.selectChildren(req, new URL(`http://localhost:3001/aggregate/tileset.json?${q}`), sets);
  const all = sel('set=cities').items, kept = sel('set=cities&upgrade=0').items;
  const nUpgrade = cities.entries.filter((e) => e.upgrade).length;
  assert.ok(nUpgrade > 0);
  assert.equal(kept.length, all.length - nUpgrade);
  assert.ok(kept.every((it) => !/tool=upgrade/.test(it.url)));
  assert.ok(!sel('set=opendata&upgrade=0').items.some((it) => it.name === 'Métropole de Lille (FR)'));
  assert.equal(sel('set=opendata&upgrade=1').items.length, sel('set=opendata').items.length);
  const lyon = 'https://data.grandlyon.com/files/grandlyon/2023/mesh/tileset.json';
  const via = encodeURIComponent(upgradeUrlFor(lyon, 'http://localhost:3001'));
  assert.ok(sel(`url=${via}&upgrade=0`).error, 'nothing left: the only child was an upgrade route');
});

test('&direct=1 hands out every 3D Tiles member at its own address, and leaves out what only this server reads', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`./aggregate-sets/${f}.json`, import.meta.url), 'utf8'));
  const sets = {};
  for (const n of ['cities', 'photomeshes-world', 'vendor-meshes', 'restricted-meshes', 'pointclouds-world']) sets[n] = { ...read(n), manifest: true };
  const req = { headers: { host: 'localhost:3001' } };
  const sel = (q) => agg.selectChildren(req, new URL(`http://localhost:3001/aggregate/tileset.json?${q}`), sets);
  for (const name of Object.keys(sets)) {
    const r = sel(`set=${name}&direct=1`);
    const entries = sets[name].entries;
    const ok = entries.filter((e) => (e.format || '3dtiles') === '3dtiles' && !e.upgrade && !e.share
      && !/dtv-catalogue-assets-open|tokyodt-open-catalog|virtual-shizuoka-catalog|hxgn-cp-abs-samples|api\.vexcelgroup\.com/.test(e.url)
      && !(e.bounds?.repair ?? []).some((c) => !['ge-root-below', 'ge-child-above', 'replace-empty-root'].includes(c)));
    if (!ok.length) { assert.ok(r.error, name); continue; }
    assert.equal(r.items.length, ok.length, name);
    const own = new Set(ok.map((e) => e.url));
    assert.ok(r.items.every((it) => own.has(it.url) && !it.url.startsWith('http://localhost:3001')), name);
  }
  assert.ok(!sel('set=photomeshes-world&direct=1').items.some((it) => it.name === 'Basel 3D-Luftbild 2026'), 'ge-empty-small is out');
  // direct=browser: also no host without CORS, no address without a .json path
  const browser = sel('set=photomeshes-world&direct=browser').items;
  const noCors = new Set(sets['photomeshes-world'].entries.filter((e) => e.proxy).map((e) => e.url));
  assert.ok(browser.length > 0 && browser.length < sel('set=photomeshes-world&direct=1').items.length);
  assert.ok(browser.every((it) => !noCors.has(it.url) && /\.json$/i.test(new URL(it.url).pathname)));
  // shares, proxied and repaired members are there without it
  assert.ok(sel('set=vendor-meshes').items.some((it) => /\/vendor\/|\/proxy/.test(it.url)));
});

// ── the upgrade route: caches, query, rewrap ──────────────────────────────────────────────────────

/** An upstream host: tileset.json → pyramid/tileset.json → tiles; every request counted; ?embed=k required. */
async function upstream(t) {
  const hits = new Map();
  const tiles = { 'a.b3dm': b3dm(glb2(), '{"BATCH_LENGTH":0}'), 'rtc.b3dm': b3dm(batchedGlb(), '{"BATCH_LENGTH":0,"RTC_CENTER":[1,2,3]}') };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    hits.set(u.pathname, (hits.get(u.pathname) ?? 0) + 1);
    if (u.searchParams.get('embed') !== 'k') { res.writeHead(403); return res.end('no embed'); }
    const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/m/tileset.json') return json({ asset: { version: '0.0' }, geometricError: 100, root: { geometricError: 100, boundingVolume: { sphere: [0, 0, 0, 1] }, content: { uri: 'pyramid/tileset.json' } } });
    if (u.pathname === '/m/pyramid/tileset.json') return json({ asset: { version: '0.0' }, extras: { pad: 'x'.repeat(1200) }, geometricError: 50, root: { geometricError: 50, boundingVolume: { sphere: [0, 0, 0, 1] },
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

test('upgrade route: tileset.json kept in /stream\'s store (read upstream once, gzip on request), tiles converted per request', async (t) => {
  forgetUpgradeCaches();
  const up = await upstream(t);
  const me = await tools(t);
  const rootUrl = `${me}/3dtiles-tools/tileset.json?tool=upgrade&url=${encodeURIComponent(`${up.origin}/m/tileset.json?embed=k`)}`;
  const root = await (await fetch(rootUrl)).json();
  assert.equal(root.asset.version, '1.1');
  assert.equal(root.asset.extras.name, 'm');                      // the name slot filled at send time, as on /stream
  assert.equal((await (await fetch(`${rootUrl}&name=Lyon`)).json()).asset.extras.name, 'Lyon');
  assert.equal(up.hits.get('/m/tileset.json'), 1);                // one kept text for both names
  const nestedUrl = new URL(root.root.content.uri, rootUrl).href;
  const a = await fetch(nestedUrl);
  assert.equal(a.status, 200);
  const nested = await a.json();
  const again = await fetch(nestedUrl, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(again.headers.get('content-encoding'), 'gzip');   // over 1 KB, as on /stream; fetch decodes it
  assert.deepEqual(await again.json(), nested);
  assert.equal(up.hits.get('/m/pyramid/tileset.json'), 1);
  assert.match(a.headers.get('cache-control') ?? '', /max-age=3600/);
  // the same store as /stream's, under upgrade keys
  assert.ok([...tilesetJson.keys()].some((k) => k.startsWith('upgrade\nnested\n')));

  const [plain, rtc] = nested.root.children.map((c) => new URL(c.content.uri, nestedUrl).href);
  for (let i = 0; i < 3; i++) {
    const r = await fetch(plain);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'model/gltf-binary');
    assert.match(r.headers.get('cache-control') ?? '', /max-age=3600/);
  }
  assert.equal(up.hits.get('/m/Tile/a.b3dm'), 3);                 // not kept server side, as /stream's tiles
  // RTC_CENTER in the feature table: a GLB, the center the translation of a new root node (Y-up: x, z, -y)
  const body = Buffer.from(await (await fetch(rtc)).arrayBuffer());
  assert.equal(body.readUInt32LE(0), 0x46546c67);
  const j = glbJson(body);
  assert.deepEqual(j.nodes[j.scenes[j.scene ?? 0].nodes[0]].translation, [1, 3, -2]);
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

test('b3dmUpgrade: empty tables give a glb; a batch table becomes EXT_structural_metadata + EXT_mesh_features, RTC_CENTER a node translation', async () => {
  assert.equal(b3dmTables(b3dm(glb2(), '{"BATCH_LENGTH":0}')), null);
  assert.equal((await b3dmUpgrade(b3dm(glb2()))).type, 'glb');
  const withBatch = b3dm(batchedGlb(), '{"BATCH_LENGTH":2,"RTC_CENTER":[4517000,138000,4487000]}', '{"name":["Hôtel de Ville","Opéra"],"height":[31.5,22]}');
  const { body, type } = await b3dmUpgrade(withBatch);
  assert.equal(type, 'glb');
  assert.equal(body.readUInt32LE(0), 0x46546c67);
  assert.equal(body.readUInt32LE(4), 2);
  const j = glbJson(body);
  assert.ok(j.extensionsUsed.includes('EXT_structural_metadata') && j.extensionsUsed.includes('EXT_mesh_features'));
  const meta = j.extensions.EXT_structural_metadata;
  assert.equal(meta.propertyTables.length, 1);
  assert.equal(meta.propertyTables[0].count, 2);
  const cls = meta.schema.classes[meta.propertyTables[0].class];
  assert.deepEqual(Object.keys(cls.properties).sort(), ['height', 'name']);
  const prim = j.meshes[0].primitives[0];
  assert.ok('_FEATURE_ID_0' in prim.attributes && !('_BATCHID' in prim.attributes));
  const fid = prim.extensions.EXT_mesh_features.featureIds[0];
  assert.equal(fid.featureCount, 2);
  assert.equal(fid.attribute, 0);
  assert.equal(fid.propertyTable, 0);
  // the name strings are in the binary chunk, as a property table writes them
  assert.ok(body.includes(Buffer.from('Hôtel de Ville')) && body.includes(Buffer.from('Opéra')));
  // RTC_CENTER: a new root node, the center pre-rotated for the Y-up glTF (x, z, -y), as the empty-table path bakes CESIUM_RTC
  assert.deepEqual(j.nodes[j.scenes[j.scene ?? 0].nodes[0]].translation, [4517000, 4487000, -138000]);
});

test('probeGltfVersion follows nested tileset.json to the first tile', async (t) => {
  const up = await upstream(t);
  const r = await probeGltfVersion(`${up.origin}/m/tileset.json?embed=k`);
  assert.equal(r.kind, 'b3dm');
  assert.equal(r.gltf, 2);
  assert.equal(r.depth, 1);
  assert.match(r.tile, /\/m\/Tile\/a\.b3dm\?embed=k$/);
});
