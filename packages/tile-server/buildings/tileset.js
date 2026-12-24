/**
 * buildings/tileset.js — the tileset over the Web Mercator grid, built a few levels at a time.
 *
 * 3D Tiles implicit tiling cannot say "Web Mercator quadtree" (a client halves a region's latitude, Mercator does
 * not), so the tree is explicit, with each tile's `region` computed, as the Bing adapter does. It is far too large
 * to send whole: the root tileset holds zooms 0 to 2, and a tile at a cut level (2, 5, 8, 11) points to an external
 * tileset that holds the next three levels below it. A client fetches only the branches it looks at.
 *
 *   - zooms 0 to 11 are empty tiles that only carry a geometric error;
 *   - zooms 12 and 13 are coarse parents (Overture's own simplified tiles), zoom 14 is the full detail, error 0;
 *   - a tile exists when the archive holds a z14 tile under it.
 *
 * A tile's GLB is in metres east, north and up of the tile's centre, so each tile with content carries the
 * `transform` to ECEF of that frame. 3D Tiles multiplies a tile's transform with its ancestors', so a tile under
 * another one with content states its frame relative to that parent's.
 *
 * Tile heights come from the terrain when one is used: a tight region lets a client judge its distance to a tile
 * properly. Buildings are given 500 m above the highest ground.
 */
import { tilesetAsset } from '../../core/generator.js';
import { levelError, tileRegion } from './grid.js';
import { tileFrame } from './mesh.js';
import { MAX_ZOOM } from './source.js';
import { ATTRIBUTION } from './glb.js';

/** Levels at which the tree is cut into external tilesets. */
export const CUTS = [2, 5, 8, 11];
/** The first zoom with content. */
export const MIN_CONTENT_ZOOM = 12;
const TALLEST = 500, FAR_BELOW = -500, FAR_ABOVE = 9000;

/** a · b for column-major 4×4 matrices. */
function multiply(a, b) {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) r[c * 4 + row] += a[k * 4 + row] * b[c * 4 + k];
  return r;
}
/** The inverse of a rotation and translation (an ENU frame): Rᵀ and −Rᵀ·t, exact where a general inverse is not. */
function invertRigid(m) {
  const t = [m[12], m[13], m[14]];
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  for (let row = 0; row < 3; row++) r[12 + row] = -(r[row] * t[0] + r[4 + row] * t[1] + r[8 + row] * t[2]);
  return r;
}
/** The transform to write on a tile whose own frame is `frame`, under an ancestor whose frame is `above` (or none). */
export const relativeTransform = (frame, above) => (above ? multiply(invertRigid(above), frame) : frame);

/** Lowest and highest ground under tile z/x/y, from the patch of the fragment's root tile; null without one. */
function groundRange(patch, rootZ, rootX, rootY, z, x, y) {
  if (!patch) return null;
  const k = 2 ** (z - rootZ), { heights, side, cells, margin } = patch;
  const i0 = Math.max(0, Math.floor(((x - rootX * k) / k) * cells) + margin - 1), i1 = Math.min(side - 1, Math.ceil(((x + 1 - rootX * k) / k) * cells) + margin + 1);
  const j0 = Math.max(0, Math.floor(((y - rootY * k) / k) * cells) + margin - 1), j1 = Math.min(side - 1, Math.ceil(((y + 1 - rootY * k) / k) * cells) + margin + 1);
  let min = Infinity, max = -Infinity;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const h = heights[j * side + i]; if (h < min) min = h; if (h > max) max = h; }
  return [min, max];
}

/**
 * The external tileset rooted at z/x/y (z is 0 or a cut level), or null when no building lies under it.
 * @param {{z:number, x:number, y:number, query:string, flat:boolean, dz?:number,
 *          has:(z:number,x:number,y:number)=>Promise<boolean>, hasContent:(z:number,x:number,y:number)=>Promise<boolean>,
 *          patch?:object|null, extras?:object}} o
 *   `has`: a z14 tile lies under the tile; `hasContent`: the archive holds the tile itself (zooms 12 and 13);
 *   `patch`: terrain over the root tile (see groundRange); `flat`: no terrain, heights are from the ellipsoid;
 *   `query`: what every content URI carries, starting with `?`, or empty; `dz`: metres added to every height;
 *   `margin`: how far past its edge a tile's buildings may stand, in tiles (the source's buffer); `copyright`: the
 *   credit of a source that is not Overture's
 */
export async function buildFragment({ z: rootZ, x: rootX, y: rootY, query = '', flat = false, dz = 0, has, hasContent, patch = null, extras, margin, copyright }) {
  const nextCut = CUTS.find((c) => c > rootZ) ?? Infinity;
  const up = rootZ === 0 ? '' : '../../';   // fragments and tiles are all at /buildings/<z>/<x>/<y>.<ext>
  const node = async (z, x, y, above = null) => {
    if (!(await has(z, x, y))) return null;
    const range = groundRange(patch, rootZ, rootX, rootY, z, x, y);
    const [lo, hi] = flat ? [-5, TALLEST] : range ? [range[0] - 15, range[1] + 15 + TALLEST] : [FAR_BELOW, FAR_ABOVE];
    const tile = { boundingVolume: { region: tileRegion(z, x, y, lo + dz, hi + dz, margin) }, geometricError: z >= MAX_ZOOM ? 0 : levelError(z, y), refine: 'REPLACE' };
    if (z === nextCut) {
      tile.content = { uri: `${up}${z}/${x}/${y}.json${query}` };
      // a paging file of this same tree, not a dataset: what /aggregate writes on its groups, and what clients test
      tile.extras = { cell: { scheme: 'webmercator', key: `${z}/${x}/${y}`, level: z } };
      return tile;
    }
    let frame = above;
    if (z >= MIN_CONTENT_ZOOM && (z === MAX_ZOOM || await hasContent(z, x, y))) {
      tile.content = { uri: `${up}${z}/${x}/${y}.glb${query}` };
      frame = tileFrame(z, x, y).transform;
      tile.transform = relativeTransform(frame, above);
    }
    if (z < MAX_ZOOM) {
      const kids = (await Promise.all([0, 1, 2, 3].map((i) => node(z + 1, x * 2 + (i & 1), y * 2 + (i >> 1), frame)))).filter(Boolean);
      if (kids.length) tile.children = kids;
    }
    return tile;
  };
  const root = await node(rootZ, rootX, rootY);
  if (!root) return null;
  return {
    asset: tilesetAsset('buildings', { copyright: copyright || ATTRIBUTION, ...(extras ? { extras } : {}) }),
    geometricError: root.geometricError,
    root,
  };
}
