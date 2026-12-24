/**
 * buildings/glb.js — the mesh and attribute table of one tile as a GLB.
 *
 * One primitive: POSITION, NORMAL, COLOR_0 and `_FEATURE_ID_0`, which EXT_mesh_features ties to the rows of an
 * EXT_structural_metadata property table (one row per building). Written by hand, because glTF-Transform drops
 * the two extensions unless they are registered, and reading a tile back to compress it costs more than building it.
 *
 * `meshopt: true` writes the same tile smaller: positions as 16-bit integers scaled by the node
 * (KHR_mesh_quantization), normals as bytes, and every vertex and index stream through EXT_meshopt_compression.
 * The property table is left as it is. CesiumJS, cesium-native and three.js read it; Blender's importer does not.
 *
 * `normals: false` and `ids: false` leave attributes out (`&lean=` on the route), for a client that does not use
 * them: a vertex is then 16 bytes instead of 32 (position and colour). Without ids there is no property table
 * either, since nothing would point into it. Without normals, faces that meet share their corners (weld): a
 * corner then needs nothing but its place and its colour, so the walls of a building share theirs. A client must then shade faces itself: Blender and three.js do,
 * CesiumJS draws such a tile unlit.
 */
import { generator } from '../../core/generator.js';
import { MeshoptEncoder } from 'meshoptimizer';

export const ATTRIBUTION = '© OpenStreetMap contributors, © Overture Maps Foundation (ODbL)';

const FLOAT = 5126, UBYTE = 5121, BYTE = 5120, USHORT = 5123, UINT = 5125;
const ARRAY_BUFFER = 34962, ELEMENT_ARRAY_BUFFER = 34963;
const enc = new TextEncoder();

/** The property table's columns: glTF class property, and how the values are stored. */
const COLUMNS = {
  id: { type: 'STRING', description: 'Overture (GERS) id of the building or building part' },
  name: { type: 'STRING' },
  class: { type: 'STRING' },
  subtype: { type: 'STRING' },
  roof_shape: { type: 'STRING', description: 'roof shape the source states' },
  roof: { type: 'STRING', description: 'roof shape of the mesh: flat when the stated one could not be built on this footprint' },
  height_source: { type: 'STRING', description: 'where the height comes from: height, num_floors or default' },
  height: { type: 'SCALAR', componentType: 'FLOAT32', array: Float32Array, description: 'metres from the ground to the top' },
  min_height: { type: 'SCALAR', componentType: 'FLOAT32', array: Float32Array, description: 'metres from the ground to the base' },
  num_floors: { type: 'SCALAR', componentType: 'UINT16', array: Uint16Array, noData: 0 },
  is_part: { type: 'SCALAR', componentType: 'UINT8', array: Uint8Array, description: '1 for a building part' },
};

/** The glTF class of the property table (also what a test checks the table against). */
export const tableSchema = () => ({
  id: 'overture_buildings',
  classes: { building: { name: 'Building', properties: Object.fromEntries(Object.entries(COLUMNS).map(([k, { array, ...p }]) => [k, p])) } },
});

class Bin {
  constructor() { this.chunks = []; this.length = 0; this.views = []; }
  /** Append bytes on a 4-byte boundary; returns their offset. */
  add(arr) {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) { this.chunks.push(new Uint8Array(pad)); this.length += pad; }
    const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    this.chunks.push(u8); this.length += u8.byteLength;
    return this.length - u8.byteLength;
  }
  /** A plain buffer view over `arr`. */
  view(arr, extra = {}) { const byteOffset = this.add(arr); this.views.push({ buffer: 0, byteOffset, byteLength: arr.byteLength, ...extra }); return this.views.length - 1; }
  /** A view whose bytes are meshopt-compressed: `arr` is `count` elements of `stride` bytes. */
  packed(arr, count, stride, mode, target) {
    const src = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const packed = MeshoptEncoder.encodeGltfBuffer(src, count, stride, mode);
    const byteOffset = this.add(packed);
    this.views.push({ buffer: 1, byteOffset: this.fallback, byteLength: src.byteLength, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), target,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset, byteLength: packed.byteLength, byteStride: stride, count, mode } } });
    this.fallback += src.byteLength + ((4 - (src.byteLength % 4)) % 4);
    return this.views.length - 1;
  }
  fallback = 0;
}

function stringColumn(bin, list) {
  // one encode for the whole column: a call per string cost a twentieth of a tile's time
  const data = enc.encode(list.join(''));
  const offsets = new Uint32Array(list.length + 1);
  let chars = 0;
  for (const s of list) chars += s.length;
  const ascii = chars === data.length;   // then a string's bytes are its characters
  let o = 0;
  for (let i = 0; i < list.length; i++) { offsets[i] = o; o += ascii ? list[i].length : Buffer.byteLength(list[i]); }
  offsets[list.length] = o;
  return { values: bin.view(data), stringOffsets: bin.view(offsets), stringOffsetType: 'UINT32' };
}

function bounds(a, stride = 3) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.length; i += stride) for (let k = 0; k < 3; k++) { const v = a[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return { min, max };
}

/**
 * Merge vertices that are the same in every attribute written: place, colour, and the feature id when `ids`. Only
 * for a mesh written without normals, where a corner shared by two faces is one vertex. Exact equality of the
 * bits, which is what two faces built from the same footprint point give (mesh.js computes a vertex from its
 * inputs alone). Returns the mesh unchanged when nothing merges.
 */
export function weld(mesh, ids = true) {
  const n = mesh.featureIds.length;
  if (!n) return mesh;
  const u32 = (a, count) => (a.byteOffset % 4 === 0 ? new Uint32Array(a.buffer, a.byteOffset, count) : new Uint32Array(a.slice().buffer, 0, count));
  const P = u32(mesh.positions, n * 3), C = u32(mesh.colors, n), F = ids ? u32(mesh.featureIds, n) : null;
  let size = 1; while (size < n * 2) size <<= 1;
  const mask = size - 1, table = new Int32Array(size).fill(-1), remap = new Uint32Array(n), keep = new Uint32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const a = P[i * 3], b = P[i * 3 + 1], c = P[i * 3 + 2], d = C[i], e = F ? F[i] : 0;
    let h = Math.imul(a ^ Math.imul(b, 0x9e3779b1) ^ Math.imul(c, 0x85ebca77) ^ Math.imul(d, 0xc2b2ae3d) ^ Math.imul(e, 0x27d4eb2f), 0x165667b1);
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = i; keep[m] = i; remap[i] = m++; break; }
      if (P[j * 3] === a && P[j * 3 + 1] === b && P[j * 3 + 2] === c && C[j] === d && (!F || F[j] === e)) { remap[i] = remap[j]; break; }
      h = (h + 1) & mask;
    }
  }
  if (m === n) return mesh;
  const positions = new Float32Array(m * 3), colors = new Uint8Array(m * 4), featureIds = new Float32Array(m), indices = new Uint32Array(mesh.indices.length);
  for (let k = 0; k < m; k++) {
    const i = keep[k];
    positions[k * 3] = mesh.positions[i * 3]; positions[k * 3 + 1] = mesh.positions[i * 3 + 1]; positions[k * 3 + 2] = mesh.positions[i * 3 + 2];
    colors[k * 4] = mesh.colors[i * 4]; colors[k * 4 + 1] = mesh.colors[i * 4 + 1]; colors[k * 4 + 2] = mesh.colors[i * 4 + 2]; colors[k * 4 + 3] = mesh.colors[i * 4 + 3];
    featureIds[k] = mesh.featureIds[i];
  }
  for (let t = 0; t < indices.length; t++) indices[t] = remap[mesh.indices[t]];
  return { ...mesh, positions, colors, featureIds, indices, normals: null };
}

/**
 * @param {{positions:Float32Array, normals:Float32Array, colors:Uint8Array, featureIds:Float32Array,
 *          indices:Uint32Array, table:Record<string, any[]>, count:number}} mesh from buildTileMesh
 * @param {{meshopt?:boolean, normals?:boolean, ids?:boolean, extras?:object, copyright?:string}} [o] `extras` goes
 *   into the glTF `asset.extras`; `copyright` is the credit of a source that is not Overture's; `normals`, `ids`:
 *   false leaves NORMAL, or the feature ids and the property table, out
 * @returns {Promise<Uint8Array>}
 */
export async function writeBuildingsGlb(mesh, { meshopt = false, normals = true, ids = true, extras, copyright } = {}) {
  const asset = { version: '2.0', generator: generator('buildings'), copyright: copyright || ATTRIBUTION, ...(extras ? { extras } : {}) };
  if (!normals) mesh = weld(mesh, ids);
  const vertices = mesh.featureIds.length;
  if (!vertices || !mesh.indices.length) return glbOf({ asset, scene: 0, scenes: [{ nodes: [] }] }, new Bin());

  const bin = new Bin();
  const accessors = [], attributes = {};
  // an attribute, when wanted: its accessor is only made then, so nothing of it reaches the buffer
  const attr = (name, wanted, make) => { if (wanted) attributes[name] = accessors.push(make()) - 1; };
  const node = { mesh: 0 };
  if (meshopt) {
    await MeshoptEncoder.ready;
    // positions: 16 bits per axis over the tile's own extent, restored by the node's scale and translation
    const { min, max } = bounds(mesh.positions);
    const scale = min.map((lo, k) => Math.max((max[k] - lo) / 65535, 1e-9));
    const q = new Uint16Array(vertices * 4), qmax = [0, 0, 0];
    for (let i = 0; i < vertices; i++) for (let k = 0; k < 3; k++) {
      const v = Math.round((mesh.positions[i * 3 + k] - min[k]) / scale[k]);
      q[i * 4 + k] = v; if (v > qmax[k]) qmax[k] = v;
    }
    node.translation = min; node.scale = scale;
    attr('POSITION', true, () => ({ bufferView: bin.packed(q, vertices, 8, 'ATTRIBUTES', ARRAY_BUFFER), componentType: USHORT, count: vertices, type: 'VEC3', min: [0, 0, 0], max: qmax }));
    attr('NORMAL', normals, () => {
      const nq = new Int8Array(vertices * 4);
      for (let i = 0; i < vertices; i++) for (let k = 0; k < 3; k++) nq[i * 4 + k] = Math.round(mesh.normals[i * 3 + k] * 127);
      return { bufferView: bin.packed(nq, vertices, 4, 'ATTRIBUTES', ARRAY_BUFFER), componentType: BYTE, normalized: true, count: vertices, type: 'VEC3' };
    });
    attr('COLOR_0', true, () => ({ bufferView: bin.packed(mesh.colors, vertices, 4, 'ATTRIBUTES', ARRAY_BUFFER), componentType: UBYTE, normalized: true, count: vertices, type: 'VEC4' }));
    attr('_FEATURE_ID_0', ids, () => ({ bufferView: bin.packed(mesh.featureIds, vertices, 4, 'ATTRIBUTES', ARRAY_BUFFER), componentType: FLOAT, count: vertices, type: 'SCALAR' }));
    accessors.push({ bufferView: bin.packed(mesh.indices, mesh.indices.length, 4, 'TRIANGLES', ELEMENT_ARRAY_BUFFER), componentType: UINT, count: mesh.indices.length, type: 'SCALAR' });
  } else {
    attr('POSITION', true, () => ({ bufferView: bin.view(mesh.positions, { target: ARRAY_BUFFER }), componentType: FLOAT, count: vertices, type: 'VEC3', ...bounds(mesh.positions) }));
    attr('NORMAL', normals, () => ({ bufferView: bin.view(mesh.normals, { target: ARRAY_BUFFER }), componentType: FLOAT, count: vertices, type: 'VEC3' }));
    attr('COLOR_0', true, () => ({ bufferView: bin.view(mesh.colors, { target: ARRAY_BUFFER }), componentType: UBYTE, normalized: true, count: vertices, type: 'VEC4' }));
    attr('_FEATURE_ID_0', ids, () => ({ bufferView: bin.view(mesh.featureIds, { target: ARRAY_BUFFER }), componentType: FLOAT, count: vertices, type: 'SCALAR' }));
    accessors.push({ bufferView: bin.view(mesh.indices, { target: ELEMENT_ARRAY_BUFFER }), componentType: UINT, count: mesh.indices.length, type: 'SCALAR' });
  }
  const indices = accessors.length - 1;

  const used = [...(ids ? ['EXT_mesh_features', 'EXT_structural_metadata'] : []), ...(meshopt ? ['EXT_meshopt_compression', 'KHR_mesh_quantization'] : [])];
  const gltf = {
    asset,
    ...(used.length ? { extensionsUsed: used } : {}),
    ...(meshopt ? { extensionsRequired: ['EXT_meshopt_compression', 'KHR_mesh_quantization'] } : {}),
    scene: 0, scenes: [{ nodes: [0] }], nodes: [node],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 } }],
    meshes: [{ primitives: [{ attributes, indices, material: 0, mode: 4 }] }],
    accessors, bufferViews: bin.views,
  };
  if (ids) {
    const properties = {};
    for (const [name, col] of Object.entries(COLUMNS)) {
      properties[name] = col.type === 'STRING' ? stringColumn(bin, mesh.table[name]) : { values: bin.view(col.array.from(mesh.table[name])) };
    }
    const schema = tableSchema();
    if (copyright) schema.classes.building.properties.id.description = 'id of the feature in its source';
    gltf.extensions = { EXT_structural_metadata: { schema, propertyTables: [{ name: 'buildings', class: 'building', count: mesh.count, properties }] } };
    gltf.meshes[0].primitives[0].extensions = { EXT_mesh_features: { featureIds: [{ featureCount: mesh.count, attribute: 0, propertyTable: 0 }] } };
  }
  return glbOf(gltf, bin);
}

function glbOf(gltf, bin) {
  const pad = (4 - (bin.length % 4)) % 4;
  if (pad) { bin.chunks.push(new Uint8Array(pad)); bin.length += pad; }
  if (bin.length) {
    gltf.buffers = [{ byteLength: bin.length }];
    // the buffer the compressed views stand for, which no client that reads the extension ever asks for
    if (bin.fallback) gltf.buffers.push({ byteLength: bin.fallback, extensions: { EXT_meshopt_compression: { fallback: true } } });
  }
  let json = enc.encode(JSON.stringify(gltf));
  const jpad = (4 - (json.length % 4)) % 4;
  if (jpad) { const j = new Uint8Array(json.length + jpad).fill(0x20); j.set(json); json = j; }
  const out = new Uint8Array(12 + 8 + json.length + (bin.length ? 8 + bin.length : 0));
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, json.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(json, 20);
  if (bin.length) {
    let o = 20 + json.length;
    dv.setUint32(o, bin.length, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
    for (const c of bin.chunks) { out.set(c, o); o += c.byteLength; }
  }
  return out;
}
