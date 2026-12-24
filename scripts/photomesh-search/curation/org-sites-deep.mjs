#!/usr/bin/env node
/**
 * org-sites-deep.mjs — round 3 (2026-12-24): a second, deeper reading of the hub / open-data sites of the organisations
 * that still have 5 or more entries of unknown licence. Round 2 read the first three sites of each organisation and
 * kept twelve sentences; this reads every cached site (work/org-sites, up to ten) and the pages each site lists
 * (terms, licence, legal, about, data and open-data pages first, six per site), and keeps only sentences that name a
 * licence or a grant. Keyless, 4 requests at a time, cached under work/org-site-deep/ (not committed).
 *
 *   node org-sites-deep.mjs [--min=5]      prints, per organisation, the sentences found with their site
 */
import fs from 'node:fs';
import path from 'node:path';
import { work, args, getJson, pool, strip, readSet, isAgol } from './lib.mjs';
import { orgIdOf } from './agol-orgs.mjs';
import { licenceClass } from '../../../packages/tile-server/aggregate-licence.js';

const OPEN = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'lidar-usa', 'funes', 'small-scans'];
const NAMED = /creative\s*commons|\bCC[- ]?(BY|0|ZERO)\b|open government licen[cs]e|\bOGL\b|licence ouverte|etalab|datenlizenz|dl-de|public domain|dominio p[úu]blico|domaine public|gemeinfrei|\bPDDL\b|\bODbL\b|政府標準利用規約|公共データ利用規約|クリエイティブ・コモンズ|政府資料開放授權|all rights reserved|tous droits réservés|todos los derechos reservados|alle rechte vorbehalten|non[- ]commercial|without (prior )?(written )?permission|free of charge|no restrictions? on|freely (use|available|reuse)|libre(ment)? (de |r[ée]utilis)/i;
const PAGE = /terms|licen|legal|about|data|open|aviso|mentions|condi|nutzung|impressum|利用|規約|著作/i;
const count = new Map();
for (const set of OPEN) for (const e of readSet(set).entries) if (licenceClass(e.licence) === 'unknown' && isAgol(e.url)) { const id = orgIdOf(e.url); if (id) count.set(id, (count.get(id) || 0) + 1); }
const ids = [...count].filter(([, n]) => n >= Number(args.min ?? 5)).sort((a, b) => b[1] - a[1]).map(([id]) => id);
const out = path.join(work, 'org-site-deep'); fs.mkdirSync(out, { recursive: true });
const texts = (v, acc = []) => { if (typeof v === 'string') { if (v.length > 30) acc.push(v); } else if (v && typeof v === 'object') for (const x of Object.values(v)) texts(x, acc); return acc; };
const data = (id) => getJson(`https://www.arcgis.com/sharing/rest/content/items/${id}/data?f=json`, { tries: 3 });
await pool(ids, async (orgId) => {
  const file = path.join(out, `${orgId}.json`);
  if (fs.existsSync(file)) return;
  let sites = []; try { sites = JSON.parse(fs.readFileSync(path.join(work, 'org-sites', `${orgId}.json`), 'utf8')).items ?? []; } catch { /* no site */ }
  const found = [], seen = new Set();
  const read = (j, site, page) => { for (const t of texts(j)) for (const s of strip(t).split(/(?<=[.!?。])\s+/)) { if (s.length > 700 || !NAMED.test(s) || seen.has(s)) continue; seen.add(s); found.push({ site, page, text: s.slice(0, 500) }); } };
  for (const s of sites) {
    const j = await data(s.id); if (j.error) continue;
    read(j, s.url, null);
    const pages = (j.values?.pages ?? j.pages ?? []).filter((p) => p?.id && PAGE.test(`${p.title} ${p.slug}`)).slice(0, 6);
    for (const p of pages) { const pj = await data(p.id); if (!pj.error) read(pj, s.url, p.slug ?? p.title); }
  }
  fs.writeFileSync(file, JSON.stringify({ sites: sites.length, found }));
}, 4);
const names = (id) => { try { return JSON.parse(fs.readFileSync(path.join(work, 'portal', `${id}.json`), 'utf8')).name; } catch { return null; } };
for (const id of ids) {
  const r = JSON.parse(fs.readFileSync(path.join(out, `${id}.json`), 'utf8'));
  if (!r.found.length) continue;
  console.log(`\n## ${count.get(id)} ${id} ${names(id) ?? ''} (${r.sites} sites)`);
  for (const f of r.found.slice(0, Number(args.max ?? 6))) console.log(`  [${f.site}${f.page ? ` /${f.page}` : ''}] ${f.text.slice(0, 300)}`);
}
console.log(`\n${ids.length} organisations read`);
