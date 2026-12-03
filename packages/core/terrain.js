/**
 * terrain.js — sample open Terrarium elevation tiles in Node (for /aggregate's `&snap=`).
 *
 * Same sources as the viewer's lib/terrarium.ts. Heights are in the source's datum; the default,
 * `mapterhorn-ellipsoid`, is ellipsoidal like 3D Tiles themselves. Tiles are decoded once (WebP via
 * the @jsquash WASM codec — no native dependency — PNG via pngjs) and kept in a small LRU. A point is
 * read from the deepest available tile at or above the requested zoom.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';

const require = createRequire(import.meta.url);

export const TERRAINS = {
  wgs84: { flat: true },                       // the bare ellipsoid: every height is 0
  'mapterhorn-ellipsoid': { url: 'https://terrain.reearth.land/mapterhorn-egm08/terrarium/ellipsoid/{z}/{x}/{y}.webp', size: 512, maxZoom: 14, datum: 'ellipsoid' },
  mapterhorn: { url: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp', size: 512, maxZoom: 17, datum: 'sea level' },
  terrarium: { url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', size: 256, maxZoom: 15, datum: 'sea level' },
};

let webpDecode = null;
async function decodeWebp(buf) {
  if (!webpDecode) {
    const mod = await import('@jsquash/webp/decode.js');
    const pkgDir = dirname(require.resolve('@jsquash/webp/package.json'));
    await mod.init(await WebAssembly.compile(readFileSync(pkgDir + '/codec/dec/webp_dec.wasm')));
    webpDecode = mod.default;
  }
  return webpDecode(buf);
}

async function decodePng(buf) {
  const { PNG } = await import('pngjs');
  const png = PNG.sync.read(Buffer.from(buf));
  return { data: png.data, width: png.width, height: png.height };
}

/** Decoded elevation tiles kept in memory (a 512 px tile is 1 MB). `TERRAIN_TILES` changes it. */
const TILES_KEPT = Math.max(8, Number(process.env.TERRAIN_TILES) || 64);
const cache = new Map();                       // key → Promise<{h, n} | null>
function tile(src, z, x, y) {
  const key = `${src.url}|${z}/${x}/${y}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const r = await fetch(src.url.replace('{z}', z).replace('{x}', x).replace('{y}', y));
      if (!r.ok) return null;
      const buf = await r.arrayBuffer();
      const img = src.url.endsWith('.png') ? await decodePng(buf) : await decodeWebp(buf);
      const n = img.width;
      const h = new Float32Array(n * n);
      for (let i = 0; i < h.length; i++) h[i] = img.data[i * 4] * 256 + img.data[i * 4 + 1] + img.data[i * 4 + 2] / 256 - 32768;
      return { h, n };
    })().catch(() => null);
    cache.set(key, p);
    if (cache.size > TILES_KEPT) cache.delete(cache.keys().next().value);
  }
  return p;
}

/** Height at (lon°, lat°), or null. */
export async function sampleTerrain(id, lon, lat, zoom = 14) {
  const src = TERRAINS[id];
  if (!src) throw new Error(`unknown terrain "${id}" — ${Object.keys(TERRAINS).join(', ')}`);
  if (src.flat) return 0;
  const z0 = Math.min(zoom, src.maxZoom);
  const n0 = 2 ** z0;
  const fx = ((lon + 180) / 360) * n0;
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n0;
  for (let d = 0; d <= z0; d++) {
    const z = z0 - d, s = 2 ** d;
    const x = Math.floor(fx / s), y = Math.floor(fy / s);
    const t = await tile(src, z, x, y);
    if (!t) continue;
    const px = ((fx / s) - x) * t.n - 0.5, py = ((fy / s) - y) * t.n - 0.5;
    const x0 = Math.max(0, Math.min(t.n - 1, Math.floor(px))), y0 = Math.max(0, Math.min(t.n - 1, Math.floor(py)));
    const x1 = Math.min(t.n - 1, x0 + 1), y1 = Math.min(t.n - 1, y0 + 1);
    const tx = Math.max(0, Math.min(1, px - x0)), ty = Math.max(0, Math.min(1, py - y0));
    const a = t.h[y0 * t.n + x0] * (1 - tx) + t.h[y0 * t.n + x1] * tx;
    const b = t.h[y1 * t.n + x0] * (1 - tx) + t.h[y1 * t.n + x1] * tx;
    return a * (1 - ty) + b * ty;
  }
  return null;
}

/** The tile at z/x/y, or the nearest ancestor that exists: { h, n, z, x, y }, or null. */
async function tileOrAncestor(src, z, x, y) {
  for (; z >= 0; z--, x >>= 1, y >>= 1) {
    const t = await tile(src, z, x, y);
    if (t) return { ...t, z, x, y };
  }
  return null;
}

/**
 * Heights over one Web Mercator tile and a margin around it, on a grid that is regular in tile space: what a tile
 * builder needs to sample thousands of points without a promise per point (the buildings adapter). Grid point
 * (i, j), both from 0 to `cells + 2 * margin`, sits at tile coordinates `((i - margin) / cells, (j - margin) / cells)`,
 * x to the east and y to the south, and is stored at `heights[j * side + i]`. Each point reads the elevation tile it
 * falls in, so two neighbouring patches agree on the line they share. The elevation tiles are fetched together.
 * `own: true` reads only the elevation tile(s) under the tile itself: the margin and the last row and column then
 * repeat the heights at the tile's edge, and one fetch is enough where the two grids are the same.
 * @returns {Promise<{heights:Float32Array, side:number, cells:number, margin:number, min:number, max:number}|null>}
 *   null for the bare ellipsoid (`wgs84`) and when no elevation tile could be read
 */
export async function terrainPatch(id, z, x, y, { cells = 256, margin = 4, own = false } = {}) {
  const src = TERRAINS[id];
  if (!src) throw new Error(`unknown terrain "${id}" — ${Object.keys(TERRAINS).join(', ')}`);
  if (src.flat) return null;
  const zt = Math.min(z, src.maxZoom), k = 2 ** (zt - z), nt = 2 ** zt;
  const side = cells + 2 * margin + 1;
  // elevation-tile coordinates of the grid's first point and of one step
  const u0 = (x - margin / cells) * k, v0 = (y - margin / cells) * k, du = k / cells;
  const wrap = (tx) => ((tx % nt) + nt) % nt, clampY = (ty) => Math.max(0, Math.min(nt - 1, ty));
  const far = own ? 1 - 1e-9 : 0;   // own: from the tile's first elevation tile to its last
  const x0 = own ? Math.floor(x * k) : Math.floor(u0), x1 = own ? Math.floor((x + far) * k) : Math.floor(u0 + du * (side - 1));
  const y0 = own ? Math.floor(y * k) : Math.floor(v0), y1 = own ? Math.floor((y + far) * k) : Math.floor(v0 + du * (side - 1));
  const wanted = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) wanted.push([tx, ty]);
  const got = await Promise.all(wanted.map(([tx, ty]) => tileOrAncestor(src, zt, wrap(tx), clampY(ty))));
  if (got.every((t) => !t)) return null;
  const cols = x1 - x0 + 1;
  const heights = new Float32Array(side * side);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < side; j++) {
    const v = v0 + du * j, ty = Math.max(y0, Math.min(y1, Math.floor(v)));
    for (let i = 0; i < side; i++) {
      const u = u0 + du * i, tx = Math.max(x0, Math.min(x1, Math.floor(u)));
      const t = got[(ty - y0) * cols + (tx - x0)];
      let h = 0;
      if (t) {
        // the same clamped bilinear read as sampleTerrain, in the tile found (an ancestor covers 2^d tiles a side)
        const s = 2 ** (zt - t.z);
        const px = ((wrap(tx) + (u - tx)) / s - t.x) * t.n - 0.5, py = ((clampY(ty) + (v - ty)) / s - t.y) * t.n - 0.5;
        const ax = Math.max(0, Math.min(t.n - 1, Math.floor(px))), ay = Math.max(0, Math.min(t.n - 1, Math.floor(py)));
        const bx = Math.min(t.n - 1, ax + 1), by = Math.min(t.n - 1, ay + 1);
        const fx = Math.max(0, Math.min(1, px - ax)), fy = Math.max(0, Math.min(1, py - ay));
        const a = t.h[ay * t.n + ax] * (1 - fx) + t.h[ay * t.n + bx] * fx;
        const b = t.h[by * t.n + ax] * (1 - fx) + t.h[by * t.n + bx] * fx;
        h = a * (1 - fy) + b * fy;
      }
      heights[j * side + i] = h;
      if (h < min) min = h; if (h > max) max = h;
    }
  }
  return { heights, side, cells, margin, min, max };
}
