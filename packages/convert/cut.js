/**
 * cut.js — **cut a hole in a general model where detailed ones stand**: an airborne mesh of a town, and the drone
 * scans of a few buildings in it. Without the hole, the coarse roofs and walls of the general model show through the
 * detailed ones, or float a little above them.
 *
 *   await cutTileset({ parent, by: [children], out })    a copy of the parent's tileset, with the triangles taken out
 *
 * How:
 *   1. The outline of the children, seen from above. Their triangles are drawn on a grid of `cell` metres, from the
 *      level of their tilesets that is about as fine as the grid. Gaps narrower than `close` are filled, and so is
 *      anything the outline goes all around (a courtyard the scan saw from above only).
 *   2. The outline is pulled inwards by `margin`, so the two models overlap a little rather than leave a slit.
 *   3. Every triangle of the parent, at every level, whose centre falls inside the outline and between the lowest and
 *      the highest point of the children there (give or take `below` and `above`), is taken out. A tower of the parent
 *      that rises above a scan of the ground floor stays.
 *
 * A triangle the edge crosses is split, down to about `split` metres, so the edge follows the outline. A strip of
 * `skirt` metres (off by default) hangs down from the opened edge, to hide thin cracks against the model that fills the hole.
 * Textures and the tileset's volumes and errors stay as they are. An explicit tile left with no triangle loses its
 * content; an implicit one keeps an empty GLB, as its file must stay. Files the cut does not change are hard links to
 * the parent's (copies on another drive). A .3tz parent gives a folder. The outline is written beside the result as
 * cut-mask.png, to look at.
 *
 * For a model seen from outside: an interior scan has the outline of the whole building, and the parent's walls
 * around it would go too.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ecefToLlh, mat4Multiply, eachTriangle, cutGlb, emptyGlb, pngOf, openZip, buildExplicitTileset } from '3dtiles-convert-core';
import { tilesetsOfFolder, volumePoints, find3tz } from './merge.js';

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const Y_UP_TO_Z_UP = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
const translate = ([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const parseJson = (bytes, id) => { if (!bytes) throw new Error(`${id} not found`); try { return JSON.parse(bytes.toString('utf8').replace(/^﻿/, '')); } catch (e) { throw new Error(`${id}: ${e.message}`); } };

/**
 * Where a tileset's files are: a folder, or a .3tz archive. A file is named by its absolute path, or by
 * `archive.3tz!member` inside an archive.
 */
export async function openSource(p) {
  const f = path.resolve(p);
  if (!fs.existsSync(f)) throw new Error(`${f} does not exist`);
  if (/\.3tz$/i.test(f)) {
    const zip = await openZip(f);
    return { archive: f, top: `${f}!tileset.json`, dir: path.dirname(f), names: zip.names, read: async (id) => zip.read(id.slice(f.length + 1)), close: () => zip.close?.() };
  }
  const top = fs.statSync(f).isDirectory() ? path.join(f, 'tileset.json') : f;
  return { archive: null, top, dir: path.dirname(top), read: async (id) => { try { return fs.readFileSync(id); } catch { return null; } }, close: () => {} };
}
const inArchive = (id) => /\.3tz!/i.exec(id);
const resolveIn = (id, uri) => {
  const a = inArchive(id);
  if (!a) return path.resolve(path.dirname(id), uri);
  const at = a.index + 4, member = path.posix.normalize(path.posix.join(path.posix.dirname(id.slice(at + 1)), uri));
  if (member.startsWith('..')) throw new Error(`${id}: ${uri} points outside the archive`);
  return `${id.slice(0, at)}!${member}`;
};

/**
 * Every content of a tileset, external tilesets followed and implicit tilings made explicit, with the matrix of its
 * tile. `stop(tile)` keeps the walk from going below a tile; `last` says the walk went no further there.
 */
export async function contentsOf(src, id, { stop = null, m = IDENT, docs = new Map() } = {}) {
  const ts = parseJson(await src.read(id), id), out = [];
  docs.set(id, ts);
  const up = ts.asset?.gltfUpAxis ?? 'Y';
  const walk = async (tile, pm, implicit) => {
    if (tile.implicitTiling) {
      const { tileset } = await buildExplicitTileset({ asset: ts.asset, geometricError: ts.geometricError, root: tile }, (uri) => src.read(resolveIn(id, uri)), null, {}, () => {});
      return walk(tileset.root, pm, true);
    }
    const tm = tile.transform ? mat4Multiply(pm, tile.transform) : pm;
    const deeper = (tile.children ?? []).length && !stop?.(tile);
    for (const c of [tile.content, ...(tile.contents ?? [])].filter(Boolean)) {
      const uri = c.uri ?? c.url;
      if (!uri || /^[a-z][a-z0-9+.-]*:/i.test(uri)) continue;
      const f = resolveIn(id, decodeURIComponent(uri.split(/[?#]/)[0]));
      if (/\.json$/i.test(f)) out.push(...await contentsOf(src, f, { stop, m: tm, docs }));
      else out.push({ file: f, m: tm, up, tile, content: c, tileset: id, last: !deeper, implicit });
    }
    if (deeper) for (const k of tile.children) await walk(k, tm, implicit);
  };
  await walk(ts.root, m, false);
  return out;
}

/** The GLB inside a content file, and the move it carries (b3dm's RTC_CENTER). Null for what holds no mesh. */
export function glbIn(buf, file) {
  const magic = buf.toString('ascii', 0, 4);
  if (magic === 'glTF') {
    const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
    if (json.extensions?.CESIUM_RTC) throw new Error(`${file}: CESIUM_RTC is not read yet`);
    return { glb: buf, rtc: null, head: null };
  }
  if (magic !== 'b3dm') return null;
  const off = 28 + buf.readUInt32LE(12) + buf.readUInt32LE(16) + buf.readUInt32LE(20) + buf.readUInt32LE(24);
  if (off + 4 > buf.length || buf.readUInt32LE(off) !== 0x46546c67) throw new Error(`${file}: an old b3dm layout; upgrade the tileset first (3dtiled upgrade)`);
  const ftLen = buf.readUInt32LE(12), ft = ftLen ? JSON.parse(buf.toString('utf8', 28, 28 + ftLen)) : {};
  let rtc = null;
  if (Array.isArray(ft.RTC_CENTER)) rtc = ft.RTC_CENTER;
  else if (ft.RTC_CENTER?.byteOffset != null) { const o = 28 + ftLen + ft.RTC_CENTER.byteOffset; rtc = [0, 1, 2].map((i) => buf.readFloatLE(o + 4 * i)); }
  return { glb: buf.subarray(off), rtc, head: buf.subarray(0, off) };
}

function b3dmWith(head, glb) {
  const pad = (8 - ((head.length + glb.length) % 8)) % 8;
  const out = Buffer.concat([head, glb, Buffer.alloc(pad, 0x20)]);
  out.writeUInt32LE(out.length, 8);
  return out;
}

/** The matrix from a content's glTF scene to the frame. */
export const sceneMatrix = (F, c, rtc) => mat4Multiply(F, mat4Multiply(c.m, mat4Multiply(rtc ? translate(rtc) : IDENT, c.up === 'Z' ? IDENT : Y_UP_TO_Z_UP)));

/** East-north-up at `o` when it is on the globe, the data's own axes otherwise; as a matrix from there to the frame. */
function frameAt(o) {
  const r = Math.hypot(...o);
  if (!(r > 6.2e6 && r < 6.6e6)) return { onGlobe: false, F: translate(o.map((v) => -v)) };
  const [lon, lat] = ecefToLlh(...o), lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
  const e = [-Math.sin(lo), Math.cos(lo), 0], n = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const u = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  return { onGlobe: true, lon, lat, F: [e[0], n[0], u[0], 0, e[1], n[1], u[1], 0, e[2], n[2], u[2], 0, -dot(e, o), -dot(n, o), -dot(u, o), 1] };
}

/** Distance in cells from each cell to the nearest source cell, and which one it is (two-pass chamfer). */
function distanceTo(src, nx, ny) {
  const d = new Float32Array(nx * ny).fill(Infinity), from = new Int32Array(nx * ny).fill(-1), D = Math.SQRT2;
  for (let k = 0; k < src.length; k++) if (src[k]) { d[k] = 0; from[k] = k; }
  const relax = (k, j, w) => { if (d[j] + w < d[k]) { d[k] = d[j] + w; from[k] = from[j]; } };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const k = y * nx + x;
    if (x > 0) relax(k, k - 1, 1);
    if (y > 0) { relax(k, k - nx, 1); if (x > 0) relax(k, k - nx - 1, D); if (x < nx - 1) relax(k, k - nx + 1, D); }
  }
  for (let y = ny - 1; y >= 0; y--) for (let x = nx - 1; x >= 0; x--) {
    const k = y * nx + x;
    if (x < nx - 1) relax(k, k + 1, 1);
    if (y < ny - 1) { relax(k, k + nx, 1); if (x < nx - 1) relax(k, k + nx + 1, D); if (x > 0) relax(k, k + nx - 1, D); }
  }
  return { d, from };
}

/** Anything the outline goes all around: the cells outside it that cannot reach the border. */
function fillHoles(inside, nx, ny) {
  const seen = new Uint8Array(nx * ny), stack = [];
  const push = (k) => { if (!inside[k] && !seen[k]) { seen[k] = 1; stack.push(k); } };
  for (let x = 0; x < nx; x++) { push(x); push((ny - 1) * nx + x); }
  for (let y = 0; y < ny; y++) { push(y * nx); push(y * nx + nx - 1); }
  while (stack.length) {
    const k = stack.pop(), x = k % nx, y = (k / nx) | 0;
    if (x > 0) push(k - 1); if (x < nx - 1) push(k + 1); if (y > 0) push(k - nx); if (y < ny - 1) push(k + nx);
  }
  let filled = 0;
  for (let k = 0; k < inside.length; k++) if (!inside[k] && !seen[k]) { inside[k] = 1; filled++; }
  return filled;
}

/**
 * The children's outline from above, as a grid in the frame. `test(x, y, z)` says whether a point is in the cut.
 */
export async function outlineOf(children, F, { cell = 0.5, close = 2, margin = 1, above = 3, below = 3, log = () => {} } = {}) {
  // the grid covers the children's root volumes, with room for the closing around them
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const { src, id } of children) {
    const ts = parseJson(await src.read(id), id);
    for (const p of volumePoints(ts.root.boundingVolume, ts.root.transform ?? IDENT)) {
      const x = F[0] * p[0] + F[4] * p[1] + F[8] * p[2] + F[12], y = F[1] * p[0] + F[5] * p[1] + F[9] * p[2] + F[13];
      lo = [Math.min(lo[0], x), Math.min(lo[1], y)]; hi = [Math.max(hi[0], x), Math.max(hi[1], y)];
    }
  }
  const pad = close + 2 * cell, x0 = lo[0] - pad, y0 = lo[1] - pad;
  const nx = Math.ceil((hi[0] - lo[0] + 2 * pad) / cell), ny = Math.ceil((hi[1] - lo[1] + 2 * pad) / cell);
  if (nx * ny > 60e6) throw new Error(`the outline would be a grid of ${nx} × ${ny} cells; pass a larger --cell`);
  const cov = new Uint8Array(nx * ny), zmin = new Float32Array(nx * ny).fill(Infinity), zmax = new Float32Array(nx * ny).fill(-Infinity);
  const mark = (i, j, zl, zh) => { if (i < 0 || j < 0 || i >= nx || j >= ny) return; const k = j * nx + i; cov[k] = 1; if (zl < zmin[k]) zmin[k] = zl; if (zh > zmax[k]) zmax[k] = zh; };
  const at = (v, o) => Math.floor((v - o) / cell);
  let triangles = 0;
  const draw = (a, b, c) => {
    const zl = Math.min(a[2], b[2], c[2]), zh = Math.max(a[2], b[2], c[2]);
    const i0 = at(Math.min(a[0], b[0], c[0]), x0), i1 = at(Math.max(a[0], b[0], c[0]), x0), j0 = at(Math.min(a[1], b[1], c[1]), y0), j1 = at(Math.max(a[1], b[1], c[1]), y0);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) <= 4) { for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) mark(i, j, zl, zh); return; }
    // the edges, so that a wall seen edge-on still draws a line
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (cell / 2));
      for (let s = 0; s <= steps; s++) mark(at(p[0] + (q[0] - p[0]) * s / steps, x0), at(p[1] + (q[1] - p[1]) * s / steps, y0), zl, zh);
    }
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) return;
    for (let i = Math.max(i0, 0); i <= Math.min(i1, nx - 1); i++) for (let j = Math.max(j0, 0); j <= Math.min(j1, ny - 1); j++) {
      const px = x0 + (i + 0.5) * cell, py = y0 + (j + 0.5) * cell;
      const u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area, v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) mark(i, j, zl, zh);
    }
  };
  for (const { src, id } of children) {
    const list = (await contentsOf(src, id, { stop: (t) => Number(t.geometricError) <= cell })).filter((c) => c.last);
    let n = 0;
    for (const c of list) {
      const bytes = await src.read(c.file);
      if (!bytes) throw new Error(`${c.file} not found`);
      const g = glbIn(bytes, c.file);
      if (g) n += await eachTriangle(g.glb, sceneMatrix(F, c, g.rtc), draw);
    }
    triangles += n;
    log(`  outline: ${path.relative(process.cwd(), id) || id}: ${list.length} tiles, ${n.toLocaleString('en')} triangles`);
  }
  if (!triangles) throw new Error('the children hold no triangle: nothing to cut by');

  const r = (m) => m / cell;
  const near = distanceTo(cov, nx, ny);                                          // the nearest drawn cell, for heights
  const grown = near.d.map((v) => (v <= r(close) ? 1 : 0));
  const out1 = distanceTo(grown.map((v) => 1 - v), nx, ny);
  const closed = Uint8Array.from(out1.d, (v) => (v > r(close) ? 1 : 0));
  for (let k = 0; k < cov.length; k++) if (cov[k]) closed[k] = 1;
  const filled = fillHoles(closed, nx, ny);
  const out2 = distanceTo(closed.map((v) => 1 - v), nx, ny);
  const cut = Uint8Array.from(out2.d, (v) => (v > r(margin) ? 1 : 0));
  // a cell the children do not reach takes its heights from the nearest one they do
  const lowAt = new Float32Array(nx * ny), highAt = new Float32Array(nx * ny);
  for (let k = 0; k < cut.length; k++) { const s = near.from[k]; lowAt[k] = s >= 0 ? zmin[s] - below : -Infinity; highAt[k] = s >= 0 ? zmax[s] + above : Infinity; }
  const test = (x, y, z) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell);
    if (i < 0 || j < 0 || i >= nx || j >= ny) return false;
    const k = j * nx + i;
    return cut[k] === 1 && z >= lowAt[k] && z <= highAt[k];
  };
  const png = () => {
    const rgba = new Uint8Array(nx * ny * 4);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, o = ((ny - 1 - j) * nx + i) * 4;                     // north up
      const [R, G, B] = cut[k] ? (cov[k] ? [200, 60, 50] : [235, 150, 140]) : closed[k] ? [240, 200, 80] : cov[k] ? [120, 120, 120] : [255, 255, 255];
      rgba.set([R, G, B, 255], o);
    }
    return pngOf(nx, ny, rgba);
  };
  const cells = cut.reduce((s, v) => s + v, 0);
  return { test, png, grid: { x0, y0, cell, nx, ny }, triangles, area: cells * cell * cell, filled: filled * cell * cell };
}

/** Hard links to every file of a folder (copies where links cannot be made). */
function linkTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) linkTree(a, b);
    else if (e.isFile() && !fs.existsSync(b)) { try { fs.linkSync(a, b); } catch { fs.copyFileSync(a, b); } }
  }
}
/** Never write through a hard link: that would change the parent's file too. */
const replace = (file, bytes) => { fs.rmSync(file, { force: true }); fs.writeFileSync(file, bytes); };

/**
 * @param {object} o
 * @param {string}   o.parent   the general model: its tileset.json, its folder, or a .3tz
 * @param {string[]} o.by       the detailed models: tileset.json files, .3tz archives, or folders holding them
 * @param {string}   o.out      the folder to write the cut copy of the parent into
 * @param {number}   [o.margin=1] [o.cell=0.5] [o.close=2] [o.above=3] [o.below=3] [o.split=cell] [o.skirt=0]   metres
 */
export async function cutTileset({ parent, by = [], out, margin = 1, cell = 0.5, close = 2, above = 3, below = 3, split = null, skirt = 0, write = true, overwrite = false, log = () => {} }) {
  split ??= cell;
  for (const [k, v] of Object.entries({ margin, cell, close, above, below, split, skirt })) if (!(v >= 0) || (k === 'cell' && !(v > 0))) throw new Error(`--${k} is a distance in metres`);
  const ps = await openSource(parent), outDir = path.resolve(out);
  const opened = [ps];
  try {
    if (!ps.archive) {
      const rel = path.relative(ps.dir, outDir);
      if (!rel || (!rel.startsWith('..') && !path.isAbsolute(rel))) throw new Error('the output must be outside the parent\'s folder');
    }
    if (write && fs.existsSync(outDir) && fs.readdirSync(outDir).length && !overwrite) throw new Error(`${outDir} is not empty; pass --overwrite to write into it`);
    // the detailed models: tilesets, and archives that are not unpacked beside themselves
    const files = [...new Set(by.flatMap((b) => {
      const f = path.resolve(b);
      if (!fs.existsSync(f)) throw new Error(`${f} does not exist`);
      if (!fs.statSync(f).isDirectory()) return [f];
      const found = new Set(tilesetsOfFolder(f).files.map((x) => path.resolve(x)));
      // a folder that holds the parent too: the parent is left out of it
      return [...found, ...find3tz(f).filter((z) => !found.has(path.join(z.replace(/\.3tz$/i, ''), 'tileset.json')))].filter((x) => x !== (ps.archive ?? ps.top));
    }))];
    if (!files.length) throw new Error('nothing to cut by: pass the detailed models with --by');
    const children = [];
    for (const f of files) { const src = await openSource(f); opened.push(src); if (src.top === ps.top) throw new Error('the parent is also one of the models it is cut by'); children.push({ src, id: src.top }); }

    // the frame: east-north-up in the middle of the children
    const pts = [];
    for (const { src, id } of children) { const ts = parseJson(await src.read(id), id); pts.push(...volumePoints(ts.root.boundingVolume, ts.root.transform ?? IDENT)); }
    const mid = [0, 1, 2].map((i) => (Math.min(...pts.map((p) => p[i])) + Math.max(...pts.map((p) => p[i]))) / 2);
    const frame = frameAt(mid);
    const pb = parseJson(await ps.read(ps.top), ps.top), pPts = volumePoints(pb.root.boundingVolume, pb.root.transform ?? IDENT);
    if ((Math.hypot(...pPts[0]) > 6.2e6) !== frame.onGlobe) throw new Error('the parent and the detailed models are not in the same coordinate system: one is on the globe, the other is not');

    const outline = await outlineOf(children, frame.F, { cell, close, margin, above, below, log });
    if (write) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, 'cut-mask.png'), outline.png()); }
    const result = { children: children.length, outline: { area: outline.area, filled: outline.filled, triangles: outline.triangles, ...outline.grid }, frame: frame.onGlobe ? { lon: frame.lon, lat: frame.lat } : null, tiles: 0, changed: 0, emptied: 0, kept: 0, dropped: 0, split: 0, skirt: 0, out: outDir, tileset: path.join(outDir, ps.archive ? 'tileset.json' : path.basename(ps.top)) };
    if (!write) return result;

    // the copy: hard links to a folder, or the members of an archive
    const outOf = (id) => {
      const rel = ps.archive ? id.slice(ps.archive.length + 1) : path.relative(ps.dir, id);
      const to = path.resolve(outDir, rel);
      if (!to.startsWith(outDir + path.sep)) throw new Error(`${id} is outside the parent`);
      return to;
    };
    if (ps.archive) {
      for (const n of ps.names) {
        if (n.endsWith('/') || n === '@3dtilesIndex1@') continue;
        const to = outOf(`${ps.archive}!${n}`);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, await ps.read(`${ps.archive}!${n}`));
      }
    } else linkTree(ps.dir, outDir);
    const docs = new Map(), list = await contentsOf(ps, ps.top, { docs });
    for (const c of list) outOf(c.file);
    const touched = new Set(), empty = await emptyGlb();
    let next = 0;
    const work = async () => {
      for (let i = next++; i < list.length; i = next++) {
        const c = list[i], buf = await ps.read(c.file);
        result.tiles++;
        if (!buf) continue;                                          // a content the tileset names but does not hold
        const g = glbIn(buf, c.file);
        if (!g) continue;
        const r = await cutGlb(g.glb, sceneMatrix(frame.F, c, g.rtc), outline.test, { split, skirt });
        result.kept += r.kept; result.dropped += r.dropped; result.split += r.split; result.skirt += r.skirt;
        if (!r.dropped) continue;
        const to = outOf(c.file);
        if (!r.glb && !c.implicit) {
          fs.rmSync(to, { force: true });
          if (c.tile.content === c.content) delete c.tile.content; else c.tile.contents = c.tile.contents.filter((x) => x !== c.content);
          touched.add(c.tileset); result.emptied++;
        } else {
          const glb = r.glb ?? empty;
          replace(to, g.head ? b3dmWith(g.head, glb) : glb);
          if (r.glb) result.changed++; else result.emptied++;
        }
        if (result.tiles % 200 === 0) log(`  ${result.tiles} / ${list.length} tiles`);
      }
    };
    await Promise.all(Array.from({ length: 4 }, work));
    for (const f of touched) replace(outOf(f), `${JSON.stringify(docs.get(f))}\n`);
    return result;
  } finally { for (const s of opened) await s.close(); }
}

export const CUT_USAGE = `Usage: 3dtiled cut <parent tileset.json | folder> <out folder> --by <tileset.json | folder>… [--margin 1] [--cell 0.5] [--close 2] [--above 3] [--below 3] [--split 0.5] [--skirt 0] [--overwrite] [--dry-run]`;

export async function cutCli(args) {
  const opt = { by: [], write: true, overwrite: false }, pos = [];
  const num = { '--margin': 'margin', '--cell': 'cell', '--close': 'close', '--above': 'above', '--below': 'below', '--split': 'split', '--skirt': 'skirt' };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--by') { while (args[i + 1] && !args[i + 1].startsWith('--')) opt.by.push(args[++i]); }
    else if (num[a]) opt[num[a]] = Number(args[++i]);
    else if (a === '--overwrite') opt.overwrite = true;
    else if (a === '--dry-run') opt.write = false;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}\n${CUT_USAGE}`);
    else pos.push(a);
  }
  if (pos.length !== 2 || !opt.by.length) throw new Error(CUT_USAGE);
  const t0 = Date.now();
  const r = await cutTileset({ parent: pos[0], out: pos[1], ...opt, log: (m) => console.log(m) });
  const ha = (m2) => (m2 > 2e4 ? `${(m2 / 1e4).toFixed(1)} ha` : `${Math.round(m2).toLocaleString('en')} m²`);
  console.log(`[3dtiled cut] outline of ${r.children} models: ${ha(r.outline.area)} cut${r.outline.filled ? `, ${ha(r.outline.filled)} of it filled in (courtyards, gaps)` : ''}`);
  if (!r.tiles && !opt.write) console.log('  dry run: nothing written');
  else {
    console.log(`  ${r.tiles} tiles read, ${r.changed} cut, ${r.emptied} left empty; ${r.dropped.toLocaleString('en')} of ${(r.kept + r.dropped).toLocaleString('en')} triangles taken out (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    console.log(`  ${r.split.toLocaleString('en')} triangles split along the edge, a skirt on ${r.skirt.toLocaleString('en')} edges`);
    console.log(`  written: ${r.tileset}, and the outline in cut-mask.png`);
  }
  return r;
}
