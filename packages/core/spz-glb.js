/**
 * @3dtiled/core — SPZ v2 encoder + KHR_gaussian_splatting_compression_spz_2 GLB writer.
 *
 * Canonical, deduplicated copy (was copied into rad/sog/lcc). Byte-identical to SparkJS's
 * SpzWriter; SPZ **v2** (3-byte "first-three" rotations — what the _spz_2 extension is locked to).
 *
 * Parallelism: `buildSpzBuffer` is **async** and uses `zlib.gzip` (libuv threadpool, off the main
 * thread) instead of `gzipSync`, so many tiles gzipped via `parallelMap` run concurrently.
 *
 * Inputs are renderer-ready linear values: positions xyz, alphas[0,1], rgb[0,1], scales (linear),
 * rotations (unit quaternion xyzw). Pass null for missing channels.
 */
import { generator } from './generator.js';
import zlib from 'zlib';
import { promisify } from 'util';
import { isMainThread } from 'node:worker_threads';
import { buildPointsGlb } from './points-glb.js';

// On the main thread gzip goes to libuv's pool so many tiles compress at once. A tile worker is a thread of its own,
// and the pool (4 threads, shared by the whole process) would only queue its tiles behind every other worker's: it
// compresses in place. Same bytes.
const gzip = isMainThread ? promisify(zlib.gzip) : async (buf) => zlib.gzipSync(buf);

const SPZ_MAGIC = 0x5053474E, SPZ_VERSION = 2, SH_C0 = 0.28209479177387814;
const SPZ_FRAC_BITS = 12, SPZ_FRACTION = 1 << SPZ_FRAC_BITS;

const clamp255 = v => Math.max(0, Math.min(255, Math.round(v)));
function writeInt24LE(buf, o, v) { const u = v & 0xFFFFFF; buf[o]=u&0xFF; buf[o+1]=(u>>8)&0xFF; buf[o+2]=(u>>16)&0xFF; }
const scaleRgb = r => clamp255(((r - 0.5) / (SH_C0 / 0.15) + 0.5) * 255);
const encodeScaleVal = s => s <= 0 ? 0 : clamp255((Math.log(s) + 10.0) * 16.0);
function encodeQuat(buf, o, qx, qy, qz, qw) {
  const len = Math.sqrt(qx*qx+qy*qy+qz*qz+qw*qw) || 1;
  let x=qx/len, y=qy/len, z=qz/len; if (qw < 0) { x=-x; y=-y; z=-z; }
  buf[o]=clamp255(x*127.5+127.5); buf[o+1]=clamp255(y*127.5+127.5); buf[o+2]=clamp255(z*127.5+127.5);
}

/** Values per splat of each spherical-harmonic band (3, 5 and 7 coefficients, RGB each), and of degrees 0..3 together. */
export const SH_BAND_VALUES = [9, 15, 21];
export const SH_VALUES = [0, 9, 24, 45];

/** The `sh` option as given (a query value, a CLI flag, a number) → a degree 0..3; anything else is 0. */
export const shParam = (v) => Math.max(0, Math.min(3, Math.floor(Number(v)) || 0));

/**
 * The degree a set of bands can be written at: the highest of `want` and of the bands present without a gap.
 * @param {{sh1?:Float32Array|null, sh2?:Float32Array|null, sh3?:Float32Array|null}|null|undefined} sh
 * @param {number} [want=3]
 */
export function shDegreeOf(sh, want = 3) {
  if (!sh) return 0;
  let d = 0;
  for (const band of [sh.sh1, sh.sh2, sh.sh3]) { if (!band || !band.length) break; d++; }
  return Math.max(0, Math.min(d, want | 0));
}

// SPZ's rounding of a coefficient: a byte around 128, kept on 5 bits for degree 1 and 4 bits above (the format's own
// choice; Spark's and Niantic's writers do the same).
function quantizeSh(v, bits) {
  const bucket = 1 << (8 - bits);
  const q = Math.floor((Math.round(v * 128) + 128 + bucket / 2) / bucket) * bucket;
  return q < 0 ? 0 : q > 255 ? 255 : q;
}

/**
 * Build the gzip-compressed SPZ v2 payload: 19 bytes per splat, plus 9, 24 or 45 for spherical harmonics of degree
 * 1, 2 or 3. Async (parallel-friendly gzip).
 * @param {{sh1?:Float32Array|null, sh2?:Float32Array|null, sh3?:Float32Array|null}|null} [sh] the bands, each per
 *   splat and per coefficient with RGB together (9, 15 and 21 values a splat): the order SPZ stores. Written up to
 *   the highest band present without a gap; none, and the payload is the degree-0 one, byte for byte.
 */
export async function buildSpzBuffer(positions, alphas, rgb, scales, rotations, count, sh = null) {
  const degree = shDegreeOf(sh);
  const raw = Buffer.alloc(16 + count * (19 + SH_VALUES[degree]));
  raw.writeUInt32LE(SPZ_MAGIC, 0); raw.writeUInt32LE(SPZ_VERSION, 4); raw.writeUInt32LE(count, 8);
  raw.writeUInt8(degree, 12); raw.writeUInt8(SPZ_FRAC_BITS, 13); raw.writeUInt8(0, 14); raw.writeUInt8(0, 15);
  // The loops below write each column on its own, with the rounding and clamping of clamp255, writeInt24LE, scaleRgb,
  // encodeScaleVal, encodeQuat and quantizeSh above written out in place: the same bytes, without a function call
  // and a Math.max/Math.min pair per value (a tile is 19 to 64 values a splat).
  if (degree) {
    const per = SH_VALUES[degree], bands = [sh.sh1, sh.sh2, sh.sh3], base = 16 + count * 19;
    for (let b = 0, at = 0; b < degree; at += SH_BAND_VALUES[b], b++) {
      // quantizeSh: a byte around 128 rounded to its bucket (8 values wide for degree 1, 16 above), by shifts; the
      // value is bounded first so that the shift stays within 32 bits (anything past the bounds is 0 or 255 either way)
      const n = SH_BAND_VALUES[b], band = bands[b], shift = b === 0 ? 3 : 4, half = 1 << (shift - 1);
      for (let i = 0, s = 0, o = base + at; i < count; i++, o += per) {
        for (let k = 0; k < n; k++, s++) {
          let q = Math.round(band[s] * 128) + 128;
          q = q < -1024 ? -1024 : q > 1024 ? 1024 : q;
          q = ((q + half) >> shift) << shift;
          raw[o + k] = q < 0 ? 0 : q > 255 ? 255 : q;
        }
      }
    }
  }
  const posB=16, aB=16+count*9, gB=16+count*10, sB=16+count*13, rB=16+count*16, MAX=8388607;
  for (let i = 0, n = count * 3, o = posB; i < n; i++, o += 3) {
    let v = Math.round(positions[i] * SPZ_FRACTION);
    v = (v > MAX ? MAX : v < -MAX ? -MAX : v) & 0xFFFFFF;   // NaN: 0, as before
    raw[o] = v & 0xFF; raw[o + 1] = (v >> 8) & 0xFF; raw[o + 2] = v >> 16;
  }
  if (alphas) for (let i = 0; i < count; i++) { const v = alphas[i] * 255; raw[aB + i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
  else raw.fill(255, aB, aB + count);
  if (rgb) {
    const k = SH_C0 / 0.15;
    for (let i = 0, n = count * 3; i < n; i++) { const v = ((rgb[i] - 0.5) / k + 0.5) * 255; raw[gB + i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
  } else raw.fill(scaleRgb(0.5), gB, gB + count * 3);
  if (scales) {
    for (let i = 0, n = count * 3; i < n; i++) {
      const s = scales[i];
      if (s <= 0) raw[sB + i] = 0;
      else { const v = (Math.log(s) + 10.0) * 16.0; raw[sB + i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
    }
  } else raw.fill(encodeScaleVal(0.01), sB, sB + count * 3);
  if (rotations) {
    for (let i = 0, q = 0, o = rB; i < count; i++, q += 4, o += 3) {
      const qx = rotations[q], qy = rotations[q + 1], qz = rotations[q + 2], qw = rotations[q + 3];
      const len = Math.sqrt(qx*qx+qy*qy+qz*qz+qw*qw) || 1;
      let x = qx / len, y = qy / len, z = qz / len; if (qw < 0) { x = -x; y = -y; z = -z; }
      x = x * 127.5 + 127.5; y = y * 127.5 + 127.5; z = z * 127.5 + 127.5;
      raw[o] = x < 0 ? 0 : x > 255 ? 255 : Math.round(x); raw[o + 1] = y < 0 ? 0 : y > 255 ? 255 : Math.round(y); raw[o + 2] = z < 0 ? 0 : z > 255 ? 255 : Math.round(z);
    }
  } else for (let i = 0, o = rB; i < count; i++, o += 3) encodeQuat(raw, o, 0, 0, 0, 1);
  return gzip(raw);
}

export function computeBounds(positions, count) {
  let a=Infinity,b=Infinity,c=Infinity,d=-Infinity,e=-Infinity,f=-Infinity;
  for (let i=0;i<count;i++){const x=positions[i*3],y=positions[i*3+1],z=positions[i*3+2];if(!isFinite(x))continue;if(x<a)a=x;if(x>d)d=x;if(y<b)b=y;if(y>e)e=y;if(z<c)c=z;if(z>f)f=z;}
  if(!isFinite(a)||!isFinite(d)) return {minX:0,minY:0,minZ:0,maxX:0,maxY:0,maxZ:0,cx:0,cy:0,cz:0,hx:0.001,hy:0.001,hz:0.001};
  return {minX:a,minY:b,minZ:c,maxX:d,maxY:e,maxZ:f,cx:(a+d)/2,cy:(b+e)/2,cz:(c+f)/2,hx:Math.max((d-a)/2,0.001),hy:Math.max((e-b)/2,0.001),hz:Math.max((f-c)/2,0.001)};
}

/**
 * Emit one splat tile's GLB — either the KHR_gaussian_splatting SPZ-v2 GLB (default) or, when
 * `centroidsOnly` is set, a plain glTF **POINTS** GLB of the splat centroids (POSITION + COLOR_0,
 * dropping scale/rotation/opacity-as-gaussian). Positions are stored verbatim (no swizzle) so the
 * centroid tile occupies the exact same frame as the SPZ tile — the converter's existing box
 * transform applies unchanged. Lets point-cloud-only 3D Tiles renderers display splat scenes.
 *
 * @param {{positions:Float32Array, alphas:?Float32Array, rgb:?Float32Array, scales:?Float32Array, rotations:?Float32Array,
 *          sh?:{sh1?:Float32Array|null, sh2?:Float32Array|null, sh3?:Float32Array|null}|null}} arrays
 *        `sh`: spherical-harmonic bands (see buildSpzBuffer); ignored by `centroidsOnly`
 * @param {number} count
 * @param {object} bounds  result of computeBounds(positions, count)
 * @param {boolean} [centroidsOnly=false]
 * @returns {Promise<Uint8Array|Buffer>} GLB bytes
 */
export async function buildSplatTileGlb(arrays, count, bounds, centroidsOnly = false) {
  const { positions, alphas, rgb, scales, rotations, sh = null } = arrays;
  if (centroidsOnly) {
    const colors = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      colors[i*4]   = rgb ? rgb[i*3]   : 1;
      colors[i*4+1] = rgb ? rgb[i*3+1] : 1;
      colors[i*4+2] = rgb ? rgb[i*3+2] : 1;
      colors[i*4+3] = alphas ? alphas[i] : 1;
    }
    return buildPointsGlb(positions, colors, count, { swizzle: false, srgb: false });   // inputs are already linear
  }
  return buildSpzGlb(await buildSpzBuffer(positions, alphas, rgb, scales, rotations, count, sh), count, bounds, shDegreeOf(sh));
}

/**
 * Assemble a KHR_gaussian_splatting_compression_spz_2 GLB from a gzipped SPZ payload.
 * @param {number} [shDegree=0] the payload's spherical-harmonic degree: its coefficients are declared as the
 *   extension's `SH_DEGREE_l_COEF_n` attributes (accessors without data, like the others: the SPZ holds it)
 */
export function buildSpzGlb(spzBuf, count, bounds, shDegree = 0) {
  const shAttrs = {}, shAccessors = [];
  for (let l = 1; l <= shDegree; l++) for (let n = 0; n < 2 * l + 1; n++) {
    shAttrs[`KHR_gaussian_splatting:SH_DEGREE_${l}_COEF_${n}`] = 4 + shAccessors.length;
    shAccessors.push({ componentType: 5126, count, type: 'VEC3' });
  }
  const gltf = {
    asset:{version:'2.0',generator:generator('splats')},
    extensionsUsed:['KHR_materials_unlit','KHR_gaussian_splatting','KHR_gaussian_splatting_compression_spz_2'],
    extensionsRequired:['KHR_gaussian_splatting','KHR_gaussian_splatting_compression_spz_2'],
    buffers:[{byteLength:spzBuf.byteLength}], bufferViews:[{buffer:0,byteOffset:0,byteLength:spzBuf.byteLength}],
    accessors:[{componentType:5126,count,type:'VEC3',min:[bounds.minX,bounds.minY,bounds.minZ],max:[bounds.maxX,bounds.maxY,bounds.maxZ]},
      {componentType:5121,normalized:true,count,type:'VEC4'},{componentType:5126,count,type:'VEC3'},{componentType:5126,count,type:'VEC4'},...shAccessors],
    materials:[{extensions:{KHR_materials_unlit:{}}}],
    meshes:[{primitives:[{attributes:{POSITION:0,COLOR_0:1,'KHR_gaussian_splatting:SCALE':2,'KHR_gaussian_splatting:ROTATION':3,...shAttrs},material:0,mode:0,
      extensions:{KHR_gaussian_splatting:{extensions:{KHR_gaussian_splatting_compression_spz_2:{bufferView:0}}}}}]}],
    nodes:[{mesh:0}], scenes:[{nodes:[0]}], scene:0,
  };
  // Both chunks are written into the GLB at once (the JSON is ASCII: one byte a character); each was padded into a
  // buffer of its own first, then copied. Zeroed by alloc, so only the JSON's padding, spaces, is filled.
  const j=JSON.stringify(gltf); const jLen=j.length+(4-(j.length%4))%4, bLen=spzBuf.byteLength+(4-(spzBuf.byteLength%4))%4;
  const total=12+8+jLen+8+bLen; const glb=Buffer.alloc(total); let o=0;
  glb.writeUInt32LE(0x46546C67,o);o+=4; glb.writeUInt32LE(2,o);o+=4; glb.writeUInt32LE(total,o);o+=4;
  glb.writeUInt32LE(jLen,o);o+=4; glb.writeUInt32LE(0x4E4F534A,o);o+=4; glb.latin1Write(j,o); glb.fill(0x20,o+j.length,o+jLen);o+=jLen;
  glb.writeUInt32LE(bLen,o);o+=4; glb.writeUInt32LE(0x004E4942,o);o+=4; glb.set(spzBuf,o);
  return glb;
}
