/**
 * Georeferenced tilesets on the flat Web Mercator map, unrolled tile by tile.
 *
 * After Garrett Johnson's MapProjectionPlugin (NASA-AMMOS/3DTilesRendererJS#1704, branch `2d-view`,
 * example/three/src/plugins/MapProjectionPlugin.js, Apache-2.0, Copyright 2020 California Institute of Technology):
 * from it come the idea of projecting bounding volumes in `preprocessNode` and content in `processTileModel`, the
 * 3 × 3 × 3 sampling of a volume, the unwrapping of longitudes around its centre, and the error scaled by the
 * projection's stretch. Changed here:
 *
 * - The frame is this viewer's map (lib/flatView.ts): x east, y north, z up, Web Mercator metres, and heights multiplied
 *   by the Mercator scale sec φ, as the flat terrain's are (see MercatorTerrain in ThreeDTRjsViewer): nothing is
 *   stretched vertically, anywhere.
 * - A tile gets ONE matrix: the map's derivative at its centre (its east, north, up there, each at its own scale), exact
 *   to the first order. It costs microseconds, keeps compressed and instanced geometry as it is, and normals follow by
 *   themselves. What it leaves out is of second order, about r² / 2R up and down at r from the centre (2 cm at 500 m,
 *   8 cm at 1 km, 2 m at 5 km) and as much sideways at mid latitudes. It is measured on each tile's volume, and only
 *   where it exceeds TOLERANCE_M and an eighth of the tile's geometric error (2 px when the target is 16 px, a quarter
 *   of one at 2 px) are the vertices moved by that remainder, in their own frame. Normals turn by r / R at most (0.1° at
 *   10 km), so they are never recomputed.
 * - The tileset's own volumes, transforms and errors are left alone: implicit tiling divides them, and the octree point
 *   sizes measure against them. Only the renderer's volume of each tile is replaced, and the error it compares.
 * - Splats take the matrix only: a Gaussian has no vertices to move.
 * - Nested renderers (lib/nativeLeaves.ts) take a `frame`: their group's coordinates to ECEF.
 *
 * Longitudes follow the parent tile, so a dataset across the antimeridian stays in one piece, past the map's edge.
 * Latitudes stop at the map's (85.05°): what lies beyond is flattened on its edge.
 */
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';

const A = WGS84_ELLIPSOID.radius.x, B = WGS84_ELLIPSOID.radius.z;
const E2 = 1 - (B * B) / (A * A), EP2 = (A * A) / (B * B) - 1;
const TAU = 2 * Math.PI;
/** The map's last latitude, where it is as high as it is wide. */
const MAX_LAT = 2 * Math.atan(Math.exp(Math.PI)) - Math.PI / 2;
/** A tile's matrix may be this far off (metres on the ground) before its vertices are moved. */
export const TOLERANCE_M = 0.1;
const TOLERANCE_OF_ERROR = 1 / 8;
/** Volumes past this radius, or around the Earth's centre, are bounded by their longitudes and latitudes. */
const WIDE_M = 5e5;
/** Volumes under this radius are straight on the map (6 mm off at most). */
const SMALL_M = 200;
/** The heights such a volume may hold: below any trench, at the edge of space. */
const LOWEST_M = -12000, HIGHEST_M = 100000;

type Geo = { lon: number; lat: number; h: number };
const geo: Geo = { lon: 0, lat: 0, h: 0 };

/** ECEF to geodetic, in one step (Bowring 1985): under a micrometre off near the ground, finite everywhere. */
function toGeo(x: number, y: number, z: number, out: Geo): Geo {
  const p = Math.hypot(x, y), t = Math.atan2(z * A, p * B), s = Math.sin(t), c = Math.cos(t);
  const lat = Math.atan2(z + EP2 * B * s * s * s, p - E2 * A * c * c * c), sl = Math.sin(lat);
  out.lon = p > 1e-3 ? Math.atan2(y, x) : 0;
  out.lat = lat;
  out.h = p * Math.cos(lat) + z * sl - A * Math.sqrt(1 - E2 * sl * sl);
  return out;
}

const clampLat = (lat: number) => Math.min(MAX_LAT, Math.max(-MAX_LAT, lat));
const unwrap = (lon: number, near: number) => lon + TAU * Math.round((near - lon) / TAU);

/** Longitude, latitude (radians) and height onto the map. */
export function toMap(lon: number, lat: number, h: number, out: THREE.Vector3): THREE.Vector3 {
  const la = clampLat(lat);
  return out.set(A * lon, A * Math.asinh(Math.tan(la)), h / Math.cos(la));
}

/** A point of the map back to longitude, latitude (radians) and height. */
export function mapToGeo(p: THREE.Vector3, out: { lon: number; lat: number; h: number }) {
  out.lon = p.x / A;
  out.lat = 2 * Math.atan(Math.exp(p.y / A)) - Math.PI / 2;
  out.h = p.z * Math.cos(out.lat);
  return out;
}

/** An ECEF point onto the map, on the side of the antimeridian `lonNear` is on. */
export function ecefToMap(p: THREE.Vector3, lonNear: number, out: THREE.Vector3): THREE.Vector3 {
  toGeo(p.x, p.y, p.z, geo);
  return toMap(unwrap(geo.lon, lonNear), geo.lat, geo.h, out);
}

/** The map's derivative at an ECEF point, as the matrix that takes its neighbourhood to the map. */
export function mapMatrixAt(p: THREE.Vector3, lonNear: number, out: THREE.Matrix4): THREE.Matrix4 {
  toGeo(p.x, p.y, p.z, geo);
  const { lon, lat, h } = geo;
  const sl = Math.sin(lon), cl = Math.cos(lon), sp = Math.sin(lat), cp = Math.cos(lat);
  const k = 1 / Math.cos(clampLat(lat));
  const w = 1 - E2 * sp * sp, N = A / Math.sqrt(w), M = (A * (1 - E2)) / (w * Math.sqrt(w));   // radii of curvature
  const e = (A * k) / Math.max(N + h, 1e5), n = (A * k) / Math.max(M + h, 1e5);                 // map metres per metre
  const tilt = (h * k * Math.tan(clampLat(lat))) / Math.max(M + h, 1e5);                         // z = h sec φ rises with φ
  const o = toMap(unwrap(lon, lonNear), lat, h, new THREE.Vector3());
  // rows: e · east, n · north, k · up + tilt · north
  const r = [-e * sl, e * cl, 0, -n * sp * cl, -n * sp * sl, n * cp,
    k * cp * cl - tilt * sp * cl, k * cp * sl - tilt * sp * sl, k * sp + tilt * cp];
  return out.set(
    r[0], r[1], r[2], o.x - (r[0] * p.x + r[1] * p.y + r[2] * p.z),
    r[3], r[4], r[5], o.y - (r[3] * p.x + r[4] * p.y + r[5] * p.z),
    r[6], r[7], r[8], o.z - (r[6] * p.x + r[7] * p.y + r[8] * p.z),
    0, 0, 0, 1);
}

/** What a tile keeps on `engineData.map`. */
export interface MapTile {
  /** Its own longitude (radians), unwrapped toward its parent's, and the longitudes it spans. */
  lon: number; width: number;
  /** Map metres per metre (sec φ). */
  k: number;
  /** ECEF → map around the tile's centre, and how far off it is within the tile's volume, in metres. */
  matrix: THREE.Matrix4; off: number;
}
/** Map metres per metre at a tile: 1 anywhere but on the flat map. */
export const mapScaleOf = (tile: any): number => tile?.engineData?.map?.k ?? 1;

const IDENTITY = new THREE.Matrix4();
const m1 = new THREE.Matrix4(), box = new THREE.Box3();
const v = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Vector3(), a = new THREE.Vector3();
const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const half = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const STEPS = [-1, 0, 1];

export class MapProjectionPlugin {
  name = 'MAP_PROJECTION_PLUGIN';
  /** After the plugins that read a tile in its own frame (the octree point sizes, at 0). */
  priority = 100;
  tiles: any = null;
  /** False for a tileset with no place on Earth: nothing is projected, the viewer places it. */
  active = true;
  /** For the checks: tiles placed, tiles with moved vertices, and the time both took. */
  stats = { tiles: 0, moved: 0, vertices: 0, matrixMs: 0, movedMs: 0, volumeMs: 0, volumes: 0 };
  private frame: THREE.Matrix4 | null;
  private lonNear: number;
  private content: boolean;

  /**
   * `frame`: the renderer's group to ECEF (identity when left out), and the longitude it is near. `content: false`:
   * another plugin puts the content on the map (lib/flatWorldTerrain.ts), only volumes and errors are projected here.
   */
  constructor({ frame = null, lonNear = 0, content = true }: { frame?: THREE.Matrix4 | null; lonNear?: number; content?: boolean } = {}) {
    this.frame = frame;
    this.lonNear = lonNear;
    this.content = content;
  }

  init(tiles: any) {
    this.tiles = tiles;
    tiles.addEventListener('load-model', this.onLoad);
    // The renderer runs its plugins' hooks before its own, and the volumes exist only after it: both calls are wrapped.
    const { preprocessNode, calculateTileViewError } = tiles;
    tiles.preprocessNode = (tile: any, dir: string, parent: any = null) => {
      preprocessNode.call(tiles, tile, dir, parent);
      const t0 = performance.now();
      this.projectVolume(tile, parent);
      this.stats.volumeMs += performance.now() - t0; this.stats.volumes++;
    };
    tiles.calculateTileViewError = (tile: any, target: any) => {
      calculateTileViewError.call(tiles, tile, target);
      target.error *= mapScaleOf(tile);
    };
  }

  dispose() {
    if (!this.tiles) return;
    delete this.tiles.preprocessNode;                           // back to the class's own
    delete this.tiles.calculateTileViewError;
    this.tiles.removeEventListener('load-model', this.onLoad);
    this.tiles = null;
  }

  /** A tile another plugin parsed (the splat plugin) never goes through `processTileModel`. */
  private onLoad = ({ scene, tile }: any) => { if (!scene.userData.onMap) this.processTileModel(scene, tile); };

  /** The renderer's volume of a tile, on the map. Again when the tile's own volume changes (terrain heights). */
  projectVolume(tile: any, parent: any) {
    const bv = tile.engineData.boundingVolume;
    const region: number[] | undefined = tile.boundingVolume.region;
    const toEcef = this.frame ?? IDENTITY;
    // the volume's centre and half axes, in ECEF
    if (!region) {
      if (bv.obb) {
        m1.multiplyMatrices(toEcef, bv.obb.transform);
        bv.obb.box.getCenter(c).applyMatrix4(m1);
        bv.obb.box.getSize(v).multiplyScalar(0.5);
        half.forEach((h, i) => h.setFromMatrixColumn(m1, i).multiplyScalar(v.getComponent(i)));
      } else if (bv.sphere) {
        c.copy(bv.sphere.center).applyMatrix4(toEcef);
        const r = bv.sphere.radius * toEcef.getMaxScaleOnAxis();
        // turned to east, north, up: a cube along the Earth's axes would reach √3 r up and down
        toGeo(c.x, c.y, c.z, geo);
        WGS84_ELLIPSOID.getEastNorthUpFrame(geo.lat, geo.lon, 0, m1);
        half.forEach((h, i) => h.setFromMatrixColumn(m1, i).multiplyScalar(r));
      } else return;
    }
    const radius = region ? 0 : Math.hypot(half[0].length(), half[1].length(), half[2].length());
    // the viewer's own rule for a local scene (frameToTileset): near the origin, and no planet
    if (!parent && !this.frame) this.active = !!region || c.length() > A / 2 || radius > A / 2;
    if (!this.active) return;

    const above: MapTile | undefined = parent?.engineData?.map;
    const near = above ? (above.width < Math.PI ? above.lon : null) : this.frame ? this.lonNear : null;
    if (region || radius > WIDE_M || c.length() < A - WIDE_M) {
      const range = region ? [...region] : this.rangeOf(c, radius);
      if (range[2] < range[0]) range[2] += TAU;                 // across the antimeridian
      const lon = (range[0] + range[2]) / 2, shift = near === null ? unwrap(lon, 0) - lon : unwrap(lon, near) - lon;
      range[0] += shift; range[2] += shift;
      // Looser than the data as a rule (a sphere around a country reaches its radius up and down): kept to where data is.
      range[4] = Math.max(range[4], LOWEST_M); range[5] = Math.max(Math.min(range[5], HIGHEST_M), range[4]);
      const lat = (range[1] + range[3]) / 2, h = (range[4] + range[5]) / 2;
      // z = h sec φ: widest at the latitude farthest from the equator
      const k = 1 / Math.cos(clampLat(Math.max(Math.abs(range[1]), Math.abs(range[3]))));
      const lo = toMap(range[0], range[1], 0, v), x0 = lo.x, y0 = lo.y;
      const hi = toMap(range[2], range[3], 0, v);
      const z0 = Math.min(range[4], range[4] * k), z1 = Math.max(range[5], range[5] * k);
      this.setBox(bv, [(x0 + hi.x) / 2, (y0 + hi.y) / 2, (z0 + z1) / 2, (hi.x - x0) / 2, 0, 0, 0, (hi.y - y0) / 2, 0, 0, 0, (z1 - z0) / 2]);
      WGS84_ELLIPSOID.getCartographicToPosition(lat, lon, h, c);
      const matrix = mapMatrixAt(c, lon + shift, new THREE.Matrix4());
      // how far off, at the corners, the middle of the sides and both heights, on the ground
      let off = 0;
      const kc = 1 / Math.cos(clampLat(lat));
      if (range[2] - range[0] > 0.5 || range[3] - range[1] > 0.5) off = Infinity;
      else for (const i of STEPS) for (const j of STEPS) for (const l of STEPS) {
        const lo2 = lon + (i * (range[2] - range[0])) / 2, la2 = lat + (j * (range[3] - range[1])) / 2, h2 = h + (l * (range[5] - range[4])) / 2;
        WGS84_ELLIPSOID.getCartographicToPosition(la2, lo2, h2, a).applyMatrix4(matrix);
        off = Math.max(off, a.distanceTo(toMap(lo2 + shift, la2, h2, q)) / kc);
      }
      tile.engineData.map = { lon: lon + shift, width: range[2] - range[0], k: kc, matrix, off } satisfies MapTile;
      return;
    }

    toGeo(c.x, c.y, c.z, geo);
    const lon = unwrap(geo.lon, near ?? 0), k = 1 / Math.cos(clampLat(geo.lat));
    const matrix = mapMatrixAt(c, lon, new THREE.Matrix4());
    // the volume's own directions on the map, made square again (the two scales differ by 0.7 % at most)
    half.forEach((h, i) => axes[i].copy(h).transformDirection(matrix));
    const flat = half.findIndex((h) => h.lengthSq() === 0);
    if (flat >= 0) axes[flat].crossVectors(axes[(flat + 1) % 3], axes[(flat + 2) % 3]).normalize();
    axes[1].addScaledVector(axes[0], -axes[1].dot(axes[0])).normalize();
    axes[2].crossVectors(axes[0], axes[1]);
    const o = toMap(lon, geo.lat, geo.h, new THREE.Vector3());
    if (radius < SMALL_M) {
      // the matrix is exact to millimetres here: most of a tileset's tiles, at a fraction of the cost
      const size = half.map((h) => h.length() * k * 1.01);
      this.setBox(bv, [o.x, o.y, o.z, ...axes[0].multiplyScalar(size[0]), ...axes[1].multiplyScalar(size[1]), ...axes[2].multiplyScalar(size[2])]);
      tile.engineData.map = { lon, width: (2 * radius * k) / A, k, matrix, off: (radius * radius) / A } satisfies MapTile;
      return;
    }
    box.makeEmpty();
    let off = 0;
    for (const i of STEPS) for (const j of STEPS) for (const l of STEPS) {
      v.copy(c).addScaledVector(half[0], i).addScaledVector(half[1], j).addScaledVector(half[2], l);
      ecefToMap(v, lon, q);
      off = Math.max(off, a.copy(v).applyMatrix4(matrix).distanceTo(q) / k);
      q.sub(o);
      box.expandByPoint(a.set(q.dot(axes[0]), q.dot(axes[1]), q.dot(axes[2])));
    }
    box.expandByScalar((off * k) / 4);                          // the surface bends between two samples
    box.getCenter(a); box.getSize(v).multiplyScalar(0.5);
    o.addScaledVector(axes[0], a.x).addScaledVector(axes[1], a.y).addScaledVector(axes[2], a.z);
    this.setBox(bv, [o.x, o.y, o.z, ...axes[0].multiplyScalar(v.x), ...axes[1].multiplyScalar(v.y), ...axes[2].multiplyScalar(v.z)]);
    tile.engineData.map = { lon, width: (2 * radius * k) / A, k, matrix, off } satisfies MapTile;
  }

  private setBox(bv: any, data: number[]) {
    bv.setObbData(data, IDENTITY);
    bv.sphere = bv.region = bv.regionObb = null;
  }

  /** West, south, east, north, lowest and highest of a wide volume (its axes in `half`). */
  private rangeOf(centre: THREE.Vector3, radius: number): number[] {
    const r = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity];
    const whole = [-Math.PI, -MAX_LAT, Math.PI, MAX_LAT, LOWEST_M, HIGHEST_M];
    if (centre.length() < radius) return whole;                 // the Earth's centre is inside
    const lon0 = toGeo(centre.x, centre.y, centre.z, geo).lon;
    for (const i of STEPS) for (const j of STEPS) for (const l of STEPS) {
      v.copy(centre).addScaledVector(half[0], i).addScaledVector(half[1], j).addScaledVector(half[2], l);
      toGeo(v.x, v.y, v.z, geo);
      const lon = Math.abs(Math.abs(geo.lat) - Math.PI / 2) < 1e-5 ? lon0 : unwrap(geo.lon, lon0);   // no longitude at a pole
      r[0] = Math.min(r[0], lon); r[2] = Math.max(r[2], lon);
      r[1] = Math.min(r[1], geo.lat); r[3] = Math.max(r[3], geo.lat);
      r[4] = Math.min(r[4], geo.h); r[5] = Math.max(r[5], geo.h);
    }
    if (r[2] - r[0] > Math.PI) return whole;
    const arc = Math.max((r[2] - r[0]) * Math.cos((r[1] + r[3]) / 2), r[3] - r[1]);
    r[4] -= A * (1 - Math.cos(Math.min(arc / 2, Math.PI / 2)));  // the ground sinks between the samples (as upstream)
    return r;
  }

  processTileModel(scene: THREE.Object3D, tile: any) {
    const map: MapTile | undefined = tile.engineData.map;
    if (!map || !this.content) return;
    scene.userData.onMap = true;
    const t0 = performance.now();
    const move = map.off > Math.max(TOLERANCE_M, tile.geometricError * TOLERANCE_OF_ERROR);
    if (tile.internal.nativeLeaf) scene.matrix.identity();       // its nested renderers draw on the map themselves
    else {
      if (this.frame) scene.matrix.premultiply(this.frame);
      if (move) this.moveVertices(scene, map);
      scene.matrix.premultiply(map.matrix);
    }
    scene.matrix.decompose(scene.position, scene.quaternion, scene.scale);
    scene.matrixAutoUpdate = false;                              // the matrix has a trace of shear, which decompose() drops
    scene.matrixWorldNeedsUpdate = true;
    this.stats.tiles++;
    this.stats[move ? 'movedMs' : 'matrixMs'] += performance.now() - t0;
  }

  /** Move what the tile's matrix puts off its place. `scene.matrix`: scene → ECEF. */
  private moveVertices(scene: THREE.Object3D, map: MapTile) {
    this.stats.moved++;
    const parent = scene.parent;
    scene.parent = null;
    scene.updateMatrixWorld(true);
    scene.matrixWorld.copy(scene.matrix);
    scene.parent = parent;
    const sources = new Map<THREE.BufferGeometry, any>();       // a geometry shared by two meshes: where its vertices were
    scene.traverse((o: any) => {
      if (o !== scene) { if (o.matrixAutoUpdate) o.updateMatrix(); o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); }
      if (!(o.isMesh || o.isPoints || o.isLine) || o.name === 'GaussianSplatTileMesh') return;
      const toEcef = o.matrixWorld, back = new THREE.Matrix4().multiplyMatrices(map.matrix, toEcef).invert();
      if (o.isInstancedMesh) {
        // each instance is small: its own matrix
        const inst = new THREE.Matrix4();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, inst);
          inst.premultiply(toEcef);
          mapMatrixAt(v.setFromMatrixPosition(inst), map.lon, m1);
          o.setMatrixAt(i, inst.premultiply(m1).premultiply(back));
        }
        o.instanceMatrix.needsUpdate = true;
        o.boundingBox = o.boundingSphere = null;
        this.stats.vertices += o.count;
        return;
      }
      let g: THREE.BufferGeometry = o.geometry;
      const pos: any = sources.get(g) ?? g.getAttribute('position');
      if (!pos) return;
      // a new attribute, in floats: the source may be quantized, interleaved, or shared with another primitive
      const out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        ecefToMap(v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(toEcef), map.lon, q).applyMatrix4(back).toArray(out, i * 3);
      }
      if (sources.has(g)) {
        const copy = new THREE.BufferGeometry();
        for (const [name, attribute] of Object.entries(g.attributes)) copy.setAttribute(name, attribute as any);
        copy.setIndex(g.index); copy.groups = g.groups; copy.userData = g.userData;
        o.geometry = g = copy;
      }
      sources.set(g, pos);
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      if (o.isMesh && map.width > Math.PI) wrapSeam(g, toEcef, back, pos);
      g.boundingBox = null;
      g.computeBoundingSphere();
      this.stats.vertices += pos.count;
    });
  }
}

/**
 * The triangles of a world-wide mesh that cross the antimeridian would stretch over the whole map: each is drawn at both
 * edges instead, whole, with copies of its vertices one map width away. One around a pole has no place on the map.
 */
function wrapSeam(g: THREE.BufferGeometry, toEcef: THREE.Matrix4, back: THREE.Matrix4, pos: any) {
  if (g.groups.length > 1) return;
  const lons = new Float64Array(pos.count), n = g.index ? g.index.count : pos.count;
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(toEcef);
    lons[i] = Math.atan2(v.y, v.x);
  }
  const index: number[] = [], copies = new Map<string, number>(), from: number[] = [], by: number[] = [];
  const copyOf = (id: number, turns: number) => {
    if (!turns) return id;
    const key = `${id}:${turns}`;
    if (!copies.has(key)) { copies.set(key, pos.count + from.length); from.push(id); by.push(turns); }
    return copies.get(key)!;
  };
  for (let i = 0; i + 2 < n; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => (g.index ? g.index.getX(i + j) : i + j)) as [number, number, number];
    const lon = lons[a]!, tb = Math.round((lon - lons[b]!) / TAU), tc = Math.round((lon - lons[c]!) / TAU), side = tb || tc;
    if (Math.abs(lons[b]! + tb * TAU - lons[c]! - tc * TAU) > Math.PI) continue;
    index.push(a, copyOf(b, tb), copyOf(c, tc));
    if (side) index.push(copyOf(a, -side), copyOf(b, tb - side), copyOf(c, tc - side));
  }
  g.setIndex(index);
  g.clearGroups();
  if (!from.length) return;
  const turn = v.set(TAU * A, 0, 0).applyMatrix4(back).sub(q.setFromMatrixPosition(back));
  for (const [name, a] of Object.entries(g.attributes) as [string, any][]) {
    const out = new Float32Array((pos.count + from.length) * a.itemSize);
    for (let i = 0; i < pos.count + from.length; i++) for (let j = 0; j < a.itemSize; j++) {
      const c = i - pos.count;
      out[i * a.itemSize + j] = c < 0 ? a.getComponent(i, j) : a.getComponent(from[c], j) + (name === 'position' ? by[c] * turn.getComponent(j) : 0);
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
}
