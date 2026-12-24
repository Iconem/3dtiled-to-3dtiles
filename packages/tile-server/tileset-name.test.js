// Every tileset.json the server answers names itself (tileset-name.js): in `tileset.metadata` through the NAME
// semantic and in `asset.extras.name`. `&name=` wins, then the source's own name, then a readable piece of its
// address, never a share-link token. A name is presentation: no cache key and no upstream request carries it.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { stampName, tilesetOwnName, sourceName, readableNameFromUrl, nameFromTilesetUrl, withNameParam, cleanName, formatName } from './tileset-name.js';
import { handleStream, __test as streamInternals } from './stream-live.js';
import { handleProxy } from './proxy-live.js';
import { buildAggregate, __test as aggregateInternals } from './aggregate-live.js';
import { llhToEcef } from '../core/index.js';
import { generator } from '../core/generator.js';

const TOKEN = 'Zk3q9TxW2pLmN8vR4sYb7cDe';
const BOX = { box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] };
const tileset = (asset = { version: '1.1' }, more = {}) => ({ asset, geometricError: 1, root: { boundingVolume: BOX, geometricError: 0, refine: 'ADD' }, ...more });
/** The Blender add-on's first read: the value of the root entity's property with the NAME semantic. */
const semanticName = (ts) => {
  const prop = Object.entries(ts.schema?.classes?.[ts.metadata?.class]?.properties ?? {}).find(([, p]) => p.semantic === 'NAME')?.[0];
  return prop ? ts.metadata.properties?.[prop] : undefined;
};

// ── the helper ───────────────────────────────────────────────────────────────────────────────────

test('stampName: a 1.1 tileset gets a schema class with NAME, a metadata entity and asset.extras.name', () => {
  const ts = stampName(tileset({ version: '1.1', extras: { georeference: { lon: 2, lat: 48 } } }), 'Autzen stadium');
  assert.equal(semanticName(ts), 'Autzen stadium');
  assert.deepEqual(ts.metadata, { class: 'tileset', properties: { name: 'Autzen stadium' } });
  assert.deepEqual(ts.schema.classes.tileset.properties.name, { type: 'STRING', semantic: 'NAME' });
  assert.match(ts.schema.id, /^[a-zA-Z_][a-zA-Z0-9_]*$/);
  assert.deepEqual(ts.asset.extras, { georeference: { lon: 2, lat: 48 }, name: 'Autzen stadium' }, 'the other extras stay');
});

test('stampName: a 1.0 tileset gets asset.extras.name only', () => {
  for (const version of ['1.0', '0.0', undefined]) {
    const ts = stampName(tileset({ version }), 'Old city');
    assert.equal(ts.asset.extras.name, 'Old city');
    assert.equal(ts.schema, undefined);
    assert.equal(ts.metadata, undefined);
  }
});

test('stampName merges into what the tileset already says, and never replaces it', () => {
  // a schema of its own, no root entity: our class is added beside its classes
  const own = { id: 'city', classes: { building: { properties: { height: { type: 'SCALAR', componentType: 'FLOAT32' } } } } };
  const a = stampName(tileset(undefined, { schema: own }), 'City');
  assert.equal(a.schema.id, 'city');
  assert.deepEqual(a.schema.classes.building, own.classes.building);
  assert.equal(semanticName(a), 'City');
  assert.deepEqual(Object.keys(own.classes), ['building'], 'the schema given is not written to');

  // a class called `tileset` that has no NAME property: another id is taken
  const b = stampName(tileset(undefined, { schema: { id: 's', classes: { tileset: { properties: { year: { type: 'STRING' } } } } } }), 'B');
  assert.equal(b.metadata.class, 'tileset_1');
  assert.equal(semanticName(b), 'B');
  assert.deepEqual(b.schema.classes.tileset, { properties: { year: { type: 'STRING' } } });

  // a root entity whose class has a NAME property: that property is set, the others stay
  const named = { id: 's', classes: { survey: { properties: { label: { type: 'STRING', semantic: 'NAME' }, year: { type: 'STRING' } } } } };
  const c = stampName(tileset(undefined, { schema: named, metadata: { class: 'survey', properties: { label: 'Old', year: '2019' } } }), 'New');
  assert.deepEqual(c.metadata, { class: 'survey', properties: { label: 'New', year: '2019' } });
  assert.deepEqual(c.schema, named);

  // a root entity of a class without one: its metadata and schema are left alone, the name goes to asset.extras
  const other = { schema: { id: 's', classes: { survey: { properties: { year: { type: 'STRING' } } } } }, metadata: { class: 'survey', properties: { year: '2019' } } };
  const d = stampName(tileset(undefined, structuredClone(other)), 'D');
  assert.deepEqual({ schema: d.schema, metadata: d.metadata }, other);
  assert.equal(d.asset.extras.name, 'D');

  // a schema kept elsewhere cannot be added to
  const e = stampName(tileset(undefined, { schemaUri: 'schema.json' }), 'E');
  assert.equal(e.schema, undefined);
  assert.equal(e.metadata, undefined);
  assert.equal(e.asset.extras.name, 'E');

  // a kept tree is not written to: asset, schema and metadata are copies
  const kept = Object.freeze(tileset(Object.freeze({ version: '1.1', extras: Object.freeze({ a: 1 }) })));
  const f = stampName({ ...kept }, 'F');
  assert.deepEqual(kept.asset, { version: '1.1', extras: { a: 1 } });
  assert.deepEqual(f.asset.extras, { a: 1, name: 'F' });

  assert.equal(stampName(tileset(), '').metadata, undefined, 'no name, nothing written');
});

test('tilesetOwnName reads a name in the Blender add-on\'s order', () => {
  const schema = { id: 's', classes: { c: { properties: { label: { type: 'STRING', semantic: 'NAME' } } } } };
  const full = tileset({ version: '1.1', title: 'four', extras: { name: 'three' } }, { schema, metadata: { class: 'c', properties: { label: 'one', name: 'two' } } });
  assert.equal(tilesetOwnName(full), 'one');
  delete full.metadata.properties.label;
  assert.equal(tilesetOwnName(full), 'two');
  delete full.metadata;
  assert.equal(tilesetOwnName(full), 'three');
  full.asset.extras = { title: 'three-b' };
  assert.equal(tilesetOwnName(full), 'three-b');
  delete full.asset.extras;
  assert.equal(tilesetOwnName(full), 'four');
  assert.equal(tilesetOwnName(tileset()), null);
  assert.equal(tilesetOwnName(tileset({ version: '1.1', extras: { name: TOKEN } })), null, 'a token is not a name');
});

test('sourceName: a file stem, an entry file\'s folder, never a token or a query', () => {
  assert.equal(sourceName('https://data.example/lidar/autzen-classified.copc.laz'), 'autzen-classified');
  assert.equal(sourceName('https://data.example/lidar/autzen.laz?sig=SECRET'), 'autzen');
  assert.equal(sourceName('C:\\scans\\Abbey nave.copc.laz'), 'Abbey nave');
  assert.equal(sourceName('file:///C:/scans/abbey.las'), 'abbey');
  assert.equal(sourceName('https://data.example/clouds/lion/cloud.js'), 'lion');
  assert.equal(sourceName('https://data.example/clouds/lion/metadata.json'), 'lion');
  assert.equal(sourceName('https://3d.example/datasets/Clermont/3dtiles/tileset.json'), 'Clermont');
  assert.equal(sourceName('https://tiles.example/rest/services/Utrecht_Mesh/SceneServer/layers/0'), 'Utrecht_Mesh');
  assert.equal(sourceName('https://data.example/caf%C3%A9%20roof.sog'), 'café roof');
  assert.equal(sourceName(`https://share.example/s/${TOKEN}/cloud.js`), null, 'a share link');
  assert.equal(sourceName(`https://share.example/s/${TOKEN}/scan.copc.laz`), null, 'a share link, whatever the file');
  assert.equal(sourceName(`https://cdn.example/${TOKEN}/tileset.json`), null, 'an opaque folder');
  assert.equal(sourceName(`https://cdn.example/${TOKEN}.copc.laz`), null, 'an opaque file');
  assert.equal(sourceName('https://data.example/tileset.json'), null);
  assert.equal(sourceName(''), null);
});

test('names from a tileset URL: its own &name=, the source it wraps, never another query parameter', () => {
  assert.equal(nameFromTilesetUrl('http://localhost:3001/stream/tileset.json?format=copc&url=https%3A%2F%2Fd.example%2Fautzen.copc.laz'), 'autzen');
  assert.equal(nameFromTilesetUrl('http://localhost:3001/stream/tileset.json?format=copc&url=https%3A%2F%2Fd.example%2Fautzen.copc.laz&name=Stadium'), 'Stadium');
  assert.ok(!String(nameFromTilesetUrl('http://localhost:3001/aggregate/tileset.json?set=iconem-s3cr3t')).includes('s3cr3t'));
  assert.equal(readableNameFromUrl(`https://share.example/s/${TOKEN}/tileset.json`), null);
  assert.equal(readableNameFromUrl('https://a.example/rome/tileset.json'), 'rome');
  assert.equal(withNameParam('http://x/stream/tileset.json?url=a', 'Rome, Forum'), 'http://x/stream/tileset.json?url=a&name=Rome%2C%20Forum');
  assert.equal(withNameParam('http://x/proxy?name=old&url=a', 'new'), 'http://x/proxy?url=a&name=new');
  assert.equal(cleanName('  two\nlines\t '), 'two lines');
  assert.equal(formatName('copc'), 'COPC point cloud');
});

// ── the routes ───────────────────────────────────────────────────────────────────────────────────

/** A host serving `files` (path → Buffer | object); `requests` lists every URL it was asked. */
async function host(t, files) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    const body = files[new URL(req.url, 'http://x').pathname];
    if (body === undefined) { res.writeHead(404); return res.end(); }
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const m = req.headers.range?.match(/bytes=(\d+)-(\d+)/);
    if (m) { res.writeHead(206, { 'Content-Range': `bytes ${m[1]}-${Math.min(Number(m[2]), buf.length - 1)}/${buf.length}` }); return res.end(buf.subarray(Number(m[1]), Number(m[2]) + 1)); }
    res.writeHead(200, { 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json' });
    res.end(buf);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return { base: `http://127.0.0.1:${server.address().port}`, requests };
}
async function serve(t, handler) {
  const server = http.createServer(async (req, res) => {
    try { if (!await handler(req, res, new URL(req.url, 'http://x'))) { res.writeHead(404); res.end(); } }
    catch (e) { res.writeHead(500); res.end(String(e.message)); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
const getJson = async (url) => { const r = await fetch(url); assert.equal(r.status, 200, `${url} → ${r.status}`); return r.json(); };
const quiet = (t) => { t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {}); };

// Potree 1.x, the smallest: a cloud.js and one hierarchy chunk
const cloud = (more = {}) => ({ version: '1.8', octreeDir: 'data', hierarchyStepSize: 5, spacing: 1, scale: 0.01,
  boundingBox: { lx: 0, ly: 0, lz: 0, ux: 1, uy: 1, uz: 1 }, pointAttributes: [{ name: 'POSITION_CARTESIAN', size: 12 }], ...more });
const hrc = () => { const b = Buffer.alloc(5); b.writeUInt32LE(1, 1); return b; };
const box = { min: [0, 0, 0], max: [1, 1, 1] };
// a single-file source with a whole tree (kept as text by /stream): LCC2's manifest
const lcc2 = { totalLevels: 1, root: { boundingBox: box, splatFiles: ['data/3dgs/a.sog'], child: { 0: { boundingBox: box, data: { '3dgs': { name: 0, start: 0, count: 1 } } } } } };

test('/stream names a Potree cloud after its own name, else its folder; &name= wins; a share link gives no token', async (t) => {
  quiet(t);
  const h = await host(t, {
    '/clouds/lion/cloud.js': cloud({ name: 'Lion of Belfort' }), '/clouds/lion/data/r/r.hrc': hrc(),
    '/clouds/abbey/cloud.js': cloud(), '/clouds/abbey/data/r/r.hrc': hrc(),
    [`/s/${TOKEN}/cloud.js`]: cloud(), [`/s/${TOKEN}/data/r/r.hrc`]: hrc(),
  });
  const s = await serve(t, handleStream);
  const q = (p) => `${s}/stream/tileset.json?format=potree&prefetch=0&url=${encodeURIComponent(h.base + p)}`;

  const own = await getJson(q('/clouds/lion/cloud.js'));
  assert.equal(own.asset.version, '1.1');
  assert.equal(semanticName(own), 'Lion of Belfort');
  assert.equal(own.asset.extras.name, 'Lion of Belfort');

  const folder = await getJson(q('/clouds/abbey/cloud.js'));
  assert.equal(semanticName(folder), 'abbey');

  const asked = await getJson(`${q('/clouds/lion/cloud.js')}&name=${encodeURIComponent('Le "Lion" \\ 2024')}`);
  assert.equal(semanticName(asked), 'Le "Lion" \\ 2024');
  assert.equal(asked.asset.extras.name, 'Le "Lion" \\ 2024');
  assert.deepEqual(asked.root, own.root, 'a name changes nothing of the tree');

  const shared = await getJson(q(`/s/${TOKEN}/cloud.js`));
  assert.equal(semanticName(shared), 'Potree point cloud');
  assert.ok(!JSON.stringify([shared.asset, shared.schema, shared.metadata]).includes(TOKEN));

  assert.ok(h.requests.length > 0 && h.requests.every((r) => !/[?&]name=/.test(r)), 'the source is never asked with name=');
});

test('/stream names a single-file source after its file stem, and keeps one text whatever the name', async (t) => {
  quiet(t);
  const h = await host(t, { '/scans/garden-2024.lcc2': lcc2 });
  const s = await serve(t, handleStream);
  const q = `format=lcc2&url=${encodeURIComponent(`${h.base}/scans/garden-2024.lcc2`)}`;
  const { tilesetJson, tilesetJsonKey } = streamInternals;
  const before = tilesetJson.size;

  const plain = await getJson(`${s}/stream/tileset.json?${q}`);
  assert.equal(semanticName(plain), 'garden-2024');
  assert.equal(plain.asset.extras.name, 'garden-2024');
  const named = await getJson(`${s}/stream/tileset.json?${q}&name=Garden`);
  assert.equal(semanticName(named), 'Garden');
  const again = await getJson(`${s}/stream/tileset.json?name=Other&${q}`);
  assert.equal(again.asset.extras.name, 'Other');
  assert.equal((await getJson(`${s}/stream/tileset.json?${q}`)).asset.extras.name, 'garden-2024', 'the kept text was not renamed');
  assert.deepEqual(named.root, plain.root);

  assert.equal(tilesetJson.size, before + 1, 'one kept tileset for the three names');
  const sp = (x) => new URL(`http://x/?${x}`).searchParams;
  assert.equal(tilesetJsonKey(sp(`${q}&name=Garden`)), tilesetJsonKey(sp(q)));
  assert.equal(h.requests.filter((r) => r.startsWith('/scans/garden-2024.lcc2')).length, 1, 'the source was read once');

  // gzip, as a browser asks: the name is filled in before compression, per name
  const gz = await fetch(`${s}/stream/tileset.json?${q}&name=Zipped`, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal((await gz.json()).asset.extras.name, 'Zipped');
});

test('/proxy keeps the upstream tileset\'s own name, else reads its address; &name= wins and is never sent upstream', async (t) => {
  const schema = { id: 'city', classes: { model: { properties: { title: { type: 'STRING', semantic: 'NAME' }, year: { type: 'STRING' } } } } };
  const h = await host(t, {
    '/named/tileset.json': tileset({ version: '1.1' }, { schema, metadata: { class: 'model', properties: { title: 'Soest 3D mesh', year: '2023' } } }),
    '/extras/tileset.json': tileset({ version: '1.0', extras: { name: 'Aarhus', licence: 'CC-BY' } }),
    '/cities/lille/tileset.json': tileset({ version: '1.0' }),
    '/cities/utrecht/tileset.json': tileset({ version: '1.1' }),
    [`/s/${TOKEN}/tileset.json`]: tileset({ version: '1.1' }),
  });
  const s = await serve(t, handleProxy);
  const via = (p, more = '') => getJson(`${s}/proxy?url=${encodeURIComponent(h.base + p)}${more}`);

  const named = await via('/named/tileset.json');
  assert.equal(semanticName(named), 'Soest 3D mesh');
  assert.deepEqual(named.schema, schema, 'its schema is untouched');
  assert.equal(named.metadata.properties.year, '2023');
  assert.equal(named.asset.extras.name, 'Soest 3D mesh');

  const extras = await via('/extras/tileset.json');
  assert.deepEqual(extras.asset.extras, { name: 'Aarhus', licence: 'CC-BY', generator: generator('proxy') }, 'their extras kept, ours added');
  assert.equal(extras.metadata, undefined, 'a 1.0 tileset gets no 1.1 metadata');

  const lille = await via('/cities/lille/tileset.json');
  assert.equal(lille.asset.extras.name, 'lille');
  assert.equal(lille.schema, undefined);
  assert.equal(semanticName(await via('/cities/utrecht/tileset.json')), 'utrecht');

  const asked = await via('/named/tileset.json', '&name=Soest%202023');
  assert.equal(semanticName(asked), 'Soest 2023');
  assert.equal(asked.metadata.properties.year, '2023');
  assert.equal(asked.asset.extras.name, 'Soest 2023');

  const shared = await via(`/s/${TOKEN}/tileset.json`);
  assert.equal(semanticName(shared), '3D Tiles tileset', 'a share link with no name of its own is named by what it is');
  assert.ok(!JSON.stringify([shared.asset, shared.schema, shared.metadata]).includes(TOKEN));

  assert.ok(h.requests.every((r) => !/[?&]name=/.test(r)), `name= reached the upstream host: ${h.requests.join(' ')}`);
});

// ── mosaics ──────────────────────────────────────────────────────────────────────────────────────

const at = (lon, lat) => ({ sphere: [...llhToEcef(lon, lat, 100), 300], geometricError: 300 });

test('a mosaic gives its children their names as &name=, on this server\'s routes only, and its caches never see it', async () => {
  const O = 'http://tiles.test';
  const stream = (fmt, src) => `${O}/stream/tileset.json?format=${fmt}&url=${encodeURIComponent(src)}&cache=none`;
  const urls = [
    stream('potree', `https://share.example/s/${TOKEN}/cloud.js`),
    stream('copc', 'https://d.example/lidar/tile_0412.copc.laz'),
    stream('copc', 'https://d.example/lidar/tile_0413.copc.laz'),
    `${O}/proxy?url=${encodeURIComponent('https://nocors.example/denver/tileset.json')}`,
    'https://other.example/rome/tileset.json',
  ];
  const known = Object.fromEntries(urls.map((u, i) => [u, at(2 + i, 48)]));
  const labels = { [urls[0]]: { id: 'a', name: 'Angkor Wat, west gate' }, [urls[1]]: { id: 'b', name: 'tile_0412.copc.laz' }, [urls[2]]: { id: 'c', name: 'North field' },
    [urls[3]]: { id: 'd', name: 'Denver' }, [urls[4]]: { id: 'e', name: 'Rome' } };
  const ts = await buildAggregate(urls, { nest: 'off', known, labels });
  const { childNamer, infoKey, viewKeyOf, splitChildName } = aggregateInternals;

  // the tree that is cached, and that the child-root, snap and placement caches are keyed from: the URLs as given
  assert.deepEqual(ts.root.children.map((c) => c.content.uri), urls);

  // what is written to the client
  const out = JSON.parse(JSON.stringify(ts, childNamer(O)));
  const uris = out.root.children.map((c) => c.content.uri);
  assert.equal(uris[0], `${urls[0]}&name=${encodeURIComponent('Angkor Wat, west gate')}`);
  assert.equal(uris[1], urls[1], 'a COPC named after its own file is not told its name');
  assert.equal(uris[2], `${urls[2]}&name=North%20field`);
  assert.equal(uris[3], `${urls[3]}&name=Denver`);
  assert.equal(uris[4], urls[4], 'a tileset on another host is asked what the manifest says, nothing more');
  assert.deepEqual(out.root.children.map((c) => c.metadata), ts.root.children.map((c) => c.metadata));
  assert.deepEqual(ts.root.children.map((c) => c.content.uri), urls, 'writing the answer left the cached tree as it was');
  // another origin's /stream is not ours to name
  assert.equal(JSON.parse(JSON.stringify(ts, childNamer('http://elsewhere.test'))).root.children[0].content.uri, urls[0]);

  // keys: a child's root cache entry and the mosaic's request memo are the same with and without a name
  assert.equal(infoKey(uris[0]), infoKey(urls[0]));
  assert.equal(infoKey(`${O}/stream/tileset.json?name=X&format=copc&url=u`), infoKey(`${O}/stream/tileset.json?format=copc&url=u`));
  const view = (q) => viewKeyOf(new URL(`${O}/aggregate/tileset.json?${q}`), O);
  assert.equal(view('set=open&nest=geodetic&name=Mine'), view('set=open&nest=geodetic'));

  // a child given with &name= is the same child: the name is its label, its URL (the identity) loses it
  assert.deepEqual(splitChildName(uris[2], O), { url: urls[2], name: 'North field' });
  assert.deepEqual(splitChildName(`${urls[4]}?name=kept`, O), { url: `${urls[4]}?name=kept`, name: null }, 'another host\'s own parameter');
});

test('the groups of a nested mosaic are named: a shared country, else the count and the cell', async () => {
  const urls = Array.from({ length: 12 }, (_, i) => `https://a.example/${i}/tileset.json`);
  // eight in Estonia, close together; four far apart with no country
  const where = (i) => (i < 8 ? at(24.7 + i * 0.01, 59.4) : at(-100 + i * 20, -20));
  const known = Object.fromEntries(urls.map((u, i) => [u, where(i)]));
  const labels = Object.fromEntries(urls.map((u, i) => [u, { id: String(i), name: `d${i}`, ...(i < 8 ? { country: 'EST' } : {}) }]));
  const ts = await buildAggregate(urls, { nest: 'geodetic', known, labels });
  const groups = [];
  (function walk(t) { if (t.children) { groups.push(t); t.children.forEach(walk); } })(ts.root);
  assert.ok(groups.length >= 2);
  for (const g of groups) {
    assert.equal(g.metadata.class, 'group');
    assert.deepEqual(Object.keys(g.metadata.properties), ['name'], 'a name and nothing else: it is repeated per group');
  }
  assert.equal(ts.schema.classes.group.properties.name.semantic, 'NAME');
  const names = groups.map((g) => g.metadata.properties.name);
  assert.match(names[0], /^12 datasets/);
  assert.ok(names.includes('Estonia: 8 datasets'), names.join(' | '));
  assert.ok(names.every((n) => /^(Estonia: )?\d+ datasets?( \(geodetic \d+\))?$/.test(n)), names.join(' | '));
});
