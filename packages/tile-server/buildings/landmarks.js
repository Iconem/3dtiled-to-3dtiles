/**
 * buildings/landmarks.js — landmark models in place of extruded footprints (`&landmarks=`).
 *
 * Open Landmarks (https://open-landmarks.benmaps.fr) publishes hand-made models of landmark buildings: a GLB in
 * metres (X east, Y up, Z south, its base at Y = 0), an anchor in degrees, and the outline of what it replaces.
 * A release never changes; the pointer to the latest one does. Read on 2026-12-04: 24 approved models, all in Paris;
 * 88 with those still in review (Paris, San Francisco, London), whose rights are not checked yet.
 *
 *   - the server's thread asks which models meet a tile (landmarksFor): the release pointer and the catalogue are
 *     kept an hour, an index cell (zoom 12) and a model for as long as they fit;
 *   - the tile's task leaves out the footprints a model replaces (replacedBy) and writes the model into the tile's
 *     mesh (addModel): one feature, one row of the table.
 *
 * A model belongs to the tile that holds its anchor. Its outline may reach into the next tile, so every tile it
 * meets leaves the footprints under it out. Only the full-detail tiles (zoom 14) do this: a coarse parent keeps the
 * extruded block, seen from afar.
 *
 * Licence: each model states its own (CC BY 4.0 for most, CC BY-SA 3.0 for a few); the outlines are OpenStreetMap's
 * (ODbL). `channel`: `latest` reads the approved models (passed a rights review), `preview` those in review too.
 */
import { sizedLru } from '../../core/index.js';
import { fetchPublic } from './xyz-source.js';

export const OPEN_LANDMARKS = 'https://open-landmarks.benmaps.fr';
const HOUR_MS = 3600 * 1000;
const MAX_MODEL_BYTES = 8 * 1024 * 1024;
const RAD = Math.PI / 180;

const json = async (url, limit = 4 * 1024 * 1024) => {
  const b = await fetchPublic(url, { limit, accept: 'application/json' });
  return b ? JSON.parse(new TextDecoder().decode(b)) : null;
};

const catalogues = new Map();   // channel → { at, promise }
/** The newest release of a channel (`latest`: approved; `preview`: in review too): where its index is, and which cells hold a model. Kept an hour. */
function latestCatalogue(channel = 'latest') {
  let catalogue = catalogues.get(channel);
  if (!catalogue || Date.now() - catalogue.at > HOUR_MS) {
    const mine = catalogue = { at: Date.now(), promise: (async () => {
      const latest = await json(`${OPEN_LANDMARKS}/api/v1/${channel}.json`);
      const cat = latest?.catalogue ? await json(new URL(latest.catalogue, OPEN_LANDMARKS).href) : null;
      if (!cat?.index?.template || !Array.isArray(cat.index.occupied)) throw new Error('Open Landmarks: no catalogue');
      return { release: String(cat.release), zoom: cat.index.zoom, template: cat.index.template, occupied: new Set(cat.index.occupied) };
    })() };
    mine.promise.catch(() => { if (catalogues.get(channel) === mine) catalogues.delete(channel); });
    catalogues.set(channel, mine);
  }
  return catalogue.promise;
}

let cells = sizedLru(16 * 1024 * 1024);    // index cells of a release, slimmed
let models = sizedLru(96 * 1024 * 1024);   // GLBs, by their address (which names their hash)

/** What a tile needs of an index entry. */
function slim(a) {
  const ring = a.replacementFootprint?.type === 'Polygon' ? a.replacementFootprint.coordinates?.[0] : null;
  if (!Array.isArray(a.anchor) || !a.lods) return null;
  const outline = Array.isArray(ring) && ring.length >= 3 ? ring.map((p) => [Number(p[0]), Number(p[1])]) : null;
  const pts = outline || [a.anchor];
  const box = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const lods = {};
  for (const k of ['low', 'detail']) if (typeof a.lods[k]?.url === 'string') lods[k] = a.lods[k].url;
  return { id: String(a.id), name: String(a.name ?? a.id), anchor: [Number(a.anchor[0]), Number(a.anchor[1])], outline, box, lods,
    license: String(a.artisticLicense ?? ''), reviewed: a.approved === true || a.rightsStatus === 'approved', osm: a.osm?.type && a.osm?.id ? `${a.osm.type}/${a.osm.id}` : '' };
}

/** Fractional tile coordinates of a point at zoom `z`. */
export const tileXY = (lon, lat, z) => [((lon + 180) / 360) * 2 ** z, ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * 2 ** z];

/**
 * The landmarks that meet tile z/x/y: `[]` when there is none.
 * @param {{lod?:'low'|'detail', channel?:'latest'|'preview'}} [o]
 * @returns {Promise<{id:string, name:string, anchor:number[], outline:number[][]|null, license:string, reviewed:boolean, osm:string, glb:Uint8Array|null}[]>}
 *   `outline`: [lon, lat] points of what the model replaces; `glb`: set on the tile that holds the anchor
 */
export async function landmarksFor(z, x, y, { lod = 'detail', channel = 'latest' } = {}) {
  const cat = await latestCatalogue(channel);
  if (z < cat.zoom) return [];
  const k = 2 ** (z - cat.zoom), cx = Math.floor(x / k), cy = Math.floor(y / k);
  if (!cat.occupied.has(`${cx}/${cy}`)) return [];
  const url = new URL(cat.template.replaceAll('{x}', cx).replaceAll('{y}', cy), OPEN_LANDMARKS).href;
  const cell = await cells(url, async () => ((await json(url, 8 * 1024 * 1024))?.assets || []).map(slim).filter(Boolean), (v) => JSON.stringify(v).length * 2);
  const out = [];
  for (const m of cell) {
    const [x0, y1] = tileXY(m.box[0], m.box[1], z), [x1, y0] = tileXY(m.box[2], m.box[3], z);
    if (x1 < x || x0 > x + 1 || y1 < y || y0 > y + 1) continue;
    const [ax, ay] = tileXY(m.anchor[0], m.anchor[1], z), own = Math.floor(ax) === x && Math.floor(ay) === y;
    const file = m.lods[lod] ?? m.lods.detail ?? m.lods.low;
    let glb = null;
    if (own && file) {
      const at = new URL(file, OPEN_LANDMARKS).href;
      glb = await models(at, () => fetchPublic(at, { limit: MAX_MODEL_BYTES, accept: 'model/gltf-binary, */*' }), (v) => v?.byteLength ?? 0);
    }
    out.push({ id: m.id, name: m.name, anchor: m.anchor, outline: m.outline, license: m.license, reviewed: m.reviewed, osm: m.osm, glb });
  }
  return out;
}

/** For tests: forget the catalogue, the cells and the models. */
export function forgetLandmarks() { catalogues.clear(); cells = sizedLru(16 * 1024 * 1024); models = sizedLru(96 * 1024 * 1024); }

/** The credit of the models written into a tile. */
export const landmarksCredit = (licenses) => `landmark models © Open Landmarks contributors (${[...new Set(licenses.filter(Boolean))].sort().join(', ') || 'CC-BY-4.0'})`;

// ── in the tile's task ───────────────────────────────────────────────────────────────────────────
function inRing(px, py, ring) {
  let inside = false;
  for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > py) !== (b[1] > py) && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** The middle of a ring of [x, y] points, weighted by area; of its points when it has no area. */
function centroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
    const w = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += w; cx += (ring[j][0] + ring[i][0]) * w; cy += (ring[j][1] + ring[i][1]) * w;
  }
  if (Math.abs(a) > 1e-9) return [cx / (3 * a), cy / (3 * a)];
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
}

/**
 * A test for the footprints of a tile: is this feature replaced by a model? A feature is, when the middle of its
 * outline lies in a model's outline (what is left of it in this tile, for one cut at the edge).
 * @returns {{replaced:(feature:object)=>boolean, outlines:number[][][]}} `outlines`: one per landmark, in tile units (null without one)
 */
export function replacedBy(landmarks, z, x, y, extent) {
  const outlines = landmarks.map((m) => (m.outline ? m.outline.map(([lon, lat]) => { const [tx, ty] = tileXY(lon, lat, z); return [(tx - x) * extent, (ty - y) * extent]; }) : null));
  const rings = outlines.filter(Boolean);
  const replaced = (feature) => {
    const outer = feature.polygons?.[0]?.[0];
    if (!rings.length || !outer?.length) return false;
    const [cx, cy] = centroid(outer);
    return rings.some((r) => inRing(cx, cy, r));
  };
  return { replaced, outlines };
}

const COMPONENTS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function trs(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation || [0, 0, 0, 1], [sx, sy, sz] = node.scale || [1, 1, 1], [tx, ty, tz] = node.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
function multiply(a, b) {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) r[c * 4 + row] += a[k * 4 + row] * b[c * 4 + k];
  return r;
}

/**
 * The triangles of a plain GLB (no compression, no sparse accessors), in the model's own frame: one entry per
 * primitive, `{ positions, normals, indices, color }`, node transforms applied, `color` the material's base colour
 * (linear, 0 to 255). Throws on a file it cannot read.
 */
export function glbTriangles(glb) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (glb.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB');
  const jsonLength = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength)));
  if (gltf.extensionsRequired?.length) throw new Error(`GLB needs ${gltf.extensionsRequired.join(', ')}`);
  const binAt = 20 + jsonLength + 8, bin = glb.subarray(binAt, binAt + dv.getUint32(20 + jsonLength, true));
  const read = (index) => {
    const acc = gltf.accessors[index], view = gltf.bufferViews[acc.bufferView], Type = COMPONENTS[acc.componentType], width = WIDTH[acc.type];
    if (!Type || !width || acc.sparse || view.buffer !== 0) throw new Error('GLB accessor not readable');
    const start = (view.byteOffset || 0) + (acc.byteOffset || 0), stride = view.byteStride || Type.BYTES_PER_ELEMENT * width;
    const out = new Type(acc.count * width), src = new DataView(bin.buffer, bin.byteOffset + start, Math.min(bin.byteLength - start, stride * (acc.count - 1) + Type.BYTES_PER_ELEMENT * width));
    const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[acc.componentType];
    for (let i = 0; i < acc.count; i++) for (let k = 0; k < width; k++) out[i * width + k] = src[get](i * stride + k * Type.BYTES_PER_ELEMENT, true);
    return out;
  };
  const out = [];
  const walk = (index, above, depth) => {
    const node = gltf.nodes[index];
    if (!node || depth > 32) return;
    const m = above ? multiply(above, trs(node)) : trs(node);
    for (const p of gltf.meshes?.[node.mesh]?.primitives || []) {
      if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION == null) continue;
      const src = read(p.attributes.POSITION), count = src.length / 3;
      const positions = new Float32Array(src.length), normals = new Float32Array(src.length);
      const nsrc = p.attributes.NORMAL != null ? read(p.attributes.NORMAL) : null;
      for (let i = 0; i < count; i++) {
        const X = src[i * 3], Y = src[i * 3 + 1], Z = src[i * 3 + 2];
        positions[i * 3] = m[0] * X + m[4] * Y + m[8] * Z + m[12]; positions[i * 3 + 1] = m[1] * X + m[5] * Y + m[9] * Z + m[13]; positions[i * 3 + 2] = m[2] * X + m[6] * Y + m[10] * Z + m[14];
        if (nsrc) {
          const a = nsrc[i * 3], b = nsrc[i * 3 + 1], c = nsrc[i * 3 + 2];
          const nx = m[0] * a + m[4] * b + m[8] * c, ny = m[1] * a + m[5] * b + m[9] * c, nz = m[2] * a + m[6] * b + m[10] * c, l = Math.hypot(nx, ny, nz) || 1;
          normals[i * 3] = nx / l; normals[i * 3 + 1] = ny / l; normals[i * 3 + 2] = nz / l;
        } else normals[i * 3 + 1] = 1;
      }
      const indices = p.indices != null ? read(p.indices) : Uint32Array.from({ length: count }, (_, i) => i);
      const base = gltf.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor || [0.8, 0.8, 0.8, 1];
      out.push({ positions, normals, indices, color: base.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v * 255)))) });
    }
    for (const c of node.children || []) walk(c, m, depth + 1);
  };
  for (const n of gltf.scenes?.[gltf.scene ?? 0]?.nodes || []) walk(n, null, 0);
  return out;
}

/**
 * Write a model into a tile's mesh, standing on `ground` at (e, n) metres east and north of the tile's centre.
 * @param {import('./mesh.js').MeshWriter} mesh
 * @returns {number} the model's height in metres, or -1 when it holds no triangle
 */
export function addModel(mesh, glb, e, n, ground, id) {
  let top = -1;
  for (const part of glbTriangles(glb)) {
    const { positions: p, normals: q } = part, base = mesh.vertexCount;
    // the model is X east, Y up, Z south
    for (let i = 0; i < p.length; i += 3) {
      mesh.vertex(e + p[i], n - p[i + 2], ground + p[i + 1], q[i], -q[i + 2], q[i + 1], part.color, id);
      if (p[i + 1] > top) top = p[i + 1];
    }
    mesh.triangles(base, part.indices);
  }
  return top;
}
