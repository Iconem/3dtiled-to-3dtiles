/**
 * "There is data here" markers for /aggregate mosaics in the 3DTRjs renderer — the counterpart of
 * CesiumViewer's PointPrimitiveCollection.
 *
 * One THREE.Points draw call: a fixed-pixel disc per dataset, a few metres above the WGS84 ellipsoid.
 * The hand-off rule runs in the vertex shader (radius / (distance·tan(fov/2)) — the same formula
 * Cesium's DistanceDisplayCondition encodes), so ~700 markers cost no per-frame JavaScript:
 *   - a dataset that spans more than 10 % of the viewport AND has tiles on screen drops its marker
 *     (the data speaks for itself);
 *   - a dataset that spans more than 60 % keeps no marker either (the camera is in or over it);
 *   - everything else keeps its marker — a cloud a kilometre away that has not loaded yet (or that
 *     the footprint gate is still holding back) stays clickable ("I see the points but not their pill").
 * Which datasets have tiles on screen is told by the viewer through `loadedRef` (a set of ids and a
 * version counter), sampled from `tiles.visibleTiles` every few frames.
 *
 * Why not a 3DTRjs plugin: MVTAnnotationsPlugin / GeoJSONOverlay / ImageOverlayPlugin all drape
 * features onto tile SURFACES (so they need loaded geometry under them and scale with the ground),
 * and MVT would mean serving vector tiles for ~700 points. A marker must be visible exactly where
 * nothing has loaded yet, at a constant size, so a plain Points layer is the right tool.
 *
 * Positions are computed in the TILESET's frame and the layer follows `tiles.group.matrixWorld`, so
 * it stays glued to the globe whatever transform the viewer applies to the tileset group.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import type { TilesRenderer as TilesRendererImpl } from '3d-tiles-renderer';
import type { DatasetMarker } from '@/lib/aggregate';
import { mercScaleAt, orthoSpan } from '@/lib/flatView';
import { toMap } from '@/lib/mapProjection';
import { MARKER_RING_COLOR, markerColor, type TooltipChannel } from './DatasetTooltip';

export const MARKER_HIDE_FRACTION = 0.1;
/** Past this fraction of the viewport the marker goes whether or not the data has loaded. */
export const MARKER_HIDE_ALWAYS_FRACTION = 0.6;
const MARKER_LIFT_M = 30;
const PICK_RADIUS_PX = 10;
/** A finger covers more than a cursor, and moves a little while it taps. */
const TOUCH_RADIUS_PX = 26, TAP_MOVE_PX = 12, TAP_MS = 500;
export const MARKER_PX = 13;
export const MARKER_INACTIVE_PX = 8;

/** Which datasets currently have tiles on screen; `version` changes whenever the set does. */
export interface LoadedDatasets { ids: Set<string>; version: number }

const vertexShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec3 aColor;
  attribute float aRadius;
  attribute float aSize;
  attribute float aLoaded;
  uniform float uTanHalf;
  uniform float uHideFraction;
  uniform float uHideAlwaysFraction;
  uniform float uPixelRatio;
  uniform float uOrthoHalf;
  uniform bool uFlat;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    // Big enough on screen to speak for itself (and actually drawing), or filling the view: drop the
    // marker (outside clip space).
    float frac = aRadius / (uOrthoHalf > 0.0 ? uOrthoHalf : length(mv.xyz) * uTanHalf);
    if (frac > uHideAlwaysFraction || (aLoaded > 0.5 && frac > uHideFraction)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    // Drawn without a depth test (so terrain and clouds never z-fight them), the far side of the globe
    // must be culled here instead: the camera is below the marker's tangent plane.
    vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
    if (!uFlat && dot(cameraPosition - wp, wp - modelMatrix[3].xyz) < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = aSize * uPixelRatio;
    vColor = aColor;
    #include <logdepthbuf_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uRing;
  varying vec3 vColor;
  void main() {
    // anti-aliased disc with a bold dark ring (outer ~17 % of the radius)
    float r = length(gl_PointCoord - 0.5);
    float aa = fwidth(r);
    float alpha = 1.0 - smoothstep(0.5 - aa, 0.5, r);
    if (alpha <= 0.001) discard;
    float fill = 1.0 - smoothstep(0.33 - aa, 0.33 + aa, r);
    gl_FragColor = vec4(mix(uRing, vColor, fill), alpha);
    #include <colorspace_fragment>
    #include <logdepthbuf_fragment>
  }
`;

/** Where a point is in the tileset's frame: ECEF, or the flat map's (lib/mapProjection.ts). */
function localPosition(d: DatasetMarker, height: number, flat: boolean, out: THREE.Vector3) {
  const lat = THREE.MathUtils.degToRad(d.lat), lon = THREE.MathUtils.degToRad(d.lon);
  return flat ? toMap(lon, lat, height, out) : WGS84_ELLIPSOID.getCartographicToPosition(lat, lon, height, out);
}
/** A dataset's radius there: the flat map is larger than the ground by its Mercator scale. */
const localRadius = (d: DatasetMarker, p: THREE.Vector3, flat: boolean) => (flat ? d.radius * mercScaleAt(p.y) : d.radius);

/** Fraction of the viewport height a sphere spans (Infinity when the camera is inside it). */
export function screenFraction(camera: THREE.Camera, center: THREE.Vector3, radius: number): number {
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
    const c = camera as THREE.OrthographicCamera;
    return radius / ((c.top - c.bottom) / (2 * c.zoom));
  }
  const dist = camera.position.distanceTo(center);
  if (dist <= radius) return Infinity;
  const fov = (camera as THREE.PerspectiveCamera).fov ?? 60;
  return radius / (dist * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
}

/** The shader's visibility rule, for picking. */
export function markerHidden(frac: number, loaded: boolean): boolean {
  return frac > MARKER_HIDE_ALWAYS_FRACTION || (loaded && frac > MARKER_HIDE_FRACTION);
}

export default function ThreeDatasetMarkers({ list, tilesRef, tooltip, onPick, loadedRef, flat = false }: {
  list: DatasetMarker[];
  tilesRef: React.MutableRefObject<TilesRendererImpl | null>;
  tooltip: TooltipChannel;
  onPick: (d: DatasetMarker) => void;
  /** Datasets with tiles on screen (see the file comment); absent = treat none as loaded. */
  loadedRef?: React.MutableRefObject<LoadedDatasets>;
  /** On the flat Mercator map: no horizon. */
  flat?: boolean;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  const points = useMemo(() => {
    const n = list.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), rad = new Float32Array(n), size = new Float32Array(n);
    const v = new THREE.Vector3(), c = new THREE.Color();
    list.forEach((d, i) => {
      localPosition(d, MARKER_LIFT_M, flat, v).toArray(pos, i * 3);
      // Picker-hidden datasets stay as small grey dots so they can be found and re-shown.
      c.set(markerColor(d)).toArray(col, i * 3);
      rad[i] = localRadius(d, v, flat);
      size[i] = d.inactive ? MARKER_INACTIVE_PX : MARKER_PX;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aRadius', new THREE.BufferAttribute(rad, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aLoaded', new THREE.BufferAttribute(new Float32Array(n), 1));
    const m = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: {
        uTanHalf: { value: 0.577 }, uHideFraction: { value: MARKER_HIDE_FRACTION }, uHideAlwaysFraction: { value: MARKER_HIDE_ALWAYS_FRACTION },
        uPixelRatio: { value: 1 }, uOrthoHalf: { value: 0 }, uFlat: { value: flat }, uRing: { value: new THREE.Color(MARKER_RING_COLOR) },
      },
      depthTest: false, depthWrite: false, transparent: true,   // composited on top: no z-fighting with the ground
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;          // positions span the globe; the shader does the culling
    p.matrixAutoUpdate = false;
    p.renderOrder = 1000;             // after everything else
    p.raycast = () => {};             // never a pivot target for the globe controls
    return p;
  }, [list, flat]);

  useEffect(() => () => { points.geometry.dispose(); (points.material as THREE.Material).dispose(); }, [points]);
  useEffect(() => { invalidate(); }, [points, invalidate]);

  // Follow the tileset group's transform, the camera's FOV and the loaded set. useFrame only runs
  // when something is being drawn anyway (frameloop="demand").
  const appliedVersion = useRef(-1);
  useEffect(() => { appliedVersion.current = -1; }, [points]);
  useFrame(() => {
    const g = tilesRef.current?.group;
    if (g) points.matrix.copy(g.matrixWorld);
    else points.matrix.identity();
    points.matrixWorld.copy(points.matrix);
    const u = (points.material as THREE.ShaderMaterial).uniforms;
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 60;
    u.uTanHalf.value = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    u.uPixelRatio.value = gl.getPixelRatio();
    u.uOrthoHalf.value = (orthoSpan(camera) ?? 0) / 2;
    const loaded = loadedRef?.current;
    if (loaded && loaded.version !== appliedVersion.current) {
      appliedVersion.current = loaded.version;
      const attr = points.geometry.getAttribute('aLoaded') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < list.length; i++) arr[i] = loaded.ids.has(list[i].id) ? 1 : 0;
      attr.needsUpdate = true;
    }
  });

  // Hover + click by projecting the markers to screen space: cheaper and more forgiving than raycasting
  // points, and it applies exactly the visibility rules the shader does.
  useEffect(() => {
    const dom = gl.domElement;
    const world = list.map((d) => localPosition(d, MARKER_LIFT_M, flat, new THREE.Vector3()));
    const radius = list.map((d, i) => localRadius(d, world[i], flat));
    const tmp = new THREE.Vector3(), ndc = new THREE.Vector3(), toCam = new THREE.Vector3(), centre = new THREE.Vector3();
    let raf = 0, down: { x: number; y: number; t: number } | null = null, current: DatasetMarker | null = null;

    function markerAt(x: number, y: number, w: number, h: number, reach = PICK_RADIUS_PX): DatasetMarker | null {
      const m = points.matrix;
      centre.setFromMatrixPosition(m);                    // the Earth's centre in world space
      const loaded = loadedRef?.current.ids;
      let best: DatasetMarker | null = null, bestD = reach;
      for (let i = 0; i < list.length; i++) {
        tmp.copy(world[i]).applyMatrix4(m);
        if (markerHidden(screenFraction(camera, tmp, radius[i]), !!loaded?.has(list[i].id))) continue;
        // behind the horizon: the camera is on the far side of the marker's tangent plane
        toCam.subVectors(camera.position, tmp);
        if (!flat && toCam.dot(tmp.clone().sub(centre)) < 0) continue;
        ndc.copy(tmp).project(camera);
        if (ndc.z > 1 || ndc.z < -1) continue;
        const d = Math.hypot((ndc.x + 1) / 2 * w - x, (1 - ndc.y) / 2 * h - y);
        if (d < bestD) { bestD = d; best = list[i]; }
      }
      return best;
    }
    function onMove(e: PointerEvent) {
      if (e.buttons || e.pointerType === 'touch') return;  // dragging the globe — not hovering
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = dom.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        current = markerAt(x, y, r.width, r.height);
        dom.style.cursor = current ? 'pointer' : '';
        tooltip.current?.(current ? { d: current, x, y, w: r.width, h: r.height } : null);
      });
    }
    function onDown(e: PointerEvent) { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; }   // a second finger: a pinch, not a tap
    function onUp(e: PointerEvent) {
      if (e.pointerType === 'touch') {                    // no hover before a tap: look under the finger now
        const r = dom.getBoundingClientRect();
        const tapped = down && e.isPrimary && e.timeStamp - down.t < TAP_MS && Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP_MOVE_PX
          ? markerAt(e.clientX - r.left, e.clientY - r.top, r.width, r.height, TOUCH_RADIUS_PX) : null;
        down = null;
        if (tapped) onPickRef.current(tapped);
        return;
      }
      if (down && current && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) onPickRef.current(current);
      down = null;
    }
    function onLeave() { current = null; dom.style.cursor = ''; tooltip.current?.(null); }
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('pointerleave', onLeave);
      onLeave();
    };
  }, [list, points, camera, gl, tooltip, loadedRef, flat]);

  return <primitive object={points} />;
}

/** Datasets inside the frustum and at least `minFraction` of the viewport tall. */
export function datasetsInView3d(list: DatasetMarker[], camera: THREE.Camera, groupMatrix: THREE.Matrix4 | null, minFraction: number, flat = false): string[] {
  camera.updateMatrixWorld();
  // The live clip planes are not the question (after framing a world mosaic, near sits at 200 km until
  // the controls' next tick): test against the view pyramid alone.
  const wide = camera.clone() as THREE.PerspectiveCamera;
  if (wide.isPerspectiveCamera) { wide.near = 1; wide.far = 1e9; wide.updateProjectionMatrix(); }
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(wide.projectionMatrix, camera.matrixWorldInverse));
  const sphere = new THREE.Sphere();
  const ids: string[] = [];
  for (const d of list) {
    localPosition(d, d.height, flat, sphere.center);
    sphere.radius = localRadius(d, sphere.center, flat);
    if (groupMatrix) sphere.center.applyMatrix4(groupMatrix);
    if (!frustum.intersectsSphere(sphere)) continue;
    if (screenFraction(camera, sphere.center, sphere.radius) >= minFraction) ids.push(d.id);
  }
  return ids;
}
