import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { llhToEcef, writeZip, pngOf, buildSubtreeBuffer, compressGlb, mat4Invert, mat4Multiply, meshParts, coarseMesh, coarseGlb, decodeImage } from '3dtiles-convert-core';
import { mergeTilesets, mergeTilesetsCoarse, mergeCli, volumePoints, coarseError, METRES_PER_ERROR, COARSE_TRIANGLES, COARSE_TEXTURE, MERGE_USAGE } from './merge.js';
import { coarseLevel, DEEPEST } from './merge-coarse.js';

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
/** East-north-up at a place in Venice, as a root transform. */
const placed = (() => {
  const lon = 12.34, lat = 45.434, lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
  return [-Math.sin(lo), Math.cos(lo), 0, 0, -Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la), 0,
    Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la), 0, ...llhToEcef(lon, lat, 50), 1];
})();
const put = (dir, name, [x, y, z], half, { transform = placed, ge = 5 } = {}) => {
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  fs.writeFileSync(path.join(dir, name, 'tileset.json'), JSON.stringify({ asset: { version: '1.0' }, geometricError: ge, root: { ...(transform ? { transform } : {}), geometricError: ge, boundingVolume: { box: [x, y, z, half, 0, 0, 0, half, 0, 0, 0, half] }, content: { uri: 'r.b3dm' } } }));
};
const tiles = (t, up = [], out = []) => { out.push([t, up]); (t.children ?? []).forEach((c) => tiles(c, [...up, t], out)); return out; };
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const inside = (box, p) => [0, 1, 2].every((a) => { const h = box.slice(3 + 3 * a, 6 + 3 * a), n = Math.hypot(...h); return Math.abs(h.reduce((s, v, i) => s + v / n * (p[i] - box[i]), 0)) <= n + 1e-3; });

/** Every parent encloses its children, errors never grow on the way down, each chunk is there once. */
function check(r, count) {
  const all = tiles(r.tileset.root), held = all.filter(([t]) => t.content), leaves = held.filter(([t]) => !t.children);   // a group may hold a mesh of its own
  assert.equal(leaves.length, count);
  assert.equal(new Set(leaves.map(([t]) => t.content.uri)).size, count);
  for (const [t, up] of all) for (const p of up) {
    assert.ok(p.geometricError >= t.geometricError);
    for (const c of volumePoints(t.boundingVolume, t.transform ?? IDENT)) assert.ok(inside(p.boundingVolume.box, c), 'a child pokes out of its parent');
  }
  for (const [t] of held) assert.ok(fs.existsSync(path.join(path.dirname(r.out), decodeURIComponent(t.content.uri))), t.content.uri);
}

test('a 16 × 16 grid of parts becomes a quadtree of neighbours', (t) => {
  const d = tmp(t);
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) put(d, `parts/part ${x}_${y}`, [x * 50, y * 50, 10], 25);
  const r = mergeTilesets({ inputs: [path.join(d, 'parts')], out: path.join(d, 'tileset.json'), maxChildren: 4 });
  check(r, 256);
  assert.equal(r.depth, 4);
  assert.equal(r.groups, 1 + 4 + 16 + 64);
  assert.equal(r.onGlobe, true);
  assert.ok(r.grid.regular);
  assert.deepEqual(r.grid.axes.map((a) => a.count), [16, 16, 1]);
  assert.ok(Math.abs(r.grid.axes[0].step - 50) < 0.1);
  for (const [g] of tiles(r.tileset.root)) if (g.children?.every((c) => c.content)) {          // the four of a group touch
    const xy = g.children.map((c) => c.extras.name.split(' ')[1].split('_').map(Number));
    assert.ok(Math.max(...xy.map((p) => p[0])) - Math.min(...xy.map((p) => p[0])) === 1 && Math.max(...xy.map((p) => p[1])) - Math.min(...xy.map((p) => p[1])) === 1);
  }
});

test('parts stacked in height are split in height too', (t) => {
  const d = tmp(t);
  for (let i = 0; i < 64; i++) put(d, `p${i}`, [(i & 3) * 10, ((i >> 2) & 3) * 10, (i >> 4) * 10], 5, { transform: null });
  const r = mergeTilesets({ inputs: [d], out: path.join(d, 'all', 'tileset.json') });
  check(r, 64);
  assert.equal(r.onGlobe, false);
  assert.equal(r.tileset.root.children.length, 8);
});

test('--max-children is the most children of any group, whatever the number', (t) => {
  const d = tmp(t);
  for (let i = 0; i < 64; i++) put(d, `cube/p${i}`, [(i & 3) * 10, ((i >> 2) & 3) * 10, (i >> 4) * 10], 5, { transform: null });
  for (const [max, top] of [[2, 2], [3, 2], [4, 4], [5, 4], [7, 4], [8, 8], [27, 8]]) {
    const r = mergeTilesets({ inputs: [path.join(d, 'cube')], out: path.join(d, `all${max}`, 'tileset.json'), maxChildren: max });
    check(r, 64);
    assert.equal(r.tileset.root.children.length, top, `max-children ${max}`);
    for (const [g] of tiles(r.tileset.root)) assert.ok((g.children?.length ?? 0) <= max, `a group of ${g.children?.length} with max-children ${max}`);
  }
  // a flat grid with 4: the height is not cut before the two long axes, and a long site still gets four a level
  for (let x = 0; x < 16; x++) put(d, `street/p${x}`, [x * 50, 0, 0], 25);
  for (const max of [2, 3, 4]) {
    const r = mergeTilesets({ inputs: [path.join(d, 'street')], out: path.join(d, `street${max}.json`), maxChildren: max });
    check(r, 16);
    assert.equal(r.tileset.root.children.length, max === 4 ? 4 : 2);
    for (const [g] of tiles(r.tileset.root)) assert.ok((g.children?.length ?? 0) <= max);
  }
});

test('parts of any size and place are grouped, and said not to be a grid', (t) => {
  const d = tmp(t);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) put(d, `p${i}`, [rnd() * 900, rnd() * 300, rnd() * 40], 5 + rnd() * 40);
  const r = mergeTilesets({ inputs: [d], out: path.join(d, 'tileset.json') });
  check(r, 90);
  assert.equal(r.grid.regular, false);
  for (const [g] of tiles(r.tileset.root)) assert.ok((g.children?.length ?? 0) <= 8);
});

test('parts in the very same place end in one group', (t) => {
  const d = tmp(t);
  for (let i = 0; i < 12; i++) put(d, `p${i}`, [0, 0, 0], 5);
  check(mergeTilesets({ inputs: [d], out: path.join(d, 'tileset.json') }), 12);
});

test('a recipe: flyover, focus areas, an interior that waits for the camera', (t) => {
  const d = tmp(t);
  put(d, 'flyover', [0, 0, 20], 800, { ge: 200 }); put(d, 'ducale/outside', [100, 0, 15], 40); put(d, 'ducale/inside', [100, 0, 10], 30, { ge: 20 }); put(d, 'campanile', [60, 20, 50], 50);
  const recipe = { name: 'Venezia', children: [{ tileset: 'flyover/tileset.json' }, { name: 'Palazzo Ducale', children: [{ tileset: 'ducale/outside/tileset.json', up: 1.5 }, { tileset: 'ducale/inside/tileset.json', from: 120 }] }, { tileset: 'campanile/tileset.json' }] };
  const r = mergeTilesets({ recipe, base: d, out: path.join(d, 'tileset.json') });
  check(r, 4);
  const all = tiles(r.tileset.root), by = (n) => all.find(([x]) => x.content?.uri.includes(n));
  const [inside_, up] = by('inside'), gate = up.at(-1);
  assert.ok(!gate.content && Math.abs(gate.geometricError * METRES_PER_ERROR - 120) < 1e-6);
  assert.ok(inside_.geometricError <= gate.geometricError);
  assert.equal(up.at(-2).extras.name, 'Palazzo Ducale');
  const out = by('outside')[0].transform.slice(12, 15);
  assert.ok(Math.abs(Math.hypot(...out) - 1.5) < 1e-9);
});

test('"from" opens every group of a folder at one distance, and a nested one keeps its own', (t) => {
  const d = tmp(t);
  for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) put(d, `parts/p${x}_${y}`, [x * 50, y * 50, 10], 25);
  put(d, 'inside', [0, 0, 10], 10, { ge: 20 });
  const a = mergeTilesets({ inputs: [path.join(d, 'parts')], out: path.join(d, 'a.json'), loadFrom: 9000 });
  check(a, 64);
  for (const [g] of tiles(a.tileset.root)) if (g.children) assert.ok(Math.abs(g.geometricError * METRES_PER_ERROR - 9000) < 1e-6);
  const b = mergeTilesets({ recipe: { from: 9000, children: [{ chunks: 'parts' }, { tileset: 'inside/tileset.json', from: 80 }] }, base: d, out: path.join(d, 'b.json') });
  check(b, 65);
  const gate = tiles(b.tileset.root).find(([x]) => x.content?.uri.startsWith('inside'))[1].at(-1);
  assert.ok(Math.abs(gate.geometricError * METRES_PER_ERROR - 80) < 1e-6);
});

test('a long, narrow site gets four groups a level, not two', (t) => {
  const d = tmp(t);
  for (let i = 0; i < 64; i++) put(d, `p${i}`, [i * 30, 0, 10], 15);
  const r = mergeTilesets({ inputs: [d], out: path.join(d, 'tileset.json'), maxChildren: 4 });
  check(r, 64);
  assert.equal(r.depth, 3);
  assert.equal(r.groups, 1 + 4 + 16);
});

test('.3tz parts are unpacked beside their archive, once, and never outside it', async (t) => {
  const d = tmp(t), said = [], log = console.log;
  console.log = (m) => said.push(m); t.after(() => { console.log = log; });
  for (let i = 0; i < 3; i++) {
    put(d, `src/p${i}`, [i * 50, 0, 0], 25);
    fs.writeFileSync(path.join(d, `part_${i}.3tz`), writeZip({ 'tileset.json': fs.readFileSync(path.join(d, `src/p${i}/tileset.json`)), 'tiles/r.b3dm': Buffer.from('x') }, { store: true }));
  }
  fs.rmSync(path.join(d, 'src'), { recursive: true });
  const out = path.join(d, 'tileset.json');
  await assert.rejects(mergeCli([d, out]), /no tileset\.json/);
  assert.ok(said.some((m) => /3 \.3tz archives are not read/.test(m)));
  check(await mergeCli([d, out, '--unpack']), 3);
  assert.equal(fs.readFileSync(path.join(d, 'part_1/tiles/r.b3dm'), 'utf8'), 'x');
  said.length = 0;
  check(await mergeCli([d, out, '--unpack', '--overwrite']), 3);
  assert.ok(!said.some((m) => /unpacked/.test(m)));
  fs.writeFileSync(path.join(d, 'bad.3tz'), writeZip({ 'tileset.json': Buffer.from('{}'), '../out.txt': Buffer.from('x') }, { store: true }));
  await assert.rejects(mergeCli([d, out, '--unpack', '--overwrite']), /points outside/);
  assert.ok(!fs.existsSync(path.join(d, 'out.txt')) && !fs.existsSync(path.join(d, 'bad', 'tileset.json')));
});

test('what cannot be merged is said', async (t) => {
  const d = tmp(t), out = path.join(d, 'tileset.json');
  put(d, 'globe', [0, 0, 0], 5); put(d, 'local', [0, 0, 0], 5, { transform: null });
  assert.throws(() => mergeTilesets({ inputs: [d], out }), /on the globe and some are not/);
  assert.throws(() => mergeTilesets({ recipe: { children: [{ tilset: 'x' }] }, out }), /unknown key "tilset"/);
  assert.throws(() => mergeTilesets({ recipe: { children: [{ tileset: 'globe/tileset.json' }, { tileset: 'globe/tileset.json' }] }, out }), /listed twice/);
  mergeTilesets({ inputs: [path.join(d, 'globe')], out });
  assert.throws(() => mergeTilesets({ inputs: [path.join(d, 'globe')], out }), /--overwrite/);
  check(mergeTilesets({ inputs: [path.join(d, 'globe')], out, overwrite: true }), 1);     // does not find its own output
  await assert.rejects(mergeCli([d]), /Usage/);
});

test('overlapping parts cut by vertex count are not called a grid', (t) => {
  const d = tmp(t);
  // 31 long parts that overlap by half, as RealityScan cuts them
  for (let i = 0; i < 31; i++) put(d, `p${i}`, [i * 3 + (i % 2) * 0.5, (i % 3) * 2, 5], 6, { transform: null });
  const r = mergeTilesets({ inputs: [d], out: path.join(d, 'all', 'tileset.json') });
  check(r, 31);
  assert.equal(r.grid.regular, false);
});

test('a folder whose tileset.json only points at its parts merges the parts', (t) => {
  const d = tmp(t);
  for (let i = 0; i < 6; i++) put(d, `export/part${i}`, [i * 50, 0, 10], 25);
  const ref = (i) => ({ boundingVolume: { box: [i * 50, 0, 10, 25, 0, 0, 0, 25, 0, 0, 0, 25] }, geometricError: 5, content: { uri: `part${i}/tileset.json` } });
  fs.writeFileSync(path.join(d, 'export', 'tileset.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: 100, root: { boundingVolume: { box: [125, 0, 10, 150, 0, 0, 0, 25, 0, 0, 0, 25] }, geometricError: 50, children: [0, 1, 2, 3, 4, 5].map(ref) } }));
  const r = mergeTilesets({ inputs: [path.join(d, 'export')], out: path.join(d, 'all', 'tileset.json') });
  check(r, 6);
  assert.match(r.notes[0], /only points at 6 other tilesets/);
});

test('a folder with a tileset of its own and other tilesets below it stops the merge', (t) => {
  const d = tmp(t);
  put(d, 'site', [0, 0, 10], 100);
  put(d, 'site/detail', [10, 0, 10], 5);
  assert.throws(() => mergeTilesets({ inputs: [path.join(d, 'site')], out: path.join(d, 'all', 'tileset.json') }), /tileset\.json of its own, and 1 other tilesets below it .*\(detail\)/);
  check(mergeTilesets({ inputs: [path.join(d, 'site', 'tileset.json')], out: path.join(d, 'all', 'tileset.json') }), 1);
  check(mergeTilesets({ inputs: [path.join(d, 'site', 'detail')], out: path.join(d, 'one', 'tileset.json') }), 1);
});

// ── --coarse: a mesh of its own for each group ─────────────────────────────────────────────────────────────────────
// 16 chunks of 100 m on a 4 × 4 grid over one smooth surface, textured by where they are: red grows eastwards, green
// northwards. Read back, a group's mesh must lie on that surface and wear those colours.
const SIDE = 100, surface = (x, y) => 6 * Math.sin(x / 40) * Math.cos(y / 55);
const colourAt = (x, y) => [Math.round(255 * x / 400), Math.round(255 * y / 400), 128];
/** A GLB of one textured primitive. Positions are z up as given, and written y up. */
function glbOf({ pos, uv, idx, png }) {
  const P = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) { P[i] = pos[i]; P[i + 1] = pos[i + 2]; P[i + 2] = -pos[i + 1]; }
  const min = [0, 1, 2].map((a) => Math.min(...P.filter((_, i) => i % 3 === a))), max = [0, 1, 2].map((a) => Math.max(...P.filter((_, i) => i % 3 === a)));
  const parts = [Buffer.from(P.buffer), Buffer.from(new Float32Array(uv).buffer), Buffer.from(new Uint32Array(idx).buffer), png], views = [];
  let at = 0;
  const bin = Buffer.concat(parts.map((b) => { const pad = (4 - (b.length % 4)) % 4; views.push({ buffer: 0, byteOffset: at, byteLength: b.length }); at += b.length + pad; return Buffer.concat([b, Buffer.alloc(pad)]); }));
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], extensionsUsed: ['KHR_materials_unlit'],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 }, extensions: { KHR_materials_unlit: {} } }],
    textures: [{ source: 0 }], images: [{ bufferView: 3, mimeType: 'image/png' }],
    accessors: [{ bufferView: 0, componentType: 5126, count: P.length / 3, type: 'VEC3', min, max }, { bufferView: 1, componentType: 5126, count: uv.length / 2, type: 'VEC2' }, { bufferView: 2, componentType: 5125, count: idx.length, type: 'SCALAR' }],
    bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + bin.length, 8);
  const chunk = (type, b) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.write(type, 4); return Buffer.concat([h, b]); };
  return Buffer.concat([head, chunk('JSON', j), chunk('BIN\0', bin)]);
}
/** The picture of a chunk whose corner is at (cx, cy): the colour of the place, pixel by pixel. */
function pictureOf(cx, cy, n = 64) {
  const rgba = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) rgba.set([...colourAt(cx + (i + 0.5) / n * SIDE, cy + (j + 0.5) / n * SIDE), 255], (j * n + i) * 4);
  return pngOf(n, n, rgba);
}
/** A square of the surface, n × n quads, textured over its whole chunk. `o` is taken off the positions (a b3dm's RTC_CENTER). */
function patchOf(cx, cy, x0, y0, size, n, o = [0, 0, 0]) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + size * i / n, y = y0 + size * j / n;
    pos.push(x - o[0], y - o[1], surface(x, y) - o[2]); uv.push((x - cx) / SIDE, (y - cy) / SIDE);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
  return glbOf({ pos, uv, idx, png: pictureOf(cx, cy) });
}
function b3dmOf(glb, rtc) {
  let ft = Buffer.from(JSON.stringify({ BATCH_LENGTH: 0, RTC_CENTER: rtc })); ft = Buffer.concat([ft, Buffer.alloc((8 - ((28 + ft.length) % 8)) % 8, 0x20)]);
  const head = Buffer.alloc(28); head.write('b3dm'); head.writeUInt32LE(1, 4); head.writeUInt32LE(28 + ft.length + glb.length, 8); head.writeUInt32LE(ft.length, 12);
  return Buffer.concat([head, ft, glb]);
}
const boxOfSquare = (x0, y0, size) => ({ box: [x0 + size / 2, y0 + size / 2, 0, size / 2, 0, 0, 0, size / 2, 0, 0, 0, 10] });
const BAD = Buffer.from('a level that must not be read');
/**
 * One chunk, three levels: a root (error 4), four quarters (error 2), and below the first quarter four more whose
 * files are not GLBs at all: reading deeper than the coarse level fails.
 * kind: 'root' the root holds a mesh · 'children' it holds none, its quarters do · 'b3dm' a b3dm with an RTC_CENTER ·
 *       'draco' Draco-compressed · 'implicit' an implicit octree in a .3tz
 */
async function chunkOf(dir, name, cx, cy, kind = 'root') {
  const d = path.join(dir, name), files = {}, half = SIDE / 2;
  const quarter = (i) => [cx + (i & 1) * half, cy + (i >> 1) * half];
  if (kind === 'implicit') {
    files['content/0/0/0/0.glb'] = patchOf(cx, cy, cx, cy, SIDE, 8);
    for (let i = 0; i < 4; i++) files[`content/1/${i & 1}/${i >> 1}/0.glb`] = BAD;
    files['subtrees/0/0/0/0.subtree'] = buildSubtreeBuffer('0-0-0-0', new Set(['0-0-0-0', '1-0-0-0', '1-1-0-0', '1-0-1-0', '1-1-1-0']), 2);
    files['tileset.json'] = Buffer.from(JSON.stringify({ asset: { version: '1.1' }, geometricError: 8, root: { transform: placed, boundingVolume: boxOfSquare(cx, cy, SIDE), geometricError: 4, refine: 'REPLACE', content: { uri: 'content/{level}/{x}/{y}/{z}.glb' },
      implicitTiling: { subdivisionScheme: 'OCTREE', subtreeLevels: 2, availableLevels: 2, subtrees: { uri: 'subtrees/{level}/{x}/{y}/{z}.subtree' } } } }));
    fs.writeFileSync(`${d}.3tz`, writeZip(files, { store: true }));
    return;
  }
  const children = [0, 1, 2, 3].map((i) => ({ boundingVolume: boxOfSquare(...quarter(i), half), geometricError: 2, refine: 'REPLACE', content: { uri: `q${i}.glb` },
    ...(i ? {} : { children: [0, 1, 2, 3].map((k) => ({ boundingVolume: boxOfSquare(quarter(0)[0] + (k & 1) * half / 2, quarter(0)[1] + (k >> 1) * half / 2, half / 2), geometricError: 0, content: { uri: `deep${k}.glb` } })) }) }));
  for (let k = 0; k < 4; k++) files[`deep${k}.glb`] = BAD;
  for (let i = 0; i < 4; i++) files[`q${i}.glb`] = kind === 'children' ? patchOf(cx, cy, ...quarter(i), half, 6) : BAD;
  const root = { transform: placed, boundingVolume: boxOfSquare(cx, cy, SIDE), geometricError: 4, refine: 'REPLACE', children };
  if (kind === 'b3dm') { const rtc = [cx + half, cy + half, 0]; files['root.b3dm'] = b3dmOf(patchOf(cx, cy, cx, cy, SIDE, 8, rtc), rtc); root.content = { uri: 'root.b3dm' }; }
  else if (kind !== 'children') { files['root.glb'] = kind === 'draco' ? (await compressGlb(patchOf(cx, cy, cx, cy, SIDE, 8), { draco: true, meshopt: false })).glb : patchOf(cx, cy, cx, cy, SIDE, 8); root.content = { uri: 'root.glb' }; }
  files['tileset.json'] = Buffer.from(JSON.stringify({ asset: { version: '1.0' }, geometricError: 8, root }));
  fs.mkdirSync(d, { recursive: true });
  for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(d, n), b);
}
const KINDS = { '1_1': 'children', '3_0': 'b3dm', '2_2': 'implicit', '0_3': 'draco' };
async function grid(dir) {
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) await chunkOf(dir, `part_${x}_${y}`, x * SIDE, y * SIDE, KINDS[`${x}_${y}`]);
}
/** Distance from a point to a tile's box. */
function distanceTo(box, p) {
  const d = [p[0] - box[0], p[1] - box[1], p[2] - box[2]];
  return Math.hypot(...[0, 1, 2].map((a) => { const h = box.slice(3 + 3 * a, 6 + 3 * a), n = Math.hypot(...h); return Math.max(Math.abs(h.reduce((s, v, i) => s + v / n * d[i], 0)) - n, 0); }));
}
/** What a viewer shows from `cam` (16 px of error on a 1080 px screen, 60° of view): the uris it loads. */
function shownFrom(tileset, cam) {
  const out = [];
  (function visit(t) {
    const uri = t.content?.uri;
    if (uri && /\.json$/.test(uri)) { out.push(uri); return; }                      // a tileset it points at is always entered
    const open = t.children?.length && t.geometricError * METRES_PER_ERROR > Math.max(distanceTo(t.boundingVolume.box, cam), 1e-6);
    if (uri && (!open || t.refine === 'ADD')) out.push(uri);
    if (open) t.children.forEach(visit);
  })(tileset.root);
  return out;
}
const camAt = (x, y, z) => [0, 1, 2].map((i) => placed[i] * x + placed[4 + i] * y + placed[8 + i] * z + placed[12 + i]);
/** A group's mesh as it lies in the chunks' own frame, with the colour its texture gives each vertex. */
async function meshIn(file) {
  const inv = mat4Invert(placed), yz = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  const { prims, draco } = await meshParts(fs.readFileSync(file), mat4Multiply(inv, yz));
  assert.equal(prims.length, 1);
  const p = prims[0], im = p.tex ? await decodeImage(p.tex.bytes, p.tex.mime) : null;
  const colour = (v) => { if (!im) return [...p.col.slice(v * 3, v * 3 + 3)]; const x = Math.min(im.width - 1, Math.floor(p.uv[v * 2] * im.width)), y = Math.min(im.height - 1, Math.floor(p.uv[v * 2 + 1] * im.height)); return [...im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 3)]; };
  return { ...p, draco, colour, triangles: p.idx.length / 3, vertices: p.pos.length / 3 };
}

test('--coarse gives every group of neighbours a mesh of its own, from the coarse level of its tilesets', async (t) => {
  const d = tmp(t), out = path.join(d, 'all', 'tileset.json'), said = [], log = console.log;
  await grid(path.join(d, 'parts'));
  console.log = (m) => said.push(m); t.after(() => { console.log = log; });
  const r = await mergeCli([path.join(d, 'parts'), out, '--unpack', '--coarse', '--max-children', '4', '--coarse-triangles', '300', '--coarse-texture', '128']);
  console.log = log;
  check(r, 16);
  const all = tiles(r.tileset.root), groups = all.filter(([g]) => g.children);
  assert.equal(groups.length, 5); assert.equal(r.coarse.length, 5);
  for (const [g, up] of groups) {
    assert.equal(g.refine, 'REPLACE');
    assert.match(g.content.uri, /^tileset-coarse\/0(-\d)*\.glb$/);
    assert.ok(!g.transform);
    for (const p of up) assert.ok(p.geometricError > g.geometricError, 'a group is no finer than the group above it');
    for (const c of g.children) assert.ok(c.geometricError <= g.geometricError);
  }
  // every chunk's own error is that of its coarse level (4 at a root, 2 at the quarters), never its size
  const root = r.tileset.root, low = groups.filter(([g]) => g !== root);
  for (const [g] of low) assert.ok(g.geometricError > 4 && g.geometricError < 20, `a group's error is ${g.geometricError}`);
  assert.ok(r.tileset.geometricError >= 2 * 280, 'the tileset as a whole still counts for its size');
  // the meshes: under the budget, on the surface, wearing the colours of the place, inside their tile's box
  const byId = Object.fromEntries(r.coarse.map((g) => [g.id, g]));
  for (const [g] of groups) {
    const file = path.join(d, 'all', g.content.uri), b = r.coarse.find((x) => x.file === file), m = await meshIn(file);
    assert.ok(m.triangles <= 300 * 1.25 && m.triangles > 100, `${m.triangles} triangles`);
    assert.equal(m.triangles, b.triangles);
    assert.equal(m.unlit, true);
    assert.ok(b.texture[0] <= 128 && b.texture[1] <= 128);
    // its error: its children's, and more by what the simplification moved and by how much smaller the picture got
    const below = Math.max(...g.children.map((c) => (c.children ? c.geometricError : KINDS[c.extras.name.slice(5)] === 'children' ? 2 : 4)));
    assert.ok(b.shrink < 1 && b.error > 0);
    // texture by texture: no more than the largest error over the worst loss, no less than the largest error
    assert.ok(b.scaled <= below / b.shrink + 1e-9 && b.scaled >= below, `${b.scaled} for ${below} below, shrink ${b.shrink}`);
    assert.ok(Math.abs(g.geometricError - Math.max(below * 1.001 + b.error, b.scaled)) < 1e-9, `${g.geometricError} for ${below} below`);
    let worst = 0, colour = 0;
    const toWorld = (v) => camAt(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]);
    for (let v = 0; v < m.vertices; v++) {
      const [x, y, z] = m.pos.slice(v * 3, v * 3 + 3);
      worst = Math.max(worst, Math.abs(z - surface(x, y)));
      const c = m.colour(v), want = colourAt(Math.min(399, Math.max(1, x)), Math.min(399, Math.max(1, y)));
      colour = Math.max(colour, Math.abs(c[0] - want[0]), Math.abs(c[1] - want[1]), Math.abs(c[2] - want[2]));
      if (v % 7 === 0) assert.ok(inside(g.boundingVolume.box, toWorld(v)), 'the mesh pokes out of its tile');
    }
    assert.ok(worst <= b.error + 0.3, `${worst.toFixed(2)} m off the surface, ${b.error.toFixed(2)} m declared`);
    assert.ok(colour <= 24, `a colour is ${colour} off`);
  }
  // Draco in, Draco out: the group that holds the Draco chunk, and the root above it
  assert.equal(byId['0'].compress, 'draco');
  assert.equal(r.coarse.filter((g) => g.compress === 'draco').length, 2);
  // the root's mesh is made of its four groups' meshes, not of the chunks again
  assert.equal(byId['0'].tilesets, 16); assert.ok(byId['0'].from <= 4 * 300 * 1.25);
  assert.ok(root.geometricError > Math.max(...low.map(([g]) => g.geometricError)));
  // from far, one file; nearer, the groups; over a chunk, that chunk, and the far groups still as one mesh each
  const far = shownFrom(r.tileset, camAt(200, 200, root.geometricError * METRES_PER_ERROR * 2));
  assert.deepEqual(far, [root.content.uri]);
  const mid = shownFrom(r.tileset, camAt(200, 200, root.geometricError * METRES_PER_ERROR * 0.9));
  assert.ok(mid.length === 4 && mid.every((u) => /\.glb$/.test(u)), mid.join(' '));
  const side = 0.85 * low[0][0].geometricError * METRES_PER_ERROR / Math.SQRT2;     // near enough for the corner group to open, not for the far one
  const near = shownFrom(r.tileset, camAt(-side, -side, 0));
  assert.ok(near.some((u) => /part_0_0\/tileset\.json$/.test(u)) && near.some((u) => /\.glb$/.test(u)) && near.filter((u) => /\.json$/.test(u)).length < 16, near.join(' '));
  assert.ok(said.some((m) => /5 groups have a mesh of their own/.test(m)), said.join('\n'));
  // nothing but the tileset and the meshes is written
  assert.deepEqual(fs.readdirSync(path.join(d, 'all')).sort(), ['tileset-coarse', 'tileset.json']);
  assert.equal(fs.readdirSync(path.join(d, 'all', 'tileset-coarse')).length, 5);
});

test('--coarse leaves alone what a recipe puts together and what waits for the camera', async (t) => {
  const d = tmp(t);
  for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) await chunkOf(path.join(d, 'parts'), `p${x}_${y}`, x * SIDE, y * SIDE);
  await chunkOf(d, 'inside', 100, 0);
  put(d, 'flyover', [200, 100, 20], 800, { ge: 200 });
  const recipe = { children: [{ tileset: 'flyover/tileset.json' }, { chunks: 'parts' }, { tileset: 'inside/tileset.json', from: 80 }] };
  const r = await mergeTilesetsCoarse({ recipe, base: d, out: path.join(d, 'a.json'), maxChildren: 4, coarseTriangles: 300, coarseTexture: 128 });
  check(r, 10);
  const all = tiles(r.tileset.root), root = r.tileset.root;
  assert.ok(!root.content && root.refine === 'ADD');                                 // a flyover and what stands in it: no one mesh
  const gate = all.find(([x]) => x.content?.uri.startsWith('inside'))[1].at(-1);
  assert.ok(!gate.content && Math.abs(gate.geometricError * METRES_PER_ERROR - 80) < 1e-6);
  const withMesh = all.filter(([g]) => g.children && g.content);
  assert.equal(withMesh.length, 3);                                                  // the two groups of four chunks, and the folder over them
  for (const [g] of withMesh) assert.ok(g.refine === 'REPLACE' && fs.existsSync(path.join(d, g.content.uri)));
  // above a group with a mesh, the error of showing nothing is still a matter of size: the groups show from far
  assert.ok(root.geometricError >= 2 * 200);
  // a folder that waits for the camera: the gate stays empty, the groups inside keep their meshes, none above the gate
  const g = await mergeTilesetsCoarse({ inputs: [path.join(d, 'parts')], out: path.join(d, 'b.json'), maxChildren: 4, loadFrom: 300, coarseTriangles: 300, coarseTexture: 128 });
  check(g, 8);
  assert.ok(!g.tileset.root.content && Math.abs(g.tileset.root.geometricError * METRES_PER_ERROR - 300) < 1e-6);
  for (const [x, up] of tiles(g.tileset.root)) if (up.length) assert.ok(x.geometricError <= g.tileset.root.geometricError);
  assert.equal(tiles(g.tileset.root).filter(([x]) => x.children && x.content).length, 2);
  assert.deepEqual(shownFrom(g.tileset, camAt(200, 100, 2000)), []);                 // beyond "from": nothing
  assert.ok(shownFrom(g.tileset, camAt(200, 100, 250)).length >= 2);
  // tilesets with no mesh at all: no group gets one, and the tree is the plain one
  for (let i = 0; i < 6; i++) put(d, `empty/p${i}`, [i * 50, 0, 0], 25);
  for (let i = 0; i < 6; i++) fs.writeFileSync(path.join(d, `empty/p${i}/r.b3dm`), Buffer.from('pnts'));
  const e = await mergeTilesetsCoarse({ inputs: [path.join(d, 'empty')], out: path.join(d, 'c.json'), maxChildren: 4 });
  const plain = mergeTilesets({ inputs: [path.join(d, 'empty')], out: path.join(d, 'c2.json'), maxChildren: 4 });
  assert.deepEqual(e.tileset, plain.tileset);
  assert.match(e.notes.join('\n'), /6 tilesets hold no triangles/);
  assert.ok(!fs.existsSync(path.join(d, 'c-coarse')));
  // a chunk whose coarse level is heavy (128 triangles, with "heavy" at 100) is simplified before it enters its group
  const h = await mergeTilesetsCoarse({ inputs: [path.join(d, 'parts')], out: path.join(d, 'b.json'), overwrite: true, maxChildren: 4, coarseTriangles: 100, coarseTexture: 128, coarseHeavy: 100 });
  check(h, 8);
  assert.equal(h.coarse.length, 3);
  for (const m of h.coarse) assert.ok(m.triangles <= 125 && m.from <= 4 * 125, `${m.from} → ${m.triangles}`);
  // one that is only over the budget enters as it is: its group simplifies it once
  const l = await mergeTilesetsCoarse({ inputs: [path.join(d, 'parts')], out: path.join(d, 'b.json'), overwrite: true, maxChildren: 4, coarseTriangles: 100, coarseTexture: 128 });
  assert.deepEqual(l.coarse.filter((m) => m.tilesets === 4).map((m) => m.from), [512, 512]);
  for (const m of l.coarse) assert.ok(m.triangles <= 125 && m.coarser, `${m.from} → ${m.triangles}`);
  for (const [x, up] of tiles(h.tileset.root)) if (x.children && up.length) assert.ok(x.geometricError > 4 && up.at(-1).geometricError > x.geometricError);
  // written again with fewer groups, the meshes of the earlier run are gone
  const one = await mergeTilesetsCoarse({ inputs: [path.join(d, 'parts')], out: path.join(d, 'b.json'), overwrite: true, maxChildren: 8, coarseTriangles: 300, coarseTexture: 128 });
  assert.equal(one.coarse.length, 1);
  assert.deepEqual(fs.readdirSync(path.join(d, 'b-coarse')), ['0.glb']);
  await assert.rejects(mergeTilesetsCoarse({ inputs: [path.join(d, 'parts')], out: path.join(d, 'b.json') }), /--overwrite/);
  await assert.rejects(mergeTilesetsCoarse({ inputs: [path.join(d, 'parts')], out: path.join(d, 'x.json'), coarseTexture: 8 }), /coarse-texture/);
});

test('the coarse level of a tileset: the first tiles that hold something, branch by branch, and never below them', async (t) => {
  const d = tmp(t), box = { box: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10] }, files = (r) => r.contents.map((c) => path.basename(c.file)).sort();
  const tile = (uri, ge, children) => ({ boundingVolume: box, geometricError: ge, ...(uri ? { content: { uri } } : {}), ...(children ? { children } : {}) });
  const write = (name, root) => { fs.writeFileSync(path.join(d, name), JSON.stringify({ asset: { version: '1.1' }, geometricError: 16, root })); return path.join(d, name); };
  // nothing at the root, nor in its first child: that branch gives its two grandchildren (and not what they hold
  // below); the second child holds something and gives it; the third has it three levels down
  const deep = write('deep.json', tile(null, 16, [
    tile(null, 8, [tile('a.glb', 4, [tile('below-a.glb', 2)]), tile('b.glb', 3)]),
    tile('c.glb', 8, [tile('below-c.glb', 4)]),
    tile(null, 8, [tile(null, 4, [tile('e.glb', 2, [tile('below-e.glb', 1)])])]),
  ]));
  const r = await coarseLevel(deep);
  assert.deepEqual(files(r), ['a.glb', 'b.glb', 'c.glb', 'e.glb']);
  assert.equal(r.error, 8, 'the error of the level: the largest of the tiles that give it');
  // a root that holds something gives that, and nothing of its children
  assert.deepEqual(files(await coarseLevel(write('top.json', tile('root.glb', 16, [tile('q.glb', 8)])))), ['root.glb']);
  // content further down than DEEPEST levels is not looked for: the tileset gives nothing
  let chain = tile('far.glb', 1);
  for (let i = 0; i <= DEEPEST; i++) chain = tile(null, 2 ** (i + 1), [chain]);
  assert.deepEqual(files(await coarseLevel(write('far.json', chain))), []);
  assert.deepEqual(files(await coarseLevel(write('near.json', chain.children[0]))), ['far.glb']);
  // a tileset the root points at is followed, with the same rule inside
  assert.deepEqual(files(await coarseLevel(write('outer.json', tile(null, 32, [tile('deep.json', 16), tile('f.glb', 16)])))), ['a.glb', 'b.glb', 'c.glb', 'e.glb', 'f.glb']);
});

test('the defaults of --coarse are those of one tile of a photogrammetry tiler, and the usage says them', () => {
  assert.equal(COARSE_TRIANGLES, 10000); assert.equal(COARSE_TEXTURE, 1024);
  assert.match(MERGE_USAGE, /--coarse-triangles 10000\] \[--coarse-texture 1024\]/);
});

test('a coarse mesh: a fine texture made smaller does not raise the error of the coarse one beside it, and KTX2 is read', async () => {
  // a detailed room (error 0.3, 512 px over 10 m) beside a flyover (error 6, 64 px over 200 m), drawn into 256 px
  const flat = (n, c) => { const rgba = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) rgba.set([...c, 255], i * 4); return { bytes: pngOf(n, n, rgba), mime: 'image/png', size: [n, n] }; };
  const square = (x0, side, tex, held) => ({ pos: Float32Array.from([x0, 0, 0, x0 + side, 0, 0, x0 + side, side, 0, x0, side, 0]), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]), uv: Float32Array.from([0, 0, 1, 0, 1, 1, 0, 1]), tex, col: null, factor: [255, 255, 255], unlit: true, normals: false, doubleSided: false, held });
  const m = await coarseMesh([square(0, 10, flat(512, [200, 40, 40]), 0.3), square(20, 200, flat(64, [40, 200, 40]), 6)], { texture: 256 });
  assert.equal(m.mode, 'texture');
  assert.ok(m.shrink < 0.5, `the room's texture was made smaller: ${m.shrink}`);
  assert.equal(m.scaled, 6, 'the flyover kept its texture, and its error');
  assert.ok(coarseError(6, { simplify: 0, shrink: m.shrink, texel: m.texel, scaled: m.scaled }) < 6.01);
  assert.ok(coarseError(6, { simplify: 0, shrink: m.shrink, texel: m.texel }) > 12, 'without the pairing, the flyover paid for the room');
  // both made smaller: each by its own factor
  const two = await coarseMesh([square(0, 10, flat(512, [200, 40, 40]), 0.3), square(20, 200, flat(64, [40, 200, 40]), 6)], { texture: 32 });
  assert.ok(two.scaled > 6 && two.scaled < 6 / two.shrink, `${two.scaled}`);
  // a KTX2 texture gives the same colours as the PNG it was made from
  const n = 64, rgba = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) rgba.set([i < 32 ? 220 : 30, 200, 90, 255], (j * n + i) * 4);
  const glb = glbOf({ pos: [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0], uv: [0, 0, 1, 0, 1, 1, 0, 1], idx: [0, 1, 2, 0, 2, 3], png: pngOf(n, n, rgba) });
  const { prims } = await meshParts((await compressGlb(glb, { ktx: true, uastc: true })).glb);
  assert.equal(prims[0].tex.mime, 'image/ktx2');
  const k = await coarseMesh(prims, { texture: 64 }), im = await decodeImage(k.jpeg, 'image/jpeg');
  const at = (v) => { const x = Math.min(im.width - 1, Math.floor(k.uv[v * 2] * im.width + (prims[0].uv[v * 2] ? -3 : 3))), y = Math.min(im.height - 1, Math.floor(k.uv[v * 2 + 1] * im.height + (prims[0].uv[v * 2 + 1] ? -3 : 3))); return [...im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 3)]; };
  for (let v = 0; v < 4; v++) { const c = at(v), want = prims[0].uv[v * 2] ? 30 : 220; assert.ok(Math.abs(c[0] - want) < 24 && Math.abs(c[1] - 200) < 24, `vertex ${v}: ${c}`); }
});

test('a coarse mesh in too many islands gets a new texture, drawn from the old one', async () => {
  // a 48 × 48 m surface with a ridge, every quad its own island (no two quads share a vertex) of a picture whose
  // colour says the place: red grows with x, green with y
  const g = 48, n = 256, rgba = new Uint8Array(n * n * 4), place = (x, y) => [40 + 200 * x / g, 40 + 200 * y / g, 90];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) rgba.set([...place((i + 0.5) / n * g, (j + 0.5) / n * g).map(Math.round), 255], (j * n + i) * 4);
  const tex = { bytes: pngOf(n, n, rgba), mime: 'image/png', size: [n, n] }, z = (x, y) => Math.max(0, 8 - Math.abs(x - 24) * 2) + 0.3 * Math.sin(y / 3);
  const prims = [];
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    prims.push({ pos: Float32Array.from(c.flatMap(([x, y]) => [x, y, z(x, y)])), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]), uv: Float32Array.from(c.flatMap(([x, y]) => [x / g, y / g])), tex, col: null, factor: [255, 255, 255], unlit: true, normals: false, doubleSided: false, held: 0.5 });
  }
  const m = await coarseMesh(prims, { triangles: 300, texture: 256 });
  assert.equal(m.mode, 'texture');
  assert.ok(m.redrawn && m.redrawn.charts >= 2 && m.redrawn.charts < 60 && m.redrawn.missed === 0, JSON.stringify(m.redrawn));
  assert.ok(m.triangles <= 375 && m.triangles > 100 && m.jpeg && !m.col && m.uv.length === m.vertices * 2, `${m.triangles} triangles`);
  assert.ok(m.size[0] <= 256 && m.size[1] <= 256);
  assert.ok(m.error > 0 && m.error < 2, `moved by ${m.error}`);
  // what it lost is said: the picture came in at 5.3 px a metre and no chart is drawn finer than that
  assert.ok(m.shrink > 0.3 && m.shrink <= 1 && m.scaled >= 0.5 && Math.abs(m.scaled - 0.5 / m.shrink) < 1e-6, `shrink ${m.shrink}, scaled ${m.scaled}`);
  // every triangle wears the colour of its place, on both slopes of the ridge and on the flat
  const im = await decodeImage(m.jpeg, 'image/jpeg');
  let worst = 0, steep = 0;
  for (let t = 0; t < m.triangles; t++) {
    const [a, b, c] = [m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2]], mid = (arr, w, k) => (arr[a * w + k] + arr[b * w + k] + arr[c * w + k]) / 3;
    const x = mid(m.pos, 3, 0), y = mid(m.pos, 3, 1), o = (Math.min(im.height - 1, Math.floor(mid(m.uv, 2, 1) * im.height)) * im.width + Math.min(im.width - 1, Math.floor(mid(m.uv, 2, 0) * im.width))) * 4, want = place(x, y);
    for (const v of [m.uv[a * 2], m.uv[b * 2], m.uv[c * 2], m.uv[a * 2 + 1]]) assert.ok(v >= 0 && v <= 1);
    const e = [0, 1, 2].map((k) => m.pos[b * 3 + k] - m.pos[a * 3 + k]), f = [0, 1, 2].map((k) => m.pos[c * 3 + k] - m.pos[a * 3 + k]);
    if (Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) < 0.2) continue;       // a sliver has no pixel of its own
    worst = Math.max(worst, Math.abs(im.data[o] - want[0]), Math.abs(im.data[o + 1] - want[1]));
    if (Math.abs(x - 24) > 0.5 && Math.abs(x - 24) < 3.5) steep++;
  }
  assert.ok(worst <= 28, `a colour is ${worst} off its place`);
  assert.ok(steep > 10, 'the ridge is still there');
  // no pixel of the new texture is left dark: the gutters take their neighbours' colours
  for (let p = 0; p < im.width * im.height; p++) assert.ok(im.data[p * 4] + im.data[p * 4 + 1] > 60, 'a dark pixel between two charts');
  // written and read again, it has its texture and its place
  const back = await meshParts(await coarseGlb(m, { compress: 'meshopt' }));
  assert.equal(back.prims[0].idx.length / 3, m.triangles); assert.ok(back.prims[0].tex && back.prims[0].uv);
  // a group above takes it as it takes any textured mesh
  const up = await coarseMesh([{ ...back.prims[0], held: 1 }], { triangles: 100, texture: 128 });
  assert.equal(up.mode, 'texture'); assert.ok(up.triangles <= 125 && up.scaled >= 1);
  // asked not to draw: one colour a vertex, as before
  const c = await coarseMesh(prims, { triangles: 300, texture: 256, redraw: false });
  assert.equal(c.mode, 'colour'); assert.ok(!c.redrawn && !c.jpeg && c.col.length === c.vertices * 3 && c.triangles <= 375);
  assert.ok(c.scaled > 4 * m.scaled, `colours by vertex lose far more: ${c.scaled} for ${m.scaled}`);
});

test('a coarse mesh: the gaps of a texture do not bleed, and a mesh in too many islands is coloured by vertex', async () => {
  // two islands of a black picture: a red one and a green one, each a small square of it
  const n = 256, rgba = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) rgba.set(i >= 20 && i < 52 && j >= 20 && j < 52 ? [220, 30, 30, 255] : i >= 150 && i < 182 && j >= 100 && j < 132 ? [30, 200, 30, 255] : [0, 0, 0, 255], (j * n + i) * 4);
  const tex = { bytes: pngOf(n, n, rgba), mime: 'image/png', size: [n, n] };
  const square = (x0, u0, v0) => ({ pos: Float32Array.from([x0, 0, 0, x0 + 10, 0, 0, x0 + 10, 10, 0, x0, 10, 0]), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]), uv: Float32Array.from([u0, v0, u0 + 32 / n, v0, u0 + 32 / n, v0 + 32 / n, u0, v0 + 32 / n]), tex, col: null, factor: [255, 255, 255], unlit: true, normals: false, doubleSided: false });
  const m = await coarseMesh([square(0, 20 / n, 20 / n), square(10, 150 / n, 100 / n)], { texture: 32 });
  assert.equal(m.mode, 'texture'); assert.equal(m.triangles, 4);
  assert.ok(m.texel > 0, 'the texture was made smaller, and says so');
  const im = await decodeImage(m.jpeg, 'image/jpeg');
  for (let p = 0; p < im.width * im.height; p++) assert.ok(im.data[p * 4] + im.data[p * 4 + 1] > 120, 'a dark pixel: the gap between the islands came through');
  // a 40 × 40 grid where every quad has its own island of the picture: no two quads share a vertex
  const prims = [], g = 40;
  const quad = (i, j) => { const u = (i % 16) / 16, v = (j % 16) / 16, s = 1 / 32; return { pos: Float32Array.from([i, j, 0, i + 1, j, 0, i + 1, j + 1, Math.sin(i) * 0.1, i, j + 1, 0]), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]), uv: Float32Array.from([u, v, u + s, v, u + s, v + s, u, v + s]), tex, col: null, factor: [255, 255, 255], unlit: true, normals: false, doubleSided: false }; };
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) prims.push(quad(i, j));
  const c = await coarseMesh(prims, { triangles: 200, texture: 64, redraw: false });
  assert.equal(c.mode, 'colour');
  assert.ok(c.triangles <= 250 && c.col.length === c.vertices * 3 && !c.jpeg, `${c.triangles} triangles`);
  assert.ok(c.error > 0 && c.texel > 0);
  // and written and read again, it is where it was: far from the origin, and whatever compresses it (which may reorder it)
  const spread = (pos) => [0, 1, 2].flatMap((a) => { let lo = Infinity, hi = -Infinity, sum = 0; for (let i = a; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); sum += pos[i]; } return [lo, hi, sum / (pos.length / 3)]; });
  for (const compress of [null, 'draco', 'meshopt']) {
    const back = await meshParts(await coarseGlb(c, { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4e6, 3e6, 4e6, 1], compress }), [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, -4e6, -3e6, -4e6, 1]);
    assert.equal(back[compress] ?? true, true);
    assert.equal(back.prims[0].idx.length / 3, c.triangles, compress);
    assert.equal(back.prims[0].pos.length, c.pos.length, compress);
    spread(back.prims[0].pos).forEach((v, i) => assert.ok(Math.abs(v - spread(c.pos)[i]) < 2e-3, `${compress}: ${v} for ${spread(c.pos)[i]}`));
    assert.ok(back.prims[0].col.some((v) => v > 150), 'the colours came back');
  }
});
