/**
 * The same view on the globe and on the flat Web Mercator map (?projection=3857).
 *
 * A view is kept relative to the point of the ground it looks at: that point's longitude, latitude and height, the
 * camera's offset from it in metres east, north and up, and its orientation in that east/north/up frame. The globe
 * puts the frame on the ellipsoid; the map puts it at the point's Mercator x and y and multiplies lengths by the
 * Mercator scale there (sec φ). Place, scale, heading and tilt then match at the centre of the screen.
 *
 * Toward the edges the two differ, as they must: one is round. A site's view differs by less than a pixel, a
 * continent's visibly.
 */
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';

const R = 6378137;
/** The plane's side in Mercator metres. */
export const MERC_SIDE = 2 * Math.PI * R;
const MAX_LAT = THREE.MathUtils.degToRad(85.05);

export const mercXY = (lonRad: number, latRad: number) => [
  (lonRad / (2 * Math.PI)) * MERC_SIDE,
  (Math.log(Math.tan(Math.PI / 4 + latRad / 2)) / (2 * Math.PI)) * MERC_SIDE,
];
export const mercLonLat = (x: number, y: number) => ({ lon: x / R, lat: 2 * Math.atan(Math.exp(y / R)) - Math.PI / 2 });
const mercScale = (lat: number) => 1 / Math.cos(lat);
/** Map metres per metre at a map y, both ways and in height; the map's edge holds beyond it. */
export const mercScaleAt = (y: number) => Math.cosh(THREE.MathUtils.clamp(y / R, -Math.PI, Math.PI));

export interface GroundView {
  /** Radians and metres: the point of the ground in the middle of the screen. */
  lon: number; lat: number; height: number;
  /** Camera from that point: east, north, and up as a difference of heights above the ground (see `sag`). */
  offset: THREE.Vector3;
  /** Camera orientation in the point's east/north/up frame. */
  quaternion: THREE.Quaternion;
  /** Metres the screen's height spans, for an orthographic camera. */
  orthoHeight: number | null;
}

/**
 * The ground falls away by d²/2R at a distance d, so a camera a few metres up, looking at a point 10 km away, is under
 * that point's horizontal plane. Up to this distance the height above the ground is what matters, so `offset.z` is a
 * difference of heights and the view is re-aimed at the point (by d/2R, 1.3° at most); beyond it, views are from space
 * and keep their angle instead.
 */
const SAG_MAX = 3e5;
const sag = (o: THREE.Vector3) => { const d2 = o.x * o.x + o.y * o.y; return d2 < SAG_MAX * SAG_MAX ? d2 / (2 * R) : 0; };
function raise(offset: THREE.Vector3, q: THREE.Quaternion, dz: number) {
  if (dz === 0) return;
  const from = offset.clone().normalize();
  offset.z += dz;
  q.premultiply(new THREE.Quaternion().setFromUnitVectors(from, offset.clone().normalize()));
}

const orthoHeightOf = (camera: THREE.Camera) => {
  const o = camera as THREE.OrthographicCamera;
  return o.isOrthographicCamera ? (o.top - o.bottom) / o.zoom : null;
};

/** The view of a camera on the globe (ECEF), looking at `target`. */
export function viewFromGlobe(camera: THREE.Camera, target: THREE.Vector3): GroundView {
  const c = { lat: 0, lon: 0, height: 0 };
  WGS84_ELLIPSOID.getPositionToCartographic(target, c);
  const lat = THREE.MathUtils.clamp(c.lat, -MAX_LAT, MAX_LAT);
  const enu = WGS84_ELLIPSOID.getEastNorthUpFrame(c.lat, c.lon, c.height, new THREE.Matrix4());
  const offset = camera.position.clone().applyMatrix4(enu.clone().invert());
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(enu).invert().multiply(camera.quaternion);
  raise(offset, quaternion, sag(offset));
  return { lon: c.lon, lat, height: c.height, offset, quaternion, orthoHeight: orthoHeightOf(camera) };
}

/** The view of a camera on the flat map, looking at `target`. */
export function viewFromMap(camera: THREE.Camera, target: THREE.Vector3): GroundView {
  const half = MERC_SIDE / 2 * 0.9999;
  const { lon, lat } = mercLonLat(THREE.MathUtils.clamp(target.x, -half, half), THREE.MathUtils.clamp(target.y, -half, half));
  const k = mercScale(lat), h = orthoHeightOf(camera);
  return { lon, lat, height: target.z / k, offset: camera.position.clone().sub(target).divideScalar(k), quaternion: camera.quaternion.clone(), orthoHeight: h === null ? null : h / k };
}

/** Put a camera at a view on the globe. Returns the point it looks at. */
export function applyOnGlobe(view: GroundView, camera: THREE.Camera): THREE.Vector3 {
  const enu = WGS84_ELLIPSOID.getEastNorthUpFrame(view.lat, view.lon, view.height, new THREE.Matrix4());
  const offset = view.offset.clone(), q = view.quaternion.clone();
  raise(offset, q, -sag(offset));
  camera.position.copy(offset).applyMatrix4(enu);
  camera.quaternion.setFromRotationMatrix(enu).multiply(q);
  const target = new THREE.Vector3().setFromMatrixPosition(enu);
  WGS84_ELLIPSOID.getPositionToNormal(target, camera.up);
  finish(view, camera, 1);
  return target;
}

/** Put a camera at a view on the flat map. Returns the point it looks at. */
export function applyOnMap(view: GroundView, camera: THREE.Camera): THREE.Vector3 {
  const [x, y] = mercXY(view.lon, view.lat), k = mercScale(view.lat);
  const target = new THREE.Vector3(x, y, view.height * k);
  camera.position.copy(view.offset).multiplyScalar(k).add(target);
  camera.quaternion.copy(view.quaternion);
  camera.up.set(0, 0, 1);
  finish(view, camera, k);
  return target;
}

function finish(view: GroundView, camera: THREE.Camera, k: number) {
  const o = camera as THREE.OrthographicCamera;
  if (o.isOrthographicCamera && view.orthoHeight) { o.zoom = (o.top - o.bottom) / (view.orthoHeight * k); o.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
}

/** Metres the screen's height spans at `distance` from a perspective camera. */
export const spanAt = (distance: number, fovDeg: number) => 2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2) * distance;

/** Metres the screen's height spans under an orthographic camera; null for a perspective one. */
export const orthoSpan = orthoHeightOf;

export function setOrthoSpan(camera: THREE.Camera, span: number) {
  const o = camera as THREE.OrthographicCamera;
  if (!o.isOrthographicCamera || !(span > 0)) return;
  o.zoom = (o.top - o.bottom) / span;
  o.updateProjectionMatrix();
}

/** The scale of an orthographic camera that shows what a perspective one sees at `distance`. */
export const setOrthoScale = (camera: THREE.Camera, distance: number, fovDeg: number) => setOrthoSpan(camera, spanAt(distance, fovDeg));
