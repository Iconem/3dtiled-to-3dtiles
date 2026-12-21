/**
 * dracoDecode.js — an I3S mesh node's Draco geometry buffer (`geometryBuffers[i].compressedAttributes`, encoding
 * "draco") → the same bytes the uncompressed DefaultGeometrySchema buffer would hold, with the layout to read them by.
 * The rest of the reader (decodeDefaultGeometry, i3sNodeGlb) then needs no second path.
 *
 * Why: a layer may declare an uncompressed buffer and serve only the Draco one. ArcGIS Online's "San Francisco 3D color
 * roofs 2023 Lidar" lists both in every geometry definition, but `nodes/<n>/geometries/0` answers HTTP 200 with a JSON
 * body `{"error":{"code":404,…}}`, and only `geometries/1` (Draco) holds the mesh.
 *
 * What the I3S spec puts in the Draco buffer, as read from that layer:
 *   - POSITION, Float32 × 3, offsets from the node's OBB centre, like the uncompressed buffer, except that x and y carry
 *     the attribute metadata `i3s-scale_x` / `i3s-scale_y` (doubles): the decoded value times the scale is the offset
 *     (in degrees for a geographic layer: ±3,300 × 1.13e-5 = ±0.037°, the node's 3.4 km half size at 37.7° N). A layer
 *     without them has a scale of 1.
 *   - NORMAL (Float32 × 3), TEX_COORD (Float32 × 2), COLOR (UInt8 × 3 or 4), when present.
 *   - GENERIC attributes named by `i3s-attribute-type`: `uv-region` (UInt16 × 4) is kept, `feature-index` is not
 *     (geometry-only output, as for the uncompressed buffer).
 * Draco meshes are indexed; DefaultGeometrySchema is an unindexed triangle list, so the vertices are expanded by face
 * (the node page's vertexCount is that count: 30,774 faces → 92,322 vertices on the San Francisco root's first child).
 */
import draco3d from 'draco3dgltf';

let decoderModule = null;
const decoder = () => (decoderModule ??= draco3d.createDecoderModule());

/** Metadata of attribute `i` as { name: { double, int, string } }, or {}. */
function attributeMetadata(m, dec, mesh, i) {
  const md = dec.GetAttributeMetadata(mesh, i);
  if (!md || !md.ptr) return {};
  const q = new m.MetadataQuerier();
  try {
    const out = {};
    const n = q.NumEntries(md);
    for (let k = 0; k < n; k++) {
      const name = q.GetEntryName(md, k);
      out[name] = { double: q.GetDoubleEntry(md, name), string: q.GetStringEntry(md, name) };
    }
    return out;
  } finally { m.destroy(q); }
}

/** One attribute of every point, as a typed array of `comps` values a point. */
function pointValues(m, dec, mesh, attr, Type) {
  const n = mesh.num_points() * attr.num_components();
  const bytes = n * Type.BYTES_PER_ELEMENT;
  const ptr = m._malloc(bytes);
  try {
    const dt = Type === Float32Array ? m.DT_FLOAT32 : Type === Uint16Array ? m.DT_UINT16 : m.DT_UINT8;
    dec.GetAttributeDataArrayForAllPoints(mesh, attr, dt, bytes, ptr);
    return new Type(m.HEAPU8.buffer, ptr, n).slice();
  } finally { m._free(ptr); }
}

/** Whether some bytes are a Draco stream (magic "DRACO"). */
export const isDraco = (b) => b?.length > 5 && b[0] === 0x44 && b[1] === 0x52 && b[2] === 0x41 && b[3] === 0x43 && b[4] === 0x4f;

/**
 * Decode an I3S Draco geometry buffer.
 * @returns {Promise<{ buf: Buffer, schema: object } | null>} `buf` in DefaultGeometrySchema layout (header vertexCount,
 *   featureCount = 0, then position, normal, uv0, color, region: those present), `schema` its ordering and vertexAttributes;
 *   null when the bytes are not a Draco triangle mesh.
 */
export async function decodeI3sDraco(bytes) {
  if (!isDraco(bytes)) return null;
  const m = await decoder();
  const dec = new m.Decoder();
  const db = new m.DecoderBuffer();
  const mesh = new m.Mesh();
  try {
    db.Init(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), bytes.byteLength);
    if (dec.GetEncodedGeometryType(db) !== m.TRIANGULAR_MESH) return null;
    const status = dec.DecodeBufferToMesh(db, mesh);
    if (!status.ok()) throw new Error(`I3S Draco geometry: ${status.error_msg()}`);

    const faces = mesh.num_faces();
    const indices = new Uint32Array(faces * 3);
    {
      const bytesLen = indices.byteLength, ptr = m._malloc(bytesLen);
      try { dec.GetTrianglesUInt32Array(mesh, bytesLen, ptr); indices.set(new Uint32Array(m.HEAPU8.buffer, ptr, faces * 3)); }
      finally { m._free(ptr); }
    }

    // attribute → [name, values a point, comps, schema type]
    const found = {};
    for (let i = 0; i < mesh.num_attributes(); i++) {
      const a = dec.GetAttribute(mesh, i);
      const type = a.attribute_type();
      const meta = attributeMetadata(m, dec, mesh, i);
      if (type === m.POSITION) {
        const v = pointValues(m, dec, mesh, a, Float32Array);
        const sx = meta['i3s-scale_x']?.double || 1, sy = meta['i3s-scale_y']?.double || 1;
        if (sx !== 1 || sy !== 1) for (let k = 0; k < v.length; k += 3) { v[k] *= sx; v[k + 1] *= sy; }
        found.position = { v, comps: 3, valueType: 'Float32' };
      } else if (type === m.NORMAL) {
        found.normal = { v: pointValues(m, dec, mesh, a, Float32Array), comps: 3, valueType: 'Float32' };
      } else if (type === m.TEX_COORD && !found.uv0) {
        found.uv0 = { v: pointValues(m, dec, mesh, a, Float32Array), comps: 2, valueType: 'Float32' };
      } else if (type === m.COLOR) {
        const comps = a.num_components();
        const raw = pointValues(m, dec, mesh, a, Uint8Array);
        let v = raw;
        if (comps !== 4) {   // RGB (or grey) → RGBA, opaque
          v = new Uint8Array(mesh.num_points() * 4);
          for (let p = 0; p < mesh.num_points(); p++) {
            for (let c = 0; c < 3; c++) v[p * 4 + c] = raw[p * comps + Math.min(c, comps - 1)];
            v[p * 4 + 3] = 255;
          }
        }
        found.color = { v, comps: 4, valueType: 'UInt8' };
      } else if (type === m.GENERIC && meta['i3s-attribute-type']?.string === 'uv-region' && a.num_components() === 4) {
        found.region = { v: pointValues(m, dec, mesh, a, Uint16Array), comps: 4, valueType: 'UInt16' };
      }
    }
    if (!found.position) return null;

    const ordering = ['position', 'normal', 'uv0', 'color', 'region'].filter((k) => found[k]);
    const vertexCount = indices.length;
    const size = 8 + ordering.reduce((s, k) => s + vertexCount * found[k].comps * found[k].v.BYTES_PER_ELEMENT, 0);
    const buf = Buffer.alloc(size);
    buf.writeUInt32LE(vertexCount, 0);
    buf.writeUInt32LE(0, 4);
    let o = 8;
    for (const k of ordering) {
      const { v, comps } = found[k];
      const Type = v.constructor;
      const out = new Type(vertexCount * comps);
      for (let i = 0; i < vertexCount; i++) { const p = indices[i] * comps; for (let c = 0; c < comps; c++) out[i * comps + c] = v[p + c]; }
      Buffer.from(out.buffer, out.byteOffset, out.byteLength).copy(buf, o);
      o += out.byteLength;
    }
    const schema = {
      ordering,
      vertexAttributes: Object.fromEntries(ordering.map((k) => [k, { valueType: found[k].valueType, valuesPerElement: found[k].comps }])),
    };
    return { buf, schema };
  } finally {
    m.destroy(mesh); m.destroy(db); m.destroy(dec);
  }
}
