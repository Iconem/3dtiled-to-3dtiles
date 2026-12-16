/**
 * dataset-ground.js — where is the ground of a dataset? Read from the dataset's OWN coarse geometry.
 *
 * Shared by the viewer's "snap to ground" (one loaded tileset) and /aggregate's `&snap=` (every dataset
 * of a mosaic, server-side), so both compute the same offset. Browser-safe: fetch + DataView only.
 *
 * Fetch the tileset's top content (the root tile, the implicit root's level-0 tile, or the first tiles
 * under a content-less root, following external tilesets), decode its positions (glb with node
 * transforms and CESIUM_RTC, b3dm with RTC_CENTER, float pnts, the SPZ blob of a KHR_gaussian_splatting
 * tile, quantized positions (KHR_mesh_quantization, pnts POSITION_QUANTIZED); Draco and meshopt glb only when a
 * decoder was given with setGlbDecoder, which the Node side does with gltf-decompress.js), and
 * bin them on a horizontal GRID × GRID grid: each bin's 10th-percentile height estimates the ground
 * there. The top content is a sparse, spatially uniform subsample (Potree/COPC root nodes, a mesh's
 * coarsest LOD), so 8 × 8 bins of a few hundred points each are both populated and robust; 3 × 3
 * mixes a building with its square, 16 × 16 leaves bins with a handful of points.
 *
 * A tileset with no georeference (its root near the origin) is measured where the caller has PUT it: `frame`
 * is the column-major matrix the viewer anchors it with (an ENU basis at the Local Frame's lon/lat/alt, no
 * Z offset), applied above the root transform. Without it such a tileset's metres would be read as ECEF
 * and the "ground" would come out 6 400 km off (seen on a Nexus statue, 2026-11-13).
 */

const A = 6378137.0, E2 = 0.00669437999014, DEG = Math.PI / 180;
const ecefToLlh = (x, y, z) => {
  const b = A * Math.sqrt(1 - E2), ep2 = (A * A - b * b) / (b * b);
  const p = Math.hypot(x, y), th = Math.atan2(A * z, b * p);
  const lat = Math.atan2(z + ep2 * b * Math.sin(th) ** 3, p - E2 * A * Math.cos(th) ** 3);
  const N = A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
  return [Math.atan2(y, x) / DEG, lat / DEG, p / Math.cos(lat) - N];
};

export const GROUND_GRID = 8;

const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
const apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
// 3D Tiles: glTF is Y-up, tiles are Z-up → rotate +90° about X: (x, y, z) → (x, −z, y)
const Y_UP_TO_Z_UP = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
const colM = (t) => (Array.isArray(t) && t.length === 16 ? t : I4);

function trs(n) {
  if (Array.isArray(n.matrix)) return n.matrix;
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (qy * qy + qz * qz)) * sx, 2 * (qx * qy + qz * qw) * sx, 2 * (qx * qz - qy * qw) * sx, 0,
    2 * (qx * qy - qz * qw) * sy, (1 - 2 * (qx * qx + qz * qz)) * sy, 2 * (qy * qz + qx * qw) * sy, 0,
    2 * (qx * qz + qy * qw) * sz, 2 * (qy * qz - qx * qw) * sz, (1 - 2 * (qx * qx + qy * qy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

// An optional decoder for Draco / meshopt glb (async (ArrayBuffer) → ArrayBuffer of a plain glb). Left unset in
// the browser, where such tiles are skipped; the tile server and the bake set it (gltf-decompress.js).
let glbDecoder = null;
export function setGlbDecoder(fn) { glbDecoder = typeof fn === 'function' ? fn : null; }

// accessor component types → [bytes, DataView getter, normalisation divisor (0: not normalisable)]
const COMPONENTS = { 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 0], 5126: [4, 'getFloat32', 0] };

/** Inflate a gzip-compressed buffer (browser and Node 18+ both have DecompressionStream). */
async function gunzip(bytes) {
  const ds = new DecompressionStream('gzip');
  return new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
}

/**
 * Positions of an SPZ v2/v3 payload (KHR_gaussian_splatting_compression_spz_2): a 16-byte header (magic
 * 'NGSP', version, count, shDegree, fractionalBits, flags, reserved) then count × 3 little-endian signed
 * 24-bit fixed-point coordinates. `step` subsamples.
 */
function spzPositions(raw, step) {
  const dv = new DataView(raw);
  if (raw.byteLength < 16 || dv.getUint32(0, true) !== 0x5053474e) return null;
  const count = dv.getUint32(8, true), frac = dv.getUint8(13), scale = 1 / (1 << frac);
  const bytes = new Uint8Array(raw);
  const i24 = (o) => { const v = bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16); return (v & 0x800000 ? v - 0x1000000 : v) * scale; };
  const out = [];
  for (let i = 0; i < count; i += step) { const o = 16 + i * 9; if (o + 9 > raw.byteLength) break; out.push(i24(o), i24(o + 3), i24(o + 6)); }
  return out;
}

/** The bytes of a glTF buffer: a data: URI (base64), or a file beside the glTF (fetched). */
async function gltfBuffer(b, baseUrl, fetchFn) {
  if (!b?.uri) return null;
  if (b.uri.startsWith('data:')) {
    const b64 = b.uri.slice(b.uri.indexOf(',') + 1);
    if (typeof Buffer !== 'undefined') { const n = Buffer.from(b64, 'base64'); return n.buffer.slice(n.byteOffset, n.byteOffset + n.byteLength); }
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }
  return (await fetchFn(new URL(b.uri, baseUrl).href)).arrayBuffer();
}

/** A .glb: the JSON chunk, and buffer 0 = the BIN chunk. */
function glbParts(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) return null;                // 'glTF'
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + jsonLen + 8;
  return { json, buffers: [buf.slice(binStart)] };
}

/** A .gltf (JSON): its buffers from data: URIs or files beside it. */
async function gltfParts(buf, baseUrl, fetchFn) {
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf)));
  if (!json.asset || !json.meshes) return null;
  const buffers = [];
  for (const b of json.buffers ?? []) buffers.push(await gltfBuffer(b, baseUrl, fetchFn).catch(() => null));
  return { json, buffers };
}

async function glbPositions(buf, tileM, out, budget, zUp, baseUrl = null, fetchFn = globalThis.fetch) {
  const first = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  const parts = first[0] === 0x7b || (first[0] === 0xef && first[3] === 0x7b) ? await gltfParts(buf, baseUrl, fetchFn) : glbParts(buf);
  if (!parts) return false;
  const { json, buffers } = parts;
  const compressed = [...(json.extensionsRequired ?? []), ...(json.extensionsUsed ?? [])].some((e) => /draco|meshopt/i.test(e));
  if (compressed) {
    if (!glbDecoder || !glbParts(buf)) return false;
    const plain = await glbDecoder(buf).catch(() => null);
    if (!plain || plain === buf) return false;
    return glbPositions(plain, tileM, out, budget, zUp, null, fetchFn);
  }
  const rtc = json.extensions?.CESIUM_RTC?.center;
  const base = mul(mul(tileM, rtc ? translate(rtc[0], rtc[1], rtc[2]) : I4), zUp ? I4 : Y_UP_TO_Z_UP);
  const scene = json.scenes?.[json.scene ?? 0];
  let found = false;
  const visit = async (ni, parent) => {
    const node = json.nodes[ni];
    const m = mul(parent, trs(node));
    if (node.mesh != null) {
      for (const prim of json.meshes[node.mesh].primitives ?? []) {
        // a splat tile: its positions live in the gzip-compressed SPZ blob, not in an accessor
        const spz = prim.extensions?.KHR_gaussian_splatting?.extensions?.KHR_gaussian_splatting_compression_spz_2 ?? prim.extensions?.KHR_gaussian_splatting_compression_spz_2;
        if (spz && spz.bufferView != null) {
          const sbv = json.bufferViews[spz.bufferView], sb = buffers[sbv.buffer ?? 0];
          const raw = sb ? await gunzip(new Uint8Array(sb, sbv.byteOffset ?? 0, sbv.byteLength)).catch(() => null) : null;
          const count = raw ? new DataView(raw).getUint32(8, true) : 0;
          const pos = raw ? spzPositions(raw, Math.max(1, Math.floor(count / budget))) : null;
          if (pos) { for (let i = 0; i < pos.length; i += 3) out.push(...apply(m, pos[i], pos[i + 1], pos[i + 2])); found = found || pos.length > 0; }
          continue;
        }
        const acc = json.accessors[prim.attributes?.POSITION];
        const comp = acc && COMPONENTS[acc.componentType];
        if (!comp || acc.sparse || acc.bufferView == null) continue;
        const bv = json.bufferViews[acc.bufferView], b = buffers[bv.buffer ?? 0];
        if (!b) continue;
        const dv = new DataView(b);
        // float, or quantized (KHR_mesh_quantization: the node's transform holds the dequantisation)
        const [size, get, norm] = comp;
        const stride = bv.byteStride || Math.ceil((3 * size) / 4) * 4;
        const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
        const read = acc.normalized && norm ? (o) => Math.max(dv[get](o, true) / norm, -1) : (o) => dv[get](o, true);
        const step = Math.max(1, Math.floor(acc.count / budget));
        for (let i = 0; i < acc.count; i += step) {
          const o = off + i * stride;
          if (o + 3 * size > b.byteLength) break;
          out.push(...apply(m, read(o), read(o + size), read(o + 2 * size)));
        }
        found = true;
      }
    }
    for (const c of node.children ?? []) await visit(c, m);
  };
  for (const ni of scene?.nodes ?? []) await visit(ni, base);
  return found;
}

async function contentPositions(buf, tileM, out, budget, zUp, url = null, fetchFn = globalThis.fetch) {
  const dv = new DataView(buf);
  const magic = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
  if (magic === 'glTF' || /^\s*\{/.test(magic) || magic.charCodeAt(0) === 0xfeff) return glbPositions(buf, tileM, out, budget, zUp, url, fetchFn);
  if (magic !== 'b3dm' && magic !== 'pnts') return false;
  const ftJson = dv.getUint32(12, true), ftBin = dv.getUint32(16, true), btJson = dv.getUint32(20, true), btBin = dv.getUint32(24, true);
  const ft = ftJson ? JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 28, ftJson))) : {};
  const rtc = ft.RTC_CENTER;
  const m = rtc ? mul(tileM, translate(rtc[0], rtc[1], rtc[2])) : tileM;
  if (magic === 'b3dm') return glbPositions(buf.slice(28 + ftJson + ftBin + btJson + btBin), m, out, budget, zUp);
  const count = ft.POINTS_LENGTH;
  const step = Math.max(1, Math.floor(count / budget));
  if (ft.POSITION != null) {
    const off = 28 + ftJson + (ft.POSITION.byteOffset ?? 0);
    for (let i = 0; i < count; i += step) {
      out.push(...apply(m, dv.getFloat32(off + i * 12, true), dv.getFloat32(off + i * 12 + 4, true), dv.getFloat32(off + i * 12 + 8, true)));
    }
    return count > 0;
  }
  // quantized: offset + q / 65535 × scale, per axis
  const q = ft.POSITION_QUANTIZED, qo = ft.QUANTIZED_VOLUME_OFFSET, qs = ft.QUANTIZED_VOLUME_SCALE;
  if (q == null || !qo || !qs) return false;                              // Draco pnts: not read
  const off = 28 + ftJson + (q.byteOffset ?? 0);
  for (let i = 0; i < count; i += step) {
    const o = off + i * 6;
    out.push(...apply(m, qo[0] + (dv.getUint16(o, true) / 65535) * qs[0], qo[1] + (dv.getUint16(o + 2, true) / 65535) * qs[1], qo[2] + (dv.getUint16(o + 4, true) / 65535) * qs[2]));
  }
  return count > 0;
}

const isJsonUrl = (abs) => {
  const u = new URL(abs);
  // a wrapper endpoint (/proxy?url=…) names the real resource in its `url` parameter
  return /\.json$/i.test(u.pathname) || (u.pathname.endsWith('/proxy') && /\.json$/i.test((u.searchParams.get('url') ?? '').split('?')[0]));
};

/** Up to `maxFiles` top content files, breadth-first, each with its transform chain and up axis. */
async function topContents(url, maxFiles, fetchFn, frame) {
  const found = [];
  const ts = await (await fetchFn(url)).json();
  const queue = [{ tile: ts.root, base: url, m: mul(colM(frame), colM(ts.root.transform)), zUp: ts.asset?.gltfUpAxis === 'Z' }];
  while (queue.length && found.length < maxFiles) {
    const { tile, base, m, zUp } = queue.shift();
    let uri = tile.content?.uri ?? tile.content?.url ?? tile.contents?.[0]?.uri;   // 1.1: several contents, the first is enough
    if (tile.implicitTiling && uri) uri = uri.replaceAll('{level}', '0').replaceAll('{x}', '0').replaceAll('{y}', '0').replaceAll('{z}', '0');
    if (uri) {
      const abs = new URL(uri, base).href;
      if (isJsonUrl(abs)) {
        const ext = await (await fetchFn(abs)).json();
        queue.push({ tile: ext.root, base: abs, m: mul(m, colM(ext.root.transform)), zUp: ext.asset?.gltfUpAxis === 'Z' });
        continue;
      }
      found.push({ url: abs, m, zUp });
      continue;                                  // the first content level is enough
    }
    for (const c of tile.implicitTiling ? [] : tile.children ?? []) queue.push({ tile: c, base, m: mul(m, colM(c.transform)), zUp });
  }
  found.more = queue.length > 0;                 // stopped at maxFiles with tiles left: the top level was not all read
  return found;
}

/**
 * The positions of a tileset's top content (see the header), Earth-centred metres, flat [x, y, z, …], at most
 * about `budget` points, read from up to `maxFiles` files. Empty when nothing readable was found. `complete` is
 * false when the top content level has more files than `maxFiles` (the points then cover only part of it).
 */
export async function datasetTopPositions(tilesetUrl, { budget = 60000, maxFiles = 4, concurrency = 4, fetch: fetchFn = globalThis.fetch, frame = null } = {}) {
  const files = await topContents(tilesetUrl, maxFiles, fetchFn, frame);
  const pts = [];
  const queue = files.slice();
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) {
      const f = queue.shift();
      try {
        const buf = await (await fetchFn(f.url)).arrayBuffer();
        const mine = [];
        await contentPositions(buf, f.m, mine, Math.ceil(budget / files.length), f.zUp, f.url, fetchFn);
        for (const v of mine) pts.push(v);
      } catch { /* one unreadable tile is not fatal */ }
    }
  }));
  pts.files = files.length;
  pts.complete = !files.more;
  return pts;
}

/**
 * Ground samples of a tileset: [{ lon, lat, h, top, cell, n }] — each bin's 10th-percentile point (h) and its
 * 90th-percentile height (top), ellipsoidal heights, and the bin's width in metres. The bin seen from below (h)
 * and from above (top): where the two agree it holds a single surface, open ground (offsetFromSamples).
 * Null when nothing readable was found.
 */
export async function datasetGroundSamples(tilesetUrl, { grid = GROUND_GRID, budget = 60000, fetch: fetchFn = globalThis.fetch, frame = null } = {}) {
  const pts = await datasetTopPositions(tilesetUrl, { budget, maxFiles: 4, fetch: fetchFn, frame });
  if (pts.length < 30) return null;

  let cx = 0, cy = 0, cz = 0;
  const n = pts.length / 3;
  for (let i = 0; i < pts.length; i += 3) { cx += pts[i]; cy += pts[i + 1]; cz += pts[i + 2]; }
  cx /= n; cy /= n; cz /= n;
  const [lon0, lat0] = ecefToLlh(cx, cy, cz);
  const lo = lon0 * DEG, la = lat0 * DEG;
  const E = [-Math.sin(lo), Math.cos(lo), 0];
  const N = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const e = new Float64Array(n), no = new Float64Array(n);
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (let i = 0; i < n; i++) {
    const dx = pts[3 * i] - cx, dy = pts[3 * i + 1] - cy, dz = pts[3 * i + 2] - cz;
    e[i] = dx * E[0] + dy * E[1] + dz * E[2];
    no[i] = dx * N[0] + dy * N[1] + dz * N[2];
    minE = Math.min(minE, e[i]); maxE = Math.max(maxE, e[i]); minN = Math.min(minN, no[i]); maxN = Math.max(maxN, no[i]);
  }
  const bins = new Map();
  const w = (maxE - minE) / grid || 1, hgt = (maxN - minN) / grid || 1;
  for (let i = 0; i < n; i++) {
    const bx = Math.min(grid - 1, Math.floor((e[i] - minE) / w)), by = Math.min(grid - 1, Math.floor((no[i] - minN) / hgt));
    const k = by * grid + bx;
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(i);
  }
  const out = [];
  for (const idx of bins.values()) {
    if (idx.length < 3) continue;
    const hs = idx.map((i) => ({ i, h: ecefToLlh(pts[3 * i], pts[3 * i + 1], pts[3 * i + 2])[2] })).sort((a, b) => a.h - b.h);
    const pick = hs[Math.floor(0.1 * (hs.length - 1))];
    const top = hs[Math.floor(0.9 * (hs.length - 1))].h;
    const [lon, lat, h] = ecefToLlh(pts[3 * pick.i], pts[3 * pick.i + 1], pts[3 * pick.i + 2]);
    out.push({ lon, lat, h, top, cell: Math.max(w, hgt), n: idx.length });
  }
  return out.length ? out : null;
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
// A bin is one surface when its top and its bottom are at most this far apart: 1.5 m, plus a slope allowance of
// 0.15 m per metre of bin width (8.5°), the rule of the Blender add-on's Match Height to Terrain (height_match.py).
export const OPEN_THIN_M = 1.5;
export const OPEN_SLOPE = 0.15;
// Open ground decides when at least this many bins, and this share of the measured ones, are open.
export const OPEN_MIN = 3;
export const OPEN_SHARE = 0.1;

/**
 * The Z offset that puts a dataset (or every dataset of a scene, their samples put together) on the terrain.
 *
 * The method of the Blender add-on's Match Height to Terrain: each bin is read from below (its low points, `h`) and
 * from above (`top`). Where the two agree the bin holds a single surface, open ground (a square, a street, a field),
 * and there `terrain − ground` is the offset: its median over the open bins. Under a roof, a canopy or over a
 * basement the two disagree, and those bins are left out. A raster terrain is a single surface everywhere; a terrain
 * read both ways (`terrainTop`, the rendered Google 3D) must agree too.
 *
 * Without enough open ground (a building scanned alone, a statue), the 70th percentile of `terrain − ground` over all
 * bins, as before: bins on roofs or canopy give smaller differences, below-ground noise larger ones.
 */
export function offsetFromSamples(samples, terrain, terrainTop = null) {
  const rows = [];
  samples.forEach((s, i) => {
    const t = terrain[i];
    if (t == null || !Number.isFinite(t) || !Number.isFinite(s.h)) return;
    const thin = OPEN_THIN_M + OPEN_SLOPE * (s.cell ?? 0);
    const tt = terrainTop?.[i];
    const open = Number.isFinite(s.top) && s.top - s.h <= thin && (tt == null || !Number.isFinite(tt) || tt - t <= thin);
    rows.push({ d: t - s.h, open });
  });
  if (rows.length < 3) return null;
  const open = rows.filter((r) => r.open).map((r) => r.d);
  const d = rows.map((r) => r.d).sort((a, b) => a - b);
  if (open.length >= Math.max(OPEN_MIN, OPEN_SHARE * rows.length)) {
    const o = [...open].sort((a, b) => a - b);
    return { dz: median(o), used: rows.length, open: o.length, by: 'open ground', spread: o[o.length - 1] - o[0] };
  }
  return { dz: d[Math.floor(0.7 * (d.length - 1))], used: rows.length, open: open.length, by: 'low bins', spread: d[d.length - 1] - d[0] };
}

/**
 * One offset for several datasets of the same scene: their samples measured together (offsetFromSamples), each moved
 * first by what it has already been lifted (`lift`, a placement along the up), so the result is the move left to do.
 * `parts`: [{ samples, terrain, lift? }]. Null when the scene has too little to measure.
 */
export function sceneOffsetFromSamples(parts) {
  const samples = [], terrain = [];
  for (const { samples: ss, terrain: tt, lift = 0 } of parts) {
    if (!ss || !tt) continue;
    ss.forEach((s, i) => { samples.push({ ...s, h: s.h + lift, top: s.top == null ? s.top : s.top + lift }); terrain.push(tt[i]); });
  }
  const r = offsetFromSamples(samples, terrain);
  return r && { ...r, datasets: parts.filter((p) => p.samples && p.terrain).length };
}
