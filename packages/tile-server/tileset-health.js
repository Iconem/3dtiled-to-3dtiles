/**
 * tileset-health.js — find, and where it is safe repair, the tileset defects that stop a renderer from loading finer
 * tiles. One list of patterns, used by the mosaic builder (aggregate-live.js), the proxy (proxy-live.js), the bake
 * (scripts/aggregate-bake-bounds.mjs) and the scan (scripts/scan-tileset-health.mjs).
 *
 * Why each one blocks loading (3DTilesRendererJS and CesiumJS refine a tile when its screen-space error, GE over
 * distance, passes a threshold, and only inside its bounding volume's view test):
 *   ge-nonfinite      NaN, Infinity, null or a missing GE. JSON writes Infinity as null; a NaN SSE never passes or
 *                     always passes, depending on the renderer. Macao: MAX_VALUE doubled to Infinity.
 *   ge-huge           GE far above any meaningful size. Number.MAX_VALUE (Macao) becomes Infinity once doubled (JSON
 *                     then writes null): repaired. A finite convention (Skyline's 1e30, "always refine") is reported.
 *   ge-negative       never valid.
 *   ge-zero-nonleaf   GE 0 says "perfect": the renderer never opens the children.
 *   ge-child-above    a child far above its parent (×4 and more): refinement is not monotonic; the parent is raised.
 *
 * isBlocking() tells the defects that stop finer tiles from loading from those only reported (a finite huge GE, REPLACE
 * under one, a tileset-level GE below its root's or missing, a child GE above its parent's).
 *   ge-root-below     the tileset's GE below its own root's: some clients never load the root.
 *   bv-missing / bv-nonfinite / bv-degenerate   no volume, NaN in it, or a box with two or three zero axes: the
 *                     view test fails (or always passes) and the tile never refines, or is always selected.
 *   bv-above-earth    a volume larger than the planet (Lota: 424 000 km): every camera is inside it, so it is
 *                     refined from everywhere and fills the queue.
 *   bv-child-larger   a child's volume wildly larger than its parent's (×8, not inside it): the same, one level down.
 *   bv-underground    the whole volume deep inside the Earth (Estonia, Spain CNIG spheres): never in view.
 *   bv-region-inverted  south above north, or min height above max: an empty region, never in view.
 *   tf-nonfinite / tf-singular   a transform with NaN, or a zero scale: every volume below it collapses.
 *   replace-empty-root  REPLACE, a root without content and a huge GE: the client waits for every child before
 *                     drawing anything, at every distance.
 *   implicit-no-subtree an implicit tileset without a subtrees uri (the scan also fetches the root subtree).
 *
 * `checkTileset` lists them; `repairTileset` fixes those it can on a COPY and lists what it changed. Defects that
 * cannot be fixed from the JSON alone (an underground or non-finite placement, a singular transform) stay in the
 * returned `unrepaired` list: the caller refuses the dataset (bake) or reports it under `unplaced` (server).
 */

export const EARTH_RADIUS = 6378137;
/** Volumes larger than the Earth's diameter are broken data. */
export const MAX_RADIUS = 2 * EARTH_RADIUS;
/** A GE above this many times the tile's radius is not a size: clamped. Same factor as aggregate-live's referenceGe. */
export const GE_PER_RADIUS = 16;
/** A child GE above its parent's by this factor is flagged (and the parent raised). */
export const CHILD_GE_FACTOR = 4;
/** A child volume above its parent's radius by this factor, and not inside it, is flagged. */
export const CHILD_RADIUS_FACTOR = 8;
/** A volume whose farthest point is this close to the Earth's centre is underground (the lowest ground, the Dead Sea
 * shore at the poles' radius, is above 6 356 km; 6 300 km leaves 50 km of slack for bad heights). */
export const UNDERGROUND_RADIUS = 6_300_000;
/** Below this distance from the centre a volume is in a local frame, not georeferenced at all (aggregate-live). */
export const LOCAL_FRAME_RADIUS = 1e6;

const finite = (a) => Array.isArray(a) && a.every(Number.isFinite);
/** A GE this large overflows to Infinity as soon as anything doubles or sums it (Macao's MAX_VALUE under the mosaic). */
export const GE_OVERFLOW = 1e300;
/** An EMPTY tile (children, no content) whose GE is below its radius / this only refines with the camera nearly inside
 * it: Brisbane's ten empty levels end in GE 2 m over 2.4 km leaves, so nothing ever showed. Raised to radius / EMPTY_GE_TO.
 * Only when no tile above it has content either: a sparse octree's empty octants (a COPC's, under /stream) sit under
 * drawn parents whose GE halves level by level, which is sound. */
export const EMPTY_GE_BELOW = 64;
export const EMPTY_GE_TO = 8;
const hasContent = (t) => !!(t.content || t.contents?.length);
/** A GE far above any size: flagged. Skyline's 1e30 and the 999999999999 of other producers mean "always refine"; the
 * renderers cope (they refine), so only an overflowing one is repaired. */
const hugeGe = (ge, r) => ge > 1e15 || (r > 0 && ge > r * GE_PER_RADIUS * 64);

/**
 * Does this defect stop finer tiles from loading (or a dataset from being seen at all)? Those send a dataset through
 * the repairing /proxy and are what the bake and the mosaic report as such. The others are reported, not acted on:
 * a huge but finite GE, REPLACE under one, a tileset-level GE below its root's or missing (renderers read the tiles'),
 * a child GE above its parent's (the child only refines sooner).
 */
export function isBlocking({ code, path, detail, from }) {
  if (code === 'ge-nonfinite') return path !== '';
  if (code === 'ge-huge') return (detail ?? from) >= GE_OVERFLOW;
  return !['replace-empty-root', 'ge-root-below', 'ge-child-above', 'ge-cap'].includes(code);
}

/** The enclosing sphere [x, y, z, r] of a bounding volume in its own frame, or null when it has none or is broken. */
export function volumeSphere(bv) {
  if (!bv || typeof bv !== 'object') return null;
  if (Array.isArray(bv.sphere)) return bv.sphere.length >= 4 && finite(bv.sphere.slice(0, 4)) ? bv.sphere.slice(0, 4) : null;
  if (Array.isArray(bv.box)) {
    const b = bv.box;
    if (b.length < 12 || !finite(b.slice(0, 12))) return null;
    const ax = b.slice(3, 6), ay = b.slice(6, 9), az = b.slice(9, 12);
    let r = 0;
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
      r = Math.max(r, Math.hypot(sx * ax[0] + sy * ay[0] + az[0], sx * ax[1] + sy * ay[1] + az[1], sx * ax[2] + sy * ay[2] + az[2]));
    return [b[0], b[1], b[2], r];
  }
  if (Array.isArray(bv.region)) {
    const g = bv.region;
    if (g.length < 6 || !finite(g.slice(0, 6))) return null;
    const [w, s, e, n, h0, h1] = g;
    const pts = [];
    const span = e >= w ? e - w : e - w + 2 * Math.PI;           // across the antimeridian
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) for (const h of [h0, h1]) pts.push(geodeticToEcef(w + span * i / 2, s + (n - s) * j / 2, h));
    const c = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
    return [...c, Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) * 1.05];
  }
  return null;
}

function geodeticToEcef(lon, lat, h) {
  const a = EARTH_RADIUS, e2 = 6.69437999014e-3;
  const N = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return [(N + h) * Math.cos(lat) * Math.cos(lon), (N + h) * Math.cos(lat) * Math.sin(lon), (N * (1 - e2) + h) * Math.sin(lat)];
}

/** Column-major 4×4 product a·b. */
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const applyToSphere = (T, s) => {
  if (!T) return s;
  const [x, y, z, r] = s;
  const scale = Math.max(Math.hypot(T[0], T[1], T[2]), Math.hypot(T[4], T[5], T[6]), Math.hypot(T[8], T[9], T[10]));
  return [T[0] * x + T[4] * y + T[8] * z + T[12], T[1] * x + T[5] * y + T[9] * z + T[13], T[2] * x + T[6] * y + T[10] * z + T[14], r * scale];
};
const det3 = (T) => T[0] * (T[5] * T[10] - T[9] * T[6]) - T[4] * (T[1] * T[10] - T[9] * T[2]) + T[8] * (T[1] * T[6] - T[5] * T[2]);

/** What is wrong with a transform: 'tf-nonfinite', 'tf-singular' or null. */
export function transformDefect(T) {
  if (T == null) return null;
  if (!Array.isArray(T) || T.length !== 16 || !finite(T)) return 'tf-nonfinite';
  return Math.abs(det3(T)) < 1e-12 ? 'tf-singular' : null;
}

/** What is wrong with a bounding volume on its own: a code or null. */
export function volumeDefect(bv) {
  if (!bv || typeof bv !== 'object' || (!bv.box && !bv.sphere && !bv.region)) return 'bv-missing';
  if (bv.region) {
    const g = bv.region;
    if (!Array.isArray(g) || g.length < 6 || !finite(g.slice(0, 6))) return 'bv-nonfinite';
    const [w, s, e, n, h0, h1] = g;
    if (s > n || h0 > h1 || Math.abs(s) > Math.PI / 2 + 1e-9 || Math.abs(n) > Math.PI / 2 + 1e-9 || Math.abs(w) > Math.PI + 1e-9 || Math.abs(e) > Math.PI + 1e-9) return 'bv-region-inverted';
    return null;
  }
  if (bv.box) {
    const b = bv.box;
    if (!Array.isArray(b) || b.length < 12 || !finite(b.slice(0, 12))) return 'bv-nonfinite';
    // one zero axis is a flat tile (allowed by the spec); two or three leave a line or a point
    const zero = [3, 6, 9].filter((i) => Math.hypot(b[i], b[i + 1], b[i + 2]) === 0).length;
    return zero >= 2 ? 'bv-degenerate' : null;
  }
  const s = bv.sphere;
  if (!Array.isArray(s) || s.length < 4 || !finite(s.slice(0, 4))) return 'bv-nonfinite';
  return s[3] < 0 ? 'bv-degenerate' : null;
}

/** One defect: where (a JSON-pointer-like path from the root), what, and the value it had. */
const issue = (path, code, detail) => ({ path, code, ...(detail !== undefined ? { detail } : {}) });

/**
 * Walk a tileset (to `maxDepth` levels below the root, Infinity for all) and list its defects. `frame`: the transform
 * above the root (a mosaic leaf's), for the planet-scale tests. `georeferenced`: false for a tileset known to sit in
 * a local frame (no ECEF tests then).
 */
export function checkTileset(ts, { maxDepth = Infinity, frame = null } = {}) {
  const issues = [];
  if (!ts || typeof ts !== 'object' || !ts.root) return [issue('', 'no-root')];
  const tsGe = ts.geometricError;
  if (!Number.isFinite(tsGe)) issues.push(issue('', 'ge-nonfinite', tsGe ?? null));
  else if (tsGe < 0) issues.push(issue('', 'ge-negative', tsGe));
  const rootGe = ts.root.geometricError;
  if (Number.isFinite(tsGe) && Number.isFinite(rootGe) && tsGe < rootGe / CHILD_GE_FACTOR) issues.push(issue('', 'ge-root-below', { tileset: tsGe, root: rootGe }));
  const walk = (t, path, depth, T, parent) => {
    if (!t || typeof t !== 'object') return;
    const tf = transformDefect(t.transform);
    if (tf) issues.push(issue(path, tf));
    const M = tf ? T : t.transform ? (T ? mul(T, t.transform) : t.transform) : T;
    const local = volumeSphere(t.boundingVolume);
    const bd = volumeDefect(t.boundingVolume);
    if (bd) issues.push(issue(path, bd));
    // regions are in ECEF whatever the transform
    const world = local ? (t.boundingVolume.region ? local : applyToSphere(M, local)) : null;
    if (world && !bd) {
      const d = Math.hypot(world[0], world[1], world[2]);
      if (world[3] > MAX_RADIUS) issues.push(issue(path, 'bv-above-earth', Math.round(world[3])));
      else if (d > LOCAL_FRAME_RADIUS && d + world[3] < UNDERGROUND_RADIUS) issues.push(issue(path, 'bv-underground', Math.round(d + world[3] - EARTH_RADIUS)));
      if (parent?.world && world[3] > parent.world[3] * CHILD_RADIUS_FACTOR
        && Math.hypot(world[0] - parent.world[0], world[1] - parent.world[1], world[2] - parent.world[2]) + world[3] > parent.world[3] * CHILD_RADIUS_FACTOR)
        issues.push(issue(path, 'bv-child-larger', +(world[3] / parent.world[3]).toFixed(1)));
    }
    const ge = t.geometricError;
    const kids = Array.isArray(t.children) ? t.children : [];
    const leaf = !kids.length && !t.implicitTiling;
    const r = world?.[3];
    if (!Number.isFinite(ge)) issues.push(issue(path, 'ge-nonfinite', ge ?? null));
    else if (ge < 0) issues.push(issue(path, 'ge-negative', ge));
    else {
      if (ge === 0 && !leaf) issues.push(issue(path, 'ge-zero-nonleaf'));
      else if (!leaf && !t.implicitTiling && !hasContent(t) && !parent?.drawn && r > 0 && ge < r / EMPTY_GE_BELOW) issues.push(issue(path, 'ge-empty-small', { ge, radius: Math.round(r) }));
      if (hugeGe(ge, r)) issues.push(issue(path, 'ge-huge', ge));
      // (a huge child is its own defect above, not its parent's)
      else if (parent && Number.isFinite(parent.ge) && parent.ge > 0 && ge > Math.max(parent.ge * CHILD_GE_FACTOR, 1e-3)) issues.push(issue(path, 'ge-child-above', { parent: parent.ge, child: ge }));
    }
    if (depth === 0 && (t.refine ?? ts.root.refine) === 'REPLACE' && !t.content && !t.contents && Number.isFinite(ge) && r > 0 && ge > r * GE_PER_RADIUS * 64)
      issues.push(issue(path, 'replace-empty-root', ge));
    if (t.implicitTiling && typeof t.implicitTiling.subtrees?.uri !== 'string') issues.push(issue(path, 'implicit-no-subtree'));
    if (depth >= maxDepth) return;
    kids.forEach((c, i) => walk(c, `${path}/children/${i}`, depth + 1, M, { ge, world, drawn: !!parent?.drawn || hasContent(t) }));
  };
  walk(ts.root, 'root', 0, frame, null);
  return issues;
}

/** Defects no JSON edit can fix: the dataset is misplaced, not misdescribed. */
export const UNREPAIRABLE = new Set(['no-root', 'bv-underground', 'tf-nonfinite', 'tf-singular']);

/**
 * Repair what can be repaired, on a deep copy. Returns { tileset, repairs: [{ path, code, from, to }], unrepaired }.
 * Rules, in order, bottom-up so a parent sees its repaired children:
 *   • a broken volume (missing, NaN, degenerate, larger than the planet, wildly larger than its parent) becomes the
 *     sphere around its children's volumes when they are sound and in the same frame, else its parent's volume
 *     (same frame: the tile has no transform of its own); an inverted region is put the right way round;
 *   • a non-finite, negative or huge GE becomes GE_PER_RADIUS × the tile's radius, capped by the parent's (a leaf:
 *     half its parent's); a zero GE on a tile with children becomes twice its children's largest (or radius / 16);
 *   • an empty tile with children and nothing drawn above it, whose GE is below radius / EMPTY_GE_BELOW, is raised to
 *     radius / EMPTY_GE_TO;
 *   • a parent below its child (×CHILD_GE_FACTOR) is raised to twice the child: refinement is monotonic again;
 *   • the tileset's GE at least its root's;
 *   • with `capRadius` (the dataset's radius: a number, or 'root' for the root's own sphere), every GE above
 *     GE_PER_RADIUS × min(that radius, the tile's own radius) is brought down to it ('ge-cap'). Skyline's 1e30 roots
 *     and Macao's 1e6 m on a 21 km dataset kept CesiumJS refining them from the far side of the planet (its tiles
 *     were loaded in a view of Brisbane); the tile's own radius keeps the coarse levels apart, which one cap for
 *     every level would not (they would all refine at once).
 * A tile below `maxDepth` is left as it is (the caller only read that far).
 */
export function repairTileset(input, { maxDepth = Infinity, capRadius = null } = {}) {
  const ts = structuredClone(input);
  const repairs = [];
  const note = (path, code, from, to) => repairs.push({ path, code, from, to });
  if (!ts?.root) return { tileset: ts, repairs, unrepaired: [issue('', 'no-root')] };
  let datasetR = null;                               // the cap's radius, once the root's volume is repaired
  const fix = (t, path, depth, T, parentBv, parentWorld, drawnAbove = false) => {
    const own = transformDefect(t.transform) ? null : t.transform;
    const M = own ? (T ? mul(T, own) : own) : T;
    const kids = Array.isArray(t.children) ? t.children : [];
    // the volume first (children below need the parent's sound volume to fall back on)
    let bd = volumeDefect(t.boundingVolume);
    if (bd === 'bv-region-inverted') {
      const g = t.boundingVolume.region.slice();
      if (g[1] > g[3]) [g[1], g[3]] = [g[3], g[1]];
      if (g[4] > g[5]) [g[4], g[5]] = [g[5], g[4]];
      g[1] = Math.max(-Math.PI / 2, g[1]); g[3] = Math.min(Math.PI / 2, g[3]);
      g[0] = Math.max(-Math.PI, Math.min(Math.PI, g[0])); g[2] = Math.max(-Math.PI, Math.min(Math.PI, g[2]));
      note(path, bd, t.boundingVolume.region, g);
      t.boundingVolume = { ...t.boundingVolume, region: g };
      bd = null;
    }
    const worldOf = (bv) => { const s = volumeSphere(bv); return s ? (bv.region ? s : applyToSphere(M, s)) : null; };
    let world = bd ? null : worldOf(t.boundingVolume);
    const tooBig = world && (world[3] > MAX_RADIUS || (parentWorld && world[3] > parentWorld[3] * CHILD_RADIUS_FACTOR
      && Math.hypot(world[0] - parentWorld[0], world[1] - parentWorld[1], world[2] - parentWorld[2]) + world[3] > parentWorld[3] * CHILD_RADIUS_FACTOR));
    if (bd || tooBig) {
      const code = bd || (world[3] > MAX_RADIUS ? 'bv-above-earth' : 'bv-child-larger');
      // children's volumes in this tile's frame (those without their own transform), when every one is sound
      const kidSpheres = depth < maxDepth && kids.length && kids.every((c) => !c.transform && !volumeDefect(c.boundingVolume) && !c.boundingVolume.region)
        ? kids.map((c) => volumeSphere(c.boundingVolume)) : null;
      const enclose = kidSpheres && sphereAround(kidSpheres);
      const fromKids = enclose && enclose[3] <= MAX_RADIUS && (!parentWorld || applyToSphere(M, enclose)[3] <= parentWorld[3] * CHILD_RADIUS_FACTOR) ? { sphere: enclose } : null;
      const next = fromKids ?? (!own && parentBv ? structuredClone(parentBv) : null);
      if (next) { note(path, code, t.boundingVolume ?? null, next); t.boundingVolume = next; world = worldOf(next); }
    }
    if (depth === 0 && capRadius != null) datasetR = capRadius === 'root' ? (world?.[3] > 0 ? world[3] : null) : (capRadius > 0 ? capRadius : null);
    if (depth < maxDepth) kids.forEach((c, i) => fix(c, `${path}/children/${i}`, depth + 1, M, own ? null : t.boundingVolume, world, drawnAbove || hasContent(t)));
    // the GE, once the children are done
    const r = world?.[3] > 0 ? world[3] : null;
    // the children's largest sane GE (a huge one, left as it is, must not drag its parent up with it)
    const childMax = depth < maxDepth ? kids.reduce((m, c) => (Number.isFinite(c.geometricError) && !hugeGe(c.geometricError, volumeSphere(c.boundingVolume)?.[3]) ? Math.max(m, c.geometricError) : m), -Infinity) : -Infinity;
    const ge = t.geometricError;
    const sized = r ? r * GE_PER_RADIUS : null;
    if (!Number.isFinite(ge) || ge < 0 || ge >= GE_OVERFLOW) {
      const code = !Number.isFinite(ge) ? 'ge-nonfinite' : ge < 0 ? 'ge-negative' : 'ge-huge';
      const to = Math.max(sized ?? 1, childMax > -Infinity ? childMax * 2 : 0);
      note(path, code, Number.isFinite(ge) ? ge : ge ?? null, to); t.geometricError = to;
    } else if (ge === 0 && (kids.length || t.implicitTiling)) {
      const to = childMax > 0 ? childMax * 2 : r ? r / 16 : 1;
      note(path, 'ge-zero-nonleaf', 0, to); t.geometricError = to;
    } else if (kids.length && !t.implicitTiling && !hasContent(t) && !drawnAbove && r && ge < r / EMPTY_GE_BELOW) {
      const to = Math.max(r / EMPTY_GE_TO, childMax > -Infinity ? childMax * 2 : 0);
      note(path, 'ge-empty-small', ge, to); t.geometricError = to;
    } else if (!hugeGe(ge, r) && ge > 0 && childMax > -Infinity && childMax > Math.max(ge * CHILD_GE_FACTOR, 1e-3)) {
      note(path, 'ge-child-above', ge, childMax * 2); t.geometricError = childMax * 2;
    }
    if (datasetR) {
      const cap = GE_PER_RADIUS * Math.min(datasetR, r ?? datasetR);
      if (t.geometricError > cap) { note(path, 'ge-cap', t.geometricError, cap); t.geometricError = cap; }
    }
  };
  fix(ts.root, 'root', 0, null, null, null);
  const rootGe = ts.root.geometricError;
  if (datasetR && ts.geometricError > Math.max(rootGe, GE_PER_RADIUS * datasetR)) { note('', 'ge-cap', ts.geometricError, Math.max(rootGe, GE_PER_RADIUS * datasetR)); ts.geometricError = Math.max(rootGe, GE_PER_RADIUS * datasetR); }
  if (!Number.isFinite(ts.geometricError) || ts.geometricError < 0 || (Number.isFinite(rootGe) && ts.geometricError < rootGe / CHILD_GE_FACTOR)) {
    const to = Number.isFinite(rootGe) ? rootGe : 1;
    note('', Number.isFinite(ts.geometricError) && ts.geometricError >= 0 ? 'ge-root-below' : Number.isFinite(ts.geometricError) ? 'ge-negative' : 'ge-nonfinite', ts.geometricError ?? null, to);
    ts.geometricError = to;
  }
  // what a check still finds after the repair: the blocking ones are `unrepaired`, the others `notes`
  const left = checkTileset(ts, { maxDepth });
  return { tileset: ts, repairs, unrepaired: left.filter(isBlocking), notes: left.filter((i) => !isBlocking(i)), capRadius: datasetR };
}

/** A sphere enclosing spheres (not minimal: centre of their box, radius to the farthest edge). */
export function sphereAround(spheres) {
  const lo = [0, 1, 2].map((k) => Math.min(...spheres.map((s) => s[k] - s[3])));
  const hi = [0, 1, 2].map((k) => Math.max(...spheres.map((s) => s[k] + s[3])));
  const c = lo.map((v, k) => (v + hi[k]) / 2);
  return [...c, Math.max(...spheres.map((s) => Math.hypot(s[0] - c[0], s[1] - c[1], s[2] - c[2]) + s[3]))];
}

/** Codes grouped by what a mosaic does with them: a short human line for asset.extras.repaired / unplaced. */
export function summarise(list) {
  const by = {};
  for (const i of list) by[i.code] = (by[i.code] ?? 0) + 1;
  return Object.entries(by).map(([c, n]) => (n > 1 ? `${c} ×${n}` : c)).join(', ');
}
