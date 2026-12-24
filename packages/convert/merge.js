/**
 * merge.js — **many tilesets on disk, one tileset.json over them**: the parts of a photogrammetry export, or a general
 * flyover with the detailed models that fill its holes. Nothing is copied: the result points at each tileset's root.
 *
 *   mergeTilesets({ inputs, out })     a folder of neighbouring chunks → groups of neighbours, and groups of those
 *   mergeTilesets({ recipe, out })     a JSON recipe: what stands inside what, and from how far it loads
 *
 * Chunks are grouped by cutting the area in half along each horizontal axis (and along the vertical one when the chunks
 * are stacked), again and again. On a regular grid this is a quadtree or an octree. It asks for no regular grid:
 * a photogrammetry suite may cut its parts by vertex count.
 *
 * A group has no content of its own. What it brings is culling, and a distance under which its children load. It does
 * not bring a coarser model of the whole: from far away every chunk's own root is drawn.
 *
 *   await mergeTilesetsCoarse({ inputs, out })   the same, with a light mesh in each group of neighbours (merge-coarse.js):
 *                                                 from far away one mesh is drawn for a group, and one for the whole
 */
import { tilesetAsset } from '../core/generator.js';
import fs from 'node:fs';
import path from 'node:path';
import { llhToEcef, ecefToLlh, openZip } from '3dtiles-convert-core';

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const apply = (m, [x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);

/** Distance (m) at which an error of 1 m is 16 px on a 1080 px high screen with a 60° field of view. */
export const METRES_PER_ERROR = 1080 / (2 * Math.tan(Math.PI / 6) * 16);

/** Points whose hull encloses a bounding volume, in the frame `m` leads to. A region is ECEF already, so `m` is not applied. */
export function volumePoints(bv, m = IDENT) {
  if (bv?.box) {
    const b = bv.box, out = [];
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1])
      out.push(apply(m, [0, 1, 2].map((a) => b[a] + i * b[3 + a] + j * b[6 + a] + k * b[9 + a])));
    return out;
  }
  if (bv?.sphere) {
    const [x, y, z, r] = bv.sphere, out = [];
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) out.push(apply(m, [x + i * r, y + j * r, z + k * r]));
    return out;
  }
  if (bv?.region) {
    const [w, s, e, n, lo, hi] = bv.region, D = 180 / Math.PI, out = [], STEPS = 4;
    for (let i = 0; i <= STEPS; i++) for (let j = 0; j <= STEPS; j++) for (const h of [lo, hi])
      out.push(llhToEcef((w + (e - w) * i / STEPS) * D, (s + (n - s) * j / STEPS) * D, h));
    return out;
  }
  throw new Error('the root tile has no box, sphere or region');
}

/** The axes everything is measured in: east, north, up at the middle of the data, or the data's own axes when it is local. */
function frameOf(chunks) {
  const all = chunks.flatMap((c) => c.points);
  const mid = [0, 1, 2].map((i) => { let lo = Infinity, hi = -Infinity; for (const p of all) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return (lo + hi) / 2; });
  const placed = chunks.map((c) => { const p = c.points[0]; return len(p) > 6.2e6 && len(p) < 6.6e6; });
  if (placed.some((v) => v !== placed[0])) {
    const odd = chunks.filter((_, i) => placed[i] !== placed[0]).map((c) => c.name);
    throw new Error(`some tilesets are on the globe and some are not: ${odd.slice(0, 5).join(', ')}. Export them all in the same coordinate system`);
  }
  if (!placed[0]) return { onGlobe: false, origin: mid, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
  const [lon, lat] = ecefToLlh(...mid), lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
  return { onGlobe: true, origin: mid, axes: [
    [-Math.sin(lo), Math.cos(lo), 0],
    [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)],
    [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]] };
}

function extentIn(frame, points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    const d = [p[0] - frame.origin[0], p[1] - frame.origin[1], p[2] - frame.origin[2]];
    frame.axes.forEach((ax, i) => { const t = dot(d, ax); min[i] = Math.min(min[i], t); max[i] = Math.max(max[i], t); });
  }
  return { min, max };
}
const union = (list) => ({ min: [0, 1, 2].map((i) => Math.min(...list.map((e) => e.min[i]))), max: [0, 1, 2].map((i) => Math.max(...list.map((e) => e.max[i]))) });

function boxOf(frame, { min, max }) {
  const mid = min.map((v, i) => (v + max[i]) / 2), half = min.map((v, i) => Math.max((max[i] - v) / 2, 1e-3));
  const c = [0, 1, 2].map((k) => frame.origin[k] + frame.axes.reduce((s, ax, i) => s + ax[k] * mid[i], 0));
  return { box: [...c, ...frame.axes.flatMap((ax, i) => ax.map((v) => v * half[i]))] };
}

const median = (v) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };

/**
 * Do the chunks stand on a regular grid? Along each axis, their centres are put into lines; a regular grid has evenly
 * spaced lines. Edge chunks are trimmed to what they hold, so the median of a line is used, and 10% is allowed.
 * Says so and nothing more: the grouping does not depend on it. A grid has one chunk a cell: chunks that overlap, as
 * photogrammetry parts cut by vertex count do, fall several in a cell and are not a grid.
 */
export function gridOf(extents) {
  const line = extents.map(() => []);
  const axes = [0, 1, 2].map((a) => {
    const size = median(extents.map((e) => e.max[a] - e.min[a]));
    const order = extents.map((e, i) => [(e.min[a] + e.max[a]) / 2, i]).sort((x, y) => x[0] - y[0]);
    const lines = [[order[0][0]]];
    line[order[0][1]][a] = 0;
    for (const [c, i] of order.slice(1)) {
      if (c - lines.at(-1).at(-1) > size * 0.4) lines.push([c]); else lines.at(-1).push(c);
      line[i][a] = lines.length - 1;
    }
    const at = lines.map(median), steps = at.slice(1).map((v, i) => v - at[i]);
    if (!steps.length) return { count: 1, step: null, regular: true };
    const step = median(steps);
    return { count: lines.length, step, regular: steps.every((s) => Math.abs(s / step - Math.round(s / step)) < 0.1 && s > step / 2) };
  });
  const cells = axes[0].count * axes[1].count * axes[2].count;
  const oneACell = new Set(line.map((l) => l.join())).size === extents.length;
  return { regular: axes.every((a) => a.regular) && oneACell && cells <= extents.length * 4, axes };
}

/**
 * Two, four or eight cells, cut at the middle of the centres, and never more than `most`: the longest axes are cut
 * first. Null when the chunks all stand in one place.
 */
function cutInHalf(chunks, most = 8) {
  const ext = [0, 1, 2].map((a) => { const c = chunks.map((k) => k.centre[a]); return [Math.min(...c), Math.max(...c)]; });
  const span = ext.map(([lo, hi]) => hi - lo), longest = Math.max(...span);
  if (!(longest > 1e-6)) return null;
  // an axis much shorter than the longest is left for a deeper level, which keeps the groups compact
  const axes = [0, 1, 2].filter((a) => span[a] > longest / 2).sort((a, b) => span[b] - span[a]).slice(0, Math.max(1, Math.floor(Math.log2(most)))).sort();
  const cut = axes.map((a) => [a, (ext[a][0] + ext[a][1]) / 2]);
  const cells = new Map();
  for (const c of chunks) {
    const key = cut.map(([a, at]) => (c.centre[a] >= at ? 1 : 0)).join('');
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(c);
  }
  return { axes: cut.length, cells: [...cells].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v) };
}

/**
 * Split chunks in two along each axis at the middle of their centres, until a group holds `maxChildren` or fewer. No
 * group gets more than `maxChildren` children, but for chunks that all stand in one place: nothing tells them apart.
 */
function groupChunks(chunks, maxChildren) {
  if (chunks.length <= maxChildren) return chunks;
  const halves = cutInHalf(chunks, maxChildren);
  if (!halves) return chunks;                             // all in one place: nothing tells them apart
  let { cells } = halves;
  // A long, narrow site (a street, a canal) is cut along one axis only. Its halves are cut again at once, for four
  // groups a level rather than two, and half the levels.
  if (halves.axes === 1) {
    const finer = cells.flatMap((v) => cutInHalf(v)?.cells ?? [v]);
    if (finer.length <= maxChildren) cells = finer;
  }
  return cells.map((v) => { const g = groupChunks(v, maxChildren); return g.length === 1 ? g[0] : { group: g }; });
}

/** Every tileset.json under a folder, not looking below one that is found: what it refers to is its own business. */
export function findTilesets(dir, skip = null) {
  const here = path.join(dir, 'tileset.json');
  if (fs.existsSync(here) && path.resolve(here) !== skip) return [here];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  return entries.filter((e) => e.isDirectory()).flatMap((e) => findTilesets(path.join(dir, e.name), skip));
}

const contentsOf = (t, out = []) => {
  for (const c of [t.content, ...(t.contents ?? [])]) if (c?.uri ?? c?.url) out.push(c.uri ?? c.url);
  (t.children ?? []).forEach((k) => contentsOf(k, out));
  return out;
};

/**
 * A folder given as an input. When a tileset.json at its top only points at other tilesets (an index, as some tilers
 * write over the parts of one export), those tilesets are merged, not the index. When it holds content of its own, it is
 * merged as one; tilesets below it that it does not point at are listed in `left` (merge stops on them).
 */
export function tilesetsOfFolder(dir, skip = null) {
  const top = path.join(dir, 'tileset.json');
  if (!fs.existsSync(top) || path.resolve(top) === skip) return { files: findTilesets(dir, skip), note: null };
  let uris = [];
  try { uris = contentsOf(JSON.parse(fs.readFileSync(top, 'utf8').replace(/^\uFEFF/, '')).root ?? {}); } catch { /* read again, with its error, as a chunk */ }
  const local = uris.filter((u) => !/^[a-z][a-z0-9+.-]*:/i.test(u)).map((u) => path.resolve(dir, decodeURIComponent(u.split(/[?#]/)[0])));
  if (local.length && local.length === uris.length && local.every((f) => /\.json$/i.test(f) && fs.existsSync(f))) {
    const files = [...new Set(local)];
    return { files, note: `${top} only points at ${files.length} other tilesets: those are merged` };
  }
  const below = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).flatMap((e) => findTilesets(path.join(dir, e.name), skip));
  const used = new Set(local), left = below.filter((f) => !used.has(path.resolve(f)));
  return { files: [top], left, note: left.length ? `${top} is merged as one tileset; ${left.length} other tilesets below it are left out (${left.slice(0, 3).map((f) => path.relative(dir, path.dirname(f))).join(', ')}${left.length > 3 ? ', …' : ''}). Pass their folders to merge them instead` : null };
}

/** Every .3tz archive under a folder, or the file itself. */
export const find3tz = (p) => (!fs.existsSync(p) ? [] : !fs.statSync(p).isDirectory() ? (/\.3tz$/i.test(p) ? [p] : [])
  : fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? find3tz(path.join(p, e.name)) : /\.3tz$/i.test(e.name) ? [path.join(p, e.name)] : [])));

/**
 * Unpack `part.3tz` into a folder `part` beside it, unless that folder already holds a tileset: a tileset cannot point
 * inside an archive. tileset.json is written last, so a run that was stopped half way is done again.
 */
export async function unpack3tz(file) {
  const dir = path.resolve(file.replace(/\.3tz$/i, '')), top = path.join(dir, 'tileset.json');
  if (fs.existsSync(top)) return { dir, unpacked: false };
  const zip = await openZip(file);
  try {
    const names = zip.names.filter((n) => !n.endsWith('/') && n !== '@3dtilesIndex1@');
    if (!names.includes('tileset.json')) throw new Error(`${file}: no tileset.json at its top`);
    for (const n of [...names.filter((x) => x !== 'tileset.json'), 'tileset.json']) {
      const to = path.resolve(dir, n);
      if (!to.startsWith(dir + path.sep)) throw new Error(`${file}: the member ${n} points outside the archive`);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, await zip.read(n));
    }
  } finally { await zip.close?.(); }
  return { dir, unpacked: true };
}

function readChunk(file, outDir, { name, up = 0 } = {}) {
  let ts;
  try { ts = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { throw new Error(`${file}: ${e.message}`); }
  if (!ts.root) throw new Error(`${file}: not a tileset (no root)`);
  let points;
  try { points = volumePoints(ts.root.boundingVolume, ts.root.transform ?? IDENT); } catch (e) { throw new Error(`${file}: ${e.message}`); }
  const rel = path.relative(outDir, file);
  if (path.isAbsolute(rel)) throw new Error(`${file} is on another drive than the output; a tileset can only point at files next to it`);
  return {
    name: name ?? path.basename(path.dirname(file)), up, points, file,
    error: Math.max(Number(ts.geometricError) || 0, Number(ts.root.geometricError) || 0),
    uri: rel.split(path.sep).map(encodeURIComponent).join('/'),
  };
}

/** A height correction, as a move along the vertical at the chunk (or along z for local data). */
function raise(c, onGlobe) {
  if (!c.up) return;
  let dir = [0, 0, 1];
  if (onGlobe) {
    const mid = [0, 1, 2].map((i) => c.points.reduce((s, p) => s + p[i], 0) / c.points.length);
    const [lon, lat] = ecefToLlh(...mid), lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
    dir = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  }
  c.move = dir.map((v) => v * c.up);
  c.points = c.points.map((p) => p.map((v, i) => v + c.move[i]));
}

/**
 * The error of a tileset that declares none, in pixels of its group's texture: a pixel of the texture is then 2 px wide
 * on screen when the group gives way (at 16 px of error).
 */
export const TEXELS_PER_ERROR = 8;

/**
 * The geometric error of a mesh made from content of error `held`: what the simplification moved comes on top, and a
 * texture made half as large doubles it, as the tiler that wrote `held` matched it to the detail of its own texture.
 * `scaled` is that product taken texture by texture (each tileset's error by how much its own texture lost); without
 * it the largest error is divided by the worst loss, which overstates a set of fine and coarse tilesets.
 * Content that declares no error at all (a tileset of one tile) counts from the size of a pixel of the new texture.
 * A little above `held` in any case: a viewer goes straight through a tile whose error is its parent's.
 */
export const coarseError = (held, { simplify, shrink, texel, scaled = null }) => Math.max(held * 1.001 + simplify, held > 0 ? (scaled > 0 ? scaled : held / shrink) : TEXELS_PER_ERROR * texel);

/**
 * The chunks read and grouped: a tree of tiles with volumes, and what each tile is (`info`). Errors come after, in
 * setErrors, as a group with content of its own takes its error from that content.
 */
function planMerge({ inputs = [], recipe = null, base = null, out, maxChildren = 8, loadFrom = null }) {
  const outFile = path.resolve(out), outDir = path.dirname(outFile);
  if (!/\.json$/i.test(outFile)) throw new Error('the output must be a .json file, for instance merged/tileset.json');
  if (loadFrom != null && !(loadFrom > 0)) throw new Error('from is a distance in metres');
  if (!(maxChildren >= 2)) throw new Error('max-children must be 2 or more');
  const all = [], from = path.resolve(base ?? outDir), used = new Set(), notes = [];
  const chunk = (file, opts) => {
    const f = path.resolve(from, file);
    if (f === outFile) throw new Error(`${f} is both an input and the output`);
    if (used.has(f)) throw new Error(`${f} is listed twice`);
    used.add(f);
    const c = readChunk(f, outDir, opts); all.push(c); return c;
  };
  const search = (dir) => {
    const d = path.resolve(from, dir);
    if (!fs.existsSync(d)) throw new Error(`${d} does not exist`);
    let files = [d];
    if (fs.statSync(d).isDirectory()) {
      const f = tilesetsOfFolder(d, outFile);
      if (f.left?.length) {
        const some = f.left.slice(0, 3).map((x) => path.relative(d, path.dirname(x))).join(', ') + (f.left.length > 3 ? ', …' : '');
        throw new Error(`${d} has a tileset.json of its own, and ${f.left.length} other tilesets below it that it does not point at (${some}). Say which you mean: pass ${path.join(d, 'tileset.json')} to merge it as one, or pass the folders below it`);
      }
      files = f.files; if (f.note) notes.push(f.note);
    }
    if (!files.length) throw new Error(`no tileset.json under ${d}`);
    return files;
  };
  const KEYS = new Set(['name', 'tileset', 'chunks', 'up', 'from', 'children']);
  // recipe node → { name, from, own: [chunks], children: [nodes] }
  const read = (n) => {
    for (const k of Object.keys(n)) if (!KEYS.has(k)) throw new Error(`unknown key "${k}" in the recipe; it takes ${[...KEYS].join(', ')}`);
    if (n.from != null && !(n.from > 0)) throw new Error(`"from" is a distance in metres, not ${JSON.stringify(n.from)}`);
    if (n.up != null && !Number.isFinite(n.up)) throw new Error(`"up" is a number of metres, not ${JSON.stringify(n.up)}`);
    const own = n.tileset ? [chunk(n.tileset, { name: n.name, up: n.up })] : n.chunks ? search(n.chunks).map((f) => chunk(f, { up: n.up })) : [];
    return { name: n.name, from: n.from, own, children: (n.children ?? []).map(read) };
  };
  const tree = recipe ? read(recipe) : { from: loadFrom, own: [...new Set(inputs.flatMap(search))].map((f) => chunk(f)), children: [] };
  if (!all.length) throw new Error('nothing to merge');

  const onGlobe = frameOf(all).onGlobe;
  all.forEach((c) => raise(c, onGlobe));
  const frame = frameOf(all);
  for (const c of all) { c.extent = extentIn(frame, c.points); c.centre = c.extent.min.map((v, i) => (v + c.extent.max[i]) / 2); }

  let groups = 0;
  // tile → { chunk } for a tileset, { spatial } for a group of neighbours, { gate } for a tile that waits for the camera
  const info = new Map(), radiusOf = (e) => len(e.max.map((v, i) => v - e.min[i])) / 2;
  const leaf = (c) => {
    const radius = radiusOf(c.extent);
    // the error of not showing this chunk at all is its size, whatever its own root declares
    const t = { boundingVolume: boxOf(frame, c.extent), geometricError: Math.max(Math.min(c.error, radius * 16), radius), refine: 'ADD', content: { uri: c.uri }, extras: { name: c.name } };
    // the volume is written as it lies before the tile's own transform, which a viewer applies to it
    if (c.move) { t.transform = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...c.move, 1]; c.move.forEach((v, i) => { t.boundingVolume.box[i] -= v; }); }
    info.set(t, { chunk: c, extent: c.extent, radius });
    return t;
  };
  const wrap = (children, name, spatial = false) => {
    const e = union(children.map((t) => info.get(t).extent));
    const t = { boundingVolume: boxOf(frame, e), geometricError: 0, refine: 'ADD', ...(name ? { extras: { name } } : {}), children };
    info.set(t, { extent: e, radius: radiusOf(e), spatial }); groups++;
    return t;
  };
  const toTile = (n) => (n.group ? wrap(n.group.map(toTile), null, true) : leaf(n));
  const build = (n) => {
    const tiles = [...groupChunks(n.own, maxChildren).map(toTile), ...n.children.map(build).filter(Boolean)];
    if (!tiles.length) return null;
    // a group of one folder's chunks is a group of neighbours; one that a recipe put together may hold a flyover and
    // the models inside it, which no single mesh stands in for
    if (!n.from) return tiles.length === 1 ? tiles[0] : wrap(tiles, n.name, !n.children.length);
    // An empty tile in front of the content decides when it loads: a viewer opens it once its error is over the target.
    // The groups of chunks inside open at the same distance; a nested "from" keeps its own, nearer one.
    const t = wrap(tiles, n.name);
    info.get(t).gate = n.from / METRES_PER_ERROR;
    return t;
  };
  let root = build(tree);
  if (info.get(root).chunk || root.transform) root = wrap([root]);     // a tileset of its own, so that the root keeps its own volume
  return { root, info, frame, all, onGlobe, notes, outFile, outDir, recipe, count: () => groups };
}

/**
 * Geometric errors, from the chunks up. A group with nothing of its own doubles the largest of its children. A group
 * with a mesh of its own (`coarse`) says how far that mesh is from what its children show (coarseError). A tile that
 * waits for the camera holds everything below it to its distance. At the end no tile is above its parent.
 */
function setErrors(root, info, coarse) {
  const gates = new Set();
  const walk = (t) => {
    const i = info.get(t);
    if (i.chunk) return;
    t.children.forEach(walk);
    const c = coarse.get(t);
    if (c) {
      // a chunk counts for the error of the level that was read from it; one that gave no mesh, for not being shown
      const held = t.children.map((k) => (info.get(k).chunk ? coarse.get(k)?.level : null) ?? k.geometricError);
      t.geometricError = coarseError(Math.max(...held), c);
      t.refine = 'REPLACE';
      const { children } = t; delete t.children; t.content = { uri: c.uri }; t.children = children;
    // above a group with a mesh, the error of showing nothing is the size of that group, not the error of its mesh
    } else t.geometricError = 2 * Math.max(...t.children.map((k) => (coarse.has(k) && !info.get(k).chunk ? Math.max(k.geometricError, info.get(k).radius) : k.geometricError)));
    if (i.gate == null) return;
    const gate = i.gate;
    const set = (k) => { k.geometricError = k.content || gates.has(k) ? Math.min(k.geometricError, gate) : gate; (k.children ?? []).forEach((c2) => { if (gates.has(k)) c2.geometricError = Math.min(c2.geometricError, k.geometricError); else set(c2); }); };
    t.children.forEach(set);
    t.geometricError = gate;
    gates.add(t);
  };
  walk(root);
  (function cap(t) { for (const k of t.children ?? []) { k.geometricError = Math.min(k.geometricError, t.geometricError); cap(k); } })(root);
}

function finishMerge(p, coarse, { write, overwrite }) {
  const { root, info, outFile, outDir, recipe, all } = p;
  setErrors(root, info, coarse);
  let depth = 0;
  (function walk(t, d) { depth = Math.max(depth, d); (t.children ?? []).forEach((c) => walk(c, d + 1)); })(root, 0);
  // the error of not showing the tileset at all: twice its root's, and for a root with a mesh, no less than its size
  const top = Math.max(root.geometricError, coarse.has(root) ? info.get(root).radius : 0);
  const tileset = { asset: tilesetAsset('merge', { ...(recipe?.name ? { extras: { name: recipe.name } } : {}) }), geometricError: 2 * top, root };
  if (write) {
    if (fs.existsSync(outFile) && !overwrite) throw new Error(`${outFile} exists; pass --overwrite to replace it`);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(outFile, `${JSON.stringify(tileset, null, 1)}\n`);
  }
  return { tileset, count: all.length, groups: p.count(), depth, grid: all.length > 1 ? gridOf(all.map((c) => c.extent)) : null, onGlobe: p.onGlobe, out: outFile, notes: p.notes };
}

/**
 * @param {object} o
 * @param {string[]} [o.inputs]   folders to search, or tileset.json files
 * @param {object}   [o.recipe]   { name?, tileset?, children: [{ tileset | chunks, name?, up?, from?, children? }] }
 * @param {string}   [o.base]     what the recipe's paths are relative to (default: the output's folder)
 * @param {string}   o.out        the tileset.json to write
 * @param {number}   [o.maxChildren=8]
 * @param {number}   [o.loadFrom] distance (m) from which a folder's chunks load; a recipe says it with `from`
 * @returns {{ tileset, count, groups, depth, grid, onGlobe, out }}
 */
export function mergeTilesets({ write = true, overwrite = false, ...o }) {
  return finishMerge(planMerge(o), new Map(), { write, overwrite });
}

/**
 * The budgets of one group's mesh: about what a photogrammetry tiler puts in one tile (RealityScan 5,000 to 15,000
 * triangles and textures of 256 to 2,048 px; rusty-tiles at most 8,192 and 1,024 px).
 */
export const COARSE_TRIANGLES = 10000, COARSE_TEXTURE = 1024;

/**
 * The same, and every group of neighbours gets **a mesh of its own**, so that something stands in for it from far
 * away: the coarsest level of each of its tilesets (what the root holds, or else what the root's children hold, never
 * deeper), merged, simplified to `coarseTriangles` and textured by one picture of `coarseTexture` pixels a side (drawn
 * again for the simplified mesh when its texture islands stop the simplifier; `coarseRedraw: false` gives colours by vertex). A
 * group above takes the meshes of its groups. The group then replaces its mesh by its children (`refine: REPLACE`)
 * once the mesh's error shows. The meshes are written beside the tileset, in `<name>-coarse/`.
 * A group a recipe puts together, and a tile that waits for the camera (`from`), get none.
 * @param {number} [o.coarseTriangles=10000] [o.coarseTexture=1024]
 * @param {boolean} [o.coarseRedraw=true]
 * @param {number} [o.coarseHeavy=200000]  the triangles over which one tileset's coarse level is simplified on its own, before its group
 * @param {(line: string) => void} [o.log]
 * @returns the result of mergeTilesets, and `coarse`: one entry a mesh written
 */
export async function mergeTilesetsCoarse({ write = true, overwrite = false, coarseTriangles = COARSE_TRIANGLES, coarseTexture = COARSE_TEXTURE, coarseRedraw = true, coarseHeavy = undefined, log = () => {}, ...o }) {
  if (!(coarseTriangles >= 100)) throw new Error('coarse-triangles is a number of triangles, 100 or more');
  if (!(coarseTexture >= 64 && coarseTexture <= 16384)) throw new Error('coarse-texture is a number of pixels a side, from 64 to 16384');
  const p = planMerge(o);
  if (write && fs.existsSync(p.outFile) && !overwrite) throw new Error(`${p.outFile} exists; pass --overwrite to replace it`);
  let coarse = new Map(), built = [];
  if (write) {
    const { buildCoarse } = await import('./merge-coarse.js'), folder = `${path.basename(p.outFile).replace(/\.json$/i, '')}-coarse`;
    const r = await buildCoarse({ root: p.root, info: p.info, frame: p.frame, dir: path.join(p.outDir, folder), uri: encodeURIComponent(folder), triangles: Math.round(coarseTriangles), texture: Math.round(coarseTexture), redraw: coarseRedraw, heavy: coarseHeavy, errorOf: coarseError, log });
    coarse = r.coarse; built = r.built; p.notes.push(...r.notes);
  }
  return { ...finishMerge(p, coarse, { write, overwrite }), coarse: built };
}

export const MERGE_USAGE = `Usage: 3dtiled merge <folder | tileset.json>… <out/tileset.json> [--coarse] [--from <metres>] [--max-children 8] [--unpack] [--overwrite] [--dry-run]
       3dtiled merge <recipe.json> <out/tileset.json> [--coarse] [--overwrite] [--dry-run]
       --coarse: a mesh of its own for every group of neighbours [--coarse-triangles ${COARSE_TRIANGLES}] [--coarse-texture ${COARSE_TEXTURE}]
                 [--coarse-colours]: colours by vertex, not a new texture, for a mesh whose texture stops the simplifier`;

export async function mergeCli(args) {
  const opt = { maxChildren: 8, overwrite: false, write: true }, pos = [];
  let unpack = false, coarse = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--overwrite') opt.overwrite = true;
    else if (a === '--dry-run') opt.write = false;
    else if (a === '--unpack') unpack = true;
    else if (a === '--from') opt.loadFrom = Number(args[++i]);
    else if (a === '--coarse') coarse = true;
    else if (a === '--coarse-triangles') { coarse = true; opt.coarseTriangles = Number(args[++i]); }
    else if (a === '--coarse-texture') { coarse = true; opt.coarseTexture = Number(args[++i]); }
    else if (a === '--coarse-colours') { coarse = true; opt.coarseRedraw = false; }
    else if (a === '--max-children') opt.maxChildren = Number(args[++i]);
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}\n${MERGE_USAGE}`);
    else pos.push(a);
  }
  if (pos.length < 2) throw new Error(MERGE_USAGE);
  const out = pos.pop();
  let recipe = null, base = process.cwd();
  if (pos.length === 1 && /\.json$/i.test(pos[0])) {
    const j = JSON.parse(fs.readFileSync(pos[0], 'utf8').replace(/^﻿/, ''));
    if (!j.root) { recipe = j; base = path.dirname(path.resolve(pos[0])); }
  }
  if (unpack && (recipe || !opt.write)) throw new Error('--unpack goes with folders, and not with --dry-run');
  if (!recipe) {
    const packed = pos.flatMap((p) => find3tz(path.resolve(p)));
    if (!unpack && packed.length) console.log(`[3dtiled merge] ${packed.length} .3tz archives are not read; --unpack puts each in a folder beside it first`);
    if (unpack) {
      for (const f of packed) if ((await unpack3tz(f)).unpacked) console.log(`  unpacked ${path.basename(f)}`);
      pos.forEach((p, i) => { if (/\.3tz$/i.test(p)) pos[i] = p.replace(/\.3tz$/i, ''); });
    }
  }
  const t0 = Date.now(), what = { ...(recipe ? { recipe } : { inputs: pos }), base, out, ...opt };
  const r = coarse ? await mergeTilesetsCoarse({ ...what, log: (m) => console.log(m) }) : mergeTilesets(what);
  const g = r.grid, axis = (a, n) => `${a.count}${a.step ? ` ${n} every ${a.step.toFixed(1)} m` : ` ${n}`}`;
  for (const n of r.notes) console.log(`[3dtiled merge] ${n}`);
  console.log(`[3dtiled merge] ${r.count} tilesets, ${r.groups} groups, ${r.depth} levels${r.onGlobe ? '' : ', local coordinates (not on the globe)'}`);
  if (g && !recipe) console.log(g.regular ? `  regular grid: ${axis(g.axes[0], 'columns')}, ${axis(g.axes[1], 'rows')}, ${axis(g.axes[2], 'layers')}` : '  not a regular grid; grouped by position all the same');
  if (r.coarse?.length) {
    const mb = (b) => `${(b / 1048576).toFixed(1)} MB`, sum = (k) => r.coarse.reduce((s, g) => s + g[k], 0), colour = r.coarse.filter((g) => g.mode === 'colour').length;
    const redrawn = r.coarse.filter((g) => g.redrawn).length, same = r.coarse.filter((g) => !g.coarser).length;
    console.log(`  ${r.coarse.length} groups have a mesh of their own: ${sum('triangles').toLocaleString('en')} triangles, ${mb(sum('bytes'))} in ${path.basename(path.dirname(r.coarse[0].file))}/ (${((Date.now() - t0) / 1000).toFixed(0)} s)${redrawn ? `; ${redrawn} with a texture drawn again for the simplified mesh` : ''}${colour ? `; ${colour} of them coloured by vertex, their texture given up to reach the budget` : ''}`);
    if (same) console.log(`  ${same} of them are no coarser than their tilesets' own coarse levels (under both budgets): they save requests, not bytes`);
    console.log(`  the root's mesh gives way at ${Math.round(r.tileset.root.geometricError * METRES_PER_ERROR).toLocaleString('en')} m`);
  } else if (coarse && opt.write) console.log('  no group got a mesh of its own: the tilesets hold no triangles at their root or just below it');
  console.log(opt.write ? `  written: ${r.out}` : '  dry run: nothing written');
  return r;
}
