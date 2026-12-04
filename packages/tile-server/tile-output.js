/**
 * tile-output.js — what shapes the tiles a stream sends, whatever they are read from: `transform` (glTF-Transform's
 * compression, or decoding) and `lean` (mesh tiles without what a client shading faces itself reads). Used by /stream,
 * by packages (3dtiles-self-contained.js) and by Convert once (convert-live.js).
 */
import { compressTile, decompressTile, leanGlb } from '../core/index.js';

// Per-tile glTF-Transform op applied to every streamed tile GLB, the streaming counterpart of the
// /gltf proxy (which only reaches *explicit* tilesets). Because /stream builds each tile GLB itself,
// this also covers the implicit COPC/Potree octrees that /gltf cannot URL-rewrite.
//   transform=meshopt    → EXT_meshopt_compression (works on POINTS — shrinks point tiles to ~37%)
//   transform=draco      → KHR_draco_mesh_compression (mesh tiles only; no-op on point clouds)
//   transform=ktx        → KHR_texture_basisu (KTX2 ETC1S) textures, in-process WASM (mesh tiles w/ textures)
//   transform=ktx-uastc  → KTX2 UASTC (higher quality / larger)
//   transform=decompress → decode draco+meshopt+KTX2 (for consumers like blosm that can't read them)
// &tex=jpg|webp|png|ktx2 chooses the KTX2 decode output (decompress only; ktx2 keeps the textures and decodes the
// geometry alone). A tile with nothing to decode passes through; with TILED_WORKERS transforms run on a tile worker.
const TEX = new Set(['jpg', 'png', 'webp', 'ktx2']);
export async function applyTransform(glb, transform, tex) {
  if (!glb || !transform) return glb;
  try {
    if (transform === 'decompress') return await decompressTile(glb, { texFormat: TEX.has(tex) ? tex : 'jpg' });
    if (transform === 'meshopt' || transform === 'draco') return await compressTile(glb, { [transform]: true });
    if (transform === 'ktx') return await compressTile(glb, { ktx: true });
    if (transform === 'ktx-uastc') return await compressTile(glb, { ktx: true, uastc: true });
  } catch (e) { console.warn(`[stream] transform=${transform} failed:`, e.message); }
  return glb;
}
/** `lean=1`: see outputQuery. A tile it cannot read is sent as it is. */
export async function leanTile(glb) {
  try { return await leanGlb(glb); } catch (e) { console.warn('[stream] lean=1 failed:', e.message); return glb; }
}
export const TRANSFORMS = new Set(['meshopt', 'draco', 'ktx', 'ktx-uastc', 'decompress']);

/**
 * What shapes the tiles sent rather than what is read, as a query to carry on: `transform` (and its `tex`), and `lean`
 * (mesh tiles without normals, nor texture coordinates where there is no texture, their vertices welded: core/gltf-lean.js).
 */
export function outputQuery(sp) {
  const transform = TRANSFORMS.has(sp.get('transform')) ? sp.get('transform') : null, tex = sp.get('tex');
  return (transform ? `&transform=${transform}` + (transform === 'decompress' && TEX.has(tex) && tex !== 'jpg' ? `&tex=${tex}` : '') : '')
    + (sp.get('lean') === '1' ? '&lean=1' : '');
}

/** A tile as the query asks for it: lean first, then the transform. */
export async function shapeTile(glb, sp) {
  if (sp.get('lean') === '1') glb = await leanTile(glb);
  const transform = TRANSFORMS.has(sp.get('transform')) ? sp.get('transform') : null;
  return transform ? applyTransform(glb, transform, sp.get('tex')) : glb;
}
