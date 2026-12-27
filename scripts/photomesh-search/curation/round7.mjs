#!/usr/bin/env node
/**
 * round7.mjs — the seventh round of the review (2026-12-27): a density floor for the city lidar, crops of national
 * lidar programmes out, and sample data of capture-hardware makers in.
 *
 *   node scripts/photomesh-search/curation/round7.mjs            # dry run: counts and lists only
 *   node scripts/photomesh-search/curation/round7.mjs --write    # set files, the .jsonl lists, REVIEW.md
 *
 * Run after round6.mjs: every decision is taken on the set files of commit BEFORE7 (round 6 committed), so a second
 * run decides the same; the edits are made on the current files, entry by entry (matched by url). What it does:
 *   1. density floor: the town-, city- and county-wide lidar round 5 kept in open and world and whose density measured
 *      below 16 points/m² (0.25 m spacing) is flagged `regional` (coarse), like the national blocks: out of open and
 *      world, kept in open-regional and world-all. The densities are the ones of density.md (2026-12-26), kept per url
 *      in density.jsonl; the 10 entries that could not be measured are left as they are. Two readings are far too high
 *      (Auckland's "Making Space for Water" layers, 400 and more; Detroit, 307): above the floor either way, unchanged;
 *   2. crops of national or state-wide lidar programmes (IGN LiDAR HD, AHN, PNOA, USGS 3DEP, Maa- ja Ruumiamet, NLS
 *      Finland, swissSURFACE3D, the Environment Agency, LGIA…) are not city data: the ones in open and world, found by
 *      the programme their name, publisher, summary, description, tags or credits name (CROPS below), are dropped
 *      (drops.jsonl round 7) where the programme itself is in our sets (flai's national overviews, lidar-usa's 3DEP and
 *      NOAA archives), and flagged regional where the crop is our only copy of it (ICGC Catalonia, DGT Portugal, ZBGIS
 *      Slovakia, the ACT's territory-wide lidar). Cantabria's own campaigns (each half of the region, flown with
 *      IGN-CNIG) are region-wide blocks rather than crops: flagged regional. A city's own commissioned survey is not a
 *      crop and stays, nor are Maa- ja Ruumiamet's town surveys, a programme's project flown for a county or a city
 *      (a 3DEP work unit) or dense PNOA lidar published whole over a town (CITY_WIDE): kept, then through the density
 *      floor of point 1 like any other entry. Grenada keeps its flag;
 *   3. sample data of capture-hardware makers (work/hardware-vendors, research of 2026-12-26): Wingtra (CC BY 4.0,
 *      open), Phoenix LiDAR Systems and RIEGL (no licence stated: the licence-unknown class) into pointclouds-world and
 *      photomeshes-world, Leica Geosystems' CityMapper-2 meshes (demo terms, through /proxy with the Referer of Leica's
 *      sample viewer, HOST_HEADERS in proxy-live.js) into vendor-meshes. The entries, named, dated where known, with
 *      their bounds baked (aggregate-bake-bounds.mjs) and their tiler read (tilers/tiler-detect.mjs), are in
 *      vendor-samples.jsonl; an entry whose url is already in a set is not added again. XGRIDS' 24 LCC2 scenes are
 *      left out: they are published as zips of an LCC2 tree, which lcc2-live does not read (only a *.lcc2 manifest at
 *      its own address); GeoSLAM's sample Potree host (samples.geoslam.com) no longer resolves;
 *   4. REVIEW.md: round 7 on top, then rounds 6 to 1 as they were written.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline, urlKey, readJsonl } from './lib.mjs';
import { setAt, fileAt } from './base.mjs';
import { featureOf } from './features.mjs';
import { licenceClass, licenceNonCommercial } from '../../../packages/tile-server/aggregate-licence.js';

const DAY = '2026-12-27';
const BEFORE7 = 'b3068c4d';               // round 6, committed
const DIR = 'scripts/photomesh-search/curation';
const FLOOR = 16;
const OPEN_FILES = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'funes', 'small-scans', 'disasters'];
const NON_OPEN_FILES = ['vendor-meshes', 'vendor-scans', 'restricted-meshes', 'aerometrex', 'vexcel'];
const FILES = [...OPEN_FILES, ...NON_OPEN_FILES];     // the sets of `world` (and of `open`, by their licence)
const n = (x) => x.toLocaleString('en-US');
const cls = (l) => (licenceNonCommercial(l) ? 'nc' : licenceClass(l));

// ── 2. crops of national programmes ─────────────────────────────────────────────────────────────────────────
// [programme, test on { e, set, country, t (name, publisher, credits, licence, item title, summary, description, tags,
//  access information) }, our copy of the programme (null: none, the crop is flagged regional)]. First match wins.
const FLAI = 'flai';
const PROGRAMMES = [
  ['IGN LiDAR HD (France)', ({ country, t }) => country === 'FRA' && /lidar ?hd|LIDAR IGN|lidar[^.]{0,40}\bIGN\b|\bIGN\b[^.]{0,40}lidar|LiDAR haute densit|Zone IGN SLPK/i.test(t), `${FLAI}: France — IGN Lidar 2021`],
  ['AHN (Netherlands)', ({ country, t }) => country === 'NLD' && /\bAHN\d?\b|Actueel Hoogtebestand/i.test(t), `${FLAI}: Netherlands — AHN AHN4 2020-2022`],
  ['ICGC lidar (Catalonia)', ({ t }) => /\bICGC\b/.test(t), null],
  ['PNOA / CNIG lidar (Spain)', ({ country, t }) => (country === 'ESP' && /PNOA|CNIG|Nube de puntos del IGN|_IGN\b|Instituto Geogr/i.test(t)) || /\b\d\S? Cobertura\b/.test(t), `${FLAI}: Spain — CNIG Lidar 2008-2015 and 2015-2021`],
  ['USGS 3DEP (United States)', ({ country, t }) => country === 'USA' && /\bUSGS\b|3DEP/i.test(t), 'lidar-usa and lidar-usa-regional: the USGS 3DEP projects'],
  // the 4th field: kept whole (a survey of its own, not a cut of the national scan), the density floor still applies
  ['Maa- ja Ruumiamet ALS (Estonia)', ({ t }) => /Maa-?ameti?\b|Maa- ja Ruumiamet|Maaamet_lidar/i.test(t), `${FLAI}: Estonia — Maa_amet ALS 2008-2023`, 'a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, round 7)'],
  ['NLS Finland laser scanning (MML)', ({ country, t }) => country === 'FIN' && /\bMML\b/.test(t), `${FLAI}: Finland — NLS 05p 2008-2023`],
  ['swissSURFACE3D (swisstopo)', ({ country, t }) => country === 'CHE' && /swiss ?surface|swisstopo/i.test(t), `${FLAI}: Switzerland — swissSURFACE3D 2022, 2023`],
  ['Environment Agency national lidar (England)', ({ country, t }) => country === 'GBR' && /Environment Agency|DEFRA/i.test(t), `${FLAI}: United Kingdom — DEFRA LIDAR 2005-2022`],
  ['LGIA lidar (Latvia)', ({ t }) => /\bLGIA\b/.test(t), `${FLAI}: Latvia — LGIA Lidar 2013-2019`],
  ['DGT LiDAR (Portugal)', ({ country, t }) => country === 'PRT' && /\bDGT\b/.test(t), null],
  ['ZBGIS / ÚGKK lidar (Slovakia)', ({ t }) => /\bZBGIS\b/.test(t), null],
  ['ACT Elevation Acquisition (Australian Capital Territory)', ({ t }) => /ACT Government collected LiDAR|ACT Elevation Acquisition/i.test(t), null],
];
// Read by hand: what a programme's name in the text does not make a crop of it (a test pattern hits a word, or the
// layer is a survey of its own), [name pattern, why it stays]
const NOT_CROPS = [
  [/North Core Banks/, 'a USGS science survey of its own (a pond of North Core Banks, October 2022), not 3DEP'],
  [/Kilauea Volcano July 2018/, 'the USGS emergency survey of Kīlauea’s 2018 eruption (with the State of Hawaii, FEMA, NCALM), whole, not a crop of a 3DEP project; not in lidar-usa'],
];
// Read by hand: a programme's project flown for that county or city (the work unit), or (PNOA) dense lidar over a whole
// town or several, published whole: a survey of the county or city, not a crop. Kept, the density floor still applies.
// Everything else that names a programme (a city clip of a state or multi-county work unit, a campus, a downtown, tiles,
// strips) stays a crop. [name pattern, why it stays]
const CITY_WIDE = [
  [/^Chicago Lidar Color NAIP$/, 'the USGS lidar flown for Cook County (the county’s work unit), not a city clip of a larger project'],
  [/^(SanxenxoThinLasClip|LugoThinLas|Cambre_thinLAS_clip3D|AmesThinLas3) \(colour point cloud\)$|^(Carballo — CarballoNucleoPNOA10 3D|Fene — FeneThinLas2), point cloud$/, 'PNOA over the whole of the town or municipality, published whole by the Xunta de Galicia'],
  [/^LASDataset_Viladecans_lasd /, 'PNOA (CNIG) lidar over the whole of Viladecans, published by the city'],
  [/^Nube puntos Lidar 2015 /, 'PNOA 2015 lidar over the whole of Vigo, published by the city'],
  [/^BARCELONA_LiDAR /, 'CNIG lidar over the whole of Barcelona'],
  [/^LIDAR [23]ª Cobertura$/, 'the second or third PNOA coverage over the whole of Ibiza town'],
];
// Region-wide blocks of a programme, flown by the region itself: flagged regional, like AHN's provinces, not dropped
const REGION_BLOCKS = [
  [/Campaña LiDAR 20(18|23) de Cantabria|LiDAR de Cantabria Campañas de 2012 y 2010/, 'Cantabria’s own lidar campaigns (each half of the region, or the whole of it, flown with IGN-CNIG within PNOA): region-wide blocks of the national programme'],
];

// ── run ─────────────────────────────────────────────────────────────────────────────────────────────────────
const base = new Map(FILES.map((s) => [s, setAt(BEFORE7, s)]));
const density = new Map(readJsonl(path.join(here, 'density.jsonl')).map((r) => [r.url, r]));
const vendor = readJsonl(path.join(here, 'vendor-samples.jsonl'));
const flagged = [], drops = [], kept = [], coarse = [], above = [], unmeasured = [];
const decide = new Map(FILES.map((s) => [s, new Map()]));   // set → Map(url → { regional?, drop? })
const textOf = (f) => [f.e.name, f.e.provider, f.e.attribution, f.e.licence, f.e.scene, f.it?.title, f.it?.snippet, f.it?.description, (f.it?.tags ?? []).join(', '), f.it?.accessInformation].filter(Boolean).join(' || ');
for (const [set, json] of base) {
  const d = decide.get(set);
  for (const e of json.entries) {
    if (e.regional) continue;                               // already out of open and world (Grenada, the national blocks…)
    const f = featureOf(set, e), widthM = f.size.long != null ? Math.round(f.size.long) : null;
    const row = { set, name: e.name, url: e.url, publisher: (e.provider ?? '').replace(/ \(.*$/, ''), widthM, licence: cls(e.licence), round: 7 };
    if (f.kind === 'pointcloud') {
      const t = textOf(f);
      const block = REGION_BLOCKS.find(([re]) => re.test(e.name));
      if (block) { flagged.push({ ...row, reason: block[1], why: 'region-wide block' }); d.set(e.url, { regional: block[1] }); continue; }
      const p = PROGRAMMES.find(([, test]) => test({ e, set, country: e.country, t }));
      const keep = p && (p[3] ?? NOT_CROPS.find(([re]) => re.test(e.name))?.[1] ?? CITY_WIDE.find(([re]) => re.test(e.name))?.[1]);
      if (keep) kept.push({ ...row, programme: p[0], reason: keep, pointsPerM2: density.get(e.url)?.pointsPerM2 ?? null });
      else if (p) {
        if (p[2]) {
          drops.push({ set, name: e.name, url: e.url, category: 'national-crop', reason: `a crop of ${p[0]}, not city data; the programme is in our sets (${p[2]}) (round 7)`, round: 7, kind: f.kind, widthM, org: row.publisher });
          d.set(e.url, { drop: true });
        } else {
          const reason = `a crop of ${p[0]}, not city data, and our only copy of that programme: kept for open-regional and world-all (round 7)`;
          flagged.push({ ...row, reason, why: 'only copy' });
          d.set(e.url, { regional: reason });
        }
        continue;
      }
    }
    const m = density.get(e.url);
    if (!m || m.set !== set) continue;
    if (m.pointsPerM2 == null) { unmeasured.push(row); continue; }
    if (m.pointsPerM2 >= FLOOR) { above.push(row); continue; }
    const reason = `coarse for city lidar: about ${m.pointsPerM2.toFixed(1)} points/m² measured (${m.how.replace(/ ÷ /g, ' / ')}), below the floor of ${FLOOR} points/m² (0.25 m spacing; the owner’s decision, round 7)`;
    coarse.push({ ...row, pointsPerM2: m.pointsPerM2, reason });
    flagged.push({ ...row, reason, why: 'density floor' });
    d.set(e.url, { regional: reason });
  }
}
// the vendor entries, those whose url is in no set at the base commit
const atBase = new Set([...base.values()].flatMap((j) => j.entries.map((e) => urlKey(e.url))));
for (const s of ['flai', 'lidar-usa', 'lidar-usa-regional']) for (const e of setAt(BEFORE7, s).entries) atBase.add(urlKey(e.url));
const adds = vendor.filter((r) => !atBase.has(urlKey(r.entry.url)));
const makerOf = (e) => e.provider.replace(/ \(.*$/, '');

const by = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.set(k, (m.get(k) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };
const fmt = (l) => l.map(([k, v]) => `${k} ${v}`).join(', ');
const progOf = (x) => /a crop of (.+?), not city data/.exec(x.reason)?.[1] ?? '?';
console.log(`density floor: ${coarse.length} flagged regional (${fmt(by(coarse, (x) => x.set))}); ${above.length} at or above ${FLOOR}, ${unmeasured.length} not measured, left as they are`);
console.log(`crops dropped: ${drops.length} (${fmt(by(drops, progOf))})`);
console.log(`crops flagged regional (our only copy): ${flagged.filter((x) => x.why === 'only copy').length} (${fmt(by(flagged.filter((x) => x.why === 'only copy'), progOf))})`);
console.log(`region-wide blocks flagged regional: ${flagged.filter((x) => x.why === 'region-wide block').length}`);
console.log(`programme named, not a crop, kept: ${kept.map((x) => x.name).join('; ')}`);
console.log(`vendor samples added: ${adds.length} (${fmt(by(adds, (r) => `${makerOf(r.entry)} → ${r.set}`))}); already in a set: ${vendor.length - adds.length}`);
if (args.list) for (const x of [...drops.map((x) => ({ ...x, act: 'drop' })), ...flagged.filter((x) => x.why !== 'density floor').map((x) => ({ ...x, act: 'regional' }))]) console.log(`  ${x.act}  ${x.set} | ${x.name} | ${x.org ?? x.publisher} | ${x.reason.slice(0, 90)}`);

// ── write ───────────────────────────────────────────────────────────────────────────────────────────────────
function applyRegional(e, reason) {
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
  const stat = {};
  for (const set of FILES) {
    const d = decide.get(set), incoming = adds.filter((r) => r.set === set);
    if (!d.size && !incoming.length) continue;
    const L = readLines(set), rows = [], here = new Set(L.json.entries.map((e) => urlKey(e.url)));
    let changed = 0, dropped = 0, added = 0;
    L.json.entries.forEach((e, i) => {
      const x = d.get(e.url);
      if (x?.drop) { dropped++; return; }
      const a = x && 'regional' in x ? applyRegional(e, x.regional) : e;
      if (a !== e) changed++;
      rows.push(a === e ? L.body[i].replace(/,$/, '') : `    ${inline(a)}`);
    });
    for (const r of incoming) if (!here.has(urlKey(r.entry.url))) { rows.push(`    ${inline(r.entry)}`); added++; }
    if (!changed && !dropped && !added) continue;
    writeLines(L, rows, L.json.entries.length);
    stat[set] = { changed, dropped, added };
  }
  console.log('set files:', Object.entries(stat).map(([k, v]) => `${k} ${v.changed} flagged${v.dropped ? `, ${v.dropped} dropped` : ''}${v.added ? `, ${v.added} added` : ''}`).join('; ') || 'nothing to change');

  const jsonl = (t) => t.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const at = (f) => jsonl(fileAt(BEFORE7, `${DIR}/${f}`));
  const jl = (f, rows) => fs.writeFileSync(path.join(here, f), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
  jl('drops.jsonl', [...at('drops.jsonl'), ...drops]);
  jl('regional.jsonl', [...at('regional.jsonl'), ...flagged.map(({ why, ...r }) => r)]);

  // ── REVIEW.md ───────────────────────────────────────────────────────────────────────────────────────────
  const cell = (t, max = 110) => String(t ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim().slice(0, max);
  const progRows = by([...drops, ...flagged.filter((x) => x.why === 'only copy')], progOf).map(([p]) => {
    const d = drops.filter((x) => progOf(x) === p), r = flagged.filter((x) => x.why === 'only copy' && progOf(x) === p);
    const copy = PROGRAMMES.find(([name]) => name === p)?.[2];
    return `| ${p} | ${d.length} | ${r.length} | ${copy ?? 'none: the crops are flagged regional'} |`;
  });
  const vendorRows = by(adds, (r) => `${makerOf(r.entry)}|${r.set}|${cls(r.entry.licence)}`).map(([k, v]) => { const [m, s, c] = k.split('|'); return `| ${m} | ${s} | ${v} | ${c} |`; });
  const scenes = (maker) => [...new Set(adds.filter((r) => makerOf(r.entry) === maker).map((r) => r.entry.scene))];
  const earlier = fileAt(BEFORE7, `${DIR}/REVIEW.md`).replace(/\r\n/g, '\n').replace(/^# .*$/m, '## Rounds 6 to 1, as round6.mjs wrote them on 2026-12-26');
  const md = `# Review of the aggregate sets: round 7 (${DAY}), then rounds 6 to 1

Written by \`round7.mjs\`. Round 7 starts from the sets and lists of commit ${BEFORE7} (round 6).

- \`drops.jsonl\`, \`regional.jsonl\`: round 7's rows carry \`round: 7\` (drops: \`category: "national-crop"\`).
- \`density.jsonl\`: the density of each of density.md's 599 entries, and of 3 kept crops measured in round 7 (Võhma, Keila, Kīlauea), per url (points/m², and how it was measured).
- \`vendor-samples.jsonl\`: the ${n(vendor.length)} entries of the capture-hardware makers, baked, with their set.

## Round 7: density floor

The town-, city- and county-wide lidar that round 5 kept in \`open\` and \`world\` and that density.md measured below
${FLOOR} points/m² (0.25 m spacing) is flagged \`regional\` (coarse): out of \`open\` and \`world\`, kept in \`open-regional\`
and \`world-all\`. ${n(coarse.length)} entries (${fmt(by(coarse, (x) => x.set))}); ${n(above.length)} measured at or above the
floor stay; the ${unmeasured.length} not measured are left as they are. Two readings are far too high (Auckland's "Making Space
for Water" layers, 400 and more points/m²; Detroit, 307): above the floor either way, unchanged. The crops of point 2 were
decided first: a crop below the floor is dropped or flagged as a crop, not counted here; a survey that names a programme but
is kept whole (the Estonian towns, the county- and city-wide projects below) goes through the floor like any other entry. The two entries of
\`world-sampler\` among the 283 (Portland, 6.3; São Paulo, 13.3) are not flagged: the sampler is served alone, never by \`open\`
or \`world\`.

<details><summary>The ${n(coarse.length)} entries, by density</summary>

| entry | set | points/m² | publisher |
|---|---|--:|---|
${[...coarse].sort((a, b) => a.pointsPerM2 - b.pointsPerM2).map((x) => `| ${cell(x.name, 80)} | ${x.set} | ${x.pointsPerM2.toFixed(1)} | ${cell(x.publisher, 50)} |`).join('\n')}

</details>

## Round 7: crops of national programmes

A crop of a national or state-wide lidar programme (a cut of IGN LiDAR HD, AHN, PNOA, 3DEP…) is not city data. Each
point cloud of \`open\` and \`world\` was read for the programme its name, publisher, credits, summary, description and
tags name. ${n(drops.length)} are dropped (\`drops.jsonl\`), the programme being in our sets; ${flagged.filter((x) => x.why === 'only copy').length} are our only copy of their
programme and are flagged regional instead. A city's own commissioned survey (Wrocław's, Lille's, Tallinn's own…) is not a
crop and stays. Nor is a programme's project flown for a county or a city (a 3DEP work unit such as Cook County's), nor
Maa- ja Ruumiamet's town surveys (each town flown on its own), nor dense PNOA lidar published whole over a town or several:
they are kept, then the density floor applies. What stays a crop is a cut of a larger project: a city clip of a state or
multi-county work unit, a campus, a downtown, a forest tract, tiles, strips (the owner's decisions of ${DAY}).

| programme | dropped | flagged regional | our copy of the programme |
|---|--:|--:|---|
${progRows.join('\n')}

Region-wide blocks, flagged regional (not crops):

${flagged.filter((x) => x.why === 'region-wide block').map((x) => `- ${x.name} (${x.set})`).join('\n')}

The programme named, but not a crop, kept (${kept.length}; below the floor: flagged coarse):

| entry | set | points/m² | outcome | why it is not a crop |
|---|---|--:|---|---|
${kept.map((x) => `| ${cell(x.name, 80)} | ${x.set} | ${x.pointsPerM2 == null ? 'not measured' : x.pointsPerM2.toFixed(1)} | ${x.pointsPerM2 == null || x.pointsPerM2 >= FLOOR ? 'stays' : 'coarse, regional'} | ${cell(x.reason, 140)} |`).join('\n')}

Grenada's national lidar (\`vendor-scans\`) keeps its regional flag.

<details><summary>Every crop</summary>

| entry | set | publisher | decision |
|---|---|---|---|
${[...drops.map((x) => [x.name, x.set, x.org, `dropped: ${progOf(x)}`]), ...flagged.filter((x) => x.why === 'only copy').map((x) => [x.name, x.set, x.publisher, `regional: ${progOf(x)}`])].sort((a, b) => a[3].localeCompare(b[3]) || a[0].localeCompare(b[0])).map((r) => `| ${cell(r[0], 80)} | ${r[1]} | ${cell(r[2], 50)} | ${r[3]} |`).join('\n')}

</details>

## Round 7: sample data of capture-hardware makers

From the research of 2026-12-26 (\`work/hardware-vendors\`, git-ignored). ${n(adds.length)} entries:

| maker | set | entries | licence class |
|---|---|--:|---|
${vendorRows.join('\n')}

- **Wingtra** (CC BY 4.0, stated on wingtra.com/data-sets): the Triangle Expressway and Uetliberg lidar clouds (Potree 2),
  the Manegg oblique mesh (3D Tiles, 2024-10-07), and a colour lidar cloud of a construction site cut in 32 Potree parts
  (placed near Lafayette, Louisiana, in Louisiana South ftUS; the place is not stated). The ground-only cloud of the
  Triangle Expressway (a class extract) and the 8 clouds of WingtraCLOUD shares (temporary credentials) are left out.
- **Phoenix LiDAR Systems** (no licence stated): 19 sample clouds, ${scenes('Phoenix LiDAR Systems').length} scenes, each of its Potree parts an entry
  (same \`project\` and \`scene\`, so they group): ${adds.filter((r) => makerOf(r.entry) === 'Phoenix LiDAR Systems').length} entries. The Sandy Creek post-flood cloud (RANGER-U240, the page says
  "We're making this dataset publicly available") is a candidate for \`disasters\`: in pointclouds-world for now.
- **RIEGL** (no licence stated): the VZ-600i kinematic scan of the Hallstatt area (2025, I3S); its Q1560 layer duplicates
  one already in the sets and is not added.
- **Leica Geosystems** (demo terms, "AS IS"): the CityMapper-2 meshes of Munich (2020), New York (2021) and Tokyo (2023,
  20 tilesets), in vendor-meshes, through /proxy: the bucket answers only with the Referer of Leica's sample viewer and
  sends no CORS (HOST_HEADERS in proxy-live.js, proxy-host-headers.test.js).
- **XGRIDS**: its 24 LCC2 scenes are zips of an LCC2 tree (the manifest and \`data/3dgs/*.sog\`, deflated); lcc2-live
  reads a \`*.lcc2\` manifest at its own address and does not open zips, so none is added.
- **GeoSLAM** (now FARO): its sample viewers were Potree pages on samples.geoslam.com (archived in 2023); the host no
  longer resolves and geoslam.com redirects to FARO. No public sample found; nothing added.

${earlier}`;
  fs.writeFileSync(path.join(here, 'REVIEW.md'), md);
  console.log('written');
}
