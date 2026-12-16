/**
 * No fixed stop when zooming in.
 *
 * GlobeControls stops an orthographic zoom at `maxZoom` 0.01, and both GlobeControls and EnvironmentControls stop a
 * perspective one at `minDistance` from the point and `cameraRadius` above the ground (metres, whatever the scale).
 * Here these limits are a share of the distance to the point last zoomed to or grabbed, at most what the viewer sets:
 * each step covers a part of what is left, so the zoom slows down and never stops. What remains is numerical: a screen
 * a millimetre high, or a camera a millimetre from its point.
 */
import * as THREE from 'three';

/** The closest a camera gets to the point it zooms to, and the least an orthographic screen shows (world units). */
export const CLOSEST = 1e-3;

export function installRelativeZoomLimits(controls: any) {
  if (!controls?.isEnvironmentControls || controls.__relativeZoom) return;
  controls.__relativeZoom = true;
  const away = () => Math.min(controls.camera.position.distanceTo(controls.zoomPoint), controls.camera.position.distanceTo(controls.pivotPoint));
  const relative = (name: string, share: number) => {
    let most = controls[name];
    Object.defineProperty(controls, name, { configurable: true, set(v: number) { most = v; }, get() { return controls.camera ? Math.max(Math.min(most, share * away()), CLOSEST) : most; } });
  };
  relative('minDistance', 0.05);
  relative('cameraRadius', 0.1);                                // under the height of the flattest view there is (9°: 0.16)
  Object.defineProperty(controls, 'maxZoom', { configurable: true, set() { /* the rule below */ }, get() { const c = controls.camera; return c?.isOrthographicCamera ? (c.top - c.bottom) / CLOSEST : Infinity; } });
}

const inView = new THREE.Vector3(), at = new THREE.Vector2();

/** Where a point is on screen (NDC), computed without the depth, which loses its digits at these ranges. */
export function screenOf(point: THREE.Vector3, camera: THREE.Camera, out: THREE.Vector2): THREE.Vector2 {
  camera.updateMatrixWorld();
  const { x, y, z } = inView.copy(point).applyMatrix4(camera.matrixWorldInverse), p = camera.projectionMatrix.elements;
  const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera;
  return ortho ? out.set(p[0] * x + p[12], p[5] * y + p[13]) : out.set((p[0] * x + p[8] * z) / -z, (p[5] * y + p[9] * z) / -z);
}

/** Slide the camera in its own plane until `point` is at `ndc` on screen. */
export function holdOnScreen(point: THREE.Vector3, camera: THREE.Camera, ndc: THREE.Vector2) {
  screenOf(point, camera, at).sub(ndc);
  const p = camera.projectionMatrix.elements, depth = (camera as THREE.OrthographicCamera).isOrthographicCamera ? 1 : -inView.z;
  if (!(depth > 0) || !Number.isFinite(at.x + at.y)) return;
  camera.position.add(inView.set((at.x * depth) / p[0], (at.y * depth) / p[5], 0).applyQuaternion(camera.quaternion));
  camera.updateMatrixWorld();
}
