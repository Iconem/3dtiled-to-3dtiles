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
import { prune, weld } from '@gltf-transform/functions';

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
  await doc.transform(weld(), prune());
  return Buffer.from(await io.writeBinary(doc));
}
