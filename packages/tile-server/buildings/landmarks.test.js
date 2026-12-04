// buildings/landmarks.test.js — landmark models in place of footprints (`&landmarks=`): reading a model, which
// footprints it replaces, where it stands, and the route with Open Landmarks stubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glbTriangles, replacedBy, landmarksFor, forgetLandmarks, tileXY, OPEN_LANDMARKS } from './landmarks.js';
import { buildTileMesh, tileFrame } from './mesh.js';
import { buildFragment } from './tileset.js';
import { tileLon, tileLat } from './grid.js';
import { handleBuildings } from '../buildings-live.js';
import { encodeTile, parseGlb } from './test-helpers.js';

/** A GLB of one triangle (model frame: X east, Y up, Z south), one material, under a node moved by `translation`. */
function modelGlb({ translation = [0, 0, 0], color = [1, 0.5, 0, 1] } = {}) {
  const pos = new Float32Array([0, 0, 0, 10, 0, 0, 0, 20, -5]), nrm = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), idx = new Uint16Array([0, 1, 2, 0]);
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(nrm.buffer), Buffer.from(idx.buffer)]);
  const gltf = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, translation }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: color } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 36 }, { buffer: 0, byteOffset: 72, byteLength: 6 }],
    buffers: [{ byteLength: bin.length }],
  };
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return new Uint8Array(Buffer.concat([head, jh, json, bh, bin]));
}

const Z = 14, X = 8298, Y = 5634;
/** [lon, lat] of a point given in tile units of Z/X/Y. */
const lonLat = (px, py, extent = 4096) => [tileLon(X + px / extent, Z), tileLat(Y + py / extent, Z)];
const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const feature = (ring, props = {}) => ({ props: { height: 10, ...props }, part: false, mode: 'whole', polygons: [[ring]] });

test('landmarks: a GLB is read with its node transforms and its material colour', () => {
  const [part] = glbTriangles(modelGlb({ translation: [100, 0, 0] }));
  assert.deepEqual([...part.positions], [100, 0, 0, 110, 0, 0, 100, 20, -5]);
  assert.deepEqual([...part.indices], [0, 1, 2]);
  assert.deepEqual(part.color, [255, 128, 0]);
  assert.throws(() => glbTriangles(new Uint8Array(40)), /not a GLB/);
});

test('landmarks: a footprint whose middle lies in a model\'s outline is replaced, its neighbour is not', () => {
  const outline = sq(1000, 1000, 400).map(([px, py]) => lonLat(px, py));
  const { replaced, outlines } = replacedBy([{ outline }], Z, X, Y, 4096);
  assert.ok(Math.abs(outlines[0][0][0] - 1000) < 1e-6 && Math.abs(outlines[0][2][1] - 1400) < 1e-6, 'the outline, in tile units');
  assert.equal(replaced(feature(sq(1100, 1100, 100))), true);
  assert.equal(replaced(feature(sq(1350, 1350, 300))), false, 'it overlaps, but its middle is outside');
  assert.equal(replacedBy([{ outline: null }], Z, X, Y, 4096).replaced(feature(sq(0, 0, 10))), false);
});

test('landmarks: the model stands at its anchor, east to east and up to up, as one feature of the table', () => {
  const anchor = lonLat(1200, 1200), outline = sq(1000, 1000, 400).map(([px, py]) => lonLat(px, py));
  const footprints = { extent: 4096, features: [feature(sq(1100, 1100, 100), { id: 'under' }), feature(sq(3000, 3000, 100), { id: 'kept' })] };
  const model = { id: 'tower', name: 'The Tower', anchor, outline, license: 'CC-BY-4.0', glb: modelGlb() };
  const mesh = buildTileMesh(footprints, { z: Z, x: X, y: Y, landmarks: [model] });
  assert.deepEqual(mesh.table.id, ['kept', 'open-landmarks:tower']);
  assert.deepEqual([mesh.table.class[1], mesh.table.roof[1], mesh.table.height_source[1], mesh.table.name[1]], ['landmark', 'model', 'model', 'The Tower']);
  assert.equal(mesh.table.height[1], 20);
  assert.deepEqual(mesh.landmarks, [{ id: 'tower', license: 'CC-BY-4.0' }]);
  assert.equal(mesh.roofs.model, 1);
  // its three vertices are the last ones: (0,0,0), 10 m east, and 20 m up and 5 m north (model −Z)
  const [e, n] = tileFrame(Z, X, Y).toEN(1200, 1200, 4096), p = mesh.positions, at = p.length - 9;
  const near = (a, b, tol = 0.02) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);
  near(p[at], e); near(p[at + 2], -n); near(p[at + 1], 0, 0.2);
  near(p[at + 3] - p[at], 10); near(p[at + 5], p[at + 2]);
  near(p[at + 7] - p[at + 1], 20); near(p[at + 8] - p[at + 2], -5);
  assert.deepEqual([...mesh.colors.subarray(mesh.colors.length - 4)], [255, 128, 0, 255]);
  assert.deepEqual([...mesh.featureIds.subarray(mesh.featureIds.length - 3)], [1, 1, 1]);
  // a neighbour tile gets the model without its file: the footprint goes, nothing is drawn for it
  const next = buildTileMesh(footprints, { z: Z, x: X, y: Y, landmarks: [{ ...model, glb: null }] });
  assert.deepEqual(next.table.id, ['kept']);
  assert.deepEqual(next.landmarks, []);
  // a file that cannot be read leaves the tile without the model, not without its buildings
  const broken = buildTileMesh(footprints, { z: Z, x: X, y: Y, landmarks: [{ ...model, glb: new Uint8Array(64) }] });
  assert.deepEqual(broken.table.id, ['kept']);
});

/** Open Landmarks, stubbed: one model whose anchor is in Z/X/Y. Returns the URLs asked for. */
function stubOpenLandmarks(t, { down = false } = {}) {
  const review = { id: 'shed', name: 'The Shed', anchor: lonLat(3050, 3050), approved: false, artisticLicense: 'CC-BY-4.0', lods: { detail: { url: '/models/shed/cc/detail.glb' } },
    replacementFootprint: { type: 'Polygon', coordinates: [sq(3000, 3000, 100).map(([px, py]) => lonLat(px, py))] } };
  const real = globalThis.fetch, calls = [];
  const [cx, cy] = [X >> 2, Y >> 2];
  const entry = { id: 'tower', name: 'The Tower', anchor: lonLat(1200, 1200), artisticLicense: 'CC-BY-SA-3.0', osm: { type: 'way', id: 7 },
    lods: { low: { url: '/models/tower/aa/low.glb' }, detail: { url: '/models/tower/bb/detail.glb' } },
    replacementFootprint: { type: 'Polygon', coordinates: [sq(1000, 1000, 400).map(([px, py]) => lonLat(px, py))] } };
  globalThis.fetch = async (url) => {
    const u = String(url); calls.push(u);
    if (u.startsWith('https://tiles.example.org/')) return new Response(encodeTile({ building: [{ props: { id: 'under' }, rings: [sq(1100, 1100, 100)] }, { props: { id: 'kept' }, rings: [sq(3000, 3000, 100)] }] }));
    if (down) return new Response('down', { status: 503 });
    if (u === `${OPEN_LANDMARKS}/api/v1/latest.json`) return new Response(JSON.stringify({ release: 'r1', catalogue: '/api/v1/releases/r1/catalogue.json' }));
    if (u === `${OPEN_LANDMARKS}/api/v1/preview.json`) return new Response(JSON.stringify({ release: 'p1', catalogue: '/api/v1/releases/p1/catalogue.json' }));
    const rel = /releases\/(r1|p1)\//.exec(u)?.[1];
    if (u.endsWith('/catalogue.json')) return new Response(JSON.stringify({ release: rel, index: { zoom: 12, template: `/api/v1/releases/${rel}/index/12/{x}/{y}.json`, occupied: [`${cx}/${cy}`] } }));
    if (u.endsWith(`/index/12/${cx}/${cy}.json`)) return new Response(JSON.stringify({ assets: rel === 'p1' ? [{ ...entry, approved: true }, review] : [{ ...entry, approved: true }] }));
    if (u.endsWith('.glb')) return new Response(modelGlb());
    return new Response('', { status: 404 });
  };
  forgetLandmarks();
  t.after(() => { globalThis.fetch = real; forgetLandmarks(); });
  return calls;
}

async function get(pathAndQuery) {
  const chunks = [];
  const res = { headersSent: false, status: 0, head: {}, writeHead(s, h) { this.status = s; this.head = h; this.headersSent = true; }, end(b) { if (b) chunks.push(Buffer.from(b)); } };
  assert.equal(await handleBuildings({ headers: {} }, res, new URL(pathAndQuery, 'http://localhost')), true);
  return { status: res.status, headers: res.head, body: Buffer.concat(chunks) };
}

test('landmarks: only the tile that holds the anchor reads the model; a cell without models asks for nothing more', async (t) => {
  const calls = stubOpenLandmarks(t);
  const own = await landmarksFor(Z, X, Y, { lod: 'low' });
  assert.equal(own.length, 1);
  assert.deepEqual([own[0].id, own[0].osm, own[0].license, own[0].glb.byteLength > 100], ['tower', 'way/7', 'CC-BY-SA-3.0', true]);
  assert.ok(calls.some((u) => u.endsWith('/models/tower/aa/low.glb')), 'the light model was asked for');
  assert.deepEqual(await landmarksFor(Z, X + 2, Y, { lod: 'low' }), [], 'same cell, but the outline does not reach that tile');
  const before = calls.length;
  assert.deepEqual(await landmarksFor(Z, X + 40, Y), []);
  assert.equal(calls.length, before, 'a cell that is not occupied costs no request');
  const [ax, ay] = tileXY(...own[0].anchor, Z);
  assert.deepEqual([Math.floor(ax), Math.floor(ay)], [X, Y]);
});

test('landmarks: the route draws the model, credits it, and keeps nothing for good', async (t) => {
  stubOpenLandmarks(t);
  const q = `source=${encodeURIComponent('https://tiles.example.org/lm/{z}/{x}/{y}.pbf')}&bbox=2.3,48.8,2.4,48.9&terrain=none&layer=building`;
  const plain = parseGlb(new Uint8Array((await get(`/buildings/${Z}/${X}/${Y}.glb?${q}`)).body));
  assert.equal(plain.json.asset.extras.landmarks, undefined);
  const r = await get(`/buildings/${Z}/${X}/${Y}.glb?${q}&landmarks=1`);
  assert.equal(r.status, 200);
  assert.equal(r.headers['Cache-Control'], 'public, max-age=3600');
  const { json } = parseGlb(new Uint8Array(r.body));
  assert.deepEqual(json.asset.extras.landmarks, ['tower']);
  assert.match(json.asset.copyright, /landmark models © Open Landmarks contributors \(CC-BY-SA-3\.0\)$/);
  assert.equal(json.extensions.EXT_structural_metadata.propertyTables[0].count, 2, 'the building kept, and the model');
  const root = JSON.parse((await get(`/buildings/tileset.json?${q}&landmarks=1&landmarks_lod=low`)).body.toString());
  assert.ok(JSON.stringify(root).includes('&landmarks=1&landmarks_lod=low'), 'every URI below carries it');
  assert.equal((await get(`/buildings/tileset.json?${q}&landmarks=yes`)).status, 400);
  assert.equal((await get(`/buildings/tileset.json?${q}&landmarks=low`)).status, 400, 'the light version is landmarks_lod now');
  // with those in review: the second model replaces the building kept above
  const all = parseGlb(new Uint8Array((await get(`/buildings/${Z}/${X}/${Y}.glb?${q}&landmarks=all`)).body));
  assert.deepEqual(all.json.asset.extras.landmarks, ['tower', 'shed']);
  assert.equal(all.json.extensions.EXT_structural_metadata.propertyTables[0].count, 2, 'two models, no building left');
});

test('landmarks: when Open Landmarks does not answer, the tile is built without and asked for again soon', async (t) => {
  stubOpenLandmarks(t, { down: true });
  const warn = console.warn; console.warn = () => {}; t.after(() => { console.warn = warn; });
  const q = `source=${encodeURIComponent('https://tiles.example.org/down/{z}/{x}/{y}.pbf')}&bbox=2.3,48.8,2.4,48.9&terrain=none&layer=building&landmarks=1`;
  const r = await get(`/buildings/${Z}/${X}/${Y}.glb?${q}`);
  assert.equal(r.status, 200);
  assert.equal(r.headers['Cache-Control'], 'public, max-age=60');
  const { json } = parseGlb(new Uint8Array(r.body));
  assert.equal(json.extensions.EXT_structural_metadata.propertyTables[0].count, 2, 'both buildings, extruded');
});

test('tree: a tile that points to a paging file says it is a cell of the tree, a tile with a GLB does not', async () => {
  const ts = await buildFragment({ z: 0, x: 0, y: 0, query: '?release=r', flat: true, has: async (z, x, y) => x === 0 && y === 0, hasContent: async () => true });
  const cut = ts.root.children[0].children[0];
  assert.match(cut.content.uri, /^2\/0\/0\.json/);
  assert.deepEqual(cut.extras, { cell: { scheme: 'webmercator', key: '2/0/0', level: 2 } });
  assert.equal(ts.root.extras, undefined);
  const low = await buildFragment({ z: 11, x: 0, y: 0, query: '', flat: true, has: async (z, x, y) => x === 0 && y === 0, hasContent: async () => true });
  const withGlb = low.root.children[0];
  assert.match(withGlb.content.uri, /12\/0\/0\.glb$/);
  assert.equal(withGlb.extras, undefined);
});
