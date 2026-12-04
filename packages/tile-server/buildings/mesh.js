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
 *
 * Roofs: flat, or what roofs.js plans from `roof_shape` (see there). A stated `height` is to the top of the roof;
 * a height guessed from floors or from the class is the walls', and a pitched roof goes on top of it.
 */
import earcut from 'earcut';
import { llhToEcef, enuFrame } from '../../core/ecef.js';
import { tileLon, tileLat } from './grid.js';
import { ringArea, cleanRing } from './footprints.js';
import { planRoof, roofFaces } from './roofs.js';
import { replacedBy, addModel, tileXY } from './landmarks.js';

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

/** The tallest a building of another source may be: a height in centimetres or feet must not make a tile's region wrong. */
export const MAX_SOURCE_HEIGHT = 1000;
/**
 * heightsOf for a source that is not Overture's (xyz-source.js): the attribute named, else the usual ones
 * (`height`, `render_height`; `min_height`, `render_min_height` for the base), then a floor count, then the
 * request's own default height, then the class default. A number written as text counts.
 * @param {{height?:number, heightAttr?:string, minHeightAttr?:string}} o
 */
export function sourceHeights(props, { height: fallback, heightAttr, minHeightAttr } = {}) {
  const num = (v) => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };
  const first = (names) => { for (const k of names) { const v = num(props[k]); if (v != null) return v; } return null; };
  const floors = first(['num_floors', 'building:levels']);
  let height = first(heightAttr ? [heightAttr] : ['height', 'render_height']), source = 'height';
  if (!(height > 0)) {
    if (floors > 0) { height = floors * FLOOR_M; source = 'num_floors'; }
    else { height = fallback > 0 ? fallback : CLASS_HEIGHTS[props.class] ?? DEFAULT_HEIGHT; source = 'default'; }
  }
  const base = Math.max(0, first(minHeightAttr ? [minHeightAttr] : ['min_height', 'render_min_height']) ?? 0);
  return { height: Math.min(height, MAX_SOURCE_HEIGHT), base: Math.min(base, MAX_SOURCE_HEIGHT), source, floors: floors > 0 ? Math.min(65535, Math.round(floors)) : 0 };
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

/**
 * The arrays of one tile's mesh, grown as buildings are added. Triangles are flat-shaded: a face owns its vertices.
 * Typed arrays that double when full: a plain array of numbers per attribute cost a fifth of a tile's time, in
 * pushes, in the copy at the end and in garbage.
 */
export class MeshWriter {
  constructor(R, vertices = 4096) {
    this.R = R; this.n = 0; this.ni = 0;
    this.pos = new Float32Array(vertices * 3); this.nrm = new Float32Array(vertices * 3); this.col = new Uint8Array(vertices * 4);
    this.fid = new Float32Array(vertices); this.idx = new Uint32Array(vertices * 2);
  }
  get vertexCount() { return this.n; }
  /** A vertex at (e, n, h) with ENU normal (nx, ny, nz); returns its index. */
  vertex(e, n, h, nx, ny, nz, color, id) {
    const i = this.n++;
    if (i === this.fid.length) {
      const grow = (a, per) => { const b = new a.constructor(i * 2 * per); b.set(a); return b; };
      this.pos = grow(this.pos, 3); this.nrm = grow(this.nrm, 3); this.col = grow(this.col, 4); this.fid = grow(this.fid, 1);
    }
    const k = 1 + h / this.R, p = i * 3, c = i * 4;
    this.pos[p] = e * k; this.pos[p + 1] = h - (e * e + n * n) / (2 * this.R); this.pos[p + 2] = -n * k;
    this.nrm[p] = nx; this.nrm[p + 1] = nz; this.nrm[p + 2] = -ny;
    this.col[c] = color[0]; this.col[c + 1] = color[1]; this.col[c + 2] = color[2]; this.col[c + 3] = 255;
    this.fid[i] = id;
    return i;
  }
  /**
   * A flat face: `pts` are [e, n, h] corners, `tris` index triples into them, wound counter-clockwise seen from
   * the side the normal points to.
   */
  face(pts, tris, normal, color, id) {
    const base = this.n;
    for (const p of pts) this.vertex(p[0], p[1], p[2], normal[0], normal[1], normal[2], color, id);
    if (this.ni + tris.length > this.idx.length) { const b = new Uint32Array(Math.max(this.idx.length * 2, this.ni + tris.length)); b.set(this.idx); this.idx = b; }
    for (let t = 0; t < tris.length; t++) this.idx[this.ni++] = base + tris[t];
  }
  /** Triangles between vertices already written: `indices` count from vertex `base`. */
  triangles(base, indices) {
    if (this.ni + indices.length > this.idx.length) { const b = new Uint32Array(Math.max(this.idx.length * 2, this.ni + indices.length)); b.set(this.idx); this.idx = b; }
    for (let t = 0; t < indices.length; t++) this.idx[this.ni++] = base + indices[t];
  }
  /** The arrays as written so far: views, not copies. */
  /** Room for `count` more indices; returns where the next one goes. */
  room(count) {
    if (this.ni + count > this.idx.length) { const b = new Uint32Array(Math.max(this.idx.length * 2, this.ni + count)); b.set(this.idx); this.idx = b; }
    return this.ni;
  }
  arrays() {
    return { positions: this.pos.subarray(0, this.n * 3), normals: this.nrm.subarray(0, this.n * 3), colors: this.col.subarray(0, this.n * 4),
      featureIds: this.fid.subarray(0, this.n), indices: this.idx.subarray(0, this.ni) };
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
 * Triangles of a simple polygon without holes ([x, y, …] points, counter-clockwise) that use every point, also one
 * that lies on a straight side: earcut drops those, and the neighbouring face that ends there would then meet this
 * one in the middle of an edge. Plain ear clipping; for the few points of a wall or of a piece of roof.
 */
export function triangulateAll(pts) {
  const idx = pts.map((_, i) => i), tris = [];
  const area = (a, b, c) => (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[c][0] - pts[a][0]) * (pts[b][1] - pts[a][1]);
  const scale = pts.reduce((m, p) => Math.max(m, Math.abs(p[0] - pts[0][0]), Math.abs(p[1] - pts[0][1])), 1e-9), eps = 1e-10 * scale * scale;
  const inside = (a, b, c, p) => area(a, b, p) >= -eps && area(b, c, p) >= -eps && area(c, a, p) >= -eps;
  while (idx.length > 3) {
    let ear = -1, widest = -1, biggest = eps;
    for (let k = 0, n = idx.length; k < n; k++) {
      const a = idx[(k + n - 1) % n], b = idx[k], c = idx[(k + 1) % n], w = area(a, b, c);
      if (w <= eps) continue;
      if (w > biggest) { biggest = w; widest = k; }
      if (!idx.some((p) => p !== a && p !== b && p !== c && inside(a, b, c, p))) { ear = k; break; }
    }
    if (ear < 0) ear = widest;          // a polygon that folds on itself: take what there is
    if (ear < 0) break;
    const n = idx.length;
    tris.push(idx[(ear + n - 1) % n], idx[ear], idx[(ear + 1) % n]);
    idx.splice(ear, 1);
  }
  if (idx.length === 3 && area(idx[0], idx[1], idx[2]) > eps) tris.push(idx[0], idx[1], idx[2]);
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
  // written straight into the mesh: a wall is most of a tile's faces, and a list of corners per wall was garbage
  const nx = ey / len, ny = -ex / len;
  const base = mesh.vertex(a[0], a[1], bottom, nx, ny, 0, color, id);
  mesh.vertex(b[0], b[1], bottom, nx, ny, 0, color, id);
  let last = base + 1;
  if (hb >= 1e-4) { last = mesh.vertex(b[0], b[1], topB, nx, ny, 0, color, id); mesh.room(3); mesh.idx[mesh.ni++] = base; mesh.idx[mesh.ni++] = base + 1; mesh.idx[mesh.ni++] = last; }
  if (ha >= 1e-4) { const top = mesh.vertex(a[0], a[1], topA, nx, ny, 0, color, id); mesh.room(3); mesh.idx[mesh.ni++] = base; mesh.idx[mesh.ni++] = last; mesh.idx[mesh.ni++] = top; }
}

/**
 * A wall whose top is not level: the footprint edge a→b from `bottom` up to `tops`, the [e, n, h] points of its top
 * from a to b (under a gable: the two eaves and the ridge). One face with one edge on the ground, so that it meets
 * the base and its neighbours edge to edge. The top of an envelope roof never dips between two points, so the face
 * is convex and a fan from its first corner fills it.
 */
export function wallUnder(mesh, a, b, bottom, tops, color, id, dips = false) {
  const ex = b[0] - a[0], ey = b[1] - a[1], len = Math.hypot(ex, ey);
  if (len < 1e-6) return;
  const pts = [[a[0], a[1], bottom], [b[0], b[1], bottom]];
  for (let k = tops.length - 1; k >= 0; k--) if (tops[k][2] - bottom >= 1e-4) pts.push(tops[k]);
  if (pts.length < 3) return;
  let tris = [];
  // under a roof with valleys the top may dip: triangulate the face as seen from outside (along the edge, and up)
  if (dips) tris = triangulateAll(pts.map((p) => [((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / len, p[2]]));
  else for (let k = 1; k + 1 < pts.length; k++) tris.push(0, k, k + 1);
  mesh.face(pts, tris, [ey / len, -ex / len, 0], color, id);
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

/** The underside of a part that starts above the ground. */
function baseFace(mesh, rings, bottom, color, id) {
  const tris = triangulate(rings);
  for (let i = 0; i < tris.length; i += 3) { const t = tris[i + 1]; tris[i + 1] = tris[i + 2]; tris[i + 2] = t; }
  mesh.face(rings.flat().map((p) => [p[0], p[1], bottom]), tris, [0, 0, -1], color, id);
}

/** A flat-roofed block: walls from `bottom` to `top`, a cap, and a base when it does not stand on the ground. */
export function flatBlock(mesh, rings, bottom, top, hasBase, colors, id) {
  const cap = mesh.vertexCount;
  for (const ring of rings) for (const p of ring) mesh.vertex(p[0], p[1], top, 0, 0, 1, colors.roof, id);
  mesh.triangles(cap, triangulate(rings));
  if (hasBase) baseFace(mesh, rings, bottom, colors.facade, id);
  for (const ring of rings) for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    if (!onCut(a, b)) wall(mesh, a, b, bottom, top, top, colors.facade, id);
  }
}

/**
 * A block under a planned roof (roofs.js): the roof's faces, walls that rise to meet them, a base if needed.
 * Returns false, having drawn nothing, when the roof cannot be built on this footprint.
 */
export function roofedBlock(mesh, rings, bottom, roof, hasBase, colors, id) {
  const built = roofFaces(rings, roof, bottom);
  if (!built) return false;
  for (const f of built.roof) {
    if (f.fan) mesh.face(f.rings[0], f.rings[0].length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2], f.normal, colors.roof, id);
    else mesh.face(f.rings.flat(), f.keepPoints ? triangulateAll(f.rings[0]) : triangulate(f.rings), f.normal, f.wall ? colors.facade : colors.roof, id);
  }
  for (const w of built.walls) wallUnder(mesh, w.a, w.b, bottom, w.tops, colors.facade, id, w.dips);
  if (hasBase) baseFace(mesh, rings, bottom, colors.facade, id);
  return true;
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
 * @param {{z:number, x:number, y:number, patch?:object|null, dz?:number, roofs?:boolean, colors?:boolean, facade?:string, minArea?:number, tolerance?:number}} o
 *   the tile, its terrain patch, metres to add to every ground height (`&dz=`), whether roofs other than flat are
 *   built, whether the source's `facade_color` and `roof_color` are used, the colour of a wall that has none
 *   (`rrggbb`), and for a coarse parent tile: the smallest footprint kept (m²) and how far a simplified outline
 *   may stray from the footprint (m). `heights`: set for a source that is not Overture's, see sourceHeights.
 *   `landmarks`: models that stand in for footprints (landmarks.js landmarksFor)
 * @returns the arrays, the table, and `landmarks`: the models written, as { id, license }
 */
export function buildTileMesh({ features, extent }, { z, x, y, patch = null, dz = 0, roofs = true, colors = true, facade: wallColor = '', minArea = 0.5, tolerance = 0.02, heights = null, landmarks = null }) {
  const frame = tileFrame(z, x, y);
  const groundAt = groundSampler(patch, extent);
  const mesh = new MeshWriter(frame.R);
  const table = { id: [], name: [], class: [], subtype: [], roof_shape: [], roof: [], height: [], min_height: [], num_floors: [], height_source: [], is_part: [] };
  const built = {};   // roofs built, by shape
  let minH = Infinity, maxH = -Infinity;
  const plainFacade = /^#?[0-9a-f]{6}$/i.test(wallColor) ? [1, 3, 5].map((i) => parseInt(wallColor.replace('#', '').slice(i - 1, i + 1), 16)) : FACADE;

  const models = landmarks?.length ? replacedBy(landmarks, z, x, y, extent) : null;

  for (const feature of features) {
    const { props } = feature;
    if (models?.replaced(feature)) continue;
    const { height, base, source, floors } = heights ? sourceHeights(props, heights) : heightsOf(props);
    if (!(height > base)) continue;
    const ground = groundOf(feature, extent, groundAt) + dz;
    const id = table.id.length;
    const facade = colorOf(colors ? props.facade_color : null, plainFacade), roofColor = colors ? props.roof_color : null;
    let drawn = false, top = height, shape = 'flat';
    for (const polygon of feature.polygons) {
      const rings = localPolygon(polygon, frame, extent, feature.mode === 'clipped', minArea, tolerance);
      if (!rings) continue;
      // a building cut at the tile edge is half a footprint: no roof can be planned on it
      const roof = roofs && feature.mode === 'whole' ? planRoof(props, rings, { total: height - base, explicit: source === 'height' }) : null;
      if (roof && roofedBlock(mesh, rings, ground + base, roof, base > 0, { facade, roof: colorOf(roofColor, PITCHED_ROOF) }, id)) {
        shape = roof.shape; top = Math.max(top, base + roof.eave + roof.height);
      } else flatBlock(mesh, rings, ground + base, ground + height, base > 0, { facade, roof: colorOf(roofColor, FLAT_ROOF) }, id);
      drawn = true;
    }
    if (!drawn) continue;
    built[shape] = (built[shape] || 0) + 1;
    if (ground + base < minH) minH = ground + base;
    if (ground + top > maxH) maxH = ground + top;
    table.id.push(String(props.id ?? ''));
    table.name.push(String(props['@name'] ?? ''));
    table.class.push(String(props.class ?? ''));
    table.subtype.push(String(props.subtype ?? ''));
    table.roof_shape.push(String(props.roof_shape ?? ''));
    table.roof.push(shape);
    table.height.push(top);
    table.min_height.push(base);
    table.num_floors.push(floors);
    table.height_source.push(source);
    table.is_part.push(feature.part ? 1 : 0);
  }
  const written = [];
  for (let k = 0; k < (landmarks?.length ?? 0); k++) {
    const m = landmarks[k];
    if (!m.glb) continue;   // another tile's: only its footprints are left out here
    const [tx, ty] = tileXY(m.anchor[0], m.anchor[1], z), px = (tx - x) * extent, py = (ty - y) * extent;
    // the lowest ground under what it replaces, as for a building
    let ground = Infinity;
    for (const p of models.outlines[k] || [[px, py]]) ground = Math.min(ground, groundAt(p[0], p[1]));
    ground += dz;
    const [e, n] = frame.toEN(px, py, extent), id = table.id.length, before = mesh.vertexCount;
    let top;
    try { top = addModel(mesh, m.glb, e, n, ground, id); } catch { top = -1; }
    if (top < 0 || mesh.vertexCount === before) continue;
    built.model = (built.model || 0) + 1;
    if (ground < minH) minH = ground;
    if (ground + top > maxH) maxH = ground + top;
    table.id.push(`open-landmarks:${m.id}`); table.name.push(m.name); table.class.push('landmark'); table.subtype.push(m.reviewed === false ? 'in review' : 'reviewed'); table.roof_shape.push('');
    table.roof.push('model'); table.height.push(top); table.min_height.push(0); table.num_floors.push(0); table.height_source.push('model'); table.is_part.push(0);
    written.push({ id: m.id, license: m.license });
  }
  return { ...mesh.arrays(), table, count: table.id.length, roofs: built, transform: frame.transform, landmarks: written,
    heights: table.id.length ? [minH, maxH] : [0, 0] };
}
