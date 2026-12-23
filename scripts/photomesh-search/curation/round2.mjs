#!/usr/bin/env node
/**
 * round2.mjs — the second round of the review (2026-12-23): writes the set files and the review lists.
 *
 *   node scripts/photomesh-search/curation/round2.mjs            # dry run: counts only
 *   node scripts/photomesh-search/curation/round2.mjs --write    # set files, small-scans.json, the .jsonl lists, REVIEW.md
 *
 * It always starts from the sets of round 1's commit (base.mjs), so it can be run again and gives the same files.
 * For every entry, in this order:
 *   1. relevance (status.mjs): keep, small-scans, drop or review. A round-1 drop that comes back is read from the
 *      commit before round 1 and gets its licence text by round 1's rule (licence.mjs);
 *   2. licence: Open Heritage 3D says where its page's label and its link or DOI record disagree (the stricter one
 *      stays); an entry whose item states nothing takes the terms its organisation gives for all its data
 *      (org-terms.json, each with its source URL);
 *   3. names: an ArcGIS username never stays in provider, attribution or project. It becomes the organisation's name
 *      (its portal's name), else a neutral name from the service address; e-mail addresses leave every text;
 *   4. place: small scans go to `small-scans`; an entry of an open set whose terms restrict use moves to
 *      vendor-meshes, vendor-scans or restricted-meshes, unless the term is a Creative Commons NC/ND licence (it
 *      stays in its file: `open-nc` serves it); an entry of those three sets whose licence is open, or CC NC/ND,
 *      moves to the matching open set file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline, urlKey, isAgol } from './lib.mjs';
import { ROUND1, setNamesAt, textAt, fileAt } from './base.mjs';
import { statuses } from './status.mjs';
import { licenceFor } from './licence.mjs';
import { orgTerms, orgLicence } from './org-terms.mjs';
import { licenceClass, licenceNonCommercial } from '../../../packages/tile-server/aggregate-licence.js';

const DAY = '2026-12-23';
const OPEN_FILES = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'lidar-usa', 'funes'];
const NON_OPEN_FILES = ['vendor-meshes', 'vendor-scans', 'restricted-meshes'];
const VENDOR_TEXT = /vendor demo|esri (staff )?demo|commercial imagery|G-?141|master licen[cs]e|sales|licensed to esri|confidential/i;
const n = (x) => x.toLocaleString('en-US');
const cls = (l) => (licenceNonCommercial(l) ? 'nc' : licenceClass(l));

// ── the set files' two layouts (as apply.mjs reads them) ────────────────────────────────────────────────────
const flat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'number' || (Array.isArray(x) && x.every((y) => typeof y === 'number')));
const pretty = (v, ind = '') => flat(v) ? inline(v)
  : Array.isArray(v) ? (v.length ? `[\n${v.map((x) => `${ind}  ${pretty(x, `${ind}  `)}`).join(',\n')}\n${ind}]` : '[]')
  : v && typeof v === 'object' ? `{\n${Object.entries(v).map(([k, x]) => `${ind}  ${JSON.stringify(k)}: ${pretty(x, `${ind}  `)}`).join(',\n')}\n${ind}}`
  : JSON.stringify(v);
function load(set) {
  const text = textAt(ROUND1, set), eol = text.includes('\r\n') ? '\r\n' : '\n', lines = text.split(eol), json = JSON.parse(text);
  const h = lines.findIndex((l) => /^\s*"entries": \[/.test(l));
  const body = lines.slice(h + 1, h + 1 + json.entries.length);
  const oneline = body.every((l) => /^    \{ .* \},?$/.test(l));
  return { set, eol, json, oneline, head: lines.slice(0, h + 1), body: oneline ? body.map((l) => l.replace(/,$/, '')) : null, tail: oneline ? lines.slice(h + 1 + json.entries.length) : null, endNl: text.endsWith(eol) };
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

// ── names ───────────────────────────────────────────────────────────────────────────────────────────────────
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const terms = orgTerms();
/** Organisations whose portal gives no public name, named by their own open-data site (read in round 2). */
const ORG_NAMES = { '2mOVdIcRtNH2JsSF': 'City of Oklahoma City', YiULsZbgRKmBtdZN: 'University of Vermont', w4pn0WDRX2ot3989: 'Municipalidad de Escazú', '5e9nT6GAayqss4ni': 'Dijon métropole', H1pvqvVi8lTTXlkG: 'Kreis Lippe', PZQkxlojiiLRSa6b: 'Arakawa-Karyu River Office (MLIT)', SyUSN23vOoYdfLC8: 'USDA Agricultural Research Service' };
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** The organisation's name, or a neutral one from the service address: never a username. */
export function publisher(f) {
  const owner = f.it?.owner ?? '';
  let name = ORG_NAMES[f.orgId] ?? clean(f.org);
  if (name && (EMAIL.test(name) || name.toLowerCase() === owner.toLowerCase())) name = '';
  EMAIL.lastIndex = 0;
  if (name) return name;
  if (f.orgId && isAgol(f.e.url)) return `ArcGIS Online organisation ${f.orgId}`;
  return f.host || 'ArcGIS publisher';
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const AGOL = /ArcGIS Online(?: item)?(?: user| owner)?:?\s+(\S+)/;
/** One provider, attribution or project text without the username. */
function scrubText(v, f, kind) {
  if (typeof v !== 'string') return v;
  const owner = f.it?.owner ?? '', N = publisher(f);
  const ownerRx = owner.length >= 3 ? new RegExp(`(?<![\\p{L}\\p{N}_.@-])${esc(owner)}(?![\\p{L}\\p{N}_@-])`, 'giu') : null;
  const neutral = /^ArcGIS Online organisation /.test(N), where = isAgol(f.e.url) ? 'ArcGIS Online' : 'ArcGIS Enterprise';
  const mark = kind === 'attribution' || neutral ? '' : ` (${where})`;
  let t = v;
  const copy = /^©\s*/.test(t) ? '© ' : ''; t = t.replace(/^©\s*/, '');
  const m = t.match(AGOL);
  if (m) {
    const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
    let token = m[1], tail = after;
    // "FEMA (ArcGIS Online owner X)": the name is already there
    if (/\($/.test(before.trimEnd()) || before.trim()) { t = `${before.replace(/\s*\($/, '').trim()}${kind === 'attribution' ? '' : ` (${where})`}${tail.replace(/^\)/, '')}`; }
    else {
      token = token.replace(/\)+$/, '');
      let note = clean(tail).replace(/^\((.*)\)$/, '$1');
      if (ownerRx) note = clean(note.replace(ownerRx, ''));
      note = note.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(token)}(?![\\p{L}\\p{N}])`, 'gu'), '').replace(/^\s*[,;:]\s*/, '').trim();
      t = kind === 'attribution' || neutral ? `${N}${note ? ` (${note})` : ''}` : `${N} (${where}${note ? `, ${note}` : ''})`;
    }
  } else if (ownerRx && ownerRx.test(t)) {
    ownerRx.lastIndex = 0;
    t = t.replace(new RegExp(`\\s*\\(${esc(owner)} org\\)`, 'g'), '');
    t = t.trim().toLowerCase() === owner.toLowerCase() ? `${N}${mark}` : t.replace(ownerRx, N);
  }
  t = t.replace(EMAIL, N);
  return clean(`${copy}${t}`);
}
let owners_ = null;
/** Every account name the item cache knows, lowercased (empty where the cache is not there). */
function allOwners() {
  if (owners_) return owners_;
  owners_ = new Set();
  const p = path.join(here, 'items.jsonl');
  if (fs.existsSync(p)) for (const l of fs.readFileSync(p, 'utf8').split('\n')) { if (!l) continue; try { const o = JSON.parse(l).item?.owner; if (o && o.length >= 3) owners_.add(o.toLowerCase()); } catch { /* a cut line */ } }
  return owners_;
}
/** An entry without usernames or e-mail addresses; the same object when nothing changes. */
function scrub(e, f) {
  let out = null;
  const set = (k, v) => { if (v !== e[k]) (out ??= { ...e })[k] = v; };
  for (const k of ['provider', 'attribution', 'project']) if (typeof e[k] === 'string') set(k, scrubText(e[k], f, k));
  // a credit that is one account name (of this item or of any other, or shaped like one): the publisher instead
  const credit = String((out ?? e).attribution ?? '').replace(/^©\s*/, '');
  if (credit && !/\s/.test(credit) && /arcgis/i.test(e.url) && (allOwners().has(credit.toLowerCase()) || /_/.test(credit)) && credit.toLowerCase() !== publisher(f).toLowerCase()) set('attribution', `© ${publisher(f)}`);
  for (const [k, v] of Object.entries(e)) if (typeof v === 'string' && !['provider', 'attribution', 'project', 'url'].includes(k) && EMAIL.test(v)) { EMAIL.lastIndex = 0; set(k, v.replace(EMAIL, '(e-mail address removed)')); }
  EMAIL.lastIndex = 0;
  // a licence text that quotes the account's name ("layers owned by the <account> user")
  const owner = f.it?.owner ?? '';
  if (owner.length >= 6 && (/[_.\d]/.test(owner) || owner === owner.toLowerCase()) && !clean(f.org).toLowerCase().includes(owner.toLowerCase())) {
    const rx = new RegExp(`(?<![\\p{L}\\p{N}_.@-])${esc(owner)}(?![\\p{L}\\p{N}_@-])`, 'giu');
    for (const [k, v0] of Object.entries(e)) {
      if (typeof v0 !== 'string' || ['name', 'url', 'scene', 'id', 'format', 'country'].includes(k)) continue;
      const v = (out ?? e)[k]; rx.lastIndex = 0;
      if (rx.test(v)) { rx.lastIndex = 0; set(k, v.replace(rx, 'this account').replace(/\bthe this account\b/g, 'this account').replace(/\b(Esri )?account this account\b/g, 'an Esri account')); }
    }
  }
  // an older note that names an Esri staff account
  for (const [k, v0] of Object.entries(e)) { const v = (out ?? e)[k]; if (typeof v0 === 'string' && typeof v === 'string' && /\bEsri account \S+?(?=[)\s,;])/.test(v)) set(k, v.replace(/\bEsri account \S+?(?=[)\s,;])/g, 'an Esri account')); }
  return out ?? e;
}

// ── licence ─────────────────────────────────────────────────────────────────────────────────────────────────
const ccFamily = (t) => { const x = String(t ?? '').toLowerCase(); if (!/cc|creativecommons/.test(x)) return null; const nc = /\bnc\b|-nc|noncommercial|non commercial/.test(x.replace(/[^a-z-]+/g, ' ')), nd = /\bnd\b|-nd|no ?deriv/.test(x.replace(/[^a-z-]+/g, ' ')), sa = /\bsa\b|-sa|share ?alike/.test(x.replace(/[^a-z-]+/g, ' ')); return `CC BY${nc ? '-NC' : ''}${nd ? '-ND' : ''}${sa ? '-SA' : ''}`; };
let oh3dRights = null;
/** Open Heritage 3D: the page's label, its link and the DOI record (DataCite, when work/oh3d-rights.json is there). */
function oh3dLicence(e) {
  const cur = String(e.licence ?? ''), [label, link] = cur.split(' — ').map((s) => s?.trim());
  if (/the project page/.test(cur)) return null;
  if (oh3dRights === null) { const f = path.join(here, 'work', 'oh3d-rights.json'); oh3dRights = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; }
  const a = ccFamily(label), b = link ? ccFamily(link.replace(/.*licenses\//, 'cc-').replace(/\/.*/, '')) : null;
  const rec = oh3dRights[e.doi]?.rights?.[0], c = rec ? ccFamily(rec) : null;
  const other = [b && b !== a ? `its link says ${b}` : null, c && c !== a ? `its DOI record says ${c}` : null].filter(Boolean);
  if (!a || !other.length) return null;
  return { licence: `${label} (the project page’s label; ${other.join(', ')}: the stricter reading is kept)${link ? ` — ${link}` : ''}`, source: 'openheritage3d.org project page and DOI record' };
}

// ── run ─────────────────────────────────────────────────────────────────────────────────────────────────────
const S = statuses();
const files = new Map(setNamesAt(ROUND1).map((s) => [s, load(s)]));
const lineOf = new Map();           // entry object → its line in round 1's file
for (const F of files.values()) if (F.oneline) F.json.entries.forEach((e, i) => lineOf.set(`${F.set}|${i}`, F.body[i]));
const indexOf = new Map(); for (const F of files.values()) F.json.entries.forEach((e, i) => indexOf.set(`${F.set}|${e.url}|${e.name}`, i));

const kept = new Map([...files.keys(), 'small-scans'].map((s) => [s, []]));       // set → [{ e, line? }]
const urls = new Map([...kept.keys()].map((s) => [s, new Set()]));
const drops = [], moves = [], resolved = { unsure: [], unidentified: [] }, review = [], relicensed = [], renamed = { n: 0, neutral: 0 };
const stat = {}; const st = (s) => (stat[s] ??= { before: 0, dropped: 0, out: 0, in: 0, restored: 0, small: 0, licence: 0, names: 0 });
const rec = (s, extra) => ({ set: s.set, name: s.e.name, url: s.e.url, ...extra, kind: s.f.kind, widthM: s.f.size?.long != null ? Math.round(s.f.size.long) : null, org: publisher(s.f) });
const openHome = (f) => f.kind === 'splat' ? 'splats-world' : f.kind === 'pointcloud' ? (f.arcgis && isAgol(f.e.url) ? (f.e.pointAttributes ? 'esri-pointclouds-intensity' : 'esri-pointclouds') : 'pointclouds-world') : f.kind === 'buildings' ? 'buildings-3d' : f.arcgis && isAgol(f.e.url) ? 'esri-sites' : 'photomeshes-world';

const pending = [];
for (const s of S) {
  const { set, f } = s;
  if (s.inRound1) st(set).before++;
  if (s.status === 'drop') {
    if (s.inRound1) st(set).dropped++;
    drops.push(rec(s, { category: s.category, reason: s.reason, round: s.inRound1 ? 2 : 1 }));
    if (s.from === 'unsure') resolved.unsure.push(rec(s, { round1Set: s.round1Set, set: null, status: 'drop', category: s.category, reason: s.reason }));
    if (s.from === 'unidentified') resolved.unidentified.push(rec(s, { round1Set: set, set: null, status: 'drop', category: s.category, reason: s.reason, round1Reason: s.round1?.reason }));
    continue;
  }
  let e = s.e;
  const c0 = cls(e.licence);
  // 1. a restored entry gets round 1's licence reading
  if (!s.inRound1) { const L = licenceFor(f); if (L.changed) e = withLicence(e, L); }
  // 2. licence
  let L = null;
  if (set === 'openheritage3d') L = oh3dLicence(e);
  else if (licenceClass(e.licence) === 'unknown' && terms.has(f.orgId) && f.arcgis && isAgol(e.url) && !['aerometrex', 'vexcel'].includes(set)) L = orgLicence(terms.get(f.orgId));
  if (L) { e = withLicence(e, L); relicensed.push({ set, name: e.name, url: e.url, from: c0, to: cls(e.licence), licence: e.licence, source: L.source, org: f.orgId && terms.get(f.orgId)?.name }); if (s.inRound1) st(set).licence++; }
  // 3. names
  const e2 = scrub(e, f);
  if (e2 !== e) { renamed.n++; if (/ArcGIS Online organisation /.test(`${e2.provider} ${e2.attribution}`)) renamed.neutral++; if (s.inRound1) st(set).names++; e = e2; }
  // 4. place
  const c1 = cls(e.licence);
  let dest = set;
  if (s.status === 'small-scans') dest = 'small-scans';
  else if (OPEN_FILES.includes(set) && c1 === 'restricted') dest = VENDOR_TEXT.test(e.licence) ? (f.kind === 'pointcloud' || f.kind === 'splat' ? 'vendor-scans' : 'vendor-meshes') : 'restricted-meshes';
  else if (NON_OPEN_FILES.includes(set) && (c1 === 'open' || (c1 === 'nc' && !VENDOR_TEXT.test(e.licence)))) dest = openHome(f);
  pending.push({ s, e, dest, c0, c1, changed: e !== s.e });
}
// entries that stay first, then the ones that arrive (a twin of something already there is dropped)
for (const p of pending.filter((p) => p.dest === p.s.set && p.s.inRound1)) {
  const { s, e } = p, i = indexOf.get(`${s.set}|${s.e.url}|${s.e.name}`);
  urls.get(s.set).add(urlKey(e.url));
  kept.get(s.set).push(p.changed || !files.get(s.set).oneline ? { e } : { e, line: lineOf.get(`${s.set}|${i}`) });
  p.final = s.set;
}
for (const p of pending.filter((p) => !(p.dest === p.s.set && p.s.inRound1))) {
  const { s, e, dest } = p;
  if (urls.get(dest).has(urlKey(e.url))) {
    if (s.inRound1) st(s.set).dropped++;
    drops.push(rec(s, { category: 'twin', reason: `already in ${dest} (same service)`, round: 2 })); p.final = null; p.twin = true; continue;
  }
  urls.get(dest).add(urlKey(e.url)); kept.get(dest).push({ e }); p.final = dest;
  if (s.inRound1) { st(s.set).out++; } else st(dest).restored++;
  if (dest === 'small-scans') st(s.set).small += s.inRound1 ? 1 : 0;
  if (s.inRound1 || dest !== s.set) st(dest).in += s.inRound1 ? 1 : 0;
  if (s.inRound1 && dest !== 'small-scans') moves.push({ from: s.set, to: dest, name: e.name, url: e.url, licence: e.licence, round: 2 });
}
for (const p of pending) {
  const { s } = p, status = p.twin ? 'drop' : s.status === 'small-scans' ? 'small-scans' : s.status;
  const extra = p.twin ? { category: 'twin', reason: `already in ${p.dest} (same service)` } : { reason: s.reason };
  if (s.from === 'unsure') resolved.unsure.push(rec(s, { round1Set: s.round1Set, set: p.final, status, ...extra }));
  if (s.from === 'unidentified') resolved.unidentified.push(rec(s, { round1Set: s.set, set: p.final, status, ...extra, round1Reason: s.round1?.reason }));
  if (s.status === 'review') review.push(rec(s, { set: p.final, reason: s.reason }));
}

// ── counts ──────────────────────────────────────────────────────────────────────────────────────────────────
const sets = [...kept.keys()].sort();
const after = (s) => kept.get(s).length;
const classes = (s) => { const c = { open: 0, nc: 0, restricted: 0, unknown: 0 }; for (const x of kept.get(s)) c[cls(x.e.licence)]++; return c; };
const classes0 = (s) => { const c = { open: 0, nc: 0, restricted: 0, unknown: 0 }; for (const e of files.get(s)?.json.entries ?? []) c[cls(e.licence)]++; return c; };
const table = ['| set | round 1 | removed | to small-scans | moved out | moved in | restored | round 2 |', '|---|--:|--:|--:|--:|--:|--:|--:|'];
for (const s of sets) {
  const x = st(s), b = files.get(s)?.json.entries.length ?? 0;
  if (b === after(s) && !x.dropped && !x.out && !x.in && !x.restored) continue;
  table.push(`| ${s} | ${n(b)} | ${x.dropped || ''} | ${x.small || ''} | ${(x.out - x.small) || ''} | ${x.in || ''} | ${x.restored || ''} | ${n(after(s))} |`);
}
const lic = ['| set | open | NC/ND | other terms | unknown | → open | NC/ND | other terms | unknown |', '|---|--:|--:|--:|--:|--:|--:|--:|--:|'];
const sum = Array(8).fill(0);
for (const s of sets) { const a = classes0(s), b = classes(s), v = [a.open, a.nc, a.restricted, a.unknown, b.open, b.nc, b.restricted, b.unknown]; v.forEach((x, i) => { sum[i] += x; }); lic.push(`| ${s} | ${v.map(n).join(' | ')} |`); }
lic.push(`| **all sets** | ${sum.map(n).join(' | ')} |`);
const byOrg = new Map(); for (const r of relicensed) if (r.org) byOrg.set(r.org, (byOrg.get(r.org) || 0) + 1);
const fromUnknown = relicensed.filter((r) => r.from === 'unknown' && r.to !== 'unknown');
const cats = {}; for (const d of drops.filter((d) => d.round === 2)) cats[d.category] = (cats[d.category] || 0) + 1;
console.log(table.join('\n')); console.log(lic.join('\n'));
console.log(`round 2 removed ${drops.filter((d) => d.round === 2).length} (${Object.entries(cats).map(([k, v]) => `${k} ${v}`).join(', ')}); removed in all ${drops.length}`);
console.log(`small-scans ${after('small-scans')}; moves ${moves.length}; licence texts changed ${relicensed.length}, of which ${fromUnknown.length} left the unknown class (${fromUnknown.filter((r) => r.to === 'open').length} open, ${fromUnknown.filter((r) => r.to === 'restricted').length} restricted, ${fromUnknown.filter((r) => r.to === 'nc').length} NC)`);
console.log(`names rewritten on ${renamed.n} entries (${renamed.neutral} with a neutral name)`);
const us = {}; for (const r of resolved.unsure) us[r.status] = (us[r.status] || 0) + 1; const ud = {}; for (const r of resolved.unidentified) ud[r.status] = (ud[r.status] || 0) + 1;
console.log('unsure resolved', resolved.unsure.length, JSON.stringify(us), '| unidentified re-checked', resolved.unidentified.length, JSON.stringify(ud));

if (args.write) {
  const sentence = (s) => {
    const x = st(s), bits = [];
    if (x.dropped) bits.push(`${n(x.dropped)} more entries removed (the doubtful ones read one by one, and every class extract of a point cloud: each with its reason in scripts/photomesh-search/curation/drops.jsonl)`);
    if (x.small) bits.push(`${n(x.small)} single buildings, homes and objects moved to small-scans`);
    if (x.out - x.small) bits.push(`${n(x.out - x.small)} moved to another set by their licence`);
    if (x.in) bits.push(`${n(x.in)} came from another set by their licence`);
    if (x.restored) bits.push(`${n(x.restored)} entries round 1 had removed came back`);
    if (x.licence) bits.push(`${n(x.licence)} licence texts written from the organisation’s own terms`);
    if (x.names) bits.push(`${n(x.names)} providers named by their organisation instead of an account`);
    return bits.length ? `Round 2 of ${DAY}: ${bits.join('; ')}.` : '';
  };
  for (const [set, F] of files) {
    const items = kept.get(set), json = F.json, b = json.entries.length, a = items.length, add = sentence(set);
    if (!add && items.every((x) => x.line)) { fs.writeFileSync(path.join(setDir, `${set}.json`), textAt(ROUND1, set)); continue; }
    const label = a !== b && json.label.includes(n(b)) ? json.label.replace(n(b), n(a)) : json.label;
    const note = add ? `${json.note ? `${json.note} ` : ''}${add}` : json.note;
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
    JSON.parse(fs.readFileSync(path.join(setDir, `${set}.json`), 'utf8'));
  }
  // small-scans: a new set, one entry per line
  const small = kept.get('small-scans').map((x) => x.e);
  const sc = { open: 0, nc: 0, restricted: 0, unknown: 0 }; for (const e of small) sc[cls(e.licence)]++;
  const head = {
    label: `Small scans (${n(small.length)}) — interiors, building models, objects, homes and scans under 20 m: public ArcGIS Online items and a few other hosts, kept apart from the sites and cities`,
    provider: 'ArcGIS Online (each item’s organisation)',
    attribution: '© the item’s publisher',
    source: `The entries the review of 2026-12-22 removed as an interior, a design or BIM model, an object, a private home or a scan under 20 m, and the single buildings, homes and objects found among its doubtful entries on ${DAY} (scripts/photomesh-search/curation).`,
    note: `In neither open nor world: a set of its own (set=small-scans). Each entry keeps its licence text: ${n(sc.open)} open, ${n(sc.nc)} Creative Commons NC/ND, ${n(sc.restricted)} with other restricting terms, ${n(sc.unknown)} that state none. Bounds are the ones baked before the review.`,
  };
  fs.writeFileSync(path.join(setDir, 'small-scans.json'), `{\n${Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n')}\n  "entries": [\n${small.map((e, i) => `    ${inline(e)}${i < small.length - 1 ? ',' : ''}`).join('\n')}\n  ]\n}\n`);
  JSON.parse(fs.readFileSync(path.join(setDir, 'small-scans.json'), 'utf8'));

  const big = (a, b) => (b.widthM ?? 0) - (a.widthM ?? 0);
  const jl = (file, rows) => fs.writeFileSync(path.join(here, file), rows.map((d) => JSON.stringify(d)).join('\n') + (rows.length ? '\n' : ''));
  jl('drops.jsonl', drops);
  jl('unsure-resolved.jsonl', resolved.unsure);
  jl('unidentified-resolved.jsonl', resolved.unidentified);
  jl('unsure.jsonl', review);
  const moves1 = fileAt(ROUND1, 'scripts/photomesh-search/curation/moves.jsonl').split('\n').filter(Boolean).map((l) => ({ ...JSON.parse(l), round: 1 }));
  jl('moves.jsonl', [...moves1, ...moves].map((m) => ({ ...m, licence: String(m.licence).replace(EMAIL, '(e-mail address removed)') })));
  jl('licence-changes.jsonl', relicensed.map(({ org, ...r }) => r));

  const cell = (t) => String(t ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 120);
  const list = (rows, cols) => [`| ${cols.join(' | ')} |`, `|${cols.map(() => '---').join('|')}|`, ...rows.map((d) => `| ${cols.map((c) => cell(c === 'width' ? (d.widthM != null ? `${n(d.widthM)} m` : '') : c === 'set' ? (d.set ?? d.round1Set) : d[c])).join(' | ')} |`)].join('\n');
  const count = (rows, key) => { const c = {}; for (const r of rows) c[key(r)] = (c[key(r)] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]); };
  const round1 = fileAt(ROUND1, 'scripts/photomesh-search/curation/REVIEW.md').replace(/\r\n/g, '\n')
    .replace(/^# .*$/m, '# Round 1 (2026-12-22): licence and relevance of every entry').replace(/^## /gm, '### ').replace(/^# /m, '## ')
    .split('\n');
  // the two round-1 lists carried an owner column: its cells go
  let inOwner = false; const r1 = [];
  for (const l of round1) { if (/\| owner \|$/.test(l)) inOwner = true; else if (!l.startsWith('|')) inOwner = false; r1.push(inOwner ? (/^\|(---\|)+$/.test(l) ? l.replace(/---\|$/, '') : l.replace(/\|[^|]*\|$/, '|')) : l); }
  const terms2 = [...terms.values()].map((o) => ({ ...o, entries: byOrg.get(o.name) || 0 })).filter((o) => o.entries).sort((a, b) => b.entries - a.entries);
  fs.writeFileSync(path.join(here, 'REVIEW.md'), `# Review of the aggregate sets: round 2 (${DAY}), then round 1

Written by \`round2.mjs\`. Round 2 starts from round 1's sets (commit ${ROUND1}).

- \`drops.jsonl\`: every removed entry of both rounds, with its category and reason (${n(drops.length)}).
- \`unsure-resolved.jsonl\`: round 1's ${n(resolved.unsure.length)} "unsure, kept" entries, each with its final status.
- \`unidentified-resolved.jsonl\`: round 1's ${n(resolved.unidentified.length)} "unidentified" drops, checked again.
- \`unsure.jsonl\`: what is left to review (${review.length}).
- \`moves.jsonl\`: entries that changed set by their licence, both rounds. \`licence-changes.jsonl\`: licence texts round 2 wrote.
- \`org-terms.json\`: the organisations whose own terms were found, each with its source URL.

No file here names an ArcGIS account: an entry's publisher is its organisation's portal name, or "ArcGIS Online
organisation <id>" (the id is in the service address) when the portal gives none.

## Round 2: entries per set

Round 1: the sets of commit ${ROUND1}. "Removed": dropped by round 2. "Restored": entries round 1 had removed.

${table.join('\n')}

Removed by round 2, by reason: ${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${n(v)}`).join(', ')}.

## Round 2: licence class per set, round 1 → round 2

NC/ND: a Creative Commons licence with a non-commercial or no-derivatives clause (served by \`open-nc\`, not by \`open\`).

${lic.join('\n')}

## Round 2: organisation-wide terms

${n(fromUnknown.length)} entries left the "licence unknown" class: ${n(fromUnknown.filter((r) => r.to === 'open').length)} to open, ${n(fromUnknown.filter((r) => r.to === 'restricted').length)} to restricting terms. The rule and what was refused are in \`org-terms.mjs\`.

${list(terms2, ['name', 'entries', 'class', 'licence', 'basis', 'source'])}

## Round 2: the doubtful entries, resolved

${count(resolved.unsure, (r) => `${r.status}${r.category ? `: ${r.category}` : ''}`).map(([k, v]) => `- ${k}: ${n(v)}`).join('\n')}

Kept ones stay in these sets: ${count(resolved.unsure.filter((r) => r.status === 'keep'), (r) => r.set).map(([k, v]) => `${k} ${n(v)}`).join(', ')}.

## Round 2: left to review (${review.length})

${review.length ? list(review, ['set', 'name', 'width', 'reason', 'org']) : 'Nothing.'}

## Round 2: what round 1's ${resolved.unidentified.length} "unidentified" drops were

Round 1 removed them because nothing identified them: a code or a tool's default name, no description. Read again
one by one with their place name and footprint: ${count(resolved.unidentified, (r) => `${r.status}${r.category ? ` (${r.category})` : ''}`).map(([k, v]) => `${n(v)} ${k}`).join(', ')}.
By set: ${count(resolved.unidentified, (r) => r.round1Set).map(([k, v]) => `${k} ${v}`).join(', ')}.

Restored (a real site after all):

${list(resolved.unidentified.filter((r) => r.status !== 'drop').sort(big), ['set', 'name', 'width', 'status', 'reason', 'org'])}

Still removed:

${list(resolved.unidentified.filter((r) => r.status === 'drop').sort(big), ['set', 'name', 'width', 'category', 'org'])}

${r1.join('\n')}`);
}
