// Buildings from another vector tile source than Overture's (`&source=`): the request parameters, the tree bounded by
// a box, who draws a footprint on a tile edge whatever the source's buffer, heights, what is cached and for how long,
// the mark on the pieces of a tileset, and the named sources. No network: `fetch` is a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseSource, resolveSource, tileMeetsBbox, fetchPublic, outboundUrl, NAMED_SOURCES, MAX_FEATURES } from './xyz-source.js';
import { ownership, sourceFootprints, joinPoints, ringArea } from './footprints.js';
import { sourceHeights, MAX_SOURCE_HEIGHT } from './mesh.js';
import { buildingsTileTask } from './tile-task.js';
import { slimRecords, heightPoints, forgetHeightRecords } from './timeatlas-heights.js';
import { tileAt } from './grid.js';
import { handleBuildings, stampPart, carryName } from '../buildings-live.js';
import { encodeTile, TILE, parseGlb } from './test-helpers.js';

const sp = (q) => new URLSearchParams(q);
const T = 'https://tiles.example.org/b/{z}/{x}/{y}.pbf';
const is400 = (fn, re) => assert.throws(fn, (e) => e.status === 400 && (!re || re.test(e.message)), String(re));

/** Replace `fetch` for one test: `answer(url)` gives a Response, a body, or null for a 404. */
function stubFetch(t, answer) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const a = await answer(String(url));
    if (a instanceof Response) return a;
    return a == null ? new Response('', { status: 404 }) : new Response(a);
  };
  t.after(() => { globalThis.fetch = real; });
  return calls;
}

/** One request to /buildings, as the server makes it. */
async function get(pathAndQuery, headers = {}) {
  const chunks = [];
  const res = { headersSent: false, status: 0, head: {}, writeHead(s, h) { this.status = s; this.head = h; this.headersSent = true; }, end(b) { if (b) chunks.push(Buffer.from(b)); } };
  assert.equal(await handleBuildings({ headers }, res, new URL(pathAndQuery, 'http://localhost')), true);
  const body = Buffer.concat(chunks);
  return { status: res.status, headers: res.head, body, json: () => JSON.parse(body.toString('utf8')), text: body.toString('utf8') };
}

function column(json, bin, name) {
  const p = json.extensions.EXT_structural_metadata.propertyTables[0].properties[name];
  const view = (i) => { const v = json.bufferViews[i]; return bin.subarray(v.byteOffset, v.byteOffset + v.byteLength); };
  if (p.stringOffsets == null) return view(p.values);
  const offs = new Uint32Array(view(p.stringOffsets).slice().buffer), data = view(p.values), dec = new TextDecoder();
  return Array.from({ length: offs.length - 1 }, (_, i) => dec.decode(data.subarray(offs[i], offs[i + 1])));
}
const floats = (json, bin, name) => [...new Float32Array(column(json, bin, name).slice().buffer)];
const sq = (x, y, s = 40) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

// ── the request ───────────────────────────────────────────────────────────────────────────────────
test('source: no source is Overture, whatever else the request says', () => {
  assert.equal(parseSource(sp('release=2026-11-18.0')), null);
  assert.equal(parseSource(sp('bbox=1,2,3,4&height=5&layer=x')), null);
});

test('source: a template with its box, zooms, layer, heights, buffer and credit', () => {
  const s = parseSource(sp(`source=${encodeURIComponent(T)}&bbox=12.30,45.40,12.37,45.46&layer=building,parts&minzoom=12&maxzoom=16&height=9&height_attr=h&min_height_attr=base&buffer=64&attribution=${encodeURIComponent('© Someone\n<b>2026</b>')}`));
  assert.equal(s.template, T);
  assert.deepEqual(s.bbox, [12.30, 45.40, 12.37, 45.46]);
  assert.deepEqual(s.layers, ['building', 'parts']);
  assert.deepEqual([s.minzoom, s.maxzoom, s.buffer, s.height, s.heightAttr, s.minHeightAttr], [12, 16, 64, 9, 'h', 'base']);
  assert.equal(s.attribution, '© Someone 2026', 'one line, no markup');
  assert.equal(s.name, 'Buildings (tiles.example.org)');
  // what goes on every URI below the root: the request's own words, in a fixed order
  assert.ok(s.query.startsWith(`source=${encodeURIComponent(T)}&layer=building%2Cparts&minzoom=12&maxzoom=16&bbox=`));
  assert.equal(parseSource(sp(`bbox=1,2,3,4&source=${encodeURIComponent(T)}`)).query, parseSource(sp(`source=${encodeURIComponent(T)}&bbox=1,2,3,4`)).query, 'the order asked in does not count');
  // defaults: every polygon layer, zoom 14 only, an unknown buffer, no height of its own
  const d = parseSource(sp(`source=${encodeURIComponent(T)}&bbox=1,2,3,4`));
  assert.deepEqual([d.layers, d.minzoom, d.maxzoom, d.buffer, d.height, d.heightAttr], [null, 14, 14, 0, undefined, undefined]);
});

test('source: what is refused, with a 400', () => {
  const t = encodeURIComponent(T);
  is400(() => parseSource(sp(`source=${t}`)), /needs bbox/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3`)), /west,south,east,north/);
  is400(() => parseSource(sp(`source=${t}&bbox=3,2,1,4`)), /west of east/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,x`)), /bbox/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,4&maxzoom=13`)), /zoom 14/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,4&minzoom=15&maxzoom=18`)), /zoom 14/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,4&height=0`)), /height/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,4&height=abc`)), /height/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,4&buffer=5000`)), /buffer/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,4&minzoom=1.5`)), /whole number/);
  is400(() => parseSource(sp(`source=${t}&bbox=1,2,3,4&height_attr=${'a'.repeat(65)}`)), /height_attr/);
  // the outbound policy of /proxy and /stream: an absolute http(s) URL, nothing else
  for (const u of ['file:///etc/{z}/{x}/{y}', 'ftp://h/{z}/{x}/{y}', '/local/{z}/{x}/{y}', 'tiles/{z}/{x}/{y}.pbf', 'javascript:alert(1)//{z}{x}{y}'])
    is400(() => parseSource(sp(`source=${encodeURIComponent(u)}&bbox=1,2,3,4`)));
  is400(() => parseSource(sp(`source=${encodeURIComponent('https://user:pw@h/{z}/{x}/{y}')}&bbox=1,2,3,4`)), /password/);
  is400(() => parseSource(sp(`source=${encodeURIComponent('https://h/{z}/{x}.pbf')}&bbox=1,2,3,4`)), /\{z\}, \{x\} and \{y\}/);
  is400(() => outboundUrl('gopher://h/x'));
  assert.equal(outboundUrl('https://h/{z}/{x}/{y}').hostname, 'h');
});

test('source: named sources fill template, zooms, box, height and credit; a parameter of the request wins', () => {
  const s = parseSource(sp('source=timeatlas:venice-2024'));
  assert.match(s.template, /^https:\/\/api\.timeatlas\.eu\/v1\/mvt\/geometries\/[0-9a-f-]{36}\/\{z\}\/\{x\}\/\{y\}$/);
  assert.deepEqual([s.minzoom, s.maxzoom, s.buffer, s.height, s.heightAttr, s.join], [11, 21, 256, 12, 'mean_height', 'timeatlas-heights']);
  assert.deepEqual(s.layers, ['geometries']);
  assert.ok(tileMeetsBbox(14, ...tileAt(12.335, 45.4375, 14), s.bbox), 'Venice is inside');
  assert.match(s.attribution, /^© Time Atlas \/ EPFL — .+, CC BY-SA 4\.0$/);
  assert.equal(s.query, 'source=timeatlas%3Avenice-2024');
  const p = parseSource(sp('source=TimeAtlas:Venice-1808&height=7&height_attr=h'));
  assert.deepEqual([p.id, p.height, p.heightAttr, p.join], ['timeatlas:venice-1808', 7, 'h', undefined]);
  assert.equal(NAMED_SOURCES['timeatlas:venice-1808'].height, 4, 'parcels: a low block');
  assert.equal(p.query, 'source=timeatlas%3Avenice-1808&height=7&height_attr=h');
  for (const entry of Object.values(NAMED_SOURCES)) assert.match(entry.attribution, /Time Atlas \/ EPFL.*CC BY-SA 4\.0/);
  is400(() => parseSource(sp('source=timeatlas:venice-1808-streets')), /lines/);
  is400(() => parseSource(sp('source=timeatlas:nowhere')), /Named sources: timeatlas:venice-2024, timeatlas:venice-1808/);
});

test('source: a TileJSON gives the template, the box, the zooms and the credit', async (t) => {
  const calls = stubFetch(t, (url) => (url === 'https://tiles.example.org/planet' ? JSON.stringify({ tiles: ['/planet/{z}/{x}/{y}.pbf?v=2'], bounds: [12, 45, 13, 46], minzoom: 0, maxzoom: 14, attribution: '<a href="https://osm.org">&copy; OSM</a>' }) : null));
  const s = await resolveSource(parseSource(sp('source=https://tiles.example.org/planet')));
  assert.equal(s.template, 'https://tiles.example.org/planet/{z}/{x}/{y}.pbf?v=2', 'a relative template is resolved');
  assert.deepEqual([s.bbox, s.minzoom, s.maxzoom, s.attribution], [[12, 45, 13, 46], 0, 14, '© OSM']);
  await resolveSource(parseSource(sp('source=https://tiles.example.org/planet&bbox=12.2,45.2,12.4,45.6')));
  assert.equal(calls.length, 1, 'read once, then kept');
  await assert.rejects(resolveSource(parseSource(sp('source=https://tiles.example.org/nothing'))), (e) => e.status === 400);
  stubFetch(t, () => JSON.stringify({ tiles: ['https://t.example.org/{z}/{x}/{y}'], maxzoom: 12, bounds: [1, 2, 3, 4] }));
  await assert.rejects(resolveSource(parseSource(sp('source=https://tiles.example.org/shallow'))), /zoom 14/);
});

// ── reading a tile ────────────────────────────────────────────────────────────────────────────────
test('source: a tile that is not there is no tile; a tile too large, or an error, is refused', async (t) => {
  const { gzipSync } = await import('node:zlib');
  stubFetch(t, (url) => {
    if (url.endsWith('/empty')) return new Response('', { status: 200 });
    if (url.endsWith('/204')) return new Response(null, { status: 204 });
    if (url.includes('/500')) return new Response('boom', { status: 500 });
    if (url.endsWith('/big')) return new Response(new Uint8Array(4000));
    if (url.endsWith('/gz')) return new Response(gzipSync(Buffer.from('hello')));
    return null;
  });
  assert.equal(await fetchPublic('https://h.example/404'), null);
  assert.equal(await fetchPublic('https://h.example/204'), null);
  assert.equal(await fetchPublic('https://h.example/empty'), null);
  assert.equal(Buffer.from(await fetchPublic('https://h.example/gz')).toString(), 'hello', 'gzip without the header');
  await assert.rejects(fetchPublic('https://h.example/500?key=secret'), (e) => e.status === 502 && /HTTP 500/.test(e.message) && !/secret/.test(e.message));
  await assert.rejects(fetchPublic('https://h.example/big', { limit: 1000 }), (e) => e.status === 502 && /larger/.test(e.message));
  await assert.rejects(fetchPublic('file:///c:/x'), (e) => e.status === 400);
});

// ── the tree ──────────────────────────────────────────────────────────────────────────────────────
test('tree: a tile exists when it meets the box', () => {
  const venice = [12.30, 45.40, 12.37, 45.46], [x, y] = tileAt(12.335, 45.4375, 14);
  assert.ok(tileMeetsBbox(0, 0, 0, venice));
  assert.ok(tileMeetsBbox(14, x, y, venice));
  assert.ok(!tileMeetsBbox(14, x + 4, y, venice) && !tileMeetsBbox(14, x, y - 5, venice));
  assert.ok(!tileMeetsBbox(2, 0, 0, venice) && tileMeetsBbox(2, 2, 1, venice));
});

const VENICE = `source=${encodeURIComponent(T)}&bbox=12.30,45.40,12.37,45.46&terrain=none`;

test('tree: bounded by the box down to zoom 14, with no request to the source', async (t) => {
  const calls = stubFetch(t, () => null);
  const root = await get(`/buildings/tileset.json?${VENICE}`);
  assert.equal(root.status, 200);
  const ts = root.json();
  assert.equal(ts.asset.extras.name, 'Buildings (tiles.example.org)');
  assert.equal(ts.asset.copyright, 'Buildings from vector tiles of tiles.example.org');
  assert.equal(ts.asset.extras.release, undefined);
  let z2 = ts.root; while (z2.children) { assert.equal(z2.children.length, 1); z2 = z2.children[0]; }
  assert.ok(z2.content.uri.startsWith(`2/2/1.json?source=${encodeURIComponent(T)}&bbox=12.30%2C45.40%2C12.37%2C45.46&terrain=wgs84`), z2.content.uri);
  // the last piece: zoom 11 down to the leaves
  const [x11, y11] = tileAt(12.335, 45.4375, 11);
  const piece = (await get(`/buildings/11/${x11}/${y11}.json?${VENICE}`)).json();
  const leaves = [], coarse = [];
  const walk = (n) => { if (n.content) (/\/14\/\d+\/\d+\.glb/.test(`/${n.content.uri.replace(/^(\.\.\/)+/, '')}`) ? leaves : coarse).push(n.content.uri); for (const c of n.children || []) walk(c); };
  walk(piece.root);
  const [xa, ya] = tileAt(12.30, 45.46, 14), [xb, yb] = tileAt(12.37, 45.40, 14);
  let want = 0;
  for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) if (x >> 3 === x11 && y >> 3 === y11) want++;
  assert.ok(want >= 4);
  assert.equal(leaves.length, want, 'the zoom 14 tiles of this piece that meet the box, no other');
  assert.equal(coarse.length, 0, 'no coarse tile is read unless asked for');
  assert.ok(leaves.every((u) => u.includes('source=') && u.includes('bbox=')));
  assert.equal((await get(`/buildings/11/${x11 + 3}/${y11}.json?${VENICE}`)).status, 404, 'outside the box');
  assert.equal((await get(`/buildings/14/1/1.glb?${VENICE}`)).status, 404);
  // coarse parents when the source has those zooms and the request wants them
  const withParents = (await get(`/buildings/11/${x11}/${y11}.json?${VENICE}&minzoom=12&parents=full`)).json();
  const kinds = new Set(); const walk2 = (n) => { if (n.content) kinds.add(/(\d+)\/\d+\/\d+\.glb/.exec(n.content.uri)[1]); for (const c of n.children || []) walk2(c); }; walk2(withParents.root);
  assert.deepEqual([...kinds].sort(), ['12', '13', '14']);
  assert.equal(calls.length, 0);
  assert.equal((await get('/buildings/tileset.json?source=ftp://x/{z}/{x}/{y}&bbox=1,2,3,4')).status, 400);
});

test('tree: a tile the source lacks is an empty tile, not an error', async (t) => {
  const calls = stubFetch(t, () => null);
  const [x, y] = tileAt(12.335, 45.4375, 14);
  const r = await get(`/buildings/14/${x}/${y}.glb?${VENICE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(parseGlb(new Uint8Array(r.body)).json.scenes, [{ nodes: [] }]);
  assert.deepEqual(calls, [`https://tiles.example.org/b/14/${x}/${y}.pbf`]);
  await get(`/buildings/14/${x}/${y}.glb?${VENICE}`);
  assert.equal(calls.length, 1, 'kept');
});

// ── who draws a footprint on an edge ──────────────────────────────────────────────────────────────
test('edge: each footprint is drawn once, whatever the source cuts or keeps past a tile edge', () => {
  const E = 4096;
  // [the buffer the rule is told, how far past its edge the source cuts a tile (Infinity: not cut), how far past its
  //  edge a tile still holds a footprint]
  const cases = [[0, 0, 0], [0, 64, 64], [0, 256, 256], [0, Infinity, 0], [0, Infinity, 256], [64, 64, 64], [64, 256, 256], [256, 256, 256], [64, Infinity, 64], [256, Infinity, 256], [256, Infinity, 1024]];
  for (const [rule, cut, keep] of cases) {
    let seed = 11;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const held = (box, dx, dy) => {
      const b = [box[0] - dx * E, box[1] - dy * E, box[2] - dx * E, box[3] - dy * E];
      if (b[2] < -keep || b[0] > E + keep || b[3] < -keep || b[1] > E + keep) return null;
      return cut === Infinity ? b : [Math.max(b[0], -cut), Math.max(b[1], -cut), Math.min(b[2], E + cut), Math.min(b[3], E + cut)];
    };
    for (let i = 0; i < 3000; i++) {
      const w = 1 + Math.floor(rnd() * 700), h = 1 + Math.floor(rnd() * 700);
      const x0 = E - 500 + Math.floor(rnd() * 700), y0 = (i % 2 ? E - 500 : 1000) + Math.floor(rnd() * 700);
      const box = [x0, y0, x0 + w, y0 + h], tag = `rule ${rule}, cut ${cut}, kept ${keep}: ${box}`;
      let whole = 0;
      const clipped = [], inside = [];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const b = held(box, dx, dy), mode = b ? ownership(b, E, rule) : null;
        if (mode === 'whole') whole++;
        if (mode === 'clipped') clipped.push(`${dx},${dy}`);
        // the tiles that hold a part of it with some area
        if (Math.min(box[2] - dx * E, E) > Math.max(box[0] - dx * E, 0) && Math.min(box[3] - dy * E, E) > Math.max(box[1] - dy * E, 0)) inside.push(`${dx},${dy}`);
      }
      assert.ok(whole <= 1, `drawn whole ${whole} times, ${tag}`);
      if (whole) assert.equal(clipped.length, 0, `whole and cut, ${tag}`);
      else assert.deepEqual(clipped, inside, `every tile draws its own part and no other, ${tag}`);
    }
  }
});

test('edge: two tiles that both hold a whole footprint draw it once', () => {
  // 120 units wide across the east edge of the west tile, as a source that does not cut gives it to both
  const west = [[4040, 1000], [4160, 1000], [4160, 1100], [4040, 1100]], east = west.map(([x, y]) => [x - 4096, y]);
  const tile = (ring) => encodeTile({ any: [{ props: { id: 'b' }, rings: [ring] }] });
  const area = (fp) => fp.features.reduce((s, f) => s + Math.abs(ringArea(f.polygons[0][0])), 0);
  // buffer unknown: each tile draws its part, cut at the edge, and the parts add up
  const [a, b] = [sourceFootprints(tile(west)), sourceFootprints(tile(east))];
  assert.deepEqual([a.features[0].mode, b.features[0].mode], ['clipped', 'clipped']);
  assert.equal(area(a) + area(b), 120 * 100);
  assert.ok(a.features[0].polygons[0][0].every(([x]) => x <= 4096) && b.features[0].polygons[0][0].every(([x]) => x >= 0));
  // buffer stated: whole in the tile that holds its centre, left out of the other
  const [c, d] = [sourceFootprints(tile(west), { buffer: 256 }), sourceFootprints(tile(east), { buffer: 256 })];
  assert.deepEqual([c.features.length, d.features.length], [0, 1], 'the centre is at 4100: the east tile');
  assert.equal(d.features[0].mode, 'whole'); assert.equal(area(d), 120 * 100);
  assert.equal(c.stats.leftToNeighbour, 1);
  // Overture's rule told the wrong buffer would draw it twice: a source cut at the edge, read as if cut at 64
  const cutWest = [[4040, 1000], [4096, 1000], [4096, 1100], [4040, 1100]], cutEast = [[0, 1000], [64, 1000], [64, 1100], [0, 1100]];
  const [e, f] = [sourceFootprints(tile(cutWest)), sourceFootprints(tile(cutEast))];
  assert.equal(area(e) + area(f), 120 * 100, 'and with the default, once');
});

test('footprints: every polygon of the layers named, on one grid; too many are refused', () => {
  const bytes = encodeTile({
    geometries: [{ props: { id: 'p' }, rings: [sq(100, 100)] }, { props: { id: 'line-like' }, point: [5, 5] }, { props: { id: 'h', hide_3d: true }, rings: [sq(300, 300)] }],
    other: [{ props: { name: 'Hall' }, rings: [sq(500, 500)] }],
  });
  assert.deepEqual(sourceFootprints(bytes).features.map((f) => f.props.id ?? f.props['@name']), ['p', 'Hall'], 'all layers, polygons only');
  assert.deepEqual(sourceFootprints(bytes, { layers: ['geometries'] }).features.map((f) => f.props.id), ['p']);
  assert.deepEqual(sourceFootprints(bytes, { layers: ['nope'] }).features, []);
  assert.throws(() => sourceFootprints(bytes, { maxFeatures: 1 }), /more than 1 polygons/);
  assert.ok(MAX_FEATURES >= 10_000);
  // a layer on a finer grid is brought to the first layer's
  const mixed = Buffer.concat([Buffer.from(encodeTile({ a: [{ rings: [sq(100, 100)] }] }, 4096)), Buffer.from(encodeTile({ b: [{ rings: [sq(1000, 1000, 80)] }] }, 8192))]);
  const fp = sourceFootprints(mixed);
  assert.equal(fp.extent, 4096);
  assert.deepEqual(fp.features[1].polygons[0][0][0], [500, 500]);
});

// ── heights ───────────────────────────────────────────────────────────────────────────────────────
test('heights: the attribute named, the usual ones, floors, then the fixed height', () => {
  assert.deepEqual(sourceHeights({ height: 21 }, { height: 4 }), { height: 21, base: 0, source: 'height', floors: 0 });
  assert.equal(sourceHeights({ render_height: 9, render_min_height: 3 }).height, 9);
  assert.equal(sourceHeights({ render_height: 9, render_min_height: 3 }).base, 3);
  assert.deepEqual(sourceHeights({ id: 'x' }, { height: 4 }), { height: 4, base: 0, source: 'default', floors: 0 });
  assert.equal(sourceHeights({ id: 'x' }).height, 6, 'no height asked for: the class default');
  assert.equal(sourceHeights({ mean_height: '11.5', height: 99 }, { heightAttr: 'mean_height' }).height, 11.5, 'a number written as text');
  assert.equal(sourceHeights({ height: 99 }, { heightAttr: 'mean_height', height: 12 }).source, 'default', 'only the attribute named');
  assert.equal(sourceHeights({ 'building:levels': '4' }, { height: 12 }).height, 12, 'floors × 3 m');
  assert.equal(sourceHeights({ h: 30, b: 10 }, { heightAttr: 'h', minHeightAttr: 'b' }).base, 10);
  assert.equal(sourceHeights({ height: 1e6 }).height, MAX_SOURCE_HEIGHT, 'a height in another unit does not reach the sky');
});

test('heights: a tile from a source, with a fixed height and an attribute, credited', async () => {
  const mvt = encodeTile({ geometries: [{ props: { id: 'a' }, rings: [sq(1000, 1000, 60)] }, { props: { id: 'b', h: 17.5 }, rings: [sq(2000, 2000, 60)] }] });
  const source = { label: 'test tiles', copyright: '© Test, CC BY-SA 4.0', layers: null, buffer: 0, height: 4, heightAttr: 'h' };
  const { json, bin } = parseGlb(await buildingsTileTask({ mvt, ...TILE, source }));
  assert.deepEqual(column(json, bin, 'id'), ['a', 'b']);
  assert.deepEqual(floats(json, bin, 'height'), [4, 17.5]);
  assert.deepEqual(column(json, bin, 'height_source'), ['default', 'height']);
  assert.equal(json.asset.copyright, '© Test, CC BY-SA 4.0');
  assert.deepEqual(json.asset.extras, { source: 'test tiles', tile: '14/8298/5636' });
  // the mesh reaches the height asked: 4 m and 17.5 m above the ellipsoid
  const pos = json.accessors[0];
  assert.ok(Math.abs(pos.max[1] - 17.5) < 0.2 && pos.min[1] > -0.2, `${pos.min[1]} to ${pos.max[1]}`);
});

test('heights: joined by place, a point to the footprint it lies in, or to the one around it', () => {
  const ring = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const item = (rings) => { const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]); return { rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], props: {} }; };
  const items = [item([ring(0, 0, 10)]), item([ring(20, 0, 30), ring(30, 10, 10).reverse()]), item([ring(100, 100, 10)])];
  const joined = joinPoints(items, [{ x: 5, y: 5, props: { h: 1 } }, { x: 35, y: 15, props: { h: 2 } }, { x: 500, y: 500, props: { h: 3 } }]);
  assert.equal(joined, 2);
  assert.deepEqual(items.map((i) => i.props.h), [1, 2, undefined], 'the point in the courtyard goes to the building around it');
});

// ── caching ───────────────────────────────────────────────────────────────────────────────────────
test('cache: nothing of another source is immutable, even when a release is named beside it', async (t) => {
  stubFetch(t, () => encodeTile({ b: [{ props: { id: 'a', height: 10 }, rings: [sq(1000, 1000, 60)] }] }));
  const [x, y] = tileAt(12.335, 45.4375, 14), [x11, y11] = tileAt(12.335, 45.4375, 11);
  for (const p of [`/buildings/tileset.json?${VENICE}`, `/buildings/tileset.json?${VENICE}&release=2026-11-18.0`, `/buildings/11/${x11}/${y11}.json?${VENICE}&release=2026-11-18.0`, `/buildings/14/${x}/${y}.glb?${VENICE}&release=2026-11-18.0`]) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers['Cache-Control'], 'public, max-age=3600', p);
    assert.ok(!/immutable/.test(r.headers['Cache-Control']));
  }
});

test('cache: what the server keeps is keyed by the source and its options', async (t) => {
  const calls = stubFetch(t, (url) => encodeTile({ b: [{ props: { id: url.includes('/other/') ? 'o' : 'a' }, rings: [sq(1000, 1000, 60)] }] }));
  const [x, y] = tileAt(12.335, 45.4375, 14);
  const one = async (q) => { const g = parseGlb(new Uint8Array((await get(`/buildings/14/${x}/${y}.glb?${q}`)).body)); return [column(g.json, g.bin, 'id')[0], floats(g.json, g.bin, 'height')[0]]; };
  const other = VENICE.replace('%2Fb%2F', '%2Fother%2F');
  assert.deepEqual(await one(`${VENICE}&height=5`), ['a', 5]);
  assert.deepEqual(await one(`${VENICE}&height=8`), ['a', 8], 'another height is another tile');
  assert.deepEqual(await one(`${other}&height=5`), ['o', 5], 'another source is another tile');
  assert.deepEqual(await one(`${VENICE}&height=5`), ['a', 5]);
  assert.equal(calls.length, 3, 'the same request is answered from memory');
});

// ── the pieces of a tileset ───────────────────────────────────────────────────────────────────────
test('part: every tileset below the root says which dataset it is a piece of', async (t) => {
  stubFetch(t, () => null);
  const root = (await get(`/buildings/tileset.json?${VENICE}`)).json();
  assert.equal(root.asset.extras.part, undefined, 'the root is the dataset');
  const piece = (await get(`/buildings/2/2/1.json?${VENICE}`)).json();
  assert.deepEqual(piece.asset.extras.part, { of: 'Buildings (tiles.example.org)', z: 2, x: 2, y: 1 });
  assert.equal(piece.asset.extras.name, undefined, 'a piece has no name of its own');
  assert.equal(piece.metadata, undefined);
  // a root asked for under a name hands the name down
  const named = (await get(`/buildings/tileset.json?${VENICE}&name=${encodeURIComponent('Venice & co')}`)).json();
  assert.equal(named.asset.extras.name, 'Venice & co');
  let z2 = named.root; while (z2.children) z2 = z2.children[0];
  assert.ok(z2.content.uri.endsWith('&name=Venice%20%26%20co'), z2.content.uri);
  const below = (await get(`/buildings/${z2.content.uri}`)).json();
  assert.deepEqual(below.asset.extras.part, { of: 'Venice & co', z: 2, x: 2, y: 1 });
  let z5 = below.root; while (z5.children) z5 = z5.children[0];
  assert.match(z5.content.uri, /^\.\.\/\.\.\/5\/\d+\/\d+\.json\?.*&name=Venice%20%26%20co$/, 'and so on down');
});

test('part: the mark keeps the other extras, and Overture\'s pieces get it too', () => {
  // what buildings-live.js does to an Overture piece: the same function, on the same shape
  const ts = { asset: { version: '1.1', copyright: 'c', extras: { source: 'Overture Maps buildings', release: '2026-11-18.0', license: 'ODbL-1.0' } }, root: { children: [{ content: { uri: '../../5/17/11.json?release=2026-11-18.0' } }, { content: { uri: '../../12/1/1.glb?release=2026-11-18.0' } }] } };
  stampPart(ts, 'Buildings (Overture Maps)', 2, 2, 1);
  assert.deepEqual(ts.asset.extras, { source: 'Overture Maps buildings', release: '2026-11-18.0', license: 'ODbL-1.0', part: { of: 'Buildings (Overture Maps)', z: 2, x: 2, y: 1 } });
  carryName(ts, 'Mine');
  assert.equal(ts.root.children[0].content.uri, '../../5/17/11.json?release=2026-11-18.0&name=Mine');
  assert.equal(ts.root.children[1].content.uri, '../../12/1/1.glb?release=2026-11-18.0', 'tiles need no name');
});

// ── Time Atlas ────────────────────────────────────────────────────────────────────────────────────
test('time atlas: records and points of interest become heights', () => {
  const byPoi = slimRecords([
    { has_points_of_interest: ['p1'], metadata: { max_height: '14.76', mean_height: '7.8', aulic_name: 'Unknown edifice name' } },
    { has_points_of_interest: ['p2'], metadata: { max_height: '97.45', mean_height: '72.9', aulic_name: 'Campanile' } },
    { has_points_of_interest: ['p3'], metadata: {} },
  ]);
  assert.deepEqual(byPoi, { p1: [14.76, 7.8, ''], p2: [97.45, 72.9, 'Campanile'] });
  const tile = encodeTile({ hits: [{ props: { _id: 'p2' }, point: [2048, 1024] }, { props: { _id: 'unknown' }, point: [1, 1] }], aggs: [{ props: { _key: 'k' }, point: [9, 9] }] });
  assert.deepEqual(heightPoints(tile, byPoi), [{ x: 0.5, y: 0.25, props: { max_height: 97.45, mean_height: 72.9, '@name': 'Campanile' } }]);
});

test('time atlas: a named source reads footprints, points and records, joins them, and credits EPFL', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'buildings-ta-'));
  process.env.BUILDINGS_CACHE_DIR = dir;
  forgetHeightRecords();
  t.after(async () => { delete process.env.BUILDINGS_CACHE_DIR; forgetHeightRecords(); await rm(dir, { recursive: true, force: true }); });
  const [x, y] = tileAt(12.335, 45.4375, 14);
  const calls = stubFetch(t, (url) => {
    if (url.includes('/mvt/geometries/')) return encodeTile({ geometries: [{ props: { id: 'g1' }, rings: [sq(1000, 1000, 60)] }, { props: { id: 'g2' }, rings: [sq(2000, 2000, 60)] }] });
    if (url.includes('/mvt/poi/')) return encodeTile({ hits: [{ props: { _id: 'p1' }, point: [1030, 1030] }] });
    if (url.includes('/historical-records')) return JSON.stringify({ total: 1, items: [{ has_points_of_interest: ['p1'], metadata: { max_height: '20', mean_height: '15.5', aulic_name: 'Ca\' Test' } }] });
    return null;
  });
  const q = 'source=timeatlas:venice-2024&terrain=none';
  const root = await get(`/buildings/tileset.json?${q}`);
  assert.equal(root.status, 200);
  const ts = root.json();
  assert.equal(ts.asset.extras.name, 'Venice 2024 buildings (Time Atlas)');
  assert.equal(ts.metadata.properties.name, 'Venice 2024 buildings (Time Atlas)');
  assert.match(ts.asset.copyright, /^© Time Atlas \/ EPFL — Footprints of contemporary buildings from 2024, CC BY-SA 4\.0$/);
  assert.equal(ts.asset.extras.license, 'CC-BY-SA-4.0');
  assert.equal(ts.asset.extras.about, 'https://doi.org/10.5075/epfl-thesis-11172');
  assert.equal(calls.length, 0, 'the tree asks Time Atlas nothing');
  assert.equal(root.headers['Cache-Control'], 'public, max-age=3600');

  const r = await get(`/buildings/14/${x}/${y}.glb?${q}`);
  assert.equal(r.status, 200);
  const { json, bin } = parseGlb(new Uint8Array(r.body));
  assert.deepEqual(column(json, bin, 'id'), ['g1', 'g2']);
  assert.deepEqual(floats(json, bin, 'height'), [15.5, 12], 'the mean height of the record, else the default');
  assert.deepEqual(column(json, bin, 'height_source'), ['height', 'default']);
  assert.deepEqual(column(json, bin, 'name'), ['Ca\' Test', '']);
  assert.match(json.asset.copyright, /Time Atlas \/ EPFL/);
  assert.equal(json.asset.extras.heights_joined, 1);
  assert.deepEqual(calls.map((u) => new URL(u).pathname).sort(), ['/v1/historical-records', `/v1/mvt/geometries/980e7390-9c4e-5e56-a6ce-ab141a7fff5a/14/${x}/${y}`, `/v1/mvt/poi/14/${x}/${y}`]);
  assert.deepEqual(await readdir(dir), ['timeatlas-venice-contemporary-cloudpoints.json'], 'the records are kept on disk');

  // the top of each building instead of its mean; the records come from disk, not from Time Atlas
  forgetHeightRecords();
  const top = parseGlb(new Uint8Array((await get(`/buildings/14/${x}/${y}.glb?${q}&height_attr=max_height`)).body));
  assert.deepEqual(floats(top.json, top.bin, 'height'), [20, 12]);
  assert.equal(calls.filter((u) => u.includes('/historical-records')).length, 1);

  // the parcels of 1808: a fixed 4 m, no join
  const before = calls.length;
  const parcels = parseGlb(new Uint8Array((await get(`/buildings/14/${x}/${y}.glb?source=timeatlas:venice-1808&terrain=none`)).body));
  assert.deepEqual(floats(parcels.json, parcels.bin, 'height'), [4, 4]);
  assert.match(parcels.json.asset.copyright, /Parcels of 1808, CC BY-SA 4\.0/);
  assert.equal(calls.length - before, 1, 'one request: the footprints');
  assert.equal((await get('/buildings/tileset.json?source=timeatlas:venice-1808-streets')).status, 400);
});

test('time atlas: when the heights cannot be read, the tile is built with the default height', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'buildings-ta-'));
  process.env.BUILDINGS_CACHE_DIR = dir;
  forgetHeightRecords();
  t.after(async () => { delete process.env.BUILDINGS_CACHE_DIR; forgetHeightRecords(); await rm(dir, { recursive: true, force: true }); });
  const warn = console.warn; console.warn = () => {}; t.after(() => { console.warn = warn; });
  stubFetch(t, (url) => (url.includes('/mvt/geometries/') ? encodeTile({ geometries: [{ props: { id: 'g1' }, rings: [sq(1000, 1000, 60)] }] }) : new Response('down', { status: 503 })));
  const [x, y] = tileAt(12.335, 45.4375, 14);
  const r = await get(`/buildings/14/${x + 1}/${y}.glb?source=timeatlas:venice-2024&terrain=none`);
  assert.equal(r.status, 200);
  const { json, bin } = parseGlb(new Uint8Array(r.body));
  assert.deepEqual(floats(json, bin, 'height'), [12]);
  assert.equal(r.headers['Cache-Control'], 'public, max-age=60', 'and is asked for again soon');
  // not kept: once Time Atlas answers, the tile has its heights
  stubFetch(t, (url) => {
    if (url.includes('/mvt/geometries/')) return encodeTile({ geometries: [{ props: { id: 'g1' }, rings: [sq(1000, 1000, 60)] }] });
    if (url.includes('/mvt/poi/')) return encodeTile({ hits: [{ props: { _id: 'p1' }, point: [1030, 1030] }] });
    return JSON.stringify({ total: 1, items: [{ has_points_of_interest: ['p1'], metadata: { max_height: '20', mean_height: '15.5' } }] });
  });
  const again = await get(`/buildings/14/${x + 1}/${y}.glb?source=timeatlas:venice-2024&terrain=none`);
  const g = parseGlb(new Uint8Array(again.body));
  assert.deepEqual(floats(g.json, g.bin, 'height'), [15.5]);
  assert.equal(again.headers['Cache-Control'], 'public, max-age=3600');
});
