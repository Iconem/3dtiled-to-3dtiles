#!/usr/bin/env node
/**
 * org-sites-fetch.mjs — round 2, step 2: the hub / open-data sites of the organisations (work/org-sites, from
 * org-fetch.mjs): each site's page content (the item's data, keyless), searched for sentences that name a licence or
 * terms of use. Only those sentences are kept, in work/org-site-terms/<orgId>.json (not committed).
 */
import fs from 'node:fs';
import path from 'node:path';
import { work, getJson, pool, strip } from './lib.mjs';

const S = path.join(work, 'org-sites'), out = path.join(work, 'org-site-terms'); fs.mkdirSync(out, { recursive: true });
const WORDS = /creative\s*commons|\bCC[- ]?(BY|0)\b|open government licen[cs]e|licence ouverte|etalab|datenlizenz|dl-de|public domain|open data (licen[cs]e|terms|policy)|terms of use|conditions? d[’']utilisation|condiciones de uso|nutzungsbedingungen|licen[cs]e|licencia|lizenz|ライセンス|利用規約|著作権|all rights reserved/i;
const texts = (v, acc = []) => { if (typeof v === 'string') { if (v.length > 20) acc.push(v); } else if (v && typeof v === 'object') for (const x of Object.values(v)) texts(x, acc); return acc; };
const ids = fs.readdirSync(S).map((f) => f.replace(/\.json$/, ''));
let n = 0;
await pool(ids, async (orgId) => {
  const file = path.join(out, `${orgId}.json`);
  if (fs.existsSync(file)) return;
  const sites = JSON.parse(fs.readFileSync(path.join(S, `${orgId}.json`), 'utf8')).items ?? [];
  const found = [];
  for (const s of sites.slice(0, 3)) {
    const j = await getJson(`https://www.arcgis.com/sharing/rest/content/items/${s.id}/data?f=json`, { tries: 3 });
    if (j.error) continue;
    const seen = new Set();
    for (const t of texts(j)) for (const sent of strip(t).split(/(?<=[.!?。])\s+/)) {
      if (!WORDS.test(sent) || sent.length > 600 || seen.has(sent)) continue;
      seen.add(sent); found.push({ site: s.url, title: s.title, text: sent.slice(0, 400) });
      if (seen.size >= 12) break;
    }
  }
  fs.writeFileSync(file, JSON.stringify(found));
  if (++n % 100 === 0) console.log(`${n} / ${ids.length}`);
}, 4);
console.log('done');
