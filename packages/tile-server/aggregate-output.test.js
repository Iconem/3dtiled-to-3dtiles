// `&lean=` and `&transform=` on a mosaic reach the datasets this server streams (childOutput): a client that asks the
// set once gets lean, meshopt tiles from every /stream child, while the producers' own tilesets are asked what the
// manifest says. Added when the answer is written: the cached tree keeps its URLs. No network: bounds are baked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildAggregate, __test as aggregateInternals } from './aggregate-live.js';
import { llhToEcef } from '../core/index.js';

const MODULE = pathToFileURL(fileURLToPath(new URL('./aggregate-live.js', import.meta.url))).href;
const at = (lon, lat) => ({ sphere: [...llhToEcef(lon, lat, 100), 300], geometricError: 300 });
const { childNamer, childOutput } = aggregateInternals;
const q = (s) => new URLSearchParams(s);

test('childOutput: what each kind of child takes of lean and transform', () => {
  assert.equal(childOutput(q('set=cities&nest=geodetic')), null);
  assert.deepEqual(childOutput(q('lean=1&transform=meshopt')), { stream: 'transform=meshopt&lean=1', buildings: 'lean=1&transform=meshopt' });
  // a lean stream tile keeps its feature ids: lean=normals is lean=1 there, and /buildings has it as asked
  assert.deepEqual(childOutput(q('lean=normals')), { stream: 'lean=1', buildings: 'lean=normals' });
  assert.deepEqual(childOutput(q('lean=ids')), { stream: '', buildings: 'lean=ids' });
  assert.equal(childOutput(q('lean=0')), null);
  // /buildings takes meshopt only; an unknown transform reaches nobody
  assert.deepEqual(childOutput(q('transform=draco')), { stream: 'transform=draco', buildings: '' });
  assert.deepEqual(childOutput(q('transform=decompress&tex=webp')), { stream: 'transform=decompress&tex=webp', buildings: '' });
  assert.equal(childOutput(q('transform=zip')), null);
});

test('a mosaic passes lean and transform on to its own /stream, /convert and /buildings children only', async () => {
  const O = 'http://tiles.test';
  const urls = [
    `${O}/stream/tileset.json?format=i3s&url=${encodeURIComponent('https://d.example/SceneServer/layers/0')}&cache=none`,
    `${O}/stream/tileset.json?format=copc&url=${encodeURIComponent('https://d.example/lidar/tile_0412.copc.laz')}&cache=none&lean=0`,
    `${O}/convert/tileset.json?format=osgb&url=${encodeURIComponent('https://d.example/osgb/metadata.xml')}`,
    `${O}/buildings/tileset.json`,
    `${O}/proxy?url=${encodeURIComponent('https://nocors.example/denver/tileset.json')}`,
    'https://other.example/rome/tileset.json',
  ];
  const known = Object.fromEntries(urls.map((u, i) => [u, at(2 + i, 48)]));
  const labels = Object.fromEntries(urls.map((u, i) => [u, { id: `d${i}` }]));
  labels[urls[0]].name = 'Brest';
  const ts = await buildAggregate(urls, { nest: 'off', known, labels });

  const out = JSON.parse(JSON.stringify(ts, childNamer(O, childOutput(q('lean=normals&transform=meshopt')))));
  const uris = out.root.children.map((c) => c.content.uri);
  assert.equal(uris[0], `${urls[0]}&transform=meshopt&lean=1&name=Brest`, 'the name comes last, as before');
  assert.equal(uris[1], `${urls[1]}&transform=meshopt`, 'a child that says lean keeps its own');
  assert.equal(uris[2], `${urls[2]}&transform=meshopt&lean=1`);
  assert.equal(uris[3], `${urls[3]}?lean=normals&transform=meshopt`);
  assert.equal(uris[4], urls[4], '/proxy shapes no tile');
  assert.equal(uris[5], urls[5], 'a tileset on another host is asked what the manifest says');
  assert.deepEqual(ts.root.children.map((c) => c.content.uri), urls, 'the cached tree keeps its URLs');
  // nothing asked: exactly what was written before
  assert.deepEqual(JSON.parse(JSON.stringify(ts, childNamer(O, childOutput(q('nest=off'))))), JSON.parse(JSON.stringify(ts, childNamer(O))));
  // another origin's /stream is not ours
  assert.equal(JSON.parse(JSON.stringify(ts, childNamer('http://elsewhere.test', childOutput(q('lean=1'))))).root.children[1].content.uri, urls[1]);
});

/** One request against a fresh process: { status, body }. */
function request(env, url) {
  const script = `
    import { handleAggregate } from ${JSON.stringify(MODULE)};
    const req = { method: 'GET', headers: { host: 'test' }, async *[Symbol.asyncIterator]() {} };
    let status = 0, out = '';
    const res = { writeHead(s) { status = s; return res; }, setHeader() {}, write(c) { out += c; return true; }, end(c) { if (c) out += c; process.stdout.write(JSON.stringify({ status, body: out })); process.exit(0); } };
    await handleAggregate(req, res, new URL(${JSON.stringify(url)}, 'http://test'));`;
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, ...env }, timeout: 20000, maxBuffer: 64 << 20 }, (err, stdout) => {
      if (err && !stdout) return reject(err);
      try { resolve(JSON.parse(stdout)); } catch { reject(new Error(`no answer: ${stdout}`)); }
    });
  });
}
const leaves = (t, out = []) => { if (t.content?.uri && !t.children) out.push(t); for (const c of t.children || []) leaves(c, out); return out; };

test('?set=…&lean=1&transform=meshopt: the set\'s streamed members get them, its 3D Tiles members do not', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agg-output-'));
  const sets = path.join(dir, 'sets');
  await mkdir(sets);
  const env = { AGGREGATE_CACHE_DIR: dir, AGGREGATE_SETS_DIR: sets };
  const entries = [
    { url: 'https://a.example/city/tileset.json', format: '3dtiles', name: 'City', bounds: at(2, 48) },
    { url: 'https://a.example/SceneServer/layers/0', format: 'i3s', name: 'Mesh', bounds: at(3, 48) },
  ];
  try {
    await writeFile(path.join(sets, 'mixed.json'), JSON.stringify({ label: 'Mixed', entries }));
    const plain = JSON.parse((await request(env, '/aggregate/tileset.json?set=mixed&nest=geodetic')).body);
    const r = await request(env, '/aggregate/tileset.json?set=mixed&nest=geodetic&lean=1&transform=meshopt');
    assert.equal(r.status, 200, r.body);
    const ts = JSON.parse(r.body);
    const before = Object.fromEntries(leaves(plain.root).map((t) => [t.metadata.properties.id, t.content.uri]));
    const after = Object.fromEntries(leaves(ts.root).map((t) => [t.metadata.properties.id, t.content.uri]));
    const city = leaves(ts.root).find((t) => t.content.uri === entries[0].url).metadata.properties.id;
    const mesh = Object.keys(after).find((id) => id !== city);
    assert.equal(after[city], entries[0].url);
    assert.match(before[mesh], /^http:\/\/test\/stream\/tileset\.json\?format=i3s&/);
    assert.equal(after[mesh], before[mesh].replace('&name=', '&transform=meshopt&lean=1&name='));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
