#!/usr/bin/env node
/**
 * agol-orgs.mjs — step 3: the organisation behind each ArcGIS Online service (its id is in the service path), asked
 * without a key: /sharing/rest/portals/<orgId>?f=json gives its name, its URL key and its description.
 *
 *   node agol-orgs.mjs        → orgs.jsonl (committed), one organisation per line. Resumable.
 *
 * An organisation states no default licence there; its name tells a public body from a firm, and a few descriptions
 * carry terms.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, allEntries, isAgol, innerUrl, getJson, pool, readJsonl, strip } from './lib.mjs';

export const orgIdOf = (u) => { const m = String(innerUrl(u)).match(/arcgis\.com\/(?:tiles\/)?([A-Za-z0-9]{12,20})\/arcgis\/rest\/services\//); return m ? m[1] : null; };
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const out = path.join(here, 'orgs.jsonl');
  const done = new Set(readJsonl(out).map((r) => r.orgId));
  const ids = [...new Set(allEntries().filter(({ e }) => isAgol(e.url)).map(({ e }) => orgIdOf(e.url)).filter(Boolean))].filter((id) => !done.has(id));
  console.log(`${done.size} organisations kept, ${ids.length} to ask`);
  const fd = fs.openSync(out, 'a');
  await pool(ids, async (orgId) => {
    const j = await getJson(`https://www.arcgis.com/sharing/rest/portals/${orgId}?f=json`);
    fs.writeSync(fd, JSON.stringify(j.error ? { orgId, error: j.error.message } : { orgId, name: j.name ?? null, urlKey: j.urlKey ?? null, description: strip(j.description).slice(0, 500), region: j.region ?? null, culture: j.culture ?? null }) + '\n');
  }, 4);
}
