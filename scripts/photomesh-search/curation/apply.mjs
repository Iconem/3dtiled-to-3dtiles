#!/usr/bin/env node
/**
 * apply.mjs — step 5: write the review into the set files (2026-12-22).
 *
 *   node scripts/photomesh-search/curation/apply.mjs            # dry run: counts only
 *   node scripts/photomesh-search/curation/apply.mjs --write    # set files, drops.jsonl, unsure.jsonl, REVIEW.md
 *
 * For every entry of every set: relevance.mjs says keep, unsure or drop; licence.mjs gives the licence text. A dropped
 * entry leaves its set and goes to drops.jsonl. A kept entry of an open set whose licence is now a restricting term
 * moves to vendor-meshes / vendor-scans (a vendor's or Esri's demo, a vendor's copyright) or restricted-meshes (a
 * public body's restricting terms); openheritage3d keeps its CC BY-NC scans (the owner's decision of 2026-12-20). Lines that do not change stay byte for byte; a set's label gets its new count and its note one sentence.
 * Run once on the sets of commit db4f3c7a: a second run reads the files it wrote and finds nothing more to move.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline, urlKey } from './lib.mjs';
import { review } from './relevance.mjs';
import { licenceFor } from './licence.mjs';
import { licenceClass } from '../../../packages/tile-server/aggregate-licence.js';

const OPEN_SETS = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'lidar-usa'];
const UNTOUCHED = new Set(['aerometrex', 'vexcel', 'funes', 'world-sampler']);     // class of the whole set, or a hand-made sampler
const VENDOR_TEXT = /vendor demo|esri (staff )?demo|commercial imagery|G-?141|master licen[cs]e|sales|licensed to esri|confidential/i;
const n = (x) => x.toLocaleString('en-US');

/** The pretty layout of five set files: two-space JSON with arrays of numbers on one line. */
const flat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'number' || (Array.isArray(x) && x.every((y) => typeof y === 'number')));
const pretty = (v, ind = '') => flat(v) ? inline(v)
  : Array.isArray(v) ? (v.length ? `[\n${v.map((x) => `${ind}  ${pretty(x, `${ind}  `)}`).join(',\n')}\n${ind}]` : '[]')
  : v && typeof v === 'object' ? `{\n${Object.entries(v).map(([k, x]) => `${ind}  ${JSON.stringify(k)}: ${pretty(x, `${ind}  `)}`).join(',\n')}\n${ind}}`
  : JSON.stringify(v);

function load(set) {
  const file = path.join(setDir, `${set}.json`), text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n', lines = text.split(eol), json = JSON.parse(text);
  const h = lines.findIndex((l) => /^\s*"entries": \[/.test(l));
  const body = lines.slice(h + 1, h + 1 + json.entries.length);
  const oneline = body.every((l) => /^    \{ .* \},?$/.test(l));
  const same = oneline || pretty(json).replace(/\n/g, eol) === text.replace(/(\r?\n)+$/, '');
  if (!same) console.error(`${set}: pretty layout not reproduced (left alone unless it changes)`);
  return { set, file, eol, json, oneline, head: lines.slice(0, h + 1), body: oneline ? body.map((l) => l.replace(/,$/, '')) : null, tail: oneline ? lines.slice(h + 1 + json.entries.length) : null, endNl: text.endsWith(eol) };
}

function withLicence(e, L) {
  const out = {}; let done = false;
  const put = () => { out.licence = L.licence; if (L.source) out.licenceSource = L.source; done = true; };
  for (const [k, v] of Object.entries(e)) {
    if (k === 'licenceSource') continue;
    if (k === 'licence') { put(); continue; }
    if (!done && !('licence' in e) && (k === 'provider' || k === 'attribution' || k === 'url')) put();
    out[k] = v;
  }
  if (!done) put();
  return out;
}

const R = review();
const files = new Map();
const byKey = new Map();          // set → results in file order
for (const r of R) (byKey.get(r.f.set) ?? byKey.set(r.f.set, []).get(r.f.set)).push(r);
for (const set of byKey.keys()) files.set(set, load(set));

const drops = [], unsure = [], moves = [], stats = {};
const st = (set) => (stats[set] ??= { before: 0, dropped: 0, movedOut: 0, movedIn: 0, relicensed: 0, cls0: { open: 0, restricted: 0, unknown: 0 }, cls1: { open: 0, restricted: 0, unknown: 0 } });
const keptLines = new Map([...files.keys()].map((s) => [s, []]));     // set → [{ line | entry }]
const urls = new Map([...files.keys()].map((s) => [s, new Set()]));
const row = (r, extra) => ({ set: r.f.set, name: r.f.e.name, url: r.f.e.url, ...extra, kind: r.f.kind, widthM: r.f.size?.long != null ? Math.round(r.f.size.long) : null, owner: r.f.it?.owner ?? r.f.e.provider ?? null });

for (const [set, rs] of byKey) {
  const F = files.get(set);
  rs.forEach((r, i) => {
    const s = st(set); s.before++;
    const c0 = licenceClass(r.f.e.licence); s.cls0[c0]++;
    if (r.decision === 'drop') { s.dropped++; drops.push(row(r, { category: r.category, reason: r.reason ?? r.why })); return; }
    const L = UNTOUCHED.has(set) ? { licence: r.f.e.licence, cls: c0, changed: false } : licenceFor(r.f);
    const e = L.changed ? withLicence(r.f.e, L) : r.f.e;
    if (L.changed) s.relicensed++;
    if (r.decision === 'unsure') unsure.push(row(r, { reason: r.reason ?? r.why }));
    let dest = set;
    if (OPEN_SETS.includes(set) && L.cls === 'restricted') {
      const scan = r.f.kind === 'pointcloud' || r.f.kind === 'splat';
      dest = VENDOR_TEXT.test(L.licence) ? (scan ? 'vendor-scans' : 'vendor-meshes') : 'restricted-meshes';
    }
    if (dest !== set) { s.movedOut++; moves.push({ r, e, dest, L }); return; }
    s.cls1[L.cls]++;
    urls.get(set).add(urlKey(e.url));
    keptLines.get(set).push(L.changed || !F.oneline ? { entry: e } : { line: F.body[i] });
  });
}
for (const { r, e, dest, L } of moves) {
  if (urls.get(dest).has(urlKey(e.url))) { st(r.f.set).movedOut--; st(r.f.set).dropped++; drops.push(row(r, { category: 'twin', reason: `already in ${dest} (same service)` })); continue; }
  urls.get(dest).add(urlKey(e.url));
  keptLines.get(dest).push({ entry: e }); st(dest).movedIn++; st(dest).cls1[L.cls]++;
}

// ---- report
const cats = [...new Set(drops.map((d) => d.category))].sort();
const table = [`| set | before | ${cats.join(' | ')} | dropped | moved out | moved in | after |`, `|---|--:|${cats.map(() => '--:').join('|')}|--:|--:|--:|--:|`];
const tot = { before: 0, dropped: 0, out: 0, in: 0, after: 0 };
for (const set of [...byKey.keys()].sort()) {
  const s = st(set), after = keptLines.get(set).length;
  if (!s.dropped && !s.movedOut && !s.movedIn) continue;
  table.push(`| ${set} | ${n(s.before)} | ${cats.map((c) => drops.filter((d) => d.set === set && d.category === c).length || '').join(' | ')} | ${s.dropped || ''} | ${s.movedOut || ''} | ${s.movedIn || ''} | ${n(after)} |`);
}
table.push(`| **all sets** | ${n(R.length)} | ${cats.map((c) => drops.filter((d) => d.category === c).length).join(' | ')} | ${n(drops.length)} | ${moves.length} | | ${n(R.length - drops.length)} |`);
const lic = ['| set | open | not open | unknown | → open | not open | unknown |', '|---|--:|--:|--:|--:|--:|--:|'];
const sum = [0, 0, 0, 0, 0, 0];
for (const set of [...byKey.keys()].sort()) {
  const s = st(set), v = [s.cls0.open, s.cls0.restricted, s.cls0.unknown, s.cls1.open, s.cls1.restricted, s.cls1.unknown];
  v.forEach((x, i) => { sum[i] += x; });
  lic.push(`| ${set} | ${v.map(n).join(' | ')} |`);
}
lic.push(`| **all sets** | ${sum.map(n).join(' | ')} |`);
console.log(table.join('\n')); console.log(lic.join('\n'));
console.log(`drops ${drops.length}, moves ${moves.length}, unsure kept ${unsure.length}, licence texts rewritten ${Object.values(stats).reduce((a, s) => a + s.relicensed, 0)}`);

if (args.write) {
  for (const [set, F] of files) {
    const s = st(set), items = keptLines.get(set), after = items.length;
    if (!s.dropped && !s.movedOut && !s.movedIn && !s.relicensed) continue;
    const json = F.json;
    let label = json.label;
    if (after !== s.before) label = label.includes(n(s.before)) ? label.replace(n(s.before), n(after)) : label;
    const bits = [];
    if (s.dropped) bits.push(`${n(s.dropped)} entries removed (works and engineering surveys, tests, objects, twins, scans under 20 m…: each one with its reason in scripts/photomesh-search/curation/drops.jsonl)`);
    if (s.movedOut) bits.push(`${n(s.movedOut)} with restricting terms moved to the non-open sets`);
    if (s.movedIn) bits.push(`${n(s.movedIn)} entries with restricting terms came from the open sets`);
    if (s.relicensed) bits.push(`${n(s.relicensed)} licence texts written again from the items’ terms, credits and organisations`);
    const note = `${json.note ? `${json.note} ` : ''}Review of 2026-12-22 (scripts/photomesh-search/curation): ${bits.join('; ')}.`;
    if (F.oneline) {
      const head = F.head.map((l) => {
        if (l === `  "label": ${JSON.stringify(json.label)},`) return `  "label": ${JSON.stringify(label)},`;
        if (json.note && l === `  "note": ${JSON.stringify(json.note)},`) return `  "note": ${JSON.stringify(note)},`;
        return l;
      });
      if (!json.note) head.splice(head.length - 1, 0, `  "note": ${JSON.stringify(note)},`);
      if (!head.some((l) => l.includes('Review of 2026-12-22'))) throw new Error(`${set}: note line not found`);
      const body = items.map((x, i) => `${x.line ?? `    ${inline(x.entry)}`}${i < items.length - 1 ? ',' : ''}`);
      fs.writeFileSync(F.file, [...head, ...body, ...F.tail].join(F.eol));
    } else {
      const out = {};
      for (const [k, v] of Object.entries(json)) { if (k === 'entries' && !('note' in json)) out.note = note; out[k] = k === 'label' ? label : k === 'note' ? note : k === 'entries' ? items.map((x) => x.entry) : v; }
      fs.writeFileSync(F.file, pretty(out).replace(/\n/g, F.eol) + (F.endNl ? F.eol : ''));
    }
    JSON.parse(fs.readFileSync(F.file, 'utf8'));
  }
  const big = (a, b) => (b.widthM ?? 0) - (a.widthM ?? 0);
  fs.writeFileSync(path.join(here, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
  fs.writeFileSync(path.join(here, 'unsure.jsonl'), unsure.sort(big).map((d) => JSON.stringify(d)).join('\n') + '\n');
  fs.writeFileSync(path.join(here, 'moves.jsonl'), moves.map(({ r, dest, L }) => JSON.stringify({ from: r.f.set, to: dest, name: r.f.e.name, url: r.f.e.url, licence: L.licence })).join('\n') + '\n');
  const cell = (t) => String(t ?? '').replace(/\|/g, '/').slice(0, 110);
  const list = (rows, cols) => [`| ${cols.join(' | ')} |`, `|${cols.map(() => '---').join('|')}|`, ...rows.map((d) => `| ${cols.map((c) => cell(c === 'width' ? (d.widthM != null ? `${n(d.widthM)} m` : '') : d[c])).join(' | ')} |`)].join('\n');
  fs.writeFileSync(path.join(here, 'REVIEW.md'), `# Review of 2026-12-22: licence and relevance of every entry

Written by \`apply.mjs\`. Every removed entry is in \`drops.jsonl\`, every entry kept with a doubt in \`unsure.jsonl\`
(largest first), every entry moved to a non-open set in \`moves.jsonl\`.

## Relevance: entries removed, by set and reason

${table.join('\n')}

## Licence class per set, before → after

Before: the sets of commit db4f3c7a under the rule of that commit's texts. After: the entries left in each set.

${lic.join('\n')}

## The 50 largest removed entries

${list([...drops].sort(big).slice(0, 50), ['set', 'name', 'width', 'category', 'reason', 'owner'])}

## 50 entries kept with a doubt (the largest; ${n(unsure.length)} in all, in unsure.jsonl)

${list(unsure.slice(0, 50), ['set', 'name', 'width', 'reason', 'owner'])}
`);
}
