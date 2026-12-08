/**
 * aggregate-footprint.js — a dataset's ground outline that follows its DATA, not its root box.
 *
 * The root bounding volume of a national dataset is the union of its children: a 600 km rectangle for
 * the 25 urban cores of PNOA, a cube three times the size of Finland for a COPC overview. A coverage
 * map wants where the data is. So the outline is read a few levels down the dataset's own tree:
 *
 *   1. walk the tree breadth first, one level at a time, and stop at the deepest level that has at
 *      most `maxNodes` (512) tiles. A tile without children stays as it is in the deeper levels.
 *      External tilesets (`content.uri` → another tileset.json) and implicit tiling (subtree files:
 *      tile availability, then the child subtrees they say exist) are followed within a request budget
 *      (`maxRequests`, 40 by default), largest tiles first. Every format goes through the same walk: a
 *      3D Tiles child is read as it is, the I3S, COPC, EPT and Potree ones as the 3D Tiles that this
 *      server's /stream makes of them (node pages' oriented boxes, hierarchy node boxes).
 *   2. each tile's ground outline (a box's 8 corners, a region's rectangle, a sphere's 16-gon only when a
 *      tile has nothing better) is painted on a raster grid of ~128 cells along its longer side, holes
 *      are filled, the grid is grown by one cell (so the outline contains the tiles), and every
 *      connected patch is traced and simplified (Douglas–Peucker, 1.5 cells, coarser until a ring has at
 *      most 40 vertices and all rings about 240) into a ring.
 *   3. patches under 0.1 % of the total area are dropped (up to 48 rings are kept, largest first), and
 *      so are, with `strays: true` (the bake sets it for COPC, EPT and Potree), additive leaves 3 or
 *      more levels shallower than the level read: a COPC whose header bounds were blown up by a few
 *      stray points keeps one shallow node out there, which is not data anyone should see on a map.
 *
 * `dataFootprint` returns `{ rings, nodes, level, requests, spheresOnly }`: `rings` are closed [lon, lat] rings,
 * counter-clockwise, largest first; `spheresOnly` when every tile read had only a sphere (the outline is then
 * a union of circles: `geometryFootprint`, below, reads the top tile's vertices instead); `null` when the tree
 * gives nothing on the globe.
 */
import { ecefToLlh } from '../core/index.js';
import { datasetTopPositions, setGlbDecoder } from '../core/dataset-ground.js';

const DEG = Math.PI / 180;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// ── matrices (column-major 4×4, as 3D Tiles writes them) ────────────────────────────────────────
const mul = (a, b) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
};
const apply = (T, p) => [0, 1, 2].map((k) => T[k] * p[0] + T[4 + k] * p[1] + T[8 + k] * p[2] + T[12 + k]);
const okMatrix = (t) => Array.isArray(t) && t.length === 16 && t.every(Number.isFinite);

// ── one tile's ground outline: [lon, lat] points (a convex hull is taken later) ────────────────
/** Ground points of a bounding volume in the frame `T` (ignored for a region), or null when it is not on the globe. */
export function groundPoints(bv, T = IDENTITY) {
  if (bv?.region?.length >= 4) {
    const [w, s, e, n] = bv.region.map((v) => v / DEG);
    if (![w, s, e, n].every(Number.isFinite)) return null;
    return [[w, s], [e, s], [e, n], [w, n]];
  }
  if (bv?.box?.length === 12) {
    const b = bv.box, pts = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const p = apply(T, [0, 1, 2].map((k) => b[k] + sx * b[3 + k] + sy * b[6 + k] + sz * b[9 + k]));
      if (!(Math.hypot(...p) > 1e6)) return null;          // a local frame (or NaN): not on the globe
      const [lon, lat] = ecefToLlh(p[0], p[1], p[2]);
      pts.push([lon, lat]);
    }
    return pts;
  }
  if (bv?.sphere?.length === 4) {
    const [x, y, z, r0] = bv.sphere;
    const c = apply(T, [x, y, z]);
    const scale = Math.max(Math.hypot(T[0], T[1], T[2]), Math.hypot(T[4], T[5], T[6]), Math.hypot(T[8], T[9], T[10]));
    const r = r0 * scale;
    // a sphere wider than a couple of thousand km is no outline at all
    if (!(Math.hypot(...c) > 1e6) || !(r > 0) || r > 2e6) return null;
    const [lon, lat] = ecefToLlh(c[0], c[1], c[2]);
    // east and north at the centre
    const e = [-Math.sin(lon * DEG), Math.cos(lon * DEG), 0];
    const n = [-Math.sin(lat * DEG) * Math.cos(lon * DEG), -Math.sin(lat * DEG) * Math.sin(lon * DEG), Math.cos(lat * DEG)];
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      const p = [0, 1, 2].map((k) => c[k] + ca * e[k] + sa * n[k]);
      const [plon, plat] = ecefToLlh(p[0], p[1], p[2]);
      pts.push([plon, plat]);
    }
    return pts;
  }
  return null;
}

/** Monotone-chain convex hull of [x, y] points, counter-clockwise, not closed. */
export function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half(pts.slice().reverse())];
}

// ── implicit tiling ─────────────────────────────────────────────────────────────────────────────
function subdivide(bv, scheme, L, x, y, z) {
  const n = 2 ** L;
  if (bv.region) {
    const [w, s, e, nn, h0, h1] = bv.region;
    const dx = (e - w) / n, dy = (nn - s) / n;
    if (scheme === 'OCTREE') { const dz = (h1 - h0) / n; return { region: [w + x * dx, s + y * dy, w + (x + 1) * dx, s + (y + 1) * dy, h0 + z * dz, h0 + (z + 1) * dz] }; }
    return { region: [w + x * dx, s + y * dy, w + (x + 1) * dx, s + (y + 1) * dy, h0, h1] };
  }
  if (bv.box) {
    const b = bv.box, u = b.slice(3, 6), v = b.slice(6, 9), w = b.slice(9, 12);
    const fx = (2 * x + 1) / n - 1, fy = (2 * y + 1) / n - 1, fz = scheme === 'OCTREE' ? (2 * z + 1) / n - 1 : 0;
    const wz = scheme === 'OCTREE' ? 1 / n : 1;
    return { box: [
      ...[0, 1, 2].map((k) => b[k] + fx * u[k] + fy * v[k] + fz * w[k]),
      ...u.map((c) => c / n), ...v.map((c) => c / n), ...w.map((c) => c * wz),
    ] };
  }
  return null;
}

const morton = (x, y, z, octree) => {
  let m = 0, bit = 0;
  for (let i = 0; i < 16; i++) {
    m += ((x >> i) & 1) * 2 ** bit++;
    m += ((y >> i) & 1) * 2 ** bit++;
    if (octree) m += ((z >> i) & 1) * 2 ** bit++;
  }
  return m;
};

/** Parse a subtree (binary `.subtree` or JSON) → `{ tile(i), child(i) }`: tile and child-subtree availability, or null. */
async function readSubtree(buf, url, fetchBin) {
  let json, bin = null;
  const u8 = new Uint8Array(buf);
  if (u8[0] === 0x73 && u8[1] === 0x75 && u8[2] === 0x62 && u8[3] === 0x74) {   // 'subt'
    const dv = new DataView(buf);
    const jsonLen = Number(dv.getBigUint64(8, true)), binLen = Number(dv.getBigUint64(16, true));
    json = JSON.parse(new TextDecoder().decode(u8.subarray(24, 24 + jsonLen)));
    if (binLen) bin = u8.subarray(24 + jsonLen, 24 + jsonLen + binLen);
  } else json = JSON.parse(new TextDecoder().decode(u8));
  const external = new Map();
  const bits = async (a) => {
    if (!a) return () => false;
    if (a.constant != null) return () => a.constant === 1;
    const bvw = json.bufferViews?.[a.bitstream ?? a.bufferView];
    if (!bvw) return () => false;
    const b = bvw.buffer ?? 0, buffer = json.buffers?.[b];
    let data = bin;
    if (buffer?.uri) {
      if (!external.has(b)) external.set(b, fetchBin(new URL(buffer.uri, url).href).then((x) => new Uint8Array(x)));
      data = await external.get(b);
    }
    if (!data) return () => false;
    const v = data.subarray(bvw.byteOffset ?? 0, (bvw.byteOffset ?? 0) + bvw.byteLength);
    return (i) => ((v[i >> 3] >> (i & 7)) & 1) === 1;
  };
  if (!json.tileAvailability) return null;
  return { tile: await bits(json.tileAvailability), child: await bits(json.childSubtreeAvailability) };
}

/** The subtree a tile roots, if any: an implicit root, or a stub this walk made at a subtree boundary. */
function subtreeRootOf(t) {
  if (t.__sub) return t.__sub;
  const it = t.implicitTiling || t.extensions?.['3DTILES_implicit_tiling'];
  if (!it?.subtrees?.uri || !(t.boundingVolume?.box || t.boundingVolume?.region)) return null;
  return { it, rootBv: t.boundingVolume, refine: t.refine, L: 0, x: 0, y: 0, z: 0 };
}

/**
 * The tiles of one subtree of an implicit tileset, as explicit children of its root tile (the levels it
 * covers, capped so the tree stays bounded). A tile on its last level whose child subtrees exist gets
 * them as children: stubs, each one more subtree to fetch at the next level of the walk.
 */
async function implicitChildren(sub, baseUrl, fetchBin, maxNodes) {
  const { it, rootBv } = sub;
  const scheme = it.subdivisionScheme, octree = scheme === 'OCTREE', N = octree ? 8 : 4;
  const fill = (tpl) => tpl.replace(/\{level\}/g, sub.L).replace(/\{x\}/g, sub.x).replace(/\{y\}/g, sub.y).replace(/\{z\}/g, sub.z);
  const subUrl = resolveUrl(fill(it.subtrees.uri), baseUrl);
  const avail = await readSubtree(await fetchBin(subUrl), subUrl, fetchBin);
  if (!avail) return null;
  const levels = Math.max(1, Math.min(it.subtreeLevels ?? 1, (it.availableLevels ?? Infinity) - sub.L));
  // cap the levels so the tree we build stays bounded (an octree subtree of 8 levels is 2 million tiles)
  let capLevels = 1;
  for (let L = 1; L < levels; L++) {
    let n = 0;
    const offset = (N ** L - 1) / (N - 1), total = N ** L;
    if (total > 1 << 22) break;
    for (let i = 0; i < total; i++) if (avail.tile(offset + i)) n++;
    if (n > maxNodes * 8) break;
    capLevels = L + 1;
  }
  const lastLevel = capLevels === levels && sub.L + levels < (it.availableLevels ?? Infinity);
  const tileAt = (l, x, y, z) => {
    const G = sub.L + l, gx = sub.x * 2 ** l + x, gy = sub.y * 2 ** l + y, gz = sub.z * 2 ** l + z;
    return { G, gx, gy, gz, tile: { boundingVolume: subdivide(rootBv, scheme, G, gx, gy, gz), refine: sub.refine } };
  };
  const root = (function build(l, x, y, z) {
    const { tile } = tileAt(l, x, y, z);
    const kids = [];
    for (let b = 0; b < N; b++) {
      const cx = 2 * x + (b & 1), cy = 2 * y + ((b >> 1) & 1), cz = octree ? 2 * z + ((b >> 2) & 1) : 0;
      if (l + 1 < capLevels) {
        if (avail.tile((N ** (l + 1) - 1) / (N - 1) + morton(cx, cy, cz, octree))) kids.push(build(l + 1, cx, cy, cz));
      } else if (l + 1 === levels && lastLevel && avail.child(morton(cx, cy, cz, octree))) {
        const c = tileAt(l + 1, cx, cy, cz);
        kids.push({ ...c.tile, __sub: { it, rootBv, refine: sub.refine, L: c.G, x: c.gx, y: c.gy, z: c.gz } });
      }
    }
    if (kids.length) tile.children = kids;
    else if (l + 1 === capLevels && capLevels < levels) tile.__more = true;     // capped: not a leaf
    return tile;
  })(0, 0, 0, 0);
  return root.children || [];
}

// ── URLs ────────────────────────────────────────────────────────────────────────────────────────
/** A child URI against its tileset's URL; the parent's query is carried to a relative child that has none (as CesiumJS does). */
function resolveUrl(uri, base) {
  const u = new URL(uri, base);
  const b = new URL(base);
  if (!/^[a-z]+:/i.test(uri) && !u.search && b.search && u.origin === b.origin) u.search = b.search;
  return u.href;
}
const isTilesetUri = (uri) => /\.json($|[?#])/i.test(uri) || /\/stream\/(i3s|ept|copc|potree)\/[^?]*\.json/.test(uri) || /[?&]f=json\b/.test(uri);
const contentUri = (t) => t.content?.uri ?? t.content?.url;

/** A tile with nothing below it: no children, no external tileset, no subtree. */
const isLeaf = (t) => !t.children?.length && !t.__more && !subtreeRootOf(t) && !(contentUri(t) && isTilesetUri(contentUri(t)));

function hullArea(points) {
  const h = convexHull(points);
  let a = 0;
  for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

// ── the walk ────────────────────────────────────────────────────────────────────────────────────
/**
 * The deepest level of a tileset's tree with at most `maxNodes` tiles, following external tilesets and
 * implicit subtrees within `maxRequests` (the root tileset counts as one), the largest tiles first. A
 * tile left for want of budget stays a candidate at the next level. Each node is
 * `{ points, depth, leaf, add }`, `points` its ground outline.
 */
export async function frontierNodes(rootUrl, { maxNodes = 512, maxRequests = 40, concurrency = 3, timeoutMs = 60000, fetchImpl = fetch } = {}) {
  let requests = 0;
  const get = async (url, kind) => {
    requests++;
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error(`fetch ${url.slice(0, 120)} → ${r.status}`);
    return kind === 'bin' ? r.arrayBuffer() : r.json();
  };
  const fetchBin = (u) => get(u, 'bin');
  const ts = await get(rootUrl, 'json');
  if (!ts?.root) throw new Error('not a tileset (no root)');
  const item = (tile, parentT, base, depth, parentAdd) => {
    const T = okMatrix(tile.transform) ? mul(parentT, tile.transform) : parentT;
    const refine = (tile.refine || (parentAdd ? 'ADD' : 'REPLACE')).toUpperCase();
    return { tile, T, base, depth, add: refine === 'ADD' };
  };
  let level = [item(ts.root, IDENTITY, rootUrl, 0, false)];
  let finalDepth = 0;
  for (;;) {
    // what each node of this level becomes one level down
    const fetchers = [];
    let estimate = 0;
    for (const n of level) {
      const t = n.tile;
      if (n.frozen) { estimate += 1; continue; }
      if (t.children?.length) { estimate += t.children.length; continue; }
      if (subtreeRootOf(t) || (contentUri(t) && isTilesetUri(contentUri(t)))) fetchers.push(n);
      estimate += 1;
    }
    if (estimate > maxNodes) break;
    const budget = Math.max(0, maxRequests - requests);
    const area = (n) => { const p = groundPoints(n.tile.boundingVolume, n.T); return p ? hullArea(p) : 0; };
    const chosen = new Set(fetchers.map((n) => [n, area(n)]).sort((a, b) => b[1] - a[1]).slice(0, budget).map(([n]) => n));
    const expanded = new Map();
    const queue = [...chosen];
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length) {
        const n = queue.shift();
        const t = n.tile;
        try {
          const sub = subtreeRootOf(t);
          if (sub) {
            const kids = await implicitChildren(sub, n.base, fetchBin, maxNodes);
            if (kids?.length) expanded.set(n, kids.map((k) => ({ tile: k, T: n.T, base: n.base, depth: n.depth + 1, add: n.add })));
          } else {
            const url = resolveUrl(contentUri(t), n.base);
            const ext = await get(url, 'json');
            if (ext?.root) {
              // the external root stands in the place of the tile that points at it
              const r = item(ext.root, n.T, url, n.depth, n.add);
              expanded.set(n, r.tile.children?.length ? r.tile.children.map((c) => item(c, r.T, url, n.depth + 1, r.add)) : [r]);
            }
          }
        } catch { /* a dead external stays as its parent tile */ }
      }
    }));
    const next = [];
    let changed = false;
    for (const n of level) {
      const t = n.tile;
      if (n.frozen) { next.push(n); continue; }
      if (t.children?.length) { for (const c of t.children) next.push(item(c, n.T, n.base, n.depth + 1, n.add)); changed = true; continue; }
      const e = expanded.get(n);
      if (e) { next.push(...e); changed = true; continue; }
      // left for want of budget: it stays a candidate, the largest first, at the next level
      if (fetchers.includes(n) && !chosen.has(n)) { next.push(n); continue; }
      next.push({ ...n, frozen: true });
    }
    if (!changed || next.length > maxNodes) break;
    level = next;
    finalDepth++;
  }
  const nodes = [];
  for (const n of level) {
    const points = groundPoints(n.tile.boundingVolume, n.T);
    const bv = n.tile.boundingVolume ?? {};
    if (points && points.every((p) => p.every(Number.isFinite))) nodes.push({ points, depth: n.depth, leaf: isLeaf(n.tile), add: n.add, sphere: !bv.box && !bv.region });
  }
  return { nodes, level: finalDepth, requests };
}

// ── raster union → rings ────────────────────────────────────────────────────────────────────────
/**
 * The union of convex [lon, lat] outlines as rings: painted on a grid of ~`cells` (128) along the longer
 * side (lon scaled by cos(lat)), holes filled, grown by one cell, traced and simplified. Closed rings,
 * counter-clockwise, largest first, patches under `minFraction` of the total dropped, at most `maxRings`.
 */
export function unionOutlines(polys, { cells = 128, minFraction = 1e-3, maxRings = 48, maxPoints = 40, maxTotalPoints = 240 } = {}) {
  let hulls = polys.map(convexHull).filter((h) => h.length >= 3);
  if (!hulls.length) return [];
  // across the antimeridian: work in 0..360
  const lons = hulls.flat().map((p) => p[0]);
  const wrap = Math.max(...lons) - Math.min(...lons) > 180;
  if (wrap) hulls = hulls.map((h) => h.map(([x, y]) => [x < 0 ? x + 360 : x, y]));
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (const h of hulls) for (const [x, y] of h) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  const k = Math.cos(((s + n) / 2) * DEG) || 1e-6;          // lon degrees → "lat-degree" units
  const spanX = (e - w) * k, spanY = n - s;
  const cell = Math.max(spanX, spanY, 1e-9) / cells;
  const W = Math.max(1, Math.ceil(spanX / cell)) + 4, H = Math.max(1, Math.ceil(spanY / cell)) + 4;
  const x0 = w - (2 * cell) / k, y0 = s - 2 * cell;
  const gx = (lon) => ((lon - x0) * k) / cell, gy = (lat) => (lat - y0) / cell;
  const grid = new Uint8Array(W * H);
  for (const h of hulls) {
    const P = h.map(([x, y]) => [gx(x), gy(y)]);
    const ys = P.map((p) => p[1]);
    const r0 = Math.max(0, Math.floor(Math.min(...ys))), r1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
    let painted = false;
    for (let r = r0; r <= r1; r++) {
      const yc = r + 0.5;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) {
          const x = a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
          lo = Math.min(lo, x); hi = Math.max(hi, x);
        }
      }
      if (lo > hi) continue;
      const c0 = Math.max(0, Math.ceil(lo - 0.5)), c1 = Math.min(W - 1, Math.floor(hi - 0.5));
      for (let c = c0; c <= c1; c++) { grid[r * W + c] = 1; painted = true; }
    }
    if (!painted) {                                           // thinner than a cell: its centre's cell
      const cx = Math.min(W - 1, Math.max(0, Math.floor(P.reduce((a, p) => a + p[0], 0) / P.length)));
      const cy = Math.min(H - 1, Math.max(0, Math.floor(P.reduce((a, p) => a + p[1], 0) / P.length)));
      grid[cy * W + cx] = 1;
    }
  }
  // grow by one cell (8-neighbourhood): the outline then contains every tile it was painted from
  const grown = new Uint8Array(W * H);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (!grid[r * W + c]) continue;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < H && cc >= 0 && cc < W) grown[rr * W + cc] = 1;
    }
  }
  // fill holes: empty cells not reachable from the border
  const outside = new Uint8Array(W * H), stack = [];
  for (let c = 0; c < W; c++) stack.push(c, (H - 1) * W + c);
  for (let r = 0; r < H; r++) stack.push(r * W, r * W + W - 1);
  while (stack.length) {
    const i = stack.pop();
    if (outside[i] || grown[i]) continue;
    outside[i] = 1;
    const r = (i / W) | 0, c = i % W;
    if (r > 0) stack.push(i - W);
    if (r < H - 1) stack.push(i + W);
    if (c > 0) stack.push(i - 1);
    if (c < W - 1) stack.push(i + 1);
  }
  const filled = (r, c) => r >= 0 && r < H && c >= 0 && c < W && !outside[r * W + c];
  // boundary edges, filled cell on the left (counter-clockwise outer rings, y up)
  const V = W + 1, out = new Map();
  const add = (a, b) => { let l = out.get(a); if (!l) out.set(a, (l = [])); l.push(b); };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (!filled(r, c)) continue;
    const v00 = r * V + c, v10 = r * V + c + 1, v01 = (r + 1) * V + c, v11 = (r + 1) * V + c + 1;
    if (!filled(r - 1, c)) add(v00, v10);   // bottom edge, going east
    if (!filled(r, c + 1)) add(v10, v11);   // right edge, going north
    if (!filled(r + 1, c)) add(v11, v01);   // top edge, going west
    if (!filled(r, c - 1)) add(v01, v00);   // left edge, going south
  }
  const rings = [];
  for (const [start] of out) {
    while (out.get(start)?.length) {
      const ring = [start];
      let prev = start, cur = out.get(start).pop();
      while (cur !== start) {
        ring.push(cur);
        const l = out.get(cur);
        if (!l?.length) break;
        // at a pinch (two cells touching at a corner) take the left turn: keeps the cell we came along
        let j = 0;
        if (l.length > 1) {
          const dIn = [(cur % V) - (prev % V), ((cur / V) | 0) - ((prev / V) | 0)];
          j = l.findIndex((nx) => { const d = [(nx % V) - (cur % V), ((nx / V) | 0) - ((cur / V) | 0)]; return dIn[0] * d[1] - dIn[1] * d[0] > 0; });
          if (j < 0) j = 0;
        }
        prev = cur; cur = l.splice(j, 1)[0];
      }
      if (ring.length >= 4) rings.push(ring.map((v) => [v % V, (v / V) | 0]));
    }
  }
  const area = (R) => { let a = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  let outer = rings.map((R) => ({ R, a: area(R) })).filter((x) => x.a > 0).sort((a, b) => b.a - a.a);
  const total = outer.reduce((t, x) => t + x.a, 0);
  outer = outer.filter((x, i) => i === 0 || x.a >= minFraction * total).slice(0, maxRings);
  // each ring to at most `maxPoints` vertices, and all of them to about `maxTotalPoints`: the tolerance (in cells)
  // doubles until it fits. A coverage map needs the shape, not the staircase of the grid.
  const budget = Math.max(8, Math.min(maxPoints, Math.floor(maxTotalPoints / outer.length)));
  return outer.map(({ R }) => {
    let tol = 1.5, simple = simplifyRing(R, tol);
    while (simple.length > budget && tol < 64) simple = simplifyRing(R, (tol *= 2));
    const ll = simple.map(([c, r]) => {
      let lon = x0 + (c * cell) / k;
      const lat = y0 + r * cell;
      if (wrap && lon > 180) lon -= 360;
      return [+lon.toFixed(6), +Math.max(-90, Math.min(90, lat)).toFixed(6)];
    });
    return [...ll, ll[0]];
  });
}

/** Douglas–Peucker on a closed ring (not closed on input), at least a triangle out. */
function simplifyRing(R, tol) {
  // drop collinear points first (the staircase of a grid has many)
  const pts = R.filter((p, i) => {
    const a = R[(i - 1 + R.length) % R.length], b = R[(i + 1) % R.length];
    return (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]) !== 0;
  });
  if (pts.length <= 4) return pts.length >= 3 ? pts : R;
  // split at the point farthest from the first one
  let far = 0, d = -1;
  for (let i = 1; i < pts.length; i++) { const dd = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (dd > d) { d = dd; far = i; } }
  const dp = (list) => {
    if (list.length <= 2) return list;
    const [a, b] = [list[0], list[list.length - 1]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-12;
    let idx = 0, dm = -1;
    for (let i = 1; i < list.length - 1; i++) {
      const p = list[i];
      const dist = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L;
      if (dist > dm) { dm = dist; idx = i; }
    }
    if (dm <= tol) return [a, b];
    const left = dp(list.slice(0, idx + 1)), right = dp(list.slice(idx));
    return [...left.slice(0, -1), ...right];
  };
  const first = dp(pts.slice(0, far + 1)), second = dp([...pts.slice(far), pts[0]]);
  const out = [...first.slice(0, -1), ...second.slice(0, -1)];
  return out.length >= 3 ? out : pts;
}

// ── sizes and sanity ────────────────────────────────────────────────────────────────────────────
/** East–west and north–south extent of rings, in km (an equirectangular estimate, good to a few %). */
export function ringsExtentKm(rings) {
  let pts = rings.flat();
  if (!pts.length) return [0, 0];
  const lons = pts.map((p) => p[0]);
  if (Math.max(...lons) - Math.min(...lons) > 180) pts = pts.map(([x, y]) => [x < 0 ? x + 360 : x, y]);
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [(e - w) * 111.32 * Math.cos(((s + n) / 2) * DEG), (n - s) * 110.57];
}

/** Area of rings in km² (on a sphere of the Earth's mean radius; a ring's orientation ignored). */
export function ringsAreaKm2(rings) {
  const R = 6371.0088;
  let total = 0;
  for (const ring of rings) {
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [l1, p1] = ring[i], [l2, p2] = ring[i + 1];
      let dl = l2 - l1;
      if (dl > 180) dl -= 360;
      if (dl < -180) dl += 360;
      a += dl * DEG * (2 + Math.sin(p1 * DEG) + Math.sin(p2 * DEG));
    }
    total += Math.abs((a * R * R) / 2);
  }
  return total;
}

/**
 * A footprint is believable when it is on the planet, under 5 000 km either way (no dataset here is a
 * continent), and no wider than the dataset's bounding sphere allows (1.25 × its diameter, + 1 km for
 * an outline grown by a grid cell). `sphere` null skips that last test.
 */
export function saneFootprint(rings, sphere) {
  if (!rings?.length || !rings.every((r) => r.length >= 4 && r.every((p) => p.length === 2 && p.every(Number.isFinite) && Math.abs(p[1]) <= 90))) return false;
  const [ew, ns] = ringsExtentKm(rings);
  if (ew > 5000 || ns > 5000) return false;
  const r = sphere?.[3];
  if (Number.isFinite(r) && r > 0) {
    const limit = ((2 * r) / 1000) * 1.25 + 1;
    if (ew > limit || ns > limit) return false;
  }
  return true;
}

const closeRing = (h) => { const r = h.map(([x, y]) => [+x.toFixed(6), +y.toFixed(6)]); return [...r, r[0]]; };

/**
 * The data-following footprint of a tileset (any URL whose answer is 3D Tiles, /stream included):
 * `{ rings, nodes, level, requests }`, or null when the tree gives nothing on the globe.
 */
export async function dataFootprint(url, opts = {}) {
  const { nodes, level, requests } = await frontierNodes(url, opts);
  if (!nodes.length) return null;
  // an additive tree (point clouds): a leaf 3+ levels above the level read holds a few stray points
  const deepest = Math.max(...nodes.map((n) => n.depth));
  let kept = opts.strays ? nodes.filter((n) => !(n.add && n.leaf && deepest - n.depth >= 3)) : nodes;
  if (!kept.length) kept = nodes;
  const rings = kept.length === 1 ? [closeRing(convexHull(kept[0].points))] : unionOutlines(kept.map((n) => n.points), opts);
  return rings.length ? { rings, nodes: kept.length, level, requests, spheresOnly: kept.every((n) => n.sphere) } : null;
}

/** One ring for readers that expect a single one: the ring itself, or the convex hull of several. */
export function singleRing(rings) {
  if (rings.length === 1) return rings[0];
  return closeRing(convexHull(rings.flatMap((r) => r.slice(0, -1))));
}

// ── from the top tile's geometry ────────────────────────────────────────────────────────────────
let decoderSet = false;
async function ensureGlbDecoder() {
  if (decoderSet) return;
  decoderSet = true;
  const { decompressGlb } = await import('../core/gltf-decompress.js');
  // geometry only: KTX2 textures stay as they are (their transcode is most of a decode's cost)
  setGlbDecoder(async (ab) => {
    const { glb } = await decompressGlb(new Uint8Array(ab), { texFormat: 'ktx2' });
    return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
  });
}

const percentile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

/**
 * The footprint of a tileset (any URL whose answer is 3D Tiles) from its GEOMETRY: the vertices of the topmost
 * tiles that have content (the root's, or the first level's; b3dm, pnts, glb, Draco and meshopt included),
 * the convex hull of their [lon, lat], the 0.1 % most outlying points on either side of each axis left out.
 * For a tree that gives only spheres, or a root box much larger than its data. `{ rings: [ring], heights:
 * [min, max], points, files }`, or null when nothing readable was found or when the top level has more than
 * `maxFiles` (128) files (a hull of part of it would be wrong).
 */
export async function geometryFootprint(url, { fetchImpl = fetch, timeoutMs = 60000, budget = 60000, maxFiles = 128, concurrency = 6 } = {}) {
  await ensureGlbDecoder();
  const get = async (u) => {
    const r = await fetchImpl(u, { signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error(`fetch ${String(u).slice(0, 120)} → ${r.status}`);
    return r;
  };
  const pts = await datasetTopPositions(url, { budget, maxFiles, concurrency, fetch: get });
  if (!pts.complete || pts.length < 9) return null;
  const llh = [];
  for (let i = 0; i < pts.length; i += 3) {
    if (Math.hypot(pts[i], pts[i + 1], pts[i + 2]) < 6e6) continue;          // not on the globe
    const p = ecefToLlh(pts[i], pts[i + 1], pts[i + 2]);
    if (p.every(Number.isFinite)) llh.push(p);
  }
  if (llh.length < 3) return null;
  // across the antimeridian: work in 0..360
  const lons = llh.map((p) => p[0]);
  if (Math.max(...lons) - Math.min(...lons) > 180) for (const p of llh) if (p[0] < 0) p[0] += 360;
  const bounds = [0, 1, 2].map((k) => { const v = llh.map((p) => p[k]).sort((a, b) => a - b); return [percentile(v, 0.001), percentile(v, 0.999)]; });
  const kept = llh.filter((p) => p.every((v, k) => v >= bounds[k][0] && v <= bounds[k][1]));
  const hull = convexHull((kept.length >= 3 ? kept : llh).map((p) => [p[0], p[1]])).map(([x, y]) => [x > 180 ? x - 360 : x, y]);
  if (hull.length < 3) return null;
  return { rings: [closeRing(hull)], heights: [Math.floor(bounds[2][0]), Math.ceil(bounds[2][1])], points: llh.length, files: pts.files };
}

