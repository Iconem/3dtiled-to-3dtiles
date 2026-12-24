#!/usr/bin/env node
/**
 * round3.mjs — the third round of the review (2026-12-24): licences found outside the items, a few works surveys
 * that are real sites, and the review lists with a viewer link per entry.
 *
 *   node scripts/photomesh-search/curation/round3.mjs            # dry run: counts only
 *   node scripts/photomesh-search/curation/round3.mjs --write    # set files, the .jsonl lists, REVIEW.md
 *
 * It always starts from the sets and lists of round 2's commit (base.mjs ROUND2), so it can be run again and gives
 * the same files. Run it after round2.mjs when both are run. What it does:
 *   1. licence: an entry that states nothing takes the terms round 3 found for its publisher (org-terms.json, records
 *      with `round: 3`): an ArcGIS Online organisation's terms for all its open data, or what a publisher's own viewer
 *      or the national catalogue says of that very model (records with `host`). Each with its source URL;
 *   2. place: an entry of an open set whose terms now restrict use moves to restricted-meshes; one of a non-open set
 *      whose licence is now open moves to the matching open set (round 2's rule);
 *   3. works surveys: the entries of RESTORE (named places among the removed works surveys, read publisher by
 *      publisher) come back to the set they were in, with their licence and names treated as round 2 did;
 *   4. REVIEW.md: round 3's counts and three lists, each entry with a link that opens it in the demo viewer.
 * small-scans keeps every entry: the composite sets take them by licence class (aggregate-live.js), no entry is copied.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline, urlKey, isAgol, innerUrl, strip } from './lib.mjs';
import { ROUND1, ROUND2, BEFORE, setNamesAt, setAt, textAt, fileAt } from './base.mjs';
import { featureOf } from './features.mjs';
import { licenceFor } from './licence.mjs';
import { orgTerms, hostTerms, hostTermFor, orgLicence } from './org-terms.mjs';
import { load, pretty, withLicence, scrub, EMAIL } from './shared.mjs';
import { licenceClass, licenceNonCommercial } from '../../../packages/tile-server/aggregate-licence.js';

const DAY = '2026-12-24';
const DIR = 'scripts/photomesh-search/curation';
const OPEN_FILES = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'lidar-usa', 'funes'];
const NON_OPEN_FILES = ['vendor-meshes', 'vendor-scans', 'restricted-meshes'];
const VENDOR_TEXT = /vendor demo|esri (staff )?demo|commercial imagery|G-?141|master licen[cs]e|sales|licensed to esri|confidential/i;
const n = (x) => x.toLocaleString('en-US');
const cls = (l) => (licenceNonCommercial(l) ? 'nc' : licenceClass(l));
const jsonl = (text) => text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const at2 = (file) => jsonl(fileAt(ROUND2, `${DIR}/${file}`));
const openHome = (f) => f.kind === 'splat' ? 'splats-world' : f.kind === 'pointcloud' ? (f.arcgis && isAgol(f.e.url) ? (f.e.pointAttributes ? 'esri-pointclouds-intensity' : 'esri-pointclouds') : 'pointclouds-world') : f.kind === 'buildings' ? 'buildings-3d' : f.arcgis && isAgol(f.e.url) ? 'esri-sites' : 'photomeshes-world';

// ── works surveys that are real sites ───────────────────────────────────────────────────────────────────────
// [publisher (its name in drops.jsonl, or its organisation id), the names that come back, what they are]
const RESTORE = [
  [/^DX JAPAN/, /加茂水族館|月山高原ひまわり畑|土門拳記念館|松ヶ岡開墾場|yudonosan/i, 'named places of Tsuruoka and Sakata: an aquarium, a museum, a historic farm, Mount Yudono'],
  [/^Profiling Evil/, /USCapitol/i, 'the United States Capitol'],
  [/^Digital E Consulting/, /Normandie Isle|Shorecrest 3D|East Little Havana|Wynwood|NVB V3/i, 'Miami districts, each a whole neighbourhood'],
  [/poOcx60xJtGtoR7g/, /poza azul|pozas azules|dunas v2|becerra v4|mezquites rio2b/i, 'the pools and dunes of Cuatro Ciénegas'],
  [/^Nearmap/, /Pittsburgh Downtown|Epcot|Utah Capitol|USCapitol|StatueOfLiberty|GriffithObservatory/i, 'landmarks and a downtown'],
  [/^Ridge and Partners/, /UWE ?FrenchayCampus|UWEGlensideCampus|CoalshawGreenPark/i, 'two university campuses and a park'],
  [/0muVxdtgxSmTME3d/, /BKK Point Cloud 3D/i, 'central Bangkok (Pathum Wan), over a kilometre wide'],
  [/7cCya5lpv5CmFJHv/, /Munich Mesh 5cm/i, 'a Munich city mesh; its six other Munich meshes and point clouds stay removed (look: they may be the same flight)'],
];
// publishers whose drops may hold more real sites: flagged for the owner, nothing restored
const FLAG = [
  [/KUQ8Tv4RZ9auEdRi/, 'its "North Devon" tiles may be one coast survey cut in tiles: look before restoring'],
  [/11d3pK26AR5cueFZ/, 'Bryggepromenaden and Tistedalen (Halden) are named places among its planning scans'],
  [/^ARQI Solutions/, 'Mara Talek is a named place (Maasai Mara); the others are plots'],
  [/KW17JmMsgLshtD2K/, 'Hacienda Santa Teresa is a named estate; the others are plots'],
];
const restoreOf = (d) => d.category === 'works-survey' && RESTORE.find(([org, name]) => (org.test(d.org ?? '') || org.test(d.url)) && name.test(d.name));

// ── class extracts: cut from a public lidar programme, or from the publisher's own scan ─────────────────────
// [publisher, 'public' | 'own', why]. Read publisher by publisher from the titles, summaries and footprints.
const EXTRACT = [
  [/wDLeIqfs18hKdUWd/, 'public', 'county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer'],
  [/QCty4ZXRXx9qyVVL/, 'public', 'subsets of public lidar (USGS, state, county and city collections), one class kept'],
  [/^Sweco Norge|^Asplan Viak|^Norconsult|^Geodata|^RambollGlobal|^Min kommune|^Statens vegvesen|^Fredensborg Fritid|^Bymiljøetaten|11d3pK26AR5cueFZ/, 'public', 'Norway: a class cut from the national lidar (Kartverket\'s "Laserdatamosaikk" / NDH projects) for a planning project'],
  [/^Kangasala|^Vantaan kaupunki|^Esri Finland/, 'public', 'Finland: vegetation cut from the city\'s or the national lidar for a plan area'],
  [/^Chesapeake Geoplatform|^City of Red Wing/, 'public', 'classes cut from county-wide public lidar'],
  [/PVmjzzOU2FGQqnst/, 'public', 'Hong Kong: a class of the government\'s territory-wide lidar (CSDI)'],
  [/^University of Amsterdam/, 'public', 'power lines over 3 km, most likely from the national lidar (AHN)'],
  [/^Tend Tree|wdgKFvvZvYZ3Biji/, 'public', 'a class of a city or district council\'s lidar'],
  [/^North Carolina Department of Transportation/, 'public', 'bridges from the state\'s 2014-2017 lidar collection'],
  [/^UNI-MS|dZfTTPDQrvxsReNS|^Limfjordsrådet|gQRywaGfHWDDVIqO|tIXNvLw6bzMyLMS6/, 'public', 'a class over a plan area, most likely from the national or state lidar (none is named)'],
  [/^Esri Imagery Virtual Team/, 'public', 'Grenada: wires and poles over the island\'s lidar', /Saint/],
  [/^Cooperative Network Services/, 'own', 'street assets (poles, hydrants, signs, cabinets) from its own mobile mapping'],
  [/s3nI0hogMSSOtyW5|^Esri Sverige/, 'own', 'one site scanned and cut by class (houses, poles, cranes, a ship)'],
  [/^NiX|^ESRIジャパン|^Southern Drone/, 'own', 'a drone survey of one site, cut by class'],
  [/r63sBl0cMpnKIoeW|^Esri Australia/, 'own', 'a power line corridor scan'],
];
function extractKind(d, text) {
  for (const [org, kind, why, name] of EXTRACT) if ((org.test(d.org ?? '') || org.test(d.url)) && (!name || name.test(d.name))) {
    const named = kind === 'public' ? /county|\bco\b|usgs|\bndh\b|mosaikk|naip|csdi|qldc|crcog|collection|kaupungin|kilometri|fairfaxco|douglasco|cityof|oregonmetro/i.test(text) : /uav|drone|ドローン|3d scan|ssab|las dataset|corridor/i.test(text);
    return { kind, why, basis: named ? 'named in its title or summary' : 'read from the publisher and the footprint' };
  }
  return { kind: 'own', why: 'no lidar programme named and a footprint the size of one project', basis: 'read from the publisher and the footprint' };
}

// ── viewer link, as scripts/aggregate-sources-stats.mjs builds a dataset's ──────────────────────────────────
const VIEWER = 'https://demo.3dtiled.iconem.com', MIDDLEWARE = 'https://3dtiled.iconem.com';
function childUrl(e) {
  const fmt = e.format || '3dtiles';
  if (fmt === '3dtiles' && e.share) return `${MIDDLEWARE}/vendor/${e.share.vendor}/${encodeURIComponent(e.share.id)}/${String(e.share.path).split('/').map(encodeURIComponent).join('/')}`;
  if (fmt === '3dtiles') return e.proxy ? `${MIDDLEWARE}/proxy?url=${encodeURIComponent(e.url)}` : e.url;
  const place = Number.isFinite(e.lon) && Number.isFinite(e.lat) ? `&lon=${e.lon}&lat=${e.lat}` + (e.alt != null ? `&alt=${e.alt}` : '') + (e.heading != null ? `&heading=${e.heading}` : '') : '';
  const params = Object.entries(e.params ?? {}).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
  return `${MIDDLEWARE}/stream/tileset.json?format=${encodeURIComponent(fmt)}&url=${encodeURIComponent(e.url)}&cache=none` + (e.crs ? `&crs=${encodeURIComponent(e.crs)}` : '') + place + params;
}
const viewer = (e) => `${VIEWER}/?renderer=3dtrjs&load=${encodeURIComponent(childUrl(e))}`;

// ── the entry of a drop, as the commit before its removal held it ───────────────────────────────────────────
const held = new Map();
function entryOf(d, set = d.set, commit = d.round === 2 ? ROUND1 : BEFORE) {
  const k = `${commit}|${set}`;
  if (!held.has(k)) { const E = setNamesAt(commit).includes(set) ? setAt(commit, set).entries : []; held.set(k, new Map([...E.map((e) => [urlKey(e.url), e]), ...E.map((e) => [e.url, e])])); }
  return held.get(k).get(d.url) ?? held.get(k).get(urlKey(d.url)) ?? null;
}

// ── run ─────────────────────────────────────────────────────────────────────────────────────────────────────
const terms = orgTerms(3), earlier = orgTerms(2), hosts = hostTerms();
const files = new Map(setNamesAt(ROUND2).map((s) => [s, load(s, ROUND2)]));
const kept = new Map([...files].map(([s, F]) => [s, F.json.entries.map((e, i) => ({ e, line: F.oneline ? F.body[i] : undefined }))]));
const urls = new Map([...files].map(([s, F]) => [s, new Set(F.json.entries.map((e) => urlKey(e.url)))]));
const stat = {}; const st = (s) => (stat[s] ??= { licence: 0, out: 0, in: 0, restored: 0 });
const relicensed = [], moves = [], restored = [], skipped = [];
const place = (set, f, e) => {
  const c = cls(e.licence);
  if (set === 'small-scans') return set;
  if (OPEN_FILES.includes(set) && c === 'restricted') return VENDOR_TEXT.test(e.licence) ? (f.kind === 'pointcloud' || f.kind === 'splat' ? 'vendor-scans' : 'vendor-meshes') : 'restricted-meshes';
  if (NON_OPEN_FILES.includes(set) && (c === 'open' || (c === 'nc' && !VENDOR_TEXT.test(e.licence)))) return openHome(f);
  return set;
};

// 1 and 2: licences, then the set each entry belongs to
for (const [set, F] of files) {
  if (['aerometrex', 'vexcel'].includes(set)) continue;
  const stay = [];
  for (const x of kept.get(set).slice(0, F.json.entries.length)) {
    const e0 = x.e;
    if (licenceClass(e0.licence) !== 'unknown') { stay.push(x); continue; }
    const f = featureOf(set, e0);
    const rec = (f.arcgis && isAgol(e0.url) && terms.has(f.orgId) && !earlier.has(f.orgId) ? terms.get(f.orgId) : null) ?? hostTermFor(hosts, innerUrl(e0.url));
    if (!rec) { stay.push(x); continue; }
    const L = orgLicence(rec), e = withLicence(e0, L), dest = place(set, f, e);
    relicensed.push({ set: dest, name: e.name, url: e.url, from: 'unknown', to: cls(e.licence), licence: e.licence, source: L.source, round: 3, org: rec.name });
    st(set).licence++;
    if (dest === set) { stay.push({ e }); continue; }
    if (urls.get(dest).has(urlKey(e.url))) { skipped.push(`${e.name}: already in ${dest}`); stay.push(x); relicensed.pop(); st(set).licence--; continue; }
    urls.get(set).delete(urlKey(e.url)); urls.get(dest).add(urlKey(e.url)); kept.get(dest).push({ e });
    st(set).out++; st(dest).in++;
    moves.push({ from: set, to: dest, name: e.name, url: e.url, licence: e.licence, round: 3 });
  }
  kept.set(set, [...stay, ...kept.get(set).slice(F.json.entries.length)]);
}

// 3: works surveys that come back
const drops2 = at2('drops.jsonl');
const drops = [];
for (const d of drops2) {
  const r = restoreOf(d);
  if (!r) { drops.push(d); continue; }
  let e = entryOf(d);
  if (!e) throw new Error(`drop not found where it was removed from: ${d.set} ${d.url}`);
  const f = featureOf(d.set, e);
  if (d.round !== 2) { const L = licenceFor(f); if (L.changed) e = withLicence(e, L); }
  if (licenceClass(e.licence) === 'unknown' && f.arcgis && isAgol(e.url) && terms.has(f.orgId)) e = withLicence(e, orgLicence(terms.get(f.orgId)));
  e = scrub(e, f);
  const dest = place(d.set, f, e);
  if (urls.get(dest).has(urlKey(e.url))) { skipped.push(`${e.name}: already in ${dest}`); drops.push(d); continue; }
  urls.get(dest).add(urlKey(e.url)); kept.get(dest).push({ e }); st(dest).restored++;
  restored.push({ set: dest, name: e.name, url: e.url, widthM: d.widthM, org: d.org, round: d.round, why: r[2], licence: cls(e.licence), e });
}

// ── counts ──────────────────────────────────────────────────────────────────────────────────────────────────
const sets = [...kept.keys()].sort();
const classes = (list) => { const c = { open: 0, nc: 0, restricted: 0, unknown: 0 }; for (const e of list) c[cls(e.licence)]++; return c; };
const table = ['| set | round 2 | licence texts written | moved out | moved in | restored | round 3 |', '|---|--:|--:|--:|--:|--:|--:|'];
for (const s of sets) { const x = st(s), b = files.get(s).json.entries.length; if (!x.licence && !x.out && !x.in && !x.restored) continue; table.push(`| ${s} | ${n(b)} | ${x.licence || ''} | ${x.out || ''} | ${x.in || ''} | ${x.restored || ''} | ${n(kept.get(s).length)} |`); }
const lic = ['| set | open | NC/ND | other terms | unknown | → open | NC/ND | other terms | unknown |', '|---|--:|--:|--:|--:|--:|--:|--:|--:|'];
const sum = Array(8).fill(0);
for (const s of sets) { const a = classes(files.get(s).json.entries), b = classes(kept.get(s).map((x) => x.e)), v = [a.open, a.nc, a.restricted, a.unknown, b.open, b.nc, b.restricted, b.unknown]; v.forEach((x, i) => { sum[i] += x; }); if (v.slice(0, 4).join() !== v.slice(4).join()) lic.push(`| ${s} | ${v.map(n).join(' | ')} |`); }
lic.push(`| **all sets** | ${sum.map(n).join(' | ')} |`);
const byPub = new Map();
for (const r of relicensed) { const k = r.org; if (!byPub.has(k)) byPub.set(k, { name: k, entries: 0, to: r.to, sets: {}, rec: [...terms.values(), ...hosts].find((o) => o.name === k && (o.round === 3)) }); const p = byPub.get(k); p.entries++; p.sets[r.set] = (p.sets[r.set] || 0) + 1; }
const pubs = [...byPub.values()].sort((a, b) => b.entries - a.entries);
console.log(table.join('\n')); console.log(lic.join('\n'));
console.log(pubs.map((p) => `${String(p.entries).padStart(4)}  ${p.to.padEnd(10)} ${p.name}: ${p.rec?.licence} (${p.rec?.source})`).join('\n'));
console.log(`licence texts written ${relicensed.length} (${relicensed.filter((r) => r.to === 'open').length} open, ${relicensed.filter((r) => r.to === 'nc').length} NC, ${relicensed.filter((r) => r.to === 'restricted').length} restricted); moves ${moves.length}; restored ${restored.length}; drops ${drops2.length} → ${drops.length}`);
console.log(restored.map((r) => `  restored to ${r.set} (${r.licence}): ${r.name} — ${r.org}`).join('\n'));
if (skipped.length) console.log(`skipped: ${skipped.join('; ')}`);
const unknownLeft = sets.filter((s) => OPEN_FILES.includes(s) || s === 'small-scans').reduce((a, s) => a + classes(kept.get(s).map((x) => x.e)).unknown, 0);
console.log(`licence unknown in the open sets and small-scans: ${unknownLeft}`);

// ── the review lists ────────────────────────────────────────────────────────────────────────────────────────
const cell = (t, max = 110) => String(t ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim().slice(0, max);
const width = (d) => (d.widthM != null ? `${n(d.widthM)} m` : '');
const link = (e) => (e ? `[open](${viewer(e)})` : '');
const placeOf = (e, name) => [e?.scene ?? (name.includes(' — ') ? name.split(' — ')[0] : ''), e?.country].filter(Boolean).join(', ');
const big = (a, b) => (b.widthM ?? 0) - (a.widthM ?? 0);

// (a) round 1's "unidentified" drops that stayed out
const unid = at2('unidentified-resolved.jsonl').filter((r) => r.status === 'drop').sort(big).map((r) => ({ ...r, e: entryOf(r, r.round1Set, BEFORE) }));
// (b) the class extracts whose reason names no class
const extracts = drops.filter((d) => d.category === 'lidar-extract' && /ground, buildings, vegetation, wires/.test(d.reason)).map((d) => {
  const e = entryOf(d), it = e ? featureOf(d.set, e).it : null;
  return { ...d, e, ...extractKind(d, `${d.name} ${strip(it?.snippet ?? '')} ${strip(it?.description ?? '')}`) };
});
const exCount = (k, b) => extracts.filter((x) => x.kind === k && (!b || x.basis.startsWith(b))).length;
// (c) works surveys, by publisher
const works = new Map();
for (const d of drops2) if (d.category === 'works-survey') (works.get(d.org) ?? works.set(d.org, []).get(d.org)).push(d);
const worksPubs = [...works].filter(([, l]) => l.length >= 10).sort((a, b) => b[1].length - a[1].length).map(([org, l]) => {
  const back = l.filter((d) => restoreOf(d) && restored.some((r) => r.url === d.url || urlKey(r.url) === urlKey(d.url)));
  const flag = FLAG.find(([rx]) => rx.test(org) || l.some((d) => rx.test(d.url)));
  const rest = l.filter((d) => !back.includes(d)).sort(big), sample = rest.length ? rest : l;
  return { org, n: l.length, back, flag: flag?.[1], samples: sample.slice(0, 3).map((d) => d.name), e: entryOf(sample[0]), why: restoreOf(back[0] ?? {})?.[2] };
});
console.log(`review lists: unidentified ${unid.length} (${unid.filter((r) => !r.e).length} without an entry); class extracts ${extracts.length} (${exCount('public')} public lidar, ${exCount('own')} own scan); works-survey publishers with 10+ ${worksPubs.length} (${worksPubs.reduce((a, p) => a + p.n, 0)} drops)`);

if (args.write) {
  // ── set files: only the ones round 3 changes ──────────────────────────────────────────────────────────────
  const sentence = (s) => {
    const x = st(s), bits = [];
    if (x.licence) bits.push(`${n(x.licence)} licence texts written from the publisher’s own terms, viewer or catalogue record`);
    if (x.out) bits.push(`${n(x.out)} moved to another set by their licence`);
    if (x.in) bits.push(`${n(x.in)} came from another set by their licence`);
    if (x.restored) bits.push(`${n(x.restored)} works surveys that are real sites came back`);
    return bits.length ? `Round 3 of ${DAY}: ${bits.join('; ')}.` : '';
  };
  for (const [set, F] of files) {
    const items = kept.get(set), json = F.json, b = json.entries.length, a = items.length, add = sentence(set);
    if (!add && set !== 'small-scans') {
      // untouched by round 3: left as it is, unless an earlier run of this script changed it (then round 2's text comes back)
      const file = path.join(setDir, `${set}.json`), cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '', ref = textAt(ROUND2, set);
      if (cur.replace(/\r\n/g, '\n') !== ref.replace(/\r\n/g, '\n')) fs.writeFileSync(file, cur.includes('\r\n') ? ref.replace(/\r?\n/g, '\r\n') : ref);
      continue;
    }
    const label = a !== b && json.label.includes(n(b)) ? json.label.replace(n(b), n(a)) : json.label;
    let note = add ? `${json.note ? `${json.note} ` : ''}${add}` : json.note;
    if (set === 'small-scans') {
      const c = classes(items.map((x) => x.e));
      note = `A set of its own (set=small-scans) that the composite sets also read, entry by entry, by licence class: open and world take the ${n(c.open)} with an open licence, open-nc and world the ${n(c.nc)} under Creative Commons NC/ND, licence-unknown and world the ${n(c.unknown)} that state none; the ${n(c.restricted)} with other restricting terms are in world only. Bounds are the ones baked before the review.${add ? ` ${add}` : ''}`;
    }
    if (F.oneline) {
      const head = F.head.map((l) => l === `  "label": ${JSON.stringify(json.label)},` ? `  "label": ${JSON.stringify(label)},` : json.note && l === `  "note": ${JSON.stringify(json.note)},` ? `  "note": ${JSON.stringify(note)},` : l);
      if (!json.note && note) head.splice(head.length - 1, 0, `  "note": ${JSON.stringify(note)},`);
      const body = items.map((x, i) => `${x.line ?? `    ${inline(x.e)}`}${i < items.length - 1 ? ',' : ''}`);
      fs.writeFileSync(path.join(setDir, `${set}.json`), [...head, ...body, ...F.tail].join(F.eol));
    } else {
      const out = {};
      for (const [k, v] of Object.entries(json)) { if (k === 'entries' && !('note' in json) && note) out.note = note; out[k] = k === 'label' ? label : k === 'note' ? note : k === 'entries' ? items.map((x) => x.e) : v; }
      fs.writeFileSync(path.join(setDir, `${set}.json`), pretty(out).replace(/\n/g, F.eol) + (F.endNl ? F.eol : ''));
    }
    const back = JSON.parse(fs.readFileSync(path.join(setDir, `${set}.json`), 'utf8'));
    if (back.entries.length !== a) throw new Error(`${set}: wrote ${back.entries.length} entries, expected ${a}`);
  }

  // ── the lists ─────────────────────────────────────────────────────────────────────────────────────────────
  const jl = (file, rows) => fs.writeFileSync(path.join(here, file), rows.map((d) => JSON.stringify(d)).join('\n') + (rows.length ? '\n' : ''));
  jl('drops.jsonl', drops);
  jl('moves.jsonl', [...at2('moves.jsonl'), ...moves].map((m) => ({ ...m, licence: String(m.licence).replace(EMAIL, '(e-mail address removed)') })));
  jl('licence-changes.jsonl', [...at2('licence-changes.jsonl'), ...relicensed.map(({ org, ...r }) => r)]);
  jl('restored.jsonl', restored.map(({ e, ...r }) => r));

  const searched = JSON.parse(fs.readFileSync(path.join(here, 'org-terms-searched.json'), 'utf8'));
  const round2 = fileAt(ROUND2, `${DIR}/REVIEW.md`).replace(/\r\n/g, '\n').replace(/^# .*$/m, `## Rounds 2 and 1, as round2.mjs wrote them on 2026-12-23\n\nThe counts below are round 2's: round 3 changed the lists since (see above).`);
  const md = `# Review of the aggregate sets: round 3 (${DAY}), then rounds 2 and 1

Written by \`round3.mjs\`. Round 3 starts from round 2's sets and lists (commit ${ROUND2}).

- \`drops.jsonl\`: every removed entry of the three rounds, with its category and reason (${n(drops.length)}; round 3 took ${restored.length} back out of it).
- \`restored.jsonl\`: the ${restored.length} works surveys round 3 put back, each with the reason.
- \`moves.jsonl\`: entries that changed set by their licence. \`licence-changes.jsonl\`: licence texts rounds 2 and 3 wrote (round 3's carry \`round: 3\`).
- \`org-terms.json\`: the publishers whose terms were found, each with its source URL (\`round: 3\` for this round's).
- \`org-terms-searched.json\`: the publishers searched without a result, with what was read and why it does not settle.
- \`unsure-resolved.jsonl\`, \`unidentified-resolved.jsonl\`, \`unsure.jsonl\`: round 2's, unchanged.

No file here names an ArcGIS account: an entry's publisher is its organisation's portal name, or "ArcGIS Online
organisation <id>" (the id is in the service address) when the portal gives none.

Every "open" link below opens the entry in the demo viewer through the public tile server, the way the docs link a
dataset. A removed entry is in no set any more: its link streams it straight from its source.

## Round 3: entries per set

${table.join('\n')}

Sets not listed did not change.

## Round 3: licence class per set, round 2 → round 3

Only the sets whose classes changed, then the total over all sets.

${lic.join('\n')}

Licence unknown in the open sets and small-scans: ${n(sets.filter((s) => OPEN_FILES.includes(s) || s === 'small-scans').reduce((a, s) => a + classes(files.get(s).json.entries).unknown, 0))} before, ${n(unknownLeft)} after.

## Round 3: licences found, per publisher

${n(relicensed.length)} entries left the "licence unknown" class: ${n(relicensed.filter((r) => r.to === 'open').length)} to open, ${n(relicensed.filter((r) => r.to === 'nc').length)} to NC/ND, ${n(relicensed.filter((r) => r.to === 'restricted').length)} to restricting terms (moved to restricted-meshes).
"Basis": \`site\`, the publisher's terms for all its open data; \`viewer\`, what its own 3D viewer's configuration says of
the layer; \`catalogue\`, its record of that model on the national open-data catalogue.

| publisher | entries | class | licence | basis | sets | source |
|---|--:|---|---|---|---|---|
${pubs.map((p) => `| ${cell(p.name)} | ${p.entries} | ${p.to === 'restricted' ? 'not open' : p.to} | ${cell(p.rec?.licence, 150)} | ${p.rec?.basis ?? ''} | ${Object.entries(p.sets).map(([k, v]) => `${k} ${v}`).join(', ')} | ${p.rec?.source ?? ''} |`).join('\n')}

## Round 3: searched, nothing that settles it

| publisher | entries | result | what was read |
|---|--:|---|---|
${searched.map((s) => `| ${cell(s.publisher, 200)} | ${s.entries ?? ''} | ${cell(s.result)} | ${cell(s.note, 600)}${s.where?.length ? ` ${s.where.map((u, i) => `[${i + 1}](${u})`).join(' ')}` : ''} |`).join('\n')}

## Round 3: small-scans in the composite sets

\`small-scans\` keeps every entry and its own endpoint. The composite sets now read it like an open set, entry by
entry: \`open\` takes its open-licence entries, \`open-nc\` the Creative Commons NC/ND ones, \`licence-unknown\` the ones
that state nothing. \`world\` has no licence rule (it already serves vendor demos, restricted data and the unknown
class), so it takes all of them, the restricted ones included; \`world-small\`, \`world-large\` and \`world-all\` follow.
Now: ${Object.entries(classes(kept.get('small-scans').map((x) => x.e))).map(([k, v]) => `${k === 'nc' ? 'NC/ND' : k === 'restricted' ? 'other restricting terms' : k} ${n(v)}`).join(', ')}.

## Round 3, list (a): the ${unid.length} "unidentified" drops that stayed out

Round 1 removed them because nothing identified them; round 2 read them again one by one and kept them out. Widest first.

| name | place | width | reason | publisher | link |
|---|---|--:|---|---|---|
${unid.map((r) => `| ${cell(r.name, 90)} | ${cell(placeOf(r.e, r.name), 40)} | ${width(r)} | ${cell(r.category)} | ${cell(r.org, 60)} | ${link(r.e)} |`).join('\n')}

## Round 3, list (b): the ${extracts.length} class extracts without a class name in their reason

Each is one class (ground, buildings, vegetation, wires…) cut from a point cloud. The question was where the cloud
comes from:

- **${exCount('public')} from a public lidar programme** (national, state, county or city lidar, like IGN's LiDAR HD): ${exCount('public', 'named')} name the programme in their title or summary, ${exCount('public', 'read')} are read from the publisher's practice and the footprint;
- **${exCount('own')} from the publisher's own project scan** (a drone, mobile-mapping or corridor survey): ${exCount('own', 'named')} say so, ${exCount('own', 'read')} are read from the publisher and the footprint.

The split is a reading of titles, summaries, publishers and footprints, not of each file's lineage: "read from" rows are the weaker ones.

| name | width | from | basis | why | publisher | link |
|---|--:|---|---|---|---|---|
${extracts.sort((a, b) => (a.kind === b.kind ? (a.org ?? '').localeCompare(b.org ?? '') || big(a, b) : a.kind === 'public' ? -1 : 1)).map((x) => `| ${cell(x.name, 90)} | ${width(x)} | ${x.kind === 'public' ? 'public lidar' : 'own scan'} | ${x.basis} | ${cell(x.why, 140)} | ${cell(x.org, 60)} | ${link(x.e)} |`).join('\n')}

## Round 3, list (c): works surveys, by publisher (${worksPubs.length} publishers with 10 or more)

${n([...works.values()].reduce((a, l) => a + l.length, 0))} works surveys were removed in rounds 1 and 2, from ${n(works.size)} publishers; these ${worksPubs.length} hold ${n(worksPubs.reduce((a, p) => a + p.n, 0))} of them.
"Restored": entries round 3 put back because they are named places, not works. "Look": may hold more real sites, nothing restored.
The samples are the widest of what stays removed; the link opens the first.

| publisher | removed | restored | samples | note | link |
|---|--:|--:|---|---|---|
${worksPubs.map((p) => `| ${cell(p.org, 60)} | ${p.n} | ${p.back.length || ''} | ${p.samples.map((s) => cell(s, 60)).join(' · ')} | ${p.back.length ? `restored: ${p.why}` : p.flag ? `look: ${p.flag}` : ''} | ${link(p.e)} |`).join('\n')}

Restored entries (${restored.length}):

| set | name | width | licence class | publisher | link |
|---|---|--:|---|---|---|
${restored.sort((a, b) => (a.org ?? '').localeCompare(b.org ?? '') || big(a, b)).map((r) => `| ${r.set} | ${cell(r.name, 90)} | ${width(r)} | ${r.licence === 'nc' ? 'NC/ND' : r.licence === 'restricted' ? 'not open' : r.licence} | ${cell(r.org, 60)} | ${link(r.e)} |`).join('\n')}

${round2}`;
  if (EMAIL.test(md)) throw new Error('REVIEW.md would hold an e-mail address');
  fs.writeFileSync(path.join(here, 'REVIEW.md'), md);
  console.log('written');
}
