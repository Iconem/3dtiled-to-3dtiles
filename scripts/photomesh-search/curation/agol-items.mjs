#!/usr/bin/env node
/**
 * agol-items.mjs — step 2: the portal item of every ArcGIS-hosted entry of every set.
 *
 *   node agol-items.mjs       → items.jsonl (committed): one line per entry URL key, { key, set, via, item }
 *
 * An entry is matched to a search result (work/search-*.jsonl, agol-search.mjs) by its service URL; what the search
 * did not return is asked one by one: the service's JSON names its item (serviceItemId), and
 * /sharing/rest/content/items/<id>?f=json answers without a key for a public item. Servers outside ArcGIS Online
 * (an organisation's ArcGIS Enterprise) are asked on their own portal (…/portal or …/arcgis/sharing/rest), when the
 * service names an item. Resumable: a key already in items.jsonl is not asked again.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, work, allEntries, urlKey, serviceRoot, isAgol, innerUrl, getJson, slim, pool, readJsonl } from './lib.mjs';

const out = path.join(here, 'items.jsonl');
const done = new Map(readJsonl(out).map((r) => [r.key, r]));
const byUrl = new Map();
for (const f of fs.readdirSync(work).filter((f) => /^search-.*\.jsonl$/.test(f))) for (const it of readJsonl(path.join(work, f))) if (it.url) byUrl.set(urlKey(it.url), it);

const entries = allEntries().filter(({ e }) => serviceRoot(e.url));
const todo = [];
let matched = 0;
const fd = fs.openSync(out, 'a');
const put = (r) => { done.set(r.key, r); fs.writeSync(fd, JSON.stringify(r) + '\n'); };
for (const { set, e } of entries) {
  const key = urlKey(e.url);
  if (done.has(key)) continue;
  const it = byUrl.get(key);
  if (it) { put({ key, set, via: 'search', item: it }); matched++; } else todo.push({ set, e, key });
}
console.log(`${entries.length} ArcGIS entries; ${matched} matched to the search now, ${todo.length} to ask one by one`);

const portalOf = (u) => {
  if (isAgol(u)) return ['https://www.arcgis.com/sharing/rest'];
  const { origin, pathname } = new URL(innerUrl(u));
  const ctx = pathname.split('/rest/services/')[0];           // /arcgis, /server, /hosting…
  return [...new Set([`${origin}/portal/sharing/rest`, `${origin}${ctx.replace(/\/(server|hosting|arcgis)$/i, '/portal')}/sharing/rest`, `${origin}/arcgis/sharing/rest`, `${origin}${ctx}/sharing/rest`])];
};
let n = 0;
await pool(todo, async ({ set, e, key }) => {
  const rootUrl = serviceRoot(e.url);
  let svc = await getJson(`${rootUrl}?f=json`);
  let id = svc.serviceItemId ?? svc.layers?.[0]?.serviceItemId ?? null;
  if (!id && !svc.error) { const l = await getJson(`${rootUrl}/layers/0?f=json`); id = l.serviceItemId ?? null; }
  const rec = { key, set, via: 'service', service: svc.error ? { error: svc.error.message ?? svc.error } : { name: svc.serviceName ?? svc.name ?? null, description: String(svc.serviceDescription ?? svc.description ?? '').slice(0, 400), copyright: String(svc.copyrightText ?? svc.layers?.[0]?.copyrightText ?? '').slice(0, 300) } };
  if (id) {
    for (const p of portalOf(e.url)) {
      const it = await getJson(`${p}/content/items/${id}?f=json`, { tries: 2, timeoutMs: 20000 });
      if (it.id) { rec.item = slim(it); break; }
      rec.itemError = `${id}: ${it.error?.message ?? 'no answer'}`;
    }
  } else if (isAgol(e.url)) {
    // no item id in the service: the keyless search, by service name within the owner's organisation
    const m = rootUrl.match(/\/services\/(.+?)\/(SceneServer|3DTilesServer)/i);
    const s = await getJson(`https://www.arcgis.com/sharing/rest/search?f=json&num=20&q=${encodeURIComponent(`"${decodeURIComponent(m[1])}"`)}`);
    const hit = (s.results ?? []).find((r) => r.url && urlKey(r.url) === key);
    if (hit) { rec.item = slim(hit); rec.via = 'search-by-name'; }
  }
  put(rec);
  if (++n % 200 === 0) console.log(`  ${n}/${todo.length}`);
}, 6);
const all = [...done.values()];
console.log(`items.jsonl: ${all.length} keys, ${all.filter((r) => r.item).length} with an item`);
