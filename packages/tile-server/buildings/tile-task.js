/**
 * buildings/tile-task.js — one building tile, from the vector tile's bytes to the GLB. The server's thread fetches
 * the bytes and the terrain patch; this runs on a tile worker when TILED_WORKERS is set (core's task-worker.js
 * imports this module by URL), else on the server's thread.
 */
import { tileFootprints } from './footprints.js';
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
 *   `colors`, `facade`: see buildTileMesh. `thin`: false leaves a coarse parent as Overture made it (`&parents=full`)
 * @returns {Promise<Uint8Array>} the GLB (one with an empty scene when the tile draws no building)
 */
export async function buildingsTileTask({ mvt, z, x, y, patch = null, dz = 0, roofs = true, colors = true, facade = '', thin = true, meshopt = false, release }) {
  const mesh = buildTileMesh(tileFootprints(mvt), { z, x, y, patch, dz, colors, facade, roofs: roofs && !LEVEL_DETAIL[z], ...(thin ? LEVEL_DETAIL[z] : {}) });
  return writeBuildingsGlb(mesh, { meshopt, extras: { source: 'Overture Maps buildings', ...(release ? { release } : {}), tile: `${z}/${x}/${y}` } });
}
