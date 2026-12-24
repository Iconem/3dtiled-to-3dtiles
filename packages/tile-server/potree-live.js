/**
 * potree-live.js — live **Potree → OGC 3D Tiles** middleware (true online, build-on-the-fly).
 *
 * The same model as `/copc`, generalised to Potree's octree: NOTHING is pre-converted or fully
 * downloaded. The hierarchy is fetched to emit the 3D Tiles tree, then each tile request fetches just
 * that node's data, decodes it, and returns a glTF POINTS GLB. Handles BOTH:
 *   • Potree 2.0 (metadata.json + hierarchy.bin + octree.bin) — one HTTP **range** read of octree.bin
 *     per tile (true range-streaming).
 *   • Potree 1.x (cloud.js + .hrc + per-node .bin/.laz) — one whole-file fetch per node (the nodes
 *     ARE the files), via the shared loadPotree1 reader with an injected fetch source.
 *
 *   GET /potree/tileset.json?url=<metadata.json | cloud.js URL>
 *   GET /potree/tile/<name>.glb?url=<…>                       → that node's points as a POINTS GLB
 *
 * Placement (`&placement=` on /stream, or the older `&curved=on|off`), as for COPC:
 *   • none   — no reprojection: points in source coordinates, local to the origin, no root transform;
 *   • frame  — one root transform from the CRS (georefFromCrs), points in a flat local frame;
 *   • curved — every point placed on the ellipsoid through proj4 (copc-live's curvedFor). The tree is
 *     explicit, its boxes measured on the placed corners, and it is read one hierarchy chunk at a time:
 *     the root tileset is the first chunk, each further chunk an external tileset served by
 *     /stream/potree/node/<name>.json (potreeFragment). A national cloud has millions of nodes
 *     (Lille's hierarchy.bin is 249 MB), so it cannot be drained into one tree as COPC's is.
 *   Default: curved past 20 km of extent, frame below.
 */
import { tilesetAsset } from '../core/generator.js';
import { tilePoolFor, runTileTaskOr, ownBytes, coordsToKey, keyToCoords, buildSubtreeBuffer, keptSubtree, georefFromCrs, buildImplicitTileset, parallelMap, defaultConcurrency, progressStart, progressTick, progressDone, memoizeAsync, fetchSource, wantedAttributeNames } from '../core/index.js';
import { readRange } from './range-getter.js';
import { preparePotree2Schema, parsePotree2Hierarchy, parsePotree2Chunk, decodePotree2Node } from '../potree-to-3dtiles/src/potree2.js';
import { loadPotree1, decodePotree1Node } from '../potree-to-3dtiles/src/potree1.js';
import { withCrsOverride, curvedFor, curvedBox, curvedMode, tightRootBox } from './copc-live.js';
import { geoidHeight, wktHeightsAreGravity } from '../core/geoid.js';
import { potreeDataGlb } from './points-tile.js';

const TILE_TASKS = new URL('./tile-tasks.js', import.meta.url).href;   // what a tile worker runs (TILED_WORKERS)

const SUBTREE_LEVELS = 3;
const INLINE_BYTES = 512 * 1024;   // an uncompressed node under this size is built on the server's thread even with tile workers (serveTileGlb)
// Spatial octree (level,x,y,z) of a node from its box vs root box (exact ints — robust to Potree's
// octant-bit convention). Same derivation the offline converter uses for implicit tiling.
function coordsOfBox(box, rootBox, depth) {
  const cells = 2 ** depth;
  const idx = k => { const span = (rootBox.max[k] - rootBox.min[k]) / cells; return span > 0 ? Math.min(cells - 1, Math.max(0, Math.round((box.min[k] - rootBox.min[k]) / span))) : 0; };
  return { level: depth, x: idx(0), y: idx(1), z: idx(2) };
}

// The placement fields of a context: the CRS, whether its heights are above sea level (a WKT with a vertical part:
// + EGM96 geoid height, as for COPC; the unit of its heights, when it states one, is read by georefFromCrs), the frame root transform, and the curved placements made from it (curvedFor).
const placeCtx = (origin, crs) => {
  crs = crs || null;
  const geoid = wktHeightsAreGravity(crs);
  const transform = crs ? georefFromCrs(origin, crs, 'potree-live', { undulation: geoid ? geoidHeight : undefined }) : null;
  return { crs, geoid, transform, curvedCache: new Map() };
};
// The heights the points really span, from the metadata: Potree's octree is a cube, as tall as it is wide (46 km for
// Lille, whose points span 1 km), and a curved tile box is fitted to the placed node box clipped to this range.
const zRangeOf = (lo, hi) => (Number.isFinite(lo) && Number.isFinite(hi) && hi >= lo ? [lo, hi] : null);
// The point tile coordinates are relative to, and where the frame root transform is measured: the centre of the cube
// in x and y, but the middle of the heights the points span. At the cube's own centre (22.6 km up for Lille) the
// frame's x and y columns are measured 22.6 km above the ground, which stretched every horizontal distance by (R+h)/R:
// 0.35 %, 1 m at 300 m from the centre, 100 m at the edge of Lille.
const originOf = (rootBox, zRange) => [0, 1, 2].map((k) => (k === 2 && zRange ? (zRange[0] + zRange[1]) / 2 : (rootBox.min[k] + rootBox.max[k]) / 2));

const fetchFull = fetchSource;
// One contiguous range read of hierarchy.bin or octree.bin (the per-tile fetch — this is the streaming core), through the
// getter every read of that file shares (range-getter.js): a chunk drain, or a burst of sibling tiles whose nodes Potree
// wrote back-to-back, is a few merged requests. The bytes are a view into the merged read, parsed or copied at once.
const rangeGet = readRange;
// A Potree 1.x node's file and what decodes it, for a tile worker (see serveTileGlb).
const raw1 = async (src, node) => { const raw = await src.readBytes(node); return raw ? { kind: '1', raw, node, spec: src.decodeSpec } : null; };
const finishCtx = (nodes, rootBox, crs, spacingMeta, readTile, zRange = null) => {
  const origin = originOf(rootBox, zRange);
  const rootDiag = Math.hypot(rootBox.max[0]-rootBox.min[0], rootBox.max[1]-rootBox.min[1], rootBox.max[2]-rootBox.min[2]);
  // Spatial coord index for implicit tiling: coordKey "level-x-y-z" → node name; availability set.
  const byCoord = new Map(), avail = new Set();
  let maxLevel = 0;
  for (const [name, node] of nodes) {
    if (!(node.numPoints > 0)) continue;
    const { level, x, y, z } = coordsOfBox(node.box, rootBox, node.depth);
    const key = coordsToKey(level, x, y, z);
    byCoord.set(key, name); avail.add(key);
    if (level > maxLevel) maxLevel = level;
  }
  return { nodes, rootBox, origin, zRange, ...placeCtx(origin, crs), rootDiag, spacing: spacingMeta || rootDiag / 128, readTile, byCoord, avail, maxLevel,
           nodeOf: (name) => nodes.get(name), chunk: async (name) => (nodes.has(name) ? new Map() : null) };   // one chunk: the whole tree
};

// Azure-specific query inheritance: container/account SAS can authorize sibling blobs.
// Object-bound signatures (including Azure blob SAS and S3 presigned URLs) and other queries stay on metadata.
function createAzureSasSourceResolver(source) {
  const params = source.searchParams;
  const reusableAzureSas = Boolean(params.get('sv') && params.get('sig') &&
    (params.get('sr') === 'c' || (!params.has('sr') &&
      params.get('ss')?.includes('b') && params.get('srt')?.includes('o'))));
  return (rel) => {
    const child = new URL(rel, source);
    if (reusableAzureSas && child.origin === source.origin && !child.search) child.search = source.search;
    return child.href;
  };
}

// Per-URL context (hierarchy + georef + a readTile(name) closure), cached. 2.0 → range reads of
// octree.bin; 1.x → whole-file fetch per node through loadPotree1's injectable reader.
// memoizeAsync caches FAILURES too — a broken source fails fast on retry instead of redoing the
// full metadata/hierarchy read every time (see cache.js's own comment) — for a minute, so a
// transient network error on the first read does not pin the source as broken.
const getCtx = memoizeAsync(async (url) => {
  const source = new URL(url);
  const resolveSource = createAzureSasSourceResolver(source);
  let ctx;

  if (/cloud\.js(\?|$)/i.test(url)) {                       // ── Potree 1.x ──
    // lazy: skip the eager full-.hrc walk; we load one .hrc chunk per request (see buildLazyFragment).
    const src = await loadPotree1('', {
      read: rel => fetchFull(rel === 'cloud.js' ? source.href : resolveSource(rel)), lazy: true,
    });
    if (src.loadChunk) {
      // .hrc layout → LAZY hierarchy. Default output is IMPLICIT tiling: the tileset is one tiny root
      // with an implicitTiling block; each `.subtree` is generated on demand by loading ONLY the .hrc
      // chunk(s) covering that subtree's node block (no full-tree walk). `explicit` mode (opt-in) emits
      // external-tileset fragments per chunk instead. Geometry is per-node on demand either way.
      const tight = src.meta?.tightBoundingBox, zRange = zRangeOf(tight?.lz, tight?.uz);
      const origin = originOf(src.rootBox, zRange);
      const rootDiag = Math.hypot(src.rootBox.max[0]-src.rootBox.min[0], src.rootBox.max[1]-src.rootBox.min[1], src.rootBox.max[2]-src.rootBox.min[2]);
      const availSet = new Set(), loadedChunks = new Set();
      const stepSize = src.stepSize;

      // coord (level-x-y-z) → Potree node name: one octant digit per level, from the root. Potree's octant index is
      // bit 2 → X, bit 1 → Y, bit 0 → Z (childBox in potree1.js, which src.boxOf subdivides with), so the digit at depth
      // d is those bits of x, y and z, most significant first. This is what walking the child boxes for the one that
      // holds the cell's centre gave (8 boxes a level, each rebuilt from the root: 400 box subdivisions for a level 10
      // name), including its two edge cases: an axis the root box has no extent on always takes the low half, and a
      // coordinate outside the octree names the root.
      const flat = [0,1,2].map(k => !(src.rootBox.max[k] - src.rootBox.min[k] > 0));
      const nameForCoord = (L, x, y, z) => {
        const cells = 2 ** L;
        if ((!flat[0] && !(x < cells)) || (!flat[1] && !(y < cells)) || (!flat[2] && !(z < cells))) return 'r';
        let name = 'r';
        for (let s = L - 1; s >= 0; s--) {
          const bit = (v, k) => (flat[k] ? 0 : Math.floor(v / 2 ** s) % 2);
          name += (bit(x, 0) << 2) | (bit(y, 1) << 1) | bit(z, 2);
        }
        return name;
      };
      const chunkRootOf = (nm) => nm.slice(0, 1 + Math.floor((nm.length - 1) / stepSize) * stepSize);
      // Fold a chunk's nodes into the availability set, as the chunk lands. (This walked every node loaded so far at
      // each subtree request: 3 ms a request on the server's thread with 50 000 nodes in memory.)
      const indexNodes = (added) => {
        for (const node of added) if (node.numPoints > 0) { const c = coordsOfBox(node.box, src.rootBox, node.depth); availSet.add(coordsToKey(c.level, c.x, c.y, c.z)); }
      };
      // Idempotent single-chunk load: concurrent subtree requests SHARE one in-flight fetch and only
      // mark `loadedChunks` AFTER the chunk's nodes land in src.nodes. (The old code marked loaded
      // *before* awaiting, so a concurrent request would skip the chunk and index empty availability →
      // implicit refinement stalled until something else warmed the cache.) Returns the chunk boundaries.
      // Boundaries are CACHED per chunk (chunkBoundaries): an already-loaded chunk must still hand its
      // boundary children back so a LATER, deeper walk can traverse THROUGH it. (Returning [] for
      // loaded chunks — the old behavior — killed the BFS at every re-visited chunk root: the root
      // subtree loads chunk 'r' with a shallow depth target, then the level-3 subtree's walk starts at
      // 'r', receives no boundaries, and never reaches the level-5 .hrc chunks → availability silently
      // truncated at level stepSize-1, i.e. "Geghard stops streaming past level 4".)
      const inFlight = new Map();          // chunkName → Promise<boundaries[]>
      const chunkBoundaries = new Map();   // chunkName → boundary[{name,box}] of the loaded chunk
      const loadOne = (cr) => {
        if (loadedChunks.has(cr)) return Promise.resolve(chunkBoundaries.get(cr) || []);
        if (inFlight.has(cr)) return inFlight.get(cr);
        const added = [];
        const p = Promise.resolve(src.loadChunk(cr, src.boxOf(cr), added))
          .then(b => { indexNodes(added); loadedChunks.add(cr); chunkBoundaries.set(cr, b || []); inFlight.delete(cr); progressTick(url); return b || []; })
          .catch(e => { inFlight.delete(cr); throw e; });
        inFlight.set(cr, p);
        return p;
      };
      // PARALLEL chunk-root BFS: load each band of .hrc chunks concurrently, enqueue qualifying
      // boundaries (next-band roots) per `accept`. One round-trip-batch per band, not per chunk.
      const loadChunkRoots = async (roots, accept) => {
        // Every chunk on the way counts, loaded or not: loadOne answers a loaded one from its cache and shares the fetch
        // of one in flight. Skipping those lost nodes: a walk stopped at a loaded chunk never reached the ones below it,
        // and a subtree built while a chunk was still in flight came out without it, for good.
        const visited = new Set(roots);
        let frontier = [...visited];
        while (frontier.length) {
          const boundaries = await parallelMap(frontier, loadOne, { concurrency: Math.min(defaultConcurrency(), 16) });
          const next = [];
          for (const boundary of boundaries) for (const b of boundary) if (!visited.has(b.name) && accept(b.name)) { visited.add(b.name); next.push(b.name); }
          frontier = next;
        }
      };
      // Ensure every .hrc chunk intersecting a subtree block [L, L+subtreeLevels] under `rootName` is loaded.
      const ensureBlock = async (rootName, L, subtreeLevels) => {
        const targetMax = L + subtreeLevels;
        await loadChunkRoots([chunkRootOf(rootName)],
          (name) => (name.length - 1) <= targetMax && (name.startsWith(rootName) || rootName.startsWith(name)));
      };
      // cache=hierarchy: load the WHOLE .hrc tree (every chunk) — full availability resident.
      const drainAll = async () => { await loadChunkRoots([chunkRootOf('r')], () => true); };

      ctx = { lazy: true, src, origin, ...placeCtx(origin, src.crs), rootDiag, zRange,
              // curved placement reads the tree one .hrc chunk at a time: a chunk's nodes, and the roots of the chunks below it
              nodeOf: (name) => src.nodes.get(name),
              chunk: async (cr) => { const b = await loadOne(cr); return src.nodes.has(cr) ? new Map(b.map((x) => [x.name, x.box])) : null; },
              spacing: src.spacing || rootDiag / 128, rootBox: src.rootBox,
              maxLevel: 24,                       // generous cap; subtrees report 0 children at the real leaf level
              availSet, nameForCoord, ensureBlock, drainAll,
              readTile: (name, only) => src.readNode({ name, box: src.boxOf(name) }, only),
              rawTile: name => raw1(src, { name, box: src.boxOf(name) }) };
      console.log(`[potree-live] (1.x lazy implicit) ${url} → .hrc chunked (stepSize=${stepSize}), georef=${!!ctx.transform}`);
    } else {
      // inline (1.4) layout → whole tiny hierarchy is in cloud.js already; build it eagerly.
      const tight = src.meta?.tightBoundingBox;
      ctx = { ...finishCtx(src.nodes, src.rootBox, src.crs, src.spacing, (name, only) => src.readNode(src.nodes.get(name), only), zRangeOf(tight?.lz, tight?.uz)), src,
              rawTile: name => { const n = src.nodes.get(name); return n ? raw1(src, { name, box: n.box }) : null; } };
      console.log(`[potree-live] (1.4 inline) ${url} → ${src.nodes.size} nodes, georef=${!!ctx.transform}`);
    }
  } else {                                                  // ── Potree 2.0 (lazy) ──
    const meta = JSON.parse((await fetchFull(url)).toString('utf8'));
    if ((meta.version || '').toString()[0] !== '2') console.warn(`[potree-live] ${url}: metadata.version=${meta.version} — expected 2.x`);
    const schema = preparePotree2Schema(meta);
    const rootBox = { min: meta.boundingBox.min.slice(), max: meta.boundingBox.max.slice() };
    const hierUrl = resolveSource('hierarchy.bin');
    const octreeUrl = resolveSource('octree.bin');
    const firstChunkSize = meta.hierarchy?.firstChunkSize;

    // Load only the first hierarchy chunk (range read, no full download).
    const firstBuf = await rangeGet(hierUrl, 0, firstChunkSize);
    const { nodes, proxies: pendingChunks2 } = parsePotree2Chunk(firstBuf, 'r', rootBox);
    const loadedChunks2 = new Set(['r']);
    // chunk root → the roots of the chunks right below it, with their boxes (what a curved fragment ends on)
    const chunkBounds2 = new Map([['r', new Map([...pendingChunks2].map(([k, p]) => [k, p.box]))]]);

    // Live coord→name index (maintained as chunks load).
    const byCoord2 = new Map();
    const updateByCoord2 = (nodeMap) => {
      for (const [name, node] of nodeMap) {
        if (node.numPoints > 0) { const c = coordsOfBox(node.box, rootBox, node.depth); byCoord2.set(coordsToKey(c.level, c.x, c.y, c.z), name); }
      }
    };
    updateByCoord2(nodes);

    // Load one deferred proxy chunk, fold its nodes+proxies in. Idempotent + shares one in-flight fetch
    // across concurrent callers (mirrors the 1.x `loadOne` fix): the FIRST implicit-tiling load fires
    // many concurrent `.subtree` requests, and several can want the same still-pending chunk. Marking
    // `loadedChunks2`/removing from `pendingChunks2` BEFORE awaiting (the old code) let a second,
    // concurrent `ensureBlock2` see the chunk as "already loaded" and index availability from `nodes`
    // before the first caller's fetch had actually landed — its `.subtree` came back with that branch
    // empty, and 3d-tiles-renderer never retries a subtree it already resolved as empty. A later,
    // separately-triggered reload (e.g. switching to explicit and back) worked because by then the
    // chunk really was in `nodes` from the earlier attempt.
    const inFlightChunks2 = new Map();          // name → Promise<void>
    const loadChunk2 = (name) => {
      if (loadedChunks2.has(name)) return Promise.resolve();
      if (inFlightChunks2.has(name)) return inFlightChunks2.get(name);
      const p = pendingChunks2.get(name); if (!p) return Promise.resolve();
      const promise = rangeGet(hierUrl, p.byteOffset, p.byteSize).then(buf => {
        const { nodes: nn, proxies: pp } = parsePotree2Chunk(buf, name, p.box);
        for (const [k, v] of nn) nodes.set(k, v);
        for (const [k, v] of pp) if (!loadedChunks2.has(k)) pendingChunks2.set(k, v);
        chunkBounds2.set(name, new Map([...pp].map(([k, v]) => [k, v.box])));
        updateByCoord2(nn);
        loadedChunks2.add(name);
        pendingChunks2.delete(name);
        inFlightChunks2.delete(name);
      }).catch(e => { inFlightChunks2.delete(name); throw e; });
      inFlightChunks2.set(name, promise);
      return promise;
    };

    // For a subtree at (L,x,y,z): load all pending proxy chunks overlapping the block [L, L+subtreeLevels].
    const ensureBlock2 = async (L, x, y, z) => {
      const maxLvl = L + SUBTREE_LEVELS;
      const cells = 2 ** L;
      const span = [0,1,2].map(k => (rootBox.max[k] - rootBox.min[k]) / cells);
      const tMin = [x,y,z].map((v,k) => rootBox.min[k] + v * span[k]);
      const tMax = tMin.map((v, k) => v + span[k]);
      const overlaps = (b) => [0,1,2].every(k => b.min[k] < tMax[k] && b.max[k] > tMin[k]);
      let changed = true;
      while (changed) {
        changed = false;
        const toLoad = [];
        for (const [nm, p] of pendingChunks2) {
          if (nm.length - 1 > maxLvl) continue;
          if (overlaps(p.box)) toLoad.push(nm);
        }
        // Bounded, as drainAll2 below: one block near the root can overlap hundreds of chunks.
        if (toLoad.length) { changed = true; await parallelMap(toLoad, loadChunk2, { concurrency: Math.min(defaultConcurrency(), 16) }); }
      }
    };

    // hierarchy=eager: drain every pending proxy chunk (whole hierarchy in RAM). Bounded concurrency
    // (mirrors the 1.x loadChunkRoots band fix above) — an unbounded Promise.all over every pending
    // chunk in one shot can fire hundreds/thousands of simultaneous range reads against the remote
    // source; a single connection reset/429 anywhere in that batch rejects the whole drain, which
    // surfaces as a broken/patchy octree once cache=hierarchy is requested (subtree requests then see
    // whatever partial `nodes` state existed at the moment of failure).
    const drainAll2 = async () => {
      while (pendingChunks2.size) {
        const batch = [...pendingChunks2.keys()];
        await parallelMap(batch, loadChunk2, { concurrency: Math.min(defaultConcurrency(), 16) });
      }
    };

    // The chunks on the way from the root to a node, loaded in turn until the node is in: a tile or fragment asked for
    // by name before its chunk was read (a client that kept the tree across a server restart) is found all the same.
    const ensurePath2 = async (name) => {
      while (!nodes.has(name)) {
        let best = null;
        for (const k of pendingChunks2.keys()) if (name.startsWith(k) && (!best || k.length > best.length)) best = k;
        if (!best) return;
        await loadChunk2(best);
      }
    };

    // Availability of the loaded nodes: byCoord2 is kept up to date as chunks load, with the same keys and the
    // same numPoints > 0 rule, so a subtree request reads it rather than walking every loaded node again.
    const buildAvail2 = () => byCoord2;

    const readTile = async (name, only) => {
      const n = nodes.get(name);
      if (!n || !n.byteSize) return null;
      return decodePotree2Node(meta, schema, n, await rangeGet(octreeUrl, n.byteOffset, n.byteSize), only);
    };

    const posAttr = (meta.attributes || []).find((a) => a.name === 'position');
    const zRange2 = zRangeOf(posAttr?.min?.[2], posAttr?.max?.[2]);
    const origin2 = originOf(rootBox, zRange2);
    const rootDiag2 = Math.hypot(rootBox.max[0]-rootBox.min[0], rootBox.max[1]-rootBox.min[1], rootBox.max[2]-rootBox.min[2]);
    ctx = { lazy2: true, nodes, pendingChunks2, ensureBlock2, drainAll2, buildAvail2, ensurePath2, byCoord: byCoord2, schema, meta,
            rootBox, origin: origin2, ...placeCtx(origin2, meta.projection || meta.crs || meta.wkt || null),
            zRange: zRange2,
            nodeOf: (name) => nodes.get(name),
            chunk: async (name) => { await ensurePath2(name); return nodes.has(name) ? (chunkBounds2.get(name) ?? null) : null; },
            rootDiag: rootDiag2, spacing: meta.spacing || rootDiag2 / 128,
            maxLevel: 24,
            readTile,
            rawTile: async name => {
              const n = nodes.get(name);
              if (!n || !n.byteSize) return null;
              return { kind: '2', raw: await rangeGet(octreeUrl, n.byteOffset, n.byteSize), node: { numPoints: n.numPoints },
                       meta: { scale: meta.scale, offset: meta.offset }, schema };
            } };
    console.log(`[potree-live] (2.0 lazy) ${url} → first chunk loaded (${nodes.size} nodes), pending=${pendingChunks2.size} proxy chunks`);
  }
  return ctx;
}, { failureTtlMs: 60_000 });   // a transient network failure must not pin the source as broken (see cache.js)

// A node box cut to the box the points fill (potreeTightBox): its points lie in both, and the octree's cube is as tall as
// the cloud is wide, so a cloud cut by level (a crypt, a roof) had boxes reaching far above and below its points. Explicit
// and curved trees carry it; an implicit tree's boxes are its cube's subdivision, by definition.
function tightNode(ctx, b) {
  if (ctx.tightBox === undefined) ctx.tightBox = ctx.rootBox ? potreeTightBox(ctx) : null;
  const t = ctx.tightBox;
  if (!t) return b;
  const min = [0, 1, 2].map((k) => Math.max(b.min[k], t.min[k]));
  return { min, max: [0, 1, 2].map((k) => Math.max(min[k], Math.min(b.max[k], t.max[k]))) };
}

// Explicit 3D Tiles tree from the Potree octree. Box = node AABB relative to the dataset origin
// (≈ ENU near the origin); geometric error = point spacing at that depth; ADD refine (children densify).
function buildTilesetExplicit(ctx, urlParam) {
  const { nodes, origin, transform, rootDiag, spacing } = ctx;
  const enc = encodeURIComponent(urlParam);
  const tileFor = (name) => {
    const node = nodes.get(name);
    const b = tightNode(ctx, node.box);
    const c = [0,1,2].map(k => (b.min[k] + b.max[k]) / 2 - origin[k]);
    const h = [0,1,2].map(k => Math.max((b.max[k] - b.min[k]) / 2, 0.01));
    const tile = {
      boundingVolume: { box: [c[0],c[1],c[2], h[0],0,0, 0,h[1],0, 0,0,h[2]] },
      geometricError: spacing / (2 ** node.depth),
      refine: 'ADD',
    };
    if (node.numPoints > 0) tile.content = { uri: `tile/${name}.glb?url=${enc}` };
    const kids = [];
    for (let c2 = 0; c2 < 8; c2++) { const ck = name + c2; if (nodes.has(ck)) kids.push(tileFor(ck)); }
    if (kids.length) tile.children = kids;
    return tile;
  };
  const root = tileFor('r');
  if (transform) root.transform = transform;
  return { asset: tilesetAsset('potree'), geometricError: rootDiag, root, extensionsUsed: ['3DTILES_content_gltf'] };
}

// Implicit octree: root box = full extent (centred on the origin in x and y); content/subtree templates use the
// "level-x-y-z" coord token; subtrees are built on the fly from the availability set.
function buildTilesetImplicit(ctx, urlParam) {
  const { rootBox, origin, transform, rootDiag, spacing, maxLevel } = ctx;
  const h = [0,1,2].map(k => Math.max((rootBox.max[k] - rootBox.min[k]) / 2, 0.01));
  const c = [0,1,2].map(k => (rootBox.min[k] + rootBox.max[k]) / 2 - origin[k]);   // 0 in x and y; z: the origin sits at the points' mid-height
  const box = [c[0],c[1],c[2], h[0],0,0, 0,h[1],0, 0,0,h[2]];
  return buildImplicitTileset({ tool: 'potree', box, rootGeometricError: rootDiag, contentGeometricError: spacing,
    maxLevel, subtreeLevels: SUBTREE_LEVELS, transform, urlParam });
}

// ── curved placement: an explicit tree, one hierarchy chunk per tileset ─────────────────────────────
//
// Each tile box is fitted to the node's PLACED box (copc-live's curvedBox: corners, or a 5×5 grid past 20 km, plus the
// sag of the ellipsoid between samples), clipped to the heights the points span (ctx.zRange). A chunk's tree stops at
// the roots of the chunks below it: each is a tile whose content is that chunk's own tileset (potreeFragment), with the
// error of its parent, so a client refines into it whenever it would have shown the node. Tile transforms chain
// through external tilesets, so a fragment has no transform of its own: its boxes are in the root frame too.

/** A node box cut to the box the points fill and the heights they span, as a sub-cube [x0,y0,z0, x1,y1,z1]. */
function placedCube(ctx, b0) {
  const b = tightNode(ctx, b0);
  let lo = b.min[2], hi = b.max[2];
  if (ctx.zRange) { lo = Math.max(lo, ctx.zRange[0]); hi = Math.min(hi, ctx.zRange[1]); if (hi < lo) hi = lo; }
  return [b.min[0], b.min[1], lo, b.max[0], b.max[1], hi];
}

/** The tree of one chunk, from its root `name`; `bounds` maps the roots of the chunks below to their boxes. */
function curvedChunkTree(ctx, name, bounds, curved, urlParam, inFragment) {
  const enc = encodeURIComponent(urlParam);
  const ge = (depth) => ctx.spacing / 2 ** depth;
  const box = (b) => curvedBox(placedCube(ctx, b), curved.toLocal);
  // from the root tileset (/stream/tileset.json) or from a fragment (/stream/potree/node/<name>.json)
  const tileUri = (n) => `${inFragment ? '../../' : ''}tile/${n}.glb?url=${enc}`;
  const nodeUri = (n) => `${inFragment ? '' : 'potree/node/'}${n}.json?url=${enc}`;
  const tileFor = (nm) => {
    const node = ctx.nodeOf(nm);
    const tile = { boundingVolume: { box: box(node.box) }, geometricError: ge(node.depth), refine: 'ADD' };
    if (node.numPoints > 0) tile.content = { uri: tileUri(nm) };
    const kids = [];
    for (let c = 0; c < 8; c++) {
      const cn = nm + c;
      if (bounds.has(cn)) kids.push({ boundingVolume: { box: box(bounds.get(cn)) }, geometricError: ge(node.depth), refine: 'ADD', content: { uri: nodeUri(cn) } });
      else if (ctx.nodeOf(cn)) kids.push(tileFor(cn));
    }
    if (kids.length) tile.children = kids;
    return tile;
  };
  return tileFor(name);
}

async function curvedTileset(ctx, urlParam, curved) {
  const bounds = await ctx.chunk('r');
  const root = bounds && ctx.nodeOf('r') ? curvedChunkTree(ctx, 'r', bounds, curved, urlParam, false)
    : { boundingVolume: { box: curvedBox(placedCube(ctx, ctx.rootBox), curved.toLocal) }, geometricError: ctx.spacing, refine: 'ADD' };
  root.transform = curved.transform;
  return { asset: tilesetAsset('potree'), geometricError: ctx.rootDiag, root, extensionsUsed: ['3DTILES_content_gltf'] };
}

/**
 * One hierarchy chunk of a curved tree, as an external tileset: its root is the chunk's root node `name`, its leaves the
 * roots of the chunks below. Null when the placement asked for is not curved, or the chunk does not exist.
 */
export async function potreeFragment(url, name, opts = {}) {
  if (!/^r[0-7]+$/.test(name)) return null;
  const ctx = await getCtx(url);
  const curved = curvedFor(ctx, opts.crs, curvedMode(opts), 'potree-live');
  if (!curved) return null;
  const bounds = await ctx.chunk(name);
  if (!bounds || !ctx.nodeOf(name)) return null;
  return { asset: tilesetAsset('potree'), geometricError: ctx.spacing / 2 ** (name.length - 2), root: curvedChunkTree(ctx, name, bounds, curved, url, true) };
}

async function serveTileGlb(ctx, name, colorsEnc, attrSpec = null, curved = null, sc = null) {
  // Eager ctx has a full node map to gate on; lazy ctx (1.x .hrc) has no map — rely on readTile
  // returning null for a missing/empty node.
  if (ctx.nodes) { const node = ctx.nodes.get(name); if (!node || !node.numPoints) return null; }
  const here = async () => {
    // 2.0: range read+decode; 1.x: per-node fetch+decode. Only the scalar attributes the tile will carry are decoded.
    const data = await ctx.readTile(name, wantedAttributeNames(attrSpec));
    const glb = await potreeDataGlb(data, { origin: ctx.origin, colors: colorsEnc, attributes: attrSpec, toLocal: curved?.toLocal ?? null, subCube: sc });
    return glb ? Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength) : null;   // wrapped, not copied
  };
  const pool = tilePoolFor(TILE_TASKS);
  if (!pool || !ctx.rawTile) return here();
  // TILED_WORKERS: this thread only fetches the node's bytes; a worker decodes them and builds the GLB. A tile the
  // workers had no memory for is built here instead, one at a time (runTileTaskOr).
  const t = await ctx.rawTile(name);
  if (!t) return null;
  // An uncompressed node of a few thousand points is decoded and written in a fraction of a millisecond (0.25 ms for
  // 6 500 points): less than the trip to a worker and back, so it is built here from the bytes just read. LAZ and
  // brotli nodes, and large ones, go to a worker.
  if (t.raw.length < INLINE_BYTES && !(t.kind === '1' ? t.spec.isLaz : t.schema.isBrotli)) {
    const only = wantedAttributeNames(attrSpec);
    const data = t.kind === '2' ? decodePotree2Node(t.meta, t.schema, t.node, t.raw, only) : await decodePotree1Node(t.spec, t.node, t.raw, only);
    const glb = await potreeDataGlb(data, { origin: ctx.origin, colors: colorsEnc, attributes: attrSpec, toLocal: curved?.toLocal ?? null, subCube: sc });
    return glb ? Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength) : null;
  }
  const raw = ownBytes(t.raw);
  const glb = await runTileTaskOr(pool, TILE_TASKS, 'potreeTileTask', { ...t, raw, origin: ctx.origin, colors: colorsEnc, attributes: attrSpec, curved: curved?.spec ?? null, subCube: sc }, [raw.buffer], here);
  return !glb || Buffer.isBuffer(glb) ? glb : Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength);
}

// ── 1.x explicit tree (&tiling=explicit): drains every .hrc chunk up front, then builds one complete
// tree with plain relative-through-/stream tile URIs — no cross-endpoint fragment continuation. (An
// earlier version lazily fragmented this the same way the top-level 1.x LAZY tileset's own tree does,
// with chunk boundaries as external-tileset refs — dropped as unnecessary complexity: full
// materialization is fine size-wise since Potree is already well-chunked, and implicit tiling, the
// default, remains the path for genuinely huge datasets.)
async function buildTilesetExplicit1x(ctx, urlParam) {
  const { src, origin, transform, rootDiag, spacing } = ctx;
  const enc = encodeURIComponent(urlParam);
  await ctx.drainAll();
  const boxOfTile = (b) => {
    const c = [0,1,2].map(k => (b.min[k]+b.max[k])/2 - origin[k]);
    const h = [0,1,2].map(k => Math.max((b.max[k]-b.min[k])/2, 0.01));
    return [c[0],c[1],c[2], h[0],0,0, 0,h[1],0, 0,0,h[2]];
  };
  const geAt = (depth) => spacing / (2 ** depth);
  const tileFor = (name) => {
    const node = src.nodes.get(name);
    if (!node) return null;
    const tile = { boundingVolume: { box: boxOfTile(tightNode(ctx, node.box)) }, geometricError: geAt(node.depth), refine: 'ADD' };
    if (node.numPoints > 0) tile.content = { uri: `/stream/tile/${name}.glb?url=${enc}&format=potree` };
    const kids = [];
    for (let c = 0; c < 8; c++) {
      if (!((node.mask >> c) & 1)) continue;            // child doesn't exist
      const t = tileFor(name + c); if (t) kids.push(t); // drained → every child is resident
    }
    if (kids.length) tile.children = kids;
    return tile;
  };
  const root = tileFor('r') || { boundingVolume: { box: boxOfTile(src.boxOf('r')) }, geometricError: geAt(0), refine: 'ADD' };
  if (transform) root.transform = transform;
  return { asset: tilesetAsset('potree'), geometricError: rootDiag, root, extensionsUsed: ['3DTILES_content_gltf'] };
}

// Pure builders the /stream dispatcher reuses. Tile token is a Potree name (explicit, "r012") OR a
// "level-x-y-z" coord (implicit) — potreeTile resolves either.
export const potreeTileRe = /^([r0-7]+|\d+-\d+-\d+-\d+)$/;
// What a client needs to read this cloud ITSELF instead of through /stream (the aggregate's
// `&native=1` leaves, rendered by 3DTRjs's PotreePlugin): the source version and node encoding, so it
// can tell whether its own loader copes, and `origin` — the point in SOURCE coordinates that tile
// coordinates are relative to. Native-coords → ECEF is then `root.transform · translate(−origin)`,
// with any &crs= override and &lon=&lat= placement already folded into root.transform.
function nativeInfo(ctx) {
  const origin = ctx.origin.map((v) => +v.toFixed(4));
  if (ctx.meta) return { format: 'potree', version: String(ctx.meta.version ?? '2.0'), encoding: String(ctx.meta.encoding || 'DEFAULT').toUpperCase(), origin };
  const pa = ctx.src?.meta?.pointAttributes;
  // 1.x: a pointAttributes STRING ("LAS"/"LAZ") means each node is a LAS/LAZ file; a list means .bin
  return { format: 'potree', version: String(ctx.src?.version ?? '1.x'), encoding: typeof pa === 'string' ? pa.toUpperCase() : 'BINARY', origin };
}

// The box the points really fill, in source coordinates: Potree 1.x `tightBoundingBox`, Potree 2 the position
// attribute's min/max. The octree's `boundingBox` is a cube as tall as the cloud is wide (Mont-Dore's top read 2,993 m),
// so heights, outlines and spheres measured on it are too big. Clipped to the cube; null when the metadata has none.
export function potreeTightBox(ctx) {
  const t = ctx.src?.meta?.tightBoundingBox;
  const pos = (ctx.meta?.attributes || []).find((a) => a.name === 'position');
  const min = t ? [t.lx, t.ly, t.lz] : pos?.min, max = t ? [t.ux, t.uy, t.uz] : pos?.max;
  if (!Array.isArray(min) || !Array.isArray(max) || min.length < 3 || max.length < 3) return null;
  const lo = [0, 1, 2].map((k) => Math.max(min[k], ctx.rootBox.min[k])), hi = [0, 1, 2].map((k) => Math.min(max[k], ctx.rootBox.max[k]));
  return [...lo, ...hi].every(Number.isFinite) && lo.every((v, k) => v <= hi[k]) ? { min: lo, max: hi } : null;
}
export async function potreeTileset(url, opts = {}) {
  const ts = await potreeTilesetInner(url, opts);
  const ctx = await getCtx(url);
  const tb = potreeTightBox(ctx), tight = tb && tightRootBox(ctx, [...tb.min, ...tb.max], opts, 'potree-live');
  ts.root.extras = { ...(ts.root.extras || {}), native: nativeInfo(ctx), ...(tight ? { tight: { box: tight } } : {}) };
  // the cloud's own name (PotreeConverter 2 writes one in metadata.json): what /stream names the tileset after
  const name = ctx.meta?.name ?? ctx.src?.meta?.name;
  if (typeof name === 'string' && name.trim()) ts.asset = { ...ts.asset, extras: { ...(ts.asset.extras || {}), name: name.trim() } };
  return ts;
}
async function potreeTilesetInner(url, opts) {
  const ctx = await getCtx(url);
  const curved = curvedFor(ctx, opts.crs, curvedMode(opts), 'potree-live');
  const eager = opts.hierarchy === 'eager';
  if (eager) progressStart(url, 'Potree hierarchy drain (cache=hierarchy)');   // reported via /progress?key=url
  if (eager && ctx.drainAll2) await ctx.drainAll2();        // Potree 2.0 eager hierarchy (all chunks)
  if (eager && ctx.drainAll)  await ctx.drainAll();         // Potree 1.x eager hierarchy (all .hrc)
  if (eager) progressDone(url);
  else if (!curved) {                                       // cache=none: background prefetch (of implicit subtree blocks: not for a curved tree)
    const pf = opts.prefetch ?? 1;                          // 0 = none · N = N levels · -1 = all
    const drain = ctx.drainAll2 || ctx.drainAll;
    if (pf === -1 && drain) drain().catch(e => console.warn(`[potree-live] background drain failed: ${e.message}`));
    else if (pf > 0) {
      // background: a failed prefetch is retried by the next subtree request, so only log it
      const bg = (e) => console.warn(`[potree-live] background prefetch failed for ${url.split('?')[0].slice(-80)}: ${e.message}`);
      if (ctx.ensureBlock2) (async () => { for (let L = 0; L < pf; L++) await ctx.ensureBlock2(L * SUBTREE_LEVELS, 0, 0, 0); })().catch(bg); // 2.0
      else if (ctx.ensureBlock) Promise.resolve().then(() => ctx.ensureBlock('r', 0, SUBTREE_LEVELS * pf)).catch(bg);                      // 1.x
    }
  }
  // curved: the explicit tree of the first hierarchy chunk (curvedTileset); its root transform already holds any &crs=
  if (curved) return curvedTileset(ctx, url, curved);
  // 1.x .hrc: implicit by default (lazy subtrees); explicit = full materialization (drains every chunk)
  const ts = ctx.lazy ? (opts.tiling === 'explicit' ? await buildTilesetExplicit1x(ctx, url) : buildTilesetImplicit(ctx, url))
    : (opts.tiling === 'explicit' ? buildTilesetExplicit(ctx, url) : buildTilesetImplicit(ctx, url));
  if (opts.placement === 'none') { delete ts.root.transform; return ts; }   // source coordinates, local to the origin
  return withCrsOverride(ts, ctx, opts.crs, 'potree-live');
}
// The whole hierarchy into the cached ctx, for /stream's cache=refine (started when a client first
// refines below the root). Same drain as cache=hierarchy, without a request waiting on it.
export async function potreeDrain(url) {
  const ctx = await getCtx(url);
  const drain = ctx.drainAll2 || ctx.drainAll;
  if (!drain) return;
  progressStart(url, 'Potree hierarchy drain (cache=refine)');
  try { await drain(); } finally { progressDone(url); }
}
export async function potreeTile(url, token, opts = {}) {
  const ctx = await getCtx(url);
  // token is a Potree name ("r012", explicit) or a "level-x-y-z" coord (implicit). Lazy ctx resolves
  // coords by box-containment (nameForCoord); lazy2/eager ctx uses the byCoord map (populated as chunks load).
  const byName = /^[r0-7]+$/.test(token);
  const name = byName ? token
    : (ctx.lazy ? ctx.nameForCoord(...token.split('-').map(Number)) : ctx.byCoord?.get(token));
  if (!name) return null;
  if (byName && ctx.ensurePath2) await ctx.ensurePath2(name);   // 2.0: a node whose chunk is not read yet
  // curved: the node's box, for the grid its points are placed through (&crs= / &placement= ride on the tile URL)
  const curved = curvedFor(ctx, opts.crs, curvedMode(opts), 'potree-live');
  let sc = null;
  if (curved) {
    const box = ctx.lazy ? ctx.src.boxOf(name) : ctx.nodeOf(name)?.box;
    if (!box) return null;
    sc = placedCube(ctx, box);
  }
  return serveTileGlb(ctx, name, opts.colors, opts.attributes, curved, sc);
}
// A subtree is built once per dataset (keptSubtree): when its hierarchy chunks are in, its availability is final. Each
// request used to walk the chunks of its block again and rebuild the buffer, 585 key lookups, on the server's thread.
const subtrees = new WeakMap();   // ctx → Map(key → subtree buffer)
export async function potreeSubtree(url, key) {
  const ctx = await getCtx(url);
  let kept = subtrees.get(ctx);
  if (!kept) subtrees.set(ctx, kept = new Map());
  return keptSubtree(kept, key, async () => {
    if (ctx.lazy) {                                // load only the .hrc chunk(s) this subtree block needs
      const { level, x, y, z } = keyToCoords(key);
      const rootName = ctx.nameForCoord(level, x, y, z);
      await ctx.ensureBlock(rootName, level, SUBTREE_LEVELS);
      if (process.env.POTREE_DEBUG) console.log(`[potree-dbg] subtree ${key} rootName=${rootName} availSet=${ctx.availSet.size} has(key)=${ctx.availSet.has(key)}`);
      return buildSubtreeBuffer(key, ctx.availSet, SUBTREE_LEVELS);
    }
    if (ctx.lazy2) {
      const { level, x, y, z } = keyToCoords(key);
      await ctx.ensureBlock2(level, x, y, z);
      return buildSubtreeBuffer(key, ctx.buildAvail2(), SUBTREE_LEVELS);
    }
    return buildSubtreeBuffer(key, ctx.avail, SUBTREE_LEVELS);
  });
}

/** Try to handle a /potree/* request. Returns true iff it owned the response. */
// Direct /potree/* HTTP routes were removed 2026-07-02 — /stream/tileset.json?format=potree&url=<…>
// (and /stream/tile/…, /stream/subtrees/…) already cover every case these exposed; see CHANGELOG.
