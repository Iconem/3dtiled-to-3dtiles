#!/usr/bin/env node
/**
 * oh3d-licences.mjs — round 2: the licence of every Open Heritage 3D project, read on its DOI record (DataCite's
 * public API, `rightsList`), which is what openheritage3d.org shows. Answers cached in work/datacite/ (not committed).
 *
 *   node oh3d-licences.mjs    → oh3d-licences.json: per DOI the rights as recorded, the licence and its class
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, work, readSet, getJson, pool } from './lib.mjs';

const dir = path.join(work, 'datacite'); fs.mkdirSync(dir, { recursive: true });
const dois = [...new Set(readSet('openheritage3d').entries.map((e) => e.doi))].sort();
const out = {};
await pool(dois, async (doi) => {
  const file = path.join(dir, `${doi.replace('/', '_')}.json`);
  let a = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (!a) {
    const j = await getJson(`https://api.datacite.org/dois/${doi}`);
    if (!j.data) { out[doi] = { error: j.errors?.[0]?.title ?? j.error?.message ?? 'no record' }; return; }
    a = { rightsList: j.data.attributes.rightsList ?? [], publisher: j.data.attributes.publisher ?? null, title: j.data.attributes.titles?.[0]?.title ?? null };
    fs.writeFileSync(file, JSON.stringify(a));
  }
  out[doi] = { title: a.title, rights: a.rightsList.map((r) => [r.rights, r.rightsUri, r.rightsIdentifier].filter(Boolean).join(' — ')) };
}, 4);
fs.writeFileSync(path.join(here, 'work', 'oh3d-rights.json'), JSON.stringify(out, null, 1));
const c = {}; for (const v of Object.values(out)) { const k = v.error ? `error: ${v.error}` : v.rights.join(' ¦ ') || '(none)'; c[k] = (c[k] || 0) + 1; }
console.log(Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v}\t${k}`).join('\n'));
