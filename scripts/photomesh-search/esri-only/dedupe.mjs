#!/usr/bin/env node
/**
 * dedupe.mjs — drop the candidates (esri-only-meshes.json) already in an aggregate set or in search4's
 * vendors.json, and the twins within the list.
 *
 *   node scripts/photomesh-search/esri-only/dedupe.mjs   → esri-only/deduped.json + drops.jsonl (stage "dedupe")
 *
 * A URL's key: host + path in lower case, no scheme, no query, no trailing /layers/N or slash. A second key,
 * org id + service name, matches the same service published as SceneServer and as 3DTilesServer.
 * Twins: several layers of one service (first layer kept), and the same name + owner (newest kept).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const cand = JSON.parse(fs.readFileSync(path.join(here, 'esri-only-meshes.json'), 'utf8'));

export const urlKey = (u) => String(u).replace(/^[a-z]+:\/\//i, '').split(/[?#]/)[0].toLowerCase()
  .replace(/\/tileset\.json$/, '').replace(/\/layers\/\d+\/?$/, '').replace(/\/+$/, '');
// tiles.arcgis.com/tiles/<org>/arcgis/rest/services/<name>/(SceneServer|3DTilesServer)
export const orgKey = (u) => {
  const m = urlKey(u).match(/\/tiles\/([^/]+)\/arcgis\/rest\/services\/(.+?)\/(sceneserver|3dtilesserver)/);
  return m ? `${m[1]}/${m[2]}` : null;
};

const known = new Map(), knownOrg = new Map();
const add = (u, where) => {
  // a /stream?url=… or /proxy?url=… wrapper: the inner URL
  const inner = /[?&]url=([^&]+)/.exec(u); if (inner) add(decodeURIComponent(inner[1]), where);
  known.set(urlKey(u), where); const o = orgKey(u); if (o) knownOrg.set(o, where);
};
const setDir = path.join(root, 'packages/tile-server/aggregate-sets');
for (const f of fs.readdirSync(setDir).filter((f) => f.endsWith('.json'))) {
  const txt = fs.readFileSync(path.join(setDir, f), 'utf8');
  for (const m of txt.matchAll(/"url":\s*"([^"]+)"/g)) add(m[1], f);
}
for (const v of JSON.parse(fs.readFileSync(path.join(root, 'scripts/photomesh-search/search4/vendors.json'), 'utf8'))) if (v.url) add(v.url, 'search4/vendors.json');

const drops = [], kept = [], seenSvc = new Map(), seenNameOwner = new Map();
const drop = (m, reason) => drops.push({ stage: 'dedupe', name: m.name, owner: m.owner, itemId: m.itemId, url: m.layerUrl, reason });
// newest first, so a name+owner twin keeps the latest upload
const meshes = [...cand.meshes].sort((a, b) => String(b.modified).localeCompare(String(a.modified)));
for (const m of meshes) {
  if (m.access !== 'public') { drop(m, `access: ${m.access}`); continue; }
  const k = urlKey(m.service), o = orgKey(m.service);
  if (known.has(k)) { drop(m, `already in ${known.get(k)}`); continue; }
  if (o && knownOrg.has(o)) { drop(m, `same org + service already in ${knownOrg.get(o)}`); continue; }
  if (seenSvc.has(k)) { drop(m, `twin: another layer of ${seenSvc.get(k)}`); continue; }
  const no = `${m.name.toLowerCase()}|${m.owner}`;
  if (seenNameOwner.has(no)) { drop(m, `twin: same name + owner as ${seenNameOwner.get(no)}`); continue; }
  seenSvc.set(k, m.layerUrl); seenNameOwner.set(no, m.itemId);
  kept.push(m);
}
fs.writeFileSync(path.join(here, 'deduped.json'), JSON.stringify(kept, null, 1) + '\n');
fs.writeFileSync(path.join(here, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
const by = {}; for (const d of drops) { const r = d.reason.replace(/ (of|as|in) .*/, ''); by[r] = (by[r] || 0) + 1; }
console.log(`candidates ${cand.meshes.length}, kept ${kept.length}, dropped ${drops.length}`, by);
