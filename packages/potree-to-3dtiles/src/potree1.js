/**
 * potree1.js — Potree 1.x reader. Handles BOTH hierarchy layouts and BOTH node encodings:
 *
 *   layout: `.hrc`  (1.7) — cloud.js has `hierarchyStepSize`; hierarchy in `<name>.hrc` chunks;
 *                            node files chunked under `data/r/<5-char dirs>/<name>.<ext>`.
 *           inline (1.4) — cloud.js has an inline `hierarchy: [[name,numPoints], …]` array, NO
 *                            hierarchyStepSize, NO `.hrc`; node files FLAT at `data/<name>.<ext>`.
 *   encoding: `.bin` — POSITION_CARTESIAN uint32×3 → pos·scale + NODE.box.min (per-node origin),
 *                       colour uint8×3/4. (`pointAttributes` is an array of attribute names.)
 *             `.laz` — `pointAttributes:"LAZ"`: each node is a standalone LAZ file (absolute LAS
 *                       coords via its own header scale/offset); decoded with laz-perf (copc `Las`).
 *
 * This makes "tiled LAZ" Potree clouds (one .laz per octree node) convertible, e.g. lion_takanawa_laz.
 */
import fs   from 'fs/promises';
import path from 'path';
import { Las } from 'copc';
import { lasRecords, readLasField, LAS_RGB } from '../../core/las-format.js';

const ATTR_SIZE = { // bytes per attribute name (Potree 1.x .bin point attribute sizes)
  POSITION_CARTESIAN: 12, RGBA_PACKED: 4, COLOR_PACKED: 4, RGB_PACKED: 3, RGBA: 4, RGB: 3,
  INTENSITY: 2, CLASSIFICATION: 1, RETURN_NUMBER: 1, NUMBER_OF_RETURNS: 1, SOURCE_ID: 2,
  GPS_TIME: 8, NORMAL_FLOATS: 12, NORMAL_OCT16: 2, NORMAL: 12, NORMAL_SPHEREMAPPED: 2,
};

// Potree octant→sub-box mapping (Potree `PointCloudOctreeGeometryNode.createChildAABB`):
// child index bit 0 (0b001) → Z, bit 1 (0b010) → Y, bit 2 (0b100) → X. (NOT bit0→X — that
// X/Z swap put deep nodes in the wrong octant; verified via child→root NN: 0.03 vs 0.81.)
function childBox(box, oct) {
  const mn = box.min, mx = box.max;
  const x = (mn[0]+mx[0])/2, y = (mn[1]+mx[1])/2, z = (mn[2]+mx[2])/2;
  return {                                            // bit2 → X, bit1 → Y, bit0 → Z
    min: [oct & 4 ? x : mn[0], oct & 2 ? y : mn[1], oct & 1 ? z : mn[2]],
    max: [oct & 4 ? mx[0] : x, oct & 2 ? mx[1] : y, oct & 1 ? mx[2] : z],
  };
}

/**
 * @param {string} dir  dataset dir (used only by the default fs reader)
 * @param {object} [opts] opts.read(relPath) → Promise<Buffer>; relPath is forward-slash relative to
 *   the dataset root (e.g. "cloud.js", "data/r/00000/r00000.bin"). Default reads from local fs.
 *   The live tile-server passes a fetch-based reader so the SAME 1.x logic serves over HTTP.
 */
// Parse cloud.js leniently: it's pure JSON on disk, but when served over HTTP by a dev server that
// transforms .js (e.g. Vite appends an HMR/module footer), there's trailing non-JSON. Extract the
// first balanced {…} object and parse that.
export function parseCloudJs(text) {
  try { return JSON.parse(text); } catch { /* fall through to brace extraction */ }
  const s = text.indexOf('{');
  if (s < 0) throw new Error('cloud.js: no JSON object found');
  let depth = 0, inStr = false, esc = false;
  for (let i = s; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; }
    else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(text.slice(s, i + 1));
  }
  throw new Error('cloud.js: unbalanced JSON');
}

export async function loadPotree1(dir, opts = {}) {
  const read = opts.read || (rel => fs.readFile(path.join(dir, ...rel.split('/'))).then(Buffer.from));
  const cloud = parseCloudJs((await read('cloud.js')).toString('utf8'));

  const octreeDir = cloud.octreeDir || 'data';            // forward-slash relative; reader resolves it
  const stepSize  = cloud.hierarchyStepSize ?? 5;
  const bb  = cloud.boundingBox;
  const min = [bb.lx ?? bb.min[0], bb.ly ?? bb.min[1], bb.lz ?? bb.min[2]];
  const max = [bb.ux ?? bb.max[0], bb.uy ?? bb.max[1], bb.uz ?? bb.max[2]];
  const rootBox = { min, max };
  const scale = Array.isArray(cloud.scale) ? cloud.scale : [cloud.scale, cloud.scale, cloud.scale];

  const isLaz   = typeof cloud.pointAttributes === 'string' && /LAZ/i.test(cloud.pointAttributes);
  const inline  = Array.isArray(cloud.hierarchy);          // 1.4 inline-hierarchy layout
  const ext     = isLaz ? 'laz' : 'bin';

  // .bin attribute layout (not used for LAZ nodes, which carry their own LAS header).
  let pointSize = 0; const attrs = [];
  if (!isLaz && Array.isArray(cloud.pointAttributes)) {
    // 1.7 lists attribute NAMES ("POSITION_CARTESIAN"); 1.8 lists OBJECTS
    // ({ name, size, elements, elementSize, type }). The object's own byte size is authoritative when
    // present. An earlier version read `name.byteSize` — a field 1.8 does not have — so every
    // attribute size was undefined, pointSize became NaN, every node decoded to zero points, and the
    // server answered "no such node" for the ROOT tile: roughly half of Iconem's Potree datasets
    // (every 1.8 one) streamed as an empty bounding volume.
    for (const a of cloud.pointAttributes) {
      const attrName = typeof a === 'string' ? a : a.name;
      const declared = typeof a === 'object'
        ? (a.size ?? a.byteSize ?? (a.elements && a.elementSize ? a.elements * a.elementSize : undefined))
        : undefined;
      const sz = declared ?? ATTR_SIZE[attrName];
      if (!Number.isFinite(sz) || sz <= 0) throw new Error(`potree 1.x: unknown size for point attribute ${JSON.stringify(attrName)}`);
      attrs.push({ name: attrName, offset: pointSize, size: sz });
      pointSize += sz;
    }
  }
  const posA = attrs.find(a => /POSITION/i.test(a.name));
  const colA = attrs.find(a => /RGBA|RGB|COLOR/i.test(a.name));
  const intA = attrs.find(a => /^INTENSITY$/i.test(a.name) && a.size === 2);
  const clsA = attrs.find(a => /^CLASSIFICATION$/i.test(a.name) && a.size === 1);

  // Node file path: flat for inline (1.4); chunked dirs for .hrc (1.7). Forward-slash relative.
  const chunkDirs = (name) => {                            // ["r","00000",…] up to the node's chunk depth
    const idx = name.substring(1), parts = Math.floor(idx.length / stepSize);
    const segs = ['r'];
    for (let i = 0; i < parts; i++) segs.push(idx.substr(i * stepSize, stepSize));
    return segs;
  };
  const nodeFile = (name) => inline
    ? `${octreeDir}/${name}.${ext}`
    : [octreeDir, ...chunkDirs(name), `${name}.${ext}`].join('/');
  const hrcRel = (name) => [octreeDir, ...chunkDirs(name)].join('/');   // dir holding <name>.hrc

  const nodes = new Map();
  // Box of any node, derived purely from its name (octant path) — lets the lazy path place a node
  // without having the whole hierarchy in memory.
  const boxOf = (name) => { let b = rootBox; for (const ch of name.slice(1)) b = childBox(b, +ch); return b; };
  let loadChunk = null;   // lazy single-.hrc-chunk loader (set below for the .hrc layout)

  if (inline) {
    // Build the tree directly from the inline [name, numPoints] list; boxes by octant subdivision.
    for (const entry of cloud.hierarchy) {
      const name = entry[0], numPoints = entry[1];
      let box = rootBox;
      for (const ch of name.slice(1)) box = childBox(box, +ch);
      nodes.set(name, { name, numPoints, depth: name.length - 1, box });
    }
  } else {
    // Load ONE `.hrc` chunk (5 B/node: childMask u8 + numPoints u32) covering `stepSize` levels from
    // `name`; fills `nodes`; returns the boundary children [{name,box}] where the NEXT chunk begins. `added`, when
    // given, receives the nodes of this chunk: the live server indexes those, not the whole map again.
    async function loadOneChunk(name, box, added = null) {
      let buf;
      // Only a chunk that is not there is an empty branch. A read that failed must reach the caller: the live server
      // remembers a loaded chunk, so swallowing the error dropped that whole branch until a restart.
      try { buf = await read(`${hrcRel(name)}/${name}.hrc`); }
      catch (e) { if (e.code === 'ENOENT' || [403, 404, 410].includes(e.status)) return []; throw e; }
      // breadth first, as the file lists its nodes: record `rec` is the node at the same place in the queue
      const queue = [{ name, box }]; const boundary = [];
      for (let rec = 0; rec < queue.length && rec * 5 < buf.length; rec++) {
        const { name: nm, box: bx } = queue[rec];
        const mask = buf.readUInt8(rec * 5);
        const numPoints = buf.readUInt32LE(rec * 5 + 1);
        // A count of 0 does not mean empty. PotreeConverter 1.x clouds can record 0 for a leaf whose .bin holds
        // thousands of points (on one 1.3 billion point cloud, 169,134 of 209,474 nodes, about 3/4 of the points).
        // Potree reads a node because it is listed and takes its size from the file; so do the readers here.
        const node = { name: nm, numPoints: numPoints || 1, depth: nm.length - 1, box: bx, mask };
        nodes.set(nm, node);
        if (added) added.push(node);
        const depthInChunk = nm.length - name.length;
        for (let c = 0; c < 8; c++) {
          if (!((mask >> c) & 1)) continue;
          const cb = childBox(bx, c), cn = nm + c;
          if (depthInChunk + 1 >= stepSize) boundary.push({ name: cn, box: cb });
          else queue.push({ name: cn, box: cb });
        }
      }
      return boundary;
    }
    loadChunk = loadOneChunk;   // expose for the lazy streaming path (one chunk per request)

    // Eager full walk (offline converter + non-lazy live): recurse into every child chunk. Bounded
    // parallel — the original sequential `for…await` serialized thousands of HTTP round-trips for big
    // clouds (e.g. a 302M-pt Potree 1.7 cloud) and hung for minutes. `nodes` is a Map; concurrent
    // .set() is safe in single-threaded JS (async interleaving, no data race).
    async function loadHrc(name, box) {
      const boundary = await loadOneChunk(name, box);
      const LIMIT = 24;
      for (let i = 0; i < boundary.length; i += LIMIT)
        await Promise.all(boundary.slice(i, i + LIMIT).map(b => loadHrc(b.name, b.box)));
    }
    if (!opts.lazy) await loadHrc('r', rootBox);
  }

  // ── Node readers: fetch the node's file, then decode it. The two halves are apart so that a tile worker can do
  // the decode from bytes the main thread fetched (decodePotree1Node, with `decodeSpec`, which is plain data). ──
  const decodeSpec = { isLaz, pointSize, posA, colA, intA, clsA, scale, min };
  const readBytes = async (node) => { try { return await read(nodeFile(node.name)); } catch { return null; } };
  const readNode = async (node, only) => { const bytes = await readBytes(node); return bytes ? decodePotree1Node(decodeSpec, node, bytes, only) : null; };
  // cloud.js may carry a CRS (`projection` = WKT/proj4) — surface it for downstream geo-referencing
  // (e.g. a future potree-to-copc, which needs the CRS in the COPC/LAS WKT VLR).
  const crs = cloud.projection || cloud.srs || cloud.wkt || null;
  // where a node's bytes are on disk and what decodes them, as plain data, for a tile worker (tile-task.js); only a
  // local directory has one (a reader injected through opts.read fetches from elsewhere).
  const rawNode = opts.read ? null : (node) => ({ kind: '1', file: path.join(dir, ...nodeFile(node.name).split('/')), spec: decodeSpec, node: { name: node.name, box: node.box } });
  return { version: cloud.version || '1.x', meta: cloud, nodes, rootBox, spacing: cloud.spacing, crs,
           readNode, readBytes, decodeSpec, rawNode, boxOf, loadChunk, stepSize, inline, close: () => {} };
}

// `only`: the glTF names of the scalar attributes to decode (`_INTENSITY`, `_CLASSIFICATION`); all of them when omitted.
const wants = (only, name) => !only || only.includes(name);

async function decodeLazNode(bytes, only) {
  const header = Las.Header.parse(bytes);
  const records = await Las.PointData.decompressFile(bytes);   // laz-perf WASM
  const view = Las.View.create(records, header);
  const n = view.pointCount;
  // The records are read directly where their format is a known one (core/las-format.js): a view's getter is a closure
  // call and a bounds check per value. Same values.
  const rec = lasRecords({ buffer: records, header }, n);
  const positions = new Float64Array(n * 3);   // world coords (UTM etc.) → float64; caller subtracts origin then casts
  if (rec) {
    const { dv, len } = rec, [sx, sy, sz] = rec.scale, [tx, ty, tz] = rec.offset;
    for (let i = 0, o = 0; i < n; i++, o += len) { positions[i*3] = dv.getInt32(o, true) * sx + tx; positions[i*3+1] = dv.getInt32(o + 4, true) * sy + ty; positions[i*3+2] = dv.getInt32(o + 8, true) * sz + tz; }
  } else {
    const gx = view.getter('X'), gy = view.getter('Y'), gz = view.getter('Z');
    for (let i = 0; i < n; i++) { positions[i*3] = gx(i); positions[i*3+1] = gy(i); positions[i*3+2] = gz(i); }
  }
  const attributes = {};
  const column = (key, out) => {
    if (rec && readLasField(rec, key, n, out)) return out;
    const g = view.getter(key); for (let i = 0; i < n; i++) out[i] = g(i);
    return out;
  };
  if (wants(only, '_INTENSITY')) try { attributes._INTENSITY = column('Intensity', new Uint16Array(n)); } catch { /* none */ }
  if (wants(only, '_CLASSIFICATION')) try { attributes._CLASSIFICATION = column('Classification', new Uint8Array(n)); } catch { /* none */ }
  // Colours as the file stores them, RGB: no RGB gives null, which buildPointsGlb writes white (intensity as grey rendered near-black).
  let colors = null;
  const at = rec ? LAS_RGB[rec.pdrf] : undefined;
  let gr = null, gg = null, gb = null;
  if (at === undefined) try { gr = view.getter('Red'); gg = view.getter('Green'); gb = view.getter('Blue'); } catch { gr = null; }
  if (at !== undefined || gr) {
    const rgb = new Uint16Array(n * 3);
    if (at !== undefined) { const { u8, len } = rec; for (let i = 0, o = at, c = 0; i < n; i++, o += len, c += 3) { rgb[c] = u8[o] | (u8[o + 1] << 8); rgb[c + 1] = u8[o + 2] | (u8[o + 3] << 8); rgb[c + 2] = u8[o + 4] | (u8[o + 5] << 8); } }
    else for (let i = 0; i < n; i++) { rgb[i*3] = gr(i); rgb[i*3+1] = gg(i); rgb[i*3+2] = gb(i); }
    // LAS colour is nominally 16-bit; detect 8-bit-in-16 by sampling the max.
    let cmax = 0; for (let i = 0, m = Math.min(n, 4096) * 3; i < m; i++) if (rgb[i] > cmax) cmax = rgb[i];
    if (cmax > 255) colors = rgb;
    else { colors = new Uint8Array(n * 3); for (let i = 0; i < rgb.length; i++) colors[i] = rgb[i] > 255 ? 255 : rgb[i]; }
  }
  return { positions, colors, count: n, attributes };
}

function decodeBinNode({ pointSize, posA, colA, intA, clsA, scale, min }, node, raw, only) {
  const u8 = raw instanceof Uint8Array ? raw : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = Math.floor(u8.length / pointSize);
  const positions = new Float64Array(n * 3);   // world coords → float64; caller subtracts origin then casts to float32
  // Potree 1.x POSITION_CARTESIAN is NODE-RELATIVE: world = raw·scale + THIS NODE's box.min.
  // (Raw values span 0..nodeWidth, so the global cloud min would pile every node at the corner;
  // the node's box.min — from the correct octant subdivision in childBox — places it right.
  // Verified child→root NN ≈ 0.03 m with the Potree octant convention. Root box.min == global min.)
  const nmin = node.box ? node.box.min : min;
  const [sx, sy, sz] = scale, [mx, my, mz] = nmin;
  for (let i = 0, o = posA.offset, p = 0; i < n; i++, o += pointSize, p += 3) {
    positions[p] = dv.getUint32(o, true) * sx + mx; positions[p + 1] = dv.getUint32(o + 4, true) * sy + my; positions[p + 2] = dv.getUint32(o + 8, true) * sz + mz;
  }
  // Colours as stored, RGB bytes (buildPointsGlb takes them to COLOR_0); no colour attribute gives null, written white.
  let colors = null;
  if (colA) {
    colors = new Uint8Array(n * 3);
    for (let i = 0, o = colA.offset, c = 0; i < n; i++, o += pointSize, c += 3) { colors[c] = u8[o]; colors[c + 1] = u8[o + 1]; colors[c + 2] = u8[o + 2]; }
  }
  const attributes = {};
  if (intA && wants(only, '_INTENSITY')) { const a = attributes._INTENSITY = new Uint16Array(n); for (let i = 0, o = intA.offset; i < n; i++, o += pointSize) a[i] = u8[o] | (u8[o + 1] << 8); }
  if (clsA && wants(only, '_CLASSIFICATION')) { const a = attributes._CLASSIFICATION = new Uint8Array(n); for (let i = 0, o = clsA.offset; i < n; i++, o += pointSize) a[i] = u8[o]; }
  return { positions, colors, count: n, attributes };
}

/**
 * Decode one Potree 1.x node file → { positions: Float64Array world coords, colors: RGB as stored (Uint8Array, or
 * Uint16Array for a LAZ node with 16-bit colour) or null, count, attributes }.
 * @param spec `decodeSpec` of loadPotree1 (plain data: it crosses to a tile worker)
 * @param node { name, box } — a .bin node's positions are relative to its box
 * @param bytes the node's .bin or .laz file
 * @param {string[]} [only] the glTF names of the scalar attributes wanted (`_INTENSITY`, `_CLASSIFICATION`); all when omitted
 */
export async function decodePotree1Node(spec, node, bytes, only) {
  return spec.isLaz ? decodeLazNode(bytes, only) : decodeBinNode(spec, node, bytes, only);
}
