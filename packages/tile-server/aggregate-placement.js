/**
 * aggregate-placement.js — the placement corrections a manifest entry carries from the platform it came
 * from (scripts/iconem-share-links.mjs writes them for Iconem), turned into the leaf tile's `transform`
 * in a mosaic: an ECEF → ECEF matrix that chains above the child tileset's own root transform.
 *
 * What the Iconem platform stores, and how its viewer applies it (iconem/Frontend):
 *
 *   entry.shift            asset.settings.shift, a THREE Matrix4 in column-major order (Matrix4.toArray),
 *                          composed as T(c) · shift · T(−c) about a centre c, in the dataset's own frame:
 *     potree / copc        the cloud's native coordinates (potree.core.layer.js _loadPointcloud), c =
 *                          the centre of Potree's LOCAL bounding box (min subtracted: the loader keeps
 *                          the min as the object's position), applied whatever useCrsTransform says.
 *     3dtiles              the tileset frame (ECEF for a georeferenced tileset), c = the centre of the
 *                          renderer's bounding box (tiles.core.layer.js _computeTilesTransformation),
 *                          and only when useCrsTransform is on: otherwise the shift is computed and dropped.
 *   entry.googleOffset     scene.settings.tiles.google3DTilesOffset: the viewer RAISES Google 3D Tiles by
 *                          it along the scene CRS's Z (tiles.google.layer.js setGoogle3DTilesOffset sets
 *                          googleTileOffsetParent.position.z) to meet the data. A mosaic keeps Google
 *                          where it really is, so the data moves the other way: −offset along the up.
 *   entry.cesiumOffset     Cesium mode (cesium.settings.layer.js potreeToCesiumPosition) draws the data
 *                          at ellipsoid height z + offset: the data itself moves, so +offset along the up.
 *                          Applied only when the user typed it (`cesiumOffsetSource: 'manual'`); an
 *                          automatic value puts the data's lowest point on whatever terrain the viewer
 *                          had, often the bare ellipsoid, and aligns nothing.
 *
 * The shift is carried into ECEF through the child's own affine native → ECEF map M (its /stream root
 * reports it as bounds.native.transform): leaf = M · T(c) · shift · T(−c) · M⁻¹. Without it, M is
 * rebuilt at the dataset's centre from the scene's EPSG code (georefFromCrs), else from plain ENU.
 */
import { ecefToLlh, enuMatrix, georefFromCrs, ensureCrs, mat4Multiply, mat4Invert } from '../core/index.js';
import proj4 from 'proj4';

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const translation = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const apply = (m, [x, y, z]) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
const isMat4 = (m) => Array.isArray(m) && m.length === 16 && m.every(Number.isFinite);
const isIdentity = (m) => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-12);

/** The placement fields of a manifest entry, or null when it has none that move anything. */
export function placementOf(e) {
  const p = {};
  if (isMat4(e.shift) && !isIdentity(e.shift)) p.shift = e.shift;
  if (typeof e.useCrsTransform === 'boolean') p.useCrsTransform = e.useCrsTransform;
  if (Number.isFinite(e.googleOffset) && e.googleOffset) p.googleOffset = e.googleOffset;
  if (Number.isFinite(e.cesiumOffset) && e.cesiumOffset && e.cesiumOffsetSource === 'manual') p.cesiumOffset = e.cesiumOffset;
  if (!p.shift && !p.googleOffset && !p.cesiumOffset) return null;
  if (e.epsg) p.epsg = String(e.epsg);
  p.format = e.format || '3dtiles';
  return p;
}

/** Unit ellipsoid normal at an ECEF point. */
export function upAt([x, y, z]) {
  const [lon, lat] = ecefToLlh(x, y, z);
  const lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

/** An affine native → ECEF map near `centre` (ECEF), when the child reported none. */
function nativeFrameAt(centre, epsg) {
  const [lon, lat, h] = ecefToLlh(...centre);
  if (epsg && /^\d+$/.test(epsg)) {
    const code = `EPSG:${epsg}`;
    try {
      if (ensureCrs(code)) {
        const [x, y] = proj4('WGS84', code).forward([lon, lat]);
        const g = georefFromCrs([x, y, h], code, 'aggregate-placement', { zUnit: 1 });   // h is metres
        if (g) return mat4Multiply(g, translation(-x, -y, -h));   // native (x, y, h) → ECEF
      }
    } catch { /* fall through to ENU */ }
  }
  return null;
}

/**
 * The leaf transform for one placed child. `info` is what the mosaic knows of it: { sphere: [x, y, z, r]
 * in ECEF, native?: { transform } }. Returns { transform, moved, extras } or null when nothing applies;
 * `moved` is how far the dataset's centre goes, so the caller can widen the leaf's bounding sphere.
 */
export function placementTransform(p, info) {
  if (!p || !info?.sphere) return null;
  const [cx, cy, cz, r] = info.sphere;
  const centre = [cx, cy, cz];
  let L = IDENTITY.slice();
  const extras = {};

  if (p.shift) {
    if (p.format === '3dtiles') {
      // shift in the tileset frame (ECEF), about its bounding-box centre; dropped by the platform without useCrsTransform
      if (p.useCrsTransform) {
        L = mat4Multiply(translation(cx, cy, cz), mat4Multiply(p.shift, translation(-cx, -cy, -cz)));
        extras.shift = 'tileset frame';
      } else extras.shift = 'ignored: useCrsTransform is off, as on the platform';
    } else {
      // Potree / COPC: native frame, about the centre of the local bounding box. Not known here; for a
      // cubic octree box its half side is r/√3. Only matters when the shift rotates or scales.
      const M = isMat4(info.native?.transform) ? info.native.transform : nativeFrameAt(centre, p.epsg);
      const Mi = M && mat4Invert(M);
      if (Mi) {
        const h = r / Math.sqrt(3);
        const A = mat4Multiply(translation(h, h, h), mat4Multiply(p.shift, translation(-h, -h, -h)));
        L = mat4Multiply(M, mat4Multiply(A, Mi));
        extras.shift = info.native?.transform ? 'native frame' : 'native frame rebuilt from EPSG';
      } else {
        // last resort: native axes ≈ east/north/up at the centre (wrong by the grid convergence)
        const E = enuMatrix(...ecefToLlh(...centre).slice(0, 2), cx, cy, cz);
        const t = apply(E, p.shift.slice(12, 15)).map((v, i) => v - centre[i]);
        L = translation(...t);
        extras.shift = 'translation only, ENU frame';
      }
    }
  }

  // vertical offset, measured at the dataset's (shifted) centre
  const at = apply(L, centre);
  const up = upAt(at);
  const dz = p.googleOffset ? -p.googleOffset : p.cesiumOffset ? p.cesiumOffset : 0;
  if (dz) {
    L = mat4Multiply(translation(up[0] * dz, up[1] * dz, up[2] * dz), L);
    extras[p.googleOffset ? 'googleOffset' : 'cesiumOffset'] = p.googleOffset ?? p.cesiumOffset;
  }
  if (isIdentity(L)) return null;
  const moved = Math.hypot(...apply(L, centre).map((v, i) => v - centre[i]));
  return { transform: L, moved, up, extras };
}
