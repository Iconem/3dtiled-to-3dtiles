#!/usr/bin/env node
/**
 * check-load.mjs — open each entry as the viewer would: the root, then the first tile with content down its tree.
 *
 *   node check-load.mjs --server=http://[::1]:<port> --urls=<file with one entry url a line> [--sets=<dir>]
 *
 * An I3S, Potree, COPC or EPT entry is read through the server's /stream, a 3D Tiles one directly (through /proxy when
 * the entry says `proxy`). Prints one line per entry: ok or the failure, the content type and size of the tile read.
 * Public endpoints only, no token.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return [a.slice(2, i < 0 ? undefined : i), i < 0 ? true : a.slice(i + 1)]; }));
const here = path.dirname(fileURLToPath(import.meta.url));
const SETS = path.resolve(args.sets ?? path.join(here, '../../../packages/tile-server/aggregate-sets'));
if (!args.server || !args.urls) { console.error('usage: check-load.mjs --server=http://[::1]:<port> --urls=<file>'); process.exit(2); }
const want = new Set(fs.readFileSync(args.urls, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
const entries = [];
for (const f of fs.readdirSync(SETS).filter((f) => f.endsWith('.json'))) for (const e of JSON.parse(fs.readFileSync(path.join(SETS, f), 'utf8')).entries ?? []) if (want.has(e.url)) entries.push({ set: f.replace('.json', ''), e });
const get = (u) => fetch(u, { signal: AbortSignal.timeout(120000), headers: { 'user-agent': 'photomesh-search/1.0 (load check)' } });
const rootUrl = ({ e }) => {
  const fmt = e.format || '3dtiles';
  if (fmt !== '3dtiles') return `${args.server}/stream/tileset.json?format=${encodeURIComponent(fmt)}&url=${encodeURIComponent(e.url)}`;
  return e.proxy ? `${args.server}/proxy/tileset.json?url=${encodeURIComponent(e.url)}` : e.url;
};
let bad = 0;
for (const it of entries) {
  try {
    let base = rootUrl(it), ts = await (await get(base)).json(), tile = ts.root, content = null;
    for (let hop = 0; hop < 40 && !content; hop++) {
      const c = tile.content?.uri ?? tile.content?.url ?? tile.contents?.[0]?.uri;
      if (c && /\.json(\?|$)/i.test(c)) { base = new URL(c, base).href; ts = await (await get(base)).json(); tile = ts.root; continue; }
      if (c) { content = new URL(c, base).href; break; }
      if (!tile.children?.length) throw new Error('no content in the first branch');
      tile = tile.children[0];
    }
    if (!content) throw new Error('no content in 40 hops');
    const r = await get(content);
    const size = (await r.arrayBuffer()).byteLength;
    if (!r.ok || size < 100) throw new Error(`tile HTTP ${r.status}, ${size} bytes`);
    console.log(`ok   ${it.set.padEnd(26)} ${String(size).padStart(9)} B  ${r.headers.get('content-type') ?? '?'}  ${it.e.name}`);
  } catch (err) { bad++; console.log(`FAIL ${it.set.padEnd(26)} ${String(err?.message ?? err).slice(0, 90)}  ${it.e.name}`); }
}
console.log(`${entries.length - bad} of ${entries.length} load (${want.size - entries.length} urls not in a set)`);
process.exit(bad ? 1 : 0);
