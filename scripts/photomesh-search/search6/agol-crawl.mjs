#!/usr/bin/env node
/**
 * agol-crawl.mjs — every public ArcGIS Online item a search query returns, no key (the esri-catalogue crawl, with the
 * query as an argument).
 *
 *   node agol-crawl.mjs --q='type:"Scene Service" AND typekeywords:"PointCloud"' --out=work/pc-items.json
 *   node agol-crawl.mjs --q='typekeywords:"IntegratedMesh"' --since=2026-12-07 --out=work/im-new.json
 *
 * Search stops paging at 10 000 results per query, so the query is sliced by the item's `modified` date: one slice per
 * year from 2012 (an open-ended one before), halved while a slice still reports more than 9 900 results. Two slices at
 * a time, retries on 429/5xx with a growing pause. Anonymous search returns public items only.
 */
import fs from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return [a.slice(2, i < 0 ? undefined : i), i < 0 ? true : a.slice(i + 1)]; }));
if (!args.q || !args.out) { console.error('usage: agol-crawl.mjs --q=<search query> --out=<items.json> [--since=YYYY-MM-DD]'); process.exit(2); }
const SEARCH = 'https://www.arcgis.com/sharing/rest/search';
const FIRST_YEAR = 2012, CAP = 9900;
const SINCE = args.since ? Date.parse(args.since) : 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let requests = 0;

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      requests++;
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (3dtiled catalogue crawl)' }, signal: AbortSignal.timeout(60000) });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (j.error) throw new Error(`search error ${j.error.code} ${j.error.message}`);
      return j;
    } catch (e) {
      if (attempt >= 6) throw e;
      await sleep(2000 * 2 ** attempt);
    }
  }
}
const q = (from, to) => `${args.q} AND modified:[${from} TO ${to}]`;
const url = (from, to, start, num = 100) => `${SEARCH}?f=json&num=${num}&start=${start}&sortField=modified&sortOrder=desc&q=${encodeURIComponent(q(from, to))}`;

const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const slim = (it) => ({
  id: it.id, title: it.title, owner: it.owner, orgId: it.orgId ?? null, type: it.type, access: it.access, url: it.url ?? null,
  extent: it.extent?.length === 2 ? it.extent.flat().map((v) => Math.round(v * 1e6) / 1e6) : null,
  created: it.created, modified: it.modified, snippet: strip(it.snippet).slice(0, 300), description: strip(it.description).slice(0, 600),
  licenseInfo: strip(it.licenseInfo).slice(0, 400), accessInformation: strip(it.accessInformation).slice(0, 200), tags: it.tags ?? [],
  typeKeywords: it.typeKeywords ?? [], numViews: it.numViews ?? null, size: it.size ?? null,
});

async function slices() {
  const out = [];
  const nowYear = new Date().getUTCFullYear();
  const todo = SINCE ? [[SINCE, Date.UTC(nowYear + 1, 0, 1) - 1]] : [[0, Date.UTC(FIRST_YEAR, 0, 1) - 1]];
  if (!SINCE) for (let y = FIRST_YEAR; y <= nowYear; y++) todo.push([Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1) - 1]);
  while (todo.length) {
    const [from, to] = todo.shift();
    const { total } = await get(url(from, to, 1, 1));
    if (total > CAP && to - from > 86400000) { const mid = Math.floor((from + to) / 2); todo.unshift([from, mid], [mid + 1, to]); continue; }
    if (total > CAP) console.warn(`! slice ${from}..${to} still holds ${total}`);
    if (total) out.push({ from, to, total });
  }
  return out;
}

const ss = await slices();
console.log(`${ss.length} slices, ${ss.reduce((s, x) => s + x.total, 0)} results announced`);
const items = new Map();
let si = 0;
const worker = async () => {
  while (si < ss.length) {
    const s = ss[si++];
    let got = 0;
    for (let start = 1; start > 0 && start <= 10000;) {
      const j = await get(url(s.from, s.to, start));
      for (const it of j.results ?? []) { items.set(it.id, slim(it)); got++; }
      start = j.nextStart > 0 ? j.nextStart : -1;
    }
    console.log(`  ${new Date(s.from).toISOString().slice(0, 10)}..${new Date(s.to).toISOString().slice(0, 10)}  ${got}/${s.total}  (${items.size} items)`);
  }
};
await Promise.all([worker(), worker()]);
const list = [...items.values()].sort((a, b) => b.modified - a.modified);
fs.writeFileSync(args.out, JSON.stringify({ generated: new Date().toISOString(), query: args.q, requests, count: list.length, items: list }, null, 0).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
console.log(`${list.length} items, ${requests} requests`);
