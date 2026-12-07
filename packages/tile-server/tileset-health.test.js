// tileset-health.js: one test per defect that stops a renderer from loading finer tiles (see the module's header for
// why each one blocks), checked by checkTileset and fixed (or refused) by repairTileset. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTileset, repairTileset, volumeSphere, MAX_RADIUS } from './tileset-health.js';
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

test('replace-empty-root: REPLACE, no content and a huge GE is flagged and the GE repaired', () => {
  const t = ts(tile(sphere(300), 1e12, [tile(sphere(150), 10, undefined, { content: { uri: 'a.glb' } })], { refine: 'REPLACE' }));
  assert.ok(codes(t).includes('replace-empty-root'));
  assert.ok(repairTileset(t).tileset.root.geometricError <= 300 * 16);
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
});

test('mosaic: a dataset whose bake found defects is handed out through the repairing proxy', () => {
  const o = 'http://h';
  const src = 'https://x.example/t/tileset.json';
  assert.equal(__test.childUrlFor({ format: '3dtiles', url: src, bounds: { sphere: [1, 2, 3, 4] } }, o), src);
  assert.equal(__test.childUrlFor({ format: '3dtiles', url: src, bounds: { sphere: [1, 2, 3, 4], repair: ['ge-huge'] } }, o), `${o}/proxy/tileset.json?url=${encodeURIComponent(src)}`);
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
  assert.equal(out.root.children[0].children[0].content.uri, '/proxy?url=' + encodeURIComponent('https://src.example/t/a.glb'));
});
