/**
 * buildings/tile-task.js — one building tile, from the vector tile's bytes to the GLB. The server's thread fetches
 * the bytes and the terrain patch; this runs on a tile worker when TILED_WORKERS is set (core's task-worker.js
 * imports this module by URL), else on the server's thread.
 */
import { tileFootprints, sourceFootprints } from './footprints.js';
import { buildTileMesh } from './mesh.js';
import { writeBuildingsGlb } from './glb.js';

export const BUILDINGS_TASKS = new URL(import.meta.url).href;

/**
 * Coarse parents: Overture's z12 and z13 tiles already keep only the larger buildings, with simplified outlines.
 * The smallest of those are dropped here too and outlines simplified a little more, so that a parent stays lighter
 * than the four tiles it stands for (dense cities gave 9 to 13 MB parents otherwise).
 */
export const LEVEL_DETAIL = { 12: { minArea: 800, tolerance: 2 }, 13: { minArea: 250, tolerance: 1 } };

/**
 * @param {{mvt:Uint8Array, z:number, x:number, y:number, patch?:object|null, dz?:number, roofs?:boolean, colors?:boolean, facade?:string, thin?:boolean, meshopt?:boolean, release?:string}} a
 *   `roofs`: false keeps every roof flat; the coarse parents (zooms 12 and 13) are flat either way.
 *   `colors`, `facade`: see buildTileMesh. `normals`, `ids`: false leaves them out of the GLB (`&lean=`). `thin`: false leaves a coarse parent as Overture made it (`&parents=full`)
 *   `source`: set for a source that is not Overture's (xyz-source.js), all plain values so that it reaches a worker:
 *   { label, copyright, layers, buffer, maxFeatures, height, heightAttr, minHeightAttr, points }
 * @returns {Promise<Uint8Array>} the GLB (one with an empty scene when the tile draws no building)
 */
export async function buildingsTileTask({ mvt, z, x, y, patch = null, dz = 0, roofs = true, colors = true, facade = '', thin = true, meshopt = false, normals = true, ids = true, release, source = null }) {
  if (source) {
    const footprints = sourceFootprints(mvt, { layers: source.layers, buffer: source.buffer, maxFeatures: source.maxFeatures, points: source.points });
    const mesh = buildTileMesh(footprints, { z, x, y, patch, dz, colors, facade, roofs: roofs && !LEVEL_DETAIL[z], ...(thin ? LEVEL_DETAIL[z] : {}),
      heights: { height: source.height, heightAttr: source.heightAttr, minHeightAttr: source.minHeightAttr } });
    return writeBuildingsGlb(mesh, { meshopt, normals, ids, copyright: source.copyright, extras: { source: source.label, tile: `${z}/${x}/${y}`, ...(source.points ? { heights_joined: footprints.stats.joined } : {}) } });
  }
  const mesh = buildTileMesh(tileFootprints(mvt), { z, x, y, patch, dz, colors, facade, roofs: roofs && !LEVEL_DETAIL[z], ...(thin ? LEVEL_DETAIL[z] : {}) });
  return writeBuildingsGlb(mesh, { meshopt, normals, ids, extras: { source: 'Overture Maps buildings', ...(release ? { release } : {}), tile: `${z}/${x}/${y}` } });
}
