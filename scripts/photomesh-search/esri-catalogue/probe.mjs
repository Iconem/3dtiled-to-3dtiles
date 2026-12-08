#!/usr/bin/env node
/**
 * probe.mjs — read each candidate (candidates.json) anonymously, as the viewer would:
 *   I3S: the SceneServer (?f=json: public, which layer), the layer (type, CRS, textures, extent), its root node (node
 *   page 0, or the legacy nodes/root) and one geometry resource (first 1 KB).
 *   3D Tiles: the tileset.json, its root volume and one content (first 1 KB).
 * The item's licence, description and credits come with the search result (items.json), so the item is not fetched.
 * At most 8 requests per host at once; 429/5xx retried with a growing pause. Public endpoints only, no token.
 *
 *   node scripts/photomesh-search/esri-catalogue/probe.mjs   → esri-catalogue/probe.jsonl (one line per service; resumable)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(fs.readFileSync(path.join(here, 'candidates.json'), 'utf8'));
const out = path.join(here, 'probe.jsonl');
// an interrupted run may leave a cut last line: it is rewritten without it
const lines = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter((l) => { try { JSON.parse(l); return true; } catch { return false; } }) : [];
if (lines.length) fs.writeFileSync(out, lines.join('\n') + '\n');
const done = new Set(lines.map((l) => JSON.parse(l).itemId));

const PER_HOST = 8, slots = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const acquire = async (host) => {
  let s = slots.get(host); if (!s) slots.set(host, s = { n: 0, q: [] });
  if (s.n >= PER_HOST) await new Promise((r) => s.q.push(r));
  s.n++;
  return () => { s.n--; const next = s.q.shift(); if (next) next(); };
};
class Fatal extends Error {}
const req = async (url, { range, json = true } = {}) => {
  for (let attempt = 0; ; attempt++) {
    const release = await acquire(new URL(url).host);
    let retry = false;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (3dtiled photomesh probe)', ...(range ? { Range: `bytes=0-${range - 1}` } : {}) }, signal: AbortSignal.timeout(40000) });
      if ((res.status === 429 || res.status >= 500) && attempt < 3) { retry = true; await res.arrayBuffer().catch(() => {}); continue; }
      if (!json) { const b = new Uint8Array(await res.arrayBuffer()); return { status: res.status, bytes: b.length }; }
      const txt = await res.text();
      let j; try { j = JSON.parse(txt); } catch { throw new Fatal(`HTTP ${res.status}, not JSON`); }
      if (j && j.error) throw new Fatal(`service error ${j.error.code ?? ''} ${j.error.message ?? ''}`.trim());
      if (!res.ok) throw new Fatal(`HTTP ${res.status}`);
      return j;
    } catch (e) {
      if (e instanceof Fatal || attempt >= 2) throw e;
      retry = true;
    } finally { release(); if (retry) await sleep(1500 * 2 ** attempt); }
  }
};

const probeI3s = async (m, o) => {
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
  return geomUrl;
};

const probe3dt = async (m, o) => {
  const T = await req(m.entryUrl);
  const bv = T.root?.boundingVolume || {};
  o.root = { box: bv.box, region: bv.region, sphere: bv.sphere, transform: !!T.root?.transform, ge: T.geometricError };
  const base = new URL(m.entryUrl);
  // the first tile with content, breadth-first, within the root document
  const q = [T.root]; let uri = null;
  while (q.length && !uri) { const t = q.shift(); if (!t) continue; uri = t.content?.uri ?? t.content?.url ?? null; q.push(...(t.children || [])); }
  if (!uri) return null;
  const u = new URL(uri, base); for (const [k, v] of base.searchParams) if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  if (/\.json(\?|$)/i.test(u.pathname)) { await req(u.href); return null; }   // an external tileset: reachable is enough
  return u.href;
};

const probe = async (m) => {
  const o = { itemId: m.id, url: m.entryUrl, format: m.format };
  try {
    const geomUrl = m.format === '3dtiles' ? await probe3dt(m, o) : await probeI3s(m, o);
    if (geomUrl) {
      const g = await req(geomUrl, { range: 1024, json: false });
      o.geometry = { status: g.status, bytes: g.bytes };
      o.ok = (g.status === 200 || g.status === 206) && g.bytes > 0;
      if (!o.ok) o.error = `geometry HTTP ${g.status}`;
    } else if (m.format === '3dtiles' && o.root) { o.ok = true; o.geometry = { note: 'external tileset only' }; }
    else { o.ok = false; o.error = 'no node with geometry in the first pages'; }
  } catch (e) { o.ok = false; o.error = String(e.message || e).slice(0, 200); }
  return o;
};

const todo = list.filter((m) => !done.has(m.id));
console.log(`probing ${todo.length} (${done.size} done)`);
const ws = fs.createWriteStream(out, { flags: 'a' });
let n = 0, ok = 0, i = 0;
// a bounded pool: one service in flight per worker, the per-host slots do the rest
await Promise.all(Array.from({ length: 24 }, async () => {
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
