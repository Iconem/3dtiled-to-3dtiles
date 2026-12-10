/**
 * gltf-lean.js — a mesh tile without what a client that shades faces itself does not read: `lean=1` on /stream.
 *
 * Normals and tangents go, and the texture coordinates of a primitive whose material has no texture (I3S building
 * layers carry both: NYC's are a third normals and a fifth unused coordinates). Without them, a vertex is only a
 * place and a colour, so faces that meet share it (weld): a tile of NYC buildings goes from 403 000 vertices to
 * 77 000. Feature ids and metadata stay. Points, lines and a tile compressed already (Draco, meshopt) come back as
 * they are, and so does a tile that would not change.
 *
 * Without normals, CesiumJS draws a tile unlit, 3DTilesRendererJS shades each face flat, and Blender's add-on marks
 * the sharp edges itself, as for the lean buildings (/buildings?lean=1).
 */
import { Logger, NodeIO, VertexLayout } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, getPrimitiveVertexCount, prune, VertexCountMethod, weldPrimitive } from '@gltf-transform/functions';

// SEPARATE: one buffer view per attribute, written as a whole (patches/), not vertex by vertex: 6-9 ms less per 300k-vertex tile.
const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions(ALL_EXTENSIONS).setLogger(new Logger(Logger.Verbosity.WARN));
const COMPRESSED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression'];
const TEXTURES = ['getBaseColorTexture', 'getNormalTexture', 'getOcclusionTexture', 'getEmissiveTexture', 'getMetallicRoughnessTexture'];

/** The lean tile, or `glb` itself when there is nothing to drop. */
export async function leanGlb(glb) {
  const doc = await io.readBinary(glb instanceof Uint8Array ? glb : new Uint8Array(glb));
  const root = doc.getRoot();
  if (root.listExtensionsUsed().some((e) => COMPRESSED.includes(e.extensionName))) return glb;
  let changed = false;
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    if (p.getMode() !== 4) continue;                      // TRIANGLES only
    const textured = TEXTURES.some((t) => p.getMaterial()?.[t]?.());
    for (const s of p.listSemantics()) {
      if (s === 'NORMAL' || s === 'TANGENT' || (!textured && s.startsWith('TEXCOORD_'))) { p.setAttribute(s, null); changed = true; }
    }
  }
  if (!changed) return glb;
  for (const mesh of root.listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      if (!weldWords(p)) weldPrimitive(p);
      if (getPrimitiveVertexCount(p, VertexCountMethod.RENDER) === 0) p.dispose();
    }
    if (mesh.listPrimitives().length === 0) mesh.dispose();
  }
  await doc.transform(prune());
  return Buffer.from(await io.writeBinary(doc));
}

/**
 * glTF-Transform's weld, done on 4-byte words: the same hash table and the same first-come order (so the same vertices
 * and indices, byte for byte), but each vertex hashed and compared a word at a time straight from the attribute
 * arrays, where the library copies and compares it byte by byte. About 2.5 times faster (300 000 vertices: 32 -> 13 ms).
 * Only when every attribute is a whole number of words (floats, a VEC4 of bytes, a VEC2 of shorts) and there are no
 * morph targets; `false` otherwise, and the library's weld runs.
 */
function weldWords(prim) {
  if (prim.getMode() === 0 || prim.listTargets().length) return false;
  const attrs = [];
  for (const a of prim.listAttributes()) {
    const arr = a.getArray(), bytes = a.getElementSize() * a.getComponentSize();
    if (!arr || bytes % 4 || arr.byteOffset % 4 || arr.byteLength !== a.getCount() * bytes) return false;
    attrs.push({ u32: new Uint32Array(arr.buffer, arr.byteOffset, arr.byteLength / 4), w: bytes / 4 });
  }
  const n = prim.getAttribute('POSITION')?.getCount() ?? 0;
  if (!n) return false;
  const idx = prim.getIndices()?.getArray(), count = idx ? idx.length : n;
  const EMPTY = 0xffffffff, size = 2 ** Math.ceil(Math.log2(n + n / 4)), mask = size - 1;
  const table = new Uint32Array(size).fill(EMPTY), remap = new Uint32Array(n).fill(EMPTY);
  const hash = (v) => {
    let h = 0;
    for (const { u32, w } of attrs) for (let j = 0, o = v * w; j < w; j++) {
      let k = Math.imul(u32[o + j], 0x5bd1e995); k = (k ^ (k >>> 24)) >>> 0; k = Math.imul(k, 0x5bd1e995);
      h = (Math.imul(h, 0x5bd1e995) ^ k) >>> 0;
    }
    return h;
  };
  const same = (a, b) => { for (const { u32, w } of attrs) for (let j = 0, oa = a * w, ob = b * w; j < w; j++) if (u32[oa + j] !== u32[ob + j]) return false; return true; };
  let out = 0;
  for (let i = 0; i < count; i++) {
    const v = idx ? idx[i] : i;
    if (remap[v] !== EMPTY) continue;
    for (let s = hash(v) & mask, probe = 0; ; s = (s + ++probe) & mask) {
      const t = table[s];
      if (t === EMPTY) { table[s] = v; remap[v] = out++; break; }
      if (same(t, v)) { remap[v] = remap[t]; break; }
    }
  }
  compactPrimitive(prim, remap, out);
  return true;
}
