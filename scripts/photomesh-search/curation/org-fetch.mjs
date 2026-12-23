#!/usr/bin/env node
/**
 * org-fetch.mjs — round 2, step 1: what each ArcGIS Online organisation of the sets says for all its data. Keyless,
 * four requests at a time, every answer cached under work/ (not committed), so a second run is offline.
 *
 *   node org-fetch.mjs      → work/portal/<orgId>.json   the organisation's public description (name, URL key, text)
 *                             work/org-items/<orgId>.json its 100 most viewed public items: type, terms of use, credits
 *                             work/org-sites/<orgId>.json its hub / open-data sites, when it has any
 *
 * Read by org-terms.mjs. An organisation that keeps its details private still lists its public items.
 */
import fs from 'node:fs';
import path from 'node:path';
import { work, allEntries, isAgol, getJson, pool, strip } from './lib.mjs';
import { orgIdOf } from './agol-orgs.mjs';

const REST = 'https://www.arcgis.com/sharing/rest';
const dir = (d) => { const p = path.join(work, d); fs.mkdirSync(p, { recursive: true }); return p; };
const P = dir('portal'), I = dir('org-items'), S = dir('org-sites');
const ids = [...new Set(allEntries().filter(({ e }) => isAgol(e.url)).map(({ e }) => orgIdOf(e.url)).filter(Boolean))];
const cached = async (file, url, shape) => {
  if (fs.existsSync(file)) return;
  const j = await getJson(url);
  if (j.error && j.error.code === 0) return;                       // a network failure is asked again next run
  fs.writeFileSync(file, JSON.stringify(j.error ? { error: j.error.message ?? String(j.error.code) } : shape(j)));
};
const item = (it) => ({ id: it.id, title: it.title, type: it.type, url: it.url ?? null, numViews: it.numViews ?? 0,
  licenseInfo: strip(it.licenseInfo).slice(0, 700), accessInformation: strip(it.accessInformation).slice(0, 200) });
let n = 0;
await pool(ids, async (id) => {
  await cached(path.join(P, `${id}.json`), `${REST}/portals/${id}?f=json`, (j) => ({ name: j.name ?? null, urlKey: j.urlKey ?? null, customBaseUrl: j.customBaseUrl ?? null,
    description: strip(j.description).slice(0, 4000), region: j.region ?? null, culture: j.culture ?? null, hub: j.portalProperties?.hub?.settings ?? null, openData: j.portalProperties?.openData ?? null }));
  await cached(path.join(I, `${id}.json`), `${REST}/search?f=json&num=100&sortField=numviews&sortOrder=desc&q=${encodeURIComponent(`orgid:${id}`)}`, (j) => ({ total: j.total, items: (j.results ?? []).map(item) }));
  await cached(path.join(S, `${id}.json`), `${REST}/search?f=json&num=10&sortField=numviews&sortOrder=desc&q=${encodeURIComponent(`orgid:${id} AND (type:"Hub Site Application" OR type:"Site Application")`)}`, (j) => ({ total: j.total, items: (j.results ?? []).map((it) => ({ ...item(it), snippet: strip(it.snippet).slice(0, 200) })) }));
  if (++n % 100 === 0) console.log(`${n} / ${ids.length}`);
}, 4);
console.log(`${ids.length} organisations`);
