// tileset-uris.js and the two routes that serve someone else's tileset under an address of ours, /gltf and /proxy: every
// address must lead back through the route, and an implicit tiling's {level}/{x}/{y}/{z} must reach the client as they are.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { encodeTemplate, mapSubtreeUris, mapTilesetUris, resolveUri } from './tileset-uris.js';
import { handleGltf } from './gltf-live.js';
import { handleProxy } from './proxy-live.js';

const SRC = 'https://h.test/a/b/tileset.json?access=T';
const fill = (t) => t.replaceAll('{level}', 3).replaceAll('{x}', 5).replaceAll('{y}', 6).replaceAll('{z}', 7);

test('an address resolves as on its own host, and the template variables survive', () => {
  assert.equal(resolveUri('t/{level}/{x}_{y}_{z}.glb', SRC), 'https://h.test/a/b/t/{level}/{x}_{y}_{z}.glb?access=T');
  assert.equal(resolveUri('../t.glb?v=1', SRC), 'https://h.test/a/t.glb?v=1');
  assert.equal(resolveUri('/t.glb?at={level}-{x}', SRC), 'https://h.test/t.glb?at={level}-{x}');
  assert.equal(resolveUri('https://o.test/t.glb', SRC), 'https://o.test/t.glb');
  assert.equal(encodeTemplate('https://h.test/{level}/é?x={x}'), 'https%3A%2F%2Fh.test%2F{level}%2F%C3%A9%3Fx%3D{x}');
});

test('every address of a tileset is mapped: 1.0 and 1.1 contents, several per tile, subtrees, the schema', () => {
  const seen = [];
  mapTilesetUris({ schemaUri: 's.json', root: { content: { url: 'old.b3dm' }, children: [
    { contents: [{ uri: 'a.glb' }, { uri: 'b.glb' }], implicitTiling: { subtrees: { uri: 'c.subtree' } } },
    { extensions: { '3DTILES_multiple_contents': { content: [{ uri: 'd.glb' }] }, '3DTILES_implicit_tiling': { subtrees: { uri: 'e.subtree' } } } },
  ] } }, (uri, kind) => { seen.push(`${kind}:${uri}`); return uri; });
  assert.deepEqual(seen, ['content:old.b3dm', 'content:a.glb', 'content:b.glb', 'subtree:c.subtree', 'content:d.glb', 'subtree:e.subtree', 'schema:s.json']);
});

function binarySubtree(buffers, tail) {
  let j = Buffer.from(JSON.stringify({ buffers, tileAvailability: { constant: 1 } })); j = Buffer.concat([j, Buffer.alloc((8 - j.length % 8) % 8, 0x20)]);
  const h = Buffer.alloc(24); h.write('subt', 0); h.writeUInt32LE(1, 4); h.writeBigUInt64LE(BigInt(j.length), 8); h.writeBigUInt64LE(BigInt(tail.length), 16);
  return Buffer.concat([h, j, tail]);
}
test('a subtree keeps its own buffers, and names the others through the route', () => {
  const own = binarySubtree([{ byteLength: 8 }], Buffer.alloc(8, 9));
  assert.equal(mapSubtreeUris(own, () => assert.fail()), own);
  const out = mapSubtreeUris(binarySubtree([{ byteLength: 8 }, { uri: 'far/off.bin', byteLength: 8 }], Buffer.alloc(8, 9)), (u) => `x?${u}`);
  const n = Number(out.readBigUInt64LE(8)), j = JSON.parse(out.toString('utf8', 24, 24 + n));
  assert.equal(n % 8, 0); assert.deepEqual(j.buffers, [{ byteLength: 8 }, { uri: 'x?far/off.bin', byteLength: 8 }]); assert.deepEqual(out.subarray(24 + n), Buffer.alloc(8, 9));
  assert.deepEqual(JSON.parse(mapSubtreeUris(Buffer.from('{"buffers":[{"uri":"a.bin"}]}'), (u) => `y/${u}`)), { buffers: [{ uri: 'y/a.bin' }] });
});

const implicit = (content, subtrees) => JSON.stringify({ asset: { version: '1.1' }, geometricError: 9, root: { boundingVolume: { region: [0, 0, 0.01, 0.01, 0, 10] }, geometricError: 5, refine: 'ADD',
  content: { uri: content }, implicitTiling: { subdivisionScheme: 'OCTREE', availableLevels: 4, subtreeLevels: 2, subtrees: { uri: subtrees } } } });

for (const route of ['/gltf/tileset.json', '/proxy', '/proxy/tileset.json', 'both']) {
  for (const [where, content, subtrees, hit] of [
    ['path', 'tiles/{level}/{x}/{y}/{z}.glb', 'subtrees/{level}/{x}/{y}/{z}.subtree', ['/data/tiles/3/5/6/7.glb?access=T', '/data/subtrees/3/5/6/7.subtree?access=T']],
    ['query', 'tile.glb?url=a%2Fb&at={level}-{x}-{y}-{z}', 'sub.subtree?url=a%2Fb&at={level}-{x}-{y}-{z}', ['/data/tile.glb?url=a%2Fb&at=3-5-6-7', '/data/sub.subtree?url=a%2Fb&at=3-5-6-7']],
  ]) test(`${route}: an implicit tileset with its variables in the ${where}`, async () => {
    const asked = [];
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://localhost');
      if (u.pathname === '/data/tileset.json') return res.end(implicit(content, subtrees));
      if (u.pathname.startsWith('/data/')) { asked.push(req.url); return res.end(u.pathname.endsWith('.glb') ? Buffer.from('glTF-not-really') : binarySubtree([{ byteLength: 8 }], Buffer.alloc(8))); }
      if (!await handleGltf(req, res, u) && !await handleProxy(req, res, u)) { res.writeHead(404); res.end(); }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const base = `http://127.0.0.1:${server.address().port}`, src = `${base}/data/tileset.json?access=T`, via = (p, s) => `${base}${p}?url=${encodeURIComponent(s)}`;
      const url = route === 'both' ? via('/proxy', via('/gltf/tileset.json', src)) : via(route, src);
      const ts = await (await fetch(url)).json(), c = ts.root.content.uri, s = ts.root.implicitTiling.subtrees.uri;
      for (const v of ['{level}', '{x}', '{y}', '{z}']) { assert.ok(c.includes(v), `${v} in ${c}`); assert.ok(s.includes(v), `${v} in ${s}`); }
      // the extension of the path is how 3DTilesRendererJS picks a loader
      assert.match(new URL(c, url).pathname, /\.glb$/); assert.match(new URL(s, url).pathname, /\.subtree$/);
      for (const t of [c, s]) { const r = await fetch(new URL(fill(t), url)); await r.arrayBuffer(); assert.notEqual(r.status, 400, t); }
      assert.deepEqual(asked, hit);
      if (route !== 'both') assert.equal((await fetch(new URL(fill(s), url))).status, 200);
    } finally { server.closeAllConnections(); server.close(); }
  });
}
