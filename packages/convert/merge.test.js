import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { llhToEcef, writeZip } from '3dtiles-convert-core';
import { mergeTilesets, mergeCli, volumePoints, METRES_PER_ERROR } from './merge.js';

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
  const all = tiles(r.tileset.root), leaves = all.filter(([t]) => t.content);
  assert.equal(leaves.length, count);
  assert.equal(new Set(leaves.map(([t]) => t.content.uri)).size, count);
  for (const [t, up] of all) for (const p of up) {
    assert.ok(p.geometricError >= t.geometricError);
    for (const c of volumePoints(t.boundingVolume, t.transform ?? IDENT)) assert.ok(inside(p.boundingVolume.box, c), 'a child pokes out of its parent');
  }
  for (const [t] of leaves) assert.ok(fs.existsSync(path.join(path.dirname(r.out), decodeURIComponent(t.content.uri))), t.content.uri);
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
