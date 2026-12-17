import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { llhToEcef, writeZip } from '3dtiles-convert-core';
import { cutTileset } from './cut.js';

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const placed = (() => {
  const lon = 12.34, lat = 45.434, lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
  return [-Math.sin(lo), Math.cos(lo), 0, 0, -Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la), 0,
    Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la), 0, ...llhToEcef(lon, lat, 50), 1];
})();

/** A GLB of triangles given in east, north, up; written Y up as glTF wants. */
function glbOf(tris) {
  const pos = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => t.forEach(([x, y, z], j) => pos.set([x, z, -y], i * 9 + j * 3)));
  const idx = Uint32Array.from({ length: tris.length * 3 }, (_, i) => i);
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(idx.buffer)]);
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: tris.length * 3, type: 'VEC3' }, { bufferView: 1, componentType: 5125, count: idx.length, type: 'SCALAR' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }, { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength }],
    buffers: [{ byteLength: bin.length }],
  }));
  const j = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + bin.length, 8);
  const ch = (n, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(n, 0); b.write(type, 4); return b; };
  return Buffer.concat([head, ch(j.length, 'JSON'), j, ch(bin.length, 'BIN\0'), bin]);
}
function b3dmOf(glb, rtc) {
  const ft = Buffer.from(JSON.stringify({ BATCH_LENGTH: 0, RTC_CENTER: rtc }).padEnd(Math.ceil((28 + 40) / 8) * 8 - 28 + 16));
  const ftPadded = Buffer.concat([ft, Buffer.alloc((8 - ((28 + ft.length) % 8)) % 8, 0x20)]);
  const head = Buffer.alloc(28); head.write('b3dm'); head.writeUInt32LE(1, 4); head.writeUInt32LE(28 + ftPadded.length + glb.length, 8); head.writeUInt32LE(ftPadded.length, 12);
  return Buffer.concat([head, ftPadded, glb]);
}
/** A flat grid of triangles, `step` apart, over [x0, x1] × [y0, y1] at height z, minus what `skip` says. */
const grid = (x0, x1, y0, y1, step, z, shift = [0, 0, 0], skip = () => false) => {
  const out = [];
  for (let x = x0; x < x1; x += step) for (let y = y0; y < y1; y += step) {
    if (skip(x + step / 2, y + step / 2)) continue;
    const p = (a, b) => [a - shift[0], b - shift[1], z - shift[2]];
    out.push([p(x, y), p(x + step, y), p(x + step, y + step)], [p(x, y), p(x + step, y + step), p(x, y + step)]);
  }
  return out;
};
const countTriangles = (buf) => { const off = buf.toString('ascii', 0, 4) === 'b3dm' ? 28 + buf.readUInt32LE(12) : 0; const j = JSON.parse(buf.toString('utf8', off + 20, off + 20 + buf.readUInt32LE(off + 12))); return j.accessors[j.meshes[0].primitives[0].indices].count / 3; };

test('a building with a courtyard cuts its outline out of the town model, and only up to its height', async (t) => {
  const d = tmp(t), town = path.join(d, 'town'), house = path.join(d, 'house');
  fs.mkdirSync(town); fs.mkdirSync(house);
  // the town: a coarse root over a fine tile, a b3dm moved by RTC_CENTER; a tall chimney of the town over the house
  const rtc = [10, 10, 0];
  fs.writeFileSync(path.join(town, 'coarse.glb'), glbOf(grid(-100, 100, -100, 100, 20, 0)));
  fs.writeFileSync(path.join(town, 'fine.b3dm'), b3dmOf(glbOf([...grid(-100, 100, -100, 100, 2, 0, rtc), ...grid(48, 52, 18, 22, 2, 40, rtc)]), rtc));
  const box = [0, 0, 20, 100, 0, 0, 0, 100, 0, 0, 0, 25];
  fs.writeFileSync(path.join(town, 'tileset.json'), JSON.stringify({ asset: { version: '1.0' }, geometricError: 100, root: { transform: placed, boundingVolume: { box }, geometricError: 20, refine: 'REPLACE', content: { uri: 'coarse.glb' }, children: [{ boundingVolume: { box }, geometricError: 0, content: { uri: 'fine.b3dm' } }] } }));
  // the house: a roof 40 × 30 m at 10 m around a 10 × 10 m courtyard the scan did not see, centred on (50, 20)
  const roof = grid(30, 70, 5, 35, 1, 10, [0, 0, 0], (x, y) => Math.abs(x - 50) < 5 && Math.abs(y - 20) < 5);
  fs.writeFileSync(path.join(house, 'h.glb'), glbOf(roof));
  fs.writeFileSync(path.join(house, 'tileset.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: 5, root: { transform: placed, boundingVolume: { box: [50, 20, 5, 20, 0, 0, 0, 15, 0, 0, 0, 5] }, geometricError: 0, content: { uri: 'h.glb' } } }));
  const before = fs.readFileSync(path.join(town, 'fine.b3dm'));

  const out = path.join(d, 'cut');
  const r = await cutTileset({ parent: town, by: [house], out, margin: 1, cell: 0.5, below: 15, split: 0, skirt: 0 });
  // 38 × 28 m after the margin, the courtyard included: about 1064 m², 2 triangles per 4 m² on the fine tile
  assert.ok(Math.abs(r.outline.area - 38 * 28) < 60, `area ${r.outline.area}`);
  assert.ok(r.outline.filled > 80, 'the courtyard is filled in');
  const fine = fs.readFileSync(path.join(out, 'fine.b3dm'));
  const left = countTriangles(fine), all = 100 * 100 * 2 + 8;
  assert.ok(Math.abs(all - left - 1064 / 2) < 40, `${all - left} triangles out of the fine tile`);
  assert.equal(fine.readUInt32LE(8), fine.length);
  assert.ok(fs.readFileSync(path.join(out, 'fine.b3dm')).length < before.length || left < all);
  assert.deepEqual(fs.readFileSync(path.join(town, 'fine.b3dm')), before, 'the parent is untouched');
  assert.ok(fs.existsSync(path.join(out, 'cut-mask.png')));
  assert.ok(r.dropped > 0 && r.changed >= 1);
});

test('a chimney above the scan stays, and a tile left empty loses its content', async (t) => {
  const d = tmp(t), town = path.join(d, 'town'), house = path.join(d, 'house');
  fs.mkdirSync(town); fs.mkdirSync(house);
  fs.writeFileSync(path.join(town, 'inside.glb'), glbOf(grid(45, 55, 15, 25, 2, 0)));
  fs.writeFileSync(path.join(town, 'chimney.glb'), glbOf(grid(45, 55, 15, 25, 2, 40)));
  const box = [0, 0, 20, 100, 0, 0, 0, 100, 0, 0, 0, 25];
  fs.writeFileSync(path.join(town, 'tileset.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: 100, root: { transform: placed, boundingVolume: { box }, geometricError: 10, refine: 'ADD', children: [
    { boundingVolume: { box }, geometricError: 0, content: { uri: 'inside.glb' } }, { boundingVolume: { box }, geometricError: 0, content: { uri: 'chimney.glb' } }] } }));
  fs.writeFileSync(path.join(house, 'h.glb'), glbOf(grid(30, 70, 5, 35, 1, 10)));
  fs.writeFileSync(path.join(house, 'tileset.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: 5, root: { transform: placed, boundingVolume: { box: [50, 20, 10, 20, 0, 0, 0, 15, 0, 0, 0, 1] }, geometricError: 0, content: { uri: 'h.glb' } } }));
  const out = path.join(d, 'cut');
  const r = await cutTileset({ parent: path.join(town, 'tileset.json'), by: [house], out, below: 15, above: 3 });
  assert.equal(r.emptied, 1);
  const ts = JSON.parse(fs.readFileSync(path.join(out, 'tileset.json'), 'utf8'));
  assert.equal(ts.root.children[0].content, undefined);
  assert.equal(ts.root.children[1].content.uri, 'chimney.glb');
  assert.ok(!fs.existsSync(path.join(out, 'inside.glb')));
  assert.ok(fs.existsSync(path.join(town, 'inside.glb')), 'the parent is untouched');
  assert.ok(JSON.parse(fs.readFileSync(path.join(town, 'tileset.json'), 'utf8')).root.children[0].content);
});

/** Area seen from above of every triangle of a GLB or b3dm (glTF Y up: x and z), and how many triangles. */
function planar(buf) {
  const off = buf.toString('ascii', 0, 4) === 'b3dm' ? 28 + buf.readUInt32LE(12) + buf.readUInt32LE(16) + buf.readUInt32LE(20) + buf.readUInt32LE(24) : 0;
  const jl = buf.readUInt32LE(off + 12), j = JSON.parse(buf.toString('utf8', off + 20, off + 20 + jl)), bin = buf.subarray(off + 20 + jl + 8);
  const read = (a) => {
    const acc = j.accessors[a], bv = j.bufferViews[acc.bufferView], n = acc.count * { SCALAR: 1, VEC3: 3 }[acc.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[acc.componentType];
    const at = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    return new T(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * T.BYTES_PER_ELEMENT));
  };
  let area = 0, count = 0;
  for (const prim of j.meshes.flatMap((m) => m.primitives)) {
    const p = read(prim.attributes.POSITION), idx = read(prim.indices);
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      area += Math.abs((p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2])) / 2;
      count++;
    }
  }
  return { area, count };
}

test('large triangles crossing the edge are split, and a skirt hangs from the opened edge', async (t) => {
  const d = tmp(t), town = path.join(d, 'town'), house = path.join(d, 'house');
  fs.mkdirSync(town); fs.mkdirSync(house);
  fs.writeFileSync(path.join(town, 'coarse.glb'), glbOf(grid(-100, 100, -100, 100, 20, 0)));
  const box = [0, 0, 20, 100, 0, 0, 0, 100, 0, 0, 0, 25];
  fs.writeFileSync(path.join(town, 'tileset.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: 100, root: { transform: placed, boundingVolume: { box }, geometricError: 0, content: { uri: 'coarse.glb' } } }));
  fs.writeFileSync(path.join(house, 'h.glb'), glbOf(grid(30, 70, 5, 35, 1, 0.5)));
  fs.writeFileSync(path.join(house, 'tileset.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: 5, root: { transform: placed, boundingVolume: { box: [50, 20, 1, 20, 0, 0, 0, 15, 0, 0, 0, 1] }, geometricError: 0, content: { uri: 'h.glb' } } }));
  const whole = await cutTileset({ parent: town, by: [house], out: path.join(d, 'whole'), split: 0, skirt: 0 });
  const r = await cutTileset({ parent: town, by: [house], out: path.join(d, 'split'), skirt: 1 });
  const hole = (dir) => 200 * 200 - planar(fs.readFileSync(path.join(d, dir, 'coarse.glb'))).area;
  // the outline less the margin is 38 × 28 = 1064 m²; whole 20 m triangles miss it by hundreds of m²
  assert.ok(Math.abs(hole('whole') - 1064) > 150, `whole triangles: a hole of ${hole('whole')} m²`);
  assert.ok(Math.abs(hole('split') - 1064) < 60, `split: a hole of ${hole('split')} m²`);
  assert.ok(r.split > 0 && r.skirt > 100, `${r.split} split, ${r.skirt} skirt edges`);
});

/** A subtree file with every tile and content there, and no child subtree. */
const constantSubtree = () => {
  const json = Buffer.from(JSON.stringify({ tileAvailability: { constant: 1 }, contentAvailability: [{ constant: 1 }], childSubtreeAvailability: { constant: 0 } }).padEnd(104));
  const head = Buffer.alloc(24); head.write('subt'); head.writeUInt32LE(1, 4); head.writeBigUInt64LE(BigInt(json.length), 8); head.writeBigUInt64LE(0n, 16);
  return Buffer.concat([head, json]);
};

test('an implicit parent in a .3tz, cut by a scan in a .3tz: a folder comes out, the tiling stays implicit', async (t) => {
  const d = tmp(t), files = {};
  // a quadtree of two levels over 200 × 200 m: the root and four children, each a 4 m grid of its own square
  const box = [0, 0, 20, 100, 0, 0, 0, 100, 0, 0, 0, 25];
  files['tileset.json'] = Buffer.from(JSON.stringify({ asset: { version: '1.1' }, geometricError: 100, root: { transform: placed, boundingVolume: { box }, geometricError: 20, refine: 'REPLACE', content: { uri: 'content/{level}/{x}/{y}.glb' },
    implicitTiling: { subdivisionScheme: 'QUADTREE', subtreeLevels: 2, availableLevels: 2, subtrees: { uri: 'subtrees/{level}/{x}/{y}.subtree' } } } }));
  files['subtrees/0/0/0.subtree'] = constantSubtree();
  files['content/0/0/0.glb'] = glbOf(grid(-100, 100, -100, 100, 20, 0));
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) files[`content/1/${x}/${y}.glb`] = glbOf(grid(-100 + x * 100, x * 100, -100 + y * 100, y * 100, 4, 0));
  fs.writeFileSync(path.join(d, 'town.3tz'), writeZip(files));
  fs.writeFileSync(path.join(d, 'house.3tz'), writeZip({
    'tileset.json': Buffer.from(JSON.stringify({ asset: { version: '1.1' }, geometricError: 5, root: { transform: placed, boundingVolume: { box: [50, 20, 5, 20, 0, 0, 0, 15, 0, 0, 0, 5] }, geometricError: 0, content: { uri: 'h.glb' } } })),
    'h.glb': glbOf(grid(30, 70, 5, 35, 1, 10)),
  }));
  const out = path.join(d, 'cut');
  const r = await cutTileset({ parent: path.join(d, 'town.3tz'), by: [d], out, below: 15 });
  assert.equal(r.children, 1);
  assert.equal(r.tiles, 5);
  assert.ok(r.changed >= 2, `${r.changed} tiles changed`);       // the root and the north-east child
  const ts = JSON.parse(fs.readFileSync(path.join(out, 'tileset.json'), 'utf8'));
  assert.ok(ts.root.implicitTiling);
  for (const n of Object.keys(files)) assert.ok(fs.existsSync(path.join(out, n)), n);
  assert.deepEqual(fs.readFileSync(path.join(out, 'content/1/0/0.glb')), files['content/1/0/0.glb'], 'a tile far from the house is as it was');
  assert.ok(planar(fs.readFileSync(path.join(out, 'content/1/1/1.glb'))).area < 100 * 100 - 900);
});
