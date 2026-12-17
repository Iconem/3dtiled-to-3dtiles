/**
 * Clip planes of an orthographic camera.
 *
 * GlobeControls sets them itself. OrbitControls, TrackballControls and EnvironmentControls do not, and the camera
 * CameraTransition makes keeps three's defaults (0.1 to 2000) whatever the scene: from 10 km up, the ground is past
 * the far plane, so the view is empty and the tiles are culled (nothing to pick either).
 *
 * An orthographic depth buffer is linear (the logarithmic one is for perspective only), so the range is kept to what
 * the view can see: the ground, with its relief, under the nearest and farthest points of the screen, and the loaded
 * content. `near` may be negative: how far back an orthographic camera stands changes nothing on screen, and moving it
 * would change the distance to the orbit target. `setRayFromCamera` starts a picking ray at that near plane.
 */
import * as THREE from 'three';
import { mercScaleAt } from './flatView';

/** Relief kept in view, metres above and below the ellipsoid or the map. */
const ABOVE = 9000, BELOW = 11000;
const A = 6378137, B = 6356752.314245;

export interface OrthoGround {
  /** The Earth centred on the origin, or a flat Mercator map of this side (metres) on z = 0; nothing for a local scene. */
  earth?: boolean;
  map?: { side: number };
}

const dir = new THREE.Vector3(), origin = new THREE.Vector3(), v = new THREE.Vector3(), s = new THREE.Vector3();

/** Depths (along `dir`, from `origin`) where a ray crosses the ellipsoid grown by `h`; null when it misses. */
function earthDepth(h: number): number | null {
  const ka = 1 / (A + h), kb = 1 / (B + h);
  const ox = origin.x * ka, oy = origin.y * ka, oz = origin.z * kb, dx = dir.x * ka, dy = dir.y * ka, dz = dir.z * kb;
  const a = dx * dx + dy * dy + dz * dz, b = ox * dx + oy * dy + oz * dz, c = ox * ox + oy * oy + oz * oz - 1;
  const disc = b * b - a * c;
  return disc < 0 ? null : (-b - Math.sqrt(disc)) / a;
}

/** Set near and far on `camera` from what it sees. Returns whether they changed. */
export function fitOrthoClip(camera: THREE.OrthographicCamera, ground: OrthoGround, content: THREE.Sphere | null, target: THREE.Vector3 | null): boolean {
  camera.updateMatrixWorld();
  dir.set(0, 0, -1).transformDirection(camera.matrixWorld);
  let near = Infinity, far = -Infinity;
  const add = (d: number) => { if (d < near) near = d; if (d > far) far = d; };
  const halfW = (camera.right - camera.left) / 2 / camera.zoom, halfH = (camera.top - camera.bottom) / 2 / camera.zoom;
  const start = (x: number, y: number) => origin.set(x, y, 0).applyMatrix4(camera.matrixWorld);   // a point of the camera's plane
  const corners = [[-halfW, -halfH], [halfW, -halfH], [-halfW, halfH], [halfW, halfH]];
  if (ground.earth) {
    // nearest: the ground point closest to the line from the camera's side to the Earth's centre; farthest: at a
    // corner, or at the Earth's limb (the depth of its centre) when the corner is in space
    v.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
    const centre = -v.z;
    start(THREE.MathUtils.clamp(v.x, -halfW, halfW), THREE.MathUtils.clamp(v.y, -halfH, halfH));
    add(earthDepth(ABOVE) ?? centre);
    for (const [x, y] of corners) { start(x, y); add(earthDepth(-BELOW) ?? centre); }
  } else if (ground.map) {
    // a plane: the depth is linear over the screen, so the corners hold the extremes; the map's edge bounds them
    // (heights are multiplied by the Mercator scale: the largest one in view is at a corner)
    const { side } = ground.map;
    let scale = 1;
    for (const [x, y] of corners) {
      start(x, y);
      scale = Math.max(scale, mercScaleAt(Math.abs(dir.z) < 1e-9 ? origin.y : origin.y - (origin.z / dir.z) * dir.y));
    }
    const top = ABOVE * scale, bottom = -BELOW * scale;
    let mapNear = Infinity, mapFar = -Infinity;
    for (const x of [-side / 2, side / 2]) for (const y of [-side / 2, side / 2]) for (const z of [bottom, top]) {
      const d = -v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
      mapNear = Math.min(mapNear, d); mapFar = Math.max(mapFar, d);
    }
    for (const [x, y] of corners) for (const z of [bottom, top]) {
      start(x, y);
      add(Math.abs(dir.z) < 1e-9 ? mapNear : THREE.MathUtils.clamp((z - origin.z) / dir.z, mapNear, mapFar));
      if (Math.abs(dir.z) < 1e-9) add(mapFar);
    }
  }
  // content past the size of a site is the ground's own extent (a worldwide mosaic), already covered
  if (content && !(content.radius > 1e6 && (ground.earth || ground.map))) {
    const d = s.copy(content.center).sub(camera.position).dot(dir), r = content.radius * 1.1;
    add(d - r); add(d + r);
  }
  if (target) add(s.copy(target).sub(camera.position).dot(dir));
  if (!(far >= near)) return false;
  const pad = Math.max((far - near) * 0.02, 1e-3);
  near -= pad; far += pad;
  const tol = (far - near) * 0.005;
  if (Math.abs(camera.near - near) < tol && Math.abs(camera.far - far) < tol) return false;
  camera.near = near; camera.far = far;
  camera.updateProjectionMatrix();
  return true;
}

/** Past this height of ground in view (metres), a float is finer than a pixel wherever the camera stands. */
const WIDE_VIEW = 1e6;
/**
 * Draw an orthographic view from close to the ground it looks at. GlobeControls keeps that camera some 7,000 km back, and
 * a flight from the whole Earth on the flat map leaves it as far. Nothing changes on screen, but what is stored relative
 * to the camera in 32-bit floats is then rounded to half a metre: every splat tile (Gaussian Splat Lite keeps their
 * offsets from the camera) shook by that much as the view turned. So for the length of one render the camera comes
 * forward along its own axis, its planes set around the ground in view (a finer depth buffer too), and goes back after.
 */
export function drawOrthoFromNear(scene: THREE.Scene, ground: () => OrthoGround): () => void {
  const before = scene.onBeforeRender, after = scene.onAfterRender, kept = new THREE.Vector3();
  let moved: THREE.OrthographicCamera | null = null, near = 0, far = 0;
  scene.onBeforeRender = (_renderer, _scene, cam) => {
    const camera = cam as THREE.OrthographicCamera;
    if (!camera.isOrthographicCamera) return;
    const height = (camera.top - camera.bottom) / camera.zoom, g = ground();
    if (height > WIDE_VIEW) return;
    dir.set(0, 0, -1).transformDirection(camera.matrixWorld);
    origin.setFromMatrixPosition(camera.matrixWorld);
    const depth = g.earth ? earthDepth(0) : g.map ? -origin.z / dir.z : null;
    const move = depth === null || !Number.isFinite(depth) ? 0 : depth - Math.max(2 * height, 100);
    if (move < 1000) return;
    moved = camera; near = camera.near; far = camera.far; kept.copy(camera.position);
    camera.position.addScaledVector(dir, move);
    if (!fitOrthoClip(camera, g, null, null)) { camera.near = near - move; camera.far = far - move; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  };
  scene.onAfterRender = () => {
    if (!moved) return;
    moved.position.copy(kept); moved.near = near; moved.far = far;
    moved.updateProjectionMatrix(); moved.updateMatrixWorld();
    moved = null;
  };
  return () => { scene.onBeforeRender = before; scene.onAfterRender = after; };
}

/** Raycaster.setFromCamera, with an orthographic ray starting at the near plane (it may be behind the camera). */
export function setRayFromCamera(raycaster: THREE.Raycaster, ndc: THREE.Vector2, camera: THREE.Camera) {
  raycaster.setFromCamera(ndc, camera);
  const o = camera as THREE.OrthographicCamera;
  if (o.isOrthographicCamera && o.near < 0) raycaster.ray.origin.addScaledVector(raycaster.ray.direction, o.near);
}

/**
 * Screen-space error in a scaled tileset under an orthographic camera. TilesRenderer (0.5.5) measures a pixel in world
 * metres but a tile's error in the tileset's own units, so a group scaled up (the flat map: one unit for the whole
 * world) never refined past its root. In perspective the camera distance carries the same scale, and it cancels out.
 */
export function scaleOrthoError(tiles: any) {
  if (!tiles || tiles.__orthoErrorScaled) return;
  tiles.__orthoErrorScaled = true;
  const original = tiles.prepareForTraversal;
  tiles.prepareForTraversal = function (this: any) {
    original.call(this);
    const k = s.setFromMatrixScale(this.group.matrixWorldInverse).x;
    for (const info of this.cameraInfo) if (info.isOrthographic) info.pixelSize *= k;
  };
}
