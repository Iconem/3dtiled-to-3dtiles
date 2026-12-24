/**
 * ept-live.js — live **EPT (Entwine Point Tile) → OGC 3D Tiles**, read in place like COPC (copc-live.js).
 *
 * An EPT is a folder: `ept.json` (the cube, the schema, the CRS), `ept-hierarchy/<D-X-Y-Z>.json` (pages of node
 * counts; a count of -1 says "this node's subtree is in its own page") and `ept-data/<D-X-Y-Z>.laz` (or `.bin`,
 * `.zst`), one file per node. The octree keys are the COPC ones, so the tree maps onto 3D Tiles the same way:
 *
 *   - Implicit tiling by default: one root, subtrees built on demand from the pages that reach into their block.
 *   - Past a 20 km extent the points are placed on the ellipsoid (copc-live's curvedFor). The tree is then explicit,
 *     with boxes measured on the placed corners. COPC reads its whole hierarchy for that tree; an EPT of tens of
 *     billions of points has thousands of pages, so here each page is its own external tileset, read when a client
 *     reaches it (`/stream/ept/page/<key>.json`).
 *
 * Geometric error: the root spacing is the cube's width over `span` (the grid of each node), halved per level.
 */
import { tilesetAsset } from '../core/generator.js';
import { fetchSource, fetchSourceJson, tilePoolFor, runTileTaskOr, ownBytes, keyToCoords, buildSubtreeBuffer, keptSubtree, georefFromCrs, buildImplicitTileset, memoizeAsync } from '../core/index.js';
import { geoidHeight, wktHeightsAreGravity } from '../core/geoid.js';
import { verticalUnitOf, verticalCodeUnit } from '../core/vertical.js';
import { proj4ForCode } from '../core/epsg.js';
import { curvedFor, curvedBox, subCube, withCrsOverride } from './copc-live.js';
import { eptTileGlb } from './points-tile.js';
import { createHash } from 'node:crypto';

const TILE_TASKS = new URL('./tile-tasks.js', import.meta.url).href;   // what a tile worker runs (TILED_WORKERS)
const SUBTREE_LEVELS = 3;
const DATA_EXT = { laszip: 'laz', binary: 'bin', zstandard: 'zst' };
// Vertical codes that are ellipsoidal heights (the 3D geographic CRSs some writers put there): every other one is a
// height above sea level, which takes the EGM96 geoid.
const ELLIPSOIDAL_VERTICAL = new Set(['4979', '4937', '4959', '6319', '7912', '9755']);

/** Whether an EPT `srs` says its heights are above sea level: a vertical code that is not ellipsoidal, or a WKT that says so. */
export function eptHeightsAreGravity(srs) {
  const v = srs?.vertical;
  if (v != null && String(v).trim() !== '') {
    const code = String(v).trim();
    return !ELLIPSOIDAL_VERTICAL.has(code) && !(+code >= 115700 && +code <= 115999);
  }
  return wktHeightsAreGravity(srs?.wkt);
}

/** Metres per unit of an EPT's heights, as its `srs` advertises it (the WKT's vertical part, else the vertical code), else 1. */
export const eptVerticalUnit = (srs) => verticalUnitOf(srs?.wkt) ?? verticalCodeUnit(srs?.vertical) ?? 1;

/** The CRS of an EPT `srs`, as georefFromCrs reads it: its WKT, else a definition for its EPSG code. Null when it has none. */
export function eptCrs(srs) {
  if (typeof srs?.wkt === 'string' && srs.wkt.trim()) return srs.wkt.trim();
  const h = srs?.horizontal;
  if (h == null || String(h).trim() === '') return null;
  if (String(srs.authority ?? 'EPSG').toUpperCase() !== 'EPSG') return null;
  return proj4ForCode(h) ?? `EPSG:${String(h).trim()}`;
}

/**
 * How copcViewGlb reads an EPT's colours (its `rgb8`): 'none' when the schema's statistics say every value is 0, true
 * when none passes 255, false when they do, 'auto' (each tile looks) when the schema has no statistics.
 */
export function eptColourDepth(schema) {
  const rgb = ['Red', 'Green', 'Blue'].map((n) => schema.find((d) => d.name === n));
  if (rgb.some((d) => !d)) return false;
  if (rgb[0].size !== 2) return false;
  if (!rgb.every((d) => Number.isFinite(d.maximum))) return 'auto';
  const max = Math.max(...rgb.map((d) => d.maximum));
  return max === 0 ? 'none' : max <= 255;
}

/** Whether page (pl,px,py,pz) and the block of a subtree rooted at (L,x,y,z) share any cell. */
function pageMeetsBlock(pl, px, py, pz, L, x, y, z) {
  if (pl <= L) { const s = L - pl; return Math.floor(x / 2 ** s) === px && Math.floor(y / 2 ** s) === py && Math.floor(z / 2 ** s) === pz; }
  const s = pl - L; return Math.floor(px / 2 ** s) === x && Math.floor(py / 2 ** s) === y && Math.floor(pz / 2 ** s) === z;
}

// Per-URL context: ept.json, the hierarchy pages read so far, the placement. A failure is kept for a minute only
// (see copc-live's getCtx).
const getCtx = memoizeAsync(async (url) => {
  const info = await fetchSourceJson(url);
  const cube = info?.bounds;
  if (!Array.isArray(cube) || cube.length !== 6 || !cube.every(Number.isFinite) || !Array.isArray(info.schema))
    throw Object.assign(new Error('not an EPT ept.json (no bounds or schema) — is this the right URL for format=ept?'), { status: 422 });
  const dataType = info.dataType ?? 'laszip';
  if (!DATA_EXT[dataType]) throw Object.assign(new Error(`EPT dataType "${dataType}" is not read (laszip, binary, zstandard)`), { status: 422 });
  if (info.hierarchyType && info.hierarchyType !== 'json') throw Object.assign(new Error(`EPT hierarchyType "${info.hierarchyType}" is not read (json)`), { status: 422 });
  const at = (rel) => new URL(rel, url).href;
  const conf = Array.isArray(info.boundsConforming) && info.boundsConforming.length === 6 && info.boundsConforming.every(Number.isFinite) ? info.boundsConforming : cube;

  const nodeMap = new Map();          // key → point count (-1: its page is not read yet)
  const pageRoots = new Set();        // keys that head a page of their own
  const pendingPages = new Set();     // page keys known but not read
  const loadedPages = new Set();
  const inFlight = new Map();         // page key → promise

  // Files are named by key, D-X-Y-Z; some writers put them in folders instead, D/X/Y/Z (Slovenia's national CLSS
  // EPTs on assets.flycom.si: `ept-hierarchy/0/0/0/0.json`, `ept-data/0/0/0/0.laz`). Learnt from the root page.
  let slashed = false;
  const keyPath = (k) => (slashed ? k.replaceAll('-', '/') : k);
  const loadOnePage = async (k) => {
    const page = await fetchSourceJson(at(`ept-hierarchy/${keyPath(k)}.json`));
    for (const [key, count] of Object.entries(page ?? {})) {
      if (count === -1) {
        pageRoots.add(key);
        if (!nodeMap.has(key)) nodeMap.set(key, -1);
        if (!loadedPages.has(key) && !inFlight.has(key)) pendingPages.add(key);
      } else if (Number.isFinite(count)) nodeMap.set(key, count);
    }
    loadedPages.add(k);
  };
  // Read a page once: concurrent requests share the read, and a failed read puts the page back for the next request.
  const loadPage = (k) => {
    if (loadedPages.has(k)) return Promise.resolve();
    if (inFlight.has(k)) return inFlight.get(k);
    pendingPages.delete(k);
    const promise = loadOnePage(k)
      .catch((e) => { if (!loadedPages.has(k)) pendingPages.add(k); throw e; })
      .finally(() => inFlight.delete(k));
    inFlight.set(k, promise);
    return promise;
  };
  try { await loadOnePage('0-0-0-0'); }
  catch (e) {
    if (e.transient || !(e.status === 403 || e.status === 404)) throw e;
    slashed = true;                   // no D-X-Y-Z root page: try the folder layout
    await loadOnePage('0-0-0-0');
  }

  const origin = [(cube[0]+cube[3])/2, (cube[1]+cube[4])/2, (cube[2]+cube[5])/2];
  let transform = null, geoid = false;
  const crs = eptCrs(info.srs), zUnit = eptVerticalUnit(info.srs);
  if (crs) {
    geoid = eptHeightsAreGravity(info.srs);
    transform = georefFromCrs(origin, crs, 'ept-live', { undulation: geoid ? geoidHeight : undefined, zUnit });
    if (!transform) console.warn(`[ept-live] CRS of ${url} not read by proj4 — local-origin`);
  } else console.warn(`[ept-live] no srs in ${url} — local-origin (not geo-referenced)`);
  const rootDiag = Math.hypot(cube[3]-cube[0], cube[4]-cube[1], cube[5]-cube[2]);
  const span = info.span > 0 ? info.span : 128;
  const spacing = (cube[3]-cube[0]) / span;

  // Pages that reach into a subtree's levels [L, L+SUBTREE_LEVELS): a page heading level L+SUBTREE_LEVELS is not
  // needed, its parent page already says the node is there.
  const ensureForSubtree = async (L, x, y, z) => {
    for (;;) {
      const toLoad = [...pendingPages, ...inFlight.keys()].filter((k) => {
        const p = keyToCoords(k);
        return p.level < L + SUBTREE_LEVELS && pageMeetsBlock(p.level, p.x, p.y, p.z, L, x, y, z);
      });
      if (!toLoad.length) return;
      await Promise.all(toLoad.map(loadPage));
    }
  };
  let draining = null;
  const drainAll = () => {
    if (!draining) draining = (async () => {
      while (pendingPages.size || inFlight.size) await Promise.all([...pendingPages, ...inFlight.keys()].map(loadPage));
    })().catch((e) => { draining = null; throw e; });
    return draining;
  };

  let warmed = false;
  console.log(`[ept-live] ${url} → root page read (${nodeMap.size} nodes, ${pendingPages.size} pages under it), ${dataType}, georef=${!!transform}${geoid ? ' +geoid' : ''}`);
  return { tag: 'ept-live', info, dataType, at, keyPath, cube, conf, nodeMap, pageRoots, loadPage, ensureForSubtree, drainAll,
    origin, transform, crs: transform ? crs : null, geoid, zUnit, rootDiag, spacing,
    extent: Math.hypot(conf[3]-conf[0], conf[4]-conf[1]), curvedCache: new Map(), fragments: new Map(),
    // 16-bit colours holding 8-bit values, or no colour at all (Lille's RGB is all zeros): the schema's statistics say
    // so when it has them, else each tile looks
    rgb8: eptColourDepth(info.schema),
    // a short name for this survey in its tiles without colour (extras.layer): a client fits one intensity range per survey
    layerId: createHash('sha1').update(url).digest('hex').slice(0, 8),
    get warmed() { return warmed; }, set warmed(v) { warmed = v; } };
}, { failureTtlMs: 60_000 });

/** A node's cube cut to the data's bounds: the box of an explicit tile (an EPT cube is as tall as it is wide). */
function nodeBounds(ctx, level, x, y, z) {
  const sc = subCube(ctx.cube, level, x, y, z), c = ctx.conf;
  const b = [Math.max(sc[0], c[0]), Math.max(sc[1], c[1]), Math.max(sc[2], c[2]), Math.min(sc[3], c[3]), Math.min(sc[4], c[4]), Math.min(sc[5], c[5])];
  return b[0] < b[3] && b[1] < b[4] && b[2] < b[5] ? b : sc;
}

/**
 * The explicit tree of one hierarchy page, from `rootKey` down to the heads of the next pages, which become tiles
 * whose content is their own page's tileset. `top`: the tileset itself (served at /stream/tileset.json), else a page
 * (served at /stream/ept/page/<key>.json), which changes the relative URIs.
 */
function buildPageTree(ctx, urlParam, curved, rootKey, top, maxDepth = Infinity) {
  const enc = encodeURIComponent(urlParam);
  const tileUri = (k) => `${top ? '' : '../../'}tile/${k}.glb?url=${enc}`;
  const pageUri = (k) => `${top ? 'ept/page/' : ''}${k}.json?url=${enc}`;
  const rootLevel = keyToCoords(rootKey).level;
  const tileFor = (key) => {
    const { level, x, y, z } = keyToCoords(key);
    const b = nodeBounds(ctx, level, x, y, z);
    const box = curved ? curvedBox(b, curved.toLocal)
      : [(b[0]+b[3])/2-ctx.origin[0], (b[1]+b[4])/2-ctx.origin[1], (b[2]+b[5])/2-ctx.origin[2], Math.max((b[3]-b[0])/2, 0.01),0,0, 0,Math.max((b[4]-b[1])/2, 0.01),0, 0,0,Math.max((b[5]-b[2])/2, 0.01)];
    const error = ctx.spacing / 2 ** level;
    if (key !== rootKey && ctx.pageRoots.has(key)) {
      // the head of another page: its content is that page's tileset. Given the parent's error, it always opens once
      // its parent refines; the page's root, the same node, then decides with its own.
      return { boundingVolume: { box }, geometricError: error * 2, refine: 'ADD', content: { uri: pageUri(key) } };
    }
    const tile = { boundingVolume: { box }, geometricError: error, refine: 'ADD' };
    if (ctx.nodeMap.get(key)) tile.content = { uri: tileUri(key) };
    const kids = [];
    if (level - rootLevel < maxDepth) for (let i = 0; i < 8; i++) {
      const ck = `${level+1}-${2*x+(i&1)}-${2*y+((i>>1)&1)}-${2*z+((i>>2)&1)}`;
      if (ctx.nodeMap.has(ck)) kids.push(tileFor(ck));
    }
    if (kids.length) tile.children = kids;
    return tile;
  };
  return tileFor(rootKey);
}

function buildTilesetExplicit(ctx, urlParam, curved, maxDepth = Infinity) {
  const root = buildPageTree(ctx, urlParam, curved, '0-0-0-0', true, maxDepth);
  const transform = curved?.transform ?? ctx.transform;
  if (transform) root.transform = transform;
  return { asset: tilesetAsset('ept'), geometricError: ctx.rootDiag, root, extensionsUsed: ['3DTILES_content_gltf'] };
}

function buildTilesetImplicit(ctx, urlParam) {
  const { cube } = ctx;
  const box = [0,0,0, (cube[3]-cube[0])/2,0,0, 0,(cube[4]-cube[1])/2,0, 0,0,(cube[5]-cube[2])/2];
  return buildImplicitTileset({ tool: 'ept', box, rootGeometricError: ctx.rootDiag, contentGeometricError: ctx.spacing,
    maxLevel: 24, subtreeLevels: SUBTREE_LEVELS, transform: ctx.transform, urlParam });
}

// ── what the /stream dispatcher calls ──────────────────────────────────────────────────────────────

export const eptTileRe = /^[0-9]+-[0-9]+-[0-9]+-[0-9]+$/;
export async function eptDrain(url) { await (await getCtx(url)).drainAll(); }

export async function eptTileset(url, opts = {}) {
  const ctx = await getCtx(url);
  const curved = curvedFor(ctx, opts.crs, opts.curved);
  if (opts.depth === 0) {   // the aggregate placing a child: the root tile alone
    const ts = curved || opts.tiling === 'explicit' ? buildTilesetExplicit(ctx, url, curved, 0) : buildTilesetImplicit(ctx, url);
    return withCrsOverride(ts, ctx, opts.crs, 'ept-live');
  }
  if (opts.hierarchy === 'eager') await ctx.drainAll();
  else if (!ctx.warmed) {
    ctx.warmed = true;
    const pf = opts.prefetch ?? 1;
    const bg = (e) => console.warn(`[ept-live] background prefetch failed for ${url.split('?')[0].slice(-80)}: ${e.message}`);
    if (pf === -1) ctx.drainAll().catch(bg);
    else if (pf > 0 && !curved && opts.tiling !== 'explicit') (async () => { for (let L = 0; L < pf; L++) await ctx.ensureForSubtree(L * SUBTREE_LEVELS, 0, 0, 0); })().catch(bg);
  }
  if (curved) {
    // the root page's tree with measured boxes, kept on the curved entry: every client gets the same object
    curved.tileset ??= withCrsOverride(buildTilesetExplicit(ctx, url, curved), ctx, opts.crs, 'ept-live');
    return curved.tileset;
  }
  const ts = opts.tiling === 'explicit' ? buildTilesetExplicit(ctx, url, null) : buildTilesetImplicit(ctx, url);
  return withCrsOverride(ts, ctx, opts.crs, 'ept-live');
}

/** The tileset of one hierarchy page (`key` heads it), for an explicit EPT tree: null when no page has that head. */
export async function eptPage(url, key, opts = {}) {
  const ctx = await getCtx(url);
  if (!eptTileRe.test(key) || !ctx.pageRoots.has(key)) return null;
  await ctx.loadPage(key);
  const curved = curvedFor(ctx, opts.crs, opts.curved);
  const kept = curved ? (curved.pages ??= new Map()) : ctx.fragments;
  if (!kept.has(key)) {
    const root = buildPageTree(ctx, url, curved, key, false);
    kept.set(key, { asset: tilesetAsset('ept'), geometricError: root.geometricError * 2, root });
  }
  return kept.get(key);
}

export async function eptTile(url, key, opts = {}) {
  const ctx = await getCtx(url);
  const count = ctx.nodeMap.get(key);
  if (!count) return null;
  const curved = curvedFor(ctx, opts.crs, opts.curved);
  let sc = null;
  if (curved) { const { level, x, y, z } = keyToCoords(key); sc = subCube(ctx.cube, level, x, y, z); }
  const read = async () => ownBytes(await fetchSource(ctx.at(`ept-data/${ctx.keyPath ? ctx.keyPath(key) : key}.${DATA_EXT[ctx.dataType]}`)));
  const bytes = await read();
  const task = { dataType: ctx.dataType, schema: ctx.info.schema, rgb8: ctx.rgb8, origin: ctx.origin, colors: opts.colors, attributes: opts.attributes ?? null, layer: opts.attributes ? ctx.layerId : null, subCube: sc };
  const here = async () => {
    // after a worker that ran out of memory the bytes were handed over (transferred): read them again
    const glb = await eptTileGlb(bytes.byteLength ? bytes : await read(), { ...task, toLocal: curved?.toLocal ?? null });
    return Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength);
  };
  const pool = tilePoolFor(TILE_TASKS);
  if (!pool) return here();
  const glb = await runTileTaskOr(pool, TILE_TASKS, 'eptTileTask', { ...task, bytes, curved: curved?.spec ?? null }, [bytes.buffer], here);
  return Buffer.isBuffer(glb) ? glb : Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength);
}

const subtrees = new WeakMap();   // ctx → Map(key → subtree buffer)
export async function eptSubtree(url, key) {
  const ctx = await getCtx(url);
  let kept = subtrees.get(ctx);
  if (!kept) subtrees.set(ctx, kept = new Map());
  return keptSubtree(kept, key, async () => {
    const { level, x, y, z } = keyToCoords(key);
    await ctx.ensureForSubtree(level, x, y, z);
    return buildSubtreeBuffer(key, ctx.nodeMap, SUBTREE_LEVELS, (k) => (ctx.nodeMap.get(k) ?? 0) !== 0);
  });
}
