#!/usr/bin/env node
/**
 * classify.mjs — turn the probed ArcGIS Online candidates of every kind into staged aggregate entries, or drop them
 * with a reason.
 *
 *   node classify.mjs --work=<dir> [--kinds=pc,3dt,mesh] [--shade-groups=public,vendor,restricted]
 *     ← <work>/{pc,3dt,mesh}-candidates.json, -probe.jsonl, -drops.jsonl (stage "dedupe")
 *     → <work>/staged.json   (a manifest the bake reads: one entry per kept service, provisional names)
 *     → <work>/groups.json   ({ url: { group, kind, … } }: public | vendor | restricted, and pc | splat | mesh)
 *     → <work>/drops.jsonl   (every drop so far: stage "dedupe" and "filter")
 *
 * Owners as in esri-catalogue/classify.mjs: public (agencies, cities, universities, NGOs, personal accounts that state
 * nothing else), vendor (vendors, survey and drone firms, consultancies, Esri staff), restricted (the item's licence
 * says internal use only, confidential, all rights reserved …).
 * Kept per kind:
 *   pc     a point cloud whose RGB attribute holds real colour in the two nodes read: 32 distinct colours or more, and
 *          2 % of the points or more that are not grey (one colour, class colours and intensity-in-RGB are dropped);
 *   splat  a 3D Tiles service whose leaf uses the Gaussian-splat glTF extensions;
 *   mesh   a textured integrated mesh (I3S, or a 3D Tiles service tagged IntegratedMesh).
 *   pci    (--kinds=pci, after intensity.mjs) a point cloud without colour that carries a lidar intensity that varies (16
 *          distinct values or more in the two nodes read), a classification (2 classes or more) or a grey RGB (intensity
 *          written as colour): what it can be shaded by goes on the entry as `pointAttributes`. Public ones only by
 *          default; --shade-groups=vendor,restricted keeps the vendor uploads (→ vendor-scans) and those under
 *          restricting terms (→ restricted-meshes) instead, the second run of 2026-12-20.
 * Dropped, all kinds: failed probes, test uploads, generic names without a description, models that are not captures
 * (generated planning scenes);
 * a series (one owner, one title pattern once digits are masked, more than 12 members): when its members sit on one
 * spot it is one dataset republished, and the newest is kept; when they are spread it is a grid of tiles or the
 * segments of a route, parts of one survey, and none is kept; spatial twins (same centre within ~300 m and the same
 * root size within 3 %): public first, then the newest.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, readJsonl, groupOf, RESTRICTED_LICENCE, TEST_NAME, CAMEL_TEST, GENERIC_NAME, clean, yearOf } from './lib.mjs';

const PC_WORD = /point ?cloud|pointcloud|lidar|\blas\b|\blasd\b|nuage|punkt|puntenwolk|nube|nuvem|点群|laser|scan/i;
const MIN_DISTINCT = 32, MIN_COLOURED = 0.02, SERIES = 12, MIN_INTENSITIES = 16, MIN_CLASSES = 2;
const KINDS = typeof args.kinds === 'string' ? args.kinds.split(',') : ['pc', '3dt', 'mesh'];
const SHADE_GROUPS = new Set(typeof args['shade-groups'] === 'string' ? args['shade-groups'].split(',') : ['public']);
const KEEP_TEST = new Set(['FEMA_HQ_IDM']);
// 3D Tiles services tagged IntegratedMesh that hold generated planning scenes (terrain and buildings "after development"), not captures
const DROP_OWNER = { ovesenbot: 'generated planning model, not a reality capture', kjetil_kursleder: 'generated planning model, not a reality capture' };
const drops = [], cands = [];
const centreOf = (m) => (m.extent ? [(m.extent[0] + m.extent[2]) / 2, (m.extent[1] + m.extent[3]) / 2] : null);
const obbKm2 = (obb) => { if (!obb?.halfSize) return null; const h = [...obb.halfSize].sort((a, b) => b - a); return 4 * h[0] * h[1] / 1e6; };
const boxKm2 = (r) => {
  if (r?.box) { const h = [Math.hypot(r.box[3], r.box[4], r.box[5]), Math.hypot(r.box[6], r.box[7], r.box[8]), Math.hypot(r.box[9], r.box[10], r.box[11])].sort((x, y) => y - x); return 4 * h[0] * h[1] / 1e6; }
  if (r?.region) { const [w, s, e, n] = r.region; return (e - w) * 6371 * Math.cos((s + n) / 2) * (n - s) * 6371; }
  if (r?.sphere) return 2 * r.sphere[3] ** 2 / 1e6;
  return null;
};

// owners with an item whose terms restrict use, over the three kinds together and every item crawled (dedupe.mjs lists them)
const restricted = new Set(KINDS.flatMap((kind) => {
  const f = path.join(work, `${kind}-restricted-owners.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
}));
for (const kind of KINDS) {
  const cf = path.join(work, `${kind}-candidates.json`);
  if (!fs.existsSync(cf)) continue;
  const list = JSON.parse(fs.readFileSync(cf, 'utf8'));
  const probes = new Map(readJsonl(path.join(work, `${kind}-probe.jsonl`)).map((p) => [p.itemId, p]));
  drops.push(...readJsonl(path.join(work, `${kind}-drops.jsonl`)));
  const drop = (m, reason) => drops.push({ stage: 'filter', kind, title: m.title, owner: m.owner, itemId: m.id, url: m.entryUrl, reason });
  for (const m of list) {
    if (DROP_OWNER[m.owner]) { drop(m, DROP_OWNER[m.owner]); continue; }
    if (/\bFOUO\b|for official use only/i.test(m.licenseInfo || '')) { drop(m, 'marked for official use only (FOUO)'); continue; }
    const p = probes.get(m.id);
    if (!p) { drop(m, 'not probed'); continue; }
    const title = m.title || p.layer?.name || '';
    const desc = `${m.snippet || ''} ${m.description || ''}`.trim();
    let type, km2, url = m.entryUrl, shade;
    if (kind === 'pci') {
      if (!p.ok) { drop(m, /no intensity/.test(p.error) ? 'no colour, and no intensity or classification attribute' : `probe failed: ${p.error}`); continue; }
      shade = [(p.intensity?.distinct ?? 0) >= MIN_INTENSITIES && 'intensity', (p.classes?.length ?? 0) >= MIN_CLASSES && 'classification', (p.rgbDistinct ?? 0) >= MIN_DISTINCT && 'grey'].filter(Boolean);
      if (!shade.length) { drop(m, `no colour, and nothing to shade by: ${p.intensity ? `${p.intensity.distinct} distinct intensit${p.intensity.distinct === 1 ? 'y' : 'ies'}` : 'no intensity'}, ${p.classes ? `${p.classes.length} class${p.classes.length === 1 ? '' : 'es'}` : 'no classification'} in the nodes read`); continue; }
      type = 'pc'; km2 = obbKm2(p.root?.obb); url = p.layerUrl;
    } else
    if (kind === 'pc') {
      if (!p.ok) { drop(m, /no RGB attribute/.test(p.error) ? 'no colour: no RGB attribute' : `probe failed: ${p.error}`); continue; }
      if (p.distinct < MIN_DISTINCT) { drop(m, `no real colour: ${p.distinct} distinct colour${p.distinct === 1 ? '' : 's'} in the nodes read`); continue; }
      if (p.colouredShare < MIN_COLOURED) { drop(m, `grey only: ${(100 * p.colouredShare).toFixed(1)} % of the points read are not grey`); continue; }
      type = 'pc'; km2 = obbKm2(p.root?.obb); url = p.layerUrl;
    } else if (kind === '3dt' || m.format === '3dtiles') {
      if (!p.ok) { drop(m, `probe failed: ${p.error}`); continue; }
      if (p.type === 'splat') type = 'splat';
      else if (p.type === 'pointcloud') type = 'pc';
      else if (m.typeKeywords?.includes('IntegratedMesh')) type = 'mesh';
      else { drop(m, 'a 3D Tiles service of 3D objects or voxels, not a reality capture'); continue; }
      km2 = boxKm2(p.root);
    } else {
      if (!p.ok) { drop(m, `probe failed: ${p.error}`); continue; }
      if (!/integratedmesh/i.test(p.layer?.layerType || '')) { drop(m, `not a mesh layer: ${p.layer?.layerType}`); continue; }
      km2 = obbKm2(p.root?.obb) ?? (p.root?.mbs && (p.root.mbs[3] > 1000 || p.layer?.wkid !== 4326) ? 2 * p.root.mbs[3] ** 2 / 1e6 : null);
      if (!p.layer.textured && !p.root?.textureNode && (km2 ?? 0) < 5) { drop(m, 'untextured and small'); continue; }
      type = 'mesh';
    }
    if ((TEST_NAME.test(title) || CAMEL_TEST.test(title)) && !KEEP_TEST.has(m.owner)) { drop(m, 'test upload (name says test/copy/sample/prueba)'); continue; }
    if (GENERIC_NAME.test(clean(title).replace(/ wsl\d+$/i, '')) && desc.length < 20) { drop(m, 'generic name, no description: personal upload'); continue; }
    if (km2 != null && km2 < 0.00002) { drop(m, `tiny: ${(km2 * 1e6).toFixed(0)} m² (an object, not a site)`); continue; }
    // an item extent at 0°, 0° is an extent nobody filled in: the layer's own bounds decide at the bake (place.mjs)
    let c = centreOf(m);
    if (c && Math.abs(c[1]) < 0.1 && Math.abs(c[0]) < 0.1) c = null;
    let group = groupOf(m, restricted);
    // a layer the first intensity pass left out keeps the group it was given then (the owner lists were wider: every item crawled)
    const was = /and (restricted terms|a vendor upload): left out of the intensity set/.exec(m.firstDrop || '')?.[1];
    if (was && group === 'public') group = was === 'restricted terms' ? 'restricted' : 'vendor';
    // without colour: the groups asked for (--shade-groups; the public ones by default, into esri-pointclouds-intensity)
    if (shade && !SHADE_GROUPS.has(group)) { drop(m, group === 'public' ? `no colour (${shade.join(', ')} only), public: in esri-pointclouds-intensity or dropped by its pass` : `no colour (${shade.join(', ')} only) and ${group === 'vendor' ? 'a vendor upload' : 'restricted terms'}: left out of the intensity set`); continue; }
    cands.push({ m, p, title, km2, c, type, url, kind, shade, group });
  }
}
const dropC = (x, reason) => drops.push({ stage: 'filter', kind: x.kind, title: x.m.title, owner: x.m.owner, itemId: x.m.id, url: x.m.entryUrl, reason });

// ── series: one owner, one title pattern ────────────────────────────────────────────────────────────────────
const seriesKey = (x) => `${x.type}|${x.m.owner}|${clean(x.title).replace(/ ?wsl ?\d+$/i, '').replace(/\d+/g, '#').toLowerCase()}`;
const series = new Map();
for (const x of cands) { const k = seriesKey(x); if (!series.has(k)) series.set(k, []); series.get(k).push(x); }
const gone = new Set();
let sameSpot = 0, grids = 0;
for (const [k, l] of series) {
  if (l.length <= SERIES) continue;
  const cs = l.map((x) => x.c).filter(Boolean);
  const span = cs.length < l.length / 2 ? null : Math.max(Math.max(...cs.map((c) => c[0])) - Math.min(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[1])) - Math.min(...cs.map((c) => c[1])));
  const pattern = k.split('|').slice(2).join('|');
  if (span != null && span < 0.005) {          // one spot (~500 m): versions of one dataset, the newest kept
    const newest = l.reduce((a, x) => ((x.m.modified || 0) > (a.m.modified || 0) ? x : a), l[0]);
    for (const x of l) if (x !== newest) { gone.add(x); dropC(x, `one of ${l.length} versions of "${pattern}" on one spot (the newest kept)`); }
    sameSpot++;
  } else {
    for (const x of l) { gone.add(x); dropC(x, `one of ${l.length} parts of a series "${pattern}" by one owner (tiles of a grid or segments of a route, not one dataset each)`); }
    grids++;
  }
}
const left = cands.filter((x) => !gone.has(x));

// ── spatial twins, per type: same centre (~300 m) and the same root size (within 3 %) ───────────────────────
const rank = (x) => [x.group === 'public' ? 0 : 1, -(x.m.modified || 0)];
left.sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1]; });
const kept = [], grid = new Map();
const cell = (x) => `${x.type}|${Math.round(x.c[0] / 0.01)},${Math.round(x.c[1] / 0.01)}`;
for (const x of left) {
  let twin = null;
  if (x.c && x.km2) {
    const [gx, gy] = [Math.round(x.c[0] / 0.01), Math.round(x.c[1] / 0.01)];
    for (let dx = -1; dx <= 1 && !twin; dx++) for (let dy = -1; dy <= 1 && !twin; dy++) {
      for (const k of grid.get(`${x.type}|${gx + dx},${gy + dy}`) || []) {
        if (Math.hypot((k.c[0] - x.c[0]) * Math.cos(x.c[1] * Math.PI / 180), k.c[1] - x.c[1]) < 0.003
          && Math.abs(k.km2 - x.km2) / Math.max(k.km2, x.km2) < 0.03) { twin = k; break; }
      }
    }
  }
  if (twin) { dropC(x, `twin of "${twin.title}" (${twin.m.owner}): same place, same extent`); continue; }
  kept.push(x);
  if (x.c && x.km2) { const k = cell(x); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(x); }
}

// ── entries (bounds an earlier bake of staged.json gave are kept, by url: a second run bakes only what is new) ──
const stagedFile = path.join(work, 'staged.json');
const baked = new Map(fs.existsSync(stagedFile) ? JSON.parse(fs.readFileSync(stagedFile, 'utf8')).entries.filter((e) => e.bounds).map((e) => [e.url, e.bounds]) : []);
const entries = [], groups = {};
for (const { m, title, group, type, url, km2, c, shade } of kept) {
  let lic = (m.licenseInfo || '').trim();
  if (lic.length > 200) lic = lic.slice(0, 197).replace(/\s+\S*$/, '') + ' …';
  lic = lic || 'not stated';
  if (group === 'restricted' && lic === 'not stated') lic = 'not stated on the item; other items of the same owner state terms that restrict use';
  else if (group === 'restricted' && restricted.has(m.owner) && !RESTRICTED_LICENCE.test(m.licenseInfo || '')) lic = `${lic}; other items of the same owner state terms that restrict use`;
  if (group === 'vendor') lic = `${lic}; vendor demo, not declared open data`;
  const access = (m.accessInformation || '').trim();
  const base = clean(title).replace(/ ?wsl ?\d+$/i, '');
  // the type, when the title does not say it
  const e = { format: m.format, name: base + (type === 'splat' && !/splat|gaussian|3dgs|\bgs\b/i.test(base) ? ', Gaussian splats' : type === 'pc' && !PC_WORD.test(base) ? ', point cloud' : '') };
  const y = yearOf(title); if (y) e.date = y;
  Object.assign(e, { licence: lic, provider: `ArcGIS Online: ${m.owner}`,
    attribution: access && access.length < 120 && !/^generated with|^this layer|^created with/i.test(access) ? `© ${access.replace(/^(©|\(c\)|copyright)\s*/i, '')}` : `© ${m.owner}`,
    url });
  if (baked.has(url)) e.bounds = baked.get(url);
  entries.push(e);
  if (shade) e.pointAttributes = shade;
  groups[url] = { group, type, itemId: m.id, owner: m.owner, centre: c, km2Root: km2, ...(shade ? { shade } : {}) };
}
fs.writeFileSync(path.join(work, 'staged.json'), `{\n  "label": "ArcGIS Online point clouds, splats and new meshes, staged for the bake",\n  "entries": [\n${entries.map((e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]\n}\n`);
fs.writeFileSync(path.join(work, 'groups.json'), JSON.stringify(groups).replace(/\},"/g, '},\n"') + '\n');
fs.writeFileSync(path.join(work, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
const by = {}; for (const d of drops.filter((d) => d.stage === 'filter')) { const r = `${d.kind}: ${d.reason.replace(/ of ".*| \(.*|:.*|\d+ (distinct|versions|parts).*/, '')}`; by[r] = (by[r] || 0) + 1; }
const g = {}; for (const v of Object.values(groups)) g[`${v.type} ${v.group}`] = (g[`${v.type} ${v.group}`] || 0) + 1;
console.log(`kept ${entries.length} (${entries.filter((e) => e.bounds).length} with bounds from an earlier bake)`, g, `\nseries: ${sameSpot} republished on one spot, ${grids} grids or routes\nfiltered ${drops.filter((d) => d.stage === 'filter').length}`, by);
