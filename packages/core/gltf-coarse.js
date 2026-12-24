/**
 * gltf-coarse.js — **many textured meshes in, one light mesh out**: what stands in for a group of tilesets from far away.
 *
 *   const { prims, draco, meshopt } = await meshParts(glb, m)      the triangles of a GLB, placed by `m`, with their textures
 *   const mesh = await coarseMesh(prims, { triangles, texture })   one mesh under a triangle budget, one texture under a size
 *   const glb = await coarseGlb(mesh, { matrix, compress })        written as a GLB
 *
 * How:
 *   1. Every texture is drawn into one atlas, at one density of pixels per metre for all of them, the highest that fits
 *      the size. Only the pixels a triangle uses count: the gaps between the islands of a photogrammetry texture would
 *      otherwise bleed into them once made smaller.
 *   2. The triangles are simplified by meshoptimizer down to the budget. Vertices on an open edge that `lock` asks for
 *      stay where they are, so that two meshes simplified apart still meet.
 *   3. A mesh cut into many small texture islands cannot be simplified far with its texture: the simplifier does not
 *      collapse across an island's edge. When the budget is out of reach, the copies of a vertex are made one, the mesh
 *      is simplified without its texture, and **a new texture is drawn for it** (`redraw`): the simplified mesh is cut
 *      into charts of triangles that face about the same way, each laid flat, and every pixel of a chart takes the
 *      colour of the nearest point of the mesh that came in. When that fails, or is not asked for, the mesh gets one
 *      colour a vertex.
 *
 * `error` is how far the result lies from what came in, in the units of the positions. `shrink` is how much of the
 * picture's detail is left, 1 for all of it: the factor the texture that lost most was made smaller by, or, with colours
 * per vertex, the square root of vertices out over pixels in. `texel` is the size of one pixel of the texture on the
 * mesh (the spacing of the vertices when colours are per vertex), 0 when nothing was made coarser.
 * A primitive may say the geometric error of what it came from (`held`). `scaled` is then the largest of these, each
 * divided by how much smaller its own texture was made: a fine texture made smaller beside a coarse one left as it
 * was does not make the coarse one worse.
 * No sharp: JPEG by jpeg-js, PNG by pngjs, WebP by @jsquash/webp, KTX2 by the Basis transcoder.
 */
import { generator as generatorOf } from './generator.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Document } from '@gltf-transform/core';
import { KHRDracoMeshCompression, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { meshopt as meshoptFn } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { gltfIO, mul } from './gltf-cut.js';
import { ktx2ToRgba } from './gltf-decompress.js';

const require = createRequire(import.meta.url);
const SCALE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const GUTTER = 2;                                            // pixels around each piece of the atlas
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const Y_UP_TO_Z_UP = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
const Z_UP_TO_Y_UP = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
const toSrgb = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055));
const LINEAR16 = Uint16Array.from({ length: 256 }, (_, i) => { const c = i / 255; return Math.round(65535 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); });

/** An accessor as floats, `w` a vertex: normalised integers are scaled, missing components are 0. */
function floats(acc, w) {
  const src = acc.getArray(), n = acc.getCount(), es = acc.getElementSize(), out = new Float32Array(n * w);
  const k = acc.getNormalized() ? 1 / SCALE[acc.getComponentType()] : 1, m = Math.min(w, es);
  for (let i = 0; i < n; i++) for (let c = 0; c < m; c++) out[i * w + c] = src[i * es + c] * k;
  return out;
}

/**
 * The triangles of a GLB: positions after the node's matrix, then `m` (column-major, leading to the frame the caller
 * merges in), texture coordinates as the base colour texture reads them, and that texture's bytes.
 * @returns {{ prims: object[], draco: boolean, meshopt: boolean }}
 */
export async function meshParts(glb, m = IDENT) {
  const doc = await (await gltfIO()).readBinary(glb instanceof Uint8Array ? glb : new Uint8Array(glb));
  const root = doc.getRoot(), scene = root.getDefaultScene() ?? root.listScenes()[0];
  const used = new Set(root.listExtensionsUsed().map((e) => e.extensionName)), textures = new Map(), prims = [];
  const visit = (node) => {
    const mesh = node.getMesh(), nm = mesh ? mul(m, node.getWorldMatrix()) : null;
    for (const prim of mesh?.listPrimitives() ?? []) {
      const acc = prim.getAttribute('POSITION');
      if (prim.getMode() !== 4 || !acc) continue;
      const local = floats(acc, 3), n = acc.getCount(), pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const x = local[i * 3], y = local[i * 3 + 1], z = local[i * 3 + 2];
        pos[i * 3] = nm[0] * x + nm[4] * y + nm[8] * z + nm[12];
        pos[i * 3 + 1] = nm[1] * x + nm[5] * y + nm[9] * z + nm[13];
        pos[i * 3 + 2] = nm[2] * x + nm[6] * y + nm[10] * z + nm[14];
      }
      const idx = prim.getIndices() ? Uint32Array.from(prim.getIndices().getArray()) : Uint32Array.from({ length: n - (n % 3) }, (_, i) => i);
      const mat = prim.getMaterial(), p = { pos, idx, uv: null, tex: null, col: null, factor: [255, 255, 255], unlit: false, normals: !!prim.getAttribute('NORMAL'), doubleSided: false };
      if (mat) {
        p.factor = mat.getBaseColorFactor().slice(0, 3).map(toSrgb);
        p.unlit = !!mat.getExtension('KHR_materials_unlit'); p.doubleSided = mat.getDoubleSided();
        const t = mat.getBaseColorTexture(), info = mat.getBaseColorTextureInfo(), move = info?.getExtension('KHR_texture_transform');
        const uvAcc = t?.getImage() ? prim.getAttribute(`TEXCOORD_${move?.getTexCoord() ?? info.getTexCoord()}`) : null;
        if (uvAcc) {
          p.uv = floats(uvAcc, 2);
          if (move) {
            const [ox, oy] = move.getOffset(), [sx, sy] = move.getScale(), r = move.getRotation(), c = Math.cos(r), s = Math.sin(r);
            for (let i = 0; i < p.uv.length; i += 2) { const u = p.uv[i] * sx, v = p.uv[i + 1] * sy; p.uv[i] = c * u + s * v + ox; p.uv[i + 1] = -s * u + c * v + oy; }
          }
          if (!textures.has(t)) textures.set(t, { bytes: t.getImage(), mime: t.getMimeType(), size: t.getSize() });
          p.tex = textures.get(t);
        }
      }
      const colours = prim.getAttribute('COLOR_0');
      if (colours && !p.tex) { const f = floats(colours, 3); p.col = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) p.col[i] = toSrgb(f[i]); }
      prims.push(p);
    }
    node.listChildren().forEach(visit);
  };
  scene?.listChildren().forEach(visit);
  return { prims, draco: used.has('KHR_draco_mesh_compression'), meshopt: used.has('EXT_meshopt_compression') };
}

let webpDecode = null;
/** A texture as RGBA. */
export async function decodeImage(bytes, mime) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b[0] === 0x89 && b[1] === 0x50) { const p = PNG.sync.read(b); return { width: p.width, height: p.height, data: p.data }; }
  if (b[0] === 0xff && b[1] === 0xd8) return jpeg.decode(b, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 400, maxMemoryUsageInMB: 4096 });
  if (b.toString('ascii', 0, 4) === 'RIFF') {
    if (!webpDecode) {
      const mod = await import('@jsquash/webp/decode.js');
      await mod.init(await WebAssembly.compile(readFileSync(`${dirname(require.resolve('@jsquash/webp/package.json'))}/codec/dec/webp_dec.wasm`)));
      webpDecode = mod.default;
    }
    return webpDecode(b);
  }
  if (b[0] === 0xab && b.toString('ascii', 1, 4) === 'KTX') return ktx2ToRgba(bytes);
  throw new Error(`a texture of a kind that is not read (${mime || 'unknown'})`);
}

/** Shelves, tallest first. Sets x, y on each piece (its outer corner, gutter included); null when it does not fit. */
function pack(pieces, size, gutter = GUTTER) {
  let x = 0, y = 0, shelf = 0, wide = 0;
  for (const r of [...pieces].sort((a, b) => b.h - a.h)) {
    const w = r.w + 2 * gutter, h = r.h + 2 * gutter;
    if (w > size) return null;
    if (x + w > size) { y += shelf; x = 0; shelf = 0; }
    r.x = x; r.y = y; x += w; shelf = Math.max(shelf, h); wide = Math.max(wide, x);
  }
  return y + shelf <= size ? { wide, high: y + shelf } : null;
}

/** What a primitive uses of its texture, and the surface it covers. */
function measure(p) {
  const { pos, idx, uv } = p;
  let area = 0, uvArea = 0, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ex = pos[b] - pos[a], ey = pos[b + 1] - pos[a + 1], ez = pos[b + 2] - pos[a + 2], fx = pos[c] - pos[a], fy = pos[c + 1] - pos[a + 1], fz = pos[c + 2] - pos[a + 2];
    area += Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx) / 2;
    if (!uv) continue;
    const i = idx[t] * 2, j = idx[t + 1] * 2, k = idx[t + 2] * 2;
    uvArea += Math.abs((uv[j] - uv[i]) * (uv[k + 1] - uv[i + 1]) - (uv[k] - uv[i]) * (uv[j + 1] - uv[i + 1])) / 2;
    for (const q of [i, j, k]) { if (uv[q] < u0) u0 = uv[q]; if (uv[q] > u1) u1 = uv[q]; if (uv[q + 1] < v0) v0 = uv[q + 1]; if (uv[q + 1] > v1) v1 = uv[q + 1]; }
  }
  return { area, uvArea, u0, u1, v0, v1 };
}

/** Which pixels of a texture's used part a triangle covers: 2 where their centre is in one, 1 where one only reaches into them. */
function coverage(prims, W, H, px0, py0, cw, ch) {
  const mask = new Uint8Array(cw * ch);
  const mark = (x, y) => { if (x >= 0 && y >= 0 && x < cw && y < ch && !mask[y * cw + x]) mask[y * cw + x] = 1; };
  for (const { idx, uv } of prims) for (let t = 0; t + 2 < idx.length; t += 3) {
    const i = idx[t] * 2, j = idx[t + 1] * 2, k = idx[t + 2] * 2;
    const ax = uv[i] * W - px0, ay = uv[i + 1] * H - py0, bx = uv[j] * W - px0, by = uv[j + 1] * H - py0, cx = uv[k] * W - px0, cy = uv[k + 1] * H - py0;
    mark(Math.floor(ax), Math.floor(ay)); mark(Math.floor(bx), Math.floor(by)); mark(Math.floor(cx), Math.floor(cy));
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(cw - 1, Math.floor(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(ch - 1, Math.floor(Math.max(ay, by, cy)));
    // a pixel the triangle only reaches into (about half a pixel of slack on each edge) is read when a renderer smooths
    const slack = 0.5 * (Math.abs(bx - ax) + Math.abs(by - ay) + Math.abs(cx - bx) + Math.abs(cy - by) + Math.abs(ax - cx) + Math.abs(ay - cy)) / Math.abs(area) / 2;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      const u = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / area, v = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) mask[y * cw + x] = 2;
      else if (!mask[y * cw + x] && u >= -slack && v >= -slack && u + v <= 1 + slack) mask[y * cw + x] = 1;
    }
  }
  return mask;
}

/**
 * One atlas for every texture the primitives use. Each primitive gets `auv`, its coordinates in the atlas; a primitive
 * with no texture (or one that repeats its texture) gets a small piece of one colour.
 */
async function buildAtlas(prims, size) {
  const groups = new Map(), solids = [];
  for (const p of prims) {
    if (!p.tex) { if (!p.col) solids.push({ prims: [p], colour: p.factor, w: 4, h: 4 }); continue; }
    const m = measure(p), du = Math.floor(m.u0 + 1e-4), dv = Math.floor(m.v0 + 1e-4);
    let g = groups.get(p.tex);
    if (!g) groups.set(p.tex, g = { tex: p.tex, prims: [], repeats: [], area: 0, uvArea: 0, held: 0, u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity });
    g.held = Math.max(g.held, p.held ?? 0);
    if (!(m.u1 - du <= 1.001 && m.v1 - dv <= 1.001)) { g.repeats.push(p); continue; }          // spans more than one copy of the texture
    if (du || dv) { p.uv = p.uv.slice(); for (let i = 0; i < p.uv.length; i += 2) { p.uv[i] -= du; p.uv[i + 1] -= dv; } }
    g.prims.push(p); g.area += m.area; g.uvArea += m.uvArea;
    g.u0 = Math.min(g.u0, m.u0 - du); g.u1 = Math.max(g.u1, m.u1 - du); g.v0 = Math.min(g.v0, m.v0 - dv); g.v1 = Math.max(g.v1, m.v1 - dv);
  }
  const list = [...groups.values()];
  for (const g of list) {
    if (!g.tex.size) { const im = await decodeImage(g.tex.bytes, g.tex.mime); g.tex.size = [im.width, im.height]; }
    const [W, H] = g.tex.size;
    if (g.repeats.length) solids.push(g.solid = { prims: g.repeats, colour: [128, 128, 128], w: 4, h: 4 });
    if (!g.prims.length) continue;
    g.px0 = Math.max(0, Math.floor(g.u0 * W)); g.py0 = Math.max(0, Math.floor(g.v0 * H));
    g.cw = Math.max(1, Math.min(W, Math.ceil(g.u1 * W)) - g.px0); g.ch = Math.max(1, Math.min(H, Math.ceil(g.v1 * H)) - g.py0);
    g.density = g.area > 0 ? Math.sqrt(Math.max(g.uvArea * W * H, 1) / g.area) : Infinity;        // pixels a metre, as it came
  }
  const used = list.filter((g) => g.prims.length), pieces = [...used, ...solids], inner = size - 2 * GUTTER;
  const fit = (d) => {
    for (const g of used) { const s = Math.min(1, d / g.density, inner / g.cw, inner / g.ch); g.w = Math.min(inner, Math.max(2, Math.ceil(g.cw * s))); g.h = Math.min(inner, Math.max(2, Math.ceil(g.ch * s))); g.s = Math.min(1, g.w / g.cw, g.h / g.ch); }
    return pack(pieces, size);
  };
  const finite = used.map((g) => g.density).filter(Number.isFinite), top = finite.length ? Math.max(...finite) : 1;
  let box = fit(top), density = top;
  if (!box) {
    let lo = 0, hi = top;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fit(mid)) lo = mid; else hi = mid; }
    density = lo; box = fit(lo);
    if (!box) throw new Error(`${pieces.length} textures do not fit a texture of ${size} px, however small they are made`);
  }
  const pow2 = (v) => Math.min(size, 2 ** Math.ceil(Math.log2(Math.max(v, 4))));
  const AW = pow2(box.wide), AH = pow2(box.high), rgba = new Uint8Array(AW * AH * 4), touched = new Uint8Array(AW * AH);
  const mean = [0, 0, 0]; let meanN = 0;
  const blit = (r, buf) => {                                 // buf: (w + 2 gutters) × (h + 2 gutters), RGB
    const bw = r.w + 2 * GUTTER, bh = r.h + 2 * GUTTER;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const s = (y * bw + x) * 3, d = (r.y + y) * AW + r.x + x;
      rgba[d * 4] = buf[s]; rgba[d * 4 + 1] = buf[s + 1]; rgba[d * 4 + 2] = buf[s + 2]; rgba[d * 4 + 3] = 255; touched[d] = 1;
    }
  };
  const flat = (r, c) => { const buf = new Uint8Array((r.w + 2 * GUTTER) * (r.h + 2 * GUTTER) * 3); for (let i = 0; i < buf.length; i += 3) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; } blit(r, buf); };
  for (const g of list) {
    const im = await decodeImage(g.tex.bytes, g.tex.mime), src = im.data, [W, H] = [im.width, im.height];
    if (g.solid) {                                           // a texture that repeats: its average colour
      const sum = [0, 0, 0], step = Math.max(1, Math.floor(Math.sqrt(W * H / 65536)));
      let n = 0;
      for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) { const o = (y * W + x) * 4; sum[0] += src[o]; sum[1] += src[o + 1]; sum[2] += src[o + 2]; n++; }
      g.solid.colour = sum.map((v) => Math.round(v / n));
    }
    if (!g.prims.length) continue;
    const { px0, py0, cw, ch, w, h } = g, mask = coverage(g.prims, W, H, px0, py0, cw, ch);
    // a pixel of the atlas is the average of the pixels inside a triangle that fall in it; of those a triangle only
    // reaches into when there is none inside: at an island's edge these are half background
    const bw = w + 2 * GUTTER, bh = h + 2 * GUTTER, sum = new Float64Array(bw * bh * 3), count = new Uint32Array(bw * bh), tier = new Uint8Array(bw * bh);
    for (let y = 0; y < ch; y++) {
      const ty = Math.min(h - 1, Math.floor(y * h / ch)) + GUTTER;
      for (let x = 0; x < cw; x++) {
        const k = mask[y * cw + x];
        if (!k) continue;
        const o = ((py0 + y) * W + px0 + x) * 4, d = ty * bw + Math.min(w - 1, Math.floor(x * w / cw)) + GUTTER;
        if (k < tier[d]) continue;
        if (k > tier[d]) { tier[d] = k; sum[d * 3] = sum[d * 3 + 1] = sum[d * 3 + 2] = 0; count[d] = 0; }
        sum[d * 3] += src[o]; sum[d * 3 + 1] += src[o + 1]; sum[d * 3 + 2] += src[o + 2]; count[d]++;
      }
    }
    const buf = new Uint8Array(bw * bh * 3), has = new Uint8Array(bw * bh), own = [0, 0, 0];
    let n = 0, weak = 0;
    for (let d = 0; d < count.length; d++) if (count[d]) {
      for (let c = 0; c < 3; c++) buf[d * 3 + c] = Math.round(sum[d * 3 + c] / count[d]);
      if (tier[d] === 2) { has[d] = 1; n++; for (let c = 0; c < 3; c++) own[c] += buf[d * 3 + c]; } else weak++;
    }
    // Pixels no triangle uses take the colour of their neighbours, so that nothing dark is read at an island's edge.
    // So does, first, a pixel triangles only reach into, when it lies against one they cover; alone, it keeps its own.
    const spread = () => {
      const add = [];
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const d = y * bw + x;
        if (has[d]) continue;
        let r = 0, gg = 0, b = 0, k = 0;
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const xx = x + ox, yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= bw || yy >= bh || !has[yy * bw + xx]) continue;
          const e = (yy * bw + xx) * 3; r += buf[e]; gg += buf[e + 1]; b += buf[e + 2]; k++;
        }
        if (k) add.push(d, Math.round(r / k), Math.round(gg / k), Math.round(b / k));
      }
      for (let i = 0; i < add.length; i += 4) { const d = add[i]; buf[d * 3] = add[i + 1]; buf[d * 3 + 1] = add[i + 2]; buf[d * 3 + 2] = add[i + 3]; has[d] = 1; }
      return add.length / 4;
    };
    let left = bw * bh - n;
    if (n && weak) left -= spread();
    for (let d = 0; d < count.length; d++) if (count[d] && !has[d]) { has[d] = 1; left--; if (!n) for (let c = 0; c < 3; c++) own[c] += buf[d * 3 + c]; }
    const of = n || weak;
    for (let c = 0; c < 3; c++) { mean[c] += own[c]; own[c] = of ? Math.round(own[c] / of) : 128; }
    meanN += of;
    for (let pass = 0; pass < 12 && left > 0; pass++) { const done = spread(); if (!done) break; left -= done; }
    for (let d = 0; d < has.length; d++) if (!has[d]) buf.set(own, d * 3);
    blit(g, buf);
    for (const p of g.prims) {
      p.auv = new Float32Array(p.uv.length);
      for (let i = 0; i < p.uv.length; i += 2) {
        p.auv[i] = (g.x + GUTTER + Math.min(cw, Math.max(0, p.uv[i] * W - px0)) * w / cw) / AW;
        p.auv[i + 1] = (g.y + GUTTER + Math.min(ch, Math.max(0, p.uv[i + 1] * H - py0)) * h / ch) / AH;
      }
    }
  }
  for (const s of solids) {
    flat(s, s.colour);
    for (const p of s.prims) { p.auv = new Float32Array(p.pos.length / 3 * 2); for (let i = 0; i < p.auv.length; i += 2) { p.auv[i] = (s.x + GUTTER + 2) / AW; p.auv[i + 1] = (s.y + GUTTER + 2) / AH; } }
  }
  const back = meanN ? mean.map((v) => Math.round(v / meanN)) : [128, 128, 128];
  for (let d = 0; d < touched.length; d++) if (!touched[d]) { rgba[d * 4] = back[0]; rgba[d * 4 + 1] = back[1]; rgba[d * 4 + 2] = back[2]; rgba[d * 4 + 3] = 255; }
  // the size of a pixel on the mesh, where a texture was made smaller
  const made = used.filter((g) => g.s < 0.99 && Number.isFinite(g.density));
  return { rgba, width: AW, height: AH, texel: made.length ? Math.max(...made.map((g) => 1 / (g.density * g.s))) : 0, density, pieces: pieces.length,
    // each texture: its pixels a metre as it came, how much smaller it was made, the error of what it came with
    parts: used.map((g) => ({ density: g.density, s: g.s, held: g.held })),
    // how much smaller the texture that lost most was made, and how many pixels of the textures the triangles used
    shrink: Math.min(1, ...used.filter((g) => Number.isFinite(g.density)).map((g) => g.s)),
    // the error of what each texture came with, by how much smaller that texture was made
    scaled: Math.max(0, ...used.map((g) => g.held / (Number.isFinite(g.density) ? g.s : 1))), pixels: used.reduce((n, g) => n + g.uvArea * g.tex.size[0] * g.tex.size[1], 0) };
}

/** The vertices on an open edge that `lock` asks to keep, as meshoptimizer's lock array; null when there is none. */
function lockOf(idx, pos, lock) {
  const V = pos.length / 3, remap = MeshoptSimplifier.generatePositionRemap(pos, 3), keys = new Float64Array(idx.length);
  for (let t = 0; t + 2 < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = remap[idx[t + e]], b = remap[idx[t + (e + 1) % 3]];
    keys[t + e] = a < b ? a * V + b : b * V + a;
  }
  keys.sort();
  const open = new Uint8Array(V), out = new Uint8Array(V);
  for (let i = 0; i < keys.length;) {
    let j = i + 1;
    while (j < keys.length && keys[j] === keys[i]) j++;
    if (j - i === 1) { const a = Math.floor(keys[i] / V); open[a] = 1; open[keys[i] - a * V] = 1; }
    i = j;
  }
  let n = 0;
  for (let v = 0; v < V; v++) if (open[remap[v]] && lock(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])) { out[v] = 1; n++; }
  return n ? out : null;
}

/** Simplify to `target` indices; the locks are let go when they keep the budget out of reach. */
function reduce(idx, pos, attrs, weights, locks, target) {
  const scale = MeshoptSimplifier.getScale(pos, 3), w = weights.length;
  // no 'Prune': with no limit on the error it reaches a budget by deleting whole pieces of the mesh
  const run = (l) => MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attrs, w, weights, l, target, 1, []);
  let [out, e] = run(locks), locked = !!locks;
  if (locks && out.length > target * 1.25) { [out, e] = run(null); locked = false; }
  return { idx: out, error: e * scale, locked };
}

/** Only the vertices the triangles use. */
function compact(idx, V) {
  const map = new Int32Array(V).fill(-1), out = new Uint32Array(idx.length);
  let count = 0;
  for (let i = 0; i < idx.length; i++) { const v = idx[i]; if (map[v] < 0) map[v] = count++; out[i] = map[v]; }
  return { idx: out, map, count };
}
const gather = (src, w, map, count) => { const out = new src.constructor(count * w); for (let v = 0; v < map.length; v++) if (map[v] >= 0) for (let c = 0; c < w; c++) out[map[v] * w + c] = src[v * w + c]; return out; };

const CHART_COS = 0.5;                                       // a chart's triangles face within 60° of its first one
const CHART_SMALL = 4, CHART_FOLD = 0.34;                    // a chart this small gives its triangles away, when they lie within 70° of the taker
const CHART_GUTTER = 2;

/**
 * A mesh cut into charts to lay flat: triangles that touch and face within 60° of the chart's first (largest) one,
 * seen along that one's normal. A vertex is copied once a chart that uses it. Triangles of no surface are dropped.
 * Simple on purpose: nothing is unwrapped, so a chart is stretched by up to 2 where it lies steepest (3 for a
 * triangle folded into it).
 * @returns {{ pos, idx, flat, from, charts: { u0, v0, wm, hm, first, count }[], chartOf }}  `flat`: a vertex in its
 *   chart, in the units of the positions; `from`: the vertex it copies; `chartOf`: the chart of each triangle
 */
function chartsOf(pos, idx) {
  const V = pos.length / 3, T = idx.length / 3, fn = new Float32Array(T * 3), area = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ex = pos[b] - pos[a], ey = pos[b + 1] - pos[a + 1], ez = pos[b + 2] - pos[a + 2], fx = pos[c] - pos[a], fy = pos[c + 1] - pos[a + 1], fz = pos[c + 2] - pos[a + 2];
    const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, l = Math.hypot(nx, ny, nz);
    area[t] = l / 2;
    if (l > 0) { fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l; }
  }
  // who is across each edge
  const adj = new Int32Array(T * 3).fill(-1), edges = new Map();
  for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
    const a = idx[t * 3 + e], b = idx[t * 3 + (e + 1) % 3], key = a < b ? a * V + b : b * V + a, o = edges.get(key);
    if (o === undefined) edges.set(key, t * 3 + e);
    else if (adj[o] < 0) { adj[o] = t; adj[t * 3 + e] = Math.floor(o / 3); }
  }
  const order = Uint32Array.from({ length: T }, (_, i) => i).sort((a, b) => area[b] - area[a]);
  const chartOf = new Int32Array(T).fill(-1), normals = [], stack = [];
  for (const seed of order) {
    if (chartOf[seed] >= 0 || !(area[seed] > 0)) continue;
    const id = normals.length, nx = fn[seed * 3], ny = fn[seed * 3 + 1], nz = fn[seed * 3 + 2];
    normals.push([nx, ny, nz]); chartOf[seed] = id; stack.push(seed);
    while (stack.length) {
      const t = stack.pop();
      for (let e = 0; e < 3; e++) {
        const o = adj[t * 3 + e];
        if (o < 0 || chartOf[o] >= 0 || !(area[o] > 0) || fn[o * 3] * nx + fn[o * 3 + 1] * ny + fn[o * 3 + 2] * nz < CHART_COS) continue;
        chartOf[o] = id; stack.push(o);
      }
    }
  }
  // A crumpled surface leaves many charts of a triangle or two, folded over their neighbours, and each pays for its
  // own gutter. Such a triangle joins a larger chart across one of its edges when it lies within 70° of it, whichever
  // side it shows: it then shares the pixels of what it is folded over. A wall keeps its own chart.
  const size = new Uint32Array(normals.length);
  for (let t = 0; t < T; t++) if (chartOf[t] >= 0) size[chartOf[t]]++;
  for (let pass = 0; pass < 3; pass++) for (let t = 0; t < T; t++) {
    const c = chartOf[t];
    if (c < 0 || size[c] > CHART_SMALL) continue;
    let to = -1, most = CHART_FOLD;
    for (let e = 0; e < 3; e++) {
      const o = adj[t * 3 + e], k = o < 0 ? -1 : chartOf[o];
      if (k < 0 || k === c || size[k] <= size[c]) continue;
      const d = Math.abs(fn[t * 3] * normals[k][0] + fn[t * 3 + 1] * normals[k][1] + fn[t * 3 + 2] * normals[k][2]);
      if (d >= most) { most = d; to = k; }
    }
    if (to >= 0) { size[c]--; size[to]++; chartOf[t] = to; }
  }
  // the triangles chart by chart, each chart with vertices of its own
  const C = normals.length, first = new Uint32Array(C + 1);
  let kept = 0;
  for (let t = 0; t < T; t++) if (chartOf[t] >= 0) { first[chartOf[t] + 1]++; kept++; }
  for (let c = 0; c < C; c++) first[c + 1] += first[c];
  const at = first.slice(0, C), byChart = new Uint32Array(kept);
  for (let t = 0; t < T; t++) if (chartOf[t] >= 0) byChart[at[chartOf[t]]++] = t;
  const seen = new Int32Array(V).fill(-1), copy = new Uint32Array(V), outIdx = new Uint32Array(kept * 3), outChart = new Uint32Array(kept);
  const outPos = new Float32Array(kept * 9), flat = new Float32Array(kept * 6), from = new Uint32Array(kept * 3), charts = [];
  let n = 0;
  for (let c = 0; c < C; c++) {
    const [nx, ny, nz] = normals[c];
    // two axes across the normal
    let ux, uy, uz;
    if (Math.abs(nx) <= Math.abs(ny) && Math.abs(nx) <= Math.abs(nz)) { ux = 0; uy = -nz; uz = ny; } else if (Math.abs(ny) <= Math.abs(nz)) { ux = nz; uy = 0; uz = -nx; } else { ux = -ny; uy = nx; uz = 0; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux, start = n;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = first[c]; k < first[c + 1]; k++) {
      const t = byChart[k];
      outChart[k] = charts.length;
      for (let e = 0; e < 3; e++) {
        const v = idx[t * 3 + e];
        if (seen[v] !== c) {
          seen[v] = c; copy[v] = n; from[n] = v;
          const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], u = x * ux + y * uy + z * uz, w = x * vx + y * vy + z * vz;
          outPos[n * 3] = x; outPos[n * 3 + 1] = y; outPos[n * 3 + 2] = z; flat[n * 2] = u; flat[n * 2 + 1] = w;
          if (u < u0) u0 = u; if (u > u1) u1 = u; if (w < v0) v0 = w; if (w > v1) v1 = w;
          n++;
        }
        outIdx[k * 3 + e] = copy[v];
      }
    }
    if (n > start) charts.push({ u0, v0, wm: u1 - u0, hm: v1 - v0, first: start, count: n - start });
  }
  return { pos: outPos.slice(0, n * 3), idx: outIdx, flat: flat.slice(0, n * 2), from: from.slice(0, n), charts, chartOf: outChart };
}

/** The triangles of a mesh in a grid of cells, to find the one nearest a point. */
function triangleGrid(pos, idx) {
  const T = idx.length / 3, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let area = 0;
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) { if (pos[v + k] < lo[k]) lo[k] = pos[v + k]; if (pos[v + k] > hi[k]) hi[k] = pos[v + k]; }
    const ex = pos[b] - pos[a], ey = pos[b + 1] - pos[a + 1], ez = pos[b + 2] - pos[a + 2], fx = pos[c] - pos[a], fy = pos[c + 1] - pos[a + 1], fz = pos[c + 2] - pos[a + 2];
    area += Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx) / 2;
  }
  const ext = [0, 1, 2].map((k) => hi[k] - lo[k]);
  let cell = Math.max(2 * Math.sqrt(area / T), Math.max(...ext) / 512, 1e-9), nx, ny, nz;
  const cellOf = (v, k, n) => Math.min(n - 1, Math.max(0, Math.floor((v - lo[k]) / cell)));
  const box = new Int32Array(6);
  const span = (t) => {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, n = [nx, ny, nz];
    for (let k = 0; k < 3; k++) { box[k] = cellOf(Math.min(pos[a + k], pos[b + k], pos[c + k]), k, n[k]); box[3 + k] = cellOf(Math.max(pos[a + k], pos[b + k], pos[c + k]), k, n[k]); }
  };
  for (;;) {                                                 // cells large enough for the grid and its lists to stay small
    nx = Math.floor(ext[0] / cell) + 1; ny = Math.floor(ext[1] / cell) + 1; nz = Math.floor(ext[2] / cell) + 1;
    let total = nx * ny * nz > 2 ** 22 ? Infinity : 0;
    for (let t = 0; t < T && total <= 8 * T + 2 ** 20; t++) { span(t); total += (box[3] - box[0] + 1) * (box[4] - box[1] + 1) * (box[5] - box[2] + 1); }
    if (total <= 8 * T + 2 ** 20) break;
    cell *= 1.5;
  }
  const start = new Uint32Array(nx * ny * nz + 1);
  for (let t = 0; t < T; t++) { span(t); for (let z = box[2]; z <= box[5]; z++) for (let y = box[1]; y <= box[4]; y++) for (let x = box[0]; x <= box[3]; x++) start[(z * ny + y) * nx + x + 1]++; }
  for (let i = 0; i < start.length - 1; i++) start[i + 1] += start[i];
  const fill = start.slice(0, -1), list = new Uint32Array(start[start.length - 1]);
  for (let t = 0; t < T; t++) { span(t); for (let z = box[2]; z <= box[5]; z++) for (let y = box[1]; y <= box[4]; y++) for (let x = box[0]; x <= box[3]; x++) list[fill[(z * ny + y) * nx + x]++] = t; }
  // the box of each triangle: most of those in the cells around a point are further than one already found
  const tb = new Float32Array(T * 6);
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) { tb[t * 6 + k] = Math.min(pos[a + k], pos[b + k], pos[c + k]); tb[t * 6 + 3 + k] = Math.max(pos[a + k], pos[b + k], pos[c + k]); }
  }
  const stamp = new Uint32Array(T), bary = new Float64Array(3), RINGS = 12, turned = (cell / 2) ** 2;
  let query = 0, last = 0;
  // the point asked for, the way its surface faces, and the nearest triangle so far
  let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0, best = Infinity, hit = -1;
  const test = (t) => {
    stamp[t] = query;
    const o = t * 6, bx = Math.max(tb[o] - px, 0, px - tb[o + 3]), by = Math.max(tb[o + 1] - py, 0, py - tb[o + 4]), bz = Math.max(tb[o + 2] - pz, 0, pz - tb[o + 5]);
    if (bx * bx + by * by + bz * bz >= best) return;
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, cc = idx[t * 3 + 2] * 3;
    const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2], acx = pos[cc] - pos[a], acy = pos[cc + 1] - pos[a + 1], acz = pos[cc + 2] - pos[a + 2];
    const apx = px - pos[a], apy = py - pos[a + 1], apz = pz - pos[a + 2];
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let v, w;                                        // the nearest point is a + v ab + w ac
    const bpx = px - pos[b], bpy = py - pos[b + 1], bpz = pz - pos[b + 2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - pos[cc], cpy = py - pos[cc + 1], cpz = pz - pos[cc + 2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d1 <= 0 && d2 <= 0) { v = 0; w = 0; }
    else if (d3 >= 0 && d4 <= d3) { v = 1; w = 0; }
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3 || 1); w = 0; }
    else if (d6 >= 0 && d5 <= d6) { v = 0; w = 1; }
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) { v = 0; w = d2 / (d2 - d6 || 1); }
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6) || 1); v = 1 - w; }
    else { const s = 1 / (va + vb + vc); v = vb * s; w = vc * s; }
    const dx = apx - v * abx - w * acx, dy = apy - v * aby - w * acy, dz = apz - v * abz - w * acz;
    let d = dx * dx + dy * dy + dz * dz;
    if (d >= best) return;
    if ((aby * acz - abz * acy) * qx + (abz * acx - abx * acz) * qy + (abx * acy - aby * acx) * qz < 0) { d += turned; if (d >= best) return; }
    best = d; hit = t; bary[0] = 1 - v - w; bary[1] = v; bary[2] = w;
  };
  /**
   * The triangle nearest a point, and in `bary` where on it. One that faces away from (nx, ny, nz) counts as half a
   * cell further: the two sides of a thin wall are not taken for each other. -1 when none is within 12 cells.
   */
  const nearest = (x, y, z, nx_, ny_, nz_) => {
    px = x; py = y; pz = z; qx = nx_; qy = ny_; qz = nz_; best = Infinity; hit = -1;
    const gx = (px - lo[0]) / cell, gy = (py - lo[1]) / cell, gz = (pz - lo[2]) / cell;
    const ix = Math.min(nx - 1, Math.max(0, Math.floor(gx))), iy = Math.min(ny - 1, Math.max(0, Math.floor(gy))), iz = Math.min(nz - 1, Math.max(0, Math.floor(gz)));
    // how far the point is from the faces of its own cell: nothing outside the cells looked at is nearer than that
    const own = Math.max(0, Math.min(gx - ix, ix + 1 - gx, gy - iy, iy + 1 - gy, gz - iz, iz + 1 - gz)) * cell;
    if (++query === 0xffffffff) { stamp.fill(0); query = 1; }
    test(last);                                              // the one found for the pixel before is often the one, or near it
    for (let r = 0; r <= RINGS; r++) {
      // the cells exactly r away, but those further from the point than what is found already
      for (let cz = Math.max(0, iz - r); cz <= Math.min(nz - 1, iz + r); cz++) {
        const dz = Math.max(cz - gz, 0, gz - cz - 1) * cell;
        if (dz * dz >= best) continue;
        for (let cy = Math.max(0, iy - r); cy <= Math.min(ny - 1, iy + r); cy++) {
          const dy = Math.max(cy - gy, 0, gy - cy - 1) * cell, face = Math.abs(cz - iz) === r || Math.abs(cy - iy) === r;
          if (dz * dz + dy * dy >= best) continue;
          for (let cx = Math.max(0, ix - r); cx <= Math.min(nx - 1, ix + r); cx++) {
            if (!face && Math.abs(cx - ix) !== r) continue;
            const dx = Math.max(cx - gx, 0, gx - cx - 1) * cell;
            if (dx * dx + dy * dy + dz * dz >= best) continue;
            const c = (cz * ny + cy) * nx + cx;
            for (let k = start[c]; k < start[c + 1]; k++) if (stamp[list[k]] !== query) test(list[k]);
          }
        }
      }
      const safe = r * cell + own;
      if (best <= safe * safe) break;
    }
    if (hit >= 0) last = hit;
    return hit;
  };
  return { nearest, bary };
}

/**
 * A new texture for a simplified mesh that has none: charts laid flat and packed at one density of pixels a metre, the
 * highest that fits `size` and no higher than the textures it is drawn from; each pixel takes the colour of the
 * nearest point of the mesh that came in (`src`, textured by `atlas`). `col`: a colour a vertex (0 to 1), for a pixel
 * with nothing near. Null when the charts do not fit.
 */
function redrawTexture({ pos, idx, col, src, atlas, size }) {
  const m = chartsOf(pos, idx), G = CHART_GUTTER;
  if (!m.charts.length) return null;
  const fit = (d) => { for (const c of m.charts) { c.w = Math.max(1, Math.ceil(c.wm * d)) + 1; c.h = Math.max(1, Math.ceil(c.hm * d)) + 1; } return pack(m.charts, size, G); };
  const finite = atlas.parts.filter((g) => Number.isFinite(g.density)).map((g) => g.density * g.s), top = finite.length ? Math.max(...finite) : 1;
  let density = top, box = fit(top);
  if (!box) {
    let lo = 0, hi = top;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fit(mid)) lo = mid; else hi = mid; }
    density = lo; box = lo > 0 ? fit(lo) : null;
    if (!box) return null;
  }
  const pow2 = (v) => Math.min(size, 2 ** Math.ceil(Math.log2(Math.max(v, 4))));
  const AW = pow2(box.wide), AH = pow2(box.high), V = m.pos.length / 3, T = m.idx.length / 3;
  const px = new Float32Array(V * 2), uv = new Float32Array(V * 2);
  for (const c of m.charts) for (let v = c.first; v < c.first + c.count; v++) {
    px[v * 2] = c.x + G + 0.5 + (m.flat[v * 2] - c.u0) * density; px[v * 2 + 1] = c.y + G + 0.5 + (m.flat[v * 2 + 1] - c.v0) * density;
    uv[v * 2] = px[v * 2] / AW; uv[v * 2 + 1] = px[v * 2 + 1] / AH;
  }
  const grid = triangleGrid(src.pos, src.idx), rgb = new Uint8Array(AW * AH * 3), tier = new Uint8Array(AW * AH), sw = atlas.width, sh = atlas.height, from = atlas.rgba;
  let missed = 0;
  const colourAt = (d, x, y, z, nx, ny, nz, t, l0, l1, l2) => {
    const s = grid.nearest(x, y, z, nx, ny, nz);
    if (s < 0) {                                             // nothing near: the colour of the vertices
      const a = m.from[m.idx[t * 3]] * 3, b = m.from[m.idx[t * 3 + 1]] * 3, c = m.from[m.idx[t * 3 + 2]] * 3;
      for (let k = 0; k < 3; k++) rgb[d * 3 + k] = Math.round(255 * Math.min(1, Math.max(0, l0 * col[a + k] + l1 * col[b + k] + l2 * col[c + k])));
      missed++; return;
    }
    const a = src.idx[s * 3] * 2, b = src.idx[s * 3 + 1] * 2, c = src.idx[s * 3 + 2] * 2, [w0, w1, w2] = grid.bary;
    const fx = Math.min(sw - 1, Math.max(0, (w0 * src.uv[a] + w1 * src.uv[b] + w2 * src.uv[c]) * sw - 0.5)), fy = Math.min(sh - 1, Math.max(0, (w0 * src.uv[a + 1] + w1 * src.uv[b + 1] + w2 * src.uv[c + 1]) * sh - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    const o00 = (y0 * sw + x0) * 4, o10 = (y0 * sw + x1) * 4, o01 = (y1 * sw + x0) * 4, o11 = (y1 * sw + x1) * 4;
    for (let k = 0; k < 3; k++) rgb[d * 3 + k] = Math.round((from[o00 + k] * (1 - tx) + from[o10 + k] * tx) * (1 - ty) + (from[o01 + k] * (1 - tx) + from[o11 + k] * tx) * ty);
  };
  // first the pixels whose centre is in a triangle, then those a triangle only reaches into (a pixel and a half)
  for (let pass = 2; pass >= 1; pass--) for (let t = 0; t < T; t++) {
    const i = m.idx[t * 3], j = m.idx[t * 3 + 1], k = m.idx[t * 3 + 2], c = m.charts[m.chartOf[t]];
    const ax = px[i * 2], ay = px[i * 2 + 1], bx = px[j * 2], by = px[j * 2 + 1], cx = px[k * 2], cy = px[k * 2 + 1];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const reach = pass === 1 ? 1.5 : 0;
    const x0 = Math.max(c.x, Math.floor(Math.min(ax, bx, cx) - reach)), x1 = Math.min(c.x + c.w + 2 * G - 1, Math.floor(Math.max(ax, bx, cx) + reach));
    const y0 = Math.max(c.y, Math.floor(Math.min(ay, by, cy) - reach)), y1 = Math.min(c.y + c.h + 2 * G - 1, Math.floor(Math.max(ay, by, cy) + reach));
    const s0 = reach * Math.hypot(cx - bx, cy - by) / Math.abs(area), s1 = reach * Math.hypot(ax - cx, ay - cy) / Math.abs(area), s2 = reach * Math.hypot(bx - ax, by - ay) / Math.abs(area);
    const A = i * 3, B = j * 3, C = k * 3, P = m.pos;
    const ex = P[B] - P[A], ey = P[B + 1] - P[A + 1], ez = P[B + 2] - P[A + 2], fx = P[C] - P[A], fy = P[C + 1] - P[A + 1], fz = P[C + 2] - P[A + 2];
    const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = y * AW + x;
      if (tier[d]) continue;
      const qx = x + 0.5, qy = y + 0.5;
      let l0 = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / area, l1 = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / area, l2 = 1 - l0 - l1;
      if (pass === 2) { if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue; }
      else {
        if (l0 < -s0 || l1 < -s1 || l2 < -s2) continue;
        l0 = Math.max(0, l0); l1 = Math.max(0, l1); l2 = Math.max(0, l2);
        const sum = l0 + l1 + l2; l0 /= sum; l1 /= sum; l2 /= sum;
      }
      tier[d] = pass;
      colourAt(d, l0 * P[A] + l1 * P[B] + l2 * P[C], l0 * P[A + 1] + l1 * P[B + 1] + l2 * P[C + 1], l0 * P[A + 2] + l1 * P[B + 2] + l2 * P[C + 2], nx, ny, nz, t, l0, l1, l2);
    }
  }
  // the pixels no triangle uses take the colour of their neighbours, a few pixels out; the rest, the average
  const mean = [0, 0, 0];
  let n = 0;
  for (let d = 0; d < tier.length; d++) if (tier[d]) { mean[0] += rgb[d * 3]; mean[1] += rgb[d * 3 + 1]; mean[2] += rgb[d * 3 + 2]; n++; }
  for (let pass = 0; pass < 6; pass++) {
    const add = [];
    for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
      const d = y * AW + x;
      if (tier[d]) continue;
      let r = 0, g = 0, b = 0, k = 0;
      if (x > 0 && tier[d - 1]) { r += rgb[d * 3 - 3]; g += rgb[d * 3 - 2]; b += rgb[d * 3 - 1]; k++; }
      if (x < AW - 1 && tier[d + 1]) { r += rgb[d * 3 + 3]; g += rgb[d * 3 + 4]; b += rgb[d * 3 + 5]; k++; }
      if (y > 0 && tier[d - AW]) { const e = (d - AW) * 3; r += rgb[e]; g += rgb[e + 1]; b += rgb[e + 2]; k++; }
      if (y < AH - 1 && tier[d + AW]) { const e = (d + AW) * 3; r += rgb[e]; g += rgb[e + 1]; b += rgb[e + 2]; k++; }
      if (k) add.push(d, Math.round(r / k), Math.round(g / k), Math.round(b / k));
    }
    if (!add.length) break;
    for (let i = 0; i < add.length; i += 4) { const d = add[i]; rgb[d * 3] = add[i + 1]; rgb[d * 3 + 1] = add[i + 2]; rgb[d * 3 + 2] = add[i + 3]; tier[d] = 3; }
  }
  const back = n ? mean.map((v) => Math.round(v / n)) : [128, 128, 128], rgba = new Uint8Array(AW * AH * 4);
  for (let d = 0; d < tier.length; d++) { const o = tier[d] ? [rgb[d * 3], rgb[d * 3 + 1], rgb[d * 3 + 2]] : back; rgba[d * 4] = o[0]; rgba[d * 4 + 1] = o[1]; rgba[d * 4 + 2] = o[2]; rgba[d * 4 + 3] = 255; }
  // what each texture that came in lost: what the first atlas took, and what this one takes on top
  let texel = 0, shrink = 1, scaled = 0;
  for (const g of atlas.parts) {
    const s = Number.isFinite(g.density) ? Math.min(g.s, density / g.density) : 1;
    shrink = Math.min(shrink, s); scaled = Math.max(scaled, g.held / s);
    if (s < 0.99 && Number.isFinite(g.density)) texel = Math.max(texel, 1 / (g.density * s));
  }
  return { pos: m.pos, idx: m.idx, uv, rgba, width: AW, height: AH, density, charts: m.charts.length, missed, texel, shrink, scaled, used: n / (AW * AH) };
}

/**
 * @param {object[]} prims   as meshParts gives them, all in one frame
 * @param {object} o
 * @param {number} [o.triangles=10000]   the most triangles of the result
 * @param {number} [o.texture=1024]      the most pixels a side of its texture
 * @param {(x, y, z) => boolean} [o.lock] true where a vertex on an open edge must stay (another mesh meets it there)
 * @param {boolean} [o.redraw=true]      draw a new texture for a mesh whose own one stops the simplifier; false: colours by vertex
 * @returns the mesh (pos, idx, and uv + jpeg or col), with `error`, `shrink`, `scaled`, `texel`, `mode`, `source` and `locked`;
 *          `redrawn` ({ charts, missed, used }) when its texture was drawn again; null when the primitives hold no triangle
 */
export async function coarseMesh(prims, { triangles = 10000, texture = 1024, lock = null, quality = 85, redraw = true } = {}) {
  await MeshoptSimplifier.ready;
  prims = prims.filter((p) => p.idx.length >= 3);
  let V = 0, I = 0;
  for (const p of prims) { V += p.pos.length / 3; I += p.idx.length; }
  if (!I) return null;
  const textured = prims.some((p) => p.tex), atlas = prims.some((p) => p.tex || !p.col) ? await buildAtlas(prims, texture) : null;
  let pos = new Float32Array(V * 3), idx = new Uint32Array(I), uv = atlas ? new Float32Array(V * 2) : null, area = 0;
  for (let v = 0, i = 0, k = 0; k < prims.length; k++) {
    const p = prims[k];
    pos.set(p.pos, v * 3); if (p.auv) uv.set(p.auv, v * 2);
    for (let j = 0; j < p.idx.length; j++) idx[i + j] = p.idx[j] + v;
    area += measure({ pos: p.pos, idx: p.idx, uv: null }).area;
    v += p.pos.length / 3; i += p.idx.length;
  }
  const target = triangles * 3, stats = { source: { triangles: I / 3, vertices: V, textures: atlas?.pieces ?? 0 }, error: 0, locked: false };
  // what the colours came in as: the pixels the triangles used, and a vertex each where the colours were per vertex
  const samples = (atlas?.pixels ?? 0) + prims.reduce((n, p) => n + (p.col && !p.tex ? p.pos.length / 3 : 0), 0);
  let mode = prims.some((p) => p.col && !p.tex) || !atlas ? 'colour' : 'texture', col = null, again = false, drawn = null, kept = null;
  const held = prims.reduce((m, p) => Math.max(m, p.held ?? 0), 0);
  // what a mesh costs to look at, as merge.js counts it: what it was made from, moved by `e`, with the texture `pic`
  const cost = (e, pic) => Math.max(held + e, held > 0 ? pic.scaled : 8 * pic.texel);
  if (mode === 'texture' && I > target) {
    const r = reduce(idx, pos, new Float32Array(0), [], lock ? lockOf(idx, pos, lock) : null, target);
    // a mesh in many small texture islands stops far above the budget: its texture is given up, and drawn again after
    if (r.idx.length > target * 1.25) { mode = 'colour'; again = redraw; }
    // one that reaches the budget between its islands may have moved far to get there: then both ways are tried
    else if (redraw && r.error > Math.max(0.5 * held, 2 / atlas.density)) { kept = r; mode = 'colour'; again = true; }
    else { const c = compact(r.idx, V); pos = gather(pos, 3, c.map, c.count); uv = gather(uv, 2, c.map, c.count); idx = c.idx; stats.error = r.error; stats.locked = r.locked; }
  }
  if (mode === 'colour') {
    // one colour a vertex, read from the atlas; then the copies of a vertex are made one
    const raw = new Float32Array(V * 3);
    for (let v = 0, k = 0; k < prims.length; k++) {
      const p = prims[k], n = p.pos.length / 3;
      for (let i = 0; i < n; i++) {
        if (p.col && !p.tex) { raw[(v + i) * 3] = p.col[i * 3]; raw[(v + i) * 3 + 1] = p.col[i * 3 + 1]; raw[(v + i) * 3 + 2] = p.col[i * 3 + 2]; continue; }
        const x = Math.min(atlas.width - 1, Math.max(0, Math.floor(p.auv[i * 2] * atlas.width))), y = Math.min(atlas.height - 1, Math.max(0, Math.floor(p.auv[i * 2 + 1] * atlas.height))), o = (y * atlas.width + x) * 4;
        raw[(v + i) * 3] = atlas.rgba[o]; raw[(v + i) * 3 + 1] = atlas.rgba[o + 1]; raw[(v + i) * 3 + 2] = atlas.rgba[o + 2];
      }
      v += n;
    }
    const remap = MeshoptSimplifier.generatePositionRemap(pos, 3), sum = new Float32Array(V * 3), cnt = new Uint16Array(V);
    for (let v = 0; v < V; v++) { const r = remap[v]; sum[r * 3] += raw[v * 3]; sum[r * 3 + 1] += raw[v * 3 + 1]; sum[r * 3 + 2] += raw[v * 3 + 2]; if (cnt[r] < 65535) cnt[r]++; }
    for (let v = 0; v < V; v++) if (cnt[v]) { sum[v * 3] /= cnt[v] * 255; sum[v * 3 + 1] /= cnt[v] * 255; sum[v * 3 + 2] /= cnt[v] * 255; }
    const welded = new Uint32Array(I);
    let n = 0;
    for (let t = 0; t + 2 < I; t += 3) {
      const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]];
      if (a !== b && b !== c && a !== c) { welded[n] = a; welded[n + 1] = b; welded[n + 2] = c; n += 3; }
    }
    let out = welded.subarray(0, n);
    const src = { pos, idx, uv };
    if (n > target) {
      // with a texture to come, the colours do not steer the simplifier: the surface alone does
      const r = reduce(out, pos, again ? new Float32Array(0) : sum, again ? [] : [0.5, 0.5, 0.5], lock ? lockOf(out, pos, lock) : null, target);
      out = r.idx; stats.error = r.error; stats.locked = r.locked;
      if (out.length > target * 1.25) {                     // still stuck (a mesh in pieces): by a grid, whatever the topology
        const [s, e] = MeshoptSimplifier.simplifySloppy(welded.subarray(0, n), pos, 3, null, target, 1);
        if (s.length >= 3) { out = s; stats.error = e * MeshoptSimplifier.getScale(pos, 3); stats.locked = false; }
      }
    }
    const c = compact(out, V);
    pos = gather(pos, 3, c.map, c.count); idx = c.idx; uv = null;
    const lin = gather(sum, 3, c.map, c.count);
    drawn = again ? redrawTexture({ pos, idx, col: lin, src, atlas, size: texture }) : null;
    if (kept && !(drawn && cost(stats.error, drawn) < cost(kept.error, atlas))) {             // its own texture, between its islands, was the better
      const k = compact(kept.idx, V);
      pos = gather(src.pos, 3, k.map, k.count); uv = gather(src.uv, 2, k.map, k.count); idx = k.idx; stats.error = kept.error; stats.locked = kept.locked; mode = 'texture'; drawn = null;
    } else if (drawn) { pos = drawn.pos; idx = drawn.idx; uv = drawn.uv; mode = 'texture'; }
    else {
      col = new Uint8Array(lin.length);
      for (let i = 0; i < lin.length; i++) col[i] = Math.round(Math.min(1, Math.max(0, lin[i])) * 255);
    }
  }
  const count = pos.length / 3, picture = drawn ?? atlas;
  const mesh = {
    pos, idx, uv, col, jpeg: null, size: null, mode, ...stats,
    triangles: idx.length / 3, vertices: count,
    // what the texture no longer shows: a pixel of it, or the gap between two vertices when the colours are theirs
    texel: mode === 'texture' ? picture.texel : (textured || stats.error > 0 ? Math.sqrt(area / Math.max(count, 1)) : 0),
    shrink: mode === 'texture' ? picture.shrink : Math.min(1, Math.sqrt(count / Math.max(samples, 1))),
    unlit: prims.every((p) => p.unlit), normals: prims.some((p) => p.normals), doubleSided: prims.some((p) => p.doubleSided),
  };
  mesh.scaled = mode === 'texture' ? picture.scaled : held / mesh.shrink;
  if (drawn) mesh.redrawn = { charts: drawn.charts, missed: drawn.missed, used: drawn.used };
  if (mode === 'texture') {
    mesh.jpeg = jpeg.encode({ data: Buffer.from(picture.rgba.buffer), width: picture.width, height: picture.height }, quality).data;
    mesh.size = [picture.width, picture.height];
  }
  return mesh;
}

/** A coarse mesh as one of the primitives coarseMesh takes, moved by `d`: how a group's mesh enters the group above it. `held`: its geometric error. */
export function meshAsPart(mesh, [dx, dy, dz] = [0, 0, 0], held = 0) {
  const pos = mesh.pos;
  if (dx || dy || dz) for (let i = 0; i < pos.length; i += 3) { pos[i] += dx; pos[i + 1] += dy; pos[i + 2] += dz; }
  return { pos, idx: mesh.idx, uv: mesh.uv, tex: mesh.jpeg ? { bytes: mesh.jpeg, mime: 'image/jpeg', size: mesh.size } : null, col: mesh.col, factor: [255, 255, 255], unlit: mesh.unlit, normals: mesh.normals, doubleSided: mesh.doubleSided, held };
}

/** Smooth normals, the copies of a vertex sharing one. */
function normalsOf(pos, idx) {
  const V = pos.length / 3, remap = MeshoptSimplifier.generatePositionRemap(pos, 3), acc = new Float32Array(V * 3), out = new Float32Array(V * 3);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ex = pos[b] - pos[a], ey = pos[b + 1] - pos[a + 1], ez = pos[b + 2] - pos[a + 2], fx = pos[c] - pos[a], fy = pos[c + 1] - pos[a + 1], fz = pos[c + 2] - pos[a + 2];
    const n = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
    for (const v of [idx[t], idx[t + 1], idx[t + 2]]) { const r = remap[v] * 3; acc[r] += n[0]; acc[r + 1] += n[1]; acc[r + 2] += n[2]; }
  }
  for (let v = 0; v < V; v++) {
    const r = remap[v] * 3, l = Math.hypot(acc[r], acc[r + 1], acc[r + 2]) || 1;
    out[v * 3] = acc[r] / l; out[v * 3 + 1] = acc[r + 1] / l; out[v * 3 + 2] = acc[r + 2] / l;
    if (!(Math.hypot(out[v * 3], out[v * 3 + 1], out[v * 3 + 2]) > 0.5)) out[v * 3 + 2] = 1;
  }
  return out;
}

/**
 * A coarse mesh as a GLB. Its positions are z up, around their own origin; `matrix` (column-major) leads from there to
 * the frame of the tile, and is written on a node, in double precision: a tile's content may then stand on the globe
 * without a transform on the tile, which its children would inherit.
 * @param {'draco'|'meshopt'|null} [o.compress]  how the geometry is written; say what the tiles around it use
 */
export async function coarseGlb(mesh, { matrix = IDENT, compress = null, generator = generatorOf('merge') } = {}) {
  await MeshoptSimplifier.ready;
  const io = await gltfIO(), doc = new Document(), buffer = doc.createBuffer(), V = mesh.pos.length / 3;
  doc.getRoot().getAsset().generator = generator;
  const yUp = (src) => { const out = new Float32Array(src.length); for (let i = 0; i < src.length; i += 3) { out[i] = src[i]; out[i + 1] = src[i + 2]; out[i + 2] = -src[i + 1]; } return out; };
  const acc = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', yUp(mesh.pos))).setIndices(acc('SCALAR', V > 65535 ? mesh.idx : Uint16Array.from(mesh.idx)));
  const material = doc.createMaterial('coarse').setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(!!mesh.doubleSided);
  if (mesh.jpeg) {
    prim.setAttribute('TEXCOORD_0', acc('VEC2', mesh.uv));
    material.setBaseColorTexture(doc.createTexture('atlas').setImage(mesh.jpeg).setMimeType('image/jpeg'));
  } else if (mesh.col) {
    const c = new Uint16Array(mesh.col.length);                // glTF vertex colours are linear
    for (let i = 0; i < c.length; i++) c[i] = LINEAR16[mesh.col[i]];
    prim.setAttribute('COLOR_0', acc('VEC3', c, true));
  }
  if (mesh.unlit) material.setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit());
  else if (mesh.normals) prim.setAttribute('NORMAL', acc('VEC3', yUp(normalsOf(mesh.pos, mesh.idx))));
  prim.setMaterial(material);
  // the place on a node of its own, above the mesh: a compression that quantises moves the mesh's node, never this one
  const place = doc.createNode('place').setMatrix(mul(Z_UP_TO_Y_UP, mul(matrix, Y_UP_TO_Z_UP)));
  place.addChild(doc.createNode('coarse').setMesh(doc.createMesh('coarse').addPrimitive(prim)));
  doc.getRoot().setDefaultScene(doc.createScene().addChild(place));
  if (compress === 'draco') doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({ quantizationBits: { POSITION: 16, NORMAL: 10, COLOR: 10, TEX_COORD: 14, GENERIC: 12 } });
  else if (compress === 'meshopt') await doc.transform(meshoptFn({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeTexcoord: 14, quantizeColor: 10 }));
  const bin = await io.writeBinary(doc);
  return Buffer.from(bin.buffer, bin.byteOffset, bin.byteLength);
}
