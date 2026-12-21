#!/usr/bin/env node
/**
 * gsd.mjs — the ground sample distance (meshes, splats) or the point density (point clouds) a dataset's own ArcGIS
 * Online item states, written on its set entry as `gsdCm` (cm) or `density` (points per m²).
 *
 *   node gsd.mjs crawl --work=<dir>            every public item of the three catalogues (integrated meshes, point-cloud
 *                                              scene layers, 3D Tiles services), by the search API, no key: about 250
 *                                              requests. Keeps the items whose title, snippet, description or tags
 *                                              state a figure → <work>/gsd-items.json
 *   node gsd.mjs apply --work=<dir> [--dry-run]  match items to set entries by service, write the field on the entry's
 *                                              line (nothing else on the line changes) → <work>/gsd-applied.json
 *
 * Only a figure the item states is kept, with the words around it (`gsd-applied.json`), never one worked out from the
 * data. A GSD needs its own word next to the number ("GSD 2.5 cm", "5 cm resolution", "Bodenauflösung 10 cm",
 * "地上解像度 3cm"): an accuracy, a tile size or a contour interval is not one. Kept between 0.1 and 100 cm. A density needs
 * points per square metre ("12 pts/m²", "8 ppsm", "30 points per square meter"; pulses and returns are not points), kept
 * between 0.1 and 100,000. An item that states two different figures of one kind is left alone. An entry that already has the field is
 * left alone. A mesh or a splat tileset gets `gsdCm`, a point cloud `density`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [mode, ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.map((a) => { const i = a.indexOf('='); return [a.slice(2, i < 0 ? undefined : i), i < 0 ? true : a.slice(i + 1)]; }));
const here = path.dirname(fileURLToPath(import.meta.url));
const SETS = path.resolve(here, '../../../packages/tile-server/aggregate-sets');
if (!/^(crawl|apply)$/.test(mode ?? '') || !args.work) { console.error('usage: gsd.mjs crawl|apply --work=<dir> [--dry-run]'); process.exit(2); }
const work = path.resolve(args.work);
fs.mkdirSync(work, { recursive: true });

const NUM = '(\\d+(?:[.,]\\d+)?)';
const GSD_WORD = '(?:GSD|ground[\\s-]+sampl(?:e|ing)[\\s-]+distance|ground[\\s-]+resolution|Bodenaufl(?:ö|oe)sung|r(?:é|e)solution\\s+au\\s+sol|resoluci(?:ó|o)n\\s+espacial|pixel\\s+size|地上解像度|地上画素寸法|地面分辨率|地面解析度)';
const GSD_RES = [
  new RegExp(`${GSD_WORD}[^\\d.;]{0,25}?${NUM}\\s?(mm|cm|m)(?![a-z²2/])`, 'gi'),
  new RegExp(`${NUM}\\s?(mm|cm)\\s+(?:${GSD_WORD}|(?:ground\\s+|spatial\\s+|image\\s+|imagery\\s+|texture\\s+)?resolution|pixels?\\b|imagery\\b)`, 'gi'),
];
const AREA = '(?:m2|m²|m\\^2|sq\\.?\\s?m(?:et(?:er|re)s?)?\\b|square\\s+met(?:er|re)s?|kvm|qm)';
const DENSITY_RES = [
  new RegExp(`${NUM}\\s?(?:pts?|points?|pkt|punkte|punkter|punten|puntos|点)\\s?(?:\\/|per|pro|par)\\s?${AREA}`, 'gi'),
  new RegExp(`${NUM}\\s?(?:ppsm|ppm2|ppm²)(?![a-z])`, 'gi'),
];
const toNum = (s) => Number(String(s).replace(',', '.'));
function figures(text) {
  const gsd = new Map(), density = new Map();
  for (const re of GSD_RES) for (const m of text.matchAll(re)) {
    const cm = toNum(m[1]) * ({ mm: 0.1, cm: 1, m: 100 })[m[2].toLowerCase()];
    if (cm >= 0.1 && cm <= 100) gsd.set(Math.round(cm * 100) / 100, m[0]);
  }
  for (const re of DENSITY_RES) for (const m of text.matchAll(re)) {
    const d = toNum(m[1]);
    if (d >= 0.1 && d <= 100000) density.set(d, m[0]);
  }
  return { gsd, density };
}
/** host-free key of a hosted service: org id + service name, lower case */
const svcKey = (u) => { const m = String(u ?? '').match(/\/([A-Za-z0-9]{12,})\/arcgis\/rest\/services\/([^/]+)\/(?:SceneServer|3DTilesServer)/i); return m ? `${m[1]}/${decodeURIComponent(m[2])}`.toLowerCase() : null; };
const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&sup2;/g, '²').replace(/\s+/g, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (mode === 'crawl') {
  const SEARCH = 'https://www.arcgis.com/sharing/rest/search';
  const QUERIES = ['typekeywords:"IntegratedMesh"', 'type:"Scene Service" AND typekeywords:"PointCloud"', 'type:"3DTiles Service"'];
  let requests = 0;
  const get = async (url) => {
    for (let attempt = 0; ; attempt++) {
      try {
        requests++;
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (3dtiled catalogue crawl)' }, signal: AbortSignal.timeout(60000) });
        if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        if (j.error) throw new Error(`search error ${j.error.code}`);
        return j;
      } catch (e) { if (attempt >= 6) throw e; await sleep(2000 * 2 ** attempt); }
    }
  };
  const out = [];
  let listed = 0;
  for (const q of QUERIES) {
    const url = (from, to, start, num) => `${SEARCH}?f=json&num=${num}&start=${start}&sortField=modified&sortOrder=desc&q=${encodeURIComponent(`${q} AND modified:[${from} TO ${to}]`)}`;
    const year = new Date().getUTCFullYear();
    const todo = [[0, Date.UTC(2012, 0, 1) - 1]];
    for (let y = 2012; y <= year; y++) todo.push([Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1) - 1]);
    while (todo.length) {
      const [from, to] = todo.shift();
      const { total } = await get(url(from, to, 1, 1));
      if (total > 9900 && to - from > 86400000) { const mid = Math.floor((from + to) / 2); todo.unshift([from, mid], [mid + 1, to]); continue; }
      for (let start = 1; start <= total; start += 100) {
        const j = await get(url(from, to, start, 100));
        for (const it of j.results ?? []) {
          listed++;
          const key = svcKey(it.url);
          if (!key) continue;
          const text = [it.title, strip(it.snippet), strip(it.description), (it.tags ?? []).join(', ')].join(' · ');
          const f = figures(text);
          if (f.gsd.size || f.density.size) out.push({ id: it.id, key, title: it.title, owner: it.owner, modified: it.modified, gsd: [...f.gsd], density: [...f.density] });
        }
        await sleep(250);
        if (!j.results?.length) break;
      }
    }
    console.log(`${q}: ${listed} items listed so far, ${out.length} state a figure`);
  }
  fs.writeFileSync(path.join(work, 'gsd-items.json'), JSON.stringify({ crawledAt: new Date().toISOString(), listed, requests, items: out }));
  console.log(`${listed} items, ${out.length} with a figure, ${requests} requests -> gsd-items.json`);
} else {
  const { items } = JSON.parse(fs.readFileSync(path.join(work, 'gsd-items.json'), 'utf8'));
  const byKey = new Map();
  for (const it of items.sort((a, b) => a.modified - b.modified)) {
    it.density = it.density.filter(([, stated]) => !/pulse|return/i.test(stated)); // a pulse density is not a point density
    byKey.set(it.key, it); // the newest item of a service wins
  }
  const applied = [], skipped = { 'two figures': 0, 'has the field': 0, 'line not found': 0 };
  for (const f of fs.readdirSync(SETS).filter((x) => x.endsWith('.json'))) {
    const file = path.join(SETS, f);
    let text = fs.readFileSync(file, 'utf8');
    const entries = JSON.parse(text).entries ?? [];
    let changed = 0;
    for (const e of entries) {
      const it = byKey.get(svcKey(e.url));
      if (!it) continue;
      const isCloud = /SceneServer\/layers\/\d+$/.test(e.url) ? /point cloud|PointCloud/i.test(`${e.name} ${f}`) || f.includes('pointcloud') || f === 'vendor-scans.json' : false;
      const cloud = isCloud || (e.pointAttributes != null);
      const [field, found] = cloud ? ['density', it.density] : ['gsdCm', it.gsd];
      if (!found.length) continue;
      if (found.length > 1) { skipped['two figures']++; continue; }
      if (e[field] != null) { skipped['has the field']++; continue; }
      const needle = `"url": ${JSON.stringify(e.url)}`;
      const at = text.indexOf(needle);
      if (at < 0 || text.indexOf(needle, at + 1) >= 0) { skipped['line not found']++; continue; }
      text = `${text.slice(0, at)}"${field}": ${found[0][0]}, ${text.slice(at)}`;
      changed++;
      applied.push({ set: f.replace('.json', ''), name: e.name, url: e.url, field, value: found[0][0], stated: found[0][1], item: it.id });
    }
    if (changed) {
      if ((JSON.parse(text).entries ?? []).length !== entries.length) throw new Error(`${f}: entry count changed`);
      if (!args['dry-run']) fs.writeFileSync(file, text);
      console.log(`${f}: ${changed}`);
    }
  }
  fs.writeFileSync(path.join(work, 'gsd-applied.json'), JSON.stringify(applied, null, 1));
  console.log(`${applied.length} entries${args['dry-run'] ? ' (dry run)' : ''}: ${applied.filter((a) => a.field === 'gsdCm').length} gsdCm, ${applied.filter((a) => a.field === 'density').length} density; left alone`, skipped);
}
