#!/usr/bin/env node
/**
 * buildings-mvt-poc.mjs — the proof of concept behind the server's /buildings endpoint
 * (packages/tile-server/buildings-live.js), kept as a one-file way to turn one tile into a GLB.
 *
 * Reads one z14 tile of Overture's buildings PMTiles (MVT, every building attribute included), extrudes
 * each footprint into a flat-roofed prism standing on open terrain, and writes a .glb with a feature id
 * per building (EXT_mesh_features) and a property table (EXT_structural_metadata), plus a tileset.json
 * so any 3D Tiles client can open it. Docs: apps/docs/content/docs/guide/buildings-on-request.mdx
 *
 *   node scripts/buildings-mvt-poc.mjs --at 2.3376,48.8606 --out <dir> [--terrain mapterhorn-ellipsoid]
 *   node scripts/buildings-mvt-poc.mjs --tile 14/8298/5637 --out <dir> [--pmtiles <url>]
 *
 * earcut, pbf, pmtiles and @mapbox/vector-tile come hoisted in the root node_modules (transitive
 * dependencies); a real implementation would declare them in packages/tile-server.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { PMTiles } from 'pmtiles';
import Pbf from 'pbf';
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import earcut from 'earcut';
import { llhToEcef, enuFrame } from '../packages/core/ecef.js';
import { sampleTerrain } from '../packages/core/terrain.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? a.concat([[v.slice(2), all[i + 1]]]) : a), []));
const PM = args.pmtiles || 'https://tiles.overturemaps.org/2026-11-18.0/buildings.pmtiles';
const OUT = args.out || 'buildings-poc-out';
const TERRAIN = args.terrain || 'mapterhorn-ellipsoid';
const FLOOR_M = 3.2, DEFAULT_H = 6;   // height when a building has neither height nor num_floors

let z, x, y;
if (args.tile) [z, x, y] = args.tile.split('/').map(Number);
else {
  const [lon, lat] = (args.at || '2.3376,48.8606').split(',').map(Number);
  z = 14; const n = 2 ** z;
  x = Math.floor(((lon + 180) / 360) * n);
  y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
}
const tile2lon = (tx) => (tx / 2 ** z) * 360 - 180;
const tile2lat = (ty) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / 2 ** z))) * 180) / Math.PI;

const t = {};
const lap = (k, t0) => { t[k] = (t[k] || 0) + performance.now() - t0; };

// ── 1. fetch + decode ───────────────────────────────────────────────────────────────────────────
let t0 = performance.now();
const pm = new PMTiles(PM);
const res = await pm.getZxy(z, x, y);
lap('fetch', t0);
if (!res) { console.log(`no tile at ${z}/${x}/${y}`); process.exit(0); }
t0 = performance.now();
let bytes = new Uint8Array(res.data);
if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
const vt = new VectorTile(new Pbf(bytes));
lap('decode', t0);

// ── 2. features: buildings without parts, plus every part ────────────────────────────────────────
t0 = performance.now();
const feats = [];
const stats = { building: 0, part: 0, withHeight: 0, withFloors: 0, roofShapes: {}, skippedUnderground: 0, hasParts: 0 };
for (const [layerName, isPart] of [['building', false], ['building_part', true]]) {
  const layer = vt.layers[layerName];
  if (!layer) continue;
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 3) continue;
    const p = f.properties;
    if (p.is_underground) { stats.skippedUnderground++; continue; }
    if (!isPart && p.has_parts) { stats.hasParts++; continue; }   // its parts carry the 3D shape
    stats[isPart ? 'part' : 'building']++;
    if (p.height != null) stats.withHeight++;
    if (p.num_floors != null) stats.withFloors++;
    if (p.roof_shape) stats.roofShapes[p.roof_shape] = (stats.roofShapes[p.roof_shape] || 0) + 1;
    feats.push({ f, p, extent: layer.extent });
  }
}
lap('select', t0);

// ── 3. local frame: ENU at the tile centre, on the terrain ───────────────────────────────────────
t0 = performance.now();
const cLon = tile2lon(x + 0.5), cLat = tile2lat(y + 0.5);
// warm the terrain cache for this tile and its 8 neighbours in parallel (MVT buffers reach past the edge);
// sampled one by one instead, a cold run spends 4–8 s waiting on sequential elevation-tile fetches
await Promise.all([-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => sampleTerrain(TERRAIN, tile2lon(x + 0.5 + dx), tile2lat(y + 0.5 + dy)))));
const cH = (await sampleTerrain(TERRAIN, cLon, cLat)) ?? 0;
lap('terrain', t0);
const O = llhToEcef(cLon, cLat, cH);
const { EAST, NORTH, UP } = enuFrame(cLon, cLat);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const toEnu = (lon, lat, h) => { const p = llhToEcef(lon, lat, h); const d = [p[0] - O[0], p[1] - O[1], p[2] - O[2]]; return [dot(d, EAST), dot(d, NORTH), dot(d, UP)]; };

const parseColor = (s, fallback) => {
  const m = typeof s === 'string' && /^#?([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) return fallback;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

// ── 4. extrude ──────────────────────────────────────────────────────────────────────────────────
const pos = [], nrm = [], col = [], fid = [], idx = [];
const props = { id: [], class: [], roof_shape: [], height: [], num_floors: [] };
let tris = 0, clipWallsSkipped = 0;
const pushV = (p, n, c, id) => { pos.push(p[0], p[2], -p[1]); nrm.push(n[0], n[2], -n[1]); col.push(c[0], c[1], c[2], 255); fid.push(id); return pos.length / 3 - 1; };

for (const { f, p, extent } of feats) {
  const featureId = props.id.length;
  const height = p.height ?? (p.num_floors != null ? p.num_floors * FLOOR_M : DEFAULT_H);
  const minH = p.min_height ?? (p.min_floor != null ? p.min_floor * FLOOR_M : 0);
  if (!(height > minH)) continue;
  const toLL = ([px, py]) => [tile2lon(x + px / extent), tile2lat(y + py / extent)];
  const polys = classifyRings(f.loadGeometry().map((r) => r.map((pt) => [pt.x, pt.y])));
  // base: the lowest terrain under the footprint's vertices (sampled, cached tiles — cheap)
  const t1 = performance.now();
  const outer = polys[0]?.[0] ?? [];
  const step = Math.max(1, Math.floor(outer.length / 6));
  let ground = Infinity;
  for (let i = 0; i < outer.length; i += step) { const [lo, la] = toLL(outer[i]); ground = Math.min(ground, (await sampleTerrain(TERRAIN, lo, la)) ?? cH); }
  if (!Number.isFinite(ground)) ground = cH;
  lap('terrain', t1);
  const facade = parseColor(p.facade_color, [214, 208, 198]);
  const roof = parseColor(p.roof_color, [168, 120, 100]);
  for (const rings of polys) {
    // roof: earcut over all rings of the polygon
    const flat = [], holes = [], ll = [];
    for (const r of rings) {
      if (flat.length) holes.push(flat.length / 2);
      for (const pt of r) { flat.push(pt[0], pt[1]); ll.push(toLL(pt)); }
    }
    const top = ll.map(([lo, la]) => toEnu(lo, la, ground + height));
    const bot = ll.map(([lo, la]) => toEnu(lo, la, ground + minH));
    const tri = earcut(flat, holes);
    const base = pos.length / 3;
    for (const v of top) pushV(v, [0, 0, 1], roof, featureId);
    // MVT y points down, so a reversed winding gives an upward-facing roof in ENU
    for (let i = 0; i < tri.length; i += 3) idx.push(base + tri[i], base + tri[i + 2], base + tri[i + 1]);
    tris += tri.length / 3;
    // walls: one quad per edge, skipped where the edge runs along the tile's clip line
    let off = 0;
    for (const r of rings) {
      const n = r.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = r[i], b = r[j];
        if ((a[0] <= 0 && b[0] <= 0) || (a[0] >= extent && b[0] >= extent) || (a[1] <= 0 && b[1] <= 0) || (a[1] >= extent && b[1] >= extent)) { clipWallsSkipped++; continue; }
        const A0 = bot[off + i], B0 = bot[off + j], A1 = top[off + i], B1 = top[off + j];
        const ex = B0[0] - A0[0], ey = B0[1] - A0[1], len = Math.hypot(ex, ey);
        if (len < 1e-6) continue;
        const nn = [-ey / len, ex / len, 0];   // outward: MVT outer rings are clockwise in y-down tile space, so counter-clockwise in ENU
        const s = pos.length / 3;
        pushV(A0, nn, facade, featureId); pushV(B0, nn, facade, featureId); pushV(B1, nn, facade, featureId); pushV(A1, nn, facade, featureId);
        idx.push(s, s + 2, s + 1, s, s + 3, s + 2);
        tris += 2;
      }
      off += n;
    }
  }
  props.id.push(String(p.id ?? ''));
  props.class.push(String(p.class ?? p.subtype ?? ''));
  props.roof_shape.push(String(p.roof_shape ?? ''));
  props.height.push(height);
  props.num_floors.push(p.num_floors ?? 0);
}
lap('extrude', t0);

// ── 5. GLB (hand-written: one primitive, feature ids + property table) ──────────────────────────
t0 = performance.now();
const vcount = pos.length / 3;
const P = new Float32Array(pos), N = new Float32Array(nrm), C = new Uint8Array(col), F = new Float32Array(fid), I = new Uint32Array(idx);
let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], P[i + k]); max[k] = Math.max(max[k], P[i + k]); }
const chunks = [], views = [];
let blen = 0;
const addView = (arr, target) => {
  const pad = (4 - (blen % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); blen += pad; }
  const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  views.push({ buffer: 0, byteOffset: blen, byteLength: u8.byteLength, ...(target ? { target } : {}) });
  chunks.push(u8); blen += u8.byteLength; return views.length - 1;
};
const enc = new TextEncoder();
const strCol = (list) => {
  const parts = list.map((s) => enc.encode(s)); const offs = new Uint32Array(parts.length + 1);
  let o = 0; parts.forEach((b, i) => { offs[i] = o; o += b.length; }); offs[parts.length] = o;
  const data = new Uint8Array(o); o = 0; for (const b of parts) { data.set(b, o); o += b.length; }
  return { values: addView(data), stringOffsets: addView(offs), stringOffsetType: 'UINT32' };
};
const accessors = [
  { bufferView: addView(P, 34962), componentType: 5126, count: vcount, type: 'VEC3', min, max },
  { bufferView: addView(N, 34962), componentType: 5126, count: vcount, type: 'VEC3' },
  { bufferView: addView(C, 34962), componentType: 5121, normalized: true, count: vcount, type: 'VEC4' },
  { bufferView: addView(F, 34962), componentType: 5126, count: vcount, type: 'SCALAR' },
  { bufferView: addView(I, 34963), componentType: 5125, count: I.length, type: 'SCALAR' },
];
const featureCount = props.id.length;
const propertyTable = {
  class: 'building', count: featureCount,
  properties: {
    id: strCol(props.id), class: strCol(props.class), roof_shape: strCol(props.roof_shape),
    height: { values: addView(new Float32Array(props.height)) },
    num_floors: { values: addView(new Float32Array(props.num_floors)) },
  },
};
const gltf = {
  asset: { version: '2.0', generator: '3dtiled buildings-mvt-poc', copyright: '© OpenStreetMap contributors, © Overture Maps Foundation' },
  extensionsUsed: ['EXT_mesh_features', 'EXT_structural_metadata'],
  extensions: { EXT_structural_metadata: {
    schema: { id: 'buildings', classes: { building: { properties: {
      id: { type: 'STRING' }, class: { type: 'STRING' }, roof_shape: { type: 'STRING' },
      height: { type: 'SCALAR', componentType: 'FLOAT32' }, num_floors: { type: 'SCALAR', componentType: 'FLOAT32' },
    } } } },
    propertyTables: [propertyTable],
  } },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2, _FEATURE_ID_0: 3 }, indices: 4, material: 0,
    extensions: { EXT_mesh_features: { featureIds: [{ featureCount, attribute: 0, propertyTable: 0 }] } } }] }],
  accessors, bufferViews: views, buffers: [{ byteLength: 0 }],
};
const bpad = (4 - (blen % 4)) % 4; if (bpad) { chunks.push(new Uint8Array(bpad)); blen += bpad; }
gltf.buffers[0].byteLength = blen;
let json = enc.encode(JSON.stringify(gltf));
const jpad = (4 - (json.length % 4)) % 4;
if (jpad) { const j = new Uint8Array(json.length + jpad).fill(0x20); j.set(json); json = j; }
const glb = Buffer.alloc(12 + 8 + json.length + 8 + blen);
glb.writeUInt32LE(0x46546c67, 0); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.length, 8);
glb.writeUInt32LE(json.length, 12); glb.writeUInt32LE(0x4e4f534a, 16); glb.set(json, 20);
let o = 20 + json.length;
glb.writeUInt32LE(blen, o); glb.writeUInt32LE(0x004e4942, o + 4); o += 8;
for (const c of chunks) { glb.set(c, o); o += c.byteLength; }
lap('glb', t0);

// ── 6. tileset.json (ENU → ECEF transform; glTF is Y-up, so swap back) ────────────────────────────
const transform = [...EAST, 0, ...NORTH, 0, ...UP, 0, ...O, 1];
// box in ENU (from the Y-up accessor bounds: x=E, y=U, z=-N)
const cx = (min[0] + max[0]) / 2, cy = (-(min[2] + max[2])) / 2, cz = (min[1] + max[1]) / 2;
const hx = (max[0] - min[0]) / 2, hy = (max[2] - min[2]) / 2, hz = (max[1] - min[1]) / 2;
const tileset = {
  asset: { version: '1.1', generator: '3dtiled buildings-mvt-poc', copyright: '© OpenStreetMap contributors, © Overture Maps Foundation (ODbL)' },
  geometricError: 200,
  root: { transform, boundingVolume: { box: [cx, cy, cz, hx, 0, 0, 0, hy, 0, 0, 0, hz] }, geometricError: 0, refine: 'REPLACE', content: { uri: `${z}-${x}-${y}.glb` } },
};
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, `${z}-${x}-${y}.glb`), glb);
writeFileSync(join(OUT, 'tileset.json'), JSON.stringify(tileset, null, 1));

const ms = (v) => `${v.toFixed(0)} ms`;
console.log(JSON.stringify({ tile: `${z}/${x}/${y}`, centre: [+cLon.toFixed(5), +cLat.toFixed(5)], mvtKB: +(bytes.length / 1024).toFixed(1),
  features: featureCount, ...stats, triangles: tris, vertices: vcount, clipWallsSkipped, glbKB: +(glb.length / 1024).toFixed(1),
  timings: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, ms(v)])) }, null, 1));
