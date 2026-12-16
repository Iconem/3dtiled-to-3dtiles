/**
 * splat-centres.js — the centres of the Gaussian splats in one glTF tile, with their colour and opacity, for the
 * writers that only know points (extract-core.js's LAS and COPC).
 *
 * Read from the GLB itself and not through glTF-Transform, which refuses a tile whose required extension it does not
 * know (KHR_gaussian_splatting). Two containers:
 *   • SPZ in glTF   KHR_gaussian_splatting_compression_spz_2 (SPZ versions 2 and 3: the same layout for what is read here)
 *   • plain         KHR_gaussian_splatting, one accessor per attribute
 * No Node imports: the browser's extract worker runs this too.
 */
import { lasColor } from './las-format.js';

const SH_C0 = 0.28209479177387814;                           // colour = 0.5 + SH_C0 × the degree 0 coefficient
const IDENT = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c*4+r] += a[k*4+r] * b[c*4+k]; return o; };
const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);        // NaN → 0

/** A glTF node's own matrix: its `matrix`, else its translation, rotation and scale, else identity. Column-major. */
export function nodeMatrix(node) {
  if (!node) return IDENT;
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix;
  const t = node.translation || [0, 0, 0], r = node.rotation || [0, 0, 0, 1], s = node.scale || [1, 1, 1];
  const [x, y, z, w] = r, x2 = x+x, y2 = y+y, z2 = z+z;
  const xx = x*x2, xy = x*y2, xz = x*z2, yy = y*y2, yz = y*z2, zz = z*z2, wx = w*x2, wy = w*y2, wz = w*z2;
  return [ (1-(yy+zz))*s[0], (xy+wz)*s[0], (xz-wy)*s[0], 0,
           (xy-wz)*s[1], (1-(xx+zz))*s[1], (yz+wx)*s[1], 0,
           (xz+wy)*s[2], (yz-wx)*s[2], (1-(xx+yy))*s[2], 0,
           t[0], t[1], t[2], 1 ];
}

/** The SPZ extension of a primitive, inside KHR_gaussian_splatting (the published form) or beside it. */
export const spzExtension = (prim) => prim?.extensions?.KHR_gaussian_splatting?.extensions?.KHR_gaussian_splatting_compression_spz_2
  ?? prim?.extensions?.KHR_gaussian_splatting_compression_spz_2 ?? null;

/** A GLB → { json, bin }, or null when it is not one. */
export function splitGlb(bytes) {
  const glb = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (glb.length < 20 || glb[0] !== 0x67 || glb[1] !== 0x6c || glb[2] !== 0x54 || glb[3] !== 0x46) return null;   // 'glTF'
  const jl = new DataView(glb.buffer, glb.byteOffset, glb.byteLength).getUint32(12, true);
  let json; try { json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))); } catch { return null; }
  return { json, bin: glb.subarray(Math.min(glb.length, 28 + jl)) };   // 12 B header + JSON chunk (8 B + jl) + BIN chunk header (8 B)
}

// component type → [bytes, DataView getter, divisor when normalized]
const COMPONENTS = { 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 4294967295], 5126: [4, 'getFloat32', 1] };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

// One accessor as plain numbers, or null when the primitive does not have it.
function readAccessor({ json, bin }, index) {
  const a = json.accessors?.[index]; if (!a) return null;
  const bv = json.bufferViews?.[a.bufferView];
  if (!bv || a.sparse || (bv.buffer ?? 0) !== 0 || bv.extensions) throw new Error('splat attributes stored in a way that is not read here (sparse, external or compressed)');
  const [size, get, max] = COMPONENTS[a.componentType], w = WIDTH[a.type];
  const stride = bv.byteStride || size * w, at = (bv.byteOffset || 0) + (a.byteOffset || 0), div = a.normalized ? max : 1;
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength), out = new Float64Array(a.count * w);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < w; k++) {
    const v = view[get](at + i * stride + k * size, true) / div;
    out[i * w + k] = a.normalized && v < -1 ? -1 : v;
  }
  return { data: out, width: w, count: a.count };
}

async function gunzip(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// SPZ: a 16-byte header, then one block per attribute: positions (3 × int24, fixed point), opacities (1 byte), colours (3 bytes).
async function spzCentres(blob) {
  const raw = blob[0] === 0x1f && blob[1] === 0x8b ? await gunzip(blob) : blob;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (raw.length < 16 || dv.getUint32(0, true) !== 0x5053474e) throw new Error('not an SPZ payload');
  const version = dv.getUint32(4, true), count = dv.getUint32(8, true), scale = 1 / (1 << raw[13]);
  if (version !== 2 && version !== 3) throw new Error(`SPZ version ${version} is not read`);
  if (raw.length < 16 + count * 13) throw new Error('SPZ payload cut short');
  const positions = new Float64Array(count * 3), rgb = new Uint16Array(count * 3), opacity = new Uint16Array(count);
  const i24 = (o) => ((raw[o] | (raw[o + 1] << 8) | (raw[o + 2] << 16)) << 8 >> 8) * scale;
  for (let i = 0, o = 16; i < count * 3; i++, o += 3) positions[i] = i24(o);
  const alphas = 16 + count * 9, colours = alphas + count;
  for (let i = 0; i < count; i++) opacity[i] = raw[alphas + i] * 257;
  // a colour byte holds the degree 0 coefficient, × 0.15 + 0.5
  for (let i = 0; i < count * 3; i++) rgb[i] = Math.round(clamp01(0.5 + SH_C0 * (raw[colours + i] / 255 - 0.5) / 0.15) * 65535);
  return { count, positions, rgb, opacity };
}

function plainCentres(glb, prim) {
  const at = prim.attributes ?? {}, read = (name) => readAccessor(glb, at[name]);
  const pos = read('POSITION'); if (!pos) return null;
  const n = pos.count, rgb = new Uint16Array(n * 3), opacity = new Uint16Array(n).fill(65535);
  const dc = read('KHR_gaussian_splatting:SH_DEGREE_0_COEF_0'), col = dc ? null : read('COLOR_0'), alpha = read('KHR_gaussian_splatting:OPACITY');
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) rgb[i*3+k] = dc ? Math.round(clamp01(0.5 + SH_C0 * dc.data[i*3+k]) * 65535) : col ? lasColor(col.data[i*col.width+k]) : 0;
    if (alpha) opacity[i] = Math.round(clamp01(alpha.data[i]) * 65535);
    else if (col?.width === 4) opacity[i] = Math.round(clamp01(col.data[i*4+3]) * 65535);
  }
  return { count: n, positions: pos.data, rgb, opacity };
}

/**
 * Every splat primitive of a tile: its centres in the glTF's own frame (Y up) once `matrix` is applied.
 * @param {Uint8Array|ArrayBuffer} glbBytes
 * @returns {Promise<{matrix:number[], count:number, positions:Float64Array, rgb:Uint16Array, opacity:Uint16Array}[]|null>}
 *          null when the tile holds no splats; colour and opacity are 0..65535
 */
export async function splatCentres(glbBytes) {
  const glb = splitGlb(glbBytes); if (!glb) return null;
  const { json, bin } = glb, isSplat = (p) => !!(p.extensions?.KHR_gaussian_splatting || spzExtension(p));
  if (!json.meshes?.some((m) => m.primitives?.some(isSplat))) return null;
  const out = [];
  const visit = async (index, parent) => {
    const node = json.nodes?.[index]; if (!node) return;
    const matrix = mul(parent, nodeMatrix(node));
    for (const prim of json.meshes[node.mesh]?.primitives ?? []) {
      if (!isSplat(prim)) continue;
      const spz = spzExtension(prim), bv = spz && json.bufferViews?.[spz.bufferView];
      const got = bv ? await spzCentres(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)) : plainCentres(glb, prim);
      if (got) out.push({ matrix, ...got });
    }
    for (const child of node.children ?? []) await visit(child, matrix);
  };
  const children = new Set((json.nodes ?? []).flatMap((n) => n.children ?? []));
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? (json.nodes ?? []).map((_, i) => i).filter((i) => !children.has(i));
  for (const r of roots) await visit(r, IDENT);
  return out;
}
