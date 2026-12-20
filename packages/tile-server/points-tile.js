/**
 * points-tile.js — the CPU half of a live point tile: decoded points → POINTS GLB, with no network and no cached
 * context, so that it runs the same on the server's thread (copc-live.js, potree-live.js) and on a tile worker
 * (tile-tasks.js, behind TILED_WORKERS).
 */
import { zstdDecompressSync } from 'node:zlib';
import { Las } from 'copc';
import { buildPointsGlb, wantedAttributes, pickAttributes, POINT_ATTRIBUTES, curvedTileLocalizer, lasRecords, readLasField, LAS_RGB } from '../core/index.js';

/**
 * The LAS dimensions `keys` (PDAL names, core's POINT_ATTRIBUTES) of a point view as glTF custom attributes, for
 * buildPointsGlb: a map by glTF name, plus `extras` for a dimension stored relative to the tile (GpsTime).
 * @param {{buffer:Uint8Array, header:object, eb?:object[]}|null} [records] the view's own records: the standard
 *   dimensions are then read from them directly (a view's getter is a closure call and a bounds check per value)
 */
export function lasScalarAttributes(view, keys = Object.keys(POINT_ATTRIBUTES), records = null) {
  const n = view.pointCount, d = view.dimensions, out = {}, extras = {};
  const rec = lasRecords(records, n);
  for (const key of keys) {
    const spec = POINT_ATTRIBUTES[key];
    if (!spec || !d[key]) continue;
    const a = new spec.array(n);
    if (spec.relative) {
      // through float64 values, as stored: the offset is taken off before the cast to float32
      const v = new Float64Array(n);
      if (!(rec && readLasField(rec, key, n, v))) { const g = view.getter(key); for (let i = 0; i < n; i++) v[i] = g(i); }
      let min = Infinity; for (let i = 0; i < n; i++) if (v[i] < min) min = v[i];
      if (!Number.isFinite(min)) min = 0;
      for (let i = 0; i < n; i++) a[i] = v[i] - min;
      extras[spec.relative] = min;
    } else if (!(rec && readLasField(rec, key, n, a))) { const g = view.getter(key); for (let i = 0; i < n; i++) a[i] = +g(i); }
    out[spec.name] = a;
  }
  if (Object.keys(extras).length) out.extras = extras;
  return out;
}

/**
 * A COPC node's point view → GLB bytes.
 * @param view Las.View of the node
 * @param {{origin:number[], colors?:string, attributes?:string|null, toLocal?:Function|null, subCube?:number[],
 *          records?:{buffer:Uint8Array, header:object, eb?:object[]}|null}} o
 *   `toLocal` + `subCube` (the node's cube) for a curved placement; otherwise points are relative to `origin`.
 *   `records`: the decompressed records the view was made of, with the file's header and extra-bytes list. Positions,
 *   colours and attributes are then read from them directly; the tile is the same, byte for byte.
 *   `rgb8`: what 16-bit colours hold. true: 8-bit values (0–255), stored as bytes. 'auto': 8-bit when no value of the
 *   tile passes 255, and no colour at all (white) when every value is 0. 'none': no colour. Absent: full 16-bit
 *   values, as COPC writes them.
 *   `layer`: a short name of the source (EPT: one per survey), written as `extras.layer` on a tile without colour that
 *   carries its intensity or classes, beside `extras.colorless`: what an I3S lidar tile says (mesh-tile.js), so a viewer
 *   shades it instead of drawing it white, on an intensity range of its own.
 */
export async function copcViewGlb(view, { origin, colors: colorsEnc, attributes = null, toLocal = null, subCube = null, records = null, rgb8 = false, layer = null }) {
  const n = view.pointCount, [ox, oy, oz] = origin;
  const rec = lasRecords(records, n);
  const direct = rec && !rec.own.has('X') && !rec.own.has('Y') && !rec.own.has('Z');
  const pos = new Float32Array(n * 3);
  if (direct) {
    const { dv, len } = rec, [sx, sy, sz] = rec.scale, [tx, ty, tz] = rec.offset;
    if (toLocal) {
      const place = curvedTileLocalizer(toLocal, subCube);
      for (let i = 0, o = 0; i < n; i++, o += len) place(dv.getInt32(o, true) * sx + tx, dv.getInt32(o + 4, true) * sy + ty, dv.getInt32(o + 8, true) * sz + tz, pos, i*3);
    }
    else for (let i = 0, o = 0; i < n; i++, o += len) { pos[i*3] = dv.getInt32(o, true) * sx + tx - ox; pos[i*3+1] = dv.getInt32(o + 4, true) * sy + ty - oy; pos[i*3+2] = dv.getInt32(o + 8, true) * sz + tz - oz; }
  } else {
    const gx = view.getter('X'), gy = view.getter('Y'), gz = view.getter('Z');
    if (toLocal) {
      const place = curvedTileLocalizer(toLocal, subCube);
      for (let i = 0; i < n; i++) place(gx(i), gy(i), gz(i), pos, i*3);
    }
    else for (let i = 0; i < n; i++) { pos[i*3] = gx(i)-ox; pos[i*3+1] = gy(i)-oy; pos[i*3+2] = gz(i)-oz; }
  }
  // Colours stay the integers the file stores (RGB, 16 bits in every LAS format): buildPointsGlb takes them to COLOR_0.
  const d = view.dimensions; let colors = null;
  if (d.Red && d.Green && d.Blue && rgb8 !== 'none') {
    colors = d.Red.size === 2 ? new Uint16Array(n * 3) : new Uint8Array(n * 3);
    const at = rec && !rec.own.has('Red') && !rec.own.has('Green') && !rec.own.has('Blue') ? LAS_RGB[rec.pdrf] : undefined;
    if (at !== undefined && d.Red.size === 2) {
      const { u8, len } = rec;
      for (let i = 0, o = at, c = 0; i < n; i++, o += len, c += 3) { colors[c] = u8[o] | (u8[o + 1] << 8); colors[c + 1] = u8[o + 2] | (u8[o + 3] << 8); colors[c + 2] = u8[o + 4] | (u8[o + 5] << 8); }
    } else {
      const gr = view.getter('Red'), gg = view.getter('Green'), gb = view.getter('Blue');
      for (let i = 0; i < n; i++) { colors[i*3]=gr(i); colors[i*3+1]=gg(i); colors[i*3+2]=gb(i); }
    }
    if (rgb8 && colors instanceof Uint16Array) {
      let max = 0;
      if (rgb8 === 'auto') for (let i = 0; i < colors.length; i++) if (colors[i] > max) max = colors[i];
      if (rgb8 === 'auto' && max === 0) colors = null;            // an RGB field nobody filled: white, not black
      else if (max <= 255) { const c8 = new Uint8Array(colors.length); for (let i = 0; i < colors.length; i++) c8[i] = colors[i] > 255 ? 255 : colors[i]; colors = c8; }
    }
  }
  // No RGB: white (colors = null), which reads well under eye-dome lighting. Intensity as grey used to
  // stand in, but intensity is stored in 16 bits with small values (0–255 or 0–4095 for most
  // scanners), so divided by 65535 it rendered near-black. It travels as `_INTENSITY` instead, with `_CLASSIFICATION`,
  // when the tile URL asks (`&attributes=`), so a tile is no heavier than its points and colours otherwise.
  const attrs = attributes ? lasScalarAttributes(view, wantedAttributes(attributes), records) : undefined;
  if (!colors && attrs && (attrs._INTENSITY || attrs._CLASSIFICATION)) attrs.extras = { ...attrs.extras, colorless: true, ...(layer ? { layer } : {}) };
  return buildPointsGlb(pos, colors, n, { colors: colorsEnc, attributes: attrs });   // core applies the (E,U,−N) Y-up swizzle
}

/**
 * A decoded Potree node ({ positions: world coords, colors, count, attributes }) → GLB bytes, or null when empty.
 * The dataset origin is taken off in float64 as the positions are written (world → tile-local, float32-safe).
 * `toLocal` + `subCube` (the node's box) for a curved placement, as in copcViewGlb: each point is placed on the
 * ellipsoid, in the root frame, through a grid sampled over the node (curvedTileLocalizer).
 */
export async function potreeDataGlb(data, { origin, colors: colorsEnc, attributes: attrSpec = null, toLocal = null, subCube = null }) {
  if (!data || !data.count) return null;
  const { positions, colors, count, attributes } = data;
  const picked = pickAttributes(attributes, attrSpec);
  if (toLocal) {
    const pos = new Float32Array(count * 3), place = curvedTileLocalizer(toLocal, subCube);
    for (let i = 0; i < count * 3; i += 3) place(positions[i], positions[i + 1], positions[i + 2], pos, i);
    return buildPointsGlb(pos, colors, count, { colors: colorsEnc, attributes: picked });
  }
  return buildPointsGlb(positions, colors, count, { origin, colors: colorsEnc, attributes: picked });   // core applies the (E,U,−N) Y-up swizzle
}

// ── EPT ──────────────────────────────────────────────────────────────────────────────────────────

const BIN_READ = {
  signed: { 1: 'getInt8', 2: 'getInt16', 4: 'getInt32', 8: 'getBigInt64' },
  unsigned: { 1: 'getUint8', 2: 'getUint16', 4: 'getUint32', 8: 'getBigUint64' },
  float: { 4: 'getFloat32', 8: 'getFloat64' },
};

/**
 * A point view over the records of an EPT `binary` tile: the dimensions of `schema`, packed in its order, little
 * endian, with `scale` and `offset` applied where the schema gives them. The same `dimensions` and `getter` a
 * Las.View has, which is all copcViewGlb and lasScalarAttributes read without records.
 */
export function eptBinaryView(bytes, schema) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const stride = schema.reduce((a, d) => a + d.size, 0);
  const pointCount = stride > 0 ? Math.floor(u8.byteLength / stride) : 0;
  const dimensions = {};
  let at = 0;
  for (const d of schema) {
    const read = BIN_READ[d.type]?.[d.size];
    if (read) dimensions[d.name] = { name: d.name, type: d.type, size: d.size, at, read, scale: d.scale ?? 1, offset: d.offset ?? 0 };
    at += d.size;
  }
  const getter = (name) => {
    const d = dimensions[name];
    if (!d) throw new Error(`no dimension ${name}`);
    const { at, read, scale, offset } = d, big = d.size === 8 && d.type !== 'float';
    return big ? (i) => Number(dv[read](i * stride + at, true)) * scale + offset : (i) => dv[read](i * stride + at, true) * scale + offset;
  };
  return { pointCount, dimensions, getter };
}

/**
 * One EPT tile's file (`ept-data/<key>.laz`, `.bin` or `.zst`) → GLB bytes. A LAZ tile is a whole LAS file: its own
 * header gives the record format and the scale; a binary one is read through the schema of ept.json.
 * @param {Uint8Array} bytes
 * @param {{dataType:'laszip'|'binary'|'zstandard', schema:object[], rgb8?:boolean|'auto', origin:number[], colors?:string,
 *          attributes?:string|null, toLocal?:Function|null, subCube?:number[]|null}} o
 */
export async function eptTileGlb(bytes, { dataType, schema, ...o }) {
  if (dataType === 'laszip') {
    const header = Las.Header.parse(bytes);
    const buffer = await Las.PointData.decompressFile(bytes);
    return copcViewGlb(Las.View.create(buffer, header), { ...o, records: { buffer, header } });
  }
  const raw = dataType === 'zstandard' ? new Uint8Array(zstdDecompressSync(bytes)) : bytes;
  return copcViewGlb(eptBinaryView(raw, schema), o);
}
