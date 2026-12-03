// Roofs that are not flat: the bounding rectangle, the lower envelope of planes, fans, and the whole building as a
// closed solid whose roof meets its walls. Synthetic footprints only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ringArea } from './footprints.js';
import { buildTileMesh, localPolygon, tileFrame, triangulateAll } from './mesh.js';
import { boundingRectangle, convexHull, ridgePlanes, envelopeAt, envelopeFaces, envelopeBreaks, isStarShaped, centroid, planRoof, shapeOf, RIDGE_SHAPES, FAN_SHAPES, squareFrame, wingsOf, wingsAt, withPointsOn, simpleLoops } from './roofs.js';
import { TILE, UNITS_PER_M, rect, feature, trianglesOf, solidChecks } from './test-helpers.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} is not within ${tol} of ${b}`);
/** One building standing 3 m above the ground (so that it has a base and is a closed solid), 12 m high above that base. */
const build = (ring, props, opts = {}) => buildTileMesh({ features: [feature([[ring]], { height: 15, min_height: 3, ...props })], extent: 4096 }, { ...TILE, ...opts });
/** The top of a mesh: its highest vertices, how far apart they are, and the direction they run in (east, north). */
function ridgeOf(mesh) {
  const pts = trianglesOf(mesh).flatMap((t) => t.pts), top = Math.max(...pts.map((p) => p[2]));
  const high = pts.filter((p) => top - p[2] < 0.02);
  let length = 0, dir = [0, 0];
  for (const a of high) for (const b of high) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > length) { length = d; dir = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; } }
  return { top, length, dir, bottom: Math.min(...pts.map((p) => p[2])) };
}
const LONG = 20, SHORT = 10, AREA = LONG * SHORT;
const house = (angle = 30) => rect(2000, 2000, LONG, SHORT, angle);     // a 20 × 10 m rectangle, turned
// the long side of rect(…, angle) in east/north: tile y points south
const longAxis = (angle) => [Math.cos((angle * Math.PI) / 180), -Math.sin((angle * Math.PI) / 180)];
const parallel = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1]);

test('bounding rectangle: the long axis, the half sizes and the fill of a turned rectangle and of an L', () => {
  const c = Math.cos(0.5), s = Math.sin(0.5);
  const turned = [[-10, -5], [10, -5], [10, 5], [-10, 5]].map(([x, y]) => [100 + x * c - y * s, 50 + x * s + y * c]);
  const box = boundingRectangle(turned);
  near(box.hl, 10, 1e-9); near(box.hw, 5, 1e-9); near(box.fill, 1, 1e-9);
  near(box.c[0], 100, 1e-9); near(box.c[1], 50, 1e-9);
  near(parallel(box.u, [c, s]), 1, 1e-9);
  const L = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
  near(boundingRectangle(L).fill, (100 - 36) / 100, 1e-9);
  assert.equal(convexHull(L).length, 5);
});

test('envelope: a gabled roof is two planes, zero at the eaves and the roof height on the ridge', () => {
  const box = { c: [0, 0], u: [1, 0], v: [0, 1], hl: 10, hw: 5 };
  const planes = ridgePlanes('gabled', box, 4);
  assert.equal(planes.length, 2);
  near(envelopeAt(planes, 3, 0), 4, 1e-12); near(envelopeAt(planes, -7, 5), 0, 1e-12); near(envelopeAt(planes, 0, 2.5), 2, 1e-12);
  const ring = [[-10, -5], [10, -5], [10, 5], [-10, 5]];
  const faces = envelopeFaces(ring, planes);
  assert.equal(faces.length, 2);
  for (const f of faces) near(ringArea(f.ring), 100, 1e-9);
  // the wall under a gable end bends once, under the ridge; a wall along the eave does not
  assert.deepEqual(envelopeBreaks(planes, [10, -5], [10, 5]), [0.5]);
  assert.deepEqual(envelopeBreaks(planes, [-10, -5], [10, -5]), []);
});

test('envelope: every ridge shape covers its rectangle exactly, far from the origin too', () => {
  for (const off of [0, 700]) {
    const ring = [[-10, -5], [10, -5], [10, 5], [-10, 5]].map(([x, y]) => [x + off, y - off]);
    const box = boundingRectangle(ring);
    for (const shape of RIDGE_SHAPES) {
      const planes = ridgePlanes(shape, box, 4), faces = envelopeFaces(ring, planes);
      assert.ok(faces, `${shape} at ${off}`);
      near(faces.reduce((s, f) => s + ringArea(f.ring), 0), 200, 1e-6, shape);
      for (const p of ring) assert.ok(envelopeAt(planes, p[0], p[1]) < 4 * 0.6, `${shape}: corners are low`);
      if (shape !== 'saltbox') near(envelopeAt(planes, box.c[0], box.c[1]), 4, shape === 'round' ? 0.1 : 1e-9, `${shape}: the roof height at the centre`);   // a saltbox ridge is off centre
    }
  }
});

test('gabled: a closed solid, the ridge along the long side, the stated roof height taken off the walls', () => {
  const mesh = build(house(30), { roof_shape: 'gabled', roof_height: 4 });
  assert.deepEqual(mesh.roofs, { gabled: 1 });
  assert.equal(mesh.table.roof[0], 'gabled');
  const { open, flipped, volume } = solidChecks(trianglesOf(mesh));
  assert.equal(open, 0, 'the roof meets the walls'); assert.equal(flipped, 0);
  // walls 8 m high, and a prism of 4 m
  near(volume, AREA * 8 + (AREA * 4) / 2, 4, 'volume');
  const ridge = ridgeOf(mesh);
  near(ridge.top - ridge.bottom, 12, 0.01, 'the height is to the top of the roof');
  near(ridge.length, LONG, 0.05, 'the ridge runs the whole length');
  near(parallel(ridge.dir, longAxis(30)), 1, 1e-3, 'along the long side');
  near(mesh.table.height[0], 15, 1e-6);
});

test('gabled: roof_orientation across and roof_direction turn the ridge', () => {
  const across = ridgeOf(build(house(30), { roof_shape: 'gabled', roof_height: 4, roof_orientation: 'across' }));
  near(across.length, SHORT, 0.05); near(parallel(across.dir, longAxis(30)), 0, 5e-3);
  // an unturned house, long side east–west: a slope facing east (90°) puts the ridge north–south
  const facingEast = ridgeOf(build(house(0), { roof_shape: 'gabled', roof_height: 4, roof_direction: 90 }));
  near(facingEast.length, SHORT, 0.05); near(Math.abs(facingEast.dir[1]), 1, 1e-3);
  // facing north (0°) is the usual ridge along the long side
  const facingNorth = ridgeOf(build(house(0), { roof_shape: 'gabled', roof_height: 4, roof_direction: 0 }));
  near(facingNorth.length, LONG, 0.05); near(Math.abs(facingNorth.dir[0]), 1, 1e-3);
});

test('hipped: the ridge is shorter by the width, and the volume is the textbook one', () => {
  const mesh = build(house(30), { roof_shape: 'hipped', roof_height: 4 });
  const { open, flipped, volume } = solidChecks(trianglesOf(mesh));
  assert.equal(open, 0); assert.equal(flipped, 0);
  near(volume, AREA * 8 + (4 * SHORT * (3 * LONG - SHORT)) / 6, 4);
  const ridge = ridgeOf(mesh);
  near(ridge.length, LONG - SHORT, 0.1); near(parallel(ridge.dir, longAxis(30)), 1, 1e-3);
});

test('the other ridge shapes are closed solids between the walls alone and the walls plus a full block', () => {
  for (const shape of ['half_hipped', 'gambrel', 'mansard', 'saltbox', 'round']) {
    const mesh = build(house(15), { roof_shape: shape, roof_height: 4 });
    assert.equal(mesh.table.roof[0], shape);
    const { open, flipped, volume } = solidChecks(trianglesOf(mesh));
    assert.equal(open, 0, `${shape}: closed`); assert.equal(flipped, 0, `${shape}: outward`);
    assert.ok(volume > AREA * 8 + 100 && volume < AREA * 12 - 10, `${shape}: volume ${volume}`);
    near(ridgeOf(mesh).top - ridgeOf(mesh).bottom, 12, shape === 'round' ? 0.15 : 0.01, `${shape}: height`);
  }
  // a half-hipped roof holds more than a hipped one and less than a gabled one
  const vol = (shape) => solidChecks(trianglesOf(build(house(15), { roof_shape: shape, roof_height: 4 }))).volume;
  assert.ok(vol('hipped') < vol('half_hipped') && vol('half_hipped') < vol('gabled'));
  assert.ok(vol('gabled') < vol('gambrel'), 'a gambrel bulges past the gable');
});

test('skillion: one plane that falls towards roof_direction, walls rising with it', () => {
  const mesh = build(house(0), { roof_shape: 'skillion', roof_height: 2, roof_direction: 90 });   // falls to the east
  const { open, flipped, volume } = solidChecks(trianglesOf(mesh));
  assert.equal(open, 0); assert.equal(flipped, 0);
  near(volume, AREA * 10 + (AREA * 2) / 2, 4);
  const pts = trianglesOf(mesh).flatMap((t) => t.pts), top = Math.max(...pts.map((p) => p[2]));
  const east = Math.max(...pts.map((p) => p[0])), west = Math.min(...pts.map((p) => p[0]));
  const highAt = (x) => Math.max(...pts.filter((p) => Math.abs(p[0] - x) < 0.01).map((p) => p[2]));
  near(highAt(west), top, 1e-3, 'high on the west side'); near(highAt(east), top - 2, 0.01, 'low on the east side');
  // a courtyard does not prevent a single plane
  const withHole = buildTileMesh({ features: [feature([[rect(2000, 2000, 30, 30), rect(2000, 2000, 10, 10).reverse()]], { height: 12, min_height: 3, roof_shape: 'skillion', roof_height: 3 })], extent: 4096 }, TILE);
  assert.equal(withHole.table.roof[0], 'skillion');
  assert.equal(solidChecks(trianglesOf(withHole)).open, 0);
});

test('pyramidal, cone, dome and onion: a fan to an apex over the centroid', () => {
  const square = rect(2000, 2000, 10, 10, 20);
  const pyramid = build(square, { roof_shape: 'pyramidal', roof_height: 3 });
  const { open, flipped, volume } = solidChecks(trianglesOf(pyramid));
  assert.equal(open, 0); assert.equal(flipped, 0);
  near(volume, 100 * 9 + (100 * 3) / 3, 2);
  near(ridgeOf(pyramid).length, 0, 1e-6, 'one apex');
  for (const shape of ['cone', 'dome', 'onion']) {
    const mesh = build(square, { roof_shape: shape, roof_height: 4 });
    assert.equal(mesh.table.roof[0], shape);
    const checks = solidChecks(trianglesOf(mesh));
    assert.equal(checks.open, 0, shape); assert.equal(checks.flipped, 0, shape);
    near(ridgeOf(mesh).top - ridgeOf(mesh).bottom, 12, 0.01, shape);
  }
  const vol = (shape) => solidChecks(trianglesOf(build(square, { roof_shape: shape, roof_height: 4 }))).volume;
  assert.ok(vol('cone') < vol('dome') && vol('dome') < vol('onion'));
});

test('what cannot carry the roof stays flat, and says so in the table', () => {
  const m = UNITS_PER_M;
  const flat = (mesh) => { assert.equal(mesh.table.roof[0], 'flat'); assert.equal(solidChecks(trianglesOf(mesh)).open, 0); near(ridgeOf(mesh).top - ridgeOf(mesh).bottom, 12, 1e-3); };
  // a ridge roof on a footprint that is neither a rectangle nor made of rectangles
  const kite = [[0, 0], [14, 3], [20, 16], [9, 9], [2, 18]].map(([x, y]) => [2000 + x * m, 2000 + y * m]);
  const odd = build(kite, { roof_shape: 'gabled', roof_height: 4 });
  flat(odd);
  assert.equal(odd.table.roof_shape[0], 'gabled', 'what the source states is kept');
  // a courtyard under a pyramid
  flat(buildTileMesh({ features: [feature([[rect(2000, 2000, 30, 20), rect(2000, 2000, 10, 6).reverse()]], { height: 15, min_height: 3, roof_shape: 'pyramidal' })], extent: 4096 }, TILE));
  // a footprint that does not see its centroid from every edge, under a pyramid
  const U = [[0, 0], [18, 0], [18, 18], [12, 18], [12, 6], [6, 6], [6, 18], [0, 18]].map(([x, y]) => [2000 + x * m, 2000 + y * m]);
  flat(build(U, { roof_shape: 'pyramidal', roof_height: 4 }));
  // a building cut at the tile edge
  const w = 20 * m, d = 10 * m;
  const cut = buildTileMesh({ features: [feature([[[[0, 1000], [w, 1000], [w, 1000 + d], [0, 1000 + d]]]], { height: 12, roof_shape: 'gabled' }, 'clipped')], extent: 4096 }, TILE);
  assert.equal(cut.table.roof[0], 'flat');
  // shapes this does not know, and roofs turned off
  flat(build(house(), { roof_shape: 'sawtooth' }));
  flat(build(house(), { roof_shape: 'gabled' }, { roofs: false }));
  assert.equal(planRoof({ roof_shape: 'flat' }, [[[0, 0], [10, 0], [10, 10], [0, 10]]], { total: 10, explicit: true }), null);
});

test('roof height: stated, else a usual pitch; on top of a height guessed from floors, inside a stated one', () => {
  const ring = [[-10, -5], [10, -5], [10, 5], [-10, 5]];
  // stated: taken off the walls, whatever the height's source
  assert.deepEqual((({ height, eave }) => ({ height, eave }))(planRoof({ roof_shape: 'gabled', roof_height: 3 }, [ring], { total: 9, explicit: false })), { height: 3, eave: 6 });
  // not stated, height stated: a 32° pitch over the half width, at most 45 % of the building
  const inside = planRoof({ roof_shape: 'gabled' }, [ring], { total: 12, explicit: true });
  near(inside.height, 5 * Math.tan((32 * Math.PI) / 180), 1e-9); near(inside.eave + inside.height, 12, 1e-9);
  const low = planRoof({ roof_shape: 'gabled' }, [ring], { total: 4, explicit: true });
  near(low.height, 1.8, 1e-9); near(low.eave, 2.2, 1e-9);
  // not stated, height from floors: the walls keep it and the roof goes on top
  const onTop = planRoof({ roof_shape: 'gabled' }, [ring], { total: 6, explicit: false });
  near(onTop.eave, 6, 1e-9); near(onTop.height, 5 * Math.tan((32 * Math.PI) / 180), 1e-9);
  const mesh = buildTileMesh({ features: [feature([[house(0)]], { num_floors: 2, roof_shape: 'gabled' })], extent: 4096 }, TILE);
  near(mesh.table.height[0], 6 + onTop.height, 0.02, 'the table gives the height to the top');
  assert.equal(mesh.table.height_source[0], 'num_floors');
  // a stated roof height never takes the whole building
  near(planRoof({ roof_shape: 'gabled', roof_height: 50 }, [ring], { total: 10, explicit: true }).eave, 1, 1e-9);
});

test('shape names: OSM spellings, and which family each belongs to', () => {
  assert.equal(shapeOf({ roof_shape: 'half-hipped' }), 'half_hipped');
  assert.equal(shapeOf({ roof_shape: 'Gabled' }), 'gabled');
  assert.equal(shapeOf({}), '');
  assert.ok(RIDGE_SHAPES.has('hipped') && FAN_SHAPES.has('onion') && !RIDGE_SHAPES.has('skillion'));
});

test('star shape and centroid', () => {
  const sq = [[0, 0], [4, 0], [4, 4], [0, 4]];
  assert.deepEqual(centroid(sq), [2, 2]);
  assert.ok(isStarShaped(sq, [2, 2]));
  const U = [[0, 0], [9, 0], [9, 9], [6, 9], [6, 3], [3, 3], [3, 9], [0, 9]];
  assert.ok(!isStarShaped(U, centroid(U)));
});

test('a pitched roof gets the roof colour, the walls the facade colour', () => {
  const mesh = build(house(0), { roof_shape: 'gabled', roof_height: 4, roof_color: '#ff0000', facade_color: '#0000ff' });
  let red = 0, blue = 0;
  for (let i = 0; i < mesh.colors.length; i += 4) { if (mesh.colors[i] === 255) red++; if (mesh.colors[i + 2] === 255) blue++; }
  assert.equal(red, 8, 'two roof planes of four corners');
  assert.ok(blue >= 16, 'walls and base');
});

// ── wings: ridge roofs on footprints made of rectangles ──────────────────────────────────────────────────────────
const SHAPES = {
  L: [[[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]]],
  T: [[[0, 0], [24, 0], [24, 8], [16, 8], [16, 20], [8, 20], [8, 8], [0, 8]]],
  U: [[[0, 0], [18, 0], [18, 18], [12, 18], [12, 6], [6, 6], [6, 18], [0, 18]]],
  cross: [[[8, 0], [16, 0], [16, 8], [24, 8], [24, 16], [16, 16], [16, 24], [8, 24], [8, 16], [0, 16], [0, 8], [8, 8]]],
  courtyard: [[[0, 0], [30, 0], [30, 20], [0, 20]], [[8, 6], [8, 14], [22, 14], [22, 6]]],
  askew: [[[0, 0], [20, 0.2], [20.1, 8], [8, 8.15], [8.1, 20], [0, 19.9]]],          // an L drawn by hand
};
const placed = (rings, angle = 0) => { const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180); return rings.map((r) => r.map(([x, y]) => [2000 + (x * c - y * s) * UNITS_PER_M, 2000 + (x * s + y * c) * UNITS_PER_M])); };
const inRing = (ring, x, y) => { let inside = false; for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; } return inside; };
/** Volume under a planned wings roof over a footprint, by counting: walls up to the eave, and the roof on top. */
function volumeUnder(rings, roof) {
  const xs = rings[0].map((p) => p[0]), ys = rings[0].map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), N = 400;
  let v = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / N, y = y0 + ((j + 0.5) * (y1 - y0)) / N;
    if (inRing(rings[0], x, y) && !rings.slice(1).some((h) => inRing(h, x, y))) v += roof.eave + wingsAt(roof.groups, x, y);
  }
  return (v * (x1 - x0) * (y1 - y0)) / (N * N);
}

test('wings: the largest rectangles of an L, a T, a U, a cross and a courtyard, and which of their ends are free', () => {
  const wings = (name) => { const rings = SHAPES[name]; return wingsOf(rings, squareFrame(rings)); };
  const sizes = (ws) => ws.map((w) => [w.s1 - w.s0, w.t1 - w.t0].map(Math.round).sort((a, b) => a - b).join('x')).sort();
  assert.deepEqual(sizes(wings('L')), ['8x20', '8x20']);
  assert.deepEqual(sizes(wings('T')), ['8x20', '8x24']);
  assert.deepEqual(sizes(wings('U')), ['6x18', '6x18', '6x18']);
  assert.deepEqual(sizes(wings('cross')), ['8x24', '8x24']);
  assert.deepEqual(sizes(wings('courtyard')), ['6x30', '6x30', '8x20', '8x20']);
  const free = (ws) => ws.map((w) => +w.freeLo + +w.freeHi).sort().join('');
  assert.equal(free(wings('L')), '11', 'each arm of an L: a gable at the far end, a hip at the corner');
  assert.equal(free(wings('cross')), '22', 'a cross: four gables');
  assert.equal(free(wings('U')), '011', 'a U: gables on the two arms, hips on the bar');
  assert.equal(free(wings('courtyard')), '0000', 'around a courtyard every corner is a hip');
  // the smallest rectangle around a cross sits at 45° to its arms: the frame follows the sides instead
  const f = squareFrame(SHAPES.cross);
  near(Math.max(Math.abs(f.u[0]), Math.abs(f.u[1])), 1, 1e-9);
  // not made of rectangles
  const kite = [[[0, 0], [14, 3], [20, 16], [9, 9], [2, 18]]];
  assert.equal(wingsOf(kite, squareFrame(kite)), null);
});

test('wings: a ridge roof on an L, T, U, cross, courtyard and a hand-drawn L has the volume its planes say', () => {
  const frame = tileFrame(TILE.z, TILE.x, TILE.y);
  for (const [name, rings] of Object.entries(SHAPES)) for (const shape of ['gabled', 'hipped', 'half_hipped', 'mansard']) for (const angle of [0, 25]) {
    const polygon = placed(rings, angle), label = `${shape} ${name} at ${angle}°`;
    const mesh = buildTileMesh({ features: [feature([polygon], { height: 15, min_height: 3, roof_shape: shape, roof_height: 3 })], extent: 4096 }, TILE);
    assert.equal(mesh.table.roof[0], shape, label);
    const checks = solidChecks(trianglesOf(mesh));
    assert.equal(checks.flipped, 0, `${label}: every triangle faces out`);
    const local = localPolygon(polygon, frame, 4096, false);
    const roof = planRoof({ roof_shape: shape, roof_height: 3 }, local, { total: 12, explicit: true });
    near(checks.volume, volumeUnder(local, roof), 0.004 * checks.volume, label);
    near(ridgeOf(mesh).top - ridgeOf(mesh).bottom, 12, 0.02, `${label}: a stated height is to the top of the roof`);
  }
  // drawn square to the axes, the pieces meet point to point: a closed solid
  for (const name of ['L', 'T', 'cross', 'courtyard']) for (const shape of ['gabled', 'hipped']) {
    const mesh = buildTileMesh({ features: [feature([placed(SHAPES[name])], { height: 15, min_height: 3, roof_shape: shape, roof_height: 3 })], extent: 4096 }, TILE);
    assert.equal(solidChecks(trianglesOf(mesh)).open, 0, `${shape} ${name}`);
  }
});

test('wings: an L has a valley inside its corner and a hip outside it; narrower wings are lower at one pitch', () => {
  // arms 8 m and 4 m wide, pitch 1 (4 m of roof on the 8 m arm): the ridges are at 4 m and 2 m
  const rings = [[[0, 0], [20, 0], [20, 8], [4, 8], [4, 20], [0, 20]]];
  const roof = planRoof({ roof_shape: 'gabled', roof_height: 4 }, rings, { total: 12, explicit: true });
  const at = (x, y) => wingsAt(roof.groups, x, y);
  near(at(12, 4), 4, 1e-9, 'the wide arm\'s ridge');
  near(at(2, 15), 2, 1e-9, 'the narrow arm\'s ridge');
  near(at(12, 0), 0, 1e-9); near(at(12, 8), 0, 1e-9); near(at(0, 15), 0, 1e-9); near(at(4, 15), 0, 1e-9);
  near(at(19.9, 4), 4, 1e-9, 'a gable at the free end: the ridge runs to the wall');
  near(at(0, 0), 0, 1e-9, 'a hip at the corner: the eave goes round it');
  near(at(1, 1), 1, 1e-9);
  assert.ok(at(3, 9) > 0.9 && at(3, 9) < 1.1, 'the narrow arm goes on over the wide one\'s eave');
});

test('roof pieces share their points: a point on a side is added to it, a ring that touches itself is split, every point is used', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.deepEqual(withPointsOn(square, [[4, 0], [10, 7], [5, 5], [0, 0]]), [[0, 0], [4, 0], [10, 0], [10, 7], [10, 10], [0, 10]]);
  const eight = [[0, 0], [4, 0], [4, 4], [8, 4], [8, 8], [4, 8], [4, 4], [0, 4]];
  assert.deepEqual(simpleLoops(eight).map((r) => r.length).sort(), [4, 4]);
  // a wall whose top dips, with a point in the middle of its level part
  const wall = [[0, 0], [10, 0], [10, 3], [7, 5], [5, 3], [2.5, 3], [0, 3]];
  const tris = triangulateAll(wall);
  assert.equal(tris.length / 3, wall.length - 2);
  assert.deepEqual([...new Set(tris)].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6]);
  let area = 0;
  for (let i = 0; i < tris.length; i += 3) { const [a, b, c] = [wall[tris[i]], wall[tris[i + 1]], wall[tris[i + 2]]]; const w = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); assert.ok(w > 0); area += w / 2; }
  near(area, 30 + 5, 1e-9);
});
