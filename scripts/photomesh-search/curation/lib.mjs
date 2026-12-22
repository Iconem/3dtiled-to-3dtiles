/**
 * lib.mjs — what the curation steps share: the set files (one entry per line), URL keys, polite fetching.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '../../..');
export const setDir = path.join(root, 'packages/tile-server/aggregate-sets');
export const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return [a.slice(2, i < 0 ? undefined : i), i < 0 ? true : a.slice(i + 1)]; }));
/** Raw answers that are too big to commit (the bulk search): rebuilt by agol-items.mjs. */
export const work = path.join(here, 'work');
export const UA = '3dtiled-photomesh-search (open-source 3D Tiles tooling; polite crawler)';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const SETS = fs.readdirSync(setDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();
export const readSet = (set) => JSON.parse(fs.readFileSync(path.join(setDir, `${set}.json`), 'utf8'));
/** Every entry of every committed set, with its set. */
export const allEntries = () => SETS.flatMap((set) => readSet(set).entries.map((e) => ({ set, e })));

/** The address an entry is read at: the inner URL of a proxied one. */
export const innerUrl = (u) => { const m = /[?&]url=([^&]+)/.exec(u); return m ? decodeURIComponent(m[1]) : u; };
export const urlKey = (u) => String(innerUrl(u)).replace(/^[a-z]+:\/\//i, '').split(/[?#]/)[0].toLowerCase()
  .replace(/\/tileset\.json$/, '').replace(/\/layers\/\d+\/?$/, '').replace(/\/+$/, '');
/** The ArcGIS service root of a URL (…/SceneServer, …/3DTilesServer), or null. */
export const serviceRoot = (u) => { const m = String(innerUrl(u)).split(/[?#]/)[0].match(/^(https?:\/\/.+?\/rest\/services\/.+?\/(?:SceneServer|3DTilesServer))/i); return m ? m[1] : null; };
export const isAgol = (u) => { try { return /(^|\.)arcgis\.com$/i.test(new URL(innerUrl(u)).host); } catch { return false; } };

export const strip = (h) => String(h ?? '').replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '’').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
/** The fields of a portal item the review reads, stripped of HTML and cut. */
export const slim = (it) => ({
  id: it.id, title: it.title, owner: it.owner, orgId: it.orgId ?? null, type: it.type, access: it.access, url: it.url ?? null,
  created: it.created, modified: it.modified, numViews: it.numViews ?? null,
  snippet: strip(it.snippet).slice(0, 300), description: strip(it.description).slice(0, 900),
  licenseInfo: strip(it.licenseInfo).slice(0, 1200), accessInformation: strip(it.accessInformation).slice(0, 300),
  tags: (it.tags ?? []).slice(0, 15), typeKeywords: (it.typeKeywords ?? []).filter((k) => /mesh|point|tiles|splat|3dobject|building|hosted/i.test(k)),
});

// ── polite fetching: a few requests per host at a time, 429/5xx retried with a growing pause ────────────────
const PER_HOST = Number(args['per-host'] ?? 4), slots = new Map();
const acquire = async (host) => {
  let s = slots.get(host); if (!s) slots.set(host, s = { n: 0, q: [] });
  if (s.n >= PER_HOST) await new Promise((r) => s.q.push(r));
  s.n++;
  return () => { s.n--; const next = s.q.shift(); if (next) next(); };
};
export let requests = 0;
/** GET a JSON document; `{ error }` answers of a portal come back as they are (a private item is an answer too). */
export async function getJson(url, { timeoutMs = 40000, tries = 5 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const release = await acquire(new URL(url).host);
    let wait = 0;
    try {
      requests++;
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 429 || res.status >= 500) { await res.arrayBuffer().catch(() => {}); throw new Error(`HTTP ${res.status}`); }
      const txt = await res.text();
      try { return JSON.parse(txt); } catch { return { error: { code: res.status, message: 'not JSON' } }; }
    } catch (e) {
      if (attempt >= tries - 1) return { error: { code: 0, message: String(e.message || e) } };
      wait = 1500 * 2 ** attempt;
    } finally { release(); if (wait) await sleep(wait); }
  }
}
export async function pool(items, fn, width = 4) {
  let i = 0;
  await Promise.all(Array.from({ length: width }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}
export const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
export const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
  : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`
  : JSON.stringify(v);
