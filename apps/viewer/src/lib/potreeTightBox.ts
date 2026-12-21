/**
 * Tight boxes for a Potree octree. Potree's root box is a cube as wide as the cloud's longest side, and every node box is
 * an octant of it. A cloud cut by level (a crypt, a roof) is thin in z, so its boxes reach far above and below the
 * points: frustum culling, the screen-space error and the occlusion box test (lib/occlusionRefine.ts) all see a volume
 * much larger than the points. The points of a node lie in both its octant and the cloud's own extent, so the
 * intersection of the two is a valid, tighter box.
 *
 * The extent: Potree 2's `metadata.json` gives it as the position attribute's `min` and `max`; Potree 1.x's `cloud.js` as
 * `tightBoundingBox`. Both are in the same coordinates as `boundingBox`.
 */

export interface Extent { min: number[]; max: number[] }

/** On unless the page address says `ptight=0`: the octree's cubes, as before, to compare. */
export function tightBoxesOn(): boolean {
  return !/[?&]ptight=0(&|$)/.test((globalThis as any).location?.search ?? '');
}

const finite3 = (a: any): a is number[] => Array.isArray(a) && a.length >= 3 && [0, 1, 2].every((k) => Number.isFinite(a[k]));

/**
 * The box the points fill, clipped to the cube; null when the metadata has none. `metadata` is the loader's (v2, or v1
 * normalized); `cloudJs` the raw Potree 1.x cloud.js, which alone carries `tightBoundingBox`.
 */
export function potreeExtent(metadata: any, cloudJs?: any): Extent | null {
  const cube = metadata?.boundingBox;
  if (!finite3(cube?.min) || !finite3(cube?.max)) return null;
  const t = cloudJs?.tightBoundingBox;
  const pos = Array.isArray(metadata?.attributes) ? metadata.attributes.find((a: any) => a?.name === 'position') : null;
  const min = t ? [t.lx, t.ly, t.lz] : pos?.min, max = t ? [t.ux, t.uy, t.uz] : pos?.max;
  if (!finite3(min) || !finite3(max)) return null;
  const lo = [0, 1, 2].map((k) => Math.max(min[k], cube.min[k])), hi = [0, 1, 2].map((k) => Math.min(max[k], cube.max[k]));
  return lo.every((v, k) => v <= hi[k]) ? { min: lo, max: hi } : null;
}

/** An axis-aligned 3D Tiles box [cx,cy,cz, hx,0,0, 0,hy,0, 0,0,hz] cut to `extent`; the box itself without one. */
export function clipBox(box: number[], extent: Extent | null): number[] {
  if (!extent) return box;
  const [cx, cy, cz, hx, , , , hy, , , , hz] = box, c = [cx, cy, cz], h = [hx, hy, hz];
  const lo = [0, 1, 2].map((k) => Math.max(c[k] - h[k], extent.min[k]));
  const hi = [0, 1, 2].map((k) => Math.max(lo[k], Math.min(c[k] + h[k], extent.max[k])));   // a node outside the extent: flat, not inverted
  const nc = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), nh = [0, 1, 2].map((k) => (hi[k] - lo[k]) / 2);
  return [nc[0], nc[1], nc[2], nh[0], 0, 0, 0, nh[1], 0, 0, 0, nh[2]];
}

/** Run `fn` with the tile's JSON box set back to its octree cube (`tile.potreeCube`), for code that subdivides or decodes. */
export function withCube<T>(tile: any, fn: () => T): T {
  const bv = tile?.boundingVolume, cube = tile?.potreeCube;
  if (!bv || !cube) return fn();
  const box = bv.box;
  bv.box = cube;
  try { return fn(); } finally { bv.box = box; }
}
