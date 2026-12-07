#!/usr/bin/env node
// check-aggregate-sets.mjs — open every dataset of every aggregate set the way a viewer would.
//
//   node scripts/check-aggregate-sets.mjs [--server http://[::1]:3412] [--sets cities,flai] [--origin https://demo.3dtiled.iconem.com]
//        [--concurrency 24] [--per-host 6] [--timeout 30000] [--out <dir>] [--no-leaf] [--limit N]
//
// For each set listed by <server>/aggregate/demo.json (minus the umbrella sets `open` and `world`, unless named in
// --sets), it fetches the mosaic, follows its depth-cut external tilesets (/aggregate/…&cell=), and collects every
// dataset tile: its child root URL exactly as the mosaic references it. Then for each dataset:
//
//   1. GET the child root with an Origin header (as a browser on --origin would send): status, content type,
//      Access-Control-Allow-Origin, and whether the body is a tileset.
//   2. Walk down to the first content (following external tilesets and implicit-tiling templates), GET it,
//      and sniff its magic (glb, b3dm, pnts, i3dm, cmpt, json, spz…).
//
// Writes <out>/results.json (one row per dataset) and <out>/summary.md (failures by set, format, host, reason).
// A dataset is OK when both steps succeed and both answers carry a CORS header a browser would accept.

import fs from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const flag = (n) => args.includes(`--${n}`);
const SERVER = opt('server', 'http://[::1]:3412').replace(/\/$/, '');
const ORIGIN = opt('origin', 'https://demo.3dtiled.iconem.com');
const CONC = Number(opt('concurrency', 24));
const PER_HOST = Number(opt('per-host', 6));
const TIMEOUT = Number(opt('timeout', 30000));
const OUT = opt('out', '.local/aggregate-check');
const LIMIT = Number(opt('limit', 0)) || Infinity;
const ONLY = opt('sets', '').split(',').map((s) => s.trim()).filter(Boolean);
const NO_LEAF = flag('no-leaf');
const RETRY = opt('retry', null);            // a results.json: re-probe only its failed rows, keep the rest

// ── small concurrency helpers ─────────────────────────────────────────────────────────────────────
function limiter(n) {
  let active = 0; const q = [];
  const next = () => { if (active >= n || !q.length) return; active++; const { fn, res, rej } = q.shift(); fn().then(res, rej).finally(() => { active--; next(); }); };
  return (fn) => new Promise((res, rej) => { q.push({ fn, res, rej }); next(); });
}
const global = limiter(CONC);
const hosts = new Map();
const hostOf = (u) => { try { return new URL(u).host; } catch { return '?'; } };
const perHost = (u) => { const h = hostOf(u); if (!hosts.has(h)) hosts.set(h, limiter(PER_HOST)); return hosts.get(h); };

async function get(url, { json = false, maxBytes = 65536 } = {}) {
  // a hard deadline on top of the abort: an aborted fetch whose body was being read sometimes never settles
  const deadline = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r({ status: 0, error: `deadline ${TIMEOUT + 5000} ms` }), TIMEOUT + 5000))]);
  return perHost(url)(() => global(() => deadline((async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT);
    const t0 = Date.now();
    try {
      const r = await fetch(url, { headers: { Origin: ORIGIN, Accept: '*/*' }, signal: ctl.signal, redirect: 'follow' });
      const info = { status: r.status, type: r.headers.get('content-type') || '', acao: r.headers.get('access-control-allow-origin'),
        finalUrl: r.url, ms: 0 };
      if (json) {
        const text = await r.text();
        info.bytes = text.length;
        try { info.body = JSON.parse(text); } catch { info.body = null; info.head = text.slice(0, 200); }
      } else {
        // read only the first bytes: enough to sniff, and a 50 MB tile does not stall the run
        const reader = r.body?.getReader();
        const chunks = []; let n = 0;
        while (reader && n < maxBytes) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; }
        reader?.cancel().catch(() => {});           // not awaited: a cancel can hang
        info.head = Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, 64);
        info.bytes = n;
      }
      info.ms = Date.now() - t0;
      return info;
    } catch (e) {
      return { status: 0, error: e.name === 'AbortError' ? `timeout ${TIMEOUT} ms` : (e.cause?.code || e.cause?.message || e.message), ms: Date.now() - t0 };
    } finally { clearTimeout(timer); }
  })())));
}

const corsOk = (acao) => acao === '*' || acao === ORIGIN;

function magic(buf) {
  if (!buf || !buf.length) return 'empty';
  const s4 = buf.subarray(0, 4).toString('latin1');
  if (['glTF', 'b3dm', 'pnts', 'i3dm', 'cmpt', 'subt'].includes(s4)) return s4;
  if (buf[0] === 0x1f && buf[1] === 0x8b) return 'gzip';
  if (s4 === 'NGSP') return 'spz';
  if (buf[0] === 0x28 && buf[1] === 0xb5 && buf[2] === 0x2f && buf[3] === 0xfd) return 'zstd';
  if (s4.startsWith('PK')) return 'zip';
  if (s4 === 'DRAC') return 'draco';
  const t = buf.toString('utf8').trimStart();
  if (t.startsWith('{') || t.startsWith('[')) return 'json';
  if (t.startsWith('<')) return 'html';
  return `bin:${buf.subarray(0, 4).toString('hex')}`;
}

// ── collect the datasets of a set, following the depth cut's external tilesets ──────────────────────
async function collect(setName) {
  const rows = [];
  const seen = new Set();
  const walkTileset = async (url) => {
    if (seen.has(url)) return; seen.add(url);
    const r = await get(url, { json: true });
    if (!r.body?.root) throw new Error(`mosaic ${url}: ${r.status} ${r.error || r.head || ''}`);
    const externals = [];
    (function walk(t) {
      const uri = t.content?.uri;
      if (uri) {
        const abs = new URL(uri, url).href;
        if (/\/aggregate\/tileset\.json/.test(new URL(abs).pathname) || /[?&]cell=/.test(abs)) externals.push(abs);
        else rows.push({ set: setName, url: abs, ...(t.metadata?.properties || {}), radius: t.boundingVolume?.sphere?.[3] ?? null });
      }
      for (const c of t.children || []) walk(c);
    })(r.body.root);
    await Promise.all(externals.map(walkTileset));
  };
  await walkTileset(`${SERVER}/aggregate/tileset.json?set=${encodeURIComponent(setName)}`);
  return rows;
}

// ── probe one dataset ──────────────────────────────────────────────────────────────────────────────
function firstContent(ts, baseUrl) {
  const root = ts.root;
  if (!root) return null;
  // implicit tiling: the root subtree, which always exists (the root tile itself may have no content: NRW's OGC API
  // answers 404 for 0_0_0.glb, and its subtree says so); else the root tile's content
  const fill = (u) => u.replace(/\{level\}|\{x\}|\{y\}|\{z\}/g, '0');
  if (root.implicitTiling) {
    const uri = root.implicitTiling.subtrees?.uri ?? root.content?.uri;
    if (uri) return new URL(fill(uri), baseUrl).href;
  }
  const q = [root];
  while (q.length) {
    const t = q.shift();
    const c = t.content?.uri ?? t.content?.url ?? t.contents?.[0]?.uri;
    if (c) {
      if (t.implicitTiling) return new URL(fill(t.implicitTiling.subtrees?.uri ?? c), baseUrl).href;
      return new URL(c, baseUrl).href;
    }
    for (const ch of t.children || []) q.push(ch);
  }
  return null;
}

async function probe(row) {
  const out = { ...row, host: hostOf(row.url) };
  const srcUrl = (() => { try { return new URL(row.url).searchParams.get('url'); } catch { return null; } })();
  out.sourceHost = srcUrl ? hostOf(srcUrl) : out.host;
  const r = await get(row.url, { json: true });
  out.root = { status: r.status, type: r.type, acao: r.acao, ms: r.ms, error: r.error };
  if (r.status !== 200 || !r.body) {
    out.ok = false;
    out.reason = r.status === 0 ? `root: network ${r.error}` : `root: HTTP ${r.status}`;
    if (r.body?.error) out.detail = String(r.body.error).slice(0, 300);
    else if (r.head) out.detail = String(r.head).slice(0, 200);
    return out;
  }
  if (!corsOk(r.acao)) { out.ok = false; out.reason = `root: no CORS (${r.acao ?? 'none'})`; return out; }
  if (!r.body.root) { out.ok = false; out.reason = 'root: not a tileset'; out.detail = JSON.stringify(r.body).slice(0, 200); return out; }
  // 3DTRjs 0.5.x reads json.asset.version unguarded (TilesRendererBase.preprocessTileset); CesiumJS refuses it too
  if (!r.body.asset?.version) { out.noAsset = true; out.ok = false; out.reason = 'root: no asset.version'; return out; }
  if (r.body.asset?.extras?.failed) { out.ok = false; out.reason = 'root: failed'; out.detail = String(r.body.asset.extras.failed).slice(0, 300); return out; }
  out.rootTransform = !!r.body.root.transform;
  if (NO_LEAF) { out.ok = true; return out; }
  // descend to a real tile content, through up to 4 external tilesets
  let ts = r.body, base = r.finalUrl || row.url;
  for (let hop = 0; hop < 5; hop++) {
    const c = firstContent(ts, base);
    if (!c) { out.ok = false; out.reason = 'leaf: no content in tree'; return out; }
    const isJson = /\.json(\?|$)/i.test(new URL(c).pathname) || /\/tileset\.json/.test(c);
    const lr = await get(c, { json: isJson });
    out.leaf = { url: c.length > 300 ? c.slice(0, 300) + '…' : c, status: lr.status, type: lr.type, acao: lr.acao, ms: lr.ms, error: lr.error, hop };
    if (lr.status !== 200 && lr.status !== 206) {
      out.ok = false; out.reason = lr.status === 0 ? `leaf: network ${lr.error}` : `leaf: HTTP ${lr.status}`; return out;
    }
    if (!corsOk(lr.acao)) { out.ok = false; out.reason = `leaf: no CORS (${lr.acao ?? 'none'})`; return out; }
    if (isJson) {
      if (!lr.body?.root) { out.ok = false; out.reason = 'leaf: json not a tileset'; return out; }
      if (!lr.body.asset?.version) { out.noAsset = true; out.ok = false; out.reason = 'leaf: external tileset without asset.version'; return out; }
      ts = lr.body; base = lr.finalUrl || c; continue;
    }
    out.leaf.magic = magic(lr.head);
    if (['html', 'empty'].includes(out.leaf.magic)) { out.ok = false; out.reason = `leaf: ${out.leaf.magic} body`; return out; }
    if (out.leaf.magic === 'json') {
      // an I3S/other JSON content would be wrong for a 3D Tiles client; a .json tileset was handled above
      out.ok = false; out.reason = 'leaf: JSON where a tile was expected'; return out;
    }
    out.ok = true; return out;
  }
  out.ok = false; out.reason = 'leaf: too many external hops'; return out;
}

// ── run ────────────────────────────────────────────────────────────────────────────────────────────
const demo = await (await fetch(`${SERVER}/aggregate/demo.json`)).json();
let sets = Object.keys(demo).filter((s) => !['open', 'world'].includes(s));
if (ONLY.length) sets = ONLY;
console.error(`server ${SERVER}, origin ${ORIGIN}, sets: ${sets.join(', ')}`);

const all = [];
let kept = [];
if (RETRY) {
  const prev = JSON.parse(await fs.readFile(RETRY, 'utf8'));
  kept = prev.filter((r) => r.ok);
  for (const r of prev.filter((x) => !x.ok && x.url)) {
    const { ok, reason, detail, root, leaf, noAsset, host, sourceHost, rootTransform, ...row } = r;
    all.push(row);
  }
  sets = [];
  console.error(`retrying ${all.length} failed rows of ${RETRY} (${kept.length} kept)`);
}
for (const s of sets) {
  try {
    const rows = await collect(s);
    console.error(`  ${s}: ${rows.length} datasets`);
    all.push(...rows.slice(0, LIMIT));
  } catch (e) { console.error(`  ${s}: mosaic failed — ${e.message}`); all.push({ set: s, url: null, ok: false, reason: `mosaic: ${e.message}` }); }
}

let done = 0;
const t0 = Date.now();
const results = [...kept, ...await Promise.all(all.map(async (row) => {
  const r = row.url ? await probe(row) : row;
  if (++done % 100 === 0) console.error(`  ${done}/${all.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return r;
}))];

await fs.mkdir(OUT, { recursive: true });
await fs.writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));

const tally = (keyFn) => {
  const m = new Map();
  for (const r of results) { const k = keyFn(r); const e = m.get(k) || { ok: 0, fail: 0 }; r.ok ? e.ok++ : e.fail++; m.set(k, e); }
  return [...m.entries()].sort((a, b) => b[1].fail - a[1].fail || a[0].localeCompare(b[0]));
};
const table = (title, rows) => [`## ${title}`, '', '| key | ok | fail |', '|---|---:|---:|', ...rows.map(([k, v]) => `| ${k} | ${v.ok} | ${v.fail} |`), ''].join('\n');
const reasons = new Map();
for (const r of results.filter((x) => !x.ok)) { const k = String(r.reason).replace(/\d{3,} ms/, 'N ms'); reasons.set(k, (reasons.get(k) || 0) + 1); }
const ok = results.filter((r) => r.ok).length;
const md = [
  `# Aggregate set check — ${new Date().toISOString()}`, '',
  `Server ${SERVER}, Origin ${ORIGIN}. ${ok} of ${results.length} datasets load (root and first tile, CORS checked).`, '',
  table('By set', tally((r) => r.set)),
  table('By format', tally((r) => r.format || '3dtiles')),
  table('By source host (failures only listed hosts)', tally((r) => r.sourceHost || r.host).filter(([, v]) => v.fail)),
  '## Reasons', '', ...[...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `- ${n} × ${k}`), '',
  '## Failing datasets', '', '| set | format | name | host | reason | detail |', '|---|---|---|---|---|---|',
  ...results.filter((r) => !r.ok).map((r) => `| ${r.set} | ${r.format || ''} | ${(r.name || '').replace(/\|/g, '/')} | ${r.sourceHost || r.host || ''} | ${r.reason} | ${(r.detail || r.root?.error || '').replace(/[|\n]/g, ' ').slice(0, 160)} |`),
  '',
].join('\n');
await fs.writeFile(path.join(OUT, 'summary.md'), md);
console.log(`${ok}/${results.length} OK — ${path.join(OUT, 'summary.md')}`);
