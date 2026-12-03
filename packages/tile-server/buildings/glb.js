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
 */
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
  const parts = list.map((s) => enc.encode(s));
  const offsets = new Uint32Array(parts.length + 1);
  let o = 0;
  parts.forEach((b, i) => { offsets[i] = o; o += b.length; });
  offsets[parts.length] = o;
  const data = new Uint8Array(o);
  o = 0;
  for (const b of parts) { data.set(b, o); o += b.length; }
  return { values: bin.view(data), stringOffsets: bin.view(offsets), stringOffsetType: 'UINT32' };
}

function bounds(a, stride = 3) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.length; i += stride) for (let k = 0; k < 3; k++) { const v = a[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return { min, max };
}

/**
 * @param {{positions:Float32Array, normals:Float32Array, colors:Uint8Array, featureIds:Float32Array,
 *          indices:Uint32Array, table:Record<string, any[]>, count:number}} mesh from buildTileMesh
 * @param {{meshopt?:boolean, extras?:object, copyright?:string}} [o] `extras` goes into the glTF `asset.extras`;
 *   `copyright` is the credit of a source that is not Overture's
 * @returns {Promise<Uint8Array>}
 */
export async function writeBuildingsGlb(mesh, { meshopt = false, extras, copyright } = {}) {
  const asset = { version: '2.0', generator: '3dtiled buildings', copyright: copyright || ATTRIBUTION, ...(extras ? { extras } : {}) };
  const vertices = mesh.featureIds.length;
  if (!vertices || !mesh.indices.length) return glbOf({ asset, scene: 0, scenes: [{ nodes: [] }] }, new Bin());

  const bin = new Bin();
  const accessors = [];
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
    const nq = new Int8Array(vertices * 4);
    for (let i = 0; i < vertices; i++) for (let k = 0; k < 3; k++) nq[i * 4 + k] = Math.round(mesh.normals[i * 3 + k] * 127);
    accessors.push(
      { bufferView: bin.packed(q, vertices, 8, 'ATTRIBUTES', ARRAY_BUFFER), componentType: USHORT, count: vertices, type: 'VEC3', min: [0, 0, 0], max: qmax },
      { bufferView: bin.packed(nq, vertices, 4, 'ATTRIBUTES', ARRAY_BUFFER), componentType: BYTE, normalized: true, count: vertices, type: 'VEC3' },
      { bufferView: bin.packed(mesh.colors, vertices, 4, 'ATTRIBUTES', ARRAY_BUFFER), componentType: UBYTE, normalized: true, count: vertices, type: 'VEC4' },
      { bufferView: bin.packed(mesh.featureIds, vertices, 4, 'ATTRIBUTES', ARRAY_BUFFER), componentType: FLOAT, count: vertices, type: 'SCALAR' },
      { bufferView: bin.packed(mesh.indices, mesh.indices.length, 4, 'TRIANGLES', ELEMENT_ARRAY_BUFFER), componentType: UINT, count: mesh.indices.length, type: 'SCALAR' },
    );
  } else {
    accessors.push(
      { bufferView: bin.view(mesh.positions, { target: ARRAY_BUFFER }), componentType: FLOAT, count: vertices, type: 'VEC3', ...bounds(mesh.positions) },
      { bufferView: bin.view(mesh.normals, { target: ARRAY_BUFFER }), componentType: FLOAT, count: vertices, type: 'VEC3' },
      { bufferView: bin.view(mesh.colors, { target: ARRAY_BUFFER }), componentType: UBYTE, normalized: true, count: vertices, type: 'VEC4' },
      { bufferView: bin.view(mesh.featureIds, { target: ARRAY_BUFFER }), componentType: FLOAT, count: vertices, type: 'SCALAR' },
      { bufferView: bin.view(mesh.indices, { target: ELEMENT_ARRAY_BUFFER }), componentType: UINT, count: mesh.indices.length, type: 'SCALAR' },
    );
  }

  const properties = {};
  for (const [name, col] of Object.entries(COLUMNS)) {
    properties[name] = col.type === 'STRING' ? stringColumn(bin, mesh.table[name]) : { values: bin.view(col.array.from(mesh.table[name])) };
  }
  const schema = tableSchema();
  if (copyright) schema.classes.building.properties.id.description = 'id of the feature in its source';
  const gltf = {
    asset,
    extensionsUsed: ['EXT_mesh_features', 'EXT_structural_metadata', ...(meshopt ? ['EXT_meshopt_compression', 'KHR_mesh_quantization'] : [])],
    ...(meshopt ? { extensionsRequired: ['EXT_meshopt_compression', 'KHR_mesh_quantization'] } : {}),
    extensions: { EXT_structural_metadata: { schema, propertyTables: [{ name: 'buildings', class: 'building', count: mesh.count, properties }] } },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [node],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2, _FEATURE_ID_0: 3 }, indices: 4, material: 0, mode: 4,
      extensions: { EXT_mesh_features: { featureIds: [{ featureCount: mesh.count, attribute: 0, propertyTable: 0 }] } } }] }],
    accessors, bufferViews: bin.views,
  };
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
