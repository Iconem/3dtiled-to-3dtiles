#!/usr/bin/env node
/**
 * probe.mjs — read each deduped candidate: its layer (?f=json), its root node (node page 0, or the legacy
 * nodes/root), one geometry resource, and its ArcGIS Online item (sharing REST: title, snippet, licenseInfo,
 * accessInformation, tags). At most 4 requests per host at once. Public endpoints only, no token.
 *
 *   node scripts/photomesh-search/esri-only/probe.mjs   → esri-only/probe.jsonl (one line per layer; resumable)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(fs.readFileSync(path.join(here, 'deduped.json'), 'utf8'));
const out = path.join(here, 'probe.jsonl');
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).itemId) : []);

const PER_HOST = 4, slots = new Map();
const acquire = async (host) => {
  let s = slots.get(host); if (!s) slots.set(host, s = { n: 0, q: [] });
  if (s.n >= PER_HOST) await new Promise((r) => s.q.push(r));
  s.n++;
  return () => { s.n--; const next = s.q.shift(); if (next) next(); };
};
const req = async (url, { range, json = true } = {}) => {
  const release = await acquire(new URL(url).host);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (3dtiled photomesh probe)', ...(range ? { Range: `bytes=0-${range - 1}` } : {}) }, signal: AbortSignal.timeout(40000) });
    if (!json) { const b = new Uint8Array(await res.arrayBuffer()); return { status: res.status, bytes: b.length }; }
    const txt = await res.text();
    let j; try { j = JSON.parse(txt); } catch { throw new Error(`HTTP ${res.status}, not JSON`); }
    if (j && j.error) throw new Error(`service error ${j.error.code ?? ''} ${j.error.message ?? ''}`.trim());
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return j;
  } finally { release(); }
};

const probe = async (m) => {
  const o = { itemId: m.itemId, layerUrl: m.layerUrl };
  // the item first: it answers even where the service is gone
  try {
    const it = await req(`https://www.arcgis.com/sharing/rest/content/items/${m.itemId}?f=json`);
    o.item = { title: it.title, snippet: it.snippet, description: (it.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600),
      licenseInfo: (it.licenseInfo || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400), accessInformation: it.accessInformation,
      tags: it.tags, owner: it.owner, orgId: it.orgId, created: it.created, modified: it.modified, typeKeywords: it.typeKeywords, numViews: it.numViews };
  } catch (e) { o.itemError = String(e.message || e); }
  try {
    const L = await req(`${m.layerUrl}?f=json`);
    const sr = L.spatialReference || {};
    o.layer = { name: L.name, layerType: L.layerType, version: L.store?.version || L.version, wkid: sr.latestWkid || sr.wkid, vcs: sr.vcsWkid,
      nodePages: !!L.nodePages, textured: !!(L.textureSetDefinitions?.length || L.store?.textureEncoding?.length),
      fullExtent: L.fullExtent ? [L.fullExtent.xmin, L.fullExtent.ymin, L.fullExtent.zmin, L.fullExtent.xmax, L.fullExtent.ymax, L.fullExtent.zmax, L.fullExtent.spatialReference?.wkid] : null,
      copyright: L.copyrightText, description: L.description };
    // root node and one geometry
    let geomUrl;
    if (L.nodePages) {
      const p = await req(`${m.layerUrl}/nodepages/0`);
      const n0 = p.nodes?.[0];
      o.root = { obb: n0?.obb, mbs: n0?.mbs, nodesInPage0: p.nodes?.length };
      let withMesh = p.nodes?.find((n) => n.mesh?.geometry);
      // a deep tree: the first pages hold only inner nodes
      for (let pi = 1; !withMesh && pi <= 8; pi++) {
        const q = await req(`${m.layerUrl}/nodepages/${pi}`).catch(() => null);
        if (!q?.nodes?.length) break;
        withMesh = q.nodes.find((n) => n.mesh?.geometry);
      }
      if (withMesh) {
        const defs = L.geometryDefinitions?.[withMesh.mesh.geometry.definition ?? 0]?.geometryBuffers || [];
        const bi = defs.findIndex((b) => b.compressedAttributes); // the Draco buffer where there is one
        geomUrl = `${m.layerUrl}/nodes/${withMesh.mesh.geometry.resource}/geometries/${bi >= 0 ? bi : 0}`;
      }
      const tex = p.nodes?.find((n) => n.mesh?.material?.resource != null);
      o.root.textureNode = !!tex;
    } else {
      const r = await req(`${m.layerUrl}/nodes/root`);
      o.root = { mbs: r.mbs, obb: r.obb, legacy: true };
      const child = r.children?.[0]?.id ?? (r.geometryData ? 'root' : null);
      if (child != null) geomUrl = `${m.layerUrl}/nodes/${child}/geometries/0`;
    }
    if (geomUrl) {
      const g = await req(geomUrl, { range: 1024, json: false });
      o.geometry = { status: g.status, bytes: g.bytes };
    } else o.geometry = { status: 0, bytes: 0, note: 'no node with geometry in the first pages' };
    o.ok = !!o.geometry && (o.geometry.status === 200 || o.geometry.status === 206) && o.geometry.bytes > 0;
    if (!o.ok) o.error = `geometry ${o.geometry.status}`;
  } catch (e) { o.ok = false; o.error = String(e.message || e); }
  return o;
};

// Lithuania: 408 weekly republishes of the same two clips by Esri's scenelayerpublisher account; probe the newest of each pattern only
const groups = new Map();
const todo = list.filter((m) => {
  if (m.owner !== 'scenelayerpublisher') return true;
  const k = `${m.centre}|${m.name.replace(/\d+/g, '#')}`;
  if (groups.has(k)) return false;
  groups.set(k, m); return true;
}).filter((m) => !done.has(m.itemId));
console.log(`probing ${todo.length} (${done.size} done)`);
const ws = fs.createWriteStream(out, { flags: 'a' });
let n = 0;
await Promise.all(todo.map(async (m) => {
  const o = await probe(m);
  ws.write(JSON.stringify(o) + '\n');
  if (++n % 50 === 0) console.log(n);
}));
ws.end();
