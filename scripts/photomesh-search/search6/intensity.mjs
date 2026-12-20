#!/usr/bin/env node
/**
 * intensity.mjs — the point clouds the first pass dropped for having no colour, read again for what else they carry:
 * lidar intensity, a classification, or a grey RGB (intensity written as colour).
 *
 *   node intensity.mjs items --work=<dir>     drops.jsonl ("no colour", "no real colour", "grey only") → the item of
 *                                             each, as it is today → <work>/pci-candidates.json, pci-drops.jsonl
 *     [--only=left-out]                       only the layers the 2026-12-20 pass left out for being a vendor upload or
 *                                             under restricting terms (then: classify.mjs --kinds=pci --shade-groups=vendor,restricted)
 *   node intensity.mjs probe --work=<dir>     → <work>/pci-probe.jsonl (one line per layer; resumable)
 *
 * The probe reads the layer, node page 0 and, for two nodes (the middle one and the last of the page), the INTENSITY
 * attribute (LEPCC "Intensity" blob, decoded here), the CLASS_CODE attribute (one byte a point) and, when the layer has
 * one, the RGB attribute. It records the distinct values of each: classify.mjs --kinds=pci keeps a layer with a real
 * intensity (16 distinct values or more), a real classification (3 classes or more) or a grey RGB.
 * Public endpoints only, no token; 6 requests per host at most.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, here, setDir, req, readJsonl, entryUrl, restrictedOwnersOf } from './lib.mjs';
import { decodeLepccRgb } from '../../../packages/i3s-to-3dtiles/src/lepccDecode.js';

const step = process.argv[2];
const NO_COLOUR = /^no colour: no RGB attribute|^no real colour:|^grey only:/;

/** BitStuffer2 (Esri/lepcc), the plain path: a header byte (bits a value, bytes of the count), the count, packed words. */
function bitStuffed(buf, o) {
  const h = buf[o++], nb = (h >> 6) === 0 ? 4 : 3 - (h >> 6), bits = h & 31;
  if (h & 32) throw new Error('BitStuffer2 LUT mode');
  const n = nb === 1 ? buf[o] : nb === 2 ? buf.readUInt16LE(o) : buf.readUInt32LE(o); o += nb;
  const out = new Uint32Array(n);
  if (!bits) return out;
  let acc = 0n, have = 0n; const B = BigInt(bits), mask = (1n << B) - 1n;
  for (let i = 0; i < n; i++) {
    while (have < B) { acc |= BigInt(o < buf.length ? buf[o] : 0) << have; o++; have += 8n; }
    out[i] = Number(acc & mask); acc >>= B; have -= B;
  }
  return out;
}
/** A LEPCC intensity blob (I3S `lepcc-intensity`): "Intensity " + version + checksum, blob size, points, scale, bits a point. */
export function decodeLepccIntensity(buf) {
  if (buf.toString('ascii', 0, 10) !== 'Intensity ') throw new Error('not a LEPCC intensity blob');
  const n = buf.readUInt32LE(24), scale = buf.readUInt16LE(28), bpp = buf[30];
  let v;
  if (bpp === 16) { v = new Uint32Array(n); for (let i = 0; i < n; i++) v[i] = buf.readUInt16LE(32 + 2 * i); }
  else if (bpp === 8) v = Uint32Array.from(buf.subarray(32, 32 + n));
  else v = bitStuffed(buf, 32);
  if (v.length !== n) throw new Error(`intensity: ${v.length} values for ${n} points`);
  if (scale > 1) for (let i = 0; i < n; i++) v[i] *= scale;
  return v;
}
const stats = (v) => {
  const seen = new Set(); let min = Infinity, max = -Infinity;
  const stepN = Math.max(1, Math.floor(v.length / 20000));
  for (let i = 0; i < v.length; i += stepN) { seen.add(v[i]); if (v[i] < min) min = v[i]; if (v[i] > max) max = v[i]; }
  return { distinct: seen.size, min, max };
};

if (step === 'items') {
  const drops = readJsonl(path.join(here, 'drops.jsonl')).filter((d) => d.kind === 'pc' && NO_COLOUR.test(d.reason) && (args.only !== 'left-out' || /left out of the intensity set/.test(d.reason)));
  const out = path.join(work, 'pci-items.jsonl');
  const done = new Set(readJsonl(out).map((r) => r.id));
  const q = drops.filter((d) => !done.has(d.itemId));
  let i = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (q.length) {
      const d = q.shift();
      let r;
      const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      try {
        const it = await req(`https://www.arcgis.com/sharing/rest/content/items/${d.itemId}?f=json`);
        r = { id: it.id, title: it.title, owner: it.owner, url: it.url || d.url, type: it.type, typeKeywords: it.typeKeywords, access: it.access, licenseInfo: strip(it.licenseInfo),
          accessInformation: strip(it.accessInformation).slice(0, 200), description: strip(it.description).slice(0, 600), snippet: strip(it.snippet).slice(0, 300), tags: it.tags, extent: it.extent?.length === 2 ? [...it.extent[0], ...it.extent[1]] : null,
          modified: it.modified, created: it.created, firstDrop: d.reason };
      } catch (e) { r = { id: d.itemId, title: d.title, owner: d.owner, url: d.url, gone: String(e.message), firstDrop: d.reason }; }
      fs.appendFileSync(out, JSON.stringify(r) + '\n');
      if (++i % 250 === 0) console.error(`  items ${i}`);
    }
  }));
  const all = readJsonl(out), dr = [];
  const cands = [];
  for (const it of all) {
    if (it.gone || it.access !== 'public') { dr.push({ stage: 'intensity', kind: 'pci', title: it.title, owner: it.owner, itemId: it.id, url: it.url, reason: `item no longer public: ${it.gone || it.access}` }); continue; }
    const e = it.extent;
    if (e && (Math.abs(e[2] - e[0]) > 8 || Math.abs(e[3] - e[1]) > 8)) it.extent = null;     // the default world extent: the layer's bounds place it
    cands.push({ ...it, entryUrl: entryUrl(it.url), format: 'i3s' });
  }
  fs.writeFileSync(path.join(work, 'pci-candidates.json'), JSON.stringify(cands).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  // owners whose terms restrict use: among these items, and the owners restricted-meshes already holds
  const held = JSON.parse(fs.readFileSync(path.join(setDir, 'restricted-meshes.json'), 'utf8')).entries.map((e) => /^ArcGIS Online: (.+)$/.exec(e.provider || '')?.[1]).filter(Boolean);
  fs.writeFileSync(path.join(work, 'pci-restricted-owners.json'), JSON.stringify([...new Set([...restrictedOwnersOf(all.filter((m) => !m.gone)), ...held])].sort(), null, 1) + '\n');
  fs.writeFileSync(path.join(work, 'pci-drops.jsonl'), dr.map((d) => JSON.stringify(d)).join('\n') + (dr.length ? '\n' : ''));
  console.log(`no-colour drops ${drops.length}, items read ${all.length}, candidates ${cands.length}, no longer public ${dr.length}`);
} else if (step === 'probe') {
  const list = JSON.parse(fs.readFileSync(path.join(work, 'pci-candidates.json'), 'utf8'));
  const out = path.join(work, 'pci-probe.jsonl');
  const done = new Set(readJsonl(out).map((l) => l.itemId));
  const todo = list.filter((m) => !done.has(m.id)).slice(0, args.limit ? Number(args.limit) : undefined);
  const probe = async (m, o) => {
    const S = await req(`${m.entryUrl}?f=json`);
    const layers = S.layers || [];
    const pick = layers.find((l) => /pointcloud/i.test(l.layerType)) || layers[0];
    if (!pick) throw new Error('no layer');
    const lu = `${m.entryUrl}/layers/${pick.id ?? 0}`;
    o.layerUrl = lu;
    const L = await req(`${lu}?f=json`);
    const sr = L.spatialReference || {}, fe = L.fullExtent, info = L.attributeStorageInfo || [];
    const attr = (re) => info.find((a) => re.test(a.name || ''));
    const A = { intensity: attr(/^intensity$/i), cls: attr(/^class_?code$|^classification$/i), rgb: info.find((a) => /^rgb$/i.test(a.name) || /rgb/i.test(a.encoding || '')) };
    o.layer = { name: L.name, layerType: L.layerType, wkid: sr.latestWkid || sr.wkid, vcs: sr.latestVcsWkid || sr.vcsWkid,
      extent: fe ? [fe.xmin, fe.ymin, fe.xmax, fe.ymax, fe.spatialReference?.latestWkid ?? fe.spatialReference?.wkid] : L.store?.extent ?? null,
      attributes: info.map((a) => a.name), renderer: L.drawingInfo?.renderer?.field ?? null, copyright: String(L.copyrightText ?? '').slice(0, 200) };
    if (!/pointcloud/i.test(L.layerType || '')) { o.ok = false; o.error = `not a point cloud layer: ${L.layerType}`; return; }
    const p = await req(`${lu}/nodepages/0?f=json`);
    const nodes = p.nodes || [], pts = (n) => n.vertexCount ?? n.pointCount ?? 0;
    o.root = { obb: nodes[0]?.obb, nodesInPage0: nodes.length, pointsInPage0: nodes.reduce((s, n) => s + pts(n), 0) };
    if (!A.intensity && !A.cls && !A.rgb) { o.ok = false; o.error = 'no intensity, classification or RGB attribute'; return; }
    const full = nodes.filter((n) => pts(n) >= 200);
    const picks = [...new Set([full[Math.floor(full.length / 2)], full[full.length - 1]].filter(Boolean))];
    if (!picks.length) { o.ok = false; o.error = 'no node with 200 points in page 0'; return; }
    const read = async (n, a) => { const r = await req(`${lu}/nodes/${n.resourceId ?? n.index}/attributes/${a.key}`, { json: false }); if (r.status !== 200) throw new Error(`HTTP ${r.status}`); return r.body; };
    const I = new Set(), C = new Set(); let imin = Infinity, imax = -Infinity, grey = 0, rgbDistinct = 0;
    o.errors = [];
    for (const n of picks) {
      if (A.intensity) try { const v = decodeLepccIntensity(await read(n, A.intensity)); const s = stats(v); for (let i = 0; i < v.length; i += Math.max(1, Math.floor(v.length / 5000))) I.add(v[i]); imin = Math.min(imin, s.min); imax = Math.max(imax, s.max); } catch (e) { o.errors.push(`intensity: ${String(e.message).slice(0, 60)}`); }
      if (A.cls) try { const b = await read(n, A.cls); for (let i = 0; i < b.length; i++) C.add(b[i]); } catch (e) { o.errors.push(`class: ${String(e.message).slice(0, 60)}`); }
      if (A.rgb) try { const b = await read(n, A.rgb); const px = /lepcc/i.test(A.rgb.encoding || 'lepcc-rgb') ? decodeLepccRgb(b).colors : b; const st = /lepcc/i.test(A.rgb.encoding || 'lepcc-rgb') ? 4 : 3;
        const seen = new Set(); for (let i = 0; i + 2 < px.length; i += st * Math.max(1, Math.floor(px.length / st / 20000))) seen.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
        rgbDistinct = Math.max(rgbDistinct, seen.size); grey = 1; } catch (e) { o.errors.push(`rgb: ${String(e.message).slice(0, 60)}`); }
    }
    if (!o.errors.length) delete o.errors;
    o.intensity = A.intensity ? { distinct: I.size, min: Number.isFinite(imin) ? imin : null, max: Number.isFinite(imax) ? imax : null } : null;
    o.classes = A.cls ? [...C].sort((a, b) => a - b) : null;
    o.rgbDistinct = A.rgb && grey ? rgbDistinct : null;
    o.ok = true;
  };
  let i = 0;
  const q = [...todo];
  await Promise.all(Array.from({ length: Number(args.threads ?? 16) }, async () => {
    while (q.length) {
      const m = q.shift(), o = { itemId: m.id, url: m.entryUrl };
      try { await probe(m, o); } catch (e) { o.ok = false; o.error = String(e.message).slice(0, 160); }
      fs.appendFileSync(out, JSON.stringify(o) + '\n');
      if (++i % 200 === 0) console.error(`  probed ${i}/${todo.length}`);
    }
  }));
  const P = readJsonl(out), by = {};
  for (const p of P) { const k = !p.ok ? `failed: ${String(p.error).replace(/\d+/g, '#').slice(0, 50)}` : `${(p.intensity?.distinct ?? 0) >= 16 ? 'intensity ' : ''}${(p.classes?.length ?? 0) >= 3 ? 'classes ' : ''}${(p.rgbDistinct ?? 0) >= 32 ? 'grey-rgb' : ''}`.trim() || 'nothing usable'; by[k] = (by[k] || 0) + 1; }
  console.log(`probed ${P.length}`, by);
} else { console.error('usage: intensity.mjs items|probe --work=<dir>'); process.exit(2); }
