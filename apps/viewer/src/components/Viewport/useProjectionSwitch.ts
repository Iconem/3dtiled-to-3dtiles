/**
 * Globe ↔ flat map: the same place, scale and heading on both sides, with a crossfade between the two views.
 *
 * The two are separate scenes (a sphere's tiles are not a plane's), so nothing is bent from one into the other. On a
 * toggle: read the current view, keep a still of it over the canvas, mount the other scene at that view
 * (lib/flatView.ts), and fade the still out once the new scene has its tiles. A touch of the mouse or the wheel ends
 * the wait, and reduced-motion settings skip the fade.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { RootState } from '@react-three/fiber';

const MAX_WAIT_MS = 1500, FADE_MS = 350;

/** The first opaque background behind an element: the canvas is transparent where there is no ground. */
function backgroundOf(el: Element | null): string {
  for (let e = el; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor;
    if (c && c !== 'transparent' && !/, 0\)$|\/ 0\)$/.test(c)) return c;
  }
  return '#000';
}

export function useProjectionSwitch<V>({ flat, visible, capture, settled, root }: {
  flat: boolean;
  visible: boolean;
  capture: () => V | null;
  settled: () => boolean;
  root: RefObject<RootState | null>;
}) {
  const [shown, setShown] = useState<{ flat: boolean; start: V | null }>({ flat, start: null });
  const stillRef = useRef<HTMLCanvasElement>(null);
  const cancelRef = useRef<() => void>(() => {});
  const fns = useRef({ capture, settled });
  fns.current = { capture, settled };

  const holdStill = useCallback(() => {
    cancelRef.current();
    const still = stillRef.current, state = root.current;
    if (!still || !state) return;
    const src = state.gl.domElement;
    still.width = src.width; still.height = src.height;
    const ctx = still.getContext('2d');
    if (!ctx || !src.width || !src.height) return;
    ctx.fillStyle = backgroundOf(still.parentElement);
    ctx.fillRect(0, 0, still.width, still.height);
    // the drawing buffer is cleared after each frame is shown: draw one now and copy it before the browser does
    state.advance(performance.now());
    ctx.drawImage(src, 0, 0);
    still.getAnimations().forEach((a) => a.cancel());
    still.style.display = 'block';

    let raf = 0;
    const t0 = performance.now(), host = still.parentElement!;
    const done = () => { still.style.display = 'none'; still.width = still.height = 0; };
    const stop = () => { cancelAnimationFrame(raf); host.removeEventListener('pointerdown', fade, true); host.removeEventListener('wheel', fade, true); };
    function fade() {
      stop();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
      const a = still!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out' });
      a.onfinish = done;
    }
    const wait = () => {
      const t = performance.now() - t0;
      if (t > MAX_WAIT_MS || (t > 50 && fns.current.settled())) fade();
      else raf = requestAnimationFrame(wait);
    };
    raf = requestAnimationFrame(wait);
    host.addEventListener('pointerdown', fade, true);
    host.addEventListener('wheel', fade, true);
    cancelRef.current = () => { stop(); still.getAnimations().forEach((a) => a.cancel()); done(); };
  }, [root]);

  useLayoutEffect(() => {
    if (flat === shown.flat) return;
    const start = fns.current.capture();
    if (visible && start) holdStill();
    setShown({ flat, start });
  }, [flat, shown.flat, visible, holdStill]);
  useEffect(() => () => cancelRef.current(), []);

  return { shown, stillRef };
}
