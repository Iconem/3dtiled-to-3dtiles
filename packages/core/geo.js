/**
 * geo.js — shared geo-referencing math for the live stream adapters.
 *
 * Previously duplicated verbatim across copc-live / potree-live / lcc-live (llhToEcef + enuMatrix) and
 * inline in i3s-live (ENU frame). One authoritative copy here. All matrices are column-major 4×4 in
 * glTF/3D-Tiles convention (translation in the last column m[12..14]).
 */
import proj4 from 'proj4';

// WGS84 geodetic ↔ ECEF and the ENU basis live in ecef.js (no imports: the browser uses them too).
import { DEG, llhToEcef, ecefToLlh, enuFrame } from './ecef.js';
export { DEG, llhToEcef, ecefToLlh, enuFrame };
import { placementMatrix } from './placement.js';
// The EPSG table and crsDefinition live in epsg.js (no imports: the desktop view and the tilers read them too).
import { crsDefinition } from './epsg.js';
export { crsDefinition };
import { verticalUnitOf } from './vertical.js';

/** Column-major ENU→ECEF placement matrix (columns East, North, Up, origin). */
export const enuMatrix = (lon, lat, cx, cy, cz) => {
  const { EAST: E, NORTH: N, UP: U } = enuFrame(lon, lat);
  return [E[0],E[1],E[2],0, N[0],N[1],N[2],0, U[0],U[1],U[2],0, cx,cy,cz,1];
};

// proj4 cannot parse a COMPD_CS[...] (compound horizontal+vertical CRS — common in ContextCapture/3MX
// WKT, e.g. "RGF93 / Lambert-93 + NGF-IGN69 height"). Unwrap it to the inner horizontal PROJCS/GEOGCS
// (the vertical component is the height: its unit is read by verticalUnitOf, its datum by wktHeightsAreGravity, vertical.js).
// The same for WKT2's COMPOUNDCRS[…, PROJCRS|GEOGCRS|GEODCRS[…], VERTCRS[…]] (what PDAL writes into a
// VPC's proj:wkt2 for AHN: "Amersfoort / RD New + NAP height") and for a PROJJSON CompoundCRS object.
export function unwrapCompoundWkt(crs) {
  if (crs && typeof crs === 'object' && Array.isArray(crs.components) && crs.components.length) return crs.components[0];
  if (typeof crs !== 'string' || !/^\s*(COMPD_CS|COMPOUNDCRS)|\],\s*VERTCS\s*\[/i.test(crs)) return crs;   // Esri's WKT is not compound: PROJCS[…],VERTCS[…]
  const first = (...res) => { for (const re of res) { const i = crs.search(re); if (i >= 0) return i; } return -1; };
  const start = first(/PROJCS\[/i, /PROJCRS\[/i, /GEOGCS\[/i, /GEOGCRS\[/i, /GEODCRS\[/i, /GEOGRAPHICCRS\[/i);
  if (start < 0) return crs;
  let depth = 0;                                            // extract the first balanced [...] block
  for (let i = crs.indexOf('[', start); i < crs.length; i++) {
    if (crs[i] === '[') depth++;
    else if (crs[i] === ']' && --depth === 0) return crs.slice(start, i + 1);
  }
  return crs.slice(start);
}

/** Column-major 4×4 multiply: (a·b) v = a (b v). Both flat 16-arrays in glTF/3D-Tiles layout. */
export function mat4Multiply(a, b) {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++)
    for (let k = 0; k < 4; k++) r[c*4 + row] += a[k*4 + row] * b[c*4 + k];
  return r;
}

// placementMatrix (lon, lat, alt, heading, scale → the root transform) lives in placement.js, with its inverse: the
// viewer's placement gizmo uses both, and that module has no imports a browser lacks.
export { placementMatrix };

/** True iff a root `transform` already places content at ECEF scale (translation ≫ any local frame). */
export const isEcefPlaced = (t) => !!t && Math.hypot(t[12], t[13], t[14]) > 1e6;

/**
 * Apply the user-directed placement query params (&lon=&lat=[&alt=][&heading=][&scale=]) to a tileset
 * root. Composes placementMatrix ON TOP of any existing local-upright root transform (each format's
 * own up-axis flip stays baked in), and refuses to override a source's own real georeference (its ECEF
 * placement wins — pass no lon/lat to keep it). Returns true iff a placement was applied.
 */
export function applyPlacement(root, sp, tag = 'place') {
  if (!sp.has('lon') || !sp.has('lat')) return false;
  const lon = Number(sp.get('lon')), lat = Number(sp.get('lat'));
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  if (isEcefPlaced(root.transform)) { console.warn(`[${tag}] source is already georeferenced — ignoring &lon/&lat placement`); return false; }
  const place = placementMatrix(lon, lat, Number(sp.get('alt') || 0), Number(sp.get('heading') || 0), Number(sp.get('scale') || 1));
  root.transform = root.transform ? mat4Multiply(place, root.transform) : place;
  return true;
}

/** The ECEF centre of a root bounding volume (box, sphere or region), or null. */
function volumeCentre(bv) {
  if (bv?.box?.length >= 3) return bv.box.slice(0, 3);
  if (bv?.sphere?.length >= 3) return bv.sphere.slice(0, 3);
  if (bv?.region?.length >= 6) { const [w, s, e, n, lo, hi] = bv.region; return llhToEcef((w + e) / 2 / DEG, (s + n) / 2 / DEG, (lo + hi) / 2); }
  return null;
}

/**
 * `&dz=<metres>`: move a dataset that is already on the globe (its own georeference, or a `&lon=&lat=` placement
 * applied just before) along the ellipsoid normal at its anchor. The anchor is the root transform's origin when it
 * is ECEF-scale, else the centre of a root bounding volume given in ECEF (a curved tree with no root transform).
 * The move chains in front of the root transform, so the dataset's own frame is untouched. Returns true iff applied.
 */
export function applyVerticalOffset(root, sp, tag = 'place') {
  if (!sp.has('dz')) return false;
  const dz = Number(sp.get('dz'));
  if (!Number.isFinite(dz) || !dz) return false;
  let at = null;
  if (isEcefPlaced(root.transform)) at = root.transform.slice(12, 15);
  else if (!root.transform) { const c = volumeCentre(root.boundingVolume); if (c && Math.hypot(...c) > 1e6) at = c; }
  if (!at) { console.warn(`[${tag}] &dz needs a dataset on the globe (its own georeference or &lon=&lat=): ignored`); return false; }
  const { UP: u } = enuFrame(...ecefToLlh(...at).slice(0, 2));
  const T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, u[0] * dz, u[1] * dz, u[2] * dz, 1];
  root.transform = root.transform ? mat4Multiply(T, root.transform) : T;
  return true;
}

/**
 * The `asset.extras.georeference` record of a tileset placed on the globe through its root transform, the numbers
 * EXT_georeference puts on a glTF node: the origin of the local frame (the transform's translation) back to geodetic
 * degrees and metres above the WGS84 ellipsoid, plus the heading when the placement was given one. Null when the
 * root transform is not ECEF-scale (a local dataset, or a curved tree whose tiles are in ECEF already).
 */
export function georeferenceOf(transform, heading) {
  if (!isEcefPlaced(transform)) return null;
  const [longitude, latitude, height] = ecefToLlh(transform[12], transform[13], transform[14]);
  const g = { longitude: +longitude.toFixed(9), latitude: +latitude.toFixed(9), height: +height.toFixed(4) };
  if (Number.isFinite(heading) && heading) g.heading = heading;
  return g;
}

/**
 * Write `asset.extras.georeference` on a served tileset (a fresh `asset` object: the tree may be a kept one), keeping
 * the other extras. `placed` says whether a `&lon=&lat=` placement was applied, so `&heading=` is reported only then.
 */
export function stampGeoreference(ts, sp, placed) {
  const heading = placed && sp.has('heading') ? Number(sp.get('heading')) : undefined;
  const g = georeferenceOf(ts.root?.transform, heading);
  if (!g) return false;
  ts.asset = { ...(ts.asset || { version: '1.1' }), extras: { ...(ts.asset?.extras || {}), georeference: g } };
  return true;
}

/**
 * Root transform placing content that is local to `origin` (source-CRS coordinates minus origin) on
 * the globe.
 *
 * A projected CRS's x/y axes are NOT east/north: they are rotated by the grid convergence (up to ~3°
 * at a UTM zone edge, more in Lambert grids far from the central meridian) and scaled by the point
 * scale factor (0.9996 on a UTM central meridian, up to ~1.001 at its edges). So instead of a plain
 * ENU frame, the x and y columns are the ECEF images of the source's own unit vectors at the origin —
 * a "1 m trihedron" measured with proj4 by central differences over ±50 m — and z is the ellipsoid
 * normal (heights are heights). For a geographic source CRS (lon/lat degrees) the plain ENU frame is
 * kept, since its axes are not metric.
 *
 * `undulation(lon, lat)`, when given, is added to every height: the geoid height for a source whose heights are
 * above sea level (core/geoid.js; Node only, so it comes in as an option and this module stays browser-safe).
 *
 * `zUnit` is the metres one unit of z covers: by default what `crs` itself advertises (verticalUnitOf), else 1. It
 * scales the z column, as the horizontal unit is in the x and y columns, so everything in the local frame (points,
 * octree cubes, tile boxes, point spacing) stays in the source's own units and only the root transform knows them.
 */
export function georefFromCrs(origin, crs, tag = 'geo', { undulation, zUnit } = {}) {
  if (!crs) return null;
  const u = zUnit ?? verticalUnitOf(crs) ?? 1;
  if (u !== 1) origin = [origin[0], origin[1], origin[2] * u];
  crs = unwrapCompoundWkt(crsDefinition(crs));
  try {
    const P = proj4(crs, 'WGS84');
    const [lon, lat, h] = P.forward(origin);
    const z = (h ?? origin[2]) + (undulation ? undulation(lon, lat) : 0);
    const e = llhToEcef(lon, lat, z);
    const enu = enuMatrix(lon, lat, e[0], e[1], e[2]);
    if (u !== 1) for (const k of [8, 9, 10]) enu[k] *= u;
    if (Math.abs(origin[0]) <= 360 && Math.abs(origin[1]) <= 90) return enu;     // geographic source CRS
    const D = 50;
    const at = (dx, dy) => { const [lo, la] = P.forward([origin[0] + dx, origin[1] + dy, z]); return llhToEcef(lo, la, z); };
    const colX = at(D, 0).map((v, i) => (v - at(-D, 0)[i]) / (2 * D));
    const colY = at(0, D).map((v, i) => (v - at(0, -D)[i]) / (2 * D));
    if (![...colX, ...colY].every(Number.isFinite)) return enu;
    return [colX[0], colX[1], colX[2], 0, colY[0], colY[1], colY[2], 0, enu[8], enu[9], enu[10], 0, e[0], e[1], e[2], 1];
  } catch (e) { console.warn(`[${tag}] georef failed:`, e.message); return null; }
}

/**
 * A CRS (`EPSG:<n>`, WKT1/WKT2, a proj string, a PROJJSON object) → `(x, y, z) → ECEF [X, Y, Z]`, with
 * the same definitions and the same proj4 as georefFromCrs, so a box placed from metadata (a VPC item's
 * `proj:bbox`) lands where the file's own root transform puts its points. Heights are in `zUnit` (by default the unit
 * the CRS advertises, else metres: also on the function returned, as `zUnit`) and taken as ellipsoidal unless
 * `undulation` is given, as in georefFromCrs. Null when proj4 cannot read the CRS.
 */
export function crsToEcef(crs, { undulation, zUnit } = {}) {
  if (!crs) return null;
  const u = zUnit ?? verticalUnitOf(crs) ?? 1;
  try {
    const P = proj4(unwrapCompoundWkt(crsDefinition(crs)), 'WGS84');
    const toEcef = (x, y, z = 0) => { const [lon, lat] = P.forward([x, y]); return llhToEcef(lon, lat, undulation ? z * u + undulation(lon, lat) : z * u); };
    toEcef.zUnit = u;
    return toEcef;
  } catch { return null; }
}

/** `EPSG:<n>` of a WKT1/WKT2 text or a PROJJSON object, read from the identifier of its horizontal part, or null. */
export function epsgOfCrs(crs) {
  const h = unwrapCompoundWkt(crs);
  if (h && typeof h === 'object') return String(h.id?.authority).toUpperCase() === 'EPSG' && Number.isInteger(+h.id.code) ? `EPSG:${+h.id.code}` : null;
  const m = typeof h === 'string' && /(?:AUTHORITY|ID)\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]\s*\]\s*$/i.exec(h);
  return m ? `EPSG:${m[1]}` : null;
}

/**
 * Make `EPSG:<n>` usable as a `&crs=`: true when proj4 or the table above already reads it, else the
 * definition that came with it (WKT or PROJJSON, from a VPC item) is registered under that code for
 * the life of the process. A short code can then stand for the CRS in every child URL of a mosaic.
 */
export function ensureCrs(code, def = null) {
  const reads = () => { try { proj4(crsDefinition(code), 'WGS84'); return true; } catch { return false; } };
  if (reads()) return true;
  if (!def || !/^EPSG:\d+$/.test(code)) return false;
  try { proj4.defs(code, unwrapCompoundWkt(def)); } catch { return false; }
  return reads();
}

/** Column-major 4×4 inverse (general; null when singular). */
export function mat4Invert(m) {
  const [a00,a01,a02,a03, a10,a11,a12,a13, a20,a21,a22,a23, a30,a31,a32,a33] = m;
  const b00 = a00*a11 - a01*a10, b01 = a00*a12 - a02*a10, b02 = a00*a13 - a03*a10, b03 = a01*a12 - a02*a11;
  const b04 = a01*a13 - a03*a11, b05 = a02*a13 - a03*a12, b06 = a20*a31 - a21*a30, b07 = a20*a32 - a22*a30;
  const b08 = a20*a33 - a23*a30, b09 = a21*a32 - a22*a31, b10 = a21*a33 - a23*a31, b11 = a22*a33 - a23*a32;
  let det = b00*b11 - b01*b10 + b02*b09 + b03*b08 - b04*b07 + b05*b06;
  if (!det) return null;
  det = 1 / det;
  return [
    (a11*b11 - a12*b10 + a13*b09)*det, (a02*b10 - a01*b11 - a03*b09)*det, (a31*b05 - a32*b04 + a33*b03)*det, (a22*b04 - a21*b05 - a23*b03)*det,
    (a12*b08 - a10*b11 - a13*b07)*det, (a00*b11 - a02*b08 + a03*b07)*det, (a32*b02 - a30*b05 - a33*b01)*det, (a20*b05 - a22*b02 + a23*b01)*det,
    (a10*b10 - a11*b08 + a13*b06)*det, (a01*b08 - a00*b10 - a03*b06)*det, (a30*b04 - a31*b02 + a33*b00)*det, (a21*b02 - a20*b04 - a23*b00)*det,
    (a11*b07 - a10*b09 - a12*b06)*det, (a00*b09 - a01*b07 + a02*b06)*det, (a31*b01 - a30*b03 - a32*b00)*det, (a20*b03 - a21*b01 + a22*b00)*det,
  ];
}

/**
 * Exact placement for a PROJECTED source. georefFromCrs's root transform is the tangent trihedron at
 * the origin: fine within a few km, but a point 500 km away lands 20 km above the ellipsoid (the
 * plane leaves the curved surface as d²/2R) and sideways by the grid's scale distortion. Returns a
 * function writing the exact local coordinates of a source point — projected → lon/lat → ECEF, then
 * into `transform`'s own frame, so the root transform and every nearby point stay as they were —
 * or null for a geographic/unknown CRS. The caller pays one proj4 inverse per point.
 * `undulation(lon, lat)`, when given, is added to every height, and `zUnit` is the unit of z (both as in
 * georefFromCrs, which must have been given the same). The function returned carries it, as `zUnit`.
 */
export function curvedLocalizer(origin, crs, transform, tag = 'geo', { undulation, zUnit } = {}) {
  if (!crs || !transform || Math.abs(origin[0]) <= 360 && Math.abs(origin[1]) <= 90) return null;
  const inv = mat4Invert(transform);
  if (!inv) return null;
  const u = zUnit ?? verticalUnitOf(crs) ?? 1;
  try {
    const P = proj4(unwrapCompoundWkt(crsDefinition(crs)), 'WGS84');
    const probe = P.forward([origin[0], origin[1]]);
    if (!probe.every(Number.isFinite)) return null;
    const [ox, oy, oz] = origin;
    const toLocal = (x, y, z, out, o = 0) => {
      const [lon, lat] = P.forward([x, y]);
      const [ex, ey, ez] = llhToEcef(lon, lat, undulation ? z * u + undulation(lon, lat) : z * u);
      const lx = inv[0]*ex + inv[4]*ey + inv[8]*ez  + inv[12];
      const ly = inv[1]*ex + inv[5]*ey + inv[9]*ez  + inv[13];
      const lz = inv[2]*ex + inv[6]*ey + inv[10]*ez + inv[14];
      // an outlier outside the projection's domain (flai's Estonia file has points millions of metres
      // east) comes back NaN from proj4: keep it on the tangent plane rather than poison the buffer
      if (Number.isFinite(lx) && Number.isFinite(ly) && Number.isFinite(lz)) { out[o] = lx; out[o+1] = ly; out[o+2] = lz; }
      else { out[o] = x - ox; out[o+1] = y - oy; out[o+2] = z - oz; }
    };
    toLocal.zUnit = u;
    return toLocal;
  } catch (e) { console.warn(`[${tag}] curved placement unavailable:`, e.message); return null; }
}

/**
 * The curved placement of ONE tile's points, fast: `toLocal` (curvedLocalizer, ~1 µs a point through
 * proj4) sampled on a grid over the tile's source cube `sc = [x0,y0,z0, x1,y1,z1]`, then bilinear in
 * x/y and linear in z (the placement IS linear in z: ellipsoid normal × height). The sampled function
 * bends as 1/R, so a grid step h is wrong by at most h²/8R per axis, h²/4R for both: 505 m for 1 cm.
 * A tile under 505 m costs 8 proj4 calls instead of one per point; a 32 km tile (a 64 × 64 grid)
 * 8 450. Wider tiles, the few sparse ones at the top of a national cube, keep the exact per-point path.
 */
export function curvedTileLocalizer(toLocal, sc, { maxErr = 0.01, maxCells = 64 } = {}) {
  const sx = sc[3]-sc[0], sy = sc[4]-sc[1], z0 = sc[2], dz = sc[5]-sc[2];
  if (!(sx > 0) || !(sy > 0)) return toLocal;
  const step = Math.sqrt(4 * 6378137 * maxErr);
  const NX = Math.max(1, Math.ceil(sx / step)), NY = Math.max(1, Math.ceil(sy / step));
  if (NX > maxCells || NY > maxCells) return toLocal;
  const W = NX + 1, g = new Float64Array(W * (NY+1) * 6), p = new Float64Array(3);
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const x = sc[0] + sx * i / NX, y = sc[1] + sy * j / NY, k = (j*W + i) * 6;
    toLocal(x, y, z0, p);      g[k] = p[0]; g[k+1] = p[1]; g[k+2] = p[2];
    toLocal(x, y, z0 + dz, p); g[k+3] = p[0]; g[k+4] = p[1]; g[k+5] = p[2];
  }
  for (let k = 0; k < g.length; k++) if (!Number.isFinite(g[k])) return toLocal;   // a node outside the projection's domain
  const zs = dz > 0 ? 1 / dz : 0;
  return (x, y, z, out, o = 0) => {
    const u = (x - sc[0]) / sx * NX, v = (y - sc[1]) / sy * NY;
    // COPC nodes are not clipped to their cube: the few points outside it take the exact path
    if (!(u >= 0 && u <= NX && v >= 0 && v <= NY)) return toLocal(x, y, z, out, o);
    let i = Math.floor(u), j = Math.floor(v);
    if (i >= NX) i = NX-1; if (j >= NY) j = NY-1;
    const fu = u - i, fv = v - j, w = (z - z0) * zs;
    const k00 = (j*W + i) * 6, k10 = k00 + 6, k01 = k00 + W*6, k11 = k01 + 6;
    for (let c = 0; c < 3; c++) {
      const b = (g[k00+c] + (g[k10+c]-g[k00+c])*fu) + ((g[k01+c] + (g[k11+c]-g[k01+c])*fu) - (g[k00+c] + (g[k10+c]-g[k00+c])*fu))*fv;
      const t = (g[k00+3+c] + (g[k10+3+c]-g[k00+3+c])*fu) + ((g[k01+3+c] + (g[k11+3+c]-g[k01+3+c])*fu) - (g[k00+3+c] + (g[k10+3+c]-g[k00+3+c])*fu))*fv;
      out[o+c] = b + (t - b) * w;
    }
  };
}

/** `&curved=` of a /stream or /aggregate request: 'on' | 'off' | null (auto: on past 20 km). */
export function curvedParam(v) {
  if (v == null || v === '' || v === 'auto') return null;
  return ['0', 'off', 'false', 'no'].includes(String(v).toLowerCase()) ? 'off' : 'on';
}

/**
 * How a projected point cloud is put on the globe, from a /stream request's `&placement=` (or the older `&curved=`):
 *   'none'   no reprojection: points stay in source coordinates, local to the origin, and no root transform;
 *   'frame'  one root transform from the CRS (georefFromCrs), points in a flat local frame;
 *   'curved' every point placed on the ellipsoid through proj4 (curvedLocalizer);
 *   null     auto: curved past 20 km of extent, frame below.
 * `&placement=` wins over `&curved=`; `&curved=on` is 'curved', `&curved=off` is 'frame'.
 */
export function placementParam(placement, curved = null) {
  const p = String(placement ?? '').toLowerCase();
  if (p === 'none' || p === 'frame' || p === 'curved') return p;
  const c = curvedParam(curved);
  return c === 'on' ? 'curved' : c === 'off' ? 'frame' : null;
}

/** Central meridian (lon_0) for the CGCS2000 3°-Gauss-Krüger EPSG codes XGRIDS LCC uses, or null. */
export function cgcs2000Lon0(epsg) {
  if (epsg >= 4513 && epsg <= 4533) return 75 + 3 * (epsg - 4513);
  if (epsg >= 4534 && epsg <= 4554) return 3 * (25 + (epsg - 4534));
  return null;
}

// Fallback root `transform` for LCC scenes with no usable EPSG (meta.epsg 0/unknown — Guanlan Ancient
// Town, religious_center_L2_P). MUST match lccGeoref's own flip, NOT boundToZUpBox's — those two are
// different conventions (a 2026-07-02 bug: this constant was first built to match boundToZUpBox's
// `(x,y,z)→(x,−z,y)`, which rendered content flat but upside-down). Decomposing lccGeoref's actual
// working matrix (columns [East,−Up,North,origin], applied as East·x − Up·y + North·z + origin) against
// local axes East=(1,0,0), North=(0,1,0), Up=(0,0,1) — i.e. Up maps to output Z, the 3D-Tiles up axis —
// gives (x,y,z)→(x,z,−y): the content is glTF, Y up, and a renderer turns it back. No ENU placement (local origin, unit basis).
export const LCC_LOCAL_UPRIGHT = [1,0,0,0, 0,0,-1,0, 0,1,0,0, 0,0,0,1];

// Georeference an LCC scene from its meta (`epsg` + projected `offset`) → root `transform` placing the
// local frame on the globe. The column layout [East, −Up, North, origin] bakes the splat glTF Y-up→Z-up
// RX(+90°) into the frame (SPZ-verbatim positions sit upright + located). null if no/unknown CRS — so
// it's the single source of truth shared by the live `/lcc` adapter and the offline converter ("reuse
// the georef meta"). XGRIDS sometimes stores a CM-based easting (x_0=500000) even under a zone-prefixed
// EPSG, so the false easting is detected from the magnitude of offset.x rather than assumed from the code.
export function lccGeoref(meta, tag = 'lcc') {
  if (!meta || !meta.epsg || !Array.isArray(meta.offset)) return null;
  // WGS 84 / UTM (326zz north, 327zz south): XGRIDS' LCC2 samples of Shenzhen are in EPSG:32650
  const utm = meta.epsg > 32600 && meta.epsg <= 32660 ? { zone: meta.epsg - 32600, south: false } : meta.epsg > 32700 && meta.epsg <= 32760 ? { zone: meta.epsg - 32700, south: true } : null;
  const lon0 = utm ? -183 + 6 * utm.zone : cgcs2000Lon0(meta.epsg);
  if (lon0 == null) { console.warn(`[${tag}] EPSG:${meta.epsg} not a known CGCS2000 GK zone or WGS 84 UTM zone — local origin`); return null; }
  const x0 = meta.offset[0] >= 1e6 ? Math.floor(meta.offset[0] / 1e6) * 1e6 + 5e5 : 5e5;   // strip zone prefix if present
  const def = utm ? `+proj=utm +zone=${utm.zone}${utm.south ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`
    : `+proj=tmerc +lat_0=0 +lon_0=${lon0} +k=1 +x_0=${x0} +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  try {
    const [lon, lat] = proj4(def, 'WGS84').forward([meta.offset[0], meta.offset[1]]);
    const e = llhToEcef(lon, lat, meta.offset[2] || 0);
    const { EAST: East, NORTH: North, UP: Up } = enuFrame(lon, lat);   // columns East, −Up, North, origin
    console.log(`[${tag}] georef EPSG:${meta.epsg} (lon_0=${lon0}) → ${lon.toFixed(4)},${lat.toFixed(4)}`);
    return [East[0],East[1],East[2],0, -Up[0],-Up[1],-Up[2],0, North[0],North[1],North[2],0, e[0],e[1],e[2],1];
  } catch (err) { console.warn(`[${tag}] georef failed for EPSG:${meta.epsg}: ${err.message} — local origin`); return null; }
}
