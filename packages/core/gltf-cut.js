/**
 * gltf-cut.js — read the triangles of a GLB, and drop the ones a test says to drop.
 *
 *   await eachTriangle(glb, m, (a, b, c) => …)          a, b, c: [x, y, z] after the node's matrix, then `m`
 *   const r = await cutGlb(glb, m, (x, y, z) => bool)   true drops the triangle whose centre is (x, y, z)
 *     r.glb: the new GLB (the input itself when nothing was dropped, null when nothing is left); r.kept, r.dropped
 *
 * `m` is a column-major 4×4 matrix: whatever leads from the glTF scene to the frame the test works in (the tile's
 * transforms, Y up to Z up, a move to east-north-up). Draco and meshopt are read, and written again the same way.
 * Vertices are kept as they are: only the triangles go, so textures, normals and batch ids stay valid.
 */
import { generator } from './generator.js';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { PNG } from 'pngjs';

let _io = null;
/** One reader and writer for the process: Draco and meshopt, both ways. */
export async function gltfIO() { return io(); }
async function io() {
  if (_io) return _io;
  await MeshoptDecoder.ready; await MeshoptEncoder.ready;
  _io = new NodeIO().setLogger(new Logger(Logger.Verbosity.WARN)).registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
  return _io;
}

/** a × b, column-major. */
export function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

const SCALE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/** Positions of a primitive, moved by `m`, as one Float64Array of x, y, z. */
function placedPositions(prim, m) {
  const acc = prim.getAttribute('POSITION');
  if (!acc) return null;
  const src = acc.getArray(), n = acc.getCount(), out = new Float64Array(n * 3);
  const k = acc.getNormalized() ? 1 / SCALE[acc.getComponentType()] : 1, signed = acc.getNormalized() && (acc.getComponentType() === 5120 || acc.getComponentType() === 5122);
  for (let i = 0; i < n; i++) {
    let x = src[i * 3] * k, y = src[i * 3 + 1] * k, z = src[i * 3 + 2] * k;
    if (signed) { x = Math.max(x, -1); y = Math.max(y, -1); z = Math.max(z, -1); }
    out[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  return out;
}

/** Every triangle primitive of the scene, with the matrix that places it. A mesh used twice is seen twice. */
function trianglePrims(doc, m) {
  const out = [], root = doc.getRoot(), scene = root.getDefaultScene() ?? root.listScenes()[0];
  const visit = (node) => { const mesh = node.getMesh(); if (mesh) for (const p of mesh.listPrimitives()) if (p.getMode() === 4) out.push({ node, mesh, prim: p, m: mul(m, node.getWorldMatrix()) }); node.listChildren().forEach(visit); };
  scene?.listChildren().forEach(visit);
  return out;
}

const indexOf = (prim, n) => prim.getIndices()?.getArray() ?? Uint32Array.from({ length: n }, (_, i) => i);

export async function eachTriangle(glb, m, fn) {
  const doc = await (await io()).readBinary(glb instanceof Uint8Array ? glb : new Uint8Array(glb));
  let count = 0;
  for (const { prim, m: pm } of trianglePrims(doc, m)) {
    const p = placedPositions(prim, pm);
    if (!p) continue;
    const idx = indexOf(prim, p.length / 3);
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      fn([p[a], p[a + 1], p[a + 2]], [p[b], p[b + 1], p[b + 2]], [p[c], p[c + 1], p[c + 2]]);
      count++;
    }
  }
  return count;
}

/** The inverse of the 3 × 3 part of a column-major 4 × 4 matrix, applied to a direction. */
function directionBack(m, [x, y, z]) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (!det) return [0, 0, 0];
  const inv = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
  return [inv[0] * x + inv[1] * y + inv[2] * z, inv[3] * x + inv[4] * y + inv[5] * z, inv[6] * x + inv[7] * y + inv[8] * z];
}

const INT_RANGE = { 5120: [-128, 127], 5121: [0, 255], 5122: [-32768, 32767], 5123: [0, 65535], 5125: [0, 4294967295] };

/**
 * Drop the triangles whose centre `drop(x, y, z)` says to drop, in the frame `m` leads to.
 * `o.split` (metres): a triangle that the edge of the cut crosses is split in four, again and again, until its sides are
 *   about that long, so that the edge follows the cut rather than whole large triangles. New vertices take the average
 *   of every attribute (texture coordinates, normals, colours, batch ids).
 * `o.skirt` (metres): a strip hangs down from every edge the cut opened, to hide thin cracks against the model that
 *   fills the hole. Down is -z in the frame.
 */
export async function cutGlb(glb, m, drop, { split = 0, skirt = 0 } = {}) {
  const bytes = glb instanceof Uint8Array ? glb : new Uint8Array(glb);
  const doc = await (await io()).readBinary(bytes);
  if (doc.getRoot().listMeshes().some((mesh) => doc.getRoot().listNodes().filter((n) => n.getMesh() === mesh).length > 1))
    throw new Error('a mesh used by two nodes: not handled yet');
  let kept = 0, dropped = 0, splitCount = 0, skirtEdges = 0;
  for (const { mesh, prim, m: pm } of trianglePrims(doc, m)) {
    const p = placedPositions(prim, pm);
    if (!p) continue;
    const n0 = p.length / 3, idx = indexOf(prim, n0);
    const world = Array.from(p);                                   // grows with the new vertices
    const recipe = [];                                             // new vertex k = n0 + i: ['mid', a, b] or ['down', a]
    const flag = new Uint8Array(n0).fill(2);                       // 2 unknown, 0 kept, 1 dropped
    const vFlag = [];
    const test = (v) => {
      if (v < n0) { if (flag[v] === 2) flag[v] = drop(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]) ? 1 : 0; return flag[v]; }
      const k = v - n0;
      if (vFlag[k] == null) vFlag[k] = drop(world[v * 3], world[v * 3 + 1], world[v * 3 + 2]) ? 1 : 0;
      return vFlag[k];
    };
    const mids = new Map();
    const mid = (a, b) => {
      const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      let v = mids.get(key);
      if (v == null) {
        v = world.length / 3;
        world.push((world[a * 3] + world[b * 3]) / 2, (world[a * 3 + 1] + world[b * 3 + 1]) / 2, (world[a * 3 + 2] + world[b * 3 + 2]) / 2);
        recipe.push(['mid', a, b]); mids.set(key, v);
      }
      return v;
    };
    const flat = (a, b) => Math.hypot(world[a * 3] - world[b * 3], world[a * 3 + 1] - world[b * 3 + 1]);
    const out = [], outDrop = [];
    const usable = split > 0 && !prim.listTargets().length;
    const place = (a, b, c, depth) => {
      const cx = (world[a * 3] + world[b * 3] + world[c * 3]) / 3, cy = (world[a * 3 + 1] + world[b * 3 + 1] + world[c * 3 + 1]) / 3, cz = (world[a * 3 + 2] + world[b * 3 + 2] + world[c * 3 + 2]) / 3;
      const centre = drop(cx, cy, cz) ? 1 : 0;
      if (usable && depth < 12 && !(test(a) === centre && test(b) === centre && test(c) === centre) && Math.max(flat(a, b), flat(b, c), flat(c, a)) > split) {
        const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
        if (!depth) splitCount++;
        place(a, ab, ca, depth + 1); place(ab, b, bc, depth + 1); place(ca, bc, c, depth + 1); place(ab, bc, ca, depth + 1);
        return;
      }
      out.push(a, b, c); outDrop.push(centre);
    };
    for (let t = 0; t + 2 < idx.length; t += 3) place(idx[t], idx[t + 1], idx[t + 2], 0);
    const nDrop = outDrop.reduce((s, v) => s + v, 0);
    dropped += nDrop; kept += outDrop.length - nDrop;
    if (!nDrop) continue;                                      // splits that dropped nothing are not kept

    // the edges the cut opened: shared by a kept triangle and a dropped one
    const keep = [];
    for (let t = 0; t < outDrop.length; t++) if (!outDrop[t]) keep.push(out[t * 3], out[t * 3 + 1], out[t * 3 + 2]);
    if (skirt > 0 && keep.length && !prim.listTargets().length) {
      const edges = new Map(), K = 4294967296;
      for (let t = 0; t < outDrop.length; t++) for (let e = 0; e < 3; e++) {
        const a = out[t * 3 + e], b = out[t * 3 + (e + 1) % 3], key = a < b ? a * K + b : b * K + a;
        const rec = edges.get(key) ?? { kept: null, dropped: false };
        if (outDrop[t]) rec.dropped = true; else rec.kept = [a, b];
        edges.set(key, rec);
      }
      const downs = new Map();
      const down = (a) => { let v = downs.get(a); if (v == null) { v = world.length / 3; world.push(world[a * 3], world[a * 3 + 1], world[a * 3 + 2] - skirt); recipe.push(['down', a]); downs.set(a, v); } return v; };
      for (const { kept: e, dropped: d } of edges.values()) if (e && d) {
        const [a, b] = e, a2 = down(a), b2 = down(b);
        keep.push(a, b, b2, a, b2, a2, a, b2, b, a, a2, b2);         // both sides: the material may not be double-sided
        skirtEdges++;
      }
    }
    if (!keep.length) { mesh.removePrimitive(prim); prim.dispose(); continue; }

    if (recipe.length) {
      const offset = directionBack(pm, [0, 0, -skirt]);
      for (const sem of prim.listSemantics()) {
        const acc = prim.getAttribute(sem), src = acc.getArray(), w = acc.getElementSize(), ct = acc.getComponentType();
        const arr = new src.constructor((n0 + recipe.length) * w);
        arr.set(src.subarray(0, n0 * w));
        const range = INT_RANGE[ct], isInt = !!range, scale = acc.getNormalized() ? SCALE[ct] : 1;
        const fix = (v) => (isInt ? Math.min(range[1], Math.max(range[0], Math.round(v))) : v);
        recipe.forEach(([kind, a, b], i) => {
          const at = (n0 + i) * w;
          for (let c = 0; c < w; c++) {
            let v = kind === 'mid' ? (arr[a * w + c] + arr[b * w + c]) / 2 : arr[a * w + c];
            if (kind === 'down' && sem === 'POSITION') v += offset[c] * scale;
            arr[at + c] = fix(v);
          }
        });
        prim.setAttribute(sem, doc.createAccessor().setType(acc.getType()).setArray(arr).setNormalized(acc.getNormalized()).setBuffer(acc.getBuffer()));
      }
    }
    const total = n0 + recipe.length;
    const arr = total > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep);
    const buffer = prim.getIndices()?.getBuffer() ?? prim.getAttribute('POSITION').getBuffer() ?? doc.getRoot().listBuffers()[0];
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(arr).setBuffer(buffer));
  }
  if (!dropped) return { glb: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), kept, dropped, split: 0, skirt: 0 };
  if (!kept) return { glb: null, kept, dropped, split: splitCount, skirt: 0 };
  for (const node of doc.getRoot().listNodes()) if (node.getMesh() && !node.getMesh().listPrimitives().length) node.setMesh(null);
  await doc.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH], keepAttributes: true }));
  const bin = await (await io()).writeBinary(doc);
  return { glb: Buffer.from(bin.buffer, bin.byteOffset, bin.byteLength), kept, dropped, split: splitCount, skirt: skirtEdges };
}

/** A GLB with a scene and nothing in it: what an implicit tile left empty holds, as its file must stay. */
export async function emptyGlb() {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: generator('cut') }, scene: 0, scenes: [{ nodes: [] }] }).padEnd(84));
  const pad = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + pad.length, 8); head.writeUInt32LE(pad.length, 12); head.write('JSON', 16);
  return Buffer.concat([head, pad]);
}

/** A grey or RGBA picture as PNG bytes, for looking at a mask. */
export function pngOf(width, height, rgba) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  return PNG.sync.write(png);
}
