#!/usr/bin/env node
/**
 * round9.mjs — the ninth review of the aggregate sets (2026-12-29): XGRIDS' sample scenes are not open.
 *
 *   node scripts/photomesh-search/curation/round9.mjs            # dry run: what would change
 *   node scripts/photomesh-search/curation/round9.mjs --write    # edits splats-world.json, vendor-scans.json and REVIEW.md
 *
 * The owner's decisions of 2026-12-29:
 *   1. the "XGrids all rights reserved" of each scene's manifest is the licence: the 4 scenes round 8 put in splats-world
 *      move to vendor-scans (the vendor demos, non-open; it already holds splat tilesets), licence "All rights reserved
 *      (XGRIDS, stated in each scene's manifest)", provider XGRIDS;
 *   2. the two scenes in a local frame that name a real site are placed there by lon/lat (+ alt), the way Open Heritage
 *      3D's scans are (/stream's &lon=&lat=&alt= placement, on top of the LCC upright frame), marked `placedBy` (by
 *      name, not aligned), and added to vendor-scans: Stanford University (the Main Quad) and Havlíčkovy sady (its
 *      capture is "Prague_pool": the Grotta's fountain pool). From xgrids-placed.jsonl (baked, tiler read). The other
 *      18 stay out.
 *
 * Decisions taken on the set files of commit e90510b3 (round 8); entries matched by url; idempotent.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline, urlKey, readJsonl } from './lib.mjs';
import { setAt, fileAt } from './base.mjs';

const DAY = '2026-12-29', BEFORE9 = 'e90510b3', ROUND8_BASE = '9e22d6bf', DIR = 'scripts/photomesh-search/curation';
const FROM = 'splats-world', TO = 'vendor-scans';
const LICENCE = 'All rights reserved (XGRIDS, stated in each scene\u2019s manifest)';
const isXgrids = (e) => e.provider === 'XGRIDS' && e.format === 'lcc2';
const n = (x) => x.toLocaleString('en-US');

const moved = setAt(BEFORE9, FROM).entries.filter(isXgrids).map((e) => ({ ...e, licence: LICENCE }));
const placed = readJsonl(path.join(here, 'xgrids-placed.jsonl')).map((r) => r.entry);
const ALL = fs.readdirSync(setDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const atBase = new Set(ALL.flatMap((s) => { try { return setAt(BEFORE9, s).entries.map((e) => urlKey(e.url)); } catch { return []; } }));
const adds = placed.filter((e) => !atBase.has(urlKey(e.url)));
console.log(`${FROM} → ${TO}: ${moved.length} XGRIDS scenes (licence: ${LICENCE})`);
console.log(`placed by name, into ${TO}: ${adds.length}`); for (const e of adds) console.log(`  + ${e.name} at ${e.lon}, ${e.lat}, ${e.alt} m`);

const readSet = (set) => {
  const file = path.join(setDir, `${set}.json`), text = fs.readFileSync(file, 'utf8'), eol = text.includes('\r\n') ? '\r\n' : '\n';
  const json = JSON.parse(text), lines = text.split(eol), h = lines.findIndex((l) => /^\s*"entries": \[/.test(l));
  return { file, eol, json, lines, h, body: lines.slice(h + 1, h + 1 + json.entries.length).map((l) => l.replace(/,$/, '')) };
};
const writeSet = (L, head, rows) => {
  const out = [...head, ...rows.map((l, i) => (i < rows.length - 1 ? `${l},` : l)), ...L.lines.slice(L.h + 1 + L.json.entries.length)].join(L.eol);
  if (JSON.parse(out).entries.length !== rows.length) throw new Error(`${L.file}: wrong entry count`);
  fs.writeFileSync(L.file, out);
};

if (args.write) {
  // splats-world: the XGRIDS scenes out; its label back to round 7's (the one before round 8 named them)
  const S = readSet(FROM);
  const keep = S.body.filter((l, i) => !isXgrids(S.json.entries[i]));
  const label7 = fileAt(ROUND8_BASE, `packages/tile-server/aggregate-sets/${FROM}.json`).split(/\r?\n/).find((l) => l.startsWith('  "label": '));
  writeSet(S, S.lines.slice(0, S.h + 1).map((l) => (l.startsWith('  "label": ') ? label7 : l)), keep);

  // vendor-scans: the moved scenes and the two placed by name, after its own entries; the count in its label
  const V = readSet(TO), have = new Set(V.json.entries.map((e) => urlKey(e.url)));
  const rows = [...V.body, ...[...moved, ...adds].filter((e) => !have.has(urlKey(e.url))).map((e) => `    ${inline(e)}`)];
  const before = setAt(BEFORE9, TO).entries.length;
  const head = V.lines.slice(0, V.h + 1).map((l) => (l.startsWith('  "label": ')
    ? l.replace(/\((\d[\d,]*)\)/, `(${n(rows.length)})`).replace(/, not declared open data( \(reviewed)/, (m, r) => (l.includes('XGRIDS') ? m : `, and since ${DAY} XGRIDS' LCC2 sample scenes (all rights reserved; streamed from their zips), not declared open data${r}`))
    : l));
  writeSet(V, head, rows);

  const earlier = fileAt(BEFORE9, `${DIR}/REVIEW.md`).replace(/\r\n/g, '\n').replace(/^# .*$/m, '## Round 8 and earlier, as round8.mjs wrote them on 2026-12-29');
  const md = `# Review of the aggregate sets: round 9 (${DAY}), then rounds 8 to 1

Written by \`round9.mjs\`. Round 9 starts from the sets of commit ${BEFORE9} (round 8).

## Round 9: XGRIDS' scenes are all rights reserved

The owner's decision: the "XGrids all rights reserved" that every scene's manifest carries is the licence. The
${moved.length} scenes round 8 put in \`${FROM}\` move to \`${TO}\` (vendor demos, not open; the set already holds splat
tilesets), licence "${LICENCE}", provider XGRIDS (${FROM}: ${setAt(BEFORE9, FROM).entries.length} → ${setAt(BEFORE9, FROM).entries.length - moved.length}; ${TO}: ${before} → ${before + moved.length + adds.length}).

${moved.map((e) => `- ${e.name}`).join('\n')}

Two of the scenes in a local frame name a real site. They are placed there the way Open Heritage 3D's scans are
(\`lon\`, \`lat\`, \`alt\`: /stream's placement, on top of the LCC upright frame), at the site but not aligned, each with a
\`placedBy\` that says so, and added to \`${TO}\`:

${adds.map((e) => `- ${e.name}: ${e.lat}, ${e.lon}, ${e.alt} m above the ellipsoid. ${e.placedBy}.`).join('\n')}

The other 18 stay out: nothing in their names or files says where they are.

${earlier}`;
  fs.writeFileSync(path.join(here, 'REVIEW.md'), md);
  console.log('written');
}
