#!/usr/bin/env node
/**
 * aggregate-probe-gltf.mjs — find the 3D Tiles members of the committed aggregate sets whose tiles carry glTF 1.0,
 * and mark them `"upgrade": true` so /aggregate hands out /3dtiles-tools/tileset.json?tool=upgrade&url=… for them
 * (cesium-native, hence the Blender add-on and Cesium for Unreal/Unity, refuses glTF 1.0: "Only binary glTF version 2
 * is supported, found version 1"; CesiumJS reads it, so the raw URL worked in the viewer).
 *
 *   node scripts/aggregate-probe-gltf.mjs [set names…]   default: every committed manifest + the RESOURCES.md code set
 *     [--write]          add `"upgrade": true` to the glTF 1.0 entries (and drop it from entries now found at 2.0)
 *     [--json=<file>]    the full result rows
 *     [--concurrency=6]
 *
 * One tile per dataset: the tileset.json, then depth-first to the first content (through nested tileset.json), then
 * the first 256 KiB of that tile (b3dm/i3dm/cmpt → the embedded GLB header; .glb; .gltf JSON). Entries that need a
 * secret (vexcel) or a proxy header fail to probe and are left as they are. A local manifest (.local/aggregate-sets/,
 * share links) can be named by path: `node scripts/aggregate-probe-gltf.mjs .local/aggregate-sets/iconem-full.json --write`.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_SETS } from '../packages/tile-server/aggregate-live.js';
import { probeGltfVersion } from '../packages/tile-server/gltf-version.js';

const argv = process.argv.slice(2);
const opt = (n, d) => { const a = argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const write = argv.includes('--write');
const concurrency = Math.max(1, Number(opt('concurrency', 6)) || 6);
const SETS_DIR = fileURLToPath(new URL('../packages/tile-server/aggregate-sets/', import.meta.url));
const named = argv.filter((a) => !a.startsWith('--'));

const files = named.length
  ? named.map((n) => (n.endsWith('.json') ? path.resolve(n) : path.join(SETS_DIR, `${n}.json`)))
  : (await fs.readdir(SETS_DIR)).filter((f) => f.endsWith('.json')).map((f) => path.join(SETS_DIR, f));

const jobs = [];   // { set, entry, file? }
const manifests = new Map();
for (const file of files) {
  const text = await fs.readFile(file, 'utf8');
  const m = JSON.parse(text);
  manifests.set(file, { text, m });
  const set = path.basename(file, '.json');
  for (const e of m.entries ?? []) if ((e.format || '3dtiles') === '3dtiles') jobs.push({ set, entry: e, file });
}
if (!named.length) for (const e of DEMO_SETS.opendata.entries) jobs.push({ set: 'opendata (code)', entry: e });

const rows = [];
let next = 0, done = 0;
const t0 = performance.now();
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (next < jobs.length) {
    const job = jobs[next++];
    const r = await probeGltfVersion(job.entry.url).catch((err) => ({ error: String(err.message || err).slice(0, 140) }));
    rows.push({ set: job.set, name: job.entry.name ?? job.entry.label ?? job.entry.id, url: job.entry.url, job, ...r });
    if (++done % 25 === 0) console.error(`  ${done}/${jobs.length}`);
  }
}));

const order = new Map(jobs.map((j, i) => [j, i]));
rows.sort((a, b) => order.get(a.job) - order.get(b.job));
const pad = (s, n) => String(s ?? '').slice(0, n).padEnd(n);
console.log(`${pad('set', 20)} ${pad('dataset', 46)} ${pad('tile', 5)} ${pad('glb', 4)} ${pad('asset', 6)} note`);
for (const r of rows) {
  if (r.error) { console.log(`${pad(r.set, 20)} ${pad(r.name, 46)} ${pad('-', 5)} ${pad('-', 4)} ${pad('-', 6)} ERROR ${r.error}`); continue; }
  console.log(`${pad(r.set, 20)} ${pad(r.name, 46)} ${pad(r.kind, 5)} ${pad(r.glbVersion ?? '-', 4)} ${pad(r.assetVersion ?? '-', 6)} ${r.depth ? `nested ×${r.depth}` : ''}`);
}
const v1 = rows.filter((r) => r.gltf === 1), v2 = rows.filter((r) => r.gltf === 2), failed = rows.filter((r) => r.error);
console.log(`\n${rows.length} members · glTF 1.0: ${v1.length} · glTF 2.0: ${v2.length} · no glTF (pnts…): ${rows.length - v1.length - v2.length - failed.length}`
  + ` · failed: ${failed.length} · ${((performance.now() - t0) / 1000).toFixed(1)} s`);
for (const r of v1) console.log(`  glTF 1.0  ${r.set} · ${r.name}`);

const out = opt('json');
if (out) await fs.writeFile(out, JSON.stringify(rows.map(({ job, ...r }) => r), null, 2));

if (write) {
  // same layout rules as aggregate-bake-bounds.mjs: one-line-per-entry manifests stay one line per entry
  const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
    : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`
    : JSON.stringify(v);
  const collapse = (txt) => txt.replace(/\[\s*(-?[\d.eE+-]+(?:,\s*-?[\d.eE+-]+)*)\s*\]/g, (_, b) => `[${b.split(/,\s*/).join(', ')}]`);
  const touched = new Set();
  for (const r of rows) {
    if (!r.job.file || r.error) continue;
    const e = r.job.entry;
    if (r.gltf === 1 && e.upgrade !== true) {
      // after `url`, so the flag sits next to what it changes
      const copy = {}; for (const [k, v] of Object.entries(e)) { copy[k] = v; if (k === 'url') copy.upgrade = true; }
      for (const k of Object.keys(e)) delete e[k]; Object.assign(e, copy); touched.add(r.job.file);
    } else if (r.gltf === 2 && e.upgrade) { delete e.upgrade; touched.add(r.job.file); }
  }
  for (const file of touched) {
    const { text, m } = manifests.get(file);
    let txt;
    if (/\n\s*\{ ?"/.test(text)) {
      const { entries, ...head } = m;
      txt = `${JSON.stringify(head, null, 2).replace(/\n}$/, '')},\n  "entries": [\n${entries.map((e) => '    ' + inline(e)).join(',\n')}\n  ]\n}`;
    } else txt = collapse(JSON.stringify(m, null, 2));
    await fs.writeFile(file, text.endsWith('\n') ? txt + '\n' : txt);
    console.log(`wrote ${file}`);
  }
  const code = v1.filter((r) => !r.job.file);
  if (code.length) console.log(`code-set entries at glTF 1.0 (set upgrade: true by hand in aggregate-live.js): ${code.map((r) => r.job.entry.id).join(', ')}`);
}
setTimeout(() => process.exit(0), 100);
