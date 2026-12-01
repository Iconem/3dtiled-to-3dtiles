/**
 * potree2.js — Potree 2.0 reader (metadata.json + hierarchy.bin + octree.bin).
 * Layout authoritative from PotreeConverter / OctreeLoader.js and yeyan00/potree23dtiles.
 *
 * hierarchy.bin: 22 bytes/node — type u8, childMask u8, numPoints u32, byteOffset u64, byteSize u64.
 *   type 2 = PROXY: byteOffset/byteSize point to a child hierarchy chunk within hierarchy.bin.
 * octree.bin: per node, `byteSize/pointSize` points; each point = attributes in metadata order.
 *   position = int32×3 → world = position·scale + offset (offset = metadata.offset).
 * encoding: "DEFAULT" (raw interleaved) | "BROTLI" (per-node brotli; Node's zlib.brotliDecompressSync).
 *
 * The pure pieces — schema, hierarchy parse, per-node decode — are exported so both the offline
 * converter (whole-file reads) and the live tile-server (HTTP **range** reads of octree.bin) share
 * one authoritative implementation.
 */
import fs from 'fs/promises';
import path from 'path';
import zlib from 'zlib';

// De-interleave a 24-bit Morton code → the gathered axis bits (Potree 2.0 brotli, verbatim).
function dealign24b(mortoncode) {
  let x = mortoncode;
  x = ((x & 0b001000001000001000001000) >> 2) | ((x & 0b000001000001000001000001) >> 0);
  x = ((x & 0b000011000000000011000000) >> 4) | ((x & 0b000000000011000000000011) >> 0);
  x = ((x & 0b000000001111000000000000) >> 8) | ((x & 0b000000000000000000001111) >> 0);
  x = ((x & 0b000000000000000000000000) >> 16) | ((x & 0b000000000000000011111111) >> 0);
  return x;
}

// Potree `createChildAABB`: child index bit 0 → Z, bit 1 → Y, bit 2 → X.
export function childBox(box, octant) {
  const mn = box.min, mx = box.max;
  const x = (mn[0] + mx[0]) / 2, y = (mn[1] + mx[1]) / 2, z = (mn[2] + mx[2]) / 2;
  return {                                                 // bit2 → X, bit1 → Y, bit0 → Z
    min: [octant & 4 ? x : mn[0], octant & 2 ? y : mn[1], octant & 1 ? z : mn[2]],
    max: [octant & 4 ? mx[0] : x, octant & 2 ? mx[1] : y, octant & 1 ? mx[2] : z],
  };
}

// A uint64 of hierarchy.bin as a number, from its two halves (the value Number(readBigUInt64LE) gives, without the BigInt).
const readU64 = (buf, o) => buf.readUInt32LE(o) + buf.readUInt32LE(o + 4) * 4294967296;

/** Per-attribute layout (interleaved offsets + brotli plane sizes) derived from metadata. */
export function preparePotree2Schema(meta) {
  const attrs = meta.attributes;
  const isBrotli = (meta.encoding || 'DEFAULT').toUpperCase() === 'BROTLI';
  let pointSize = 0;
  for (const a of attrs) {
    a._offset = pointSize;                       // native interleaved offset (DEFAULT path)
    pointSize += a.size;
    const isPos = a.name === 'position';
    const isCol = /^rgb/i.test(a.name) || a.name === 'rgba';
    a._brotliSize = isPos ? 16 : isCol ? 8 : a.size;   // bytes/pt within this attr's plane (BROTLI)
  }
  const posAttr = attrs.find(a => a.name === 'position');
  const colAttr = attrs.find(a => /^rgb/i.test(a.name) || a.name === 'rgba');
  return { attrs, isBrotli, pointSize, posAttr, colAttr };
}

/**
 * Parse hierarchy.bin → { nodes:Map<name,{name,numPoints,byteOffset,byteSize,depth,box}>, rootBox }.
 * byteOffset/byteSize address each node's point block inside octree.bin (→ one range read per node).
 */
export function parsePotree2Hierarchy(meta, hierBuf) {
  const NB = 22;
  const nodes = new Map();
  const rootBox = { min: meta.boundingBox.min.slice(), max: meta.boundingBox.max.slice() };
  const proxies = [];

  function parseChunk(buf, rootName, rootBoxLocal) {
    // breadth first, as the chunk lists its nodes: a node's record is at its place in the queue
    const queue = [{ name: rootName, box: rootBoxLocal }];
    for (let idx = 0; idx < queue.length; idx++) {
      const { name, box } = queue[idx];
      const o = idx * NB;
      if (o + NB > buf.length) continue;
      const type = buf.readUInt8(o);
      const childMask = buf.readUInt8(o + 1);
      const numPoints = buf.readUInt32LE(o + 2);
      const byteOffset = readU64(buf, o + 6);
      const byteSize = readU64(buf, o + 14);

      if (type === 2) {                                    // proxy: descend into the referenced sub-chunk
        proxies.push({ name, box, byteOffset, byteSize });
        continue;
      }
      nodes.set(name, { name, numPoints, byteOffset, byteSize, depth: name.length - 1, box });
      for (let c = 0; c < 8; c++) {
        if (!((childMask >> c) & 1)) continue;
        queue.push({ name: name + c, box: childBox(box, c) });
      }
    }
  }

  const firstChunk = hierBuf.subarray(0, meta.hierarchy.firstChunkSize);
  parseChunk(firstChunk, 'r', rootBox);
  while (proxies.length) {
    const p = proxies.shift();
    const sub = hierBuf.subarray(p.byteOffset, p.byteOffset + p.byteSize);
    parseChunk(sub, p.name, p.box);
  }
  return { nodes, rootBox };
}

/**
 * Parse ONE hierarchy chunk, returning nodes in this chunk + proxy refs for child chunks.
 * Used by potree-live.js for lazy hierarchy loading (range-read chunks on demand).
 * @returns { nodes: Map<name, node>, proxies: Map<name, {byteOffset, byteSize, box}> }
 */
export function parsePotree2Chunk(buf, rootName, rootBoxLocal) {
  const NB = 22;
  const nodes = new Map();
  const proxies = new Map();
  // breadth first, as the chunk lists its nodes: a node's record is at its place in the queue
  const queue = [{ name: rootName, box: rootBoxLocal }];
  for (let idx = 0; idx < queue.length; idx++) {
    const { name, box } = queue[idx];
    const o = idx * NB;
    if (o + NB > buf.length) continue;
    const type = buf.readUInt8(o);
    const childMask = buf.readUInt8(o + 1);
    const numPoints = buf.readUInt32LE(o + 2);
    const byteOffset = readU64(buf, o + 6);
    const byteSize = readU64(buf, o + 14);
    if (type === 2) { proxies.set(name, { byteOffset, byteSize, box }); continue; }
    nodes.set(name, { name, numPoints, byteOffset, byteSize, depth: name.length - 1, box });
    for (let c = 0; c < 8; c++) {
      if (!((childMask >> c) & 1)) continue;
      queue.push({ name: name + c, box: childBox(box, c) });
    }
  }
  return { nodes, proxies };
}

/**
 * Decode one node's raw octree bytes → { positions:Float64Array(n*3) world coords, colors: RGB as stored (Uint8Array(n*3),
 * or Uint16Array for 16-bit colour) or null, count, attributes }.
 * @param schema result of preparePotree2Schema(meta)
 * @param raw    node.byteSize bytes from octree.bin at node.byteOffset (whole-file or range read)
 * @param {string[]} [only] the glTF names of the scalar attributes wanted (`_INTENSITY`, `_CLASSIFICATION`); all when
 *   omitted. A tile that carries none (the default of a live tile) then reads none.
 */
export function decodePotree2Node(meta, schema, node, raw, only) {
  const { attrs, isBrotli, pointSize, posAttr, colAttr } = schema;
  let buf = raw;
  if (isBrotli) { try { buf = zlib.brotliDecompressSync(raw); } catch { /* leave raw */ } }
  const n = node.numPoints;
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  // Float64 (not Float32): positions are absolute world coords (e.g. UTM ~5e5/5e6). Storing world in
  // float32 quantizes to ~0.03 m and produces visible striping; the caller subtracts the dataset origin
  // in float64 and only then casts the small local result to float32 (precise). Cf. potree1 readNode.
  const positions = new Float64Array(n * 3);
  const [sx, sy, sz] = meta.scale, [tx, ty, tz] = meta.offset;
  // intensity (uint16) and classification (uint8) go out as glTF `_INTENSITY` / `_CLASSIFICATION`; other sizes are not read.
  const scalars = attrs.filter(a => /^(intensity|classification)$/i.test(a.name) && (a.size === 1 || a.size === 2))
    .map(a => ({ a, key: /^intensity$/i.test(a.name) ? '_INTENSITY' : '_CLASSIFICATION', out: null }))
    .filter(s => !only || only.includes(s.key));
  for (const s of scalars) s.out = s.a.size === 1 ? new Uint8Array(n) : new Uint16Array(n);
  const attributes = scalars.length ? Object.fromEntries(scalars.map(s => [s.key, s.out])) : undefined;

  if (isBrotli) {
    // Attribute-planar: plane[a] starts at the cumulative size of all preceding planes (size×n).
    const planeStart = {}; let cum = 0;
    for (const a of attrs) { planeStart[a.name] = cum; cum += a._brotliSize * n; }
    const pBase = planeStart[posAttr.name];
    for (let i = 0, o = pBase, p = 0; i < n; i++, o += 16, p += 3) {
      const mc_0 = dv.getUint32(o + 4, true), mc_1 = dv.getUint32(o, true);
      const mc_2 = dv.getUint32(o + 12, true), mc_3 = dv.getUint32(o + 8, true);
      const lo = (mc_3 & 0x00FFFFFF) >>> 0, hi = ((mc_3 >>> 24) | (mc_2 << 8)) >>> 0;
      let X = dealign24b(lo >>> 0) | (dealign24b(hi >>> 0) << 8);
      let Y = dealign24b(lo >>> 1) | (dealign24b(hi >>> 1) << 8);
      let Z = dealign24b(lo >>> 2) | (dealign24b(hi >>> 2) << 8);
      if (mc_1 !== 0 || mc_2 !== 0) {              // high bits present (Potree: mc_1 || mc_2)
        const lo2 = (mc_1 & 0x00FFFFFF) >>> 0, hi2 = ((mc_1 >>> 24) | (mc_0 << 8)) >>> 0;
        X |= (dealign24b(lo2 >>> 0) << 16) | (dealign24b(hi2 >>> 0) << 24);
        Y |= (dealign24b(lo2 >>> 1) << 16) | (dealign24b(hi2 >>> 1) << 24);
        Z |= (dealign24b(lo2 >>> 2) << 16) | (dealign24b(hi2 >>> 2) << 24);
      }
      positions[p]     = (X >>> 0) * sx + tx;
      positions[p + 1] = (Y >>> 0) * sy + ty;
      positions[p + 2] = (Z >>> 0) * sz + tz;
    }
    let colors = null;
    if (colAttr) {
      colors = new Uint8Array(n * 3);
      const cBase = planeStart[colAttr.name];
      for (let i = 0, o = cBase, c = 0; i < n; i++, o += 8, c += 3) {
        const mc_0 = dv.getUint32(o + 4, true), mc_1 = dv.getUint32(o, true);
        const lo = (mc_1 & 0x00FFFFFF) >>> 0, hi = ((mc_1 >>> 24) | (mc_0 << 8)) >>> 0;
        let r = dealign24b(lo >>> 0) | (dealign24b(hi >>> 0) << 8);
        let g = dealign24b(lo >>> 1) | (dealign24b(hi >>> 1) << 8);
        let b = dealign24b(lo >>> 2) | (dealign24b(hi >>> 2) << 8);
        if (r > 255) r = r >> 8; if (g > 255) g = g >> 8; if (b > 255) b = b >> 8;  // 16→8-bit
        colors[c] = r; colors[c + 1] = g; colors[c + 2] = b;
      }
    }
    for (const s of scalars) {                       // raw planes: Potree's brotli encoder copies these attributes as they are
      const b0 = planeStart[s.a.name];
      if (s.a.size === 1) s.out.set(u8.subarray(b0, b0 + n));
      else for (let i = 0, o = b0; i < n; i++, o += 2) s.out[i] = dv.getUint16(o, true);
    }
    return { positions, colors, count: n, attributes };
  }

  // DEFAULT: interleaved native records.
  for (let i = 0, o = posAttr._offset, p = 0; i < n; i++, o += pointSize, p += 3) {
    positions[p] = dv.getInt32(o, true) * sx + tx; positions[p + 1] = dv.getInt32(o + 4, true) * sy + ty; positions[p + 2] = dv.getInt32(o + 8, true) * sz + tz;
  }
  let colors = null;
  if (colAttr) {
    const es = colAttr.size / colAttr.numElements;
    if (es >= 2) {
      colors = new Uint16Array(n * 3);
      for (let i = 0, o = colAttr._offset, c = 0; i < n; i++, o += pointSize, c += 3) { colors[c] = dv.getUint16(o, true); colors[c + 1] = dv.getUint16(o + es, true); colors[c + 2] = dv.getUint16(o + 2 * es, true); }
    } else {
      colors = new Uint8Array(n * 3);
      for (let i = 0, o = colAttr._offset, c = 0; i < n; i++, o += pointSize, c += 3) { colors[c] = u8[o]; colors[c + 1] = u8[o + 1]; colors[c + 2] = u8[o + 2]; }
    }
  }
  for (const s of scalars) {
    if (s.a.size === 1) for (let i = 0, o = s.a._offset; i < n; i++, o += pointSize) s.out[i] = u8[o];
    else for (let i = 0, o = s.a._offset; i < n; i++, o += pointSize) s.out[i] = dv.getUint16(o, true);
  }
  return { positions, colors, count: n, attributes };
}

export async function loadPotree2(dir) {
  const meta = JSON.parse(await fs.readFile(path.join(dir, 'metadata.json'), 'utf8'));
  const schema = preparePotree2Schema(meta);
  const hierBuf = Buffer.from(await fs.readFile(path.join(dir, 'hierarchy.bin')));
  const { nodes, rootBox } = parsePotree2Hierarchy(meta, hierBuf);

  const fh = await fs.open(path.join(dir, 'octree.bin'), 'r');
  async function readNode(node) {
    if (!node.byteSize) return null;
    const raw = Buffer.alloc(node.byteSize);
    await fh.read(raw, 0, node.byteSize, node.byteOffset);
    return decodePotree2Node(meta, schema, node, raw);
  }

  return {
    version: '2.0', meta, nodes, rootBox,
    spacing: meta.spacing,
    // Potree 2.0 metadata may carry a CRS (`projection`/`crs`/WKT) — surface for downstream georef.
    crs: meta.projection || meta.crs || meta.wkt || null,
    readNode,
    // where a node's bytes are and what decodes them, as plain data, for a tile worker (tile-task.js)
    rawNode: (node) => ({ kind: '2', file: path.join(dir, 'octree.bin'), meta: { scale: meta.scale, offset: meta.offset }, schema,
                          node: { byteOffset: node.byteOffset, byteSize: node.byteSize, numPoints: node.numPoints } }),
    close: () => fh.close(),
  };
}
