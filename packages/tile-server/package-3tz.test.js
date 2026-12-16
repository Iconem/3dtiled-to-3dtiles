// A remote .3tz (ZIP with the `@3dtilesIndex1@` index) is read by byte ranges: its end and its index once, then one range
// per file (package-3tz.js, and the /3dtiles-self-contained and /stream handlers on top). A host that ignores Range is refused.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { once } from 'node:events';
import { read3tz, close3tz } from './package-3tz.js';
import { handleSelfContained } from './3dtiles-self-contained.js';
import { handleStream } from './stream-live.js';
import { write3tz } from '../convert/pack.js';

after(() => close3tz());

const TILE = (i) => Buffer.from(Array.from({ length: 700 + (i % 13) * 40 }, (_, j) => (i * 31 + j * 7) % 251));
const TILESET = { asset: { version: '1.1' }, geometricError: 10, root: { geometricError: 5, boundingVolume: { box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] },
  content: { uri: 'tiles/{level}/{x}/{y}.glb' }, implicitTiling: { subdivisionScheme: 'QUADTREE', subtreeLevels: 2, availableLevels: 2, subtrees: { uri: 'subtrees/{level}.{x}.{y}.subtree' } } } };
const NESTED = { asset: { version: '1.1' }, geometricError: 1, root: { geometricError: 0, boundingVolume: { box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] }, content: { uri: '7.glb' }, children: [{ content: { uri: '../tileset.json' } }] } };
/** The members: enough of them that the central directory is longer than the 64 KB read at the end. */
const members = (n = 900) => Object.fromEntries([['tileset.json', Buffer.from(JSON.stringify(TILESET))], ['sub/tileset.json', Buffer.from(JSON.stringify(NESTED))],
  ...Array.from({ length: n }, (_, i) => [`tiles/a-rather-long-folder-name/${String(i).padStart(4, '0')}.glb`, TILE(i)])]);

/** A .3tz: `method` 0, 8 or 93; `zip64` puts every size and offset in zip64 fields; `index` 'spec' | 'old' | null; `streamed` sizes in data descriptors. */
function make3tz(files, { method = 0, zip64 = false, index = 'spec', streamed = false } = {}) {
  const parts = [], central = [], recs = [], M = 0xffffffff;
  let offset = 0;
  const push = (b) => { parts.push(b); offset += b.length; };
  const add = (name, data, m) => {
    const packed = m === 8 ? zlib.deflateRawSync(data) : m === 93 ? zlib.zstdCompressSync(data) : data, nm = Buffer.from(name), at = offset;
    const ext = zip64 ? Buffer.alloc(20) : Buffer.alloc(0);
    if (zip64) { ext.writeUInt16LE(1, 0); ext.writeUInt16LE(16, 2); ext.writeBigUInt64LE(BigInt(data.length), 4); ext.writeBigUInt64LE(BigInt(packed.length), 12); }
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(streamed ? 8 : 0, 6); lh.writeUInt16LE(m, 8);
    lh.writeUInt32LE(streamed ? 0 : zip64 ? M : packed.length, 18); lh.writeUInt32LE(streamed ? 0 : zip64 ? M : data.length, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(ext.length, 28);
    push(Buffer.concat([lh, nm, ext, packed, streamed ? Buffer.alloc(16) : Buffer.alloc(0)]));
    const cx = zip64 ? Buffer.alloc(28) : Buffer.alloc(0);
    if (zip64) { ext.copy(cx); cx.writeUInt16LE(24, 2); cx.writeBigUInt64LE(BigInt(at), 20); }
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(m, 10); c.writeUInt32LE(zip64 ? M : packed.length, 20); c.writeUInt32LE(zip64 ? M : data.length, 24);
    c.writeUInt16LE(nm.length, 28); c.writeUInt16LE(cx.length, 30); c.writeUInt32LE(zip64 ? M : at, 42);
    central.push(c, nm, cx); recs.push({ name, at, size: packed.length });
  };
  for (const [k, v] of Object.entries(files)) add(k, v, method);
  if (index === 'spec') add('@3dtilesIndex1@', Buffer.concat(recs.map((r) => { const b = Buffer.alloc(24); crypto.createHash('md5').update(r.name).digest().copy(b); b.writeBigUInt64LE(BigInt(r.at), 16); return b; })
    .sort((a, b) => (a.readBigUInt64LE(0) < b.readBigUInt64LE(0) ? -1 : 1))), 0);
  if (index === 'old') add('@3dtilesIndex1@', Buffer.concat(recs.map((r) => { const n = Buffer.from(r.name), b = Buffer.alloc(14 + n.length); b.writeUInt16LE(n.length, 0); n.copy(b, 2); b.writeBigUInt64LE(BigInt(r.at), 2 + n.length); b.writeUInt32LE(r.size, 10 + n.length); return b; })), 0);
  const cd = Buffer.concat(central), cdAt = offset;
  push(cd);
  if (zip64) {
    const z = Buffer.alloc(76), at = offset;
    z.writeUInt32LE(0x06064b50, 0); z.writeBigUInt64LE(44n, 4); z.writeBigUInt64LE(BigInt(recs.length), 24); z.writeBigUInt64LE(BigInt(recs.length), 32);
    z.writeBigUInt64LE(BigInt(cd.length), 40); z.writeBigUInt64LE(BigInt(cdAt), 48); z.writeUInt32LE(0x07064b50, 56); z.writeBigUInt64LE(BigInt(at), 64); z.writeUInt32LE(1, 72);
    push(z);
  }
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(zip64 ? 0xffff : recs.length, 10); e.writeUInt32LE(zip64 ? M : cd.length, 12); e.writeUInt32LE(zip64 ? M : cdAt, 16);
  push(e);
  return Buffer.concat(parts);
}

/** A host of `files` by path. `suffix: false` knows `bytes=a-b` only and answers a suffix range with the whole file; `ignoreRange` knows none. */
async function host(t, files, { ignoreRange = false, suffix = true } = {}) {
  const log = { requests: [], bytes: 0 };
  const server = http.createServer((req, res) => {
    const file = files[req.url.split('?')[0]];
    if (!file) { res.writeHead(404); return res.end('nf'); }
    log.requests.push(req.headers.range || 'whole');
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && !ignoreRange && (m[1] !== '' || suffix)) {
      const a = m[1] === '' ? Math.max(0, file.length - Number(m[2])) : Number(m[1]), b = m[1] === '' || m[2] === '' ? file.length - 1 : Math.min(Number(m[2]), file.length - 1);
      log.bytes += b - a + 1;
      res.writeHead(206, { 'Content-Range': `bytes ${a}-${b}/${file.length}`, 'Content-Length': b - a + 1 });
      return res.end(file.subarray(a, b + 1));
    }
    res.writeHead(200, { 'Content-Length': file.length });
    res.end(file);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return { base: `http://127.0.0.1:${server.address().port}`, log, files };
}

/** One GET of a handler → { status, type, body }. */
function get(handler, pathAndQuery) {
  return new Promise((resolve, reject) => {
    let status, headers;
    const res = { headersSent: false, writeHead(s, h) { status = s; headers = h; this.headersSent = true; }, end(b) { resolve({ status, type: headers?.['Content-Type'], body: Buffer.from(b ?? '') }); } };
    handler({ headers: {} }, res, new URL(`http://x${pathAndQuery}`)).catch(reject);
  });
}
const FILES = members();
const KEYS = Object.keys(FILES);

test('a hosted .3tz: the end and the index once, then one range per tile, a small part of the file', async (t) => {
  const file = make3tz(FILES), h = await host(t, { '/a.3tz': file });
  const src = `${h.base}/a.3tz?sig=x%2Fy`;
  assert.ok((await read3tz(src, 'tileset.json')).equals(FILES['tileset.json']));
  assert.equal(h.log.requests.length, 3, `the end, the index, the file: ${h.log.requests}`);
  for (const i of [5, 480, 899]) {
    const before = h.log.requests.length;
    assert.ok((await read3tz(src, KEYS[2 + i])).equals(TILE(i)), `tile ${i}, byte for byte`);
    assert.equal(h.log.requests.length, before + 1, 'one range');
  }
  assert.ok(h.log.bytes < file.length * 0.2, `${h.log.bytes} of ${file.length} bytes`);
  // a burst of neighbours is one read
  const before = h.log.requests.length;
  const got = await Promise.all(KEYS.slice(102, 122).map((k) => read3tz(src, k)));
  got.forEach((b, i) => assert.ok(b.equals(TILE(100 + i))));
  assert.equal(h.log.requests.length, before + 1, 'twenty neighbours, one range');
  assert.equal(await read3tz(src, 'tiles/none.glb'), null);
  assert.ok(h.log.requests.every((r) => /^bytes=/.test(r)));
});

for (const [name, opts] of Object.entries({
  'deflated entries': { method: 8 }, 'Zstandard entries': { method: 93 }, 'ZIP64': { zip64: true }, 'ZIP64, deflated': { zip64: true, method: 8 },
  'no index (a plain ZIP)': { index: null }, "this repo's index before 2026-12-16": { index: 'old' }, 'sizes in data descriptors': { streamed: true, method: 8 },
})) test(`a hosted .3tz: ${name}`, { skip: opts.method === 93 && !zlib.zstdCompressSync && 'this Node has no Zstandard' }, async (t) => {
  for (const files of [FILES, members(10)]) {                // a central directory longer and shorter than the first read
    const h = await host(t, { '/a.3tz': make3tz(files, opts) });
    for (const k of ['tileset.json', 'sub/tileset.json', ...Object.keys(files).slice(-2)]) assert.ok((await read3tz(`${h.base}/a.3tz`, k)).equals(files[k]), k);
    assert.equal(await read3tz(`${h.base}/a.3tz`, 'nope.glb'), null);
  }
});

test('a host that knows no suffix range is read by absolute ones; a host that ignores Range is refused, not downloaded', async (t) => {
  const file = make3tz(FILES);
  const a = await host(t, { '/a.3tz': file }, { suffix: false });
  assert.ok((await read3tz(`${a.base}/a.3tz`, KEYS[9])).equals(FILES[KEYS[9]]));
  const b = await host(t, { '/a.3tz': file }, { ignoreRange: true });
  await assert.rejects(read3tz(`${b.base}/a.3tz`, 'tileset.json'), (e) => e.rangeIgnored && /ignores Range/.test(e.message));
  await assert.rejects(read3tz(`${b.base}/missing.3tz`, 'tileset.json'), (e) => e.status === 404);
});

test('an archive replaced at its URL is read again from its end', async (t) => {
  const h = await host(t, { '/a.3tz': make3tz(FILES) }), src = `${h.base}/a.3tz`;
  await read3tz(src, 'tileset.json');
  const other = { 'first.bin': Buffer.alloc(333, 7), ...FILES };
  h.files['/a.3tz'] = make3tz(other);
  assert.ok((await read3tz(src, KEYS[500])).equals(FILES[KEYS[500]]));
  assert.ok((await read3tz(src, 'first.bin')).equals(other['first.bin']));
});

test('/3dtiles-self-contained and /stream serve a hosted .3tz: addresses resolved in the archive, template variables kept', async (t) => {
  const files = { ...FILES, 'gz/tileset.json': zlib.gzipSync(JSON.stringify(NESTED)) };
  const h = await host(t, { '/a.3tz': make3tz(files), '/download/42': make3tz(files) });
  const url = encodeURIComponent(`${h.base}/a.3tz`);
  for (const [handler, at] of [[handleSelfContained, '/3dtiles-self-contained'], [handleStream, '/stream']]) {
    const r = await get(handler, `${at}/tileset.json?url=${url}&lean=1`);
    assert.equal(r.status, 200);
    const { root } = JSON.parse(r.body);
    assert.equal(root.content.uri, `/3dtiles-self-contained/tiles/{level}/{x}/{y}.glb?url=${url}&lean=1`);
    assert.equal(root.implicitTiling.subtrees.uri, `/3dtiles-self-contained/subtrees/{level}.{x}.{y}.subtree?url=${url}&lean=1`);
    assert.equal((await get(handler, `${at}/nope.glb?url=${url}`)).status, 404);
  }
  const tile = await get(handleSelfContained, `/3dtiles-self-contained/${KEYS[20]}?url=${url}`);
  assert.equal(tile.type, 'model/gltf-binary');
  assert.ok(tile.body.equals(FILES[KEYS[20]]));
  // a tileset in a folder names its tiles from there, also when it was packed gzipped
  for (const dir of ['sub', 'gz']) {
    const { root } = JSON.parse((await get(handleSelfContained, `/3dtiles-self-contained/${dir}/tileset.json?url=${url}`)).body);
    assert.equal(root.content.uri, `/3dtiles-self-contained/${dir}/7.glb?url=${url}`);
    assert.equal(root.children[0].content.uri, `/3dtiles-self-contained/tileset.json?url=${url}`);
  }
  // a download link without an extension, its format said
  const bare = encodeURIComponent(`${h.base}/download/42`);
  const r = await get(handleStream, `/stream/tileset.json?format=3tz&url=${bare}`);
  assert.match(JSON.parse(r.body).root.content.uri, /&format=3tz$/);
  assert.equal((await get(handleSelfContained, `/3dtiles-self-contained/tileset.json?url=${bare}`)).status, 400);
});

test('a packed tileset has the index of the 3tz specification, and reads back from disk', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), '3tz-'));
  t.after(async () => { await close3tz(); await fs.rm(dir, { recursive: true, force: true }); });
  const list = [];
  for (const [i, k] of KEYS.entries()) { const full = path.join(dir, `${i}.bin`); await fs.writeFile(full, FILES[k]); list.push({ key: k, full }); }
  const out = path.join(dir, 'p.3tz');
  await write3tz(list, out);
  const bytes = await fs.readFile(out), at = bytes.indexOf('@3dtilesIndex1@') + 15, index = bytes.subarray(at, at + KEYS.length * 24);
  const value = (i) => index.readBigUInt64LE(i * 24);
  for (let i = 1; i < KEYS.length; i++) assert.ok(value(i - 1) <= value(i), 'sorted by hash');
  for (const k of KEYS.slice(0, 5)) {
    const rec = index.indexOf(crypto.createHash('md5').update(k).digest()), off = Number(index.readBigUInt64LE(rec + 16));
    assert.equal(bytes.toString('utf8', off + 30, off + 30 + k.length), k, 'the offset of its local header');
  }
  for (const k of KEYS.filter((_, i) => i % 97 === 0)) assert.ok((await read3tz(out, k)).equals(FILES[k]), k);
  await assert.rejects(read3tz(path.join(dir, 'none.3tz'), 'tileset.json'), (e) => e.status === 404);
});
