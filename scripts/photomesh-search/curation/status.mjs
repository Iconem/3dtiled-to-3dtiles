/**
 * status.mjs — round 2 (2026-12-23): the final relevance status of every entry.
 *
 * Starts from the sets of round 1's commit (base.mjs) and the entries round 1 removed (drops.jsonl of that commit, the
 * entries themselves from the commit before it), and gives each one status:
 *   keep          stays in its set
 *   small-scans   an interior, a building model, an object, a home or a scan under 20 m: the `small-scans` set
 *   drop          removed, with a reason category
 *   review        could not be judged from its title, description, owner and footprint (listed in unsure.jsonl)
 *
 * What decides, in this order:
 *   1. round 1's 3,681 "unsure, kept" entries and its 205 "unidentified" drops were read one by one (title, summary,
 *      description, tags, organisation, place, footprint): the hand decisions are in unsure-resolved.jsonl and
 *      unidentified-resolved.jsonl (written here from the reading notes, read back when the notes are absent);
 *   2. round 1's drops in the categories interior, bim-cad, object, private and tiny come back as small-scans;
 *   3. a class extract of a point cloud (relevance.mjs classExtract) is dropped, in any set;
 *   4. everything else keeps round 1's decision.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, work, readJsonl, urlKey } from './lib.mjs';
import { ROUND1, BEFORE, setNamesAt, setAt, fileAt } from './base.mjs';
import { featureOf } from './features.mjs';
import { classExtract } from './relevance.mjs';

export const SMALL_CATEGORIES = ['interior', 'bim-cad', 'object', 'private', 'tiny'];
const KEEP_WHY = { c: 'a city, a district, a campus or a public place its title names', h: 'a monument or a heritage site', l: 'a landscape or a natural site its title names' };
const DROP_WHY = {
  'works-survey': 'a works, engineering or industrial survey (a road, a plant, a quarry, a client site): no monument, city or landscape',
  test: 'a test, a sample, a tutorial or a software demo',
  twin: 'a repeat of another entry: the same place by the same publisher (another date, clip or export)',
  'lidar-extract': 'one class cut from a point cloud (ground, buildings, vegetation, wires…), not the scan itself',
  object: 'an object or an incident scene',
  'bim-cad': 'a design model or a diagram, not a capture',
  unidentified: 'read by hand: its title, description and place name no monument, city, district or landscape',
};
const key = (set, url) => `${set}|${url}`;
const MOVED_TO = new Set(['vendor-meshes', 'vendor-scans', 'restricted-meshes']);

/** The hand decisions, by `set|url`: from the reading notes in work/ when they are there, else from the committed files. */
function handDecisions() {
  const notes = path.join(work, 'decisions.txt'), reading = path.join(work, 'reading.jsonl');
  const out = new Map();
  if (fs.existsSync(notes) && fs.existsSync(reading)) {
    const dec = new Map();
    for (const l of fs.readFileSync(notes, 'utf8').split('\n')) {
      const m = l.match(/^(K [chl]|S|R|D [\w-]+):\s*(.*)$/); if (!m) continue;
      for (const t of m[2].trim().split(/\s+/)) { const r = t.match(/^(\d+)(?:-(\d+))?$/); if (r) for (let i = +r[1]; i <= +(r[2] || r[1]); i++) if (m[1] !== 'R' || !dec.has(i)) dec.set(i, m[1]); }
    }
    for (const r of readJsonl(reading)) {
      const d = dec.get(r.i);
      let s;
      if (d?.startsWith('K')) s = { status: 'keep', reason: KEEP_WHY[d[2]] };
      else if (d === 'S') s = { status: 'small-scans', reason: 'a single building, a home, an object or a scan under 20 m' };
      else if (d === 'R') s = { status: 'review', reason: 'could not be judged from its title, description and footprint' };
      else {
        const category = d ? d.slice(2) : /firm|infrastructure|works word|industrial|inspection|survey of/.test(r.reason) ? 'works-survey' : /\btest\b/.test(r.reason) ? 'test' : /design model/.test(r.reason) ? 'bim-cad' : 'unidentified';
        s = { status: 'drop', category, reason: DROP_WHY[category] };
      }
      const v = { ...s, from: r.kind === 'u' ? 'unsure' : 'unidentified', round1Set: r.set };
      out.set(key(r.set, r.url), v); if (r.kind === 'u') out.set(key('*', r.url), v);
    }
    return out;
  }
  for (const [file, from] of [['unsure-resolved.jsonl', 'unsure'], ['unidentified-resolved.jsonl', 'unidentified']])
    for (const r of readJsonl(path.join(here, file))) { const v = { status: r.status, category: r.category, reason: r.reason, from, round1Set: r.round1Set }; out.set(key(r.round1Set, r.url), v); if (from === 'unsure') out.set(key('*', r.url), v); }
  return out;
}

/**
 * Every entry round 2 decides: [{ set (round 1's, or the set it was removed from), e, f, inRound1, status, category?, reason?, from? }].
 * `from`: 'unsure' | 'unidentified' (read by hand), 'round1-drop' (a small scan restored), 'class-extract', or absent.
 */
export function statuses() {
  const hand = handDecisions();
  const out = [];
  for (const set of setNamesAt(ROUND1)) {
    for (const e of setAt(ROUND1, set).entries) {
      // round 1 moved some doubtful entries to a non-open set: those are found by their address alone
      const f = featureOf(set, e), h = hand.get(key(set, e.url)) ?? (MOVED_TO.has(set) ? hand.get(key('*', e.url)) : undefined);
      if (h && h.from === 'unsure') { out.push({ set, e, f, inRound1: true, ...h }); continue; }
      const cls = classExtract(f);
      if (cls) { out.push({ set, e, f, inRound1: true, status: 'drop', category: 'lidar-extract', reason: cls, from: 'class-extract' }); continue; }
      out.push({ set, e, f, inRound1: true, status: 'keep' });
    }
  }
  // round 1's drops: the small scans come back, the unidentified ones follow the hand decision, the rest stay removed
  const before = new Map();
  const drops = fileAt(ROUND1, 'scripts/photomesh-search/curation/drops.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const d of drops) {
    if (!before.has(d.set)) { const E = setAt(BEFORE, d.set).entries; before.set(d.set, new Map([...E.map((e) => [urlKey(e.url), e]), ...E.map((e) => [e.url, e])])); }
    const e = before.get(d.set).get(d.url) ?? before.get(d.set).get(urlKey(d.url));
    if (!e) throw new Error(`round 1 drop not found in ${BEFORE}: ${d.set} ${d.url}`);
    const f = featureOf(d.set, e), h = hand.get(key(d.set, d.url));
    const base = { set: d.set, e, f, inRound1: false, round1: { category: d.category, reason: d.reason } };
    if (SMALL_CATEGORIES.includes(d.category)) out.push({ ...base, status: 'small-scans', reason: `round 1 removed it as ${d.category}: ${d.reason}`, from: 'round1-drop' });
    else if (d.category === 'unidentified' && h) out.push({ ...base, ...h });
    else out.push({ ...base, status: 'drop', category: d.category, reason: d.reason });
  }
  return out;
}

if (process.argv[1]?.endsWith('status.mjs')) {
  const S = statuses(), c = {};
  for (const s of S) { const k = `${s.inRound1 ? 'in round 1' : 'round-1 drop'} → ${s.status}${s.category ? `:${s.category}` : ''}${s.from ? ` (${s.from})` : ''}`; c[k] = (c[k] || 0) + 1; }
  console.log(Object.entries(c).sort().map(([k, v]) => `${String(v).padStart(6)}  ${k}`).join('\n'));
}
