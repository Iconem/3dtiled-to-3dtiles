/**
 * i3sParse.js  (i3s-to-3dtiles)  — DRAFT, UNTESTED
 *
 * Readers for Esri I3S (Indexed 3D Scene Layer) v1.7/1.8, scoped to the subset this draft
 * targets: nodePage-indexed trees with UNCOMPRESSED `DefaultGeometrySchema` meshes, plus
 * point clouds. Grounded in the spec (https://github.com/esri/i3s-spec, docs/1.8) but NOT yet
 * validated against a real SLPK — there is no I3S sample in this repo. Treat every offset/CRS
 * assumption as provisional until run against actual data; see the WARN gates in index.js.
 *
 * Input is a *pre-extracted* SLPK directory (an SLPK is a plain zip — `unzip foo.slpk -d dir/`)
 * or a REST-service mirror with the same on-disk layout. Resources inside an SLPK are commonly
 * gzip-compressed (`.json.gz`, `.bin.gz`); readMaybeGzip transparently handles both.
 */

import fs   from 'fs/promises';
import path from 'path';
import zlib from 'zlib';
import { decodeLepccXyz } from './lepccDecode.js';

/** Read a file that may be stored plain or gzip'd (`name` or `name.gz`); returns a Buffer. */
export async function readMaybeGzip(dir, name) {
  for (const cand of [name, name + '.gz']) {
    const p = path.join(dir, cand);
    const buf = await fs.readFile(p).catch(() => null);
    if (buf) return cand.endsWith('.gz') ? zlib.gunzipSync(buf) : buf;
  }
  throw new Error(`I3S resource not found: ${name} (nor ${name}.gz) in ${dir}`);
}

const readJson = async (dir, name) => JSON.parse((await readMaybeGzip(dir, name)).toString('utf8'));

/** Parse 3dSceneLayer.json (the layer root metadata). */
export async function readSceneLayer(dir) {
  const sl = await readJson(dir, '3dSceneLayer.json');
  const enc = detectGeometryEncoding(sl);
  return {
    raw: sl,
    layerType: sl.layerType,                                   // 'IntegratedMesh' | '3DObject' | 'Point' | 'PointCloud' | 'Building' ...
    version: sl.store?.version,
    sr: sl.spatialReference || sl.store?.spatialReference,     // {wkid, latestWkid, vcsWkid?}
    // nodesPerPage lives under `nodePages` (top level, validated on NY v1.8) for mesh layers and
    // under `store.index` (validated on Autzen PointCloud v2.0) for point-cloud layers.
    nodesPerPage: sl.nodePages?.nodesPerPage ?? sl.store?.index?.nodesPerPage ?? 64,
    geometryEncoding: enc.encoding,                            // 'uncompressed' | 'draco' | 'lepcc' | 'unknown'
    // Index into geometryDefinitions[def].geometryBuffers of an UNCOMPRESSED buffer, or -1.
    // I3S mesh layers ship BOTH an uncompressed buffer (buffer 0) AND a Draco buffer (buffer 1)
    // in the same geometryDefinition; we pick the uncompressed one and ignore Draco entirely.
    uncompressedBufferIndex: enc.uncompressedBufferIndex,
  };
}

/**
 * Detect the geometry encoding the layer actually stores on disk.
 *
 * MESH layers (`geometryDefinitions[].geometryBuffers[]`): Esri commonly ships TWO buffers per
 * definition — an UNCOMPRESSED one (buffer 0, the `position/normal/uv0/color` arrays referenced
 * by `store.defaultGeometrySchema`) and a Draco-compressed one (buffer 1, `compressedAttributes`).
 * The layer is convertible whenever ANY buffer is uncompressed — we use that one. Only a layer with
 * NO uncompressed buffer (Draco-only) is genuinely unsupported. (Verified on Buildings_NewYork_v18:
 * buffers[0]=uncompressed Float32 pos/nrm/uv0 + U8 color, buffers[1]=draco — so it IS convertible.)
 *
 * POINT-CLOUD layers carry no geometryDefinitions; the encoding is on
 * `store.defaultGeometrySchema.encoding` ("lepcc-xyz" → LEPCC/PCSL compressed positions, NOT the
 * plain Float64/Int32 PerAttributeArray the schema's vertexAttributes nominally describe). Decoded
 * via lepccDecode.js (a JS port of Esri's own github.com/Esri/lepcc XYZ codec — see that file for
 * the format). Reported as 'lepcc' (still a distinct tag from 'uncompressed' since the on-disk
 * bytes need the LEPCC decode step, not the plain decodeDefaultGeometry array reader) but no longer
 * gated out. Verified against real ArcGIS-hosted layers Moro_Bay_LiDAR and USGSNYC_2014_LiDAR.
 */
function detectGeometryEncoding(sl) {
  const defs = sl.geometryDefinitions || [];
  if (defs.length) {
    let uncompressedBufferIndex = -1, hasDraco = false;
    for (const d of defs) {
      const bufs = d.geometryBuffers || [];
      for (let i = 0; i < bufs.length; i++) {
        if (bufs[i].compressedAttributes) hasDraco = true;     // I3S Draco lives under compressedAttributes
        else if (uncompressedBufferIndex < 0) uncompressedBufferIndex = i;
      }
      if (uncompressedBufferIndex >= 0) break;                 // first definition with a plain buffer wins
    }
    if (uncompressedBufferIndex >= 0) return { encoding: 'uncompressed', uncompressedBufferIndex };
    if (hasDraco) return { encoding: 'draco', uncompressedBufferIndex: -1 };
  }
  // Point-cloud / legacy single-schema layers: look at the defaultGeometrySchema encoding.
  const schemaEnc = sl.store?.defaultGeometrySchema?.encoding;
  if (typeof schemaEnc === 'string' && schemaEnc.toLowerCase().startsWith('lepcc'))
    return { encoding: 'lepcc', uncompressedBufferIndex: -1 };
  // No geometryDefinitions and no compressed encoding flag → assume uncompressed PerAttributeArray.
  return { encoding: 'uncompressed', uncompressedBufferIndex: -1 };
}

/**
 * Load and flatten all node pages into a single array indexed by node index.
 * nodePages live at `nodepages/<pageId>.json[.gz]`, each `{ nodes: [...] }`.
 */
export async function loadNodePages(dir, nodesPerPage) {
  const nodes = [];
  for (let page = 0; ; page++) {
    let pg;
    try { pg = await readJson(dir, `nodepages/${page}.json`); }
    catch { break; }                                     // first missing page => done
    // Mesh nodes (v1.7+) carry an explicit global `index`; place by it so the tree's child
    // indices resolve regardless of page ordering/gaps. Point-cloud nodes (Autzen) omit `index`
    // — fall back to append order, which equals the global index for a single contiguous page set.
    for (const n of pg.nodes) {
      if (Number.isInteger(n.index)) nodes[n.index] = n;
      else nodes.push(n);
    }
    if (pg.nodes.length < nodesPerPage) break;           // short page => last page
  }
  if (!nodes.length) throw new Error('No node pages found (nodepages/0.json). Legacy 3dNodeIndexDocument layers are not supported by this draft.');
  return nodes;
}

/**
 * I3S OBB → 3D Tiles `box` [cx,cy,cz, x.x,x.y,x.z, y.x,y.y,y.z, z.x,z.y,z.z] in ECEF.
 * obb.center is in the layer CRS (global layers: WGS84 lon°,lat°,height m). obb.quaternion
 * orients an ECEF-axis-aligned box; halfSize scales each local axis. We convert the center to
 * ECEF and rotate the three unit axes by the quaternion.  ⚠️ CRS handling unverified.
 */
const WGS84_A = 6378137.0, WGS84_E2 = 6.69437999014e-3;
export function geodeticToEcef([lonDeg, latDeg, h]) {
  const lon = lonDeg * Math.PI / 180, lat = latDeg * Math.PI / 180;
  const sLat = Math.sin(lat), cLat = Math.cos(lat);
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sLat * sLat);
  return [ (N + h) * cLat * Math.cos(lon), (N + h) * cLat * Math.sin(lon), (N * (1 - WGS84_E2) + h) * sLat ];
}
/**
 * The vertices of a node in geographic coordinates → glTF positions (East, Up, −North) in the east-north-up frame at
 * `originEcef`: geodeticToEcef, the frame's three dot products and the axis relabel, for every vertex in one loop
 * with no array made per vertex (the same operations in the same order, so the same float32 values).
 * @param {Float32Array|Float64Array} position (lon, lat, height) per vertex: offsets from `center`, or absolute when it is null
 * @param {(lon:number, lat:number) => number} [undulation] added to each height: the geoid height, for heights above sea level
 */
export function geodeticToEnuYUp(position, vertexCount, center, originEcef, EAST, NORTH, UP, undulation) {
  const out = new Float32Array(vertexCount * 3);
  const c0 = center ? center[0] : 0, c1 = center ? center[1] : 0, c2 = center ? center[2] : 0;
  const [ox, oy, oz] = originEcef, [e0, e1, e2] = EAST, [n0, n1, n2] = NORTH, [u0, u1, u2] = UP;
  for (let i = 0, k = 0; i < vertexCount; i++, k += 3) {
    const lonDeg = center ? c0 + position[k] : position[k], latDeg = center ? c1 + position[k + 1] : position[k + 1];
    const h = (center ? c2 + position[k + 2] : position[k + 2]) + (undulation ? undulation(lonDeg, latDeg) : 0);
    const lon = lonDeg * Math.PI / 180, lat = latDeg * Math.PI / 180;
    const sLat = Math.sin(lat), cLat = Math.cos(lat);
    const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sLat * sLat);
    const dx = (N + h) * cLat * Math.cos(lon) - ox, dy = (N + h) * cLat * Math.sin(lon) - oy, dz = (N * (1 - WGS84_E2) + h) * sLat - oz;
    out[k] = dx * e0 + dy * e1 + dz * e2;
    out[k + 1] = dx * u0 + dy * u1 + dz * u2;
    out[k + 2] = -(dx * n0 + dy * n1 + dz * n2);
  }
  return out;
}
function rotateByQuat([x, y, z, w], [vx, vy, vz]) {
  // v + 2*cross(q.xyz, cross(q.xyz, v) + w*v)
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [ vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx) ];
}
// Mesh node pages carry an explicit `children:[idx…]` array. PointCloud node pages (v2.0 — validated
// on Moro_Bay_LiDAR/USGSNYC_2014_LiDAR) carry NO such array — only `firstChild`+`childCount`, a
// contiguous-index shorthand. Callers that only checked `.children` silently built a root-only tree
// for every point-cloud dataset (see packages/tile-server/i3s-live.js's own copy of this fix).
export function childIndices(node) {
  if (Array.isArray(node.children)) return node.children;
  if (Number.isInteger(node.firstChild) && node.childCount > 0)
    return Array.from({ length: node.childCount }, (_, i) => node.firstChild + i);
  return [];
}

export function obbToBox(obb, isGeographic = true) {
  const c = isGeographic ? geodeticToEcef(obb.center) : obb.center;
  const q = obb.quaternion || [0, 0, 0, 1];
  const [hx, hy, hz] = obb.halfSize;
  const ax = rotateByQuat(q, [1, 0, 0]), ay = rotateByQuat(q, [0, 1, 0]), az = rotateByQuat(q, [0, 0, 1]);
  return [ c[0], c[1], c[2],
           ax[0]*hx, ax[1]*hx, ax[2]*hx,
           ay[0]*hy, ay[1]*hy, ay[2]*hy,
           az[0]*hz, az[1]*hz, az[2]*hz ];
}

/**
 * A node's OBB → the axis-aligned box that encloses its 8 corners in the tileset's frame (`toEnu`: ECEF → the shared
 * east-north-up frame of a geographic layer; a local layer's box is its OBB as stored). The enclosing box always
 * holds what the OBB holds, whatever the OBB's orientation.
 */
export function obbToFrameBox(obb, isGeographic, toEnu) {
  if (!isGeographic) {
    const c = obb.center, h = obb.halfSize;
    return [c[0], c[1], c[2], h[0],0,0, 0,h[1],0, 0,0,h[2]];
  }
  const e = obbToBox(obb, true); // [cx,cy,cz, ax(3), ay(3), az(3)] in ECEF
  const c = [e[0], e[1], e[2]], ax = [e[3],e[4],e[5]], ay = [e[6],e[7],e[8]], az = [e[9],e[10],e[11]];
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (const sx of [-1,1]) for (const sy of [-1,1]) for (const sz of [-1,1]) {
    const corner = [ c[0]+sx*ax[0]+sy*ay[0]+sz*az[0], c[1]+sx*ax[1]+sy*ay[1]+sz*az[1], c[2]+sx*ax[2]+sy*ay[2]+sz*az[2] ];
    const u = toEnu(corner);
    for (let k=0;k<3;k++){ if(u[k]<min[k])min[k]=u[k]; if(u[k]>max[k])max[k]=u[k]; }
  }
  const cen=[0,1,2].map(k=>(min[k]+max[k])/2), hf=[0,1,2].map(k=>Math.max((max[k]-min[k])/2,0.5));
  return [cen[0],cen[1],cen[2], hf[0],0,0, 0,hf[1],0, 0,0,hf[2]];
}

/**
 * The geometric error of an I3S node, for the live stream and the offline converter alike: half the diagonal of the
 * node's own bounding volume as the index gives it (`obbToFrameBox` of its OBB), 0 for a node without children. Never
 * from the decoded geometry, which only the offline converter has.
 */
export const i3sBoxError = (frameBox, hasChildren) => (hasChildren ? Math.hypot(frameBox[3], frameBox[7], frameBox[11]) : 0);

/**
 * What a node says of its own switch: `lodThreshold` (node pages; read through the layer's `lodSelectionMetricType`),
 * or the first usable entry of a legacy node's `lodSelection[]` (`metricType`, `maxError`). null when it says nothing.
 */
export function i3sNodeLod(node, layerMetric) {
  if (Number.isFinite(node?.lodThreshold)) return { metricType: layerMetric, value: node.lodThreshold };
  for (const sel of Array.isArray(node?.lodSelection) ? node.lodSelection : [])
    if (Number.isFinite(sel?.maxError) && /^(maxScreenThreshold(SQ)?|density-threshold)$/i.test(sel.metricType ?? '')) return { metricType: sel.metricType, value: sel.maxError };
  return null;
}

/**
 * Decode a DefaultGeometrySchema buffer — either the UNCOMPRESSED `PerAttributeArray` layout, or
 * (for PointCloud layers whose schema declares `encoding: "lepcc-xyz"`) a LEPCC-compressed XYZ blob
 * decoded via lepccDecode.js. LEPCC point clouds carry ONLY `position` (verified: Moro_Bay_LiDAR,
 * USGSNYC_2014_LiDAR both list just that one vertexAttribute) — the blob has no vertexCount/
 * featureCount prefix of its own (LEPCC's own header carries numPoints instead).
 *
 * UNCOMPRESSED layout = header {vertexCount u32, featureCount u32} then SEQUENTIAL arrays in
 * `ordering`: position f32[3·V] · normal f32[3·V] · uv0 f32[2·V] · color u8[4·V], then per-feature:
 * id u64[F] · faceRange u32[2·F]. (Only the attributes present in the schema are written; we read in
 * declared order.) Positions are relative to the node origin in the layer's Cartesian frame.
 * ⚠️ origin/offset application unverified without a sample.
 *
 * LEPCC positions, by contrast, decode to ABSOLUTE geodetic (lon°, lat°, height m) coordinates, NOT
 * node-relative offsets (verified: a node's decoded extent spans the node's full OBB footprint, not
 * a small range around its OBB centre) — callers must NOT add the node OBB centre to them the way
 * they do for uncompressed positions. `absolutePosition: true` flags this for callers.
 */
export function decodeDefaultGeometry(buf, schema) {
  const encoding = schema?.encoding;
  if (typeof encoding === 'string' && encoding.toLowerCase().startsWith('lepcc')) {
    const { position, vertexCount } = decodeLepccXyz(buf);
    return { vertexCount, featureCount: 0, position, absolutePosition: true };
  }

  const dv = buf;
  let o = 0;
  const vertexCount  = dv.readUInt32LE(o); o += 4;
  const featureCount = dv.readUInt32LE(o); o += 4;
  let order = (schema?.ordering) || ['position', 'normal', 'uv0', 'color'];
  const attr = schema?.vertexAttributes || {
    position: { valueType: 'Float32', valuesPerElement: 3 },
    normal:   { valueType: 'Float32', valuesPerElement: 3 },
    uv0:      { valueType: 'Float32', valuesPerElement: 2 },
    color:    { valueType: 'UInt8',   valuesPerElement: 4 },
  };
  order = fittingOrder(order, attr, vertexCount, featureCount, dv.length);
  const out = { vertexCount, featureCount };
  for (const key of order) {
    const a = attr[key]; if (!a) continue;
    const n = vertexCount * a.valuesPerElement;
    if (a.valueType === 'Float32') {
      // a copy of the bytes when they sit on a 4-byte boundary (little-endian, as typed arrays are), else value by value
      let arr;
      if ((dv.byteOffset + o) % 4 === 0 && o + n * 4 <= dv.length) arr = new Float32Array(dv.buffer, dv.byteOffset + o, n).slice();
      else { arr = new Float32Array(n); for (let i = 0; i < n; i++) arr[i] = dv.readFloatLE(o + i * 4); }
      o += n * 4;
      out[key] = arr;
    } else if (a.valueType === 'UInt8') {
      out[key] = Uint8Array.prototype.slice.call(dv, o, o + n); o += n;
    } else if (a.valueType === 'UInt16') {
      const arr = new Uint16Array(n);
      for (let i = 0; i < n; i++) arr[i] = dv.readUInt16LE(o + i * 2);
      o += n * 2;
      out[key] = arr;
    } else {
      throw new Error(`Unsupported vertexAttribute valueType: ${a.valueType} (${key})`);
    }
  }
  if (out.region && out.uv0) applyUvRegions(out);
  // feature arrays (id u64, faceRange u32×2) are skipped — not needed for geometry-only output.
  return out;
}

const VALUE_BYTES = { Float32: 4, UInt8: 1, UInt16: 2, UInt32: 4 };
/**
 * The attributes a buffer really holds. A layer can declare one its buffers lack: North Rhine-Westphalia's LoD2 lists
 * normals in the uncompressed buffer of a definition whose buffers have none (32 bytes a vertex, not 44). When the
 * declared layout does not fit the byte length, the optional attributes are dropped, alone then together, until one
 * fits, with or without the per-feature arrays (id u64, faceRange u32 × 2) after the vertices.
 */
function fittingOrder(order, attr, vertexCount, featureCount, length) {
  const size = (o) => 8 + o.reduce((s, k) => s + (attr[k] ? vertexCount * attr[k].valuesPerElement * (VALUE_BYTES[attr[k].valueType] ?? 0) : 0), 0);
  const fits = (o) => { const s = size(o); return s === length || s + featureCount * 16 === length; };
  if (fits(order)) return order;
  const optional = ['normal', 'region', 'color'].filter((k) => order.includes(k));
  for (let mask = 1; mask < 1 << optional.length; mask++) {
    const drop = optional.filter((_, i) => mask & (1 << i));
    const o = order.filter((k) => !drop.includes(k));
    if (fits(o)) return o;
  }
  return order;
}

/**
 * `region` (UInt16 × 4 per vertex, normalized): the rectangle [u0, v0, u1, v1] of a texture atlas that the vertex's
 * texture repeats in. A renderer would wrap uv0 in it per pixel (fract(uv) × size + corner). Here it is applied per
 * triangle, which PerAttributeArray geometry allows (an unindexed triangle list): the triangle is moved into the
 * repeat cell it starts in, then that cell is mapped into the region. Exact for a triangle within one repeat; one that
 * spans several is clamped to the last.
 */
function applyUvRegions(g) {
  const uv = g.uv0, r = g.region, n = g.vertexCount;
  for (let t = 0; t + 2 < n; t += 3) {
    const cu = Math.floor(Math.min(uv[t*2], uv[t*2+2], uv[t*2+4])), cv = Math.floor(Math.min(uv[t*2+1], uv[t*2+3], uv[t*2+5]));
    for (let v = t; v < t + 3; v++) {
      const u0 = r[v*4] / 65535, v0 = r[v*4+1] / 65535, u1 = r[v*4+2] / 65535, v1 = r[v*4+3] / 65535;
      const fu = Math.min(1, uv[v*2] - cu), fv = Math.min(1, uv[v*2+1] - cv);
      uv[v*2] = u0 + fu * (u1 - u0);
      uv[v*2+1] = v0 + fv * (v1 - v0);
    }
  }
  delete g.region;
}
