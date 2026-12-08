#!/usr/bin/env node
/**
 * add-entries.mjs — append esri-only/new-entries.json to the aggregate sets, one line per entry, skipping any URL
 * a set already holds. Keeps the files' CRLF line endings.
 *
 *   node scripts/photomesh-search/esri-only/add-entries.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const setDir = path.resolve(here, '../../../packages/tile-server/aggregate-sets');
const add = JSON.parse(fs.readFileSync(path.join(here, 'new-entries.json'), 'utf8'));
const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
  : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`
  : JSON.stringify(v);
for (const [set, entries] of Object.entries(add)) {
  const file = path.join(setDir, `${set}.json`);
  let txt = fs.readFileSync(file, 'utf8');
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  const have = new Set(JSON.parse(txt).entries.map((e) => e.url));
  const fresh = entries.filter((e) => !have.has(e.url));
  if (!fresh.length) { console.log(set, 'nothing new'); continue; }
  const end = txt.lastIndexOf(`${eol}  ]`);
  if (end < 0) throw new Error(`${set}: no closing entries bracket`);
  txt = txt.slice(0, end) + ',' + fresh.map((e) => `${eol}    ${inline(e)}`).join(',') + txt.slice(end);
  JSON.parse(txt);
  fs.writeFileSync(file, txt);
  console.log(set, `+${fresh.length}`);
}
