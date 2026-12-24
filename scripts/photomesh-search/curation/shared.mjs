/**
 * shared.mjs — what round 2 and round 3 share: the two layouts of the set files, a licence text written into an entry,
 * and the publisher names (an organisation's name, never an account's). Moved here from round2.mjs on 2026-12-24,
 * unchanged, so that round3.mjs can treat an entry it restores exactly as round 2 did.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, inline, isAgol } from './lib.mjs';
import { ROUND1, textAt } from './base.mjs';

// ── the set files' two layouts (as apply.mjs reads them) ────────────────────────────────────────────────────
export const flat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'number' || (Array.isArray(x) && x.every((y) => typeof y === 'number')));
export const pretty = (v, ind = '') => flat(v) ? inline(v)
  : Array.isArray(v) ? (v.length ? `[\n${v.map((x) => `${ind}  ${pretty(x, `${ind}  `)}`).join(',\n')}\n${ind}]` : '[]')
  : v && typeof v === 'object' ? `{\n${Object.entries(v).map(([k, x]) => `${ind}  ${JSON.stringify(k)}: ${pretty(x, `${ind}  `)}`).join(',\n')}\n${ind}}`
  : JSON.stringify(v);
export function load(set, commit = ROUND1) {
  const text = textAt(commit, set), eol = text.includes('\r\n') ? '\r\n' : '\n', lines = text.split(eol), json = JSON.parse(text);
  const h = lines.findIndex((l) => /^\s*"entries": \[/.test(l));
  const body = lines.slice(h + 1, h + 1 + json.entries.length);
  const oneline = body.every((l) => /^    \{ .* \},?$/.test(l));
  return { set, eol, json, oneline, head: lines.slice(0, h + 1), body: oneline ? body.map((l) => l.replace(/,$/, '')) : null, tail: oneline ? lines.slice(h + 1 + json.entries.length) : null, endNl: text.endsWith(eol) };
}
export function withLicence(e, L) {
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
export const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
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
export function scrub(e, f) {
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
