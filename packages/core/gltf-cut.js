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
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { PNG } from 'pngjs';

let _io = null;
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

export async function cutGlb(glb, m, drop) {
  const bytes = glb instanceof Uint8Array ? glb : new Uint8Array(glb);
  const doc = await (await io()).readBinary(bytes);
  if (doc.getRoot().listMeshes().some((mesh) => doc.getRoot().listNodes().filter((n) => n.getMesh() === mesh).length > 1))
    throw new Error('a mesh used by two nodes: not handled yet');
  let kept = 0, dropped = 0;
  for (const { mesh, prim, m: pm } of trianglePrims(doc, m)) {
    const p = placedPositions(prim, pm);
    if (!p) continue;
    const idx = indexOf(prim, p.length / 3), keep = [];
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      if (drop((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3)) dropped++;
      else { keep.push(idx[t], idx[t + 1], idx[t + 2]); kept++; }
    }
    if (keep.length === idx.length - (idx.length % 3) && prim.getIndices()) continue;
    if (!keep.length) { mesh.removePrimitive(prim); prim.dispose(); continue; }
    const arr = p.length / 3 > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep);
    const buffer = prim.getIndices()?.getBuffer() ?? prim.getAttribute('POSITION').getBuffer() ?? doc.getRoot().listBuffers()[0];
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(arr).setBuffer(buffer));
  }
  if (!dropped) return { glb: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), kept, dropped };
  if (!kept) return { glb: null, kept, dropped };
  for (const node of doc.getRoot().listNodes()) if (node.getMesh() && !node.getMesh().listPrimitives().length) node.setMesh(null);
  await doc.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH], keepAttributes: true }));
  const out = await (await io()).writeBinary(doc);
  return { glb: Buffer.from(out.buffer, out.byteOffset, out.byteLength), kept, dropped };
}

/** A grey or RGBA picture as PNG bytes, for looking at a mask. */
export function pngOf(width, height, rgba) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  return PNG.sync.write(png);
}
