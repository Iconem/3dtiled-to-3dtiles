#!/usr/bin/env node
/**
 * potree-to-3dtiles
 *
 * Converts a Potree octree point cloud → OGC 3D Tiles 1.1 (glTF POINTS tiles).
 * Auto-detects Potree **2.0** (metadata.json + hierarchy.bin + octree.bin) or
 * **1.x** (cloud.js + <octreeDir>/ .hrc + per-node .bin).
 *
 *   node src/index.js <potree-dir> <outDir>
 *
 * Octree → 3D Tiles tree (node 'r' + octant children); refine **ADD** (Potree children add
 * denser detail in sub-octants, like COPC); geometricError = point spacing per depth.
 * Points are emitted relative to the dataset centre (float32-safe); the root `transform` then places
 * that local frame on the globe from the cloud's CRS (cloud.js `projection` / metadata WKT) — same
 * origin + georefFromCrs() as the live /potree adapter, so prebuilt == live. Local origin if no CRS.
 *
 * Status: 2.0 decode is authoritative (PotreeConverter / potree23dtiles); 1.x is best-effort.
 * Both UNTESTED here (no sample in repo) — validate against a real dataset.
 */
import { tilesetAsset } from '../../core/generator.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'node:url';
import { loadPotree2 } from './potree2.js';
import { loadPotree1 } from './potree1.js';
import { nodeGlb } from './tile-task.js';
import { defaultConcurrency, convertTiles, georefFromCrs,
         coordsToKey, octreeSubCube, cubeToBox, buildSubtreeBuffer, subtreeRootKeys } from '../../core/index.js';
import { geoidHeight, wktHeightsAreGravity } from '../../core/geoid.js';

const TILE_TASK = new URL('./tile-task.js', import.meta.url).href;   // what a tile worker runs
const SUBTREE_LEVELS = 3;

// Spatial octree index (level,x,y,z) of a node, derived from its box vs the root box (exact integers —
// Potree boxes are exact octant subdivisions). Robust to octant-bit convention (uses position, not bits).
function coordsOfBox(box, rootBox, depth) {
  const cells = 2 ** depth;
  const idx = k => {
    const span = (rootBox.max[k] - rootBox.min[k]) / cells;
    return span > 0 ? Math.min(cells - 1, Math.max(0, Math.round((box.min[k] - rootBox.min[k]) / span))) : 0;
  };
  return { level: depth, x: idx(0), y: idx(1), z: idx(2) };
}

/** Uniform in-process entry: convert a Potree 2.0 or 1.x octree → 3D Tiles POINTS. */
export async function convert(inDir, outDir, opts = {}) {
  if (!inDir || !outDir) throw new Error('Usage: potree-to-3dtiles <potree-dir> <outDir>');
  const t0 = Date.now();
  // The octree's own entry file names its folder too: …/cloud.js or …/metadata.json is read as the folder it is in.
  if (/^(cloud\.js|metadata\.json)$/i.test(path.basename(inDir)) && (await fs.stat(inDir).catch(() => null))?.isFile()) inDir = path.dirname(inDir);
  const has = async f => !!(await fs.stat(path.join(inDir, f)).catch(() => null));
  // Prefer cloud.js (Potree 1.x) over metadata.json: the mirrored .src dir may contain stale
  // Potree 2.0 files from a previous run with a colliding cache key.
  const src = (await has('cloud.js'))      ? await loadPotree1(inDir)
            : (await has('metadata.json')) ? await loadPotree2(inDir)
            : null;
  if (!src) throw new Error('No metadata.json (Potree 2.0) or cloud.js (Potree 1.x) found in ' + inDir);

  const nodeCount = src.nodes.size;
  console.log(`Potree ${src.version}: ${nodeCount} octree nodes`);
  console.log(`  est ~${Math.ceil(nodeCount * 0.03)}s (parallel: ${defaultConcurrency()} lanes)`);
  await fs.mkdir(path.join(outDir, 'tiles'), { recursive: true });

  const gc = [0,1,2].map(k => (src.rootBox.min[k] + src.rootBox.max[k]) / 2); // global centre
  // As the live stream (tile-server/potree-live.js): a tile's error is the spacing halved per level, the cube's
  // diagonal / 128 when the cloud states no spacing (it was the X width / 128), and the tileset-level error is the
  // cube's diagonal (it was the spacing).
  const rootDiag = Math.hypot(src.rootBox.max[0] - src.rootBox.min[0], src.rootBox.max[1] - src.rootBox.min[1], src.rootBox.max[2] - src.rootBox.min[2]);
  const rootSpacing = src.spacing || rootDiag / 128;
  // Georef the local frame: points + boxes are emitted relative to `gc` (projected coords), so place
  // that frame on the globe via the cloud's CRS (cloud.js `projection` / metadata WKT) — same origin
  // and same georefFromCrs() the live /potree adapter uses, so prebuilt == live placement. null when
  // the cloud carries no CRS (stays at local origin, as before).
  const transform = georefFromCrs(gc, src.crs, 'potree-offline', { undulation: wktHeightsAreGravity(src.crs) ? geoidHeight : undefined });

  // Z-up box (dataset is Z-up) relative to global centre.
  const boxOf = (b) => {
    const c = [0,1,2].map(k => (b.min[k]+b.max[k])/2 - gc[k]);
    const h = [0,1,2].map(k => Math.max((b.max[k]-b.min[k])/2, 1e-4));
    return [c[0],c[1],c[2], h[0],0,0, 0,h[1],0, 0,0,h[2]];
  };

  // ── 1) Walk the octree to collect the node list (no point arrays held yet) ──
  // Memory stays bounded: we only collect node descriptors here; each node's
  // point arrays are decoded lazily inside the parallel task below and dropped
  // as soon as its GLB is written.
  const order = [];                 // node names in deterministic DFS order
  const childrenOf = new Map();     // name → [childNames] (only nodes that exist)
  (function walk(name) {
    const node = src.nodes.get(name);
    if (!node) return false;
    order.push(name);
    const kids = [];
    for (let c = 0; c < 8; c++) { if (walk(name + c)) kids.push(name + c); }
    childrenOf.set(name, kids);
    return true;
  })('r');

  if (!src.nodes.get('r')) {
    await src.close();
    throw new Error(
      `No tiles produced: 0 octree nodes were read from ${inDir}. ` +
      `For Potree 1.x this usually means an unsupported layout — e.g. an inline ` +
      `"hierarchy" array in cloud.js with flat data/<name>.bin files and no .hrc ` +
      `(stale 1.4), or LAZ-encoded nodes (pointAttributes:"LAZ") which this reader ` +
      `cannot decode. Refusing to write an invalid tileset with root:null.`
    );
  }

  // ── 2) Parallel per-node: decode → build POINTS GLB → write ─────────────────
  // Bounded concurrency keeps at most N nodes' point arrays alive at once.
  // Both COPC and Potree are octrees → default to IMPLICIT tiling (subtree files); explicit is opt-out.
  const tiling = opts.tiling === 'explicit' ? 'explicit' : 'implicit';
  const rootCube = [...src.rootBox.min, ...src.rootBox.max];
  // With tile workers (TILED_WORKERS, or opts.workers) each node is read, decoded and written on a worker thread;
  // a source that cannot say where a node's bytes are on disk (src.rawNode) stays on this thread.
  // core's convertTiles is that loop, the same one every converter uses.
  let written = 0;
  const hasContent = new Set();     // explicit: names that produced a GLB
  const coordSet = new Set();       // implicit: "level-x-y-z" keys that produced a GLB
  const coordOf = new Map();        // name → its implicit coordinates, worked out once
  const tilePathOf = (name) => {
    const node = src.nodes.get(name);
    const coord = tiling === 'implicit' ? coordsOfBox(node.box, src.rootBox, node.depth) : null;
    coordOf.set(name, coord);
    return coord ? path.join(outDir, 'tiles', `${coord.level}`, `${coord.x}`, `${coord.y}`, `${coord.z}.glb`)
                 : path.join(outDir, `tiles/${name}.glb`);
  };
  const names = order.filter((name) => { const node = src.nodes.get(name); return node && node.numPoints > 0; });
  const { workers } = await convertTiles(names, {
    module: TILE_TASK, fn: 'potreeNodeToFile', workers: src.rawNode ? opts.workers : 0,
    task: (name) => ({ ...src.rawNode(src.nodes.get(name)), gc, tilePath: tilePathOf(name) }),
    here: async (name) => {
      const tp = tilePathOf(name);
      const glb = await nodeGlb(await src.readNode(src.nodes.get(name)), gc);
      if (!glb) return false;
      await fs.mkdir(path.dirname(tp), { recursive: true });
      await fs.writeFile(tp, glb);
      return true;
    },
    onResult: (name, ok) => {   // a node with no points left after decoding writes nothing
      if (!ok) return;
      const coord = coordOf.get(name);
      if (coord) { src.nodes.get(name)._coord = coord; coordSet.add(coordsToKey(coord.level, coord.x, coord.y, coord.z)); }
      else hasContent.add(name);
      if (++written % 50 === 0) process.stdout.write(`\r  ${written} tiles`);
    },
  });
  if (workers) console.log(`  tile workers: ${workers} threads`);
  process.stdout.write(`\r  ${written} tiles\n`);

  // ── 3) Assemble the tileset ──────────────────────────────────────────────────
  let tileset;
  if (tiling === 'implicit') {
    // Validate the spatial (level,x,y,z) mapping: the implicit-derived box must equal the node box.
    let maxLevel = 0, mismatch = 0;
    for (const name of order) {
      const node = src.nodes.get(name); if (!node?._coord) continue;
      const { level, x, y, z } = node._coord;
      if (level > maxLevel) maxLevel = level;
      const derived = cubeToBox(octreeSubCube(rootCube, level, x, y, z), gc);
      const explicitBox = boxOf(node.box);
      if (derived.some((v, i) => Math.abs(v - explicitBox[i]) > 1e-3 * (Math.abs(explicitBox[i]) + 1))) mismatch++;
    }
    if (mismatch) console.warn(`  ⚠ ${mismatch} implicit box mismatches — implicit tiling may misplace tiles`);

    console.log('Writing subtrees...');
    let subtreeDone = 0;
    for (const key of subtreeRootKeys(coordSet, maxLevel, SUBTREE_LEVELS)) {
      const [level, x, y, z] = key.split('-');
      const sp = path.join(outDir, 'subtrees', level, x, y, `${z}.subtree`);
      await fs.mkdir(path.dirname(sp), { recursive: true });
      await fs.writeFile(sp, buildSubtreeBuffer(key, coordSet, SUBTREE_LEVELS));
      subtreeDone++;
    }
    await src.close();
    tileset = {
      asset: tilesetAsset('potree'),
      geometricError: rootDiag,
      root: {
        boundingVolume: { box: boxOf(src.rootBox) }, refine: 'ADD', geometricError: rootSpacing,
        ...(transform ? { transform } : {}),
        implicitTiling: { subdivisionScheme: 'OCTREE', availableLevels: maxLevel + 1, subtreeLevels: SUBTREE_LEVELS, subtrees: { uri: 'subtrees/{level}/{x}/{y}/{z}.subtree' } },
        content: { uri: 'tiles/{level}/{x}/{y}/{z}.glb' },
      },
    };
    console.log(`  ${subtreeDone} subtrees, ${maxLevel + 1} levels`);
  } else {
    const buildTile = (name) => {
      const node = src.nodes.get(name);
      const tile = { boundingVolume: { box: boxOf(node.box) }, geometricError: rootSpacing / Math.pow(2, node.depth), refine: 'ADD' };
      if (hasContent.has(name)) tile.content = { uri: `tiles/${name}.glb` };
      const children = (childrenOf.get(name) || []).map(buildTile);
      if (children.length) tile.children = children;
      return tile;
    };
    const root = buildTile('r');
    if (transform) root.transform = transform;
    await src.close();
    tileset = { asset: tilesetAsset('potree'), geometricError: rootDiag, root };
  }

  await fs.writeFile(path.join(outDir, 'tileset.json'), JSON.stringify(tileset, null, 2));
  const el = (Date.now() - t0) / 1000;
  console.log(`Done → ${outDir}/tileset.json  (${written} POINTS tiles, Potree ${src.version}, ${tiling} tiling)`);
  console.log(`  Actual time: ${el < 60 ? el.toFixed(1)+'s' : (el/60).toFixed(1)+' min'}  (georef=${!!transform}${src.crs ? '' : ' — no CRS, local origin'})`);
  return { format: 'potree', outDir, tiles: written };
}

// ── CLI shim: run only when invoked directly (not when imported by the meta-converter) ──
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const flag = n => { const i = args.indexOf(`--${n}`); if (i >= 0) return args[i + 1]; const eq = args.find(a => a.startsWith(`--${n}=`)); return eq ? eq.slice(n.length + 3) : undefined; };
  const pos = []; for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) { if (args[i] === '--tiling' || args[i] === '--workers') i++; continue; } pos.push(args[i]); }
  convert(pos[0], pos[1], { tiling: flag('tiling'), workers: flag('workers') }).then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
}
