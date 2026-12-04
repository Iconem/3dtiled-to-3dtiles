// Convert once (/convert, cache=full) takes &transform= as /stream does: each GLB tile re-encoded on its first request,
// kept next to it, and the query carried on by the URIs of a nested tileset.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildPointsGlb } from '../core/index.js';
import { handleConvert } from './convert-live.js';

function fakeRes() {
  const r = { status: 0, headers: {}, chunks: [] };
  r.writeHead = (s, h) => { r.status = s; Object.assign(r.headers, h); };
  r.end = (b) => { if (b) r.chunks.push(Buffer.from(b)); r.done?.(); };
  r.body = () => Buffer.concat(r.chunks);
  return r;
}
const get = async (url) => {
  const res = fakeRes();
  await handleConvert({}, res, new URL(url, 'http://x'));
  return res;
};
const require_ = (p) => fs.readFile(p);   // the tile as built (served as a file stream, which fakeRes is not)
const usedOf = (glb) => JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).extensionsUsed ?? [];

test('convert once: transform=meshopt re-encodes a tile once and rides on a nested tileset', async () => {
  const key = 'c0ffee00c0ffee00';
  const dir = path.join(os.tmpdir(), '3dtiles-live-cache', key);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(path.join(dir, 'tiles'), { recursive: true });
  const n = 2000, pos = new Float32Array(n * 3), col = new Uint8Array(n * 3);
  for (let i = 0; i < n * 3; i++) { pos[i] = Math.sin(i) * 10; col[i] = i % 255; }
  await fs.writeFile(path.join(dir, 'tiles', 'a.glb'), Buffer.from(await buildPointsGlb(pos, col, n, {})));
  await fs.writeFile(path.join(dir, 'sub.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: 1, root: { geometricError: 0, content: { uri: 'tiles/a.glb' } } }));
  try {
    const plain = { body: () => require_(path.join(dir, 'tiles', 'a.glb')) };
    const m = await get(`/convert/${key}/tiles/a.glb?transform=meshopt`);
    assert.equal(m.status, 200);
    assert.ok(usedOf(m.body()).includes('EXT_meshopt_compression'));
    assert.ok(m.body().length < (await plain.body()).length);
    assert.ok(await fs.stat(path.join(dir, 'tiles', 'a.glb.meshopt.glb')), 'kept next to the tile');
    assert.deepEqual((await get(`/convert/${key}/tiles/a.glb?transform=meshopt`)).body(), m.body());
    const sub = JSON.parse((await get(`/convert/${key}/sub.json?transform=meshopt`)).body().toString());
    assert.equal(sub.root.content.uri, 'tiles/a.glb?transform=meshopt');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
