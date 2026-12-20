/**
 * merge-coarse.js — **a mesh of its own for each group of `3dtiled merge`**, so that something stands in for the group
 * from far away. Without it a group is empty: nothing shows until every tileset under it has loaded its own root.
 *
 *   const { coarse, built, notes } = await buildCoarse({ root, info, frame, dir, uri, triangles, texture })
 *
 * From the bottom up, one group at a time:
 *   1. A tileset gives its coarsest level: what its root holds, or else, branch by branch, the first tiles below it
 *      that hold something (at most DEEPEST levels down). Never below a tile that holds something.
 *      A tileset its root points at is followed; an implicit tiling is read down to its second level only.
 *   2. A group merges what its tilesets and its groups give, simplifies it to the triangle budget and draws the textures
 *      into one (core's gltf-coarse.js). Open edges that meet a tileset outside the group stay in place, so that
 *      neighbouring groups meet. A mesh whose texture islands stop the simplifier gets a new texture.
 *   3. The mesh is written as `<dir>/<id>.glb`, its place on a glTF node (the group's tile has no transform: its
 *      children would inherit it), its geometry compressed the way the tilesets' is (Draco, meshopt or neither).
 *
 * Memory: the meshes of one group's children at a time, and those of the groups above it that are waiting. A tileset
 * whose coarse level is heavy (over HEAVY triangles, or over the budget when that is more) is simplified on its own
 * before it enters its group; a lighter one enters as it is, so that it is simplified, and its texture drawn, once.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildExplicitTileset, mat4Multiply, meshParts, coarseMesh, coarseGlb, meshAsPart } from '3dtiles-convert-core';
import { glbIn, sceneMatrix } from './cut.js';

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** How far below a root with nothing of its own the first content is looked for, and how many triangles one tileset may bring to its group. */
export const DEEPEST = 4, HEAVY = 200000;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const read = (f) => { try { return fs.readFileSync(f); } catch { return null; } };

/**
 * The coarsest level of a tileset on disk that holds something: the contents of its root, or else, in each branch, of
 * the first tile that holds any, down to DEEPEST levels below the root. `m` is the matrix above the root. `error` is
 * the largest geometric error of the tiles that hold them.
 * @returns {{ contents: { file, m, up }[], error: number }}
 */
export async function coarseLevel(file, m = IDENT, seen = new Set()) {
  const out = { contents: [], error: 0 };
  if (seen.has(file)) return out;
  seen.add(file);
  const bytes = read(file);
  if (!bytes) throw new Error(`${file} not found`);
  const ts = JSON.parse(bytes.toString('utf8').replace(/^﻿/, '')), dir = path.dirname(file), up = ts.asset?.gltfUpAxis ?? 'Y';
  // an implicit tiling, as explicit tiles down to its second level: only the first subtree is read
  const explicit = async (tile) => (tile.implicitTiling
    ? (await buildExplicitTileset({ asset: ts.asset, geometricError: ts.geometricError, root: tile }, async (uri) => read(path.resolve(dir, uri)), 2, {}, () => {})).tileset.root : tile);
  const held = async (tile, pm) => {
    const tm = tile.transform ? mat4Multiply(pm, tile.transform) : pm;
    let found = false;
    for (const c of [tile.content, ...(tile.contents ?? [])].filter(Boolean)) {
      const uri = c.uri ?? c.url;
      if (!uri || /^[a-z][a-z0-9+.-]*:/i.test(uri)) continue;
      const f = path.resolve(dir, decodeURIComponent(uri.split(/[?#]/)[0]));
      if (/\.json$/i.test(f)) {
        const sub = await coarseLevel(f, tm, seen);
        if (sub.contents.length) { out.contents.push(...sub.contents); out.error = Math.max(out.error, sub.error); found = true; }
      } else { out.contents.push({ file: f, m: tm, up }); out.error = Math.max(out.error, Number(tile.geometricError) || 0); found = true; }
    }
    return { found, tm };
  };
  const walk = async (tile, pm, depth) => {
    const t = await explicit(tile), h = await held(t, pm);
    if (!h.found && depth < DEEPEST) for (const k of t.children ?? []) await walk(k, h.tm, depth + 1);
  };
  await walk(ts.root, m, 0);
  return out;
}

/**
 * @param {object} o
 * @param {object} o.root, o.info, o.frame   the tree of tiles as merge.js plans it
 * @param {string} o.dir                     where the meshes are written
 * @param {string} o.uri                     that folder as the tileset names it
 * @param {number} o.triangles, o.texture    the budgets of one mesh
 * @param {boolean} [o.redraw=true]          a new texture for a mesh whose islands stop the simplifier (false: colours by vertex)
 * @param {number} [o.heavy=HEAVY]           the triangles over which one tileset's coarse level is simplified on its own first
 * @param {(held, mesh) => number} o.errorOf  the error of a mesh made from content of error `held` (merge.js)
 * @returns {{ coarse: Map, built: object[], notes: string[] }}  `coarse`: tile → { uri, simplify, shrink, scaled, texel } for a
 *   group, { level } for a tileset (the error of the level read from it)
 */
export async function buildCoarse({ root, info, frame, dir, uri, triangles, texture, redraw = true, heavy = HEAVY, errorOf, log = () => {} }) {
  const coarse = new Map(), built = [], notes = [], none = [];
  const leaves = [...info.values()].filter((i) => i.chunk);
  // how near a point must be to a tileset's box to count as touching it
  for (const l of leaves) l.reach = Math.max(0.05, 0.02 * Math.min(l.extent.max[0] - l.extent.min[0], l.extent.max[1] - l.extent.min[1]));
  const worldOf = (o) => [0, 1, 2].map((k) => frame.origin[k] + frame.axes.reduce((s, ax, i) => s + ax[k] * o[i], 0));
  const toGroup = (o) => { const [e, n, u] = frame.axes, w = worldOf(o); return [e[0], n[0], u[0], 0, e[1], n[1], u[1], 0, e[2], n[2], u[2], 0, -dot(e, w), -dot(n, w), -dot(u, w), 1]; };
  const toWorld = (o) => { const [e, n, u] = frame.axes; return [...e, 0, ...n, 0, ...u, 0, ...worldOf(o), 1]; };
  /** True where a point (around `origin`) lies in the box of a tileset that is not one of `own`: another group meets it there. */
  const lockFor = (own, extent, origin) => {
    const near = leaves.filter((l) => !own.has(l) && [0, 1, 2].every((a) => l.extent.min[a] - l.reach <= extent.max[a] && l.extent.max[a] + l.reach >= extent.min[a]));
    if (!near.length) return null;
    return (x, y, z) => {
      const p = [x + origin[0], y + origin[1], z + origin[2]];
      for (const l of near) if (p[0] >= l.extent.min[0] - l.reach && p[0] <= l.extent.max[0] + l.reach && p[1] >= l.extent.min[1] - l.reach && p[1] <= l.extent.max[1] + l.reach && p[2] >= l.extent.min[2] - l.reach && p[2] <= l.extent.max[2] + l.reach) return true;
      return false;
    };
  };

  /** The coarse level of one tileset, around `origin`. Null when it holds no triangle there. */
  const chunkPart = async (t, origin) => {
    const i = info.get(t), c = i.chunk, F = toGroup(origin);
    let prims = [], draco = false, meshopt = false, level;
    try {
      level = await coarseLevel(c.file, c.move ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...c.move, 1] : IDENT);
      for (const k of level.contents) {
        const bytes = read(k.file);
        if (!bytes) { notes.push(`${k.file} is named by its tileset and is not there`); continue; }
        const g = glbIn(bytes, k.file);
        if (!g) continue;
        const parts = await meshParts(g.glb, sceneMatrix(F, k, g.rtc));
        prims.push(...parts.prims); draco ||= parts.draco; meshopt ||= parts.meshopt;
      }
    } catch (e) { notes.push(`${c.name}: its coarse level could not be read (${e.message})`); return null; }
    const count = prims.reduce((s, p) => s + p.idx.length / 3, 0);
    if (!count) { none.push(c.name); return null; }
    let error = Math.min(level.error, i.radius * 16), texel = 0;
    for (const p of prims) p.held = error;                   // each texture answers for the error of its own tileset
    if (count > Math.max(triangles, heavy)) {                // too heavy to wait in memory beside its neighbours
      const m = await coarseMesh(prims, { triangles: Math.max(triangles, heavy), texture, redraw, lock: lockFor(new Set([i]), i.extent, origin) });
      error = errorOf(error, { simplify: m.error, shrink: m.shrink, scaled: m.scaled, texel: m.texel }); texel = m.texel; prims = [meshAsPart(m, undefined, error)];
    }
    coarse.set(t, { level: error });
    return { prims, texel, draco, meshopt, chunks: [i], triangles: count, held: error };
  };

  const visit = async (t, id) => {
    const i = info.get(t);
    if (!i.spatial) {                                        // a group a recipe made, or one that waits for the camera: nothing of its own
      for (const [n, k] of t.children.entries()) if (!info.get(k).chunk) await visit(k, `${id}-${n}`);
      return null;
    }
    const origin = i.extent.min.map((v, a) => (v + i.extent.max[a]) / 2), prims = [], chunks = [];
    let texel = 0, draco = false, meshopt = false, source = 0, missing = 0, held = 0;
    for (const [n, k] of t.children.entries()) {
      let p;
      if (info.get(k).chunk) p = await chunkPart(k, origin);
      else {
        const g = await visit(k, `${id}-${n}`);
        p = g && { ...g, prims: [meshAsPart(g.mesh, g.origin.map((v, a) => v - origin[a]), g.held)] };
      }
      if (!p) { missing++; continue; }
      prims.push(...p.prims); chunks.push(...p.chunks); texel = Math.max(texel, p.texel); held = Math.max(held, p.held); draco ||= p.draco; meshopt ||= p.meshopt; source += p.triangles;
    }
    if (!prims.length) return null;
    const mesh = await coarseMesh(prims, { triangles, texture, redraw, lock: lockFor(new Set(chunks), i.extent, origin) });
    if (!mesh) return null;
    const compress = draco ? 'draco' : meshopt ? 'meshopt' : null, glb = await coarseGlb(mesh, { matrix: toWorld(origin), compress });
    const file = path.join(dir, `${id}.glb`);
    fs.writeFileSync(file, glb);
    texel = Math.max(texel, mesh.texel);
    const made = { simplify: mesh.error, shrink: mesh.shrink, scaled: mesh.scaled, texel };
    coarse.set(t, { uri: `${uri}/${id}.glb`, ...made });
    const b = { id, file, bytes: glb.length, triangles: mesh.triangles, vertices: mesh.vertices, from: mesh.source.triangles, tilesets: chunks.length, mode: mesh.mode, texture: mesh.size, error: mesh.error, shrink: mesh.shrink, scaled: mesh.scaled, texel, locked: mesh.locked, compress, missing,
      // a texture drawn again for the simplified mesh; and whether the mesh is any coarser than what it was made from
      redrawn: mesh.redrawn ?? null, coarser: mesh.error > 0 || mesh.shrink < 0.99 };
    built.push(b);
    log(`  group ${id}: ${chunks.length} tilesets, ${mesh.source.triangles.toLocaleString('en')} → ${mesh.triangles.toLocaleString('en')} triangles, ${mesh.mode === 'texture' ? `texture ${mesh.size.join(' × ')}${mesh.redrawn ? ` drawn again in ${mesh.redrawn.charts.toLocaleString('en')} charts` : ''}` : 'colours by vertex'}, ${(glb.length / 1048576).toFixed(2)} MB${mesh.error ? `, moved by ${mesh.error.toFixed(2)} m` : ''}`);
    return { mesh, origin, texel, draco, meshopt, chunks, triangles: source, held: errorOf(held, made) };
  };

  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^\d+(-\d+)*\.glb$/.test(f)) fs.rmSync(path.join(dir, f), { force: true });       // the meshes of an earlier run
  if (!info.get(root).chunk) await visit(root, '0');
  if (!built.length && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
  if (none.length) notes.push(`${none.length} tilesets hold no triangles at their root or just below it (${none.slice(0, 3).join(', ')}${none.length > 3 ? ', …' : ''}): their group shows nothing for them until it opens`);
  return { coarse, built, notes };
}
