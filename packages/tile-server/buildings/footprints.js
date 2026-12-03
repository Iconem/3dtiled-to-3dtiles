/**
 * buildings/footprints.js — from a vector tile to the footprints one 3D tile draws.
 *
 * A vector tile holds every building that touches it, cut at the tile's edge plus a buffer (64 units of 4096,
 * about 25 m at z14 in Paris). Neighbouring tiles therefore both hold the buildings on their shared edge, and each
 * building must be drawn once. The rule, which every tile can apply alone and all agree on:
 *
 *   - a tile that sees a building whole (the building stops short of the tile's buffer line on every side) draws it
 *     when the centre of its bounding box falls inside the tile, and leaves it to the neighbour otherwise. The
 *     neighbour sees it whole too in that case, since the larger half is on its side;
 *   - a tile that sees it cut, where the piece it holds reaches less than the buffer into the tile, knows the
 *     neighbour sees it whole and draws it: nothing to do;
 *   - a building that reaches further than the buffer into both tiles is seen whole by neither. Each tile then
 *     draws its own part, cut at the tile's edge ("clipped"), with no wall on the cut.
 *
 * Whole footprints are what a gabled or hipped roof needs, and most buildings on an edge are whole in one tile.
 */
import Pbf from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';

/** Signed area of a ring of [x, y] points (shoelace; positive when counter-clockwise with y up). */
export function ringArea(ring) {
  let a = 0;
  for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}

/** Drop the closing point, repeated points, and points within `tol` of the line through their neighbours. */
export function cleanRing(ring, tol = 0) {
  let pts = ring.slice();
  // the closing point, or one within the tolerance of the first: left in, the first would go as its repeat and it
  // would then go as a point on the line to the first, taking a real corner away
  while (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= tol) pts.pop();
  // again until nothing goes: taking a spike's tip out leaves its two feet on one point
  for (let before = Infinity; pts.length >= 3 && pts.length < before;) {
    before = pts.length;
    const out = [];
    for (let i = 0, n = pts.length; i < n; i++) {
      const p = out.length ? out[out.length - 1] : pts[n - 1], c = pts[i], q = pts[(i + 1) % n];
      const ex = q[0] - p[0], ey = q[1] - p[1], len = Math.hypot(ex, ey);
      if (len === 0 || Math.hypot(c[0] - p[0], c[1] - p[1]) <= tol) continue;        // a spike back to p, or p again
      // distance from c to the line p→q; c must lie between them, or a spike would pass for a point on the line
      const off = Math.abs((c[0] - p[0]) * ey - (c[1] - p[1]) * ex) / len;
      const between = (c[0] - p[0]) * ex + (c[1] - p[1]) * ey >= 0 && (c[0] - q[0]) * ex + (c[1] - q[1]) * ey <= 0;
      if (off <= tol && between) continue;
      // a spike: the outline goes out to c and comes straight back
      const dx = c[0] - p[0], dy = c[1] - p[1], back = dx * (q[0] - c[0]) + dy * (q[1] - c[1]) < 0;
      if (back && Math.abs(dx * (q[1] - p[1]) - dy * (q[0] - p[0])) / Math.hypot(dx, dy) <= tol) continue;
      out.push(c);
    }
    pts = out;
  }
  return pts.length >= 3 ? pts : [];
}

/**
 * Cut a ring to the rectangle [x0, x1] × [y0, y1] (Sutherland–Hodgman). A concave ring cut in two comes back as one
 * ring joined along the edge, which fills correctly and is why walls on the cut are not drawn.
 */
export function clipRing(ring, x0, y0, x1, y1) {
  const cut = (pts, inside, cross) => {
    const out = [];
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(cross(a, b));
    }
    return out;
  };
  const atX = (x) => (a, b) => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  const atY = (y) => (a, b) => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  let pts = ring;
  pts = cut(pts, (p) => p[0] >= x0, atX(x0)); if (pts.length < 3) return [];
  pts = cut(pts, (p) => p[0] <= x1, atX(x1)); if (pts.length < 3) return [];
  pts = cut(pts, (p) => p[1] >= y0, atY(y0)); if (pts.length < 3) return [];
  pts = cut(pts, (p) => p[1] <= y1, atY(y1));
  return pts.length < 3 ? [] : pts;
}

/**
 * Who draws a building, from the bounding box of what this tile holds of it (tile units; `buffer` units of margin).
 * @returns {'whole'|'clipped'|null} draw it whole, draw the part inside the tile, or leave it to a neighbour
 */
export function ownership([minX, minY, maxX, maxY], extent, buffer) {
  const lowX = minX <= -buffer, highX = maxX >= extent + buffer, lowY = minY <= -buffer, highY = maxY >= extent + buffer;
  if (!lowX && !highX && !lowY && !highY) {
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    return cx >= 0 && cx < extent && cy >= 0 && cy < extent ? 'whole' : null;
  }
  if ((lowX && highX) || (lowY && highY)) return 'clipped';        // wider than a tile
  // cut on the low side: the neighbour there sees it whole when it reaches less than the buffer into this tile
  const wholeNextDoor = (!lowX || maxX < buffer) && (!highX || minX > extent - buffer)
                     && (!lowY || maxY < buffer) && (!highY || minY > extent - buffer);
  if (wholeNextDoor) return null;
  // what is left inside the tile, if anything
  return maxX > 0 && minX < extent && maxY > 0 && minY < extent ? 'clipped' : null;
}

/** Whether a point is inside a feature's rings (even-odd, so a hole is outside). */
function inRings(x, y, rings) {
  let inside = false;
  for (const r of rings) for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/**
 * Give footprints the attributes of points (a height measured elsewhere, joined by place). A point goes to the
 * footprint it lies in. A point in no footprint (the centre of a building around a courtyard) goes to the nearest
 * footprint, by the centre of its box, among those still without a point whose box holds it.
 * @param {{rings:number[][][], box:number[], props:object}[]} items
 * @param {{x:number, y:number, props:object}[]} points in the same units as the rings
 * @returns {number} how many footprints got attributes
 */
export function joinPoints(items, points) {
  const taken = new Array(items.length).fill(false), orphans = [];
  let joined = 0;
  const give = (i, p) => { taken[i] = true; joined++; items[i].props = { ...items[i].props, ...p.props }; };
  for (const p of points) {
    let hit = -1;
    for (let i = 0; i < items.length; i++) {
      const [x0, y0, x1, y1] = items[i].box;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1 || !inRings(p.x, p.y, items[i].rings)) continue;
      hit = i;
      if (!taken[i]) break;
    }
    if (hit < 0) orphans.push(p); else if (!taken[hit]) give(hit, p);
  }
  for (const p of orphans) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < items.length; i++) {
      if (taken[i]) continue;
      const [x0, y0, x1, y1] = items[i].box;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const d = Math.hypot(p.x - (x0 + x1) / 2, p.y - (y0 + y1) / 2);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) give(best, p);
  }
  return joined;
}

/**
 * The footprints a tile draws, from a source that is not Overture's: any vector tile (xyz-source.js).
 *
 * Every polygon of the layers named (of every layer when none is) is a building. Who draws one on a tile edge is the
 * rule above, with the source's own buffer:
 *
 *   - `buffer` is how far past its edge the source cuts a tile, in 4096ths (64 for Overture and OpenMapTiles, 256
 *     for PostGIS's default). A footprint that stops short of that line is whole, and is drawn by the tile that
 *     holds the centre of its box. The value must not be larger than the source's: a footprint cut nearer than
 *     stated would pass for whole in two tiles;
 *   - 0, the default, is safe for any source, clipped at the edge, buffered or not clipped at all: a footprint that
 *     touches or crosses the edge is cut there, and each tile draws its own part, with no wall on the cut.
 *
 * @param {Uint8Array} bytes a decompressed vector tile
 * @param {{layers?:string[]|null, buffer?:number, maxFeatures?:number, points?:{x:number, y:number, props:object}[]|null}} [o]
 *   `points`: attributes to join by place, x and y as fractions of the tile (0 to 1)
 * @returns the same shape as tileFootprints; `stats.joined` counts the footprints that took a point's attributes
 */
export function sourceFootprints(bytes, { layers = null, buffer = 0, maxFeatures = Infinity, points = null } = {}) {
  const vt = new VectorTile(new Pbf(bytes));
  const stats = { seen: 0, underground: 0, replacedByParts: 0, leftToNeighbour: 0, joined: 0 };
  const features = [];
  let extent = 4096;
  const names = (layers?.length ? layers : Object.keys(vt.layers)).filter((n) => vt.layers[n]);
  // one extent for the whole tile: the first layer's. A layer on another grid is brought to it.
  if (names.length) extent = vt.layers[names[0]].extent;
  const items = [];
  for (const name of names) {
    const layer = vt.layers[name], k = extent / layer.extent;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      if (f.type !== 3) continue;
      if (++stats.seen > maxFeatures) throw new Error(`the source tile holds more than ${maxFeatures} polygons: refused`);
      const props = f.properties;
      if (props.is_underground || props.hide_3d) { stats.underground++; continue; }
      if (props.id == null && f.id != null) props.id = f.id;
      if (props['@name'] == null && typeof props.name === 'string') props['@name'] = props.name;
      const rings = f.loadGeometry().map((r) => r.map((p) => [p.x * k, p.y * k]));
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const r of rings) for (const p of r) { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
      items.push({ rings, box: [minX, minY, maxX, maxY], props });
    }
  }
  // before anything is cut or left out: a footprint's point may lie in the part a neighbour draws
  if (points?.length) stats.joined = joinPoints(items, points.map((p) => ({ x: p.x * extent, y: p.y * extent, props: p.props })));
  const margin = (buffer / 4096) * extent;
  for (const { rings, box, props } of items) {
    const mode = ownership(box, extent, margin);
    if (!mode) { stats.leftToNeighbour++; continue; }
    let polygons = polygonsOf(rings.map((r) => cleanRing(r)).filter((r) => r.length));
    if (mode === 'clipped') {
      polygons = polygons.map(([outer, ...holes]) => {
        const cut = (r) => cleanRing(clipRing(r, 0, 0, extent, extent));
        const o = cut(outer);
        return o.length && ringArea(o) !== 0 ? [o, ...holes.map(cut).filter((r) => r.length)] : null;
      }).filter(Boolean);
    }
    if (polygons.length) features.push({ props, part: false, mode, polygons });
  }
  return { features, extent, stats };
}

/** Group a feature's rings into polygons ([outer, ...holes]); MVT gives the outer ring first, holes wound the other way. */
function polygonsOf(rings) {
  const polys = [];
  let sign = 0, cur = null;
  for (const ring of rings) {
    const a = ringArea(ring);
    if (a === 0) continue;
    if (!sign) sign = Math.sign(a);
    if (Math.sign(a) === sign) { cur = [ring]; polys.push(cur); } else if (cur) cur.push(ring);
  }
  return polys;
}

/**
 * The footprints a tile draws.
 * @param {Uint8Array} bytes a decompressed vector tile with `building` and `building_part` layers
 * @returns {{features: {props:object, part:boolean, mode:'whole'|'clipped', polygons:number[][][][]}[], extent:number,
 *            stats:{seen:number, underground:number, replacedByParts:number, leftToNeighbour:number}}}
 *   `polygons`: per polygon, the outer ring then its holes, as [x, y] in tile units (0 to extent, y to the south)
 */
export function tileFootprints(bytes) {
  const vt = new VectorTile(new Pbf(bytes));
  const stats = { seen: 0, underground: 0, replacedByParts: 0, leftToNeighbour: 0 };
  const features = [];
  let extent = 4096;
  // a building is replaced by its parts only when the tile holds some: a low zoom may have dropped them
  const withParts = new Set();
  const parts = vt.layers.building_part;
  if (parts) for (let i = 0; i < parts.length; i++) { const id = parts.feature(i).properties.building_id; if (id != null) withParts.add(id); }

  for (const [name, part] of [['building', false], ['building_part', true]]) {
    const layer = vt.layers[name];
    if (!layer) continue;
    extent = layer.extent;
    const buffer = Math.round((64 / 4096) * extent);
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      if (f.type !== 3) continue;
      stats.seen++;
      const props = f.properties;
      if (props.is_underground) { stats.underground++; continue; }
      if (!part && props.has_parts && withParts.has(props.id)) { stats.replacedByParts++; continue; }
      const rings = f.loadGeometry().map((r) => r.map((p) => [p.x, p.y]));
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const r of rings) for (const p of r) { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
      const mode = ownership([minX, minY, maxX, maxY], extent, buffer);
      if (!mode) { stats.leftToNeighbour++; continue; }
      let polygons = polygonsOf(rings.map((r) => cleanRing(r)).filter((r) => r.length));
      if (mode === 'clipped') {
        // a polygon whose outer ring is cut away is gone, holes included; a hole cut away just leaves
        polygons = polygons.map(([outer, ...holes]) => {
          const cut = (r) => cleanRing(clipRing(r, 0, 0, extent, extent));
          const o = cut(outer);
          return o.length && ringArea(o) !== 0 ? [o, ...holes.map(cut).filter((r) => r.length)] : null;
        }).filter(Boolean);
      }
      if (polygons.length) features.push({ props, part, mode, polygons });
    }
  }
  return { features, extent, stats };
}
