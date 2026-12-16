/**
 * The camera schemes of the "Controls mode" select, shared by the globe and the flat map.
 *
 * `auto` is the scheme to look around from far away (GlobeControls on the globe, EnvironmentControls on the flat map,
 * both "drag the ground") and Orbit near the ground. Orbit, Trackball and Fly are the same code in both scenes; what
 * differs is the vertical (the ellipsoid's normal, or +Z) and how a height above the ground is read. Each scene gives
 * those as a `ControlSpace`, and mounts its own far scheme.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { FlyControls, OrbitControls, TrackballControls } from '@react-three/drei';
import * as THREE from 'three';
import { useViewerStore } from '@/state/store';
import { flight } from '@/lib/motionLod';

/** "Auto": camera height above the ground (m) at which it changes scheme, and how long after the last wheel step. */
const AUTO_ORBIT_BELOW = 3000;
const AUTO_FAR_ABOVE = 6000;
const AUTO_SETTLE_MS = 180;
/** Trackball stops this close to the zenith and the nadir. */
const POLE = THREE.MathUtils.degToRad(2);
const POLE_COS = Math.cos(POLE);

export type Scheme = 'globe' | 'env' | 'orbit' | 'trackball' | 'fly';

export interface ControlSpace {
  /** The scheme "Auto" uses from far away. */
  far: 'globe' | 'env';
  /** The vertical at a point. */
  verticalAt: (point: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3;
  /** Metres from the camera to the ground under it; null away from the Earth (a local scene), where Auto is Orbit. */
  heightAboveGround: () => number | null;
  /** What is in the middle of the screen, if anything. */
  lookedAt: () => THREE.Vector3 | null;
  /** Scene units per metre at the camera (default 1). */
  unitsPerMetre?: () => number;
  /** How far off the vertical a view from straight above is turned for Orbit, in radians. */
  offNadir: number;
}

const horizontal = new THREE.Vector3(), eye = new THREE.Vector3();

/**
 * Orbit and Trackball aim the camera at their target with the vertical as up. Straight above it the two are parallel and
 * the heading is lost: move `position` off the vertical by `angle`, on the side that keeps `screenUp` up on screen.
 */
export function keepHeading(position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3, screenUp: THREE.Vector3, angle: number) {
  eye.subVectors(position, target);
  const r = eye.length(), cos = eye.dot(up) / r;
  if (!(Math.abs(cos) > Math.cos(angle))) return;
  horizontal.copy(screenUp).addScaledVector(up, -screenUp.dot(up)).normalize();
  if (horizontal.lengthSq() < 0.5) return;
  const side = Math.sign(cos);
  position.copy(target).addScaledVector(up, side * Math.cos(angle) * r).addScaledVector(horizontal, -side * Math.sin(angle) * r);
}

/** The least angle off the vertical for a scheme with a target. */
export const offNadirOf = (controls: any, least: number) => (controls && 'dynamicDampingFactor' in controls ? Math.max(least, POLE * 1.02) : least);

export function useControlSchemes({ controlsRef, lastPivotRef, space }: {
  controlsRef: MutableRefObject<any>;
  lastPivotRef: MutableRefObject<THREE.Vector3 | null>;
  space: ControlSpace;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const fov = useViewerStore((s) => s.fov);
  const spaceRef = useRef(space);
  spaceRef.current = space;
  const verticalAt = useCallback((p: THREE.Vector3, out: THREE.Vector3) => spaceRef.current.verticalAt(p, out), []);

  // 'auto' resolves to a real scheme by height (autoSwitch): everything else keys off the scheme actually mounted, so a
  // switch behaves like the user picking it in the sidebar. The flat map has no Globe: that setting is its map scheme,
  // and the setting itself is kept for the globe.
  const setting = useViewerStore((s) => s.controlMode);
  const [near, setNear] = useState(false);
  const scheme: Scheme = setting === 'auto' ? (near ? 'orbit' : space.far) : setting === 'globe' ? space.far : setting;

  // Controls "Auto": the far scheme from far away (drag the ground), Orbit near the ground (turn around what is
  // on screen). Two thresholds so a zoom hovering around one doesn't flip back and forth, measured from
  // the ground where the terrain is known. Never mid-gesture or mid-flight: the switch waits for the
  // pointer to be released and the wheel to settle, then happens on a frame queued for it.
  const autoInput = useRef({ pressed: false, lastWheel: 0 });
  useEffect(() => {
    if (setting !== 'auto') return;
    const dom = gl.domElement, input = autoInput.current;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => { if (timer) clearTimeout(timer); timer = setTimeout(invalidate, AUTO_SETTLE_MS + 20); };
    const down = () => { input.pressed = true; };
    const up = () => { input.pressed = false; later(); };
    const wheel = () => { input.lastWheel = performance.now(); later(); };
    dom.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    dom.addEventListener('wheel', wheel, { passive: true });
    return () => { if (timer) clearTimeout(timer); dom.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); dom.removeEventListener('wheel', wheel); };
  }, [setting, gl, invalidate]);
  useEffect(() => { if (setting === 'auto') invalidate(); }, [setting, invalidate]);

  /** Called by the scene on every frame. */
  const autoSwitch = () => {
    if (setting !== 'auto') return;
    const input = autoInput.current;
    if (input.pressed || flight.active || performance.now() - input.lastWheel < AUTO_SETTLE_MS) return;
    const { heightAboveGround, lookedAt, unitsPerMetre, offNadir } = spaceRef.current;
    const height = heightAboveGround();
    const next = height === null || height < AUTO_ORBIT_BELOW ? true : height > AUTO_FAR_ABOVE ? false : near;
    if (next === near) return;
    if (next && height !== null) {
      // Orbit turns around its target and re-aims the camera at it, so the target goes under the
      // centre of the screen. Near-nadir (how one arrives from space) its up vector is parallel to the
      // view and the heading would be arbitrary: a small tilt keeps the one on screen.
      const reach = Math.max(height, 10) * (unitsPerMetre?.() ?? 1);
      const hit = lookedAt();
      const view = camera.getWorldDirection(new THREE.Vector3());
      const target = hit && hit.distanceTo(camera.position) < reach * 20 ? hit.clone() : camera.position.clone().addScaledVector(view, reach * 2);
      keepHeading(camera.position, target, verticalAt(target, new THREE.Vector3()), new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), offNadir);
      (lastPivotRef.current ??= new THREE.Vector3()).copy(target);
    }
    setNear(next);
  };

  // Trackball and Fly keep the camera level, like Orbit: neither has an up vector of its own
  // (Trackball rotates camera.up with every drag, Fly composes pitch and yaw in the camera's own frame),
  // so the roll they accumulate is removed after each of their updates. The vertical is the space's
  // (at the trackball target, at the fly camera). Trackball
  // also stops 2° short of the zenith and nadir instead of rolling over the pole.
  const levelTmp = useMemo(() => ({ up: new THREE.Vector3(), v: new THREE.Vector3(), h: new THREE.Vector3(), prevH: new THREE.Vector3(), hasPrev: false }), []);
  const levelTrackball = useCallback(() => {
    const c = controlsRef.current;
    if (!c?.target) return;
    const { up, v, h, prevH } = levelTmp;
    verticalAt(c.target, up);
    v.subVectors(camera.position, c.target);                     // eye, target → camera
    const r = v.length();
    if (r === 0) return;
    const cos = v.dot(up) / r;
    h.copy(v).addScaledVector(up, -v.dot(up));                  // horizontal part of the eye
    const crossed = levelTmp.hasPrev && h.dot(prevH) < 0 && Math.abs(cos) > 0.5;   // went over a pole
    if (Math.abs(cos) > POLE_COS || crossed || h.lengthSq() < 1e-12) {
      if (!levelTmp.hasPrev) return;
      const sgn = Math.sign(cos) || 1;
      v.copy(up).multiplyScalar(sgn * POLE_COS).addScaledVector(prevH, Math.sqrt(1 - POLE_COS * POLE_COS)).multiplyScalar(r);
      camera.position.copy(c.target).add(v);
    } else { prevH.copy(h).normalize(); levelTmp.hasPrev = true; }
    camera.up.copy(up);
    camera.lookAt(c.target);
  }, [camera, controlsRef, levelTmp, verticalAt]);
  const levelFly = useCallback(() => {
    const { up, v, h } = levelTmp;
    verticalAt(camera.position, up);
    v.set(0, 0, -1).applyQuaternion(camera.quaternion);          // forward
    const cos = v.dot(up);
    if (Math.abs(cos) > 0.999) {                                 // straight up or down: heading from the camera's own up
      h.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(-Math.sign(cos));
      h.addScaledVector(up, -h.dot(up)).normalize();
      v.copy(up).multiplyScalar(Math.sign(cos) * 0.999).addScaledVector(h, Math.sqrt(1 - 0.999 * 0.999));
    }
    camera.up.copy(up);
    camera.lookAt(h.copy(camera.position).add(v));
  }, [camera, levelTmp, verticalAt]);
  useEffect(() => { levelTmp.hasPrev = false; }, [scheme, levelTmp]);

  // Trackball turns and zooms in its per-frame update only, and asks for no frame when the pointer or the wheel
  // moves: with the demand frameloop it did not react at all. Once moving, its change events keep the frames coming.
  useEffect(() => {
    if (scheme !== 'trackball') return;
    const dom = gl.domElement;
    const move = (e: PointerEvent) => { if (e.buttons) invalidate(); };
    const kick = () => invalidate();
    dom.addEventListener('pointerdown', kick);
    window.addEventListener('pointermove', move);
    dom.addEventListener('wheel', kick, { passive: true });
    return () => { dom.removeEventListener('pointerdown', kick); window.removeEventListener('pointermove', move); dom.removeEventListener('wheel', kick); };
  }, [scheme, gl, invalidate]);

  // Fly controls move the camera while a key is held, from their own per-frame update: with the
  // demand frameloop no frame would come, so the loop runs continuously in fly mode only.
  const setFrameloop = useThree((s) => s.setFrameloop);
  useEffect(() => { setFrameloop(scheme === 'fly' ? 'always' : 'demand'); return () => setFrameloop('demand'); }, [scheme, setFrameloop]);

  // Fly look. three's FlyControls maps the cursor's ABSOLUTE offset from the viewport centre to a rotation
  // RATE: the view keeps turning as long as the cursor is off centre, and where a drag ends sets the heading
  // ("the camera is attached to the mouse"). Mouse-look instead: its pointer handlers are swapped for ones that
  // turn the camera by the cursor's movement since the last event, one pixel of drag for one pixel of view
  // (yaw about the local vertical, pitch about the camera's right axis, short of the poles). The keyboard
  // (W A S D, R F, arrows) still goes through FlyControls.update().
  useEffect(() => {
    const c = controlsRef.current;
    if (scheme !== 'fly' || !c || !('movementSpeed' in c) || !c.domElement) return;
    const el: HTMLElement = c.domElement;
    for (const [ev, h] of [['pointermove', c._onPointerMove], ['pointerdown', c._onPointerDown], ['pointerup', c._onPointerUp], ['pointercancel', c._onPointerCancel]] as const) if (h) el.removeEventListener(ev, h);
    let dragging = false, lx = 0, ly = 0;
    const up = new THREE.Vector3(), right = new THREE.Vector3(), fwd = new THREE.Vector3(), q = new THREE.Quaternion();
    const down = (e: PointerEvent) => { if (e.button !== 0) return; dragging = true; lx = e.clientX; ly = e.clientY; el.setPointerCapture?.(e.pointerId); };
    const stop = (e: PointerEvent) => { if (!dragging) return; dragging = false; if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      if (!dx && !dy) return;
      const perPx = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov ?? fov) / Math.max(1, el.clientHeight);
      verticalAt(camera.position, up);
      camera.quaternion.premultiply(q.setFromAxisAngle(up, -dx * perPx));                 // drag right: look right
      fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      right.crossVectors(fwd, up).normalize();
      const cur = Math.asin(THREE.MathUtils.clamp(fwd.dot(up), -1, 1));
      const lim = THREE.MathUtils.degToRad(89);
      const want = THREE.MathUtils.clamp(cur - dy * perPx, -lim, lim);                     // drag up: look up
      camera.quaternion.premultiply(q.setFromAxisAngle(right, want - cur));
      levelFly();
      invalidate();
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
    // Keys by physical position (event.code), so W A S D is Z Q S D on an AZERTY keyboard; Q and E (A and E there)
    // fly down and up like R and F, instead of FlyControls' roll, which levelFly undoes anyway. Registered after
    // FlyControls' own window listeners, so this runs last and overrides its roll.
    const vertical = (e: KeyboardEvent, on: number) => {
      if (e.code !== 'KeyQ' && e.code !== 'KeyE') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const ms = c._moveState;
      if (!ms) return;
      if (e.code === 'KeyQ') ms.down = on; else ms.up = on;
      ms.rollLeft = 0; ms.rollRight = 0;
      c._updateMovementVector?.(); c._updateRotationVector?.();
    };
    const keyDown = (e: KeyboardEvent) => vertical(e, 1), keyUp = (e: KeyboardEvent) => vertical(e, 0);
    window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp);
    return () => {
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp);
    };
  }, [scheme, camera, controlsRef, fov, invalidate, levelFly, verticalAt]);

  return { scheme, autoSwitch, levelTrackball, levelFly };
}

/**
 * Orbit, Trackball and Fly. The scene mounts Globe and Environment itself.
 *
 * makeDefault registers the controls as R3F's `state.controls`, as GlobeControls/EnvironmentControls already do
 * unconditionally (see 3d-tiles-renderer's ControlsBaseComponent). drei's own <TransformControls> (the crop/tileset
 * gizmos) listens for exactly that and auto-pauses `state.controls.enabled` while a gizmo handle is being dragged, so
 * they stop fighting over the same pointer drag ("clicking the gizmo should pause the control") — no extra wiring
 * needed once every control scheme is registered the same way.
 */
export function GroundSchemes({ controlsRef, schemes: { scheme, levelTrackball, levelFly } }: {
  controlsRef: MutableRefObject<any>;
  schemes: Pick<ReturnType<typeof useControlSchemes>, 'scheme' | 'levelTrackball' | 'levelFly'>;
}) {
  // MIDDLE off: the middle-drag zoom is ours (toward the clicked point, drag down = in); OrbitControls'
  // own dolly on the same button went the other way at the same time
  if (scheme === 'orbit') return <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.3} mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: undefined, RIGHT: THREE.MOUSE.PAN }} />;
  // rotation about the target at trackball speed, kept level (levelTrackball); MIDDLE off as above
  if (scheme === 'trackball') return <TrackballControls ref={controlsRef} makeDefault rotateSpeed={2.5} zoomSpeed={1.2} panSpeed={0.8} dynamicDampingFactor={0.15} onChange={levelTrackball} mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: undefined as any, RIGHT: THREE.MOUSE.PAN }} />;
  // WASD / R F and drag to look, kept level (levelFly, so Q E roll does nothing); the scene sets the speed from the
  // height above ground on every frame
  if (scheme === 'fly') return <FlyControls ref={controlsRef} makeDefault dragToLook movementSpeed={100} rollSpeed={0.25} onChange={levelFly} />;
  return null;
}
