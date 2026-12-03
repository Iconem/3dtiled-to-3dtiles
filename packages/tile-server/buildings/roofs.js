/**
 * buildings/roofs.js — roofs that are not flat, from `roof_shape`, `roof_height`, `roof_direction` and
 * `roof_orientation`.
 *
 * Two families, both exact on the footprint's own outline (walls and roof always meet):
 *
 *   - **Planes.** A gabled, hipped, half-hipped, gambrel, mansard, saltbox, round or skillion roof is the lower
 *     envelope of a few planes: at every point the roof is as high as the lowest plane there. A gabled roof is two
 *     planes that rise from the long sides, a hipped roof adds two from the short sides, and so on. The planes are
 *     laid on the footprint's oriented bounding box, so they fit a rectangle exactly and stay sensible on a footprint
 *     that is nearly one. Each plane's part of the roof is the footprint cut by "this plane is the lowest", and the
 *     walls rise to the envelope along the outline, which makes the gable ends by itself.
 *   - **Fans.** A pyramidal, conical, dome or onion roof is the footprint shrunk towards its centroid in steps, up to
 *     an apex. It needs a footprint that sees its centroid from every edge (star-shaped).
 *
 *   - **Wings.** A ridge roof on an L, T, U, cross or courtyard footprint whose sides are square to each other: the
 *     footprint is cut into its largest rectangles (the wings), each wing gets its own ridge roof at one common pitch,
 *     and the roof is as high as the highest wing there. A wing's end that runs into another wing is hipped, which
 *     gives the valley inside the corner and the hip outside it; a free end keeps the shape's own end (a gable).
 *
 * A footprint that fits none (sides at odd angles under a ridge roof, a building cut at a tile edge) keeps a flat
 * roof. General footprints need a straight skeleton, which is a later step.
 */
import { ringArea, cleanRing } from './footprints.js';

/** Roof shapes built from planes on the bounding box, and from fans. Anything else is flat. */
export const RIDGE_SHAPES = new Set(['gabled', 'hipped', 'half_hipped', 'gambrel', 'mansard', 'saltbox', 'round']);
export const FAN_SHAPES = new Set(['pyramidal', 'cone', 'dome', 'onion']);
/** How much of its bounding box a footprint must fill to get a ridge roof. */
export const MIN_FILL = 0.8;

const TAN = (deg) => Math.tan((deg * Math.PI) / 180);
/** OSM spellings to ours. */
const ALIASES = { 'half-hipped': 'half_hipped', gable: 'gabled', hip: 'hipped', pyramid: 'pyramidal', conical: 'cone', lean_to: 'skillion', 'lean-to': 'skillion', barrel: 'round', spherical: 'dome' };
export const shapeOf = (props) => { const s = String(props.roof_shape ?? '').toLowerCase(); return ALIASES[s] ?? s; };

/** Convex hull of [x, y] points, counter-clockwise (monotone chain). */
export function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return half(pts).concat(half(pts.reverse()));
}

/**
 * The smallest rectangle around a ring: centre `c`, unit axes `u` (the long one) and `v`, half sizes `hl` ≥ `hw`,
 * and `fill`, the share of the rectangle the ring covers.
 */
export function boundingRectangle(ring) {
  const hull = convexHull(ring);
  let best = null;
  for (let i = 0, n = hull.length; i < n; i++) {
    const a = hull[i], b = hull[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) continue;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const p of hull) { const s = p[0] * ux + p[1] * uy, t = -p[0] * uy + p[1] * ux; if (s < s0) s0 = s; if (s > s1) s1 = s; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    const area = (s1 - s0) * (t1 - t0);
    if (!best || area < best.area) best = { area, ux, uy, s0, s1, t0, t1 };
  }
  if (!best) return null;
  const { ux, uy, s0, s1, t0, t1 } = best, sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
  const c = [sm * ux - tm * uy, sm * uy + tm * ux];
  let u = [ux, uy], v = [-uy, ux], hl = (s1 - s0) / 2, hw = (t1 - t0) / 2;
  if (hw > hl) { [u, v] = [v, [-u[0], -u[1]]]; [hl, hw] = [hw, hl]; }
  return { c, u, v, hl, hw, fill: best.area > 0 ? Math.abs(ringArea(ring)) / best.area : 0 };
}

/** A plane α·s + β·t + γ over a rectangle's own coordinates (s along u, t along v), as [a, b, c] over (e, n). */
function planeOn({ c, u, v }, alpha, beta, gamma) {
  const a = alpha * u[0] + beta * v[0], b = alpha * u[1] + beta * v[1];
  return [a, b, gamma - a * c[0] - b * c[1]];
}

/** The planes of a ridge roof of height H on a rectangle whose ridge runs along `u`. */
export function ridgePlanes(shape, box, H) {
  const { hl, hw } = box, P = (al, be, ga) => planeOn(box, al, be, ga);
  const gable = [P(0, -H / hw, H), P(0, H / hw, H)];
  const run = Math.min(hw, hl);            // a hip slopes like the main roof
  const hips = (lift) => [P(-H / run, 0, (H * hl) / run + lift), P(H / run, 0, (H * hl) / run + lift)];
  switch (shape) {
    case 'gabled': return gable;
    case 'hipped': return [...gable, ...hips(0)];
    case 'half_hipped': return [...gable, ...hips(H / 2)];                 // the hip only cuts the top half of the gable
    case 'saltbox': { const t0 = hw / 3; return [P(0, -H / (hw - t0), (H * hw) / (hw - t0)), P(0, H / (hw + t0), (H * hw) / (hw + t0))]; }
    case 'gambrel':                                                        // steep to 65 % of the height at half the width, then shallow
      return [P(0, (-1.3 * H) / hw, 1.3 * H), P(0, (1.3 * H) / hw, 1.3 * H), P(0, (-0.7 * H) / hw, H), P(0, (0.7 * H) / hw, H)];
    case 'mansard': { const r = run / 3; return [P(0, -H / r, (H * hw) / r), P(0, H / r, (H * hw) / r), P(-H / r, 0, (H * hl) / r), P(H / r, 0, (H * hl) / r), [0, 0, H]]; }
    case 'round':                                                          // a barrel: planes tangent to the arch
      return [20, 50, 80, 100, 130, 160].map((deg) => { const th = (deg * Math.PI) / 180; return P(0, (-H * Math.cos(th)) / (hw * Math.sin(th)), H / Math.sin(th)); });
    default: return null;
  }
}

/** Height of the envelope of `planes` at a point, never under 0. */
export function envelopeAt(planes, e, n) {
  let h = Infinity;
  for (const [a, b, c] of planes) { const f = a * e + b * n + c; if (f < h) h = f; }
  return h > 0 ? h : 0;
}

/**
 * Cut a ring by the half-plane a·e + b·n + c ≤ 0 (Sutherland–Hodgman). A point within `on` of the line is on it:
 * a cut that runs along a side of the ring must not see that side wander from one side to the other.
 */
function cutRing(ring, a, b, c, on = 0) {
  const out = [], side = (p) => { const f = a * p[0] + b * p[1] + c; return Math.abs(f) <= on ? 0 : f; };
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n], fp = side(p), fq = side(q);
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

/**
 * The faces of an envelope roof over a ring: one or more polygons per plane, each where that plane is the lowest.
 * @returns {{ring:number[][], plane:number[]}[]|null} null when the pieces do not add up to the footprint
 */
export function envelopeFaces(ring, planes) {
  const faces = [];
  let covered = 0;
  for (let i = 0; i < planes.length; i++) {
    let piece = ring;
    for (let j = 0; j < planes.length && piece.length >= 3; j++) {
      if (j === i) continue;
      const a = planes[i][0] - planes[j][0], b = planes[i][1] - planes[j][1], c = planes[i][2] - planes[j][2];
      if (Math.abs(a) < 1e-12 && Math.abs(b) < 1e-12) { if (c > 0 || (c === 0 && j < i)) piece = []; continue; }   // parallel: the lower one wins
      piece = cutRing(piece, a, b, c);
    }
    piece = piece.length >= 3 ? cleanRing(piece, 1e-6) : [];
    const area = piece.length ? ringArea(piece) : 0;
    if (area < 1e-4) continue;
    covered += area;
    faces.push({ ring: piece, plane: planes[i] });
  }
  const whole = Math.abs(ringArea(ring));
  return faces.length && Math.abs(covered - whole) <= 0.005 * whole ? faces : null;
}

/** Where along the edge p→q (0 to 1, ends left out) the lowest plane changes: the wall's top bends there. */
export function envelopeBreaks(planes, p, q) {
  const at0 = planes.map(([a, b, c]) => a * p[0] + b * p[1] + c), at1 = planes.map(([a, b, c]) => a * q[0] + b * q[1] + c);
  const ts = [];
  const scale = Math.max(1, ...at0.map(Math.abs), ...at1.map(Math.abs));
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
    const d0 = at0[i] - at0[j], d1 = at1[i] - at1[j];
    if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
      const t = d0 / (d0 - d1);
      if (t <= 1e-9 || t >= 1 - 1e-9) continue;
      const here = at0[i] + (at1[i] - at0[i]) * t;
      let low = Infinity;
      for (let k = 0; k < planes.length; k++) { const f = at0[k] + (at1[k] - at0[k]) * t; if (f < low) low = f; }
      if (here - low <= 1e-9 * scale) ts.push(t);
    }
  }
  // where the envelope meets the eave (a plane going under 0 is held at 0)
  ts.sort((x, y) => x - y);
  return ts.filter((t, k) => k === 0 || t - ts[k - 1] > 1e-9);
}

/** Whether every edge of a counter-clockwise ring sees the point from its inner side. */
export function isStarShaped(ring, [cx, cy], margin = 1e-6) {
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    if ((b[0] - a[0]) * (cy - a[1]) - (b[1] - a[1]) * (cx - a[0]) <= margin) return false;
  }
  return true;
}

/** Area centroid of a ring. */
export function centroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n], w = p[0] * q[1] - q[0] * p[1];
    a += w; cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w;
  }
  return a ? [cx / (3 * a), cy / (3 * a)] : ring[0].slice(0, 2);
}

/** The steps of a fan roof: [scale of the footprint about its centroid, share of the roof height], apex left out. */
export const FAN_PROFILES = {
  pyramidal: [[1, 0]],
  cone: [[1, 0]],
  dome: [0, 18, 36, 54, 72].map((d) => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]),
  onion: [[1, 0], [1.12, 0.16], [1.15, 0.3], [1.02, 0.46], [0.74, 0.6], [0.4, 0.72], [0.16, 0.84]],
};

const direction = (props) => { const d = Number(props.roof_direction); return Number.isFinite(d) && props.roof_direction != null ? [Math.sin((d * Math.PI) / 180), Math.cos((d * Math.PI) / 180)] : null; };

/**
 * The roof to build over one footprint, or null for a flat one.
 * @param {object} props the building's attributes
 * @param {number[][][]} rings the footprint in metres: outer ring counter-clockwise, then holes
 * @param {{total:number, explicit:boolean}} h the building's height above its base, and whether the source stated it
 *   (a stated height is to the top of the roof; a height guessed from floors is the walls', and the roof goes on top)
 * @returns {{shape:string, height:number, eave:number, planes?:number[][], fan?:{centre:number[], profile:number[][]}}|null}
 *   `eave`: wall height above the base; `height`: the roof's own, above the eave
 */
export function planRoof(props, rings, { total, explicit }) {
  const shape = shapeOf(props), outer = rings[0];
  const ridge = RIDGE_SHAPES.has(shape), fan = FAN_SHAPES.has(shape);
  if (!ridge && !fan && shape !== 'skillion') return null;
  if (rings.length > 1 && fan) return null;                           // a courtyard under one apex is not a roof
  const box = boundingRectangle(outer);
  if (!box || box.hw < 0.25) return null;

  // the roof's own height: stated, else from a usual pitch, and never most of the building
  const stated = Number(props.roof_height);
  const sized = (usual) => {
    let H = stated > 0 ? stated : usual;
    H = explicit || stated > 0 ? Math.min(H, total * (stated > 0 ? 0.9 : 0.45)) : Math.min(H, Math.max(total * 0.8, 2));
    const eave = explicit || stated > 0 ? total - H : total;
    return H >= 0.2 && eave >= 0 ? { height: H, eave } : null;
  };

  if (shape === 'skillion') {
    // the roof falls towards roof_direction; without one, across the short side
    const d = direction(props) ?? box.v;
    let s0 = Infinity, s1 = -Infinity;
    for (const p of outer) { const s = p[0] * d[0] + p[1] * d[1]; if (s < s0) s0 = s; if (s > s1) s1 = s; }
    if (s1 - s0 < 0.5) return null;
    const size = sized((s1 - s0) * TAN(12));
    if (!size) return null;
    const k = size.height / (s1 - s0);
    return { shape, ...size, planes: [[-k * d[0], -k * d[1], k * s1]] };
  }

  if (fan) {
    const centre = centroid(outer);
    if (!isStarShaped(outer, centre)) return null;
    const r = Math.sqrt(Math.abs(ringArea(outer)) / Math.PI);
    const size = sized(r * { pyramidal: TAN(35), cone: 1.2, dome: 0.8, onion: 1.6 }[shape]);
    return size ? { shape, ...size, fan: { centre, profile: FAN_PROFILES[shape] } } : null;
  }

  if (box.fill < MIN_FILL || rings.length > 1) {
    // not one rectangle: wings, when the footprint is made of rectangles
    const square = squareFrame(rings);
    const wings = square && wingsOf(rings, square);
    if (!wings) return null;
    const widest = Math.max(...wings.map((w) => Math.min(w.s1 - w.s0, w.t1 - w.t0) / 2));
    if (widest < 0.25) return null;
    const size = sized(shape === 'mansard' ? 3 : shape === 'round' ? widest * 0.5 : widest * TAN(32));
    if (!size) return null;
    return { shape, ...size, groups: wingGroups(shape, square, wings, size.height / widest) };
  }
  // the ridge runs along the long side, unless roof_orientation says across, or roof_direction (which the main
  // slope faces, so the ridge is square to it) fits the short side better
  let across = String(props.roof_orientation ?? '').toLowerCase() === 'across';
  const d = direction(props);
  if (d) across = Math.abs(d[0] * box.u[0] + d[1] * box.u[1]) > Math.abs(d[0] * box.v[0] + d[1] * box.v[1]);
  const frame = across ? { c: box.c, u: box.v, v: [-box.u[0], -box.u[1]], hl: box.hw, hw: box.hl } : box;
  const size = sized(shape === 'mansard' ? 3 : shape === 'round' ? frame.hw * 0.5 : frame.hw * TAN(32));
  if (!size) return null;
  return { shape, ...size, planes: ridgePlanes(shape, frame, size.height) };
}

const inRing = (ring, x, y) => {
  let inside = false;
  for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};

/**
 * The rectangle around a footprint that is turned like its sides: the direction most of the outline runs in, give or
 * take a quarter turn (the smallest rectangle around a cross sits at 45° to its arms). Same fields as boundingRectangle.
 */
export function squareFrame(rings) {
  let cs = 0, sn = 0;
  for (const ring of rings) for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const th = 4 * Math.atan2(dy, dx);
    cs += len * Math.cos(th); sn += len * Math.sin(th);
  }
  if (!cs && !sn) return null;
  const th = Math.atan2(sn, cs) / 4;
  let u = [Math.cos(th), Math.sin(th)], v = [-u[1], u[0]];
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const p of rings[0]) { const a = p[0] * u[0] + p[1] * u[1], b = p[0] * v[0] + p[1] * v[1]; if (a < s0) s0 = a; if (a > s1) s1 = a; if (b < t0) t0 = b; if (b > t1) t1 = b; }
  const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2, c = [sm * u[0] + tm * v[0], sm * u[1] + tm * v[1]];
  let hl = (s1 - s0) / 2, hw = (t1 - t0) / 2;
  if (hw > hl) { [u, v] = [v, [-u[0], -u[1]]]; [hl, hw] = [hw, hl]; }
  return hw > 0 ? { c, u, v, hl, hw } : null;
}

/** How far apart two sides must be to count as two (metres), and the most grid lines a footprint may have a side. */
const WING_SNAP = 0.5, WING_LINES = 10, WING_MAX = 8;

/**
 * The wings of a footprint made of rectangles: its largest rectangles, in the bounding rectangle's own coordinates
 * (s along `box.u`, t along `box.v`). The footprint's corners give a grid; a cell is in or out; a wing is a block of
 * cells that cannot grow. Each wing says whether its two ends (along its long side) are free: an end is free when
 * the footprint goes on neither past it nor beside it.
 * @returns {{s0:number, s1:number, t0:number, t1:number, alongS:boolean, freeLo:boolean, freeHi:boolean}[]|null}
 *   null when the footprint is not made of rectangles (within 6 % of its area), or of too many
 */
export function wingsOf(rings, box) {
  const local = rings.map((r) => r.map((p) => { const dx = p[0] - box.c[0], dy = p[1] - box.c[1]; return [dx * box.u[0] + dy * box.u[1], dx * box.v[0] + dy * box.v[1]]; }));
  // nine tenths of the outline must run along the frame, give or take 15°
  let total = 0, square = 0;
  for (const r of local) for (let i = 0, n = r.length; i < n; i++) {
    const ds = Math.abs(r[(i + 1) % n][0] - r[i][0]), dt = Math.abs(r[(i + 1) % n][1] - r[i][1]), len = Math.hypot(ds, dt);
    total += len;
    if (Math.min(ds, dt) <= 0.26 * len) square += len;
  }
  if (square < 0.9 * total) return null;
  const lines = (k) => {
    const vals = local.flat().map((p) => p[k]).sort((a, b) => a - b), out = [];
    let start = vals[0], last = vals[0], sum = 0, n = 0;
    for (const v of vals) { if (n && v - start > WING_SNAP) { out.push({ lo: start, hi: last, mid: sum / n }); start = v; sum = 0; n = 0; } sum += v; n++; last = v; }
    out.push({ lo: start, hi: last, mid: sum / n });
    return out;
  };
  // a line is where a few corners nearly agree: cells are told in from out at its middle, and a wing reaches to its
  // far side, so that the wings together cover a footprint whose sides are a little askew
  const Sl = lines(0), Tl = lines(1), S = Sl.map((l) => l.mid), T = Tl.map((l) => l.mid), ns = S.length - 1, nt = T.length - 1;
  if (ns < 1 || nt < 1 || ns + nt < 3 || S.length > WING_LINES || T.length > WING_LINES) return null;
  const cell = [];
  let cells = 0;
  for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) {
    const x = (S[i] + S[i + 1]) / 2, y = (T[j] + T[j + 1]) / 2;
    const inside = inRing(local[0], x, y) && !local.slice(1).some((h) => inRing(h, x, y));
    cell.push(inside);
    if (inside) cells += (S[i + 1] - S[i]) * (T[j + 1] - T[j]);
  }
  const area = rings.reduce((a, r, k) => a + (k ? -1 : 1) * Math.abs(ringArea(r)), 0);
  if (Math.abs(cells - area) > 0.1 * area) return null;
  const at = (i, j) => i >= 0 && i < ns && j >= 0 && j < nt && cell[i * nt + j];
  const full = (i0, i1, j0, j1) => { for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (!at(i, j)) return false; return true; };
  const none = (i0, i1, j0, j1) => { for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (at(i, j)) return false; return true; };
  const wings = [];
  for (let i0 = 0; i0 < ns; i0++) for (let i1 = i0; i1 < ns; i1++) for (let j0 = 0; j0 < nt; j0++) for (let j1 = j0; j1 < nt; j1++) {
    if (!full(i0, i1, j0, j1)) continue;
    if (full(i0 - 1, i0 - 1, j0, j1) || full(i1 + 1, i1 + 1, j0, j1) || full(i0, i1, j0 - 1, j0 - 1) || full(i0, i1, j1 + 1, j1 + 1)) continue;   // it can grow
    const w = { s0: Sl[i0].lo, s1: Sl[i1 + 1].hi, t0: Tl[j0].lo, t1: Tl[j1 + 1].hi };
    w.alongS = w.s1 - w.s0 >= w.t1 - w.t0;
    if (w.alongS) {
      w.freeLo = none(i0 - 1, i0 - 1, j0, j1) && !at(i0, j0 - 1) && !at(i0, j1 + 1);
      w.freeHi = none(i1 + 1, i1 + 1, j0, j1) && !at(i1, j0 - 1) && !at(i1, j1 + 1);
    } else {
      w.freeLo = none(i0, i1, j0 - 1, j0 - 1) && !at(i0 - 1, j0) && !at(i1 + 1, j0);
      w.freeHi = none(i0, i1, j1 + 1, j1 + 1) && !at(i0 - 1, j1) && !at(i1 + 1, j1);
    }
    wings.push(w);
    if (wings.length > WING_MAX) return null;
  }
  return wings.length >= 2 ? wings : null;
}

/** As steep as a wall: the plane that stands for a gable end, so that a wing's roof ends at its own end. */
const STEEP = 50;
/** Shapes whose planes already close both ends of the ridge. */
const CLOSED_ENDS = new Set(['hipped', 'mansard']);

/**
 * The roof of each wing as planes: the shape's own on the wing's rectangle at pitch `k` (rise over half the width),
 * a hip at that pitch on an end that runs into another wing, and a plane as steep as a wall on a free end.
 * @returns {{planes:number[][], steep:boolean[], rect:number[][]}[]} per wing; `steep` marks the planes that are walls
 */
export function wingGroups(shape, box, wings, k) {
  return wings.map((w) => {
    const sm = (w.s0 + w.s1) / 2, tm = (w.t0 + w.t1) / 2;
    const c = [box.c[0] + sm * box.u[0] + tm * box.v[0], box.c[1] + sm * box.u[1] + tm * box.v[1]];
    const frame = w.alongS ? { c, u: box.u, v: box.v, hl: (w.s1 - w.s0) / 2, hw: (w.t1 - w.t0) / 2 }
      : { c, u: box.v, v: [-box.u[0], -box.u[1]], hl: (w.t1 - w.t0) / 2, hw: (w.s1 - w.s0) / 2 };
    const { u, v, hl, hw } = frame;
    const planes = ridgePlanes(shape, frame, k * hw), steep = planes.map(() => false);
    if (!CLOSED_ENDS.has(shape)) for (const [free, sign] of [[w.freeLo, -1], [w.freeHi, 1]]) {
      const slope = free ? STEEP : k;
      planes.push(planeOn(frame, -sign * slope, 0, slope * hl)); steep.push(free);
    }
    const corner = (a, b) => [c[0] + a * hl * u[0] + b * hw * v[0], c[1] + a * hl * u[1] + b * hw * v[1]];
    return { planes, steep, rect: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] };
  });
}

/** Height of a wings roof at a point: the highest wing there, never under 0. */
export function wingsAt(groups, e, n) {
  let top = 0;
  for (const g of groups) { let h = Infinity; for (const [a, b, c] of g.planes) { const f = a * e + b * n + c; if (f < h) h = f; } if (h > top) top = h; }
  return top;
}

const FLAT_TOL = 1e-9, TIE_TOL = 1e-6, ON_TOL = 1e-7;
/** The half-plane "left of p→q" as [a, b, c] with a·e + b·n + c ≤ 0 inside. */
const leftOf = (p, q) => [q[1] - p[1], -(q[0] - p[0]), (q[0] - p[0]) * p[1] - (q[1] - p[1]) * p[0]];
/** Cut by a·e + b·n + c ≤ 0, where the three may all be near 0: then `tie` says whether everything is kept. */
function cutBy(ring, [a, b, c], tie) {
  if (Math.abs(a) < FLAT_TOL && Math.abs(b) < FLAT_TOL) return c < -TIE_TOL || (Math.abs(c) <= TIE_TOL && tie) ? ring : [];
  return cutRing(ring, a, b, c, ON_TOL);
}
/**
 * A ring less a convex set given as half-planes (each [a, b, c], inside where it is ≤ 0): the pieces outside it.
 * `tie`: whether a half-plane that is 0 everywhere counts as inside.
 */
function without(ring, halves, tie) {
  const out = [];
  let rest = ring;
  for (const h of halves) {
    if (Math.abs(h[0]) < FLAT_TOL && Math.abs(h[1]) < FLAT_TOL) {
      if (h[2] < -TIE_TOL || (Math.abs(h[2]) <= TIE_TOL && tie)) continue;   // inside this one everywhere
      return [ring];                                                           // outside everywhere: nothing to take off
    }
    const outside = cutRing(rest, -h[0], -h[1], -h[2], ON_TOL);
    if (outside.length >= 3 && Math.abs(ringArea(outside)) > 1e-7) out.push(outside);
    rest = cutRing(rest, h[0], h[1], h[2], ON_TOL);
    if (rest.length < 3) break;
  }
  return out;
}

/**
 * A ring that touches itself, as the loops it is made of. Cutting a footprint that is not convex can leave two
 * pieces joined by a seam that goes out and comes back; triangulated as one ring, the seam would be filled.
 */
export function simpleLoops(ring, tol = 1e-6) {
  for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) {
    if (Math.abs(ring[i][0] - ring[j][0]) <= tol && Math.abs(ring[i][1] - ring[j][1]) <= tol) {
      return [...simpleLoops(ring.slice(i, j), tol), ...simpleLoops([...ring.slice(0, i), ...ring.slice(j)], tol)];
    }
  }
  return ring.length >= 3 ? [ring] : [];
}

/**
 * The faces of a wings roof over a footprint: per wing and per plane, where that plane is the wing's lowest and
 * the wing the highest.
 * @returns {{ring:number[][], plane:number[], steep:boolean}[]|null} null when the pieces do not add up to the footprint
 */
export function wingFaces(rings, groups) {
  const outer = rings[0], faces = [];
  const whole = rings.reduce((a, r, k) => a + (k ? -1 : 1) * Math.abs(ringArea(r)), 0);
  let covered = 0;
  const keep = (convex, plane, steep) => {
    let piece = outer;
    for (let k = 0, n = convex.length; k < n && piece.length >= 3; k++) piece = cutRing(piece, ...leftOf(convex[k], convex[(k + 1) % n]), ON_TOL);
    for (const loop of piece.length >= 3 ? simpleLoops(cleanRing(piece, 1e-4)) : []) {
      const area = Math.abs(ringArea(loop));
      if (area < 1e-4) continue;
      covered += area;
      faces.push({ ring: loop, plane, steep });
    }
  };
  groups.forEach((g, gi) => g.planes.forEach((plane, i) => {
    let piece = g.rect;
    for (let j = 0; j < g.planes.length && piece.length >= 3; j++) {
      if (j !== i) piece = cutBy(piece, [plane[0] - g.planes[j][0], plane[1] - g.planes[j][1], plane[2] - g.planes[j][2]], i < j);
    }
    if (piece.length >= 3) piece = cutBy(piece, [-plane[0], -plane[1], -plane[2]], true);
    let pieces = piece.length >= 3 ? [piece] : [];
    groups.forEach((h, hi) => {
      // where wing h is higher than this plane: under every one of its planes
      if (hi !== gi) pieces = pieces.flatMap((q) => without(q, h.planes.map((p) => [plane[0] - p[0], plane[1] - p[1], plane[2] - p[2]]), hi < gi));
    });
    for (const q of pieces) keep(q, plane, g.steep[i]);
  }));
  // the wings cover the footprint (wingsOf), so nothing is left over; a footprint they do not cover keeps a flat roof
  if (!(faces.length && Math.abs(covered - whole) <= 0.02 * whole)) return null;
  // a corner of one piece that lies along a side of another: give that side the corner too, so the two meet point to point
  const corners = faces.flatMap((f) => f.ring);
  for (const f of faces) f.ring = withPointsOn(f.ring, corners);
  return faces;
}

/** A ring with every one of `points` that lies inside one of its sides added to that side. */
export function withPointsOn(ring, points, tol = 1e-4) {
  const out = [];
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
    out.push(p);
    if (len < 2 * tol) continue;
    const on = [];
    for (const c of points) {
      const t = ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / (len * len);
      if (t * len <= tol || (1 - t) * len <= tol) continue;
      if (Math.abs((c[0] - p[0]) * dy - (c[1] - p[1]) * dx) / len <= tol) on.push([t, c]);
    }
    on.sort((a, b) => a[0] - b[0]);
    let last = -1;
    for (const [t] of on) { if ((t - last) * len > tol) { out.push([p[0] + dx * t, p[1] + dy * t]); last = t; } }
  }
  return out;
}

/** Where along p→q (0 to 1, ends left out) the given points lie. */
function alongEdge(p, q, points, tol = 1e-4) {
  const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), ts = [];
  if (len < 2 * tol) return ts;
  for (const c of points) {
    const t = ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / (len * len);
    if (t * len > tol && (1 - t) * len > tol && Math.abs((c[0] - p[0]) * dy - (c[1] - p[1]) * dx) / len <= tol) ts.push(t);
  }
  return ts;
}

/** Where along the edge p→q (0 to 1, ends left out) the top of the wall under a wings roof bends. */
export function wingBreaks(groups, p, q) {
  const planes = [[0, 0, 0], ...groups.flatMap((g) => g.planes)];
  const at0 = planes.map(([a, b, c]) => a * p[0] + b * p[1] + c), at1 = planes.map(([a, b, c]) => a * q[0] + b * q[1] + c);
  const ts = [];
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
    const d0 = at0[i] - at0[j], d1 = at1[i] - at1[j];
    if (!((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0))) continue;
    const t = d0 / (d0 - d1);
    if (t <= 1e-9 || t >= 1 - 1e-9) continue;
    const here = at0[i] + (at1[i] - at0[i]) * t;
    if (Math.abs(here - wingsAt(groups, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)) <= 1e-6 * Math.max(1, Math.abs(here))) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  return ts.filter((t, k) => k === 0 || t - ts[k - 1] > 1e-9);
}

/**
 * The faces of a planned roof and of the walls under it, in the building's frame.
 * @param {number[][][]} rings the footprint (see planRoof)
 * @param {object} roof from planRoof
 * @param {number} bottom height of the building's base
 * @returns {{roof:{rings:number[][][], normal:number[], fan?:boolean}[], walls:{a:number[], b:number[], tops:number[][]}[]}|null}
 *   `roof`: flat polygons of [e, n, h] (a fan's are triangles and quads to take as they come, the others are to be
 *   triangulated seen from above); `walls`: per footprint edge a→b, the [e, n, h] points of its top from a to b;
 *   null when the roof cannot be built on this footprint
 */
export function roofFaces(rings, roof, bottom) {
  const eave = bottom + roof.eave, faces = [], walls = [];
  if (roof.groups) {
    const pieces = wingFaces(rings, roof.groups);
    if (!pieces) return null;
    const corners = pieces.flatMap((f) => f.ring);
    for (const ring of rings) for (let i = 0, n = ring.length; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n];
      // the wall's top bends where the roof does, and has a point wherever a piece of the roof has a corner on it
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]), apart = 1e-4 / Math.max(len, 1e-4);   // points a tenth of a millimetre apart are one
      const ts = [...wingBreaks(roof.groups, p, q), ...alongEdge(p, q, corners)].sort((x, y) => x - y)
        .filter((t, k, all) => t > apart && t < 1 - apart && (k === 0 || t - all[k - 1] > apart));
      const tops = [0, ...ts, 1].map((t) => { const e = p[0] + (q[0] - p[0]) * t, nn = p[1] + (q[1] - p[1]) * t; return [e, nn, eave + wingsAt(roof.groups, e, nn)]; });
      walls.push({ a: p, b: q, tops, dips: true });
    }
    // and the other way round: a piece of roof gets the points of the walls' tops that lie on its sides
    const bends = walls.flatMap((w) => w.tops.slice(1, -1));
    for (const { ring, plane: [a, b, c], steep } of pieces) {
      const len = Math.hypot(a, b, 1);
      faces.push({ rings: [(bends.length ? withPointsOn(ring, bends) : ring).map((p) => [p[0], p[1], eave + Math.max(0, a * p[0] + b * p[1] + c)])], normal: [-a / len, -b / len, 1 / len], wall: steep, keepPoints: true });
    }
    return { roof: faces, walls };
  }
  if (roof.planes) {
    // one plane (skillion) needs no cutting, so holes are fine there; several planes mean a ring without holes
    const single = roof.planes.length === 1;
    const pieces = single ? [{ rings, plane: roof.planes[0] }] : envelopeFaces(rings[0], roof.planes)?.map((f) => ({ rings: [f.ring], plane: f.plane }));
    if (!pieces) return null;
    for (const { rings: rs, plane: [a, b, c] } of pieces) {
      const len = Math.hypot(a, b, 1);
      faces.push({ rings: rs.map((r) => r.map((p) => [p[0], p[1], eave + Math.max(0, a * p[0] + b * p[1] + c)])), normal: [-a / len, -b / len, 1 / len] });
    }
    for (const ring of rings) for (let i = 0, n = ring.length; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n];
      const tops = [0, ...envelopeBreaks(roof.planes, p, q), 1].map((t) => { const e = p[0] + (q[0] - p[0]) * t, nn = p[1] + (q[1] - p[1]) * t; return [e, nn, eave + envelopeAt(roof.planes, e, nn)]; });
      walls.push({ a: p, b: q, tops });
    }
    return { roof: faces, walls };
  }
  // a fan: the footprint shrunk towards its centroid, step by step, then closed on the apex
  const ring = rings[0], [cx, cy] = roof.fan.centre, steps = roof.fan.profile;
  const level = ([s, h]) => ring.map((p) => [cx + (p[0] - cx) * s, cy + (p[1] - cy) * s, eave + h * roof.height]);
  const apex = [cx, cy, eave + roof.height];
  const normalOf = (p, q, r) => {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    return len > 1e-12 ? [nx / len, ny / len, nz / len] : null;
  };
  let low = level(steps[0]);
  for (let k = 1; k <= steps.length; k++) {
    const high = k < steps.length ? level(steps[k]) : null;
    for (let i = 0, n = ring.length; i < n; i++) {
      const j = (i + 1) % n, pts = high ? [low[i], low[j], high[j], high[i]] : [low[i], low[j], apex];
      const normal = normalOf(pts[0], pts[1], pts[2]);
      if (normal) faces.push({ rings: [pts], normal, fan: true });
    }
    if (high) low = high;
  }
  for (let i = 0, n = ring.length; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; walls.push({ a, b, tops: [[a[0], a[1], eave], [b[0], b[1], eave]] }); }
  return { roof: faces, walls };
}
