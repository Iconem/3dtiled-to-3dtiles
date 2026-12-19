// occlusion-fixture.mjs: a synthetic interior as 3D Tiles, for scripts/measure-occlusion.mjs.
//
//   node apps/viewer/scripts/occlusion-fixture.mjs <outDir> [--kind mesh|points|both] [--plan rooms|closed] [--levels n]
//
// Two plans:
//
//   rooms   (default) a closed building of 4 × 3 rooms on 3 floors (24 × 18 × 12 m): every wall between two rooms has
//           a door, every slab between two floors a stairwell. From inside a room one sees that room, and slices of the
//           others through the doors: most of the building is behind a wall, as in a scanned palace or a crypt.
//   closed  an office block of 5 floors (48 × 18 × 15 m): on each floor a corridor 3 m wide with 8 rooms on either
//           side, 80 rooms in all. A room has one door, to the corridor, and no door to its neighbours. One door in
//           five is open, the others are closed (a wall). One stairwell a slab, at alternate ends of the corridor.
//           From the corridor one sees the corridor and slices of the few open rooms: where a cap should pay.
//
//   mesh    an explicit octree, refine REPLACE, one .glb a node. A level's surfaces are a grid of `cell / 16` (9 cm at
//           the leaves), pushed in and out by a few centimetres and coloured from their position, so that two levels
//           of one wall do not look alike. A coarse level's grid is too wide for the doors: its walls are closed, and
//           open as they refine, as a decimated scan does.
//   points  the same surfaces as points, refine ADD: each level adds the points of its grid that the level above did
//           not have (`cell / 32`, 5 cm at the leaves).
//
// The tileset is local (no transform, z up, metres); geometric error is the level's grid step, 0 at the leaves.
// `buildFixture` returns the camera path the measurement walks: through the doors of the ground floor and up a stairwell.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOOR = { half: 0.6, height: 2.2 };
const hash = (x, y, z) => { const t = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return t - Math.floor(t); };

// ── plan 'rooms' ──────────────────────────────────────────────────────────────────────────────────────────────────
const NX = 4, NY = 3, NF = 3, ROOM = 6, FLOOR = 4;
const W = NX * ROOM, D = NY * ROOM, H = NF * FLOOR;
const STAIR = { x0: 1, x1: 5, y0: 1.5, y1: 4.5 };

// Each surface is a rectangle in (u, v) on the plane `axis = at`, with holes.
function roomsSurfaces() {
  const list = [];
  for (let f = 0; f <= NF; f++) {
    // a stairwell in the slab between two floors, in the room the path climbs through
    const holes = f > 0 && f < NF ? [[(f % NX) * ROOM + STAIR.x0, STAIR.y0, (f % NX) * ROOM + STAIR.x1, STAIR.y1]] : [];
    list.push({ axis: 2, at: f * FLOOR, u: [0, W], v: [0, D], holes });
  }
  for (let j = 0; j <= NY; j++) {
    const holes = [];
    if (j > 0 && j < NY) for (let i = 0; i < NX; i++) for (let f = 0; f < NF; f++) holes.push([(i + 0.5) * ROOM - DOOR.half, f * FLOOR, (i + 0.5) * ROOM + DOOR.half, f * FLOOR + DOOR.height]);
    list.push({ axis: 1, at: j * ROOM, u: [0, W], v: [0, H], holes });
  }
  for (let i = 0; i <= NX; i++) {
    const holes = [];
    if (i > 0 && i < NX) for (let j = 0; j < NY; j++) for (let f = 0; f < NF; f++) holes.push([(j + 0.5) * ROOM - DOOR.half, f * FLOOR, (j + 0.5) * ROOM + DOOR.half, f * FLOOR + DOOR.height]);
    list.push({ axis: 0, at: i * ROOM, u: [0, D], v: [0, H], holes });
  }
  return list;
}
const roomsRoom = (p) => Math.min(NX - 1, Math.floor(p[0] / ROOM)) + NX * Math.min(NY - 1, Math.floor(p[1] / ROOM)) + NX * NY * Math.min(NF - 1, Math.floor(p[2] / FLOOR));

// ── plan 'closed' ─────────────────────────────────────────────────────────────────────────────────────────────────
const C = { nx: 8, nf: 5, room: 6, floor: 3, y0: 7.5, y1: 10.5, w: 48, d: 18, h: 15 };
/** The rooms the walk enters: [column, side (0: south of the corridor, 1: north), floor]. */
const C_ENTERED = [[3, 0, 0], [5, 1, 1]];
const closedOpen = (i, side, f) => C_ENTERED.some((r) => r[0] === i && r[1] === side && r[2] === f) || hash(i + 11, side + 5, f + 3) < 0.2;
/** The stairwell in the slab under floor f: at the east end for odd f, the west end for even. */
const closedStair = (f) => (f % 2 ? [C.w - 4.5, C.y0 + 0.4, C.w - 1, C.y1 - 0.4] : [1, C.y0 + 0.4, 4.5, C.y1 - 0.4]);
function closedSurfaces() {
  const list = [];
  for (let f = 0; f <= C.nf; f++) list.push({ axis: 2, at: f * C.floor, u: [0, C.w], v: [0, C.d], holes: f > 0 && f < C.nf ? [closedStair(f)] : [] });
  // the outer walls, and the two walls of the corridor with a door a room: most are closed
  [0, C.y0, C.y1, C.d].forEach((y, k) => {
    const holes = [];
    if (k === 1 || k === 2) for (let i = 0; i < C.nx; i++) for (let f = 0; f < C.nf; f++) {
      if (closedOpen(i, k - 1, f)) holes.push([(i + 0.5) * C.room - DOOR.half, f * C.floor, (i + 0.5) * C.room + DOOR.half, f * C.floor + DOOR.height]);
    }
    list.push({ axis: 1, at: y, u: [0, C.w], v: [0, C.h], holes });
  });
  // the walls between two rooms: no door, and the corridor goes through
  for (let i = 0; i <= C.nx; i++) list.push({ axis: 0, at: i * C.room, u: [0, C.d], v: [0, C.h], holes: i > 0 && i < C.nx ? [[C.y0, 0, C.y1, C.h]] : [] });
  return list;
}
const closedRoom = (p) => {
  const band = p[1] < C.y0 ? 0 : p[1] <= C.y1 ? 1 : 2, f = Math.min(C.nf - 1, Math.floor(p[2] / C.floor));
  return (band === 1 ? 0 : Math.min(C.nx - 1, Math.floor(p[0] / C.room))) + C.nx * band + 3 * C.nx * f;
};

const PLANS = {
  rooms: { side: 24, levels: 4, surfaces: roomsSurfaces, room: roomsRoom, path: roomsPath },
  closed: { side: 48, levels: 5, surfaces: closedSurfaces, room: closedRoom, path: closedPath },
};
let PLAN = PLANS.rooms;
const inHole = (s, u, v) => s.holes.some((h) => u > h[0] && u < h[2] && v > h[1] && v < h[3]);
/** (u, v) on a surface to x, y, z. */
function place(s, u, v, out) {
  if (s.axis === 2) { out[0] = u; out[1] = v; out[2] = s.at; }
  else if (s.axis === 1) { out[0] = u; out[1] = s.at; out[2] = v; }
  else { out[0] = s.at; out[1] = u; out[2] = v; }
  return out;
}

// value noise, the same at every level: a level samples it on its own grid
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t), a = s(xf), b = s(yf), c = s(zf);
  let n = 0;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1, dy = (k >> 1) & 1, dz = (k >> 2) & 1;
    n += hash(xi + dx, yi + dy, zi + dz) * (dx ? a : 1 - a) * (dy ? b : 1 - b) * (dz ? c : 1 - c);
  }
  return n;
}
/** A room's own hue, darker joints every 75 cm, grain. */
function colour(p, out) {
  const room = PLAN.room(p);
  const hue = hash(room, 7, 3) * 6, k = Math.floor(hue), f = hue - k;
  const rgb = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][k % 6];
  const joint = [0, 1, 2].some((a) => Math.abs(((p[a] + 0.375) % 0.75) - 0.375) < 0.04) ? 0.55 : 1;
  const grain = 0.75 + 0.25 * noise(p[0] * 9, p[1] * 9, p[2] * 9);
  for (let i = 0; i < 3; i++) out[i] = Math.round(255 * (0.35 + 0.65 * rgb[i]) * joint * grain);
  return out;
}

function glb(json, bin) {
  const text = Buffer.from(JSON.stringify(json));
  const jsonPad = (4 - (text.length % 4)) % 4, binPad = (4 - (bin.length % 4)) % 4;
  const out = Buffer.alloc(12 + 8 + text.length + jsonPad + 8 + bin.length + binPad, 0x20);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length + jsonPad, 12); out.writeUInt32LE(0x4e4f534a, 16); text.copy(out, 20);
  const at = 20 + text.length + jsonPad;
  out.writeUInt32LE(bin.length + binPad, at); out.writeUInt32LE(0x004e4942, at + 4); bin.copy(out, at + 8);
  out.fill(0, at + 8 + bin.length);
  return out;
}

/** One tile's vertices (tileset frame, z up) as a .glb (y up): triangles when `index` is given, else points. */
function tileGlb(pos, col, nor, index) {
  const n = pos.length / 3, vertex = Buffer.alloc(n * (nor ? 28 : 16));
  const stride = nor ? 28 : 16, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 2], -pos[i * 3 + 1]];
    for (let a = 0; a < 3; a++) { const v = Math.fround(p[a]); vertex.writeFloatLE(v, i * stride + a * 4); min[a] = Math.min(min[a], v); max[a] = Math.max(max[a], v); }
    if (nor) { vertex.writeFloatLE(nor[i * 3], i * stride + 12); vertex.writeFloatLE(nor[i * 3 + 2], i * stride + 16); vertex.writeFloatLE(-nor[i * 3 + 1], i * stride + 20); }
    const c = i * stride + (nor ? 24 : 12);
    vertex[c] = col[i * 3]; vertex[c + 1] = col[i * 3 + 1]; vertex[c + 2] = col[i * 3 + 2]; vertex[c + 3] = 255;
  }
  const indices = index ? Buffer.from(new Uint16Array(index).buffer) : Buffer.alloc(0);
  const bufferViews = [{ buffer: 0, byteOffset: 0, byteLength: vertex.length, byteStride: stride, target: 34962 }];
  const accessors = [{ bufferView: 0, byteOffset: 0, componentType: 5126, count: n, type: 'VEC3', min, max }];
  const attributes = { POSITION: 0 };
  if (nor) { attributes.NORMAL = accessors.length; accessors.push({ bufferView: 0, byteOffset: 12, componentType: 5126, count: n, type: 'VEC3' }); }
  attributes.COLOR_0 = accessors.length;
  accessors.push({ bufferView: 0, byteOffset: nor ? 24 : 12, componentType: 5121, normalized: true, count: n, type: 'VEC4' });
  const primitive = { attributes, mode: index ? 4 : 0, material: 0 };
  if (index) {
    bufferViews.push({ buffer: 0, byteOffset: vertex.length, byteLength: indices.length, target: 34963 });
    primitive.indices = accessors.length;
    accessors.push({ bufferView: 1, componentType: 5123, count: index.length, type: 'SCALAR' });
  }
  return glb({
    asset: { version: '2.0', generator: 'occlusion-fixture' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [primitive] }],
    // walls are sheets seen from both sides
    materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
    buffers: [{ byteLength: vertex.length + indices.length }], bufferViews, accessors,
  }, Buffer.concat([vertex, indices]));
}

/** The cells of one level: key "x_y_z" to what the surfaces put in it. */
function level(kind, l, quads) {
  const cell = PLAN.side / 2 ** l, step = cell / quads, cells = new Map();
  const p = [0, 0, 0], c = [0, 0, 0], q = [0, 0, 0];
  const cellOf = (x, y, z) => {
    // a wall on the border of two cells belongs to the lower one
    const k = [x, y, z].map((v) => Math.min(2 ** l - 1, Math.max(0, Math.floor((v - 1e-6) / cell))));
    const key = k.join('_');
    let t = cells.get(key);
    if (!t) cells.set(key, (t = { k, pos: [], col: [], nor: [], index: [], seen: new Map() }));
    return t;
  };
  PLAN.surfaces().forEach((s, si) => {
    const nu = Math.round((s.u[1] - s.u[0]) / step), nv = Math.round((s.v[1] - s.v[0]) / step);
    const normal = [0, 0, 0]; normal[s.axis] = 1;
    const vertex = (t, iu, iv) => {
      const key = `${si}:${iu}:${iv}`;
      let id = t.seen.get(key);
      if (id !== undefined) return id;
      place(s, s.u[0] + iu * step, s.v[0] + iv * step, p);
      colour(p, c);
      // a few centimetres in and out of the plane, the same function at every level
      p[s.axis] += 0.06 * (noise(p[0] * 1.7, p[1] * 1.7, p[2] * 1.7) - 0.5);
      id = t.pos.length / 3;
      t.pos.push(p[0], p[1], p[2]); t.col.push(c[0], c[1], c[2]); t.nor.push(...normal);
      t.seen.set(key, id);
      return id;
    };
    if (kind === 'mesh') {
      for (let iu = 0; iu < nu; iu++) for (let iv = 0; iv < nv; iv++) {
        const u = s.u[0] + (iu + 0.5) * step, v = s.v[0] + (iv + 0.5) * step;
        if (inHole(s, u, v)) continue;
        place(s, u, v, q);
        const t = cellOf(q[0], q[1], q[2]);
        const a = vertex(t, iu, iv), b = vertex(t, iu + 1, iv), d = vertex(t, iu + 1, iv + 1), e = vertex(t, iu, iv + 1);
        t.index.push(a, b, d, a, d, e);
      }
    } else {
      for (let iu = 0; iu <= nu; iu++) for (let iv = 0; iv <= nv; iv++) {
        if (l > 0 && iu % 2 === 0 && iv % 2 === 0) continue;       // the level above has it
        const u = s.u[0] + iu * step, v = s.v[0] + iv * step;
        if (inHole(s, u, v)) continue;
        place(s, u, v, q);
        vertex(cellOf(q[0], q[1], q[2]), iu, iv);
      }
    }
  });
  return { cell, step, cells };
}

/**
 * Write the fixture; returns { tileset, tiles, bytes, path }. `path`: waypoints { p, look } in the tileset's frame.
 */
export function buildFixture(outDir, { kind = 'mesh', plan = 'rooms', levels } = {}) {
  PLAN = PLANS[plan];
  if (!PLAN) throw new Error(`unknown plan ${plan}: rooms or closed`);
  levels ??= PLAN.levels;
  const quads = kind === 'mesh' ? 16 : 32, dir = path.join(outDir, plan === 'rooms' ? kind : `${plan}-${kind}`);
  fs.rmSync(dir, { recursive: true, force: true });
  const all = [];
  for (let l = 0; l <= levels; l++) all.push(level(kind, l, quads));
  let tiles = 0, bytes = 0;
  const node = (l, k) => {
    const lv = all[l], t = lv.cells.get(k.join('_'));
    if (!t && l === levels) return null;
    const children = [];
    if (l < levels) for (let c = 0; c < 8; c++) {
      const child = node(l + 1, [k[0] * 2 + (c & 1), k[1] * 2 + ((c >> 1) & 1), k[2] * 2 + ((c >> 2) & 1)]);
      if (child) children.push(child);
    }
    if (!t && !children.length) return null;
    const h = lv.cell / 2, pad = 0.05;
    const out = {
      boundingVolume: { box: [(k[0] + 0.5) * lv.cell, (k[1] + 0.5) * lv.cell, (k[2] + 0.5) * lv.cell, h + pad, 0, 0, 0, h + pad, 0, 0, 0, h + pad] },
      geometricError: l === levels ? 0 : lv.step,
    };
    if (t) {
      const uri = `${l}/${k.join('_')}.glb`, file = path.join(dir, uri);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const data = tileGlb(t.pos, t.col, kind === 'mesh' ? t.nor : null, kind === 'mesh' ? t.index : null);
      fs.writeFileSync(file, data);
      tiles++; bytes += data.length;
      out.content = { uri };
    }
    if (children.length) out.children = children;
    return out;
  };
  const root = node(0, [0, 0, 0]);
  root.refine = kind === 'mesh' ? 'REPLACE' : 'ADD';
  fs.writeFileSync(path.join(dir, 'tileset.json'), JSON.stringify({ asset: { version: '1.1' }, geometricError: all[0].step * 2, root }));
  return { tileset: path.join(dir, 'tileset.json'), folder: path.basename(dir), tiles, bytes, path: PLAN.path() };
}

/** The folder a fixture is written to under the output folder, and its walk, without writing it. */
export function fixtureInfo(plan = 'rooms', kind = 'mesh') {
  if (!PLANS[plan]) throw new Error(`unknown plan ${plan}: rooms or closed`);
  return { folder: plan === 'rooms' ? kind : `${plan}-${kind}`, path: PLANS[plan].path() };
}

/** Eye height 1.6 m: along the middle row of the ground floor, into a corner room, up its stairwell, and back on the floor above. */
function roomsPath() {
  const eye = 1.6, room = (i, j, f = 0) => [(i + 0.5) * ROOM, (j + 0.5) * ROOM, f * FLOOR + eye];
  const stair = (f) => [(f % NX) * ROOM + 3, 3, f * FLOOR + eye];
  return looking([room(0, 1), room(1, 1), room(2, 1), room(3, 1), room(3, 0), room(2, 0), stair(1), [stair(1)[0], 3, FLOOR + eye], room(1, 1, 1), room(2, 1, 1), room(2, 2, 1)]);
}
export const fixturePath = roomsPath;

/**
 * Eye height 1.6 m: east along the ground floor's corridor, into an open room and out, to the stairwell at the east
 * end, up, back west along the first floor's corridor, into an open room there and out.
 */
function closedPath() {
  const eye = 1.6, y = (C.y0 + C.y1) / 2, door = (i) => (i + 0.5) * C.room, up = (C.w - 4.5 + C.w - 1) / 2;
  const [a, b] = C_ENTERED, z0 = eye, z1 = C.floor + eye;
  const stops = looking([[2, y, z0], [10, y, z0], [door(a[0]), y, z0], [door(a[0]), 3.5, z0], [door(a[0]), y, z0], [30, y, z0], [up, y, z0], [up, y, z1],
    [door(b[0]) + 6, y, z1], [door(b[0]), y, z1], [door(b[0]), C.d - 3.5, z1], [door(b[0]), y, z1], [15, y, z1]]);
  // under the stairwell: turn round and look back down the corridor while climbing
  stops[6].look = [up - 1, y, z0];
  return stops;
}

/** Waypoints { p, look } from positions: look where the walk goes, level. */
function looking(stops) {
  const out = [];
  for (let i = 0; i < stops.length; i++) {
    const p = stops[i], next = stops[Math.min(i + 1, stops.length - 1)], prev = stops[Math.max(i - 1, 0)];
    const to = i + 1 < stops.length ? next : [2 * p[0] - prev[0], 2 * p[1] - prev[1], p[2]];
    let dx = to[0] - p[0], dy = to[1] - p[1];
    if (Math.hypot(dx, dy) < 1e-6) { dx = 1; dy = 0; }
    const l = Math.hypot(dx, dy);
    out.push({ p, look: [p[0] + dx / l, p[1] + dy / l, p[2]] });
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
  const out = args[0] && !args[0].startsWith('--') ? args[0] : null;
  if (!out) { console.error('usage: occlusion-fixture.mjs <outDir> [--kind mesh|points|both] [--plan rooms|closed] [--levels n]'); process.exit(1); }
  const kind = opt('kind', 'both');
  for (const k of kind === 'both' ? ['mesh', 'points'] : [kind]) {
    const r = buildFixture(out, { kind: k, plan: opt('plan', 'rooms'), levels: opt('levels', null) ? Number(opt('levels', null)) : undefined });
    console.log(`${k}: ${r.tiles} tiles, ${(r.bytes / 1048576).toFixed(1)} MB, ${r.tileset}`);
  }
}
