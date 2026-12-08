#!/usr/bin/env node
// scan-tileset-health.mjs — look for the tileset defects that stop finer tiles from loading (Macao's MAX_VALUE GE,
// Lota's planet-sized box, underground spheres…) in every dataset of the aggregate sets.
//
//   node scripts/scan-tileset-health.mjs [--server http://[::1]:3412] [--sets world-all] [--depth 2]
//        [--externals 6] [--concurrency 24] [--per-host 4] [--timeout 30000] [--out <dir>] [--limit N]
//
// For each dataset of each set (collected as check-aggregate-sets.mjs does: the mosaic and its cut groups), reads its
// root tileset exactly as the mosaic references it (our /stream children with &depth=<depth>), follows up to
// --externals external tilesets in the first --depth levels, and for implicit tilesets GETs the root subtree. Every
// tileset read is checked with packages/tile-server/tileset-health.js (checkTileset, to --depth levels), and the
// mosaic leaf itself (its sphere and GE) is checked too. Bounded: at most 1 + externals + 1 requests per dataset.
//
// Writes <out>/results.json (one row per dataset, with its issues) and <out>/summary.md (counts per pattern, offenders).

import fs from 'node:fs/promises';
import path from 'node:path';
import { checkTileset, repairTileset, isBlocking } from '../packages/tile-server/tileset-health.js';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const SERVER = opt('server', 'http://[::1]:3412').replace(/\/$/, '');
const CONC = Number(opt('concurrency', 24));
const PER_HOST = Number(opt('per-host', 4));
const TIMEOUT = Number(opt('timeout', 30000));
const DEPTH = Number(opt('depth', 2));
const EXTERNALS = Number(opt('externals', 6));
const OUT = opt('out', '.local/tileset-health');
const LIMIT = Number(opt('limit', 0)) || Infinity;
const SETS = opt('sets', 'world-all').split(',').map((s) => s.trim()).filter(Boolean);

function limiter(n) {
  let active = 0; const q = [];
  const next = () => { if (active >= n || !q.length) return; active++; const { fn, res, rej } = q.shift(); fn().then(res, rej).finally(() => { active--; next(); }); };
  return (fn) => new Promise((res, rej) => { q.push({ fn, res, rej }); next(); });
}
const global = limiter(CONC);
const hosts = new Map();
const hostOf = (u) => { try { return new URL(u).host; } catch { return '?'; } };
const perHost = (u) => { const h = hostOf(u); if (!hosts.has(h)) hosts.set(h, limiter(PER_HOST)); return hosts.get(h); };

async function get(url, { json = true } = {}) {
  const deadline = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r({ status: 0, error: 'deadline' }), TIMEOUT + 5000))]);
  return perHost(url)(() => global(() => deadline((async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT);
    try {
      const r = await fetch(url, { signal: ctl.signal, redirect: 'follow' });
      if (!json) { r.body?.cancel().catch(() => {}); return { status: r.status, finalUrl: r.url }; }
      const text = await r.text();
      let body = null; try { body = JSON.parse(text); } catch { /* not JSON */ }
      return { status: r.status, body, finalUrl: r.url };
    } catch (e) {
      return { status: 0, error: e.name === 'AbortError' ? 'timeout' : (e.cause?.code || e.message) };
    } finally { clearTimeout(timer); }
  })())));
}

async function collect(setName) {
  const rows = [], seen = new Set();
  const walkTileset = async (url) => {
    if (seen.has(url)) return; seen.add(url);
    const r = await get(url);
    if (!r.body?.root) throw new Error(`mosaic ${url}: ${r.status} ${r.error || ''}`);
    const externals = [];
    (function walk(t) {
      const uri = t.content?.uri;
      if (uri) {
        const abs = new URL(uri, url).href;
        if (/\/aggregate\/tileset\.json/.test(new URL(abs).pathname) || /[?&]cell=/.test(abs)) externals.push(abs);
        else rows.push({ set: setName, url: abs, name: t.metadata?.properties?.name, format: t.metadata?.properties?.format,
          leaf: { sphere: t.boundingVolume?.sphere, geometricError: t.geometricError } });
      }
      for (const c of t.children || []) walk(c);
    })(r.body.root);
    await Promise.all(externals.map(walkTileset));
  };
  await walkTileset(`${SERVER}/aggregate/tileset.json?set=${encodeURIComponent(setName)}`);
  return rows;
}

/** External tileset contents in the first `depth` levels of a tree. */
function externalsIn(ts, base, depth) {
  const out = [];
  const walk = (t, d) => {
    const uri = t.content?.uri ?? t.content?.url;
    if (uri && /\.json$/i.test(new URL(uri, base).pathname)) out.push({ url: new URL(uri, base).href, depth: d });
    if (d < depth) for (const c of t.children || []) walk(c, d + 1);
  };
  if (ts.root) walk(ts.root, 0);
  return out;
}

const ownStream = (u) => /\/stream\/tileset\.json\?/.test(u);
async function scan(row) {
  const out = { ...row, issues: [] };
  const add = (where, list) => { for (const i of list) out.issues.push({ where, ...i }); };
  // the mosaic leaf: what the renderer sees before it opens the dataset
  const leafTs = { asset: { version: '1.1' }, geometricError: row.leaf.geometricError, root: { boundingVolume: { sphere: row.leaf.sphere }, geometricError: row.leaf.geometricError } };
  add('mosaic-leaf', checkTileset(leafTs, { maxDepth: 0 }).filter((i) => i.code !== 'ge-root-below'));
  const rootUrl = ownStream(row.url) && !/[?&]depth=/.test(row.url) ? `${row.url}&depth=${DEPTH}` : row.url;
  const r = await get(rootUrl);
  if (r.status !== 200 || !r.body?.root) { out.error = r.status ? `root HTTP ${r.status}` : `root ${r.error}`; return out; }
  add('root', checkTileset(r.body, { maxDepth: DEPTH }));
  out.repairable = repairTileset(r.body, { maxDepth: DEPTH }).repairs.length;
  // tiles whose GE the cap (16 × the radius) would still bring down in what this URL serves: 0 once the mosaic
  // hands the dataset out through the repairing /proxy
  out.capped = repairTileset(r.body, { maxDepth: DEPTH, capRadius: 'root' }).repairs.filter((x) => x.code === 'ge-cap').length;
  const base = r.finalUrl || rootUrl;
  // implicit: the root subtree must exist
  const imp = r.body.root.implicitTiling;
  if (imp?.subtrees?.uri) {
    const s = await get(new URL(imp.subtrees.uri.replace(/\{level\}|\{x\}|\{y\}|\{z\}/g, '0'), base).href, { json: false });
    if (s.status !== 200) out.issues.push({ where: 'root', path: 'root', code: 'implicit-no-subtree', detail: s.status || s.error });
  }
  // external tilesets in the first levels (bounded)
  const ext = externalsIn(r.body, base, DEPTH).slice(0, EXTERNALS);
  for (const e of ext) {
    const x = await get(e.url);
    if (x.status !== 200 || !x.body?.root) { out.issues.push({ where: `external@${e.depth}`, path: 'root', code: 'external-unreadable', detail: x.status || x.error }); continue; }
    add(`external@${e.depth}`, checkTileset(x.body, { maxDepth: Math.max(0, DEPTH - e.depth) }));
  }
  return out;
}

const all = [];
for (const s of SETS) {
  const rows = await collect(s);
  console.error(`${s}: ${rows.length} datasets`);
  all.push(...rows.slice(0, LIMIT));
}
let done = 0;
const t0 = Date.now();
const results = await Promise.all(all.map(async (row) => {
  const r = await scan(row);
  if (++done % 200 === 0) console.error(`  ${done}/${all.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return r;
}));
await fs.mkdir(OUT, { recursive: true });
await fs.writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));

const byCode = new Map();
for (const r of results) for (const code of new Set(r.issues.map((i) => i.code))) {
  const e = byCode.get(code) || { datasets: 0, names: [] }; e.datasets++; e.names.push(r.name || r.url); byCode.set(code, e);
}
const offenders = results.filter((r) => r.issues.length);
const blockingOf = (r) => r.issues.filter((i) => i.code === 'external-unreadable' || isBlocking(i));
const blocked = results.filter((r) => blockingOf(r).length);
const capped = results.filter((r) => r.capped > 0);
const md = [
  `# Tileset health scan — ${new Date().toISOString()}`, '',
  `Server ${SERVER}, sets ${SETS.join(', ')}, depth ${DEPTH}. ${results.length} datasets, ${offenders.length} with at least one defect, ${blocked.length} with a defect that stops finer tiles from loading (blocking), ${results.filter((r) => r.error).length} unreadable. ${capped.length} served with tiles whose GE is above 16 × the radius (uncapped).`, '',
  '## Patterns', '', '| pattern | blocking | datasets | examples |', '|---|---|---:|---|',
  ...[...byCode.entries()].sort((a, b) => b[1].datasets - a[1].datasets).map(([c, e]) => `| ${c} | ${['ge-child-above', 'ge-root-below', 'replace-empty-root'].includes(c) ? 'no' : c === 'ge-huge' ? 'when it overflows' : c === 'ge-nonfinite' ? 'at a tile' : 'yes'} | ${e.datasets} | ${e.names.slice(0, 4).join('; ').replace(/\|/g, '/')} |`), '',
  '## Blocking', '', '| set | format | name | issues |', '|---|---|---|---|',
  ...blocked.map((r) => `| ${r.set} | ${r.format || ''} | ${(r.name || '').replace(/\|/g, '/')} | ${blockingOf(r).map((i) => `${i.where}:${i.path} ${i.code}`).join('; ').replace(/\|/g, '/').slice(0, 400)} |`), '',
  '## All offenders', '', '| set | format | name | issues |', '|---|---|---|---|',
  ...offenders.map((r) => `| ${r.set} | ${r.format || ''} | ${(r.name || '').replace(/\|/g, '/')} | ${r.issues.map((i) => `${i.where}:${i.path} ${i.code}${i.detail !== undefined ? ` (${JSON.stringify(i.detail)})` : ''}`).join('; ').replace(/\|/g, '/').slice(0, 400)} |`),
  '', '## Served uncapped (GE above 16 × the radius)', '', ...capped.map((r) => `- ${r.name || r.url}: ${r.capped} tiles`),
  '', '## Unreadable', '', ...results.filter((r) => r.error).map((r) => `- ${r.name || r.url}: ${r.error}`), '',
].join('\n');
await fs.writeFile(path.join(OUT, 'summary.md'), md);
console.log(`${offenders.length}/${results.length} with defects, ${blocked.length} blocking — ${path.join(OUT, 'summary.md')}`);
