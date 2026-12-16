/**
 * implicit-volume.js — the bounding volume of one tile of an implicit tileset (3D Tiles 1.1, *Implicit Tiling*), from the
 * root's. Written once for the crop (extract-core.js), the explicit tree (implicit-to-explicit) and the footprints
 * (aggregate-footprint.js). No imports: the browser uses it too.
 */

/**
 * The volume at (level, x, y, z) of a root `box` or `region`. A QUADTREE cuts x and y only: a box keeps its third axis, a
 * region its heights. An OCTREE cuts all three. A box is cut along its own axes, whatever way they point; a region along
 * longitude (x), latitude (y) and height (z). One that crosses the antimeridian (east < west) is cut across it.
 * @param {{box?:number[], region?:number[]}} bv  the root's bounding volume
 * @param {'QUADTREE'|'OCTREE'} scheme
 * @returns {{box:number[]}|{region:number[]}|null} null for another kind of volume
 */
export function implicitVolume(bv, scheme, level, x, y, z = 0) {
  const n = 2 ** level, octree = scheme === 'OCTREE';
  if (bv?.region) {
    const [w, s, e, nn, h0, h1] = bv.region;
    if (!level) return { region: bv.region.slice(0, 6) };
    const turn = 2 * Math.PI, dx = (e - w + (e < w ? turn : 0)) / n, dy = (nn - s) / n, dz = (h1 - h0) / n;
    const wrap = (lon) => (e < w && lon > Math.PI ? lon - turn : lon);
    return { region: [wrap(w + x * dx), s + y * dy, wrap(w + (x + 1) * dx), s + (y + 1) * dy, octree ? h0 + z * dz : h0, octree ? h0 + (z + 1) * dz : h1] };
  }
  if (bv?.box) {
    const b = bv.box, fx = (2 * x + 1) / n - 1, fy = (2 * y + 1) / n - 1, fz = octree ? (2 * z + 1) / n - 1 : 0, kz = octree ? 1 / n : 1;
    return { box: [
      b[0] + fx * b[3] + fy * b[6] + fz * b[9], b[1] + fx * b[4] + fy * b[7] + fz * b[10], b[2] + fx * b[5] + fy * b[8] + fz * b[11],
      b[3] / n, b[4] / n, b[5] / n, b[6] / n, b[7] / n, b[8] / n, b[9] * kz, b[10] * kz, b[11] * kz] };
  }
  return null;
}
