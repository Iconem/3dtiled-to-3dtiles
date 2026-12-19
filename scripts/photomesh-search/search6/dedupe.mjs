#!/usr/bin/env node
/**
 * dedupe.mjs — from crawled ArcGIS Online items to one candidate per service no set holds yet.
 *
 *   node dedupe.mjs --work=<dir> --kind=pc|3dt|mesh --items=<a.json>[,<b.json>]
 *     → <work>/<kind>-candidates.json, <work>/<kind>-drops.jsonl (stage "dedupe"),
 *       <work>/<kind>-restricted-owners.json (owners with an item whose terms restrict use, over every item crawled)
 *
 * The rules of esri-catalogue/dedupe.mjs: items with no service; Esri's test and publisher accounts and its QA host;
 * services already in a set (host + path, or org id + service name across SceneServer/3DTilesServer); services an
 * earlier Esri import vetted and dropped; mesh items spanning more than 4° (index items); several items of one service
 * (the newest kept); one dataset as both SceneServer and 3DTilesServer (the SceneServer kept).
 * A point-cloud item spanning more than 8° is kept without its extent: most are single surveys whose publisher left the
 * default world extent, and the layer's own bounds place it at the bake.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, urlKey, orgKey, entryUrl, formatOf, knownUrls, priorDrops, restrictedOwnersOf, TEST_OWNER } from './lib.mjs';

const kind = args.kind;
if (!/^(pc|3dt|mesh)$/.test(kind ?? '') || !args.items) { console.error('usage: dedupe.mjs --work=<dir> --kind=pc|3dt|mesh --items=<a.json>[,<b.json>]'); process.exit(2); }
const items = String(args.items).split(',').flatMap((f) => JSON.parse(fs.readFileSync(path.resolve(work, f), 'utf8')).items)
  .sort((a, b) => b.modified - a.modified);
const MAX_SPAN_DEG = kind === 'pc' ? 8 : 4;
const { known, knownOrg } = knownUrls();
const prior = priorDrops();

const drops = [], bySvc = new Map(), seen = new Set();
const drop = (it, reason) => drops.push({ stage: 'dedupe', kind, title: it.title, owner: it.owner, itemId: it.id, url: it.url, reason });
for (const it of items) {                               // newest first
  if (seen.has(it.id)) continue; seen.add(it.id);
  if (!it.url) { drop(it, `no service: ${it.type}`); continue; }
  if (TEST_OWNER.test(it.owner)) { drop(it, 'Esri test/publisher account'); continue; }
  if (/\/\/tilesqa\.|\/\/(tiles|services)dev\w*\./i.test(it.url)) { drop(it, 'Esri QA or dev host'); continue; }
  const k = urlKey(it.url), o = orgKey(it.url);
  if (known.has(k)) { drop(it, `already held: ${known.get(k)}`); continue; }
  if (o && knownOrg.has(o)) { drop(it, `already held: same org + service in ${knownOrg.get(o)}`); continue; }
  if (prior.has(k)) { drop(it, `dropped by an earlier Esri import: ${prior.get(k)}`); continue; }
  const e = it.extent;
  if (e && (Math.abs(e[2] - e[0]) > MAX_SPAN_DEG || Math.abs(e[3] - e[1]) > MAX_SPAN_DEG)) {
    if (kind === 'pc') it.extent = null;
    else { drop(it, `index item: extent over ${MAX_SPAN_DEG}°`); continue; }
  }
  if (bySvc.has(k)) { drop(it, `twin item of the same service (${bySvc.get(k).id} kept)`); continue; }
  bySvc.set(k, it);
}
const byOrg = new Map();
for (const [k, it] of bySvc) {
  const o = orgKey(it.url); if (!o) continue;
  const prev = byOrg.get(o);
  if (!prev) { byOrg.set(o, k); continue; }
  const keepNew = formatOf(entryUrl(it.url)) === 'i3s';
  const loser = keepNew ? prev : k;
  drop(bySvc.get(loser), `same dataset as SceneServer and 3DTilesServer (${keepNew ? it.id : bySvc.get(prev).id} kept)`);
  bySvc.delete(loser);
  if (keepNew) byOrg.set(o, k);
}
const cands = [...bySvc.values()].map((it) => ({ ...it, entryUrl: entryUrl(it.url), format: formatOf(entryUrl(it.url)) }));
fs.writeFileSync(path.join(work, `${kind}-candidates.json`), JSON.stringify(cands).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
fs.writeFileSync(path.join(work, `${kind}-restricted-owners.json`), JSON.stringify([...restrictedOwnersOf(items)].sort(), null, 1) + '\n');
fs.writeFileSync(path.join(work, `${kind}-drops.jsonl`), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
const by = {}; for (const d of drops) { const r = d.reason.replace(/[:(].*/, '').trim(); by[r] = (by[r] || 0) + 1; }
console.log(`${kind}: items ${seen.size}, candidates ${cands.length}, dropped ${drops.length}`, by);
