// Buildings made on request: the grid, the archive's directories, footprints and who draws them, the mesh of a
// flat-roofed block, the GLB and its attribute table, and the lazy tileset. No network: synthetic tiles only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshoptDecoder } from 'meshoptimizer';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { zxyToTileId } from 'pmtiles';
import { tileLon, tileLat, tileAt, tileRegion, levelError, tileWidthM, BUFFER } from './grid.js';
import { descendantIds, anyIdInRange, isRelease } from './source.js';
import { ringArea, cleanRing, clipRing, ownership, tileFootprints } from './footprints.js';
import { buildTileMesh, heightsOf, tileFrame, groundSampler, colorOf, FLOOR_M } from './mesh.js';
import { writeBuildingsGlb, tableSchema } from './glb.js';
import { buildFragment, relativeTransform, CUTS } from './tileset.js';
import { buildingsTileTask } from './tile-task.js';
import { encodeTile, TILE, UNITS_PER_M, rect, feature, trianglesOf, solidChecks, parseGlb } from './test-helpers.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} is not within ${tol} of ${b}`);

// ── grid ──────────────────────────────────────────────────────────────────────────────────────────
test('grid: a point falls in the tile whose corners bracket it', () => {
  const [x, y] = tileAt(2.3376, 48.8606, 14);
  assert.deepEqual([x, y], [8298, 5636]);
  assert.ok(tileLon(x, 14) <= 2.3376 && 2.3376 < tileLon(x + 1, 14));
  assert.ok(tileLat(y + 1, 14) <= 48.8606 && 48.8606 < tileLat(y, 14));
});

test('grid: the error of a level is its tile width × 16 / 512, about 50 m at z14 in Paris', () => {
  near(tileWidthM(14, 5636), 1609, 2);
  near(levelError(14, 5636), 50.3, 0.2);
  near(levelError(13, 2818) / levelError(14, 5636), 2, 0.01);
});

test('grid: a region reaches the buffer past the tile, and a parent region holds its children', () => {
  const RAD = Math.PI / 180;
  const r = tileRegion(14, 8298, 5636, 0, 100);
  near(r[0] / RAD, tileLon(8298 - BUFFER, 14), 1e-12);
  assert.ok(r[0] < tileLon(8298, 14) * RAD && r[2] > tileLon(8299, 14) * RAD && r[1] < tileLat(5637, 14) * RAD && r[3] > tileLat(5636, 14) * RAD);
  const parent = tileRegion(13, 4149, 2818, 0, 100);
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const c = tileRegion(14, 8298 + dx, 5636 + dy, 0, 100);
    assert.ok(parent[0] <= c[0] && parent[1] <= c[1] && parent[2] >= c[2] && parent[3] >= c[3]);
  }
});

// ── source ────────────────────────────────────────────────────────────────────────────────────────
test('source: release names', () => {
  assert.ok(isRelease('2026-11-18.0'));
  for (const bad of ['latest', '2026-11-18', '../x', '2026-11-18.0/..', '']) assert.ok(!isRelease(bad), bad);
});

test('source: the z14 tiles under a tile are one run of ids', () => {
  for (const [z, x, y] of [[13, 4149, 2818], [11, 1037, 704], [5, 16, 11], [0, 0, 0]]) {
    const [first, end] = descendantIds(z, x, y, 14);
    const k = 2 ** (14 - z);
    assert.equal(end - first, k * k);
    const ids = [];
    for (const [dx, dy] of [[0, 0], [k - 1, 0], [0, k - 1], [k - 1, k - 1], [k >> 1, k >> 1]]) ids.push(zxyToTileId(14, x * k + dx, y * k + dy));
    for (const id of ids) assert.ok(id >= first && id < end, `${z}/${x}/${y}: ${id} in [${first}, ${end})`);
    // the tiles just outside are not in the run
    if (z > 0) for (const [nx, ny] of [[x * k - 1, y * k], [x * k + k, y * k]]) { const id = zxyToTileId(14, nx, ny); assert.ok(id < first || id >= end); }
  }
  assert.deepEqual(descendantIds(14, 8298, 5636, 14), [zxyToTileId(14, 8298, 5636), zxyToTileId(14, 8298, 5636) + 1]);
});

test('source: a range lookup walks root and leaf directories, runs included', async () => {
  // root: two tiles, a run of 3, then two leaves
  const leaves = { a: [{ tileId: 100, runLength: 1 }, { tileId: 150, runLength: 5 }], b: [{ tileId: 300, runLength: 1 }] };
  const root = [{ tileId: 3, runLength: 1 }, { tileId: 10, runLength: 3 }, { tileId: 100, runLength: 0, leaf: 'a' }, { tileId: 300, runLength: 0, leaf: 'b' }];
  let reads = 0;
  const dirOf = async (e) => { reads++; return e ? leaves[e.leaf] : root; };
  const any = (a, b) => anyIdInRange(dirOf, a, b);
  assert.equal(await any(0, 3), false);
  assert.equal(await any(3, 4), true);
  assert.equal(await any(4, 10), false);
  assert.equal(await any(12, 13), true, 'inside a run');
  assert.equal(await any(13, 100), false);
  assert.equal(await any(101, 150), false, 'a gap inside a leaf');
  assert.equal(await any(154, 155), true, 'a run inside a leaf');
  assert.equal(await any(155, 300), false);
  assert.equal(await any(200, 1000), true, 'the next leaf');
  assert.equal(await any(301, 1000), false);
  reads = 0;
  assert.equal(await any(4, 9), false);
  assert.equal(reads, 1, 'no leaf is read for a range the root rules out');
});

// ── footprints ────────────────────────────────────────────────────────────────────────────────────
test('footprints: ring area is positive counter-clockwise (y up)', () => {
  assert.equal(ringArea([[0, 0], [2, 0], [2, 1], [0, 1]]), 2);
  assert.equal(ringArea([[0, 0], [0, 1], [2, 1], [2, 0]]), -2);
});

test('footprints: cleaning drops the closing point, repeats, points on a line and spikes', () => {
  assert.deepEqual(cleanRing([[0, 0], [1, 0], [2, 0], [2, 0], [2, 2], [0, 2], [0, 0]]), [[0, 0], [2, 0], [2, 2], [0, 2]]);
  assert.deepEqual(cleanRing([[0, 0], [2, 0], [2, 2], [2, 5], [2, 2], [0, 2]]), [[0, 0], [2, 0], [2, 2], [0, 2]], 'a spike');
  assert.deepEqual(cleanRing([[0, 0], [1, 0.01], [2, 0], [2, 2], [0, 2]], 0.02), [[0, 0], [2, 0], [2, 2], [0, 2]], 'within the tolerance');
  assert.deepEqual(cleanRing([[0, 0], [1, 0], [2, 0]]), [], 'nothing left');
});

test('footprints: clipping to the tile keeps the inside and puts new points on the edge', () => {
  const sq = clipRing([[-10, 10], [30, 10], [30, 30], [-10, 30]], 0, 0, 100, 100);
  assert.equal(Math.abs(ringArea(sq)), 600);
  assert.ok(sq.every(([x]) => x >= 0));
  assert.equal(sq.filter(([x]) => x === 0).length, 2);
  assert.deepEqual(clipRing([[-10, 10], [-5, 10], [-5, 30]], 0, 0, 100, 100), []);
  // a U open to the west, cut through its arms: one ring comes back, with the right area
  const u = [[-20, 0], [40, 0], [40, 60], [-20, 60], [-20, 40], [20, 40], [20, 20], [-20, 20]];
  near(Math.abs(ringArea(clipRing(u, 0, 0, 100, 100))), 40 * 60 - 20 * 20, 1e-9);
});

test('footprints: one tile draws a building, whichever tiles hold it', () => {
  const E = 4096, B = 64;
  // inside the tile
  assert.equal(ownership([100, 100, 200, 200], E, B), 'whole');
  // across the east edge, centre inside: drawn whole here; the neighbour sees it at x − E and leaves it
  assert.equal(ownership([4000, 100, 4130, 200], E, B), 'whole');
  assert.equal(ownership([4000 - E, 100, 4130 - E, 200], E, B), null);
  // centre past the edge: the neighbour's
  assert.equal(ownership([4070, 100, 4150, 200], E, B), null);
  assert.equal(ownership([4070 - E, 100, 4150 - E, 200], E, B), 'whole');
  // cut by this tile's buffer line, reaching less than the buffer in: the neighbour sees it whole
  assert.equal(ownership([-64, 100, 40, 200], E, B), null);
  // deeper than the buffer on both sides: each tile draws its part
  assert.equal(ownership([-64, 100, 300, 200], E, B), 'clipped');
  assert.equal(ownership([3700, 100, E + 64, 200], E, B), 'clipped');
  // wider than the tile
  assert.equal(ownership([-64, 100, E + 64, 200], E, B), 'clipped');
  // cut, and nothing of it inside the tile
  assert.equal(ownership([-64, -64, 300, -10], E, B), null);
});

test('footprints: every building on an edge is drawn exactly once, or cut by both tiles', () => {
  const E = 4096, B = 64;
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  // what a tile holds of a box given in the west tile's units: the box cut at the tile's buffer lines
  const held = (box, dx, dy) => {
    const b = [box[0] - dx * E, box[1] - dy * E, box[2] - dx * E, box[3] - dy * E];
    if (b[2] < -B || b[0] > E + B || b[3] < -B || b[1] > E + B) return null;
    return [Math.max(b[0], -B), Math.max(b[1], -B), Math.min(b[2], E + B), Math.min(b[3], E + B)];
  };
  for (let i = 0; i < 4000; i++) {
    const w = 1 + Math.floor(rnd() * 400), h = 1 + Math.floor(rnd() * 400);
    const x0 = E - 300 + Math.floor(rnd() * 500), y0 = (i % 2 ? E - 300 : 1000) + Math.floor(rnd() * 500);
    const box = [x0, y0, x0 + w, y0 + h];
    const modes = [];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const b = held(box, dx, dy); if (b) modes.push(ownership(b, E, B)); }
    const whole = modes.filter((m) => m === 'whole').length, clipped = modes.filter((m) => m === 'clipped').length;
    assert.ok(whole <= 1, `drawn whole ${whole} times: ${box}`);
    if (whole) assert.equal(clipped, 0, `whole and clipped: ${box}`);
    else assert.ok(clipped >= 1, `not drawn: ${box}`);
  }
});

test('footprints: a vector tile gives buildings, parts in place of their building, nothing underground', () => {
  const sq = (x, y, s = 40) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const hole = [[110, 110], [110, 130], [130, 130], [130, 110]];           // wound the other way
  const bytes = encodeTile({
    building: [
      { props: { id: 'a', height: 10 }, rings: [sq(100, 100), hole] },
      { props: { id: 'b', has_parts: true }, rings: [sq(300, 300)] },
      { props: { id: 'c', has_parts: true }, rings: [sq(500, 500)] },        // its parts are not in the tile
      { props: { id: 'd', is_underground: true }, rings: [sq(700, 700)] },
      { props: { id: 'e' }, rings: [sq(4080, 900, 100)] },                   // centre in the next tile
      { props: { id: 'f' }, rings: [[[-64, 1500], [500, 1500], [500, 1600], [-64, 1600]]] },   // cut by both tiles
    ],
    building_part: [{ props: { id: 'b1', building_id: 'b', height: 20 }, rings: [sq(300, 300, 20)] }],
  });
  const { features, extent, stats } = tileFootprints(bytes);
  assert.equal(extent, 4096);
  assert.deepEqual(features.map((f) => f.props.id).sort(), ['a', 'b1', 'c', 'f']);
  assert.deepEqual(stats, { seen: 7, underground: 1, replacedByParts: 1, leftToNeighbour: 1 });
  const a = features.find((f) => f.props.id === 'a');
  assert.equal(a.polygons.length, 1);
  assert.equal(a.polygons[0].length, 2, 'outer ring and hole');
  assert.equal(features.find((f) => f.props.id === 'b1').part, true);
  const f = features.find((x) => x.props.id === 'f');
  assert.equal(f.mode, 'clipped');
  assert.ok(f.polygons[0][0].every(([x]) => x >= 0), 'cut at the tile edge');
});

// ── heights, colours, ground ──────────────────────────────────────────────────────────────────────
test('heights: height, else floors × 3 m, else a default by class; min_height or min_floor lifts the base', () => {
  assert.deepEqual(heightsOf({ height: 21.5, num_floors: 3 }), { height: 21.5, base: 0, source: 'height', floors: 3 });
  assert.deepEqual(heightsOf({ num_floors: 4 }), { height: 4 * FLOOR_M, base: 0, source: 'num_floors', floors: 4 });
  assert.equal(heightsOf({ class: 'garage' }).height, 3);
  assert.equal(heightsOf({ class: 'cathedral' }).source, 'default');
  assert.equal(heightsOf({}).height, 6);
  assert.equal(heightsOf({ height: 30, min_height: 12 }).base, 12);
  assert.equal(heightsOf({ height: 30, min_floor: 2 }).base, 2 * FLOOR_M);
  assert.equal(heightsOf({ height: 0, num_floors: 2 }).source, 'num_floors', 'a zero height is no height');
});

test('colours are read as sRGB and stored linear', () => {
  assert.deepEqual(colorOf('#ffffff', [0, 0, 0]), [255, 255, 255]);
  assert.deepEqual(colorOf('#000000', [9, 9, 9]), [0, 0, 0]);
  assert.deepEqual(colorOf('#808080', [0, 0, 0]), [55, 55, 55]);
  assert.deepEqual(colorOf('red', [255, 255, 255]), [255, 255, 255], 'not a hex colour: the fallback');
});

test('ground: a patch is read in tile units, margin included', () => {
  // 2 cells a tile and 1 of margin: 5 points a side, heights = column index × 10
  const side = 5, heights = new Float32Array(side * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) heights[j * side + i] = i * 10;
  const at = groundSampler({ heights, side, cells: 2, margin: 1 }, 4096);
  near(at(0, 0), 10, 1e-6); near(at(4096, 100), 30, 1e-6); near(at(1024, 4096), 15, 1e-6); near(at(-2048, 0), 0, 1e-6);
  near(at(-9999, 0), 0, 1e-6, 'clamped');
  assert.equal(groundSampler(null, 4096)(5, 5), 0);
});

// ── mesh ──────────────────────────────────────────────────────────────────────────────────────────
const block = (props, ring = rect(2000, 2000, 20, 10, 30), mode = 'whole') => buildTileMesh({ features: [feature([[ring]], props, mode)], extent: 4096 }, TILE);

test('mesh: a block on the ground is closed but for its base, faces outward, and holds area × height', () => {
  const tris = trianglesOf(block({ height: 12 }));
  const { open, volume, flipped } = solidChecks(tris);
  assert.equal(flipped, 0, 'windings agree with the normals');
  assert.equal(open, 4, 'only the four edges on the ground are open');
  // the missing base still closes the volume integral when the origin is in its plane: measure from the ground
  const z0 = Math.min(...tris.flatMap((t) => t.pts.map((p) => p[2])));
  const lifted = tris.map((t) => ({ ...t, pts: t.pts.map(([x, y, z]) => [x, y, z - z0]) }));
  near(solidChecks(lifted).volume, 20 * 10 * 12, 20 * 10 * 12 * 0.002, 'volume');
  assert.ok(volume > 0);
});

test('mesh: walls face away from the building, the roof faces up', () => {
  const mesh = block({ height: 12 });
  const tris = trianglesOf(mesh);
  const c = [0, 1].map((k) => tris.reduce((s, t) => s + t.pts[0][k] + t.pts[1][k] + t.pts[2][k], 0) / (tris.length * 3));
  let walls = 0, roofs = 0;
  for (const t of tris) {
    if (Math.abs(t.normal[2]) > 0.5) { roofs++; assert.ok(t.normal[2] > 0); continue; }
    walls++;
    const mid = [0, 1].map((k) => (t.pts[0][k] + t.pts[1][k] + t.pts[2][k]) / 3);
    assert.ok((mid[0] - c[0]) * t.normal[0] + (mid[1] - c[1]) * t.normal[1] > 0, 'outward');
  }
  assert.equal(walls, 8); assert.equal(roofs, 2);
});

test('mesh: a part with a min_height gets a base and is a closed solid', () => {
  const { open, volume, flipped } = solidChecks(trianglesOf(block({ height: 30, min_height: 12 })));
  assert.equal(open, 0); assert.equal(flipped, 0);
  near(volume, 20 * 10 * 18, 20 * 10 * 18 * 0.002);
});

test('mesh: a courtyard is a hole through the roof, with walls facing into it', () => {
  const outer = rect(2000, 2000, 30, 30), inner = rect(2000, 2000, 10, 10).reverse();
  const mesh = buildTileMesh({ features: [feature([[outer, inner]], { height: 9, min_height: 3 })], extent: 4096 }, TILE);
  const { open, volume, flipped } = solidChecks(trianglesOf(mesh));
  assert.equal(open, 0); assert.equal(flipped, 0);
  near(volume, (900 - 100) * 6, 800 * 6 * 0.002);
});

test('mesh: a building cut at the tile edge has no wall on the cut', () => {
  // 40 m wide, 20 m of it inside the tile; given already clipped, as tileFootprints hands it over
  const w = 20 * UNITS_PER_M, d = 10 * UNITS_PER_M;
  const ring = [[0, 1000], [w, 1000], [w, 1000 + d], [0, 1000 + d]];
  const tris = trianglesOf(block({ height: 10 }, ring, 'clipped'));
  const walls = tris.filter((t) => Math.abs(t.normal[2]) < 0.5);
  assert.equal(walls.length, 6, 'three walls');
  assert.ok(walls.every((t) => t.normal[0] > -0.9), 'none faces west along the cut');
});

test('mesh: the ground is the lowest terrain under the footprint; on a cut, under the cut', () => {
  // a slope rising to the east: 1 m per cell, 256 cells a tile
  const cells = 256, margin = 4, side = cells + 2 * margin + 1, heights = new Float32Array(side * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) heights[j * side + i] = 100 + (i - margin);
  const patch = { heights, side, cells, margin };
  const lowest = (mesh) => Math.min(...trianglesOf(mesh).flatMap((t) => t.pts.map((p) => p[2])));
  const ring = [[1600, 1000], [1760, 1000], [1760, 1100], [1600, 1100]];
  const whole = buildTileMesh({ features: [feature([[ring]], { height: 10 })], extent: 4096 }, { ...TILE, patch });
  near(lowest(whole), 100 + 1600 / 16, 0.3, 'the west side is the low side');
  assert.deepEqual(whole.heights.map(Math.round), [200, 210]);
  const cut = [[0, 1000], [1760, 1000], [1760, 1100], [0, 1100]];
  const clipped = buildTileMesh({ features: [feature([[cut]], { height: 10 }, 'clipped')], extent: 4096 }, { ...TILE, patch });
  near(lowest(clipped), 100, 1, 'the terrain on the tile edge');
  const lifted = buildTileMesh({ features: [feature([[ring]], { height: 10 })], extent: 4096 }, { ...TILE, patch, dz: -40 });
  near(lowest(lifted), lowest(whole) - 40, 1e-3, 'dz moves the ground');
});

test('mesh: the frame follows the curve of the earth', () => {
  // a vertex 800 m east of the centre sits about 5 cm under the tangent plane
  const f = tileFrame(TILE.z, TILE.x, TILE.y);
  const mesh = buildTileMesh({ features: [feature([[rect(2048 + 800 * UNITS_PER_M, 2048, 10, 10)]], { height: 10 })], extent: 4096 }, TILE);
  const low = Math.min(...trianglesOf(mesh).flatMap((t) => t.pts.map((p) => p[2])));
  near(low, -(800 ** 2) / (2 * f.R), 0.005);
  near(f.R, 6.38e6, 2e4);
});

test('mesh: the table has one row per building drawn, in feature id order', () => {
  const mesh = buildTileMesh({ extent: 4096, features: [
    feature([[rect(1000, 1000, 10, 10)]], { id: 'x', '@name': 'Hall', class: 'civic', num_floors: 3, roof_shape: 'flat' }),
    feature([[rect(1500, 1000, 10, 10)]], { id: 'gone', height: 5, min_height: 5 }),      // no height left: not drawn
    { ...feature([[rect(2000, 1000, 10, 10)]], { id: 'y', height: 40, min_height: 10 }), part: true },
  ] }, TILE);
  assert.equal(mesh.count, 2);
  assert.deepEqual(mesh.table.id, ['x', 'y']);
  assert.deepEqual(mesh.table.name, ['Hall', '']);
  assert.deepEqual(mesh.table.height, [9, 40]);
  assert.deepEqual(mesh.table.height_source, ['num_floors', 'height']);
  assert.deepEqual(mesh.table.roof_shape, ['flat', '']);
  assert.deepEqual(mesh.table.roof, ['flat', 'flat']);
  assert.deepEqual(mesh.table.is_part, [0, 1]);
  assert.deepEqual([...new Set(mesh.featureIds)], [0, 1]);
});

test('mesh: coarse levels drop small footprints', () => {
  const fp = { extent: 4096, features: [feature([[rect(1000, 1000, 10, 10)]], { id: 's' }), feature([[rect(2000, 1000, 40, 30)]], { id: 'l' })] };
  assert.deepEqual(buildTileMesh(fp, { ...TILE, minArea: 250, tolerance: 1 }).table.id, ['l']);
});

// ── GLB ───────────────────────────────────────────────────────────────────────────────────────────
const twoBlocks = () => buildTileMesh({ extent: 4096, features: [
  feature([[rect(1000, 1000, 20, 10, 15)]], { id: 'a-1', '@name': 'Mairie é', class: 'civic', height: 14, facade_color: '#ff0000' }),
  feature([[rect(3000, 3000, 12, 12)]], { id: 'b-2', num_floors: 2 }),
] }, TILE);

function column(json, bin, name) {
  const p = json.extensions.EXT_structural_metadata.propertyTables[0].properties[name];
  const view = (i) => { const v = json.bufferViews[i]; return bin.subarray(v.byteOffset, v.byteOffset + v.byteLength); };
  if (p.stringOffsets == null) return view(p.values);
  const offs = new Uint32Array(view(p.stringOffsets).slice().buffer), data = view(p.values), dec = new TextDecoder();
  return Array.from({ length: offs.length - 1 }, (_, i) => dec.decode(data.subarray(offs[i], offs[i + 1])));
}

test('glb: one primitive with feature ids, a property table that reads back, and the attribution', async () => {
  const mesh = twoBlocks();
  const { json, bin } = parseGlb(await writeBuildingsGlb(mesh, { extras: { release: '2026-11-18.0' } }));
  assert.match(json.asset.copyright, /OpenStreetMap/); assert.match(json.asset.copyright, /Overture/);
  assert.equal(json.asset.extras.release, '2026-11-18.0');
  assert.deepEqual(json.extensionsUsed, ['EXT_mesh_features', 'EXT_structural_metadata']);
  const prim = json.meshes[0].primitives[0];
  assert.deepEqual(Object.keys(prim.attributes), ['POSITION', 'NORMAL', 'COLOR_0', '_FEATURE_ID_0']);
  assert.deepEqual(prim.extensions.EXT_mesh_features.featureIds, [{ featureCount: 2, attribute: 0, propertyTable: 0 }]);
  const table = json.extensions.EXT_structural_metadata.propertyTables[0];
  assert.equal(table.count, 2);
  assert.deepEqual(Object.keys(table.properties), Object.keys(tableSchema().classes.building.properties));
  assert.deepEqual(column(json, bin, 'id'), ['a-1', 'b-2']);
  assert.deepEqual(column(json, bin, 'name'), ['Mairie é', '']);
  assert.deepEqual([...new Float32Array(column(json, bin, 'height').slice().buffer)], [14, 6]);
  assert.deepEqual([...new Uint16Array(column(json, bin, 'num_floors').slice().buffer)], [0, 2]);
  // every view sits on a 4-byte boundary, inside the buffer
  for (const v of json.bufferViews) { assert.equal(v.byteOffset % 4, 0); assert.ok(v.byteOffset + v.byteLength <= json.buffers[0].byteLength); }
  // the red facade, linear, on the first block's walls
  const colors = bin.subarray(json.bufferViews[2].byteOffset, json.bufferViews[2].byteOffset + json.bufferViews[2].byteLength);
  let red = 0; for (let i = 0; i < colors.length; i += 4) if (colors[i] === 255 && colors[i + 1] === 0) red++;
  assert.equal(red, 16, 'four walls of four vertices');
});

test('glb: a standard reader opens it, and the meshopt one holds the same mesh', async () => {
  const mesh = twoBlocks();
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const quiet = (fn) => { const w = console.warn; console.warn = () => {}; return fn().finally(() => { console.warn = w; }); };   // the two metadata extensions are unknown to it
  const read = async (glb) => {
    const doc = await quiet(() => io.readBinary(glb));
    const node = doc.getRoot().listNodes()[0], prim = node.getMesh().listPrimitives()[0];
    const pos = prim.getAttribute('POSITION'), s = node.getScale(), t = node.getTranslation();
    const world = []; for (let i = 0; i < pos.getCount(); i++) { const p = pos.getElement(i, []); world.push(p.map((v, k) => v * s[k] + t[k])); }
    return { world, normals: prim.getAttribute('NORMAL'), ids: prim.getAttribute('_FEATURE_ID_0').getArray(), indices: prim.getIndices().getArray() };
  };
  const plain = await read(await writeBuildingsGlb(mesh));
  const packedGlb = await writeBuildingsGlb(mesh, { meshopt: true });
  const { json } = parseGlb(packedGlb);
  assert.deepEqual(json.extensionsRequired, ['EXT_meshopt_compression', 'KHR_mesh_quantization']);
  assert.ok(json.extensionsUsed.includes('EXT_mesh_features') && json.extensionsUsed.includes('EXT_structural_metadata'));
  assert.ok(json.extensions.EXT_structural_metadata.propertyTables[0].count === 2, 'the table is kept');
  const packed = await read(packedGlb);
  assert.equal(plain.world.length, mesh.featureIds.length);
  // the index codec may start a triangle at another of its corners
  const turned = (idx) => { const out = []; for (let i = 0; i < idx.length; i += 3) { const t = [idx[i], idx[i + 1], idx[i + 2]], k = t.indexOf(Math.min(...t)); out.push(t[k], t[(k + 1) % 3], t[(k + 2) % 3]); } return out; };
  assert.deepEqual(turned(packed.indices), turned(plain.indices));
  assert.deepEqual([...packed.ids], [...plain.ids]);
  for (let i = 0; i < plain.world.length; i++) for (let k = 0; k < 3; k++) near(packed.world[i][k], plain.world[i][k], 0.03, `vertex ${i}`);
  for (let i = 0; i < plain.world.length; i++) { const a = plain.normals.getElement(i, []), b = packed.normals.getElement(i, []); for (let k = 0; k < 3; k++) near(b[k], a[k], 0.01); }
});

test('glb: lean leaves normals, feature ids and the table out, and a standard reader still opens it', async () => {
  const mesh = twoBlocks();
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const full = parseGlb(await writeBuildingsGlb(mesh));
  for (const meshopt of [false, true]) {
    const glb = await writeBuildingsGlb(mesh, { meshopt, normals: false, ids: false });
    const { json } = parseGlb(glb);
    assert.deepEqual(Object.keys(json.meshes[0].primitives[0].attributes), ['POSITION', 'COLOR_0']);
    assert.equal(json.extensions, undefined, 'no property table');
    assert.equal(json.meshes[0].primitives[0].extensions, undefined);
    assert.ok(!(json.extensionsUsed || []).some((e) => /mesh_features|structural_metadata/.test(e)));
    const prim = (await io.readBinary(glb)).getRoot().listMeshes()[0].listPrimitives()[0];
    assert.ok(prim.getAttribute('POSITION').getCount() <= mesh.featureIds.length * 0.6, 'corners shared');
    assert.equal(prim.getAttribute('NORMAL'), null);
    assert.deepEqual([...prim.getIndices().getArray()].length, mesh.indices.length);
  }
  // 12 + 4 bytes a vertex instead of 12 + 12 + 4 + 4
  const lean = parseGlb(await writeBuildingsGlb(mesh, { normals: false, ids: false }));
  const vertexBytes = (g) => Object.values(g.json.meshes[0].primitives[0].attributes).reduce((n, a) => n + g.json.bufferViews[g.json.accessors[a].bufferView].byteLength, 0);
  assert.equal(vertexBytes(full) / mesh.featureIds.length, 32);
  assert.equal(vertexBytes(lean) / lean.json.accessors[0].count, 16);
  // one of the two only
  const noIds = parseGlb(await writeBuildingsGlb(mesh, { ids: false })).json, noNormals = parseGlb(await writeBuildingsGlb(mesh, { normals: false })).json;
  assert.deepEqual(Object.keys(noIds.meshes[0].primitives[0].attributes), ['POSITION', 'NORMAL', 'COLOR_0']);
  assert.deepEqual(Object.keys(noNormals.meshes[0].primitives[0].attributes), ['POSITION', 'COLOR_0', '_FEATURE_ID_0']);
  assert.equal(noNormals.meshes[0].primitives[0].extensions.EXT_mesh_features.featureIds[0].attribute, 0);
  assert.equal(noNormals.extensions.EXT_structural_metadata.propertyTables[0].count, 2);
});

test('glb: a tile with nothing to draw is an empty scene', async () => {
  const glb = await buildingsTileTask({ mvt: encodeTile({ building: [{ props: { id: 'u', is_underground: true }, rings: [[[10, 10], [50, 10], [50, 50], [10, 50]]] }] }), ...TILE });
  const { json, bin } = parseGlb(glb);
  assert.deepEqual(json.scenes, [{ nodes: [] }]);
  assert.equal(bin.length, 0); assert.equal(json.meshes, undefined);
});

test('tile task: from vector-tile bytes to a GLB', async () => {
  const ring = rect(2000, 2000, 20, 10).map(([x, y]) => [Math.round(x), Math.round(y)]);
  const { json } = parseGlb(await buildingsTileTask({ mvt: encodeTile({ building: [{ props: { id: 'k', height: 8 }, rings: [ring] }] }), ...TILE, release: '2026-11-18.0' }));
  assert.equal(json.extensions.EXT_structural_metadata.propertyTables[0].count, 1);
  assert.equal(json.asset.extras.tile, '14/8298/5636');
  assert.equal(json.accessors[4].count, 30, 'two roof triangles and four walls');
});

// ── tileset ───────────────────────────────────────────────────────────────────────────────────────
const multiply = (a, b) => { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) r[c * 4 + row] += a[k * 4 + row] * b[c * 4 + k]; return r; };
const under = (z, x, y, tz, tx, ty) => tz <= z ? (x >> (z - tz)) === tx && (y >> (z - tz)) === ty : (tx >> (tz - z)) === x && (ty >> (tz - z)) === y;

test('tileset: the root holds zooms 0 to 2 and hands over to external tilesets', async () => {
  // buildings under one z14 tile only
  const has = async (z, x, y) => under(14, 8298, 5636, z, x, y);
  const ts = await buildFragment({ z: 0, x: 0, y: 0, query: '?release=2026-11-18.0', has, hasContent: async () => true });
  assert.equal(ts.asset.version, '1.1'); assert.match(ts.asset.copyright, /Overture/);
  assert.equal(ts.root.content, undefined);
  assert.equal(ts.root.children.length, 1);
  const z2 = ts.root.children[0].children[0];
  assert.deepEqual(z2.content, { uri: '2/2/1.json?release=2026-11-18.0' });
  assert.equal(z2.children, undefined);
  assert.ok(z2.geometricError <= ts.root.children[0].geometricError && ts.root.children[0].geometricError <= ts.root.geometricError);
  assert.equal(await buildFragment({ z: 2, x: 0, y: 0, has, hasContent: has }), null, 'nothing under this tile');
  assert.deepEqual(CUTS, [2, 5, 8, 11]);
});

test('tileset: zooms 12 to 14 carry tiles, with frames relative to the tile above', async () => {
  const has = async (z, x, y) => under(14, 8298, 5636, z, x, y) || under(14, 8299, 5636, z, x, y);
  const missing13 = '13/4149/2818';
  const ts = await buildFragment({ z: 11, x: 1037, y: 704, query: '?release=r', has, hasContent: async (z, x, y) => `${z}/${x}/${y}` !== missing13 });
  const z11 = ts.root;
  assert.equal(z11.content, undefined); assert.equal(z11.transform, undefined);
  const z12 = z11.children[0];
  assert.deepEqual(z12.content, { uri: '../../12/2074/1409.glb?release=r' });
  assert.deepEqual(z12.transform, tileFrame(12, 2074, 1409).transform, 'the first tile with content states its frame outright');
  const z13 = z12.children[0];
  assert.equal(z13.content, undefined, 'the archive has no z13 tile here: an empty tile');
  assert.equal(z13.transform, undefined);
  assert.equal(z13.children.length, 2);
  for (const leaf of z13.children) {
    const [, z, x, y] = /(\d+)\/(\d+)\/(\d+)\.glb/.exec(leaf.content.uri).map(Number);
    assert.equal(leaf.geometricError, 0);
    const composed = multiply(z12.transform, leaf.transform), want = tileFrame(z, x, y).transform;
    for (let i = 0; i < 16; i++) near(composed[i], want[i], 1e-6, `transform[${i}]`);
    assert.deepEqual(relativeTransform(want, null), want);
  }
  assert.ok(z12.geometricError > 0 && z13.geometricError > 0 && z13.geometricError < z12.geometricError);
});

test('tileset: tile heights follow the terrain, or the ellipsoid', async () => {
  const has = async (z, x, y) => under(14, 8298, 5636, z, x, y);
  const cells = 128, margin = 2, side = cells + 2 * margin + 1;
  const patch = { heights: new Float32Array(side * side).fill(300), side, cells, margin };
  const leaf = (ts) => { let n = ts.root; while (n.children) n = n.children[0]; return n.boundingVolume.region; };
  const onTerrain = leaf(await buildFragment({ z: 11, x: 1037, y: 704, has, hasContent: has, patch }));
  assert.deepEqual(onTerrain.slice(4), [285, 815]);
  const flat = leaf(await buildFragment({ z: 11, x: 1037, y: 704, has, hasContent: has, flat: true }));
  assert.deepEqual(flat.slice(4), [-5, 500]);
  const lifted = leaf(await buildFragment({ z: 11, x: 1037, y: 704, has, hasContent: has, flat: true, dz: 45 }));
  assert.deepEqual(lifted.slice(4), [40, 545], 'dz moves the tile heights too');
  const unknown = leaf(await buildFragment({ z: 11, x: 1037, y: 704, has, hasContent: has }));
  assert.deepEqual(unknown.slice(4), [-500, 9000]);
});

test('colours: the source\'s own, or plain ones (&colors=plain), and a wall colour of one\'s choice (&facade=)', () => {
  const tile = { features: [feature([[rect(2000, 2000, 20, 10)]], { height: 9, facade_color: '#ff0000', roof_color: '#0000ff' }), feature([[rect(3000, 2000, 20, 10)]], { height: 9 })], extent: 4096 };
  const seen = (mesh) => new Set(Array.from({ length: mesh.colors.length / 4 }, (_, i) => [...mesh.colors.subarray(i * 4, i * 4 + 3)].join(',')));
  const source = seen(buildTileMesh(tile, TILE));
  assert.ok(source.has('255,0,0') && source.has('0,0,255'), 'facade_color and roof_color are used');
  const plain = seen(buildTileMesh(tile, { ...TILE, colors: false }));
  assert.equal(plain.size, 2, 'one wall colour, one roof colour');
  assert.ok(!plain.has('255,0,0') && !plain.has('0,0,255'));
  const painted = seen(buildTileMesh(tile, { ...TILE, facade: '00ff00' }));
  assert.ok(painted.has('0,255,0') && painted.has('255,0,0'), 'the chosen colour, where the source has none');
  assert.ok(seen(buildTileMesh(tile, { ...TILE, colors: false, facade: '#00ff00' })).has('0,255,0'));
});

test('glb: without normals, faces that meet share their corners, and the tile draws the same triangles', async () => {
  const { weld } = await import('./glb.js');
  const { buildTileMesh } = await import('./mesh.js');
  const fp = { extent: 4096, features: [feature([[rect(1000, 1000, 20, 12)]], { id: 'a', height: 12 }), feature([[rect(1300, 1000, 20, 12, 17)]], { id: 'b', height: 9 })] };
  const mesh = buildTileMesh(fp, { ...TILE });
  for (const ids of [true, false]) {
    const w = weld(mesh, ids);
    assert.ok(w.featureIds.length <= mesh.featureIds.length * 0.6, `${w.featureIds.length} of ${mesh.featureIds.length} vertices`);
    assert.equal(w.indices.length, mesh.indices.length);
    // every triangle has the same corners, colours and building as before
    for (let t = 0; t < mesh.indices.length; t++) {
      const i = mesh.indices[t], j = w.indices[t];
      for (let k = 0; k < 3; k++) assert.equal(w.positions[j * 3 + k], mesh.positions[i * 3 + k]);
      for (let k = 0; k < 4; k++) assert.equal(w.colors[j * 4 + k], mesh.colors[i * 4 + k]);
      if (ids) assert.equal(w.featureIds[j], mesh.featureIds[i]);
    }
  }
  const lean = parseGlb(await writeBuildingsGlb(mesh, { normals: false })), full = parseGlb(await writeBuildingsGlb(mesh));
  assert.ok(lean.json.accessors[0].count <= full.json.accessors[0].count * 0.6);
  assert.deepEqual(lean.json.accessors[0].max, full.json.accessors[0].max);
});
