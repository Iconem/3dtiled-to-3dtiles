#!/usr/bin/env node
/**
 * agol-search.mjs — step 1: the public ArcGIS Online items of the kinds the sets hold, by the keyless search, 100 a
 * request (each result already carries licenseInfo, accessInformation, description, snippet and tags).
 *
 *   node agol-search.mjs      → work/search.jsonl (not committed), one item per line
 *
 * Sliced by `modified` (search stops at 10,000 results a query), two requests at a time. Resumable per query.
 */
import fs from 'node:fs';
import path from 'node:path';
import { work, getJson, slim, requests } from './lib.mjs';

const SEARCH = 'https://www.arcgis.com/sharing/rest/search';
const QUERIES = { mesh: 'typekeywords:"IntegratedMesh"', pointcloud: 'typekeywords:"PointCloud" AND type:"Scene Service"', tiles3d: 'type:"3DTiles Service"' };
const CAP = 9900;
fs.mkdirSync(work, { recursive: true });
const url = (q, from, to, start, num = 100) => `${SEARCH}?f=json&num=${num}&start=${start}&sortField=modified&sortOrder=desc&q=${encodeURIComponent(`${q} AND modified:[${from} TO ${to}]`)}`;

for (const [name, q] of Object.entries(QUERIES)) {
  const out = path.join(work, `search-${name}.jsonl`);
  if (fs.existsSync(out)) { console.log(`${name}: kept (${out})`); continue; }
  const todo = [[0, Date.UTC(2012, 0, 1) - 1]], slices = [];
  for (let y = 2012; y <= new Date().getUTCFullYear(); y++) todo.push([Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1) - 1]);
  while (todo.length) {
    const [from, to] = todo.shift();
    const j = await getJson(url(q, from, to, 1, 1));
    if (j.error) throw new Error(JSON.stringify(j.error));
    if (j.total > CAP && to - from > 86400000) { const mid = Math.floor((from + to) / 2); todo.unshift([from, mid], [mid + 1, to]); continue; }
    if (j.total) slices.push({ from, to, total: j.total });
  }
  const items = new Map();
  let si = 0;
  const worker = async () => {
    while (si < slices.length) {
      const s = slices[si++];
      for (let start = 1; start > 0 && start <= 10000;) {
        const j = await getJson(url(q, s.from, s.to, start));
        if (j.error) throw new Error(JSON.stringify(j.error));
        for (const it of j.results ?? []) items.set(it.id, slim(it));
        start = j.nextStart > 0 ? j.nextStart : -1;
      }
    }
  };
  await Promise.all([worker(), worker()]);
  fs.writeFileSync(out, [...items.values()].map((x) => JSON.stringify(x)).join('\n') + '\n');
  console.log(`${name}: ${items.size} items (${slices.reduce((s, x) => s + x.total, 0)} announced)`);
}
console.log(`${requests} requests`);
