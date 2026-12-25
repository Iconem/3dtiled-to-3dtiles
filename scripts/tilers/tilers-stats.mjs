#!/usr/bin/env node
/**
 * tilers-stats.mjs — which program wrote the tilesets of the aggregate sets, counted for the docs
 * (guide/aggregate-tilers). No network.
 *
 * Reads `tiler` and `tiler_from` on every entry of packages/tile-server/aggregate-sets/*.json (written there by
 * merge-tilers.mjs), and, for the entries that carry no `tiler`, the record of scripts/tilers/aggregate-tilers.json to
 * tell an entry whose files name no program from one that could not be read. Writes
 * apps/docs/public/data/aggregate-tilers.json: per program, its counts by format, by set and by kind of signal.
 *
 *   node scripts/tilers/tilers-stats.mjs
 *   node scripts/tilers/tilers-stats.mjs --out=x.json
 *
 * Counts by format and by signal are of different addresses (an address listed in two sets counts once, in the first
 * set file by name, as the README tables of tiler-detect.mjs --summary do); counts by set are of entries.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SETS_DIR = path.join(ROOT, 'packages/tile-server/aggregate-sets');
const RECORDS = path.join(ROOT, 'scripts/tilers/aggregate-tilers.json');
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const OUT = typeof args.out === 'string' ? path.resolve(args.out) : path.join(ROOT, 'apps/docs/public/data/aggregate-tilers.json');

const UNNAMED = 'not named by the files', UNREAD = 'not read (host down, gone or behind a key)';

/** The kinds of signal, most trusted first; `test` reads the entry's `tiler_from`. */
const KINDS = [
  { key: 'file-names', label: 'File names', note: 'the tile layout only ArcGIS Reality (SURE) writes', test: /^file names/ },
  { key: 'gltf', label: 'glTF generator', note: "asset.generator of the first tile's glTF", test: /^glTF generator$/ },
  { key: 'gltf-last', label: 'glTF generator, last writer', note: 'the tool that wrote the file last, not the tiler', test: /^glTF generator \(last writer/ },
  { key: 'tileset-asset', label: 'Tileset asset', note: 'generator, extras.generator, extras.ion or Esri’s layer name in tileset.json', test: /^tileset asset/ },
  { key: 'i3s-version', label: 'I3S layer version field', note: 'the program’s own name written as the layer’s version (DJI Terra, Melown)', test: /^I3S layer version field/ },
  { key: 'i3s-guid', label: 'I3S GUID (inferred)', note: 'a GUID one program always writes: inferred from the publishers who name a program, not documented', inferred: true, test: /GUID \(inferred/ },
  { key: 'i3s-keys', label: 'I3S layer keys', note: 'a 3DObject layer built by ArcGIS from a feature layer', test: /^I3S layer keys/ },
  { key: 'publisher', label: 'The publisher’s words', note: 'tags, title, summary or description of the public ArcGIS item, or the layer name: what the publisher wrote, not the files', publisher: true, test: /the publisher's words/ },
  { key: 'potree', label: 'Potree metadata', note: 'format version of metadata.json (PotreeConverter 2) or cloud.js (1.x)', test: /^Potree / },
  { key: 'ept', label: 'EPT build metadata', note: 'software and version in ept-build.json or ept.json', test: /^EPT / },
  { key: 'las', label: 'LAS header', note: 'generating software of a COPC file; LASzip DLL is the compression library, the program that called it is not named', test: /^LAS header/ },
  { key: 'sog', label: 'SOG metadata', note: 'asset.generator of meta.json', test: /^SOG / },
];
const kindOf = (from) => KINDS.find((k) => k.test.test(from ?? ''))?.key ?? 'other';

const records = fs.existsSync(RECORDS) ? JSON.parse(fs.readFileSync(RECORDS, 'utf8')) : {};
const files = fs.readdirSync(SETS_DIR).filter((f) => f.endsWith('.json')).sort();

const programs = new Map();         // name → { name, special?, lastWriter?, total, formats, kinds, sets }
const prog = (name, extra = {}) => {
  if (!programs.has(name)) programs.set(name, { name, ...extra, total: 0, formats: {}, kinds: {}, sets: {} });
  return programs.get(name);
};
const inc = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const fromRaw = {};                  // kind → raw tiler_from → addresses
const sets = [];
const seen = new Set();
const formats = new Set();
let entries = 0, checked = null;

for (const f of files) {
  const m = JSON.parse(fs.readFileSync(path.join(SETS_DIR, f), 'utf8'));
  const key = path.basename(f, '.json');
  const row = { key, entries: 0, named: 0, unread: 0 };
  for (const e of m.entries ?? []) {
    if (!e.url) continue;
    entries++; row.entries++;
    const rec = records[e.url];
    if (rec?.checked && (!checked || rec.checked > checked)) checked = rec.checked;
    let p, kind = null;
    if (e.tiler) {
      kind = kindOf(e.tiler_from);
      p = kind === 'gltf-last' ? prog(`${e.tiler} (last writer, not the tiler)`, { lastWriter: true }) : prog(e.tiler);
      row.named++;
    } else if (!rec || /^(not read|skipped)/.test(rec.evidence ?? '')) { p = prog(UNREAD, { special: 'unread' }); row.unread++; }
    else p = prog(UNNAMED, { special: 'unnamed' });
    inc(p.sets, key);
    if (seen.has(e.url)) continue;   // an address in two sets counts once by format and by signal
    seen.add(e.url);
    const fmt = e.format || '3dtiles';
    formats.add(fmt);
    p.total++;
    inc(p.formats, fmt);
    if (kind) { inc(p.kinds, kind); inc(fromRaw[kind] ??= {}, e.tiler_from); }
  }
  sets.push(row);
}

const ORDER = ['3dtiles', 'i3s', 'potree', 'ept', 'copc', 'sog'];
const fmts = [...formats].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
const last = (p) => (p.special === 'unnamed' ? 1 : p.special === 'unread' ? 2 : 0);
const list = [...programs.values()].sort((a, b) => last(a) - last(b) || b.total - a.total || a.name.localeCompare(b.name));
const named = list.filter((p) => !p.special).reduce((s, p) => s + p.total, 0);
const kinds = KINDS.filter((k) => fromRaw[k.key]).map(({ test, ...k }) => ({ ...k,
  total: Object.values(fromRaw[k.key]).reduce((s, x) => s + x, 0),
  from: Object.entries(fromRaw[k.key]).sort((a, b) => b[1] - a[1]) }));
if (fromRaw.other) kinds.push({ key: 'other', label: 'Other', note: '', total: Object.values(fromRaw.other).reduce((s, x) => s + x, 0), from: Object.entries(fromRaw.other) });

const out = {
  generatedAt: new Date().toISOString(),
  checked,
  note: 'Generated by scripts/tilers/tilers-stats.mjs from packages/tile-server/aggregate-sets (tiler, tiler_from) and scripts/tilers/aggregate-tilers.json. Do not edit.',
  addresses: seen.size, entries, named, formats: fmts, kinds, sets, programs: list,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
console.log(`${path.relative(ROOT, OUT)}: ${seen.size} addresses (${entries} entries in ${files.length} sets), ${named} named by ${list.filter((p) => !p.special).length} programs, ${programs.get(UNNAMED)?.total ?? 0} not named, ${programs.get(UNREAD)?.total ?? 0} not read`);
