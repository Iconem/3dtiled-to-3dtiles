/**
 * The occlusion plugin (lib/occlusionRefine.ts) is behind a URL flag, with no control in the side panel:
 *
 *   ?occlusion=measure        the ID pass and the verdicts run, nothing is capped, a small panel shows the counts
 *   ?occlusion=cap            occluded tiles stop refining
 *   &occ=delay,scale=0.25     its options, for trials: delay (wait for a first read before refining), scale, points
 *                             (the target's size with points), stride, k (reads before a tile is occluded), min (pixels),
 *                             boxes (the box verdict: with cap, a tile whose bounding box is hidden is held back before
 *                             it loads; with measure, only counted), quiet (no panel);
 *                             trials of the box verdict: boxes=mask (a hidden tile is left out under a REPLACE parent
 *                             too), boxes=points (points hide boxes too, not only meshes);
 *                             for trials on points: nobox (a tile of points is occluded on its pixels alone), noshrink
 *                             (the pass draws a refining tile's points at full size), realsize (points sized per
 *                             point from the octree, as native Potree leaves are, are drawn in the pass at that size and
 *                             not at their least)
 *
 * Read once, when the page loads.
 */
import type { OcclusionMode, OcclusionOptions, OcclusionStats } from './occlusionRefine';

type Flag = { mode: OcclusionMode; quiet: boolean; options: Partial<OcclusionOptions> };

function read(): Flag | null {
  if (typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search), mode = q.get('occlusion');
  if (mode !== 'measure' && mode !== 'cap') return null;
  const options: Partial<OcclusionOptions> = {};
  let quiet = false;
  for (const part of (q.get('occ') ?? '').split(',')) {
    const [key, value] = part.split('='), n = Number(value);
    if (key === 'delay') options.delayRefinement = value !== '0';
    else if (key === 'quiet') quiet = value !== '0';
    else if (key === 'boxes') { options.boxes = value !== '0'; if (value === 'mask') options.boxMask = true; if (value === 'points') options.boxPoints = true; }
    else if (key === 'nobox') options.pointBox = value === '0';
    else if (key === 'noshrink') options.shrinkPoints = value === '0';
    else if (key === 'realsize') options.realPointSize = value !== '0';
    else if (!Number.isFinite(n) || n <= 0) continue;
    else if (key === 'scale') options.scale = Math.min(1, n);
    else if (key === 'points') options.pointsScale = Math.min(1, n);
    else if (key === 'stride') options.stride = Math.round(n);
    else if (key === 'k') options.occludedAfter = Math.round(n);
    else if (key === 'min') options.minPixels = Math.round(n);
  }
  return { mode, quiet, options };
}

export const OCCLUSION: Flag | null = read();

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
let panel: HTMLPreElement | null = null;

/** The counts of the last read, in a corner of the page. */
export function showOcclusionStats(s: OcclusionStats) {
  if (!OCCLUSION || OCCLUSION.quiet || typeof document === 'undefined') return;
  if (!panel) {
    panel = document.createElement('pre');
    panel.id = 'occlusion-stats';
    panel.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;'
      + 'color:#e5e7eb;background:rgba(17,24,39,.78);border-radius:6px;pointer-events:none;white-space:pre';
    document.body.appendChild(panel);
  }
  const { frame: f, read: r, total: t } = s;
  panel.textContent = [
    `occlusion: ${s.mode}${s.active ? '' : ' (off: one camera only)'}   pass ${r.pass}  ${r.width ? `${r.width}×${r.height}` : 'no tile to draw yet'}`,
    r.width ? `drawn ${r.drawn} tiles, ${r.zeroPixel} without a pixel (${mb(r.zeroPixelBytes)} of ${mb(r.drawnBytes)})` : 'waiting for a tile with a mesh or points in view',
    `want to refine ${f.wantRefine}: hidden ${f.hidden} in ${f.hiddenTops} subtrees${s.mode === 'cap' ? `, capped ${f.capped}` : ''}${f.waiting ? `, waiting ${f.waiting}` : ''}${f.locked ? `, locked ${f.locked}` : ''}`,
    `below hidden: ${r.hiddenLoaded} loaded tiles, ${mb(r.hiddenLoadedBytes)}`,
    `loads ${t.loads} (${mb(t.loadBytes)}), avoidable ${t.avoidableLoads} (${mb(t.avoidableBytes)})`,
    ...(t.boxQueries ? [`boxes: ${t.boxQueries} tested, ${t.boxHidden} hidden; held back ${f.boxHeld}${s.mode === 'cap' ? ` (${f.boxLeftOut} left out)` : ' (if capped)'}, opened again ${t.boxReopens}`] : []),
    `flips ${t.flips}  closed ${t.collapses}  reopened ${t.reopens}`,
    `pass ${r.passMs.toFixed(1)} ms  read ${r.readMs.toFixed(0)} ms (${r.readFrames} frames)  decode ${r.decodeMs.toFixed(2)} ms`,
  ].join('\n');
}

export function hideOcclusionStats() {
  panel?.remove();
  panel = null;
}
