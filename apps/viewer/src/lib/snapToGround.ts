/**
 * "Snap to ground" — shared parameters of the two renderer implementations (CesiumViewer and
 * ThreeDTRjsViewer each sample with their own picking / terrain APIs).
 *
 * The 3DTRjs viewer measures what is on screen by the method of the Blender add-on's Match Height to Terrain
 * (blender_ogc3dtiles, height_match.py), one offset for everything the scene holds:
 *
 *  1. Lay a (2·HALF+1)² grid over the central half of the scene's bounding sphere (≤ 5 km).
 *  2. At each node, a vertical ray down from above and one up from below, against the data and against the terrain
 *     (a raster terrain is one surface: its height). Where top and bottom agree, within OPEN_THIN_M, in both, the node
 *     is open ground; under a roof, a tree or over a basement they do not, and the node is left out.
 *  3. The Z offset moves by the median of (terrain − data) over the open nodes; once more after the level of detail
 *     follows the move.
 *
 * Without enough open ground on screen, the dataset's own top geometry binned by the same rule
 * (packages/core/dataset-ground.js, also the server's &snap=), then the 80th percentile of (terrain − top) over the
 * nodes: roofs give the most negative differences, bare ground the largest.
 * The result is only as good as the terrain: Terrarium is ~30 m SRTM in most places and smooths
 * gorges and cliffs, and its heights are above mean sea level, not the ellipsoid.
 */
export const SNAP_HALF = 4;
export const SNAP_SAMPLES = (2 * SNAP_HALF + 1) ** 2;
export const SNAP_MIN_HITS = 5;
/** Top and bottom this close (metres): one surface, open ground. */
export const OPEN_THIN_M = 1.5;
/** Open ground decides when at least this share of the nodes that hit the data are open (and SNAP_MIN_HITS). */
export const OPEN_SHARE = 0.1;
