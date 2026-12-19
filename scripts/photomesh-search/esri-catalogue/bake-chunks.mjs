#!/usr/bin/env node
/**
 * bake-chunks.mjs — scripts/aggregate-bake-bounds.mjs over staged.json in chunks, with a wall-clock limit per chunk.
 *
 *   node scripts/photomesh-search/esri-catalogue/bake-chunks.mjs --server=http://[::1]:<port> [--work=<dir>] [--parallel=3]
 *     [--staged=<manifest>]   another staged manifest than this folder's staged.json (search6 uses it)
 *
 * One bake of 6,500 layers stalls for hours on a few (a huge tree, a layer in a CRS the server does not read), and
 * writes nothing until the end. Here: chunks of 100 entries, 3 bakes at a time (each at its default concurrency); a
 * chunk past 15 minutes is killed and split into chunks of 10, those into single entries (5 minutes each); an entry
 * that still does not finish is left without bounds (place.mjs drops it: "no bounds"). Baked chunks are kept in the
 * work folder, so a second run only does what is left. Bounds are merged back into staged.json by url.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const opt = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const server = opt('server', null);
if (!server) { console.error('--server=http://[::1]:<port> is required'); process.exit(2); }
const work = path.resolve(opt('work', path.join(here, '.bake-work')));
const PARALLEL = Number(opt('parallel', 3));
fs.mkdirSync(work, { recursive: true });
const stagedFile = path.resolve(opt('staged', path.join(here, 'staged.json')));
const staged = JSON.parse(fs.readFileSync(stagedFile, 'utf8'));

const bakeFile = (file, minutes) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(root, 'scripts/aggregate-bake-bounds.mjs'), file, `--server=${server}`, '--fresh'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  const t = setTimeout(() => p.kill(), minutes * 60000);
  p.on('exit', () => { clearTimeout(t); fs.appendFileSync(path.join(work, 'bake.log'), log); resolve(/entries · baked/.test(log)); });
});
const chunkFile = (name, entries) => {
  const f = path.join(work, `${name}.json`);
  if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify({ label: name, entries: entries.map(({ bounds, ...e }) => e) }, null, 0).replace(/\},\{"format"/g, '},\n{"format"'));
  return f;
};
const isDone = (name) => fs.existsSync(path.join(work, `${name}.done`));
const markDone = (name) => fs.writeFileSync(path.join(work, `${name}.done`), '');

const queue = [];
for (let i = 0; i < staged.entries.length; i += 100) queue.push({ name: `c${String(i).padStart(5, '0')}`, entries: staged.entries.slice(i, i + 100), level: 0 });
const LIMIT = [15, 10, 5], SPLIT = [10, 1];
let active = 0, finished = 0;
await new Promise((resolveAll) => {
  const pump = () => {
    if (!queue.length && !active) return resolveAll();
    while (active < PARALLEL && queue.length) {
      const c = queue.shift();
      if (isDone(c.name)) { finished++; continue; }
      active++;
      bakeFile(chunkFile(c.name, c.entries), LIMIT[c.level]).then((ok) => {
        active--;
        if (ok) { markDone(c.name); finished++; }
        else if (c.level < 2) {
          const n = SPLIT[c.level];
          for (let j = 0; j < c.entries.length; j += n) queue.push({ name: `${c.name}-${c.level + 1}-${j}`, entries: c.entries.slice(j, j + n), level: c.level + 1 });
          console.log(`${c.name}: over ${LIMIT[c.level]} min, split`);
        } else { markDone(c.name); console.log(`${c.name}: timed out, left without bounds (${c.entries[0].name})`); }
        console.log(`chunks done ${finished}, queued ${queue.length}, running ${active}`);
        pump();
      });
    }
    if (!queue.length && !active) resolveAll();   // every chunk was done already
  };
  pump();
});

// merge every baked chunk back, by url
const baked = new Map();
for (const f of fs.readdirSync(work).filter((f) => /^c\d.*\.json$/.test(f))) {
  for (const e of JSON.parse(fs.readFileSync(path.join(work, f), 'utf8')).entries) if (e.bounds) baked.set(e.url, e.bounds);
}
for (const e of staged.entries) { if (baked.has(e.url)) e.bounds = baked.get(e.url); else delete e.bounds; }
staged.boundsBakedAt = staged.footprintsBakedAt = new Date().toISOString();
const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
  : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`
  : JSON.stringify(v);
const { entries, ...head } = staged;
fs.writeFileSync(stagedFile, `${JSON.stringify(head, null, 2).replace(/\n}$/, '')},\n  "entries": [\n${entries.map((e) => '    ' + inline(e)).join(',\n')}\n  ]\n}\n`);
console.log(`merged: ${staged.entries.filter((e) => e.bounds).length} of ${staged.entries.length} with bounds`);
