/**
 * @3dtiled/core — glTF POINTS GLB writer (point clouds). POSITION + COLOR_0.
 * Inputs are tile-local coords; Y-up convention (store East, Up, −North) so CesiumJS's
 * glTF→Z-up RX(+90°) yields (East, North, Up). Returns the GLB bytes (caller writes/queues).
 */
import { generator } from './generator.js';
import { Document, NodeIO, VertexLayout } from '@gltf-transform/core';

/*
 * glTF 2.0 defines COLOR_0 as LINEAR. Point-cloud sources (LAS/COPC Red/Green/Blue, Potree RGB) store
 * display-encoded sRGB, and writing those values straight through made every spec-following client —
 * 3DTilesRendererJS, CesiumJS — render our point clouds washed out toward white. Found by rendering
 * the same Potree dataset through /stream and through 3DTRjs's PotreePlugin (which linearises its
 * own colours) side by side: identical geometry, visibly paler colours on the /stream side.
 *
 * A 16-bit table: inputs are 8- or 16-bit integers divided down, so this is exact for 8-bit sources
 * and within 1/65535 for 16-bit ones, and it keeps a per-channel pow() out of the tile hot path.
 */
const SRGB_TO_LINEAR = (() => {
  const t = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) { const c = i / 65535; t[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
  return t;
})();

/*
 * How COLOR_0 is stored. glTF allows float, normalized unsigned short and normalized unsigned byte;
 * VEC4 throughout (a vertex attribute element must be 4-byte aligned, which rules out VEC3 shorts).
 *   u16  8 B/point. Default: lossless for 8-bit sRGB sources (every linearised 8-bit value is a
 *        distinct 16-bit one) and within 1/65535 for 16-bit ones.
 *   u8   4 B/point. Linear in 8 bits: the darkest sRGB values merge (sRGB 0–17 land on 0–1), so
 *        shadows band. For memory-bound clients.
 *   f32  16 B/point. What every tile used to carry.
 * Server-wide default from POINT_COLORS; per request through /stream's &colors=.
 */
export const COLOR_ENCODINGS = ['u16', 'u8', 'f32'];
const envColors = typeof process !== 'undefined' ? process.env?.POINT_COLORS : undefined;
export const DEFAULT_COLOR_ENCODING = COLOR_ENCODINGS.includes(envColors) ? envColors : 'u16';

/** sRGB-encoded [0,1] → linear [0,1] (IEC 61966-2-1). */
export function srgbToLinear(c) {
  return SRGB_TO_LINEAR[Math.round((c <= 0 ? 0 : c >= 1 ? 1 : c) * 65535)];
}

/**
 * The scalar attributes a point tile may carry besides POSITION and COLOR_0, by their PDAL dimension name (the LAS
 * convention; matched without regard to case), with the glTF custom attribute each becomes and its storage. GpsTime is
 * a float64 that glTF cannot hold: it travels as float32 seconds from the tile's earliest time, which the primitive's
 * `extras.gpsTimeOffset` gives back. Boolean flags are 0/1 bytes.
 */
export const POINT_ATTRIBUTES = {
  Intensity:         { name: '_INTENSITY',           array: Uint16Array },
  Classification:    { name: '_CLASSIFICATION',      array: Uint8Array },
  ReturnNumber:      { name: '_RETURN_NUMBER',       array: Uint8Array },
  NumberOfReturns:   { name: '_NUMBER_OF_RETURNS',   array: Uint8Array },
  PointSourceId:     { name: '_POINT_SOURCE_ID',     array: Uint16Array },
  UserData:          { name: '_USER_DATA',           array: Uint8Array },
  ScanAngle:         { name: '_SCAN_ANGLE',          array: Float32Array },
  ScannerChannel:    { name: '_SCANNER_CHANNEL',     array: Uint8Array },
  GpsTime:           { name: '_GPS_TIME',            array: Float32Array, relative: 'gpsTimeOffset' },
  Infrared:          { name: '_INFRARED',            array: Uint16Array },
  ScanDirectionFlag: { name: '_SCAN_DIRECTION_FLAG', array: Uint8Array },
  EdgeOfFlightLine:  { name: '_EDGE_OF_FLIGHT_LINE', array: Uint8Array },
  Synthetic:         { name: '_SYNTHETIC',           array: Uint8Array },
  KeyPoint:          { name: '_KEY_POINT',           array: Uint8Array },
  Withheld:          { name: '_WITHHELD',            array: Uint8Array },
  Overlap:           { name: '_OVERLAP',             array: Uint8Array },
};
const BY_LOWER = Object.fromEntries(Object.keys(POINT_ATTRIBUTES).map((k) => [k.toLowerCase(), k]));

/**
 * The PDAL names a client asked for, in the table's order: `spec` is a comma list of dimension names in any case
 * (`Intensity,classification`), or `all`. Nothing asked means none: a tile stays as light as its points and colours
 * (each attribute adds 4 bytes a point, as glTF aligns vertex attributes). Unknown names are ignored.
 * @param {string|null|undefined} spec
 * @returns {string[]}
 */
export function wantedAttributes(spec) {
  if (!spec) return [];
  const names = new Set(String(spec).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const every = names.has('all') || names.has('1') || names.has('true');
  return Object.keys(POINT_ATTRIBUTES).filter((k) => every || names.has(k.toLowerCase()));
}

/** Canonical form of `spec` for a URL: the names as the table spells them, or 'all', or ''. */
export function attributesSpec(spec) {
  if (!spec) return '';
  const names = String(spec).split(',').map((s) => s.trim().toLowerCase());
  if (names.includes('all') || names.includes('1') || names.includes('true')) return 'all';
  return names.map((n) => BY_LOWER[n]).filter(Boolean).join(',');
}

/**
 * Which of a source's attributes (a map by glTF name, as the readers build them) go into a tile, given what the client
 * asked for; names the source lacks are simply absent.
 */
export function pickAttributes(all, spec) {
  if (!all) return {};
  return Object.fromEntries(wantedAttributeNames(spec).filter((k) => all[k]).map((k) => [k, all[k]]));
}

/** The glTF attribute names (`_INTENSITY`, ...) of what a client asked for: what a reader needs to decode, and no more. */
export const wantedAttributeNames = (spec) => wantedAttributes(spec).map((k) => POINT_ATTRIBUTES[k].name);

// Linearised sRGB as an integer COLOR_0 stores it, by 16-bit input: Math.round(SRGB_TO_LINEAR[i] · 65535), or · 255.
let LIN_U16 = null, LIN_U8 = null;
const linU16 = () => LIN_U16 ??= Uint16Array.from(SRGB_TO_LINEAR, (v) => Math.round(v * 65535));
const linU8 = () => LIN_U8 ??= Uint8Array.from(SRGB_TO_LINEAR, (v) => Math.round(v * 255));

const pad4 = (n) => (n + 3) & ~3;
const COMPONENT_TYPE = new Map([[Float32Array, 5126], [Uint16Array, 5123], [Uint8Array, 5121]]);

/**
 * @param {Float32Array|Float64Array} posLocal interleaved (E,N,U) dataset coords, tile-local (world coords with `opts.origin`)
 * @param {Float32Array|Uint8Array|Uint16Array|null} colors a Float32Array is interleaved rgba [0,1]; a Uint8Array or
 *   Uint16Array is interleaved RGB as the source stores it (display-encoded, the full range of the type, opaque): one
 *   table lookup per channel takes it to COLOR_0, with no float array in between; null → white
 * @param {number} count
 * @param {{swizzle?:boolean, srgb?:boolean, colors?:'u16'|'u8'|'f32', origin?:number[]}} [opts] swizzle (default true) applies the (E,N,U)→(E,U,−N)
 *   Y-up convention used by the COPC/Potree point paths. Pass {swizzle:false} to store positions
 *   verbatim — e.g. splat-centroid tiles, whose source positions are already in the glTF frame
 *   the converter's box transform expects.
 *   srgb (default true): the rgb in `colors` is display-encoded and is linearised on write, as glTF
 *   requires. Pass {srgb:false} only for colours that are already linear (splat centroids).
 *   colors: COLOR_0 storage (see COLOR_ENCODINGS above), default DEFAULT_COLOR_ENCODING.
 *   origin: subtracted from `posLocal` in float64, before the cast to float32 (positions in world coordinates).
 * @returns {Promise<Uint8Array>} GLB bytes
 */
export async function buildPointsGlb(posLocal, colors, count, opts = {}) {
  const { extras: attrExtras, ...attrs } = opts.attributes ?? {};
  const scalars = [];
  for (const [name, arr] of Object.entries(attrs)) if (arr && arr.length >= count) scalars.push([name, arr]);
  const intColors = colors instanceof Uint8Array || colors instanceof Uint16Array;
  // The writer below covers what the point paths produce; anything else goes through glTF-Transform, whose bytes it repeats.
  if (!(count > 0) || posLocal.length < count * 3 || !scalars.every(([, a]) => COMPONENT_TYPE.has(a.constructor))
      || (colors && (intColors ? opts.srgb === false || colors.length < count * 3 : !(colors instanceof Float32Array) || colors.length !== count * 4)))
    return buildPointsGlbDocument(posLocal, colors, count, opts);
  const enc = COLOR_ENCODINGS.includes(opts.colors) ? opts.colors : DEFAULT_COLOR_ENCODING;

  // The binary chunk: each attribute written once, from the source into its place. POSITION, COLOR_0, then the scalar
  // attributes, every element padded to 4 bytes (glTF-Transform's VertexLayout.SEPARATE).
  const colorSize = enc === 'f32' ? 16 : enc === 'u8' ? 4 : 8;
  const n3 = count * 3, n4 = count * 4, posBytes = count * 12, colBytes = count * colorSize;
  const bin = new ArrayBuffer(posBytes + colBytes + scalars.length * n4);

  const out = new Float32Array(bin, 0, n3);
  const [ox, oy, oz] = opts.origin ?? [0, 0, 0];
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  if (opts.swizzle !== false) {
    for (let i = 0; i < n3; i += 3) {
      const x = Math.fround(posLocal[i] - ox), y = Math.fround(posLocal[i + 2] - oz), z = -Math.fround(posLocal[i + 1] - oy);
      out[i] = x; out[i + 1] = y; out[i + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  } else {
    for (let i = 0; i < n3; i += 3) {
      const x = Math.fround(posLocal[i] - ox), y = Math.fround(posLocal[i + 1] - oy), z = Math.fround(posLocal[i + 2] - oz);
      out[i] = x; out[i + 1] = y; out[i + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  }
  let min = [x0, y0, z0], max = [x1, y1, z1];
  if (!min.every(Number.isFinite) || !max.every(Number.isFinite)) {   // a point at infinity, or none finite: the bounds of the finite ones
    min = [Infinity, Infinity, Infinity]; max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n3; i++) { const v = out[i], k = i % 3; if (Number.isFinite(v)) { if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; } }
  }

  if (enc === 'f32') {
    const c = new Float32Array(bin, posBytes, n4);
    if (!colors) c.fill(1);
    else if (intColors) {
      const step = colors instanceof Uint8Array ? 257 : 1;   // an 8-bit value v is 257 · v in 16 bits
      for (let i = 0, s = 0; i < n4; i += 4, s += 3) { c[i] = SRGB_TO_LINEAR[colors[s] * step]; c[i + 1] = SRGB_TO_LINEAR[colors[s + 1] * step]; c[i + 2] = SRGB_TO_LINEAR[colors[s + 2] * step]; c[i + 3] = 1; }
    } else if (opts.srgb !== false) {
      for (let i = 0; i < n4; i += 4) { c[i] = srgbToLinear(colors[i]); c[i + 1] = srgbToLinear(colors[i + 1]); c[i + 2] = srgbToLinear(colors[i + 2]); c[i + 3] = colors[i + 3]; }
    } else c.set(colors);
  } else {
    const full = enc === 'u8' ? 255 : 65535;
    const c = enc === 'u8' ? new Uint8Array(bin, posBytes, n4) : new Uint16Array(bin, posBytes, n4);
    if (!colors) c.fill(full);
    else if (intColors) {
      const lin = enc === 'u8' ? linU8() : linU16(), step = colors instanceof Uint8Array ? 257 : 1;
      for (let i = 0, s = 0; i < n4; i += 4, s += 3) { c[i] = lin[colors[s] * step]; c[i + 1] = lin[colors[s + 1] * step]; c[i + 2] = lin[colors[s + 2] * step]; c[i + 3] = full; }
    } else if (opts.srgb !== false) {
      const lin = enc === 'u8' ? linU8() : linU16();
      const at = (v) => Math.round((v <= 0 ? 0 : v >= 1 ? 1 : v) * 65535);
      for (let i = 0; i < n4; i += 4) { c[i] = lin[at(colors[i])]; c[i + 1] = lin[at(colors[i + 1])]; c[i + 2] = lin[at(colors[i + 2])]; c[i + 3] = Math.round(colors[i + 3] * full); }
    } else for (let i = 0; i < n4; i++) c[i] = Math.round(colors[i] * full);
  }

  // Scalar point attributes the source carries, as glTF custom attributes (`_INTENSITY` as the LAS uint16, `_CLASSIFICATION`
  // as the LAS uint8, raw and not normalized): a client that reads them (Blender, QGIS, a style) ramps them itself, and one
  // that does not ignores them. Intensity is not turned into COLOR_0: its range is scanner-specific, so a fixed mapping is wrong.
  let o = posBytes + colBytes;
  for (const [, arr] of scalars) {
    const size = arr.BYTES_PER_ELEMENT;
    if (size === 4) new arr.constructor(bin, o, count).set(arr.length === count ? arr : arr.subarray(0, count));
    else { const dst = new arr.constructor(bin, o, n4 / size), step = 4 / size; for (let i = 0, d = 0; i < count; i++, d += step) dst[d] = arr[i]; }
    o += n4;
  }

  // The JSON chunk, key for key as glTF-Transform writes this document (points-attributes.test.js compares the two).
  const view = (byteOffset, byteLength, byteStride) => ({ buffer: 0, byteOffset, byteLength, byteStride, target: 34962 });
  const accessors = [
    { type: 'VEC3', componentType: 5126, count, max, min, bufferView: 0, byteOffset: 0 },
    { type: 'VEC4', componentType: enc === 'f32' ? 5126 : enc === 'u8' ? 5121 : 5123, count, ...(enc === 'f32' ? {} : { normalized: true }), bufferView: 1, byteOffset: 0 },
  ];
  const bufferViews = [view(0, posBytes, 12), view(posBytes, colBytes, colorSize)];
  const attributes = { POSITION: 0, COLOR_0: 1 };
  for (const [name, arr] of scalars) {
    attributes[name] = accessors.length;
    accessors.push({ type: 'SCALAR', componentType: COMPONENT_TYPE.get(arr.constructor), count, bufferView: bufferViews.length, byteOffset: 0 });
    bufferViews.push(view(posBytes + colBytes + (bufferViews.length - 2) * n4, n4, 4));
  }
  const primitive = { attributes, mode: 0 /* POINTS */ };
  if (attrExtras && Object.keys(attrExtras).length) primitive.extras = attrExtras;
  const json = Buffer.from(JSON.stringify({
    asset: { generator: generator('points'), version: '2.0' },
    accessors, bufferViews, buffers: [{ byteLength: bin.byteLength }],
    meshes: [{ name: 'points', primitives: [primitive] }], nodes: [{ name: 'tile', mesh: 0 }], scenes: [{ nodes: [0] }],
  }), 'utf8');
  const jsonLength = pad4(json.length), total = 28 + jsonLength + bin.byteLength;   // the binary chunk is a multiple of 4 already
  const glb = new Uint8Array(total), head = new DataView(glb.buffer);
  head.setUint32(0, 0x46546C67, true); head.setUint32(4, 2, true); head.setUint32(8, total, true);
  head.setUint32(12, jsonLength, true); head.setUint32(16, 0x4E4F534A, true);
  glb.set(json, 20); glb.fill(0x20, 20 + json.length, 20 + jsonLength);
  head.setUint32(20 + jsonLength, bin.byteLength, true); head.setUint32(24 + jsonLength, 0x004E4942, true);
  glb.set(new Uint8Array(bin), 28 + jsonLength);
  return glb;
}

/**
 * The same tile through a glTF-Transform document: the reference whose bytes buildPointsGlb's own writer repeats, and
 * what it hands over to for an input that writer does not cover (an attribute array of another type, no point at all).
 */
export async function buildPointsGlbDocument(posLocal, colors, count, opts = {}) {
  const swizzle = opts.swizzle !== false;
  if (colors instanceof Uint8Array || colors instanceof Uint16Array) {   // RGB as stored → rgba [0,1]
    const full = colors instanceof Uint8Array ? 255 : 65535, rgba = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { rgba[i*4] = colors[i*3] / full; rgba[i*4+1] = colors[i*3+1] / full; rgba[i*4+2] = colors[i*3+2] / full; rgba[i*4+3] = 1; }
    colors = rgba;
  }
  if (opts.origin) {
    const [ox, oy, oz] = opts.origin, local = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { local[i*3] = posLocal[i*3] - ox; local[i*3+1] = posLocal[i*3+1] - oy; local[i*3+2] = posLocal[i*3+2] - oz; }
    posLocal = local;
  }
  const doc = new Document(); doc.createBuffer();
  doc.getRoot().getAsset().generator = generator('points');
  const mesh = doc.createMesh('points');
  const p = doc.createPrimitive().setMode(0 /* POINTS */);
  const positions = new Float32Array(count * 3);
  if (swizzle) for (let i = 0; i < count; i++) { positions[i*3]=posLocal[i*3]; positions[i*3+1]=posLocal[i*3+2]; positions[i*3+2]=-posLocal[i*3+1]; }
  else positions.set(posLocal.subarray(0, count * 3));
  p.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(positions));
  let col = colors || (() => { const c = new Float32Array(count*4); c.fill(1); return c; })();
  if (colors && opts.srgb !== false) {
    col = Float32Array.from(colors);                 // never mutate the caller's buffer
    for (let i = 0, n = Math.min(count * 4, col.length); i < n; i += 4) {
      col[i] = srgbToLinear(col[i]); col[i+1] = srgbToLinear(col[i+1]); col[i+2] = srgbToLinear(col[i+2]);
    }
  }
  const enc = COLOR_ENCODINGS.includes(opts.colors) ? opts.colors : DEFAULT_COLOR_ENCODING;
  const acc = doc.createAccessor().setType('VEC4');
  if (enc === 'f32') acc.setArray(col);
  else {
    const max = enc === 'u8' ? 255 : 65535, n = count * 4;
    const out = enc === 'u8' ? new Uint8Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.round(col[i] * max);
    acc.setArray(out).setNormalized(true);
  }
  p.setAttribute('COLOR_0', acc);
  const { extras: attrExtras, ...attrs } = opts.attributes ?? {};
  if (attrExtras && Object.keys(attrExtras).length) p.setExtras({ ...(p.getExtras() ?? {}), ...attrExtras });
  for (const [name, arr] of Object.entries(attrs)) {
    if (!arr || arr.length < count) continue;
    p.setAttribute(name, doc.createAccessor().setType('SCALAR').setArray(arr.length === count ? arr : arr.subarray(0, count)));
  }
  mesh.addPrimitive(p);
  doc.createScene().addChild(doc.createNode('tile').setMesh(mesh));
  return new NodeIO().setVertexLayout(VertexLayout.SEPARATE).writeBinary(doc);
}
