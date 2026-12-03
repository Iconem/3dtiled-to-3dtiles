// Helpers for the buildings tests: a vector-tile writer, synthetic footprints, and checks on a mesh.
import Pbf from 'pbf';
import { tileWidthM } from './grid.js';

/**
 * A Mapbox vector tile from `{ layerName: [{ props, rings }] }`, rings as [x, y] in tile units: polygons, or a point
 * for a feature given as `{ props, point: [x, y] }`.
 */
export function encodeTile(layers, extent = 4096) {
  const pbf = new Pbf();
  for (const [name, features] of Object.entries(layers)) {
    pbf.writeMessage(3, (layer, out) => {
      out.writeVarintField(15, 2);
      out.writeStringField(1, name);
      const keys = [], values = [], keyOf = new Map(), valueOf = new Map();
      const encoded = layer.map(({ props = {}, rings, point }) => {
        const tags = [];
        for (const [k, v] of Object.entries(props)) {
          if (!keyOf.has(k)) { keyOf.set(k, keys.length); keys.push(k); }
          const vk = `${typeof v}:${v}`;
          if (!valueOf.has(vk)) { valueOf.set(vk, values.length); values.push(v); }
          tags.push(keyOf.get(k), valueOf.get(vk));
        }
        const geom = [];
        let cx = 0, cy = 0;
        const zz = (n) => (n << 1) ^ (n >> 31);
        if (point) geom.push(9, zz(point[0]), zz(point[1]));
        for (const ring of rings ?? []) {
          geom.push(9, zz(ring[0][0] - cx), zz(ring[0][1] - cy)); [cx, cy] = ring[0];
          geom.push(2 | ((ring.length - 1) << 3));
          for (let i = 1; i < ring.length; i++) { geom.push(zz(ring[i][0] - cx), zz(ring[i][1] - cy)); [cx, cy] = ring[i]; }
          geom.push(15);
        }
        return { tags, geom, type: point ? 1 : 3 };
      });
      for (const f of encoded) out.writeMessage(2, (g, o) => { o.writePackedVarint(2, g.tags); o.writeVarintField(3, g.type); o.writePackedVarint(4, g.geom); }, f);
      for (const k of keys) out.writeStringField(3, k);
      for (const v of values) out.writeMessage(4, (val, o) => {
        if (typeof val === 'string') o.writeStringField(1, val);
        else if (typeof val === 'boolean') o.writeBooleanField(7, val);
        else o.writeDoubleField(3, val);
      }, v);
      out.writeVarintField(5, extent);
    }, features);
  }
  return pbf.finish();
}

/** A z14 tile in Paris, used by the tests. */
export const TILE = { z: 14, x: 8298, y: 5636 };
/** Tile units per metre in TILE. */
export const UNITS_PER_M = 4096 / tileWidthM(TILE.z, TILE.y);

/**
 * A rectangle of `w` × `d` metres centred at (cx, cy) tile units, turned by `angle` degrees, as a ring wound the
 * way vector tiles wind an outer ring (clockwise on screen, y down).
 */
export function rect(cx, cy, w, d, angle = 0) {
  const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180), hw = (w / 2) * UNITS_PER_M, hd = (d / 2) * UNITS_PER_M;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
}

/** A synthetic footprint feature, as tileFootprints returns them. */
export const feature = (polygons, props = {}, mode = 'whole') => ({ props, part: false, mode, polygons });

/** Triangles of a mesh as [[x, y, z] × 3], in the local east-north-up frame (the GLB is Y-up: x, up, −north). */
export function trianglesOf(mesh, featureId = null) {
  const out = [];
  const p = (i) => [mesh.positions[i * 3], -mesh.positions[i * 3 + 2], mesh.positions[i * 3 + 1]];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];
    if (featureId != null && mesh.featureIds[a] !== featureId) continue;
    out.push({ pts: [p(a), p(b), p(c)], normal: [mesh.normals[a * 3], -mesh.normals[a * 3 + 2], mesh.normals[a * 3 + 1]] });
  }
  return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * What a closed, outward-facing solid must satisfy:
 *   - `open`: edges not shared by exactly two triangles running opposite ways (0 for a watertight solid);
 *   - `volume`: by the divergence theorem, positive when the faces point outward;
 *   - `flipped`: triangles whose winding disagrees with the normal stored on their vertices.
 */
export function solidChecks(tris) {
  const key = (p) => p.map((v) => Math.round(v * 1000)).join(',');
  const edges = new Map();
  let volume = 0, flipped = 0, area = 0;
  for (const { pts: [a, b, c], normal } of tris) {
    const n = cross(sub(b, a), sub(c, a));
    if (dot(n, normal) <= 0) flipped++;
    area += Math.hypot(...n) / 2;
    volume += dot(a, cross(b, c)) / 6;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const ku = key(u), kv = key(v);
      if (ku === kv) continue;
      const fwd = `${ku}|${kv}`, back = `${kv}|${ku}`;
      if (edges.get(back) > 0) edges.set(back, edges.get(back) - 1); else edges.set(fwd, (edges.get(fwd) || 0) + 1);
    }
  }
  let open = 0;
  for (const n of edges.values()) open += n;
  return { open, volume, flipped, area };
}

/** Parse a GLB: { json, bin }. */
export function parseGlb(glb) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLength = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength)));
  const binStart = 20 + jsonLength;
  const bin = binStart < glb.length ? glb.subarray(binStart + 8, binStart + 8 + dv.getUint32(binStart, true)) : new Uint8Array(0);
  return { json, bin };
}
