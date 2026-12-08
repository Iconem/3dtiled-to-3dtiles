// tileset-health.js: one test per defect that stops a renderer from loading finer tiles (see the module's header for
// why each one blocks), checked by checkTileset and fixed (or refused) by repairTileset. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTileset, repairTileset, volumeSphere, isBlocking, MAX_RADIUS } from './tileset-health.js';
import { llhToEcef } from '../core/index.js';

const D = Math.PI / 180;
const C = llhToEcef(2.3125, 48.855, 60);                       // Paris
const sphere = (r, c = C) => ({ sphere: [...c, r] });
const box = (h, c = C) => ({ box: [...c, h, 0, 0, 0, h, 0, 0, 0, h] });
const tile = (bv, ge, children, extra = {}) => ({ boundingVolume: bv, geometricError: ge, ...(children ? { children } : {}), ...extra });
const ts = (root, ge = root.geometricError) => ({ asset: { version: '1.1' }, geometricError: ge, root });
const codes = (t, o) => checkTileset(t, o).map((i) => i.code).sort();
const sound = () => ts(tile(sphere(300), 300, [tile(sphere(150), 40, [tile(sphere(70), 0)]), tile(sphere(150), 40)]), 600);

test('a sound tileset has no defect and needs no repair', () => {
  assert.deepEqual(codes(sound()), []);
  const r = repairTileset(sound());
  assert.deepEqual(r.repairs, []);
  assert.deepEqual(r.unrepaired, []);
});

test('ge-nonfinite: Infinity, NaN, null and a missing GE are found and replaced by a size', () => {
  for (const bad of [Infinity, NaN, null, undefined]) {
    const t = sound(); t.root.children[0].geometricError = bad;
    assert.ok(codes(t).includes('ge-nonfinite'), String(bad));
    const r = repairTileset(t);
    const ge = r.tileset.root.children[0].geometricError;
    assert.ok(Number.isFinite(ge) && ge > 0 && ge <= r.tileset.root.geometricError, String(bad));
    assert.deepEqual(r.unrepaired, []);
  }
});

test('ge-huge: Number.MAX_VALUE (Macao) at a leaf and at the root is clamped to 16 × the radius', () => {
  const t = ts(tile(sphere(300), Number.MAX_VALUE, [tile(sphere(150), Number.MAX_VALUE)]), Number.MAX_VALUE);
  assert.ok(codes(t).includes('ge-huge'));
  const r = repairTileset(t);
  assert.equal(r.tileset.root.children[0].geometricError, 150 * 16);
  assert.ok(r.tileset.root.geometricError >= 150 * 16 && r.tileset.root.geometricError <= 300 * 16);
  assert.ok(Number.isFinite(JSON.parse(JSON.stringify(r.tileset)).geometricError));
  assert.deepEqual(r.unrepaired, []);
});

test('ge-negative is found and repaired', () => {
  const t = sound(); t.root.children[1].geometricError = -5;
  assert.ok(codes(t).includes('ge-negative'));
  assert.deepEqual(repairTileset(t).unrepaired, []);
});

test('ge-zero-nonleaf: a tile with children and GE 0 gets twice its children\'s GE', () => {
  const t = sound(); t.root.children[0].geometricError = 0; t.root.children[0].children[0].geometricError = 5;
  assert.ok(codes(t).includes('ge-zero-nonleaf'));
  const r = repairTileset(t);
  assert.equal(r.tileset.root.children[0].geometricError, 10);
  assert.deepEqual(r.unrepaired, []);
  // GE 0 at a leaf is the spec's "no more detail": fine
  assert.deepEqual(codes(ts(tile(sphere(300), 0))), []);
});

test('ge-child-above: a parent far below its child is raised (monotonic refinement)', () => {
  const t = sound(); t.root.geometricError = 2;
  assert.ok(codes(t).includes('ge-child-above'));
  const r = repairTileset(t);
  assert.equal(r.tileset.root.geometricError, 80);
  assert.deepEqual(r.unrepaired, []);
});

test('ge-root-below: a tileset GE far below its root\'s is lifted to it', () => {
  const t = sound(); t.geometricError = 1;
  assert.ok(codes(t).includes('ge-root-below'));
  const r = repairTileset(t);
  assert.equal(r.tileset.geometricError, 300);
});

test('bv-missing, bv-nonfinite, bv-degenerate: a child takes its children\'s enclosing sphere, else its parent\'s volume', () => {
  for (const [bv, code] of [[undefined, 'bv-missing'], [{ sphere: [NaN, 0, 0, 1] }, 'bv-nonfinite'], [{ box: [...C, 0, 0, 0, 0, 0, 0, 0, 0, 5] }, 'bv-degenerate'], [{ box: [...C, 1, 0, 0, 0, 1, 0, 0, 0, null] }, 'bv-nonfinite']]) {
    const t = sound(); t.root.children[0].boundingVolume = bv;
    assert.ok(codes(t).includes(code), code);
    const r = repairTileset(t);
    assert.deepEqual(r.unrepaired, [], code);
    const s = volumeSphere(r.tileset.root.children[0].boundingVolume);
    assert.ok(s && s[3] > 0 && s[3] <= 300 * 1.01, code);
  }
  // a leaf has no children: it takes its parent's
  const t = sound(); t.root.children[1].boundingVolume = { sphere: [0, 0, 0, NaN] };
  assert.deepEqual(repairTileset(t).tileset.root.children[1].boundingVolume, sphere(300));
  // one zero axis is a flat tile, allowed
  assert.deepEqual(codes(ts(tile({ box: [...C, 10, 0, 0, 0, 10, 0, 0, 0, 0] }, 1))), []);
});

test('bv-above-earth (Lota): a root larger than the planet takes its children\'s enclosing sphere', () => {
  const t = sound(); t.root.boundingVolume = box(4.24e8);
  assert.ok(codes(t).includes('bv-above-earth'));
  const r = repairTileset(t);
  assert.ok(volumeSphere(r.tileset.root.boundingVolume)[3] < 1000);
  assert.deepEqual(r.unrepaired, []);
});

test('bv-child-larger: a child volume wildly larger than its parent\'s is replaced', () => {
  const t = sound(); t.root.children[1].boundingVolume = sphere(5e5);
  assert.ok(codes(t).includes('bv-child-larger'));
  const r = repairTileset(t);
  assert.ok(volumeSphere(r.tileset.root.children[1].boundingVolume)[3] <= 300);
  assert.deepEqual(r.unrepaired, []);
});

test('bv-underground (Estonia, Spain CNIG): a volume deep inside the Earth is found and NOT repairable', () => {
  const deep = llhToEcef(24.7, 59.4, -2_000_000);
  const t = ts(tile(sphere(500, deep), 500));
  assert.deepEqual(codes(t), ['bv-underground']);
  assert.deepEqual(repairTileset(t).unrepaired.map((i) => i.code), ['bv-underground']);
  // a local-frame tileset (centre near the origin) is not "underground": that is the mosaic's own "no georeference"
  assert.deepEqual(codes(ts(tile(sphere(50, [0, 0, 0]), 50))), []);
});

test('bv-region-inverted: south above north, min height above max are swapped', () => {
  const t = ts(tile({ region: [2.2 * D, 48.9 * D, 2.4 * D, 48.8 * D, 100, 0] }, 300));
  assert.deepEqual(codes(t), ['bv-region-inverted']);
  const r = repairTileset(t);
  assert.deepEqual(r.tileset.root.boundingVolume.region, [2.2 * D, 48.8 * D, 2.4 * D, 48.9 * D, 0, 100]);
  assert.deepEqual(r.unrepaired, []);
  // across the antimeridian (west > east) is allowed
  assert.deepEqual(codes(ts(tile({ region: [179 * D, -17 * D, -179 * D, -16 * D, 0, 10] }, 1e5))), []);
});

test('tf-nonfinite and tf-singular are found and NOT repairable', () => {
  const t1 = sound(); t1.root.transform = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, NaN, 0, 0, 1];
  assert.ok(codes(t1).includes('tf-nonfinite'));
  assert.ok(repairTileset(t1).unrepaired.some((i) => i.code === 'tf-nonfinite'));
  const t2 = sound(); t2.root.transform = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
  assert.ok(codes(t2).includes('tf-singular'));
});

test('a transform places the volume: a local box under an ECEF transform is checked in ECEF', () => {
  const T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...C, 1];
  assert.deepEqual(codes(ts(tile(box(100, [0, 0, 0]), 100, undefined, { transform: T }))), []);
  // the same transform pushed 3 000 km down: underground
  const deep = llhToEcef(2.3, 48.8, -3_000_000);
  assert.deepEqual(codes(ts(tile(box(100, [0, 0, 0]), 100, undefined, { transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...deep, 1] }))), ['bv-underground']);
});

test("replace-empty-root and a finite huge GE (Skyline's 1e30): reported, not blocking, left as they are", () => {
  const t = ts(tile(sphere(300), 1e30, [tile(sphere(150), 10, undefined, { content: { uri: 'a.glb' } })], { refine: 'REPLACE' }));
  assert.deepEqual(codes(t), ['ge-huge', 'replace-empty-root']);
  const r = repairTileset(t);
  assert.equal(r.tileset.root.geometricError, 1e30);
  assert.deepEqual(r.unrepaired, []);
  assert.deepEqual(r.notes.map((i) => i.code).sort(), ['ge-huge', 'replace-empty-root']);
  assert.ok(!r.notes.some(isBlocking));
  // a huge child under a sane parent is the child's defect, and does not drag the parent up
  const k = ts(tile(sphere(300), 300, [tile(sphere(150), 1e30)]));
  assert.deepEqual(codes(k), ['ge-huge']);
  assert.equal(repairTileset(k).tileset.root.geometricError, 300);
});

test('isBlocking: what stops finer tiles from loading', () => {
  assert.ok(isBlocking({ code: 'ge-zero-nonleaf', path: 'root' }));
  assert.ok(isBlocking({ code: 'ge-nonfinite', path: 'root/children/0' }));
  assert.ok(!isBlocking({ code: 'ge-nonfinite', path: '' }));             // an external tileset's own GE: ignored by renderers
  assert.ok(isBlocking({ code: 'ge-huge', path: 'root', detail: Number.MAX_VALUE }));
  assert.ok(!isBlocking({ code: 'ge-huge', path: 'root', detail: 1e30 }));
  assert.ok(!isBlocking({ code: 'ge-child-above', path: 'root/children/0' }));
  assert.ok(isBlocking({ code: 'bv-underground', path: 'root' }));
});

test('implicit-no-subtree: an implicit root without a subtrees uri', () => {
  const t = ts(tile(sphere(300), 300, undefined, { implicitTiling: { subdivisionScheme: 'QUADTREE', subtreeLevels: 3, availableLevels: 10 }, content: { uri: '{level}/{x}/{y}.glb' } }));
  assert.deepEqual(codes(t), ['implicit-no-subtree']);
});

test('maxDepth: tiles below the depth read are neither checked nor changed', () => {
  const t = sound(); t.root.children[0].children[0].geometricError = NaN;
  assert.deepEqual(codes(t, { maxDepth: 1 }), []);
  assert.ok(Number.isNaN(repairTileset(t, { maxDepth: 1 }).tileset.root.children[0].children[0].geometricError));
  assert.ok(MAX_RADIUS > 1e7);
});

test('repair never mutates its input', () => {
  const t = sound(); t.root.geometricError = Infinity;
  const before = JSON.stringify(t);
  repairTileset(t);
  assert.equal(JSON.stringify(t), before);
});

// ── the server's gates: the mosaic (aggregate-live.js), the proxy (proxy-live.js) ─────────────────────────────────────
import { buildAggregate, __test } from './aggregate-live.js';
import { handleProxy } from './proxy-live.js';

const at = (lon, lat, r = 300, h = 100) => ({ sphere: [...llhToEcef(lon, lat, h), r], geometricError: r });
const leafUris = (t) => { const out = []; (function w(n) { if (n.content?.uri) out.push(n.content.uri); for (const c of n.children || []) w(c); })(t.root); return out; };

test('mosaic: a non-finite sphere and an underground one are reported under unplaced, with the reason', async () => {
  const urls = ['https://a.example/ok/tileset.json', 'https://b.example/nan/tileset.json', 'https://c.example/deep/tileset.json'];
  const known = { [urls[0]]: at(7.75, 48.58), [urls[1]]: { sphere: [NaN, 1, 2, 300], geometricError: 300 }, [urls[2]]: at(24.7, 59.4, 5000, -1.5e6) };
  const ts = await buildAggregate(urls, { nest: 'off', known });
  assert.deepEqual(leafUris(ts), [urls[0]]);
  const why = Object.fromEntries(ts.asset.extras.unplaced.map((u) => [u.url, u.reason]));
  assert.equal(why[urls[1]], 'bounds not finite');
  assert.match(why[urls[2]], /deep inside the Earth \(1[45]\d\d km below/);
});

test('mosaic: a clamped leaf GE and a baked repair are listed under repaired', async () => {
  const urls = ['https://a.example/ok/tileset.json', 'https://m.example/macao/tileset.json', 'http://h/proxy/tileset.json?url=x'];
  const known = { [urls[0]]: at(7.75, 48.58), [urls[1]]: { ...at(113.54, 22.19, 2000), geometricError: Number.MAX_VALUE }, [urls[2]]: { ...at(2.3, 48.8), repair: ['ge-nonfinite'] } };
  const ts = await buildAggregate(urls, { nest: 'off', known });
  const rep = Object.fromEntries(ts.asset.extras.repaired.map((r) => [r.url, r]));
  assert.equal(rep[urls[0]], undefined);
  assert.deepEqual(rep[urls[1]].repairs, ['leaf GE 1.80e+308 → 32000']);
  assert.deepEqual(rep[urls[2]], { url: urls[2], repairs: ['ge-nonfinite'], servedRepaired: true });
  // the glTF 1.0 upgrade route repairs too (Macao, Helsinki 1915 go through it)
  const up = 'http://h/3dtiles-tools/tileset.json?tool=upgrade&url=x';
  const t2 = await buildAggregate([urls[0], up], { nest: 'off', known: { [urls[0]]: at(7.75, 48.58), [up]: { ...at(2.3, 48.8), repair: ['ge-huge'] } } });
  assert.equal(t2.asset.extras.repaired.find((r) => r.url === up).servedRepaired, true);
});

test('mosaic: a dataset whose bake found defects is handed out through the repairing proxy', () => {
  const o = 'http://h';
  const src = 'https://x.example/t/tileset.json';
  assert.equal(__test.childUrlFor({ format: '3dtiles', url: src, bounds: { sphere: [1, 2, 3, 4] } }, o), src);
  // a host with CORS, an address without a query: only the JSON through /proxy/d/<radius>/ (the tiles stay on their host)
  assert.equal(__test.childUrlFor({ format: '3dtiles', url: src, bounds: { sphere: [1, 2, 3, 4], repair: ['ge-huge'] } }, o), `${o}/proxy/d/4/https/x.example/t/tileset.json`);
  // a host without CORS (`proxy`), or a query of its own: the whole tree through /proxy, with the radius as `r`
  assert.equal(__test.childUrlFor({ format: '3dtiles', url: src, proxy: true, bounds: { sphere: [1, 2, 3, 4], repair: ['ge-cap'] } }, o), `${o}/proxy/tileset.json?url=${encodeURIComponent(src)}&r=4`);
  assert.equal(__test.childUrlFor({ format: '3dtiles', url: `${src}?v=2`, bounds: { sphere: [1, 2, 3, 4], repair: ['ge-cap'] } }, o), `${o}/proxy/tileset.json?url=${encodeURIComponent(`${src}?v=2`)}&r=4`);
});

/** Run `fn` with fetch answering `body` (JSON) for every URL. */
async function withFetch(body, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  try { return await fn(); } finally { globalThis.fetch = real; }
}

test('mosaic: an unbaked dataset whose root box is larger than the planet is placed from its repaired root', async () => {
  const broken = ts(tile(box(4.24e8), 1e6, [tile(sphere(150), 40), tile(sphere(150, llhToEcef(2.315, 48.855, 60)), 40)]), 1e6);
  const url = 'https://lota.example/x/tileset.json';
  const out = await withFetch(broken, () => buildAggregate([url, 'https://a.example/ok/tileset.json'], { nest: 'off', ttlMs: 0, known: { 'https://a.example/ok/tileset.json': at(7.75, 48.58) } }));
  assert.ok(leafUris(out).includes(url), 'placed');
  assert.equal(out.asset.extras.unplaced, undefined);
  const r = out.asset.extras.repaired.find((x) => x.url === url);
  assert.ok(r.repairs.includes('bv-above-earth'));
  assert.equal(r.servedRepaired, false);                  // a direct URL: a re-bake routes it through /proxy
});

test('proxy: a tileset served through /proxy is repaired, and says so in asset.extras.repaired', async () => {
  const broken = ts(tile(sphere(300), Infinity, [tile(sphere(150), 0, [tile(sphere(70), 5, undefined, { content: { uri: 'a.glb' } })])]), null);
  const res = { status: 0, headers: null, body: '', writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = String(b); } };
  const u = new URL('http://h/proxy/tileset.json?url=' + encodeURIComponent('https://src.example/t/tileset.json'));
  await withFetch(broken, () => handleProxy({ headers: {} }, res, u));
  assert.equal(res.status, 200);
  const out = JSON.parse(res.body);
  assert.deepEqual(checkTileset(out), []);
  assert.match(out.asset.extras.repaired, /ge-nonfinite/);
  assert.match(out.asset.extras.repaired, /ge-zero-nonleaf/);
  assert.equal(out.root.children[0].children[0].content.uri, '/proxy/p/https/src.example/t/a.glb');   // the extension ends the path (3DTRjs)
});

test('proxy /proxy/d/: the JSON repaired and capped with the dataset radius, tiles at their own address, nested tilesets back through it', async () => {
  const src = ts(tile(sphere(300), 1e30, [
    tile(sphere(150), 20, undefined, { content: { uri: 'sub/tileset.json' } }),
    tile(sphere(70), 5, undefined, { content: { uri: 'a.glb?v=1' } }),
  ]), 1e30);
  const res = { status: 0, headers: null, body: '', writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = String(b); } };
  // the mosaic's own query (CesiumJS copies it) is not read as anything
  const u = new URL('http://h/proxy/d/100/https/src.example/t/tileset.json?set=world&url=https%3A%2F%2Fevil.example%2F');
  let asked = null;
  const real = globalThis.fetch;
  globalThis.fetch = async (x) => { asked = String(x); return new Response(JSON.stringify(src), { status: 200, headers: { 'content-type': 'application/json' } }); };
  try { await handleProxy({ headers: {} }, res, u); } finally { globalThis.fetch = real; }
  assert.equal(asked, 'https://src.example/t/tileset.json');
  const out = JSON.parse(res.body);
  assert.equal(out.root.geometricError, 16 * 100);                       // capped with r = 100, not the root's 300
  assert.match(out.asset.extras.repaired, /ge-cap/);
  assert.equal(out.root.children[0].content.uri, '/proxy/d/100/https/src.example/t/sub/tileset.json');
  assert.equal(out.root.children[1].content.uri, 'https://src.example/t/a.glb?v=1');   // a tile: straight to its host
});

test('upgrade route: a tileset upgraded from glTF 1.0 is repaired too (Macao, Helsinki 1915 go through it)', async (t) => {
  const http = await import('node:http');
  const { once } = await import('node:events');
  const { handle3dtilesTools, forgetUpgradeCaches } = await import('./3dtiles-tools-live.js');
  forgetUpgradeCaches();
  const broken = ts(tile(sphere(300), Number.MAX_VALUE, [tile(sphere(150), null, [tile(sphere(70), 0, undefined, { content: { uri: 'a.b3dm' } })])]), Number.MAX_VALUE);
  const up = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(broken)); });
  const me = http.createServer(async (req, res) => { if (!(await handle3dtilesTools(req, res, new URL(req.url, 'http://localhost')))) { res.writeHead(404); res.end(); } });
  for (const s of [up, me]) { s.listen(0); await once(s, 'listening'); t.after(() => s.close()); }
  const src = `http://127.0.0.1:${up.address().port}/m/tileset.json`;
  const out = await (await fetch(`http://127.0.0.1:${me.address().port}/3dtiles-tools/tileset.json?tool=upgrade&url=${encodeURIComponent(src)}`)).json();
  assert.deepEqual(checkTileset(out).filter(isBlocking), []);
  assert.match(out.asset.extras.repaired, /ge-huge/);
  assert.match(out.asset.extras.repaired, /ge-nonfinite/);
});

test('upgrade route: a nested uri with its own query keeps its extension at the end of the tile key (3d.ruhr, Kreis Unna)', async (t) => {
  const http = await import('node:http');
  const { once } = await import('node:events');
  const { handle3dtilesTools, forgetUpgradeCaches, keyOfTile } = await import('./3dtiles-tools-live.js');
  forgetUpgradeCaches();
  const root = ts(tile(sphere(300), 300, [tile(sphere(150), 40, undefined, { content: { uri: 'sub/tileset.json?id=679' } }), tile(sphere(150), 40, undefined, { content: { uri: 'a!b.b3dm' } })]));
  const up = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(root)); });
  const me = http.createServer(async (req, res) => { if (!(await handle3dtilesTools(req, res, new URL(req.url, 'http://localhost')))) { res.writeHead(404); res.end(); } });
  for (const s of [up, me]) { s.listen(0); await once(s, 'listening'); t.after(() => s.close()); }
  const out = await (await fetch(`http://127.0.0.1:${me.address().port}/3dtiles-tools/tileset.json?tool=upgrade&url=${encodeURIComponent(`http://127.0.0.1:${up.address().port}/m/tileset.json`)}`)).json();
  const [nested, plain] = out.root.children.map((c) => c.content.uri);
  const key = new URL(nested, 'http://x/3dtiles-tools/').pathname.split('/').pop();
  assert.match(key, /\.json$/);                                   // what 3DTilesRendererJS reads as the content type
  assert.equal(keyOfTile(key), 'sub/tileset.json?id=679');
  const plainKey = new URL(plain, 'http://x/3dtiles-tools/').pathname.split('/').pop();
  assert.equal(keyOfTile(plainKey), 'a!b.b3dm');
  assert.match(plainKey, /\.b3dm$/);
});

test('glTF 1.0 with textures next to the tile (Macao): its external uris are inlined before the upgrade', async () => {
  const { inlineGltf1Resources } = await import('./gltf1-inline.js');
  const json = Buffer.from(JSON.stringify({ extensionsUsed: ['KHR_binary_glTF'], buffers: { binary_glTF: { uri: 'data:,', byteLength: 4 } },
    images: { a: { uri: '../images/t/a.jpg' }, b: { uri: '../images/t/a.jpg' }, gone: { uri: '../missing.png' } }, shaders: { s: { uri: 'data:text/plain;base64,AA==' } } }) + '  ');
  const body = Buffer.from([1, 2, 3, 4]);
  const gh = Buffer.alloc(20); gh.write('glTF', 0, 'latin1'); gh.writeUInt32LE(1, 4); gh.writeUInt32LE(20 + json.length + body.length, 8); gh.writeUInt32LE(json.length, 12);
  const bh = Buffer.alloc(28); bh.write('b3dm', 0, 'latin1'); bh.writeUInt32LE(1, 4);
  const b3dm = Buffer.concat([bh, gh, json, body]); b3dm.writeUInt32LE(b3dm.length, 8);
  const asked = [];
  const fetcher = async (u) => { asked.push(u); return /missing/.test(u) ? new Response('', { status: 404 }) : new Response(Buffer.from('JPEG'), { headers: { 'content-type': 'image/jpeg' } }); };
  const out = await inlineGltf1Resources(b3dm, 'https://h.example/ds/tiles/x.b3dm', fetcher);
  assert.equal(out.readUInt32LE(8), out.length);
  const glb = out.subarray(28);
  assert.equal(glb.readUInt32LE(8), glb.length);
  const j = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  assert.equal(j.images.a.uri, `data:image/jpeg;base64,${Buffer.from('JPEG').toString('base64')}`);
  assert.equal(j.images.b.uri, j.images.a.uri);
  assert.match(j.images.gone.uri, /^data:image\/png;base64,/);              // a missing texture: a grey pixel, not a 500
  assert.deepEqual(glb.subarray(20 + glb.readUInt32LE(12)), body);        // the binary body is left as it was
  assert.ok(asked.includes('https://h.example/ds/images/t/a.jpg'));
  // a glTF 2.0, or nothing external: unchanged
  const plain = Buffer.from(b3dm); plain.writeUInt32LE(2, 32);
  assert.equal(await inlineGltf1Resources(plain, 'https://h.example/x.b3dm', fetcher), plain);
});

test('glTF 1.0 with UVs packed in one float (Macao): decoded to VEC2 floats with the material centre/extent', async () => {
  const { unpackAttributes } = await import('./gltf1-inline.js');
  const vs = 'attribute float a_texcoord0;\nuniform vec4 u_v4TCen_Ext;\nconst float fHALF_SCALAR = 4096.0;\nvoid main(){ v_texcoord0 = DecodeTexCoord(a_texcoord0, u_v4TCen_Ext); }';
  const body = Buffer.alloc(8);
  body.writeFloatLE(2048 + 0.5, 0);                // x 0.5, y 0.5 → the centre
  body.writeFloatLE(4096 * 0.75 + 0.25, 4);        // x 0.75, y 0.25
  const json = {
    buffers: { binary_glTF: { byteLength: 8 } },
    bufferViews: { v: { buffer: 'binary_glTF', byteOffset: 0, byteLength: 8 } },
    accessors: { t: { bufferView: 'v', byteOffset: 0, byteStride: 4, componentType: 5126, count: 2, type: 'SCALAR' } },
    shaders: { vs: { type: 35633, uri: `data:text/plain;base64,${Buffer.from(vs).toString('base64')}` } },
    programs: { p: { vertexShader: 'vs' } },
    techniques: { k: { program: 'p', attributes: { a_texcoord0: 'tc' }, parameters: { tc: { semantic: 'TEXCOORD_0', type: 5126 }, ce: { type: 35666 } }, uniforms: { u_v4TCen_Ext: 'ce' } } },
    materials: { m: { technique: 'k', values: { ce: [0.5, 0.5, 0.5, 0.5] } } },
    meshes: { a: { primitives: [{ attributes: { TEXCOORD_0: 't' }, material: 'm' }] } },
  };
  const out = unpackAttributes(json, body);
  const acc = json.accessors[json.meshes.a.primitives[0].attributes.TEXCOORD_0];
  assert.equal(acc.type, 'VEC2');
  const view = json.bufferViews[acc.bufferView];
  const uv = [0, 1, 2, 3].map((i) => +out.readFloatLE(view.byteOffset + i * 4).toFixed(4));
  assert.deepEqual(uv, [0.5, 0.5, 0.75, 0.25]);
  assert.equal(json.buffers.binary_glTF.byteLength, out.length);
  // no decoder in the shader: left alone
  assert.equal(unpackAttributes({ ...json, shaders: { vs: { uri: 'data:,void main(){}' } } }, body), null);
});

test('glTF 1.0 primitive with a textured material but no UVs (Macao): it gets the material without its texture', async () => {
  const { dropTexturesWithoutUvs } = await import('./gltf1-inline.js');
  const json = {
    textures: { t: {} }, techniques: { k: { attributes: { a_normal: 'n' } } },
    materials: { m: { technique: 'k', values: { diffuse: 't', diffusecolor: [1, 1, 1, 1] } } },
    meshes: { a: { primitives: [{ attributes: { POSITION: 'p', NORMAL: 'n' }, material: 'm' }, { attributes: { POSITION: 'p', TEXCOORD_0: 'u' }, material: 'm' }] } },
  };
  assert.equal(dropTexturesWithoutUvs(json), true);
  const [noUv, withUv] = json.meshes.a.primitives;
  assert.deepEqual(json.materials[noUv.material].values, { diffusecolor: [1, 1, 1, 1] });
  assert.equal(withUv.material, 'm');                                   // the textured primitive keeps its material
  assert.equal(json.materials.m.values.diffuse, 't');
  assert.equal(dropTexturesWithoutUvs({ meshes: {} }), false);
});

test('GE cap (Macao 1e6 m on 21 km, Skyline 1e30): every tile above 16 × min(dataset radius, its own) is brought down', () => {
  const sph = (r) => ({ sphere: [0, 0, 6378137, r] });
  const ts = { asset: { version: '1.0' }, geometricError: 1e30, root: { boundingVolume: sph(20000), geometricError: 1e30, refine: 'REPLACE', children: [
    { boundingVolume: sph(2000), geometricError: 9.2e5, content: { uri: 'a.b3dm' }, children: [{ boundingVolume: sph(100), geometricError: 3.5, content: { uri: 'b.b3dm' } }] },
  ] } };
  const { tileset, repairs } = repairTileset(ts, { capRadius: 'root' });
  assert.equal(tileset.root.geometricError, 16 * 20000);
  assert.equal(tileset.root.children[0].geometricError, 16 * 2000);          // its own radius: the levels stay apart
  assert.equal(tileset.root.children[0].children[0].geometricError, 3.5);    // a sane GE is left alone
  assert.equal(tileset.geometricError, 16 * 20000);
  assert.ok(repairs.some((r) => r.code === 'ge-cap' && r.path === 'root/children/0'));
  assert.equal(isBlocking({ code: 'ge-cap' }), false);
  // the dataset's radius from the bake (`r`) wins over a nested root's own, larger one
  assert.equal(repairTileset(ts, { capRadius: 5000 }).tileset.root.geometricError, 16 * 5000);
  // no cap asked: as before
  assert.equal(repairTileset(ts).tileset.root.children[0].geometricError, 9.2e5);
});

test('empty tiles with a GE far below their size (Brisbane: GE 2 m over 2.4 km leaves) are raised to radius / 8', () => {
  const sph = (r) => ({ sphere: [0, 0, 6378137, r] });
  const leaf = (r) => ({ boundingVolume: sph(r), geometricError: 0, content: { uri: 'x.b3dm' } });
  const ts = { asset: { version: '1.0' }, geometricError: 4, root: { boundingVolume: sph(8000), geometricError: 4, refine: 'REPLACE', children: [
    { boundingVolume: sph(3000), geometricError: 2, children: [leaf(1500), leaf(1500)] },
  ] } };
  assert.ok(checkTileset(ts).some((i) => i.code === 'ge-empty-small' && isBlocking(i)));
  const { tileset, unrepaired } = repairTileset(ts);
  assert.equal(tileset.root.children[0].geometricError, 3000 / 8);
  assert.equal(tileset.root.geometricError, 8000 / 8);
  assert.equal(unrepaired.length, 0);
  // a tile WITH content keeps its small GE (it draws something meanwhile)
  const withContent = structuredClone(ts); withContent.root.children[0].content = { uri: 'p.b3dm' };
  assert.equal(repairTileset(withContent).tileset.root.children[0].geometricError, 2);
  // a sparse octree's empty octant under a drawn parent (a COPC under /stream: GE halving level by level) is sound
  const sparse = structuredClone(ts); sparse.root.content = { uri: 'root.pnts' };
  assert.ok(!checkTileset(sparse).some((i) => i.code === 'ge-empty-small'));
  assert.equal(repairTileset(sparse).tileset.root.children[0].geometricError, 2);
});
