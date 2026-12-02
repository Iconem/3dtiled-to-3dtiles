/**
 * buildings/mesh.js — footprints to triangles: walls, a roof, a base where a part hangs in the air.
 *
 * Frame: metres east and north of the tile's centre on the ellipsoid, and ellipsoidal height. A vertex (e, n, h)
 * is written Y-up as (e·k, h − (e² + n²) / 2R, −n·k) with k = 1 + h / R: the ground curves away from the tangent
 * plane and "up" tilts with it. R is the ellipsoid's mean radius of curvature at the tile; over a z12 tile the
 * approximation is within about a centimetre, over a z14 tile within a millimetre. The tile's `transform` then
 * takes that frame to ECEF.
 *
 * Heights: `height` from the ground, else `num_floors` × 3 m, else a default by class. `min_height` (or
 * `min_floor`) lifts the base. The ground under a building is the lowest terrain under its footprint; under a
 * building cut at the tile's edge it is the lowest terrain where the footprint crosses that edge, which the
 * neighbouring tile computes the same.
 */
import earcut from 'earcut';
import { llhToEcef, enuFrame } from '../../core/ecef.js';
import { tileLon, tileLat } from './grid.js';
import { ringArea, cleanRing } from './footprints.js';

export const FLOOR_M = 3;
export const DEFAULT_HEIGHT = 6;
/** Heights for buildings that state neither a height nor a floor count, by Overture `class` (metres). */
export const CLASS_HEIGHTS = {
  garage: 3, garages: 3, carport: 3, shed: 3, hut: 3, cabin: 3, kiosk: 3, toilets: 3, roof: 3, greenhouse: 3, bunker: 3,
  boathouse: 4, stable: 4, sty: 3, cowshed: 4, farm_auxiliary: 4, barn: 6, hangar: 10,
  house: 6, detached: 6, semidetached_house: 6, bungalow: 4, terrace: 7, residential: 7, farm: 6, static_caravan: 3,
  apartments: 12, dormitory: 12, hotel: 15, office: 15, commercial: 9, retail: 6, supermarket: 6, civic: 9, public: 9,
  school: 9, kindergarten: 5, university: 12, college: 12, hospital: 15, government: 12,
  industrial: 8, warehouse: 8, manufacture: 8, factory: 8, service: 3, transformer_tower: 6,
  church: 15, cathedral: 30, chapel: 8, mosque: 12, temple: 10, synagogue: 10, monastery: 10, shrine: 4,
  train_station: 9, transportation: 6, parking: 9, stadium: 20, grandstand: 10, sports_hall: 9, sports_centre: 9,
};

const A = 6378137, E2 = 0.00669437999014, RAD = Math.PI / 180;

/** The tile's local frame: ENU at the centre of the tile, on the ellipsoid. */
export function tileFrame(z, x, y) {
  const lon0 = tileLon(x + 0.5, z), lat0 = tileLat(y + 0.5, z);
  const O = llhToEcef(lon0, lat0, 0);
  const { EAST, NORTH, UP } = enuFrame(lon0, lat0);
  const s2 = Math.sin(lat0 * RAD) ** 2, w = 1 - E2 * s2;
  const R = Math.sqrt(((A * (1 - E2)) / w ** 1.5) * (A / Math.sqrt(w)));   // √(M·N), the Gaussian radius
  /** Metres east and north of the centre for a point given in tile units. */
  const toEN = (px, py, extent) => {
    const p = llhToEcef(tileLon(x + px / extent, z), tileLat(y + py / extent, z), 0);
    const dx = p[0] - O[0], dy = p[1] - O[1], dz = p[2] - O[2];
    return [dx * EAST[0] + dy * EAST[1] + dz * EAST[2], dx * NORTH[0] + dy * NORTH[1] + dz * NORTH[2]];
  };
  return { lon0, lat0, R, toEN, transform: [...EAST, 0, ...NORTH, 0, ...UP, 0, ...O, 1] };
}

/** A terrain patch (core/terrain.js terrainPatch) as a function of tile units; the bare ellipsoid without one. */
export function groundSampler(patch, extent) {
  if (!patch) return () => 0;
  const { heights, side, cells, margin } = patch, last = side - 1;
  return (px, py) => {
    const gx = Math.max(0, Math.min(last, (px / extent) * cells + margin)), gy = Math.max(0, Math.min(last, (py / extent) * cells + margin));
    const x0 = Math.min(last - 1, Math.floor(gx)), y0 = Math.min(last - 1, Math.floor(gy)), fx = gx - x0, fy = gy - y0;
    const a = heights[y0 * side + x0] * (1 - fx) + heights[y0 * side + x0 + 1] * fx;
    const b = heights[(y0 + 1) * side + x0] * (1 - fx) + heights[(y0 + 1) * side + x0 + 1] * fx;
    return a * (1 - fy) + b * fy;
  };
}

/** What a building's attributes say about its height, in metres above its ground. */
export function heightsOf(props) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const floors = num(props.num_floors);
  let height = num(props.height), source = 'height';
  if (!(height > 0)) {
    if (floors > 0) { height = floors * FLOOR_M; source = 'num_floors'; }
    else { height = CLASS_HEIGHTS[props.class] ?? DEFAULT_HEIGHT; source = 'default'; }
  }
  const minFloor = num(props.min_floor);
  const base = Math.max(0, num(props.min_height) ?? (minFloor > 0 ? minFloor * FLOOR_M : 0));
  return { height, base, source, floors: floors > 0 ? floors : 0 };
}

// sRGB (0–255) to linear (0–255): glTF's COLOR_0 is linear
const LINEAR = Uint8Array.from({ length: 256 }, (_, i) => { const c = i / 255; return Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); });
/** `#rrggbb` to a linear RGB triple, or `fallback` (given in sRGB). */
export function colorOf(text, fallback) {
  const m = typeof text === 'string' && /^#?([0-9a-f]{6})$/i.exec(text.trim());
  const v = m ? parseInt(m[1], 16) : null;
  const [r, g, b] = v == null ? fallback : [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  return [LINEAR[r], LINEAR[g], LINEAR[b]];
}
export const FACADE = [222, 216, 205], FLAT_ROOF = [176, 174, 168], PITCHED_ROOF = [170, 112, 92];

/** The arrays of one tile's mesh, grown as buildings are added. Triangles are flat-shaded: a face owns its vertices. */
export class MeshWriter {
  constructor(R) { this.R = R; this.pos = []; this.nrm = []; this.col = []; this.fid = []; this.idx = []; }
  get vertexCount() { return this.fid.length; }
  /** A vertex at (e, n, h) with ENU normal (nx, ny, nz); returns its index. */
  vertex(e, n, h, nx, ny, nz, color, id) {
    const k = 1 + h / this.R;
    this.pos.push(e * k, h - (e * e + n * n) / (2 * this.R), -n * k);
    this.nrm.push(nx, nz, -ny);
    this.col.push(color[0], color[1], color[2], 255);
    this.fid.push(id);
    return this.fid.length - 1;
  }
  /**
   * A flat face: `pts` are [e, n, h] corners, `tris` index triples into them, wound counter-clockwise seen from
   * the side the normal points to.
   */
  face(pts, tris, normal, color, id) {
    const base = this.vertexCount;
    for (const p of pts) this.vertex(p[0], p[1], p[2], normal[0], normal[1], normal[2], color, id);
    for (const t of tris) this.idx.push(base + t);
  }
  arrays() {
    return { positions: new Float32Array(this.pos), normals: new Float32Array(this.nrm), colors: new Uint8Array(this.col),
      featureIds: new Float32Array(this.fid), indices: new Uint32Array(this.idx) };
  }
}

/** Triangles of a polygon ([outer, ...holes] of [e, n, …] points), as index triples wound counter-clockwise. */
export function triangulate(rings) {
  const flat = [], holes = [];
  for (const r of rings) { if (flat.length) holes.push(flat.length / 2); for (const p of r) flat.push(p[0], p[1]); }
  const tris = earcut(flat, holes);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i] * 2, b = tris[i + 1] * 2, c = tris[i + 2] * 2;
    if ((flat[b] - flat[a]) * (flat[c + 1] - flat[a + 1]) - (flat[c] - flat[a]) * (flat[b + 1] - flat[a + 1]) < 0) { const t = tris[i + 1]; tris[i + 1] = tris[i + 2]; tris[i + 2] = t; }
  }
  return tris;
}

/**
 * One wall: the footprint edge a→b (outside on its right), from `bottom` up to `topA` above a and `topB` above b.
 * `onCut(a, b)` edges are not walls; a wall with no height is skipped.
 */
export function wall(mesh, a, b, bottom, topA, topB, color, id) {
  const ex = b[0] - a[0], ey = b[1] - a[1], len = Math.hypot(ex, ey);
  if (len < 1e-6) return;
  const ha = topA - bottom, hb = topB - bottom;
  if (ha < 1e-4 && hb < 1e-4) return;
  const normal = [ey / len, -ex / len, 0];
  const pts = [[a[0], a[1], bottom], [b[0], b[1], bottom]], tris = [];
  if (hb >= 1e-4) { pts.push([b[0], b[1], topB]); tris.push(0, 1, 2); }
  if (ha >= 1e-4) { pts.push([a[0], a[1], topA]); tris.push(0, pts.length - 2, pts.length - 1); }
  mesh.face(pts, tris, normal, color, id);
}

const CUT_X0 = 1, CUT_X1 = 2, CUT_Y0 = 4, CUT_Y1 = 8;
/** Two points of a clipped footprint that both lie on the same edge of the tile: the edge between them is the cut. */
export const onCut = (a, b) => ((a[2] | 0) & (b[2] | 0)) !== 0;

/**
 * A footprint in the tile's frame: rings of [e, n, cutFlags], outer ring counter-clockwise, holes clockwise.
 * Null when what is left is smaller than `minArea` m².
 */
export function localPolygon(polygon, frame, extent, clipped, minArea = 0.5, tolerance = 0.02) {
  const rings = [];
  for (let k = 0; k < polygon.length; k++) {
    let ring = polygon[k].map(([px, py]) => {
      const en = frame.toEN(px, py, extent);
      if (clipped) en.push((px <= 0 ? CUT_X0 : 0) | (px >= extent ? CUT_X1 : 0) | (py <= 0 ? CUT_Y0 : 0) | (py >= extent ? CUT_Y1 : 0));
      return en;
    });
    ring = cleanRing(ring, tolerance);
    if (!ring.length) { if (k === 0) return null; continue; }
    const area = ringArea(ring);
    if (k === 0 && Math.abs(area) < minArea) return null;
    if (k > 0 && Math.abs(area) < Math.max(0.05, minArea)) continue;
    if ((area > 0) !== (k === 0)) ring.reverse();
    rings.push(ring);
  }
  return rings.length ? rings : null;
}

/** A flat-roofed block: walls from `bottom` to `top`, a cap, and a base when it does not stand on the ground. */
export function flatBlock(mesh, rings, bottom, top, hasBase, colors, id) {
  const pts = rings.flat(), tris = triangulate(rings);
  mesh.face(pts.map((p) => [p[0], p[1], top]), tris, [0, 0, 1], colors.roof, id);
  if (hasBase) {
    const flipped = tris.slice();
    for (let i = 0; i < flipped.length; i += 3) { const t = flipped[i + 1]; flipped[i + 1] = flipped[i + 2]; flipped[i + 2] = t; }
    mesh.face(pts.map((p) => [p[0], p[1], bottom]), flipped, [0, 0, -1], colors.facade, id);
  }
  for (const ring of rings) for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    if (!onCut(a, b)) wall(mesh, a, b, bottom, top, top, colors.facade, id);
  }
}

/** The ground under a feature: see the file comment. */
function groundOf(feature, extent, groundAt) {
  let low = Infinity, lowCut = Infinity;
  for (const poly of feature.polygons) for (const [px, py] of poly[0]) {
    const g = groundAt(px, py);
    if (g < low) low = g;
    if (feature.mode === 'clipped' && (px <= 0 || px >= extent || py <= 0 || py >= extent) && g < lowCut) lowCut = g;
  }
  return Number.isFinite(lowCut) ? lowCut : Number.isFinite(low) ? low : 0;
}

/**
 * The mesh and the attribute table of one tile.
 * @param {{features:object[], extent:number}} footprints from tileFootprints
 * @param {{z:number, x:number, y:number, patch?:object|null, dz?:number, minArea?:number, tolerance?:number}} o the
 *   tile, its terrain patch, metres to add to every ground height (`&dz=`), and for a coarse parent tile: the
 *   smallest footprint kept (m²) and how far a simplified outline may stray from the footprint (m)
 */
export function buildTileMesh({ features, extent }, { z, x, y, patch = null, dz = 0, minArea = 0.5, tolerance = 0.02 }) {
  const frame = tileFrame(z, x, y);
  const groundAt = groundSampler(patch, extent);
  const mesh = new MeshWriter(frame.R);
  const table = { id: [], name: [], class: [], subtype: [], roof_shape: [], height: [], min_height: [], num_floors: [], height_source: [], is_part: [] };
  let minH = Infinity, maxH = -Infinity;

  for (const feature of features) {
    const { props } = feature;
    const { height, base, source, floors } = heightsOf(props);
    if (!(height > base)) continue;
    const ground = groundOf(feature, extent, groundAt) + dz;
    const id = table.id.length;
    const colors = { facade: colorOf(props.facade_color, FACADE), roof: colorOf(props.roof_color, FLAT_ROOF) };
    let drawn = false;
    for (const polygon of feature.polygons) {
      const rings = localPolygon(polygon, frame, extent, feature.mode === 'clipped', minArea, tolerance);
      if (!rings) continue;
      flatBlock(mesh, rings, ground + base, ground + height, base > 0, colors, id);
      drawn = true;
    }
    if (!drawn) continue;
    if (ground + base < minH) minH = ground + base;
    if (ground + height > maxH) maxH = ground + height;
    table.id.push(String(props.id ?? ''));
    table.name.push(String(props['@name'] ?? ''));
    table.class.push(String(props.class ?? ''));
    table.subtype.push(String(props.subtype ?? ''));
    table.roof_shape.push(String(props.roof_shape ?? ''));
    table.height.push(height);
    table.min_height.push(base);
    table.num_floors.push(floors);
    table.height_source.push(source);
    table.is_part.push(feature.part ? 1 : 0);
  }
  return { ...mesh.arrays(), table, count: table.id.length, transform: frame.transform,
    heights: table.id.length ? [minH, maxH] : [0, 0] };
}
