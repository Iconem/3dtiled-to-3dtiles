#!/usr/bin/env node
/**
 * dedupe.mjs — from the crawled items (items.json) to one candidate per service we do not hold yet.
 *
 *   node scripts/photomesh-search/esri-catalogue/dedupe.mjs   → esri-catalogue/candidates.json + drops.jsonl (stage "dedupe")
 *
 * In order: items with no service (packages); Esri's test and publisher accounts and its QA host (no point probing
 * 1 100 weekly republishes); services already in an aggregate set or search4's vendors.json (same keys as
 * esri-only/dedupe.mjs: host + path without /layers/N, and org id + service name across SceneServer/3DTilesServer);
 * services the 2026-12-08 import (esri-only) dropped after vetting, with its reason; items spanning more than 4°
 * (global or regional index items); then twins: one hosted mesh registered as several items (same service, the
 * newest item kept), and one mesh published both as SceneServer and 3DTilesServer (the SceneServer kept, as the
 * other Esri entries are written).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const { items } = JSON.parse(fs.readFileSync(path.join(here, 'items.json'), 'utf8'));

export const urlKey = (u) => String(u).replace(/^[a-z]+:\/\//i, '').split(/[?#]/)[0].toLowerCase()
  .replace(/\/tileset\.json$/, '').replace(/\/layers\/\d+\/?$/, '').replace(/\/+$/, '');
export const orgKey = (u) => {
  const m = urlKey(u).match(/\/tiles\/([^/]+)\/arcgis\/rest\/services\/(.+?)\/(sceneserver|3dtilesserver)/);
  return m ? `${m[1]}/${m[2]}` : null;
};
/** The URL an aggregate entry carries: the SceneServer root (no /layers/N), or the 3DTilesServer's tileset.json. */
export const entryUrl = (u) => {
  const s = String(u).split(/[?#]/)[0].replace(/\/+$/, '');
  if (/\/3DTilesServer(\/tileset\.json)?$/i.test(s)) return s.replace(/\/3DTilesServer(\/tileset\.json)?$/i, '/3DTilesServer/tileset.json');
  return s.replace(/\/layers\/\d+$/i, '');
};
export const formatOf = (u) => (/\/3DTilesServer\/|\/tileset\.json$/i.test(u) ? '3dtiles' : 'i3s');

// Esri's own test and publishing accounts: automated publishing tests, scene-layer team uploads, production tests
export const TEST_OWNER = /^scenelayerpublisher$|scenelayersteam|prodtesting|^c_api_publisher$|^cliuprotest\d*$|^benkelman_test$|^sillicontest$|^zrhdata_publish$/i;
const MAX_SPAN_DEG = 4;

const known = new Map(), knownOrg = new Map();
const add = (u, where) => {
  const inner = /[?&]url=([^&]+)/.exec(u); if (inner) add(decodeURIComponent(inner[1]), where);
  known.set(urlKey(u), where); const o = orgKey(u); if (o) knownOrg.set(o, where);
};
const setDir = path.join(root, 'packages/tile-server/aggregate-sets');
for (const f of fs.readdirSync(setDir).filter((f) => f.endsWith('.json'))) {
  const txt = fs.readFileSync(path.join(setDir, f), 'utf8');
  for (const m of txt.matchAll(/"url":\s*"([^"]+)"/g)) add(m[1], f);
}
for (const v of JSON.parse(fs.readFileSync(path.join(root, 'scripts/photomesh-search/search4/vendors.json'), 'utf8'))) if (v.url) add(v.url, 'search4/vendors.json');
// what the last import vetted and dropped (probe failures, tests, twins, unbelievable bounds): its reason stands
const prior = new Map();
for (const l of fs.readFileSync(path.join(root, 'scripts/photomesh-search/esri-only/drops.jsonl'), 'utf8').split('\n').filter(Boolean)) {
  const d = JSON.parse(l);
  if (d.url && d.stage !== 'dedupe') prior.set(urlKey(d.url), d.reason);
}

const drops = [], bySvc = new Map();
const drop = (it, reason) => drops.push({ stage: 'dedupe', title: it.title, owner: it.owner, itemId: it.id, url: it.url, reason });
let spanned = 0;
for (const it of items) {                               // newest first (items.json order)
  if (!it.url) { drop(it, `no service: ${it.type}`); continue; }
  if (TEST_OWNER.test(it.owner)) { drop(it, 'Esri test/publisher account'); continue; }
  if (/\/\/tilesqa\./i.test(it.url)) { drop(it, 'Esri QA host (tilesqa)'); continue; }
  const k = urlKey(it.url), o = orgKey(it.url);
  if (known.has(k)) { drop(it, `already held: ${known.get(k)}`); continue; }
  if (o && knownOrg.has(o)) { drop(it, `already held: same org + service in ${knownOrg.get(o)}`); continue; }
  if (prior.has(k)) { drop(it, `dropped by the 2026-12-08 import: ${prior.get(k)}`); continue; }
  const e = it.extent;
  if (e && (Math.abs(e[2] - e[0]) > MAX_SPAN_DEG || Math.abs(e[3] - e[1]) > MAX_SPAN_DEG)) { drop(it, `index item: extent over ${MAX_SPAN_DEG}°`); spanned++; continue; }
  if (bySvc.has(k)) { drop(it, `twin item of the same service (${bySvc.get(k).id} kept)`); continue; }
  bySvc.set(k, it);
}
// SceneServer + 3DTilesServer of the same name in the same org: keep the SceneServer
const byOrg = new Map();
for (const [k, it] of bySvc) {
  const o = orgKey(it.url); if (!o) continue;
  const prev = byOrg.get(o);
  if (!prev) { byOrg.set(o, k); continue; }
  const keepNew = formatOf(entryUrl(it.url)) === 'i3s';
  const loser = keepNew ? prev : k;
  drop(bySvc.get(loser), `same mesh as SceneServer and 3DTilesServer (${keepNew ? it.id : bySvc.get(prev).id} kept)`);
  bySvc.delete(loser);
  if (keepNew) byOrg.set(o, k);
}
const cands = [...bySvc.values()].map((it) => ({ ...it, entryUrl: entryUrl(it.url), format: formatOf(entryUrl(it.url)) }));
fs.writeFileSync(path.join(here, 'candidates.json'), JSON.stringify(cands).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
fs.writeFileSync(path.join(here, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
const services = new Set(items.filter((i) => i.url).map((i) => urlKey(i.url)));
const by = {}; for (const d of drops) { const r = d.reason.replace(/[:(].*/, '').trim(); by[r] = (by[r] || 0) + 1; }
console.log(`items ${items.length}, services ${services.size}, candidates ${cands.length}, dropped ${drops.length}`, by);
