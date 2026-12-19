#!/usr/bin/env node
/**
 * probe.mjs — read each candidate anonymously, as the viewer would, and check that a leaf holds what its kind needs.
 *
 *   node probe.mjs --work=<dir> --kind=pc|3dt|mesh [--name=<list>] [--threads=16] [--limit=N] [--tiles=4]
 *     <work>/<name>-candidates.json → <work>/<name>-probe.jsonl (one line per service; resumable; name: the kind)
 *
 *   pc    I3S PointCloud layer: the SceneServer, the layer (CRS, extent, RGB attribute), node page 0, then the RGB
 *         attribute of two nodes, decoded (LEPCC, the tile server's own decoder): distinct colours, share of points
 *         that are not grey. A layer without an RGB attribute, or whose RGB is one colour, has no colour.
 *   mesh  I3S IntegratedMesh layer: the layer, its root node page and one geometry (esri-catalogue/probe.mjs).
 *   3dt   3D Tiles: tileset.json, then down the first branch (through up to 4 external tilesets) to the first file with
 *         contents of its own; the glTF JSON of its deepest tile and of up to four more is read: Gaussian-splat
 *         extensions, textures or vertex colours, points with colours.
 * 6 requests per host at most; 429/5xx retried with a growing pause. Public endpoints only, no token.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, req, readJsonl } from './lib.mjs';
import { decodeLepccRgb } from '../../../packages/i3s-to-3dtiles/src/lepccDecode.js';

const kind = args.kind;
if (!/^(pc|3dt|mesh)$/.test(kind ?? '')) { console.error('usage: probe.mjs --work=<dir> --kind=pc|3dt|mesh'); process.exit(2); }
const name = typeof args.name === 'string' ? args.name : kind;
const list = JSON.parse(fs.readFileSync(path.join(work, `${name}-candidates.json`), 'utf8'));
const out = path.join(work, `${name}-probe.jsonl`);
const lines = readJsonl(out);
if (lines.length) fs.writeFileSync(out, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
const done = new Set(lines.map((l) => l.itemId));

/** Distinct colours and the share of non-grey points of a decoded RGB attribute (`stride` bytes a point). */
function colourStats(rgb, stride) {
  const n = Math.floor(rgb.length / stride), step = Math.max(1, Math.floor(n / 20000));
  const seen = new Set(); let coloured = 0, count = 0;
  for (let i = 0; i < n; i += step) {
    const r = rgb[stride * i], g = rgb[stride * i + 1], b = rgb[stride * i + 2];
    seen.add((r << 16) | (g << 8) | b);
    if (Math.max(r, g, b) - Math.min(r, g, b) > 12) coloured++;
    count++;
  }
  return { distinct: seen.size, colouredShare: count ? Math.round(1000 * coloured / count) / 1000 : 0, sampled: count };
}

const probePc = async (m, o) => {
  const S = await req(`${m.entryUrl}?f=json`);
  const layers = S.layers || [];
  const pick = layers.find((l) => /pointcloud/i.test(l.layerType)) || layers[0];
  if (!pick) throw new Error('no layer');
  o.service = { layers: layers.length, layerTypes: [...new Set(layers.map((l) => l.layerType))] };
  const lu = `${m.entryUrl}/layers/${pick.id ?? 0}`;
  o.layerUrl = lu;
  const L = await req(`${lu}?f=json`);
  const sr = L.spatialReference || {};
  const ext = L.store?.extent, fe = L.fullExtent;
  const rgb = (L.attributeStorageInfo || []).find((a) => /^rgb$/i.test(a.name) || /rgb/i.test(a.encoding || ''));
  o.layer = { name: L.name, layerType: L.layerType, version: L.store?.version, wkid: sr.latestWkid || sr.wkid, vcs: sr.latestVcsWkid || sr.vcsWkid,
    extent: fe ? [fe.xmin, fe.ymin, fe.xmax, fe.ymax, fe.spatialReference?.latestWkid ?? fe.spatialReference?.wkid] : ext ?? null,
    attributes: (L.attributeStorageInfo || []).map((a) => a.name), rgbKey: rgb?.key ?? null, rgbEncoding: rgb?.encoding ?? null,
    copyright: String(L.copyrightText ?? '').slice(0, 200) };
  if (!/pointcloud/i.test(L.layerType || '')) { o.ok = false; o.error = `not a point cloud layer: ${L.layerType}`; return; }
  const p = await req(`${lu}/nodepages/0?f=json`);
  const nodes = p.nodes || [];
  const pts = (n) => n.vertexCount ?? n.pointCount ?? 0;      // I3S 2.0 point clouds say pointCount
  o.root = { obb: nodes[0]?.obb, nodesInPage0: nodes.length, pointsInPage0: nodes.reduce((s, n) => s + pts(n), 0) };
  if (!rgb) { o.ok = false; o.error = 'no RGB attribute'; return; }
  // two nodes with enough points: the middle one and the last of the page (the deepest read)
  const full = nodes.filter((n) => pts(n) >= 200);
  const picks = [...new Set([full[Math.floor(full.length / 2)], full[full.length - 1]].filter(Boolean))];
  if (!picks.length) { o.ok = false; o.error = 'no node with 200 points in page 0'; return; }
  o.colour = [];
  for (const n of picks) {
    const r = await req(`${lu}/nodes/${n.resourceId ?? n.index}/attributes/${rgb.key}`, { json: false });
    if (r.status !== 200) { o.colour.push({ status: r.status }); continue; }
    let px, stride = 3;
    try { if (/lepcc/i.test(rgb.encoding || 'lepcc-rgb')) { px = decodeLepccRgb(r.body).colors; stride = 4; } else px = r.body; } catch (e) { o.colour.push({ error: String(e.message).slice(0, 80), bytes: r.body.length }); continue; }
    o.colour.push({ points: pts(n), bytes: r.body.length, ...colourStats(px, stride) });
  }
  const best = o.colour.filter((c) => c.distinct != null).sort((a, b) => b.distinct - a.distinct)[0];
  if (!best) { o.ok = false; o.error = `RGB attribute unreadable (${JSON.stringify(o.colour[0]).slice(0, 80)})`; return; }
  o.distinct = best.distinct; o.colouredShare = Math.max(...o.colour.map((c) => c.colouredShare ?? 0));
  o.ok = true;
};

const probeMesh = async (m, o) => {
  const S = await req(`${m.entryUrl}?f=json`);
  const layers = S.layers || [];
  const pick = layers.find((l) => /integratedmesh/i.test(l.layerType)) || layers.find((l) => /3dobject/i.test(l.layerType)) || layers[0];
  if (!pick) throw new Error('no layer');
  o.service = { layers: layers.length, layerTypes: [...new Set(layers.map((l) => l.layerType))] };
  const lu = `${m.entryUrl}/layers/${pick.id ?? 0}`;
  o.layerUrl = lu;
  const L = await req(`${lu}?f=json`);
  const sr = L.spatialReference || {};
  o.layer = { name: L.name, layerType: L.layerType, version: L.store?.version || L.version, wkid: sr.latestWkid || sr.wkid, vcs: sr.vcsWkid,
    nodePages: !!L.nodePages, textured: !!(L.textureSetDefinitions?.length || L.store?.textureEncoding?.length),
    fullExtent: L.fullExtent ? [L.fullExtent.xmin, L.fullExtent.ymin, L.fullExtent.zmin, L.fullExtent.xmax, L.fullExtent.ymax, L.fullExtent.zmax, L.fullExtent.spatialReference?.wkid] : null,
    copyright: String(L.copyrightText ?? '').slice(0, 200) };
  let geomUrl;
  if (L.nodePages) {
    const p = await req(`${lu}/nodepages/0`);
    const n0 = p.nodes?.[0];
    o.root = { obb: n0?.obb, mbs: n0?.mbs, nodesInPage0: p.nodes?.length };
    let withMesh = p.nodes?.find((n) => n.mesh?.geometry);
    for (let pi = 1; !withMesh && pi <= 8; pi++) {
      const q = await req(`${lu}/nodepages/${pi}`).catch(() => null);
      if (!q?.nodes?.length) break;
      withMesh = q.nodes.find((n) => n.mesh?.geometry);
    }
    if (withMesh) {
      const defs = L.geometryDefinitions?.[withMesh.mesh.geometry.definition ?? 0]?.geometryBuffers || [];
      const bi = defs.findIndex((b) => b.compressedAttributes);
      geomUrl = `${lu}/nodes/${withMesh.mesh.geometry.resource}/geometries/${bi >= 0 ? bi : 0}`;
    }
    o.root.textureNode = !!p.nodes?.find((n) => n.mesh?.material?.resource != null);
  } else {
    const r = await req(`${lu}/nodes/root`);
    o.root = { mbs: r.mbs, obb: r.obb, legacy: true };
    const child = r.children?.[0]?.id ?? (r.geometryData ? 'root' : null);
    if (child != null) geomUrl = `${lu}/nodes/${child}/geometries/0`;
  }
  if (!geomUrl) { o.ok = false; o.error = 'no node with geometry in the first pages'; return; }
  const g = await req(geomUrl, { range: 1024, json: false });
  o.geometry = { status: g.status, bytes: g.body.length };
  o.ok = (g.status === 200 || g.status === 206) && g.body.length > 0;
  if (!o.ok) o.error = `geometry HTTP ${g.status}`;
};

/**
 * What one content holds, from as few bytes as that takes: the first 64 KB, then, for a b3dm whose batch table pushes
 * the glTF further (PLATEAU: megabytes of attributes), the glTF's own first 2 MB. { magic, bytes?, gl?, pnts? }.
 */
async function readContent(url) {
  const head = await req(url, { range: 1 << 16, json: false });
  if (head.status !== 200 && head.status !== 206) return { status: head.status };
  let b = head.body;
  const magic = b.toString('ascii', 0, 4);
  if (magic === 'pnts') {
    let ft = {}; try { ft = JSON.parse(b.toString('utf8', 28, 28 + b.readUInt32LE(12)).trim() || '{}'); } catch { /* cut */ }
    return { magic, pnts: { points: ft.POINTS_LENGTH ?? null, colour: !!(ft.RGB || ft.RGBA || ft.RGB565) } };
  }
  let off = 0;
  if (magic === 'b3dm' || magic === 'i3dm') off = (magic === 'b3dm' ? 28 : 32) + b.readUInt32LE(12) + b.readUInt32LE(16) + b.readUInt32LE(20) + b.readUInt32LE(24);
  else if (magic !== 'glTF') return { magic };
  const parse = (buf, o) => {
    if (buf.length < o + 20 || buf.toString('ascii', o, o + 4) !== 'glTF') return undefined;
    const len = buf.readUInt32LE(o + 12);
    if (buf.length < o + 20 + len) return undefined;
    try { return JSON.parse(buf.toString('utf8', o + 20, o + 20 + len)); } catch { return null; }
  };
  let gl = parse(b, off);
  if (gl === undefined) {
    const more = await req(url, { range: [off, 2 << 20], json: false });
    if (more.status === 206) gl = parse(more.body, 0);
    else if (more.status === 200) gl = parse(more.body, off);       // a host that ignores Range sent the whole file
  }
  return { magic, gl: gl ?? null };
}
const contentUri = (t) => t?.content?.uri ?? t?.content?.url ?? t?.contents?.[0]?.uri ?? null;
const isJson = (c) => /\.json(\?|$)/i.test(c);
const probe3dt = async (m, o) => {
  let url = m.entryUrl, T = await req(url);
  const bv = T.root?.boundingVolume || {};
  o.root = { box: bv.box, region: bv.region, sphere: bv.sphere, transform: !!T.root?.transform, ge: T.geometricError };
  o.tileset = { version: T.asset?.version, generator: String(T.asset?.generator ?? T.asset?.extras?.generator ?? '').slice(0, 80), extensionsUsed: T.extensionsUsed ?? [] };
  // down the first branch, through external tilesets (4 at most), to the first file that holds contents of its own
  let own = [];
  for (let hops = 0; ; hops++) {
    own = []; let firstJson = null;
    const walk = (t, d) => { const c = contentUri(t); if (c) { if (isJson(c)) firstJson ??= c; else own.push({ uri: c, d }); } for (const k of t.children ?? []) walk(k, d + 1); };
    walk(T.root, 0);
    if (own.length || !firstJson || hops >= 4) break;
    url = new URL(firstJson, url).href; T = await req(url);
  }
  if (!own.length) { o.ok = false; o.error = 'no content on the first branch'; return; }
  // the deepest tile first (a leaf), then four more spread over the file: a set whose leaves are partly untextured
  // (LOD2 buildings with LOD1 neighbours) still shows its textures
  const deepest = own.reduce((a, x) => (x.d > a.d ? x : a), own[0]);
  const spread = Math.max(1, Number(args.tiles ?? 4));          // --tiles=N: more tiles read before a mesh is called untextured
  const picks = [...new Set([deepest, ...Array.from({ length: spread }, (_, i) => own[Math.floor((i / spread) * (own.length - 1))])])];
  o.content = { tilesInFile: own.length, read: 0 };
  for (const p of picks) {
    const c = await readContent(new URL(p.uri, url).href);
    if (c.status) { o.content.status = c.status; continue; }
    o.content.read++; o.content.magic = c.magic;
    if (c.pnts) { o.type = 'pointcloud'; o.content.points = c.pnts.points; o.ok = c.pnts.colour; if (!o.ok) o.error = 'points without colours'; return; }
    if (!c.gl) continue;
    const gl = c.gl, ext = gl.extensionsUsed ?? [];
    const list = (x) => (Array.isArray(x) ? x : Object.values(x ?? {}));       // glTF 1.0 keeps objects keyed by id
    const prims = list(gl.meshes).flatMap((x) => list(x.primitives));
    o.content.extensions = ext;
    if (ext.some((x) => /gaussian_splatting|spz/i.test(x))) { o.type = 'splat'; o.content.splats = gl.accessors?.[prims[0]?.attributes?.POSITION]?.count ?? null; o.ok = true; return; }
    if (prims.length && prims.every((q) => q.mode === 0)) { o.type = 'pointcloud'; o.ok = prims.some((q) => q.attributes?.COLOR_0 != null); if (!o.ok) o.error = 'points without colours'; return; }
    o.type = 'mesh';
    if (list(gl.images).length > 0 || prims.some((q) => q.attributes?.COLOR_0 != null)) { o.textured = true; o.content.texturedAtDepth = p.d; o.ok = true; return; }
  }
  o.ok = false;
  o.error = !o.content.read ? `content HTTP ${o.content.status}` : o.type === 'mesh' ? `mesh without texture or colours in ${o.content.read} tiles read` : 'content not read (glTF JSON cut or not a known tile format)';
};

const probe = async (m) => {
  const o = { itemId: m.id, url: m.entryUrl, format: m.format };
  try {
    if (kind === 'pc') await probePc(m, o);
    else if (m.format === '3dtiles') await probe3dt(m, o);
    else await probeMesh(m, o);
  } catch (e) { o.ok = false; o.error = String(e.message || e).slice(0, 200); }
  return o;
};

const todo = list.filter((m) => !done.has(m.id)).slice(0, args.limit ? Number(args.limit) : Infinity);
console.log(`probing ${todo.length} (${done.size} done)`);
const ws = fs.createWriteStream(out, { flags: 'a' });
let n = 0, ok = 0, i = 0;
await Promise.all(Array.from({ length: Number(args.threads ?? 16) }, async () => {
  while (i < todo.length) {
    const m = todo[i++];
    const o = await probe(m);
    ws.write(JSON.stringify(o) + '\n');
    if (o.ok) ok++;
    if (++n % 200 === 0) console.log(`${n}/${todo.length} (${ok} ok)`);
  }
}));
await new Promise((r) => ws.end(r));
console.log(`done ${n}, ok ${ok}`);
