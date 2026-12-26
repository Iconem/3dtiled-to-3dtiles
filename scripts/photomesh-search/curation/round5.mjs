#!/usr/bin/env node
/**
 * round5.mjs — the fifth round of the review (2026-12-26): the owner narrows round 4's regional flag, drops Madrid's
 * strips of lidar tiles, and moves Capelle aan den IJssel's point cloud out of the open sets.
 *
 *   node scripts/photomesh-search/curation/round5.mjs            # dry run: counts and lists only
 *   node scripts/photomesh-search/curation/round5.mjs --write    # set files, the .jsonl lists, regional.jsonl, REVIEW.md
 *
 * Run after round4.mjs: every decision is taken on the set files of commit BEFORE5 (round 4 committed), so a second
 * run decides the same; the edits are made on the current files, entry by entry (matched by url). What it does:
 *   1. regional, narrower: town-, city- and county-wide lidar stays in open and world (Tokyo, Shizuoka, the Estonian
 *      towns, Strasbourg, Lille, the Polish cities, Riga, Auckland, the US city and county lidar, Saitama's districts…).
 *      `regional` stays only on national or state-wide programmes and on region-wide surveys that are coarse (REGIONAL
 *      below, with the density or the area measured where it could be: points counted in the EPT or the I3S node
 *      pages, divided by the baked footprint). A region-wide survey that is dense (about 10 points/m² or more, or 30 cm
 *      GSD and finer) stays unflagged: Liechtenstein's national lidar (21 points/m²), the PG&E coast survey (11.6).
 *      Every other round-4 flag is taken off (`regional` and `regionalReason` removed);
 *   2. drops: Madrid's strips of lidar tiles (named by their UTM kilometre blocks: extracts of the city's lidar, like
 *      the class extracts the earlier rounds dropped), drops.jsonl round 5;
 *   3. Capelle aan den IJssel: its point cloud states no licence on its item, but the municipality's items say "Alle
 *      rechten voorbehouden" (all rights reserved, its mesh in restricted-meshes since round 1): moved to
 *      restricted-meshes with that text (moves.jsonl, licence-changes.jsonl round 5), as Utrecht's mesh in round 2;
 *   4. REVIEW.md: round 5 on top, then rounds 4 to 1 as they were written.
 * FEMA's imagery-derived event point clouds and Houston's complete_WSL* layers are not flagged (the owner's decision);
 * what they are (events, dates, counts, area, density) is in fema-houston.md, copied into REVIEW.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline } from './lib.mjs';
import { setAt, fileAt } from './base.mjs';
import { featureOf } from './features.mjs';
import { withLicence } from './shared.mjs';
import { licenceClass, licenceNonCommercial } from '../../../packages/tile-server/aggregate-licence.js';

const DAY = '2026-12-26';
const BEFORE5 = 'ffcd2573';               // round 4, committed
const DIR = 'scripts/photomesh-search/curation';
const OPEN_FILES = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'funes', 'small-scans'];
const NON_OPEN_FILES = ['vendor-meshes', 'vendor-scans', 'restricted-meshes', 'aerometrex', 'vexcel'];
const FILES = [...OPEN_FILES, ...NON_OPEN_FILES];
const n = (x) => x.toLocaleString('en-US');
const cls = (l) => (licenceNonCommercial(l) ? 'nc' : licenceClass(l));

// ── 1. regional, narrower ───────────────────────────────────────────────────────────────────────────────────
// [name, provider (null: any), why]. Only entries round 4 flagged are looked at; first match wins. Areas are the
// baked footprints; densities are points counted (EPT `points`, the sum of an I3S layer's node pages) over that area.
const REGIONAL = [
  [/^CLSS national LiDAR/, /^Ministry of Natural Resources and Spatial Planning/, 'Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count'],
  [/^(Western|Eastern) Connecticut Lidar Colorized$/, null, 'Connecticut’s statewide lidar, half of the state (about 7,000 km²), colourised with NAIP'],
  [/^Kent County — Delaware Lidar Colorized$/, /^State of Delaware/, 'Delaware’s statewide lidar (6,500 km², about the whole state), colourised'],
  [/Puntenwolk \(Point cloud\) - /, /^Esri Nederland/, 'AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²)'],
  [/^Grenada_Lidar_Colorized$/, null, 'the national lidar of Grenada (1,160 km², the whole country), colourised'],
  [/^Punktmoln \(colour point cloud\)$/, /^Total Digital/, 'a 137 km cut of the national lidar (1,580 km²)'],
  [/^Bizkaia PNOA 2024/, /^Diputación Foral de Bizkaia/, 'a province-wide block of the national PNOA lidar (Bizkaia, 3,600 km²)'],
  [/^Miami — NOAA NGS Topobathy Lidar Hurricane Irma$/, null, 'NOAA NGS’s post-Hurricane Irma topobathymetric lidar of the Florida coast (686 km long, 79,000 km²)'],
  [/^Portland metro \(Oregon Lidar Consortium 2014\)/, /^NOAA Office for Coastal Management/, 'the Oregon Lidar Consortium’s 2014 survey of the Portland metro counties (10,200 km², 6.3 points/m² counted)'],
  [/^Yakima \/ Benton counties 2015 lidar/, /^NOAA Office for Coastal Management/, 'a two-county survey (Yakima and Benton, 4,000 km², 2.2 points/m² counted)'],
  [/^2021 NI 3D Coastal Survey|^Northern Ireland coastal colour LiDAR \(DAERA 3D Coastal Surv/, /^DAERA/, 'DAERA’s 2021 Northern Ireland 3D Coastal Survey, the coast of the whole province'],
  [/^Galloway colour LiDAR 2022|^Lidar Point Cloud 2023 Stirling and Argyll/, /^Forestry and Land Scotland/, 'Forestry and Land Scotland’s region-wide forest lidar (Galloway 3,800 km²; Stirling and Argyll 4,200 km²)'],
  [/^Basse-Banio — /, null, 'a region-wide topographic point cloud at 0.01 points/m² (counted; 500 to 700 km²)'],
];

// ── 2. Madrid's strips of lidar tiles ───────────────────────────────────────────────────────────────────────
// Named by the UTM kilometre blocks they cut out of the city's lidar: "02_431_4472_433_4471", "438 4474 439 4474 …".
const MADRID_STRIP = /^\d\d_\d{3}_\d{4}_\d{3}_\d{4}\b|^Madrid — \d{3} \d{4} \d{3} \d{4}/;

// ── 3. Capelle aan den IJssel ───────────────────────────────────────────────────────────────────────────────
const CAPELLE = /^Gemeente Capelle aan den IJssel/;
const CAPELLE_LICENCE = {
  licence: 'Gemeente Capelle aan den IJssel: all rights reserved (“Alle rechten voorbehouden. Commercieel hergebruik … is niet toegestaan”, as the municipality’s mesh item states); the point cloud item itself states none (moved to restricted by the owner’s decision of 2026-12-26)',
  source: 'the municipality’s ArcGIS Online items (mesh item licence), read 2026-12-26',
};

// ── run ─────────────────────────────────────────────────────────────────────────────────────────────────────
const base = new Map(FILES.map((s) => [s, setAt(BEFORE5, s)]));
const kept = [], unflagged = [], drops = [], moves = [], relicensed = [], ruleUse = new Map();
const decide = new Map(FILES.map((s) => [s, new Map()]));   // set → Map(url → { regional?: reason | false, drop?, move? })
for (const [set, json] of base) {
  const d = decide.get(set);
  for (const e of json.entries) {
    const prov = e.provider ?? '', f = featureOf(set, e);
    if (/^Ayuntamiento de Madrid/.test(prov) && f.kind === 'pointcloud' && MADRID_STRIP.test(e.name)) {
      const x = { category: 'extract', reason: 'Madrid: a strip of lidar tiles cut from the city’s lidar by UTM kilometre blocks (an extract, like the class extracts dropped before; round 5, the owner’s decision)', round: 5 };
      drops.push({ set, name: e.name, url: e.url, ...x, kind: f.kind, widthM: f.size.long != null ? Math.round(f.size.long) : null, org: 'Ayuntamiento de Madrid' });
      d.set(e.url, { drop: true });
      continue;
    }
    if (CAPELLE.test(prov) && OPEN_FILES.includes(set)) {
      moves.push({ from: set, to: 'restricted-meshes', name: e.name, url: e.url, licence: CAPELLE_LICENCE.licence, round: 5 });
      relicensed.push({ set, name: e.name, url: e.url, from: cls(e.licence), to: cls(CAPELLE_LICENCE.licence), licence: CAPELLE_LICENCE.licence, source: CAPELLE_LICENCE.source, round: 5 });
      d.set(e.url, { move: 'restricted-meshes' });
      continue;
    }
    if (!e.regional) continue;
    const r = REGIONAL.find(([nm, pv]) => nm.test(e.name) && (!pv || pv.test(prov)));
    if (r) { ruleUse.set(r, (ruleUse.get(r) ?? 0) + 1); kept.push({ set, name: e.name, url: e.url, reason: r[2], publisher: prov.replace(/ \(ArcGIS Online.*$/, ''), widthM: Math.round(f.size.long ?? 0), licence: cls(e.licence), round: 5 }); if (e.regionalReason !== r[2]) d.set(e.url, { regional: r[2] }); }
    else { unflagged.push({ set, name: e.name, publisher: prov.replace(/ \(ArcGIS Online.*$/, ''), reason: e.regionalReason }); d.set(e.url, { regional: false }); }
  }
}
const unused = REGIONAL.filter((r) => !ruleUse.get(r)).map((r) => String(r[0]));
const by = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.set(k, (m.get(k) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };
if (relicensed.some((r) => r.to !== 'restricted')) throw new Error('Capelle’s licence text does not read as restricted');

console.log(`regional: ${kept.length} stay flagged (${by(kept, (x) => x.set).map(([k, v]) => `${k} ${v}`).join(', ')}); ${unflagged.length} unflagged`);
console.log(`drops: ${drops.length} (${drops.map((x) => x.name).join('; ')})`);
console.log(`moves: ${moves.length} (${moves.map((x) => `${x.name}: ${x.from} → ${x.to}`).join('; ')})`);
if (unused.length) console.log(`rules that matched nothing: ${unused.join('; ')}`);

// ── write ───────────────────────────────────────────────────────────────────────────────────────────────────
/** The entry with the regional decision applied: the flag before `tiler` / `url` (or its reason replaced), or removed. */
function applyRegional(e, reason) {
  if (reason === false) { if (!('regional' in e) && !('regionalReason' in e)) return e; const { regional, regionalReason, ...rest } = e; return rest; }
  if (e.regional) return e.regionalReason === reason ? e : { ...e, regionalReason: reason };
  const o = {}; let done = false;
  for (const [k, v] of Object.entries(e)) { if (!done && (k === 'tiler' || k === 'url')) { o.regional = true; o.regionalReason = reason; done = true; } o[k] = v; }
  if (!done) { o.regional = true; o.regionalReason = reason; }
  return o;
}
const readLines = (set) => {
  const file = path.join(setDir, `${set}.json`), text = fs.readFileSync(file, 'utf8'), eol = text.includes('\r\n') ? '\r\n' : '\n', json = JSON.parse(text), lines = text.split(eol);
  const h = lines.findIndex((l) => /^\s*"entries": \[/.test(l)), body = lines.slice(h + 1, h + 1 + json.entries.length);
  if (!body.every((l, i) => l.replace(/,$/, '') === `    ${inline(json.entries[i])}`)) throw new Error(`${set}: not one entry per line`);
  return { file, eol, json, lines, h, body };
};
const writeLines = ({ file, eol, json, lines, h }, rows, before) => {
  let head = lines.slice(0, h + 1);
  if (rows.length !== before) head = head.map((l) => (l.startsWith('  "label": ') && l.includes(`(${n(before)})`) ? l.replace(`(${n(before)})`, `(${n(rows.length)})`) : l));
  const out = [...head, ...rows.map((l, i) => (i < rows.length - 1 ? `${l},` : l)), ...lines.slice(h + 1 + json.entries.length)].join(eol);
  if (JSON.parse(out).entries.length !== rows.length) throw new Error(`${file}: wrote the wrong number of entries`);
  fs.writeFileSync(file, out);
};
if (args.write) {
  const stat = {}, incoming = new Map();   // set → entries moved in
  for (const set of FILES) {
    const d = decide.get(set); if (!d.size) continue;
    const L = readLines(set), rows = [];
    let changed = 0, dropped = 0, moved = 0;
    L.json.entries.forEach((e, i) => {
      const x = d.get(e.url);
      if (x?.drop) { dropped++; return; }
      if (x?.move) {
        moved++;
        const { regional, regionalReason, ...rest } = e;
        const m = withLicence(rest, CAPELLE_LICENCE);
        if (!incoming.has(x.move)) incoming.set(x.move, []);
        incoming.get(x.move).push(m);
        return;
      }
      const a = x && 'regional' in x ? applyRegional(e, x.regional) : e;
      if (a !== e) changed++;
      rows.push(a === e ? L.body[i].replace(/,$/, '') : `    ${inline(a)}`);
    });
    if (!changed && !dropped && !moved) continue;
    writeLines(L, rows, L.json.entries.length);
    stat[set] = { changed, dropped, moved };
  }
  for (const [set, list] of incoming) {
    const L = readLines(set), have = new Set(L.json.entries.map((e) => e.url));
    const rows = [...L.body.map((l) => l.replace(/,$/, '')), ...list.filter((e) => !have.has(e.url)).map((e) => `    ${inline(e)}`)];
    if (rows.length === L.json.entries.length) continue;
    writeLines(L, rows, L.json.entries.length);
    stat[set] = { ...(stat[set] ?? { changed: 0, dropped: 0, moved: 0 }), in: rows.length - L.json.entries.length };
  }
  console.log('set files:', Object.entries(stat).map(([k, v]) => `${k} ${v.changed} changed${v.dropped ? `, ${v.dropped} dropped` : ''}${v.moved ? `, ${v.moved} moved out` : ''}${v.in ? `, ${v.in} moved in` : ''}`).join('; ') || 'nothing to change');

  const jsonl = (t) => t.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const at = (file) => jsonl(fileAt(BEFORE5, `${DIR}/${file}`));
  const jl = (file, rows) => fs.writeFileSync(path.join(here, file), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
  jl('drops.jsonl', [...at('drops.jsonl'), ...drops]);
  jl('moves.jsonl', [...at('moves.jsonl'), ...moves]);
  jl('licence-changes.jsonl', [...at('licence-changes.jsonl'), ...relicensed]);
  jl('regional.jsonl', kept);

  // ── REVIEW.md ───────────────────────────────────────────────────────────────────────────────────────────
  const cell = (t, max = 110) => String(t ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim().slice(0, max);
  const report = fs.readFileSync(path.join(here, 'fema-houston.md'), 'utf8').replace(/^<!--.*?-->\s*/s, '').trim();
  const groups = by(unflagged, (x) => `${x.publisher}|${x.reason}`).map(([k, v]) => { const [pub, reason] = k.split('|'); return { pub, reason, v }; });
  const earlier = fileAt(BEFORE5, `${DIR}/REVIEW.md`).replace(/\r\n/g, '\n').replace(/^# .*$/m, '## Rounds 4 to 1, as round4.mjs wrote them on 2026-12-26 (round 4’s regional flags narrowed by round 5)');
  const md = `# Review of the aggregate sets: round 5 (${DAY}), then rounds 4 to 1

Written by \`round5.mjs\`. Round 5 starts from the sets and lists of commit ${BEFORE5} (round 4).

- \`regional.jsonl\`: the ${n(kept.length)} entries that stay \`regional\`, each with its reason (round 4's list of 629 is in ${BEFORE5}).
- \`drops.jsonl\`, \`moves.jsonl\`, \`licence-changes.jsonl\`: round 5's rows carry \`round: 5\`.

## Round 5: regional lidar, narrower

The owner keeps town-, city- and county-wide lidar in \`open\` and \`world\`: it is the kind of data the sets are for.
\`regional\` stays only on national or state-wide programmes and on region-wide surveys that are coarse; a region-wide
survey that is dense (about 10 points/m² or more, or 30 cm GSD and finer) stays unflagged. Densities are points counted
(an EPT's \`points\`, the sum of an I3S layer's node pages) over the baked footprint.

${n(kept.length)} stay flagged: ${by(kept, (x) => x.set).map(([k, v]) => `${k} ${v}`).join(', ')}.

| entry | set | licence | why |
|---|---|---|---|
${kept.sort((a, b) => b.widthM - a.widthM).map((x) => `| ${cell(x.name, 70)} | ${x.set} | ${x.licence} | ${cell(x.reason, 160)} |`).join('\n')}

Unflagged: ${n(unflagged.length)} (back in \`open\` or \`licence-unknown\`, and \`world\`), by publisher and round 4's reason:

| publisher | entries | round 4's reason |
|---|--:|---|
${groups.map((g) => `| ${cell(g.pub, 60)} | ${g.v} | ${cell(g.reason, 140)} |`).join('\n')}

Kept unflagged though region-wide, being dense or not a programme block: Liechtenstein's national lidar (2018/2019
and 2024, about 21 points/m² counted, 275 km²), the PG&E Diablo Canyon / San Simeon coast survey (11.6 points/m²), the
Sonoma County survey (7.8 points/m², one county), Ishikawa's colour point clouds of the Noto peninsula (2024
earthquake), the Golden Gate 2010 lidar and Canterbury's Ashburton survey (one area each, density not readable).

## Round 5: Madrid's strips of lidar tiles

${drops.length} dropped: point clouds cut from the city's lidar by UTM kilometre blocks, extracts like the class extracts
the earlier rounds dropped.

${drops.map((x) => `- ${x.name} (${x.set}, ${n(Math.round((x.widthM ?? 0) / 100) / 10)} km)`).join('\n')}

## Round 5: Capelle aan den IJssel

${moves.map((x) => `- ${x.name}: ${x.from} → ${x.to}`).join('\n')}

Its item states no licence; the municipality's mesh item (in \`restricted-meshes\` since round 1) says "Alle rechten
voorbehouden. Commercieel hergebruik … is niet toegestaan". Moved by the owner's decision, as Utrecht's mesh was in
round 2.

${report}

${earlier}`;
  fs.writeFileSync(path.join(here, 'REVIEW.md'), md);
  console.log('written');
}
