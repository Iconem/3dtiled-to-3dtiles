#!/usr/bin/env node
// check-viewer-views.mjs — open the 3DTRjs viewer headless on a list of views and report what each one loaded.
//
//   node scripts/check-viewer-views.mjs <views.json> <outDir> [--viewer http://localhost:3420] [--settle 45000]
//        [--cors-extension] [--only name1,name2] [--timeout 240000]
//
// views.json: [{ "name": "strasbourg", "query": "format=aggregate&preset=agg-world&view=7.75,48.58,600,0,-45,0" }, …]
// (`query` is appended to --viewer; a full `url` may be given instead.)
//
// Per view, it records console errors and warnings, uncaught exceptions, requests that failed (with Chrome's CORS
// or block reason) or answered ≥ 400, the renderer's `load-error` events, and which mosaic datasets have visible
// tiles (by name and format), then takes a screenshot. Results go to <outDir>/report.json and <outDir>/<name>.png.
//
// --cors-extension emulates an "Allow CORS" browser extension through DevTools (Fetch domain): it SETS permissive
// Access-Control-* headers on every response and answers preflights. Run once with and once without to see what such
// an extension changes.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const [viewsFile, outDir] = args;
if (!viewsFile || !outDir) { console.error('usage: check-viewer-views.mjs <views.json> <outDir> [--viewer URL] [--cors-extension]'); process.exit(1); }
const VIEWER = opt('viewer', 'http://localhost:3420').replace(/\/$/, '');
const SETTLE = Number(opt('settle', 45000));
const TIMEOUT = Number(opt('timeout', 240000));
const ONLY = opt('only', '').split(',').filter(Boolean);
const CORS_EXT = args.includes('--cors-extension');
// --renderer cesium: the views open in CesiumJS (renderer=cesium is added to each URL) and are measured there
const CESIUM = opt('renderer', '3dtrjs') === 'cesium';
// --probe-dataset <text>: dump the first levels of that dataset's subtree (3DTRjs): load state, used, visible, active, error
const PROBE_DS = opt('probe-dataset', null);
// --probe-url <url>: fetch it from the page and report whether CORS let it through (shows the extension is active)
const PROBE = opt('probe-url', null);
let views = JSON.parse(await fs.readFile(viewsFile, 'utf8'));
if (ONLY.length) views = views.filter((v) => ONLY.includes(v.name));
await fs.mkdir(outDir, { recursive: true });

const CHROME = await (async () => {
  for (const p of ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) {
    try { await fs.access(p); return p; } catch { /* next */ }
  }
  throw new Error('no chrome found');
})();

// An "allow CORS" browser extension, emulated through DevTools: every response gets permissive CORS headers (what such
// extensions set), and a preflight is answered 204. Chrome 137+ ignores --load-extension, so a real one cannot be loaded.
const CORS_HEADERS = [['Access-Control-Allow-Origin', '*'], ['Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, HEAD, OPTIONS, PATCH'],
  ['Access-Control-Allow-Headers', '*'], ['Access-Control-Expose-Headers', '*']].map(([name, value]) => ({ name, value }));

// CesiumJS (renderer=cesium): the 3D Tiles tilesets among the scene primitives; what each renders, per dataset (the
// semantic NAME of the nearest tile with class 'dataset' metadata), after `settle` ms of rendering.
const EVAL_CESIUM = (settle) => `(async () => {
  const v = window.viewer, errors = [];
  const sets = []; for (let i = 0; i < v.scene.primitives.length; i++) { const p = v.scene.primitives.get(i); if (p && p.root && p.tileFailed) sets.push(p); }
  for (const ts of sets) ts.tileFailed.addEventListener((e) => errors.push(String(e.url || '').slice(0, 200) + ' — ' + String(e.message).slice(0, 200)));
  const t0 = Date.now();
  while (Date.now() - t0 < ${settle}) { v.scene.requestRender(); await new Promise((r) => setTimeout(r, 250)); }
  const nameOf = (t) => { for (let x = t; x; x = x.parent) { const m = x.metadata; try { if (m && m.class?.id === 'dataset') return (m.getPropertyBySemantic?.('NAME') ?? m.getProperty?.('name')) + ' [' + (m.getProperty?.('format') || '3dtiles') + ']'; } catch {} } return null; };
  const perDataset = {}; let visible = 0;
  for (const ts of sets) for (const t of ts._selectedTiles || []) { visible++; const d = nameOf(t) || '(no dataset)'; perDataset[d] = (perDataset[d] || 0) + 1; }
  const st = sets.map((ts) => ({ loaded: ts.statistics?.numberOfLoadedTilesTotal, pending: ts.statistics?.numberOfPendingRequests, processing: ts.statistics?.numberOfTilesProcessing, selected: ts._selectedTiles?.length, contentReady: ts.statistics?.numberOfTilesWithContentReady }));
  return JSON.stringify({ renderer: 'cesium', visible, perDataset, stats: st, loadErrors: errors.slice(0, 40), loadErrorCount: errors.length, href: location.href });
})()`;

const EVAL = (settle) => `(async () => {
  const T = window.tiles3dtr, tiles = T.tiles, errors = [];
  tiles.addEventListener('load-error', (e) => errors.push((e.url || e.tile?.content?.uri || '') .slice(0, 200) + ' — ' + String(e.error?.message || e.error).slice(0, 200)));
  const t0 = Date.now();
  while (Date.now() - t0 < ${settle}) { T.invalidate(); await new Promise((r) => setTimeout(r, 250)); }
  const datasetOf = (t) => { for (let x = t; x; x = x.parent) { const p = x.metadata?.properties; if (x.metadata?.class === 'dataset' && p) return p.name + ' [' + (p.format || '3dtiles') + ']'; } return null; };
  const perDataset = {};
  for (const t of tiles.visibleTiles) { const d = datasetOf(t) || '(no dataset)'; perDataset[d] = (perDataset[d] || 0) + 1; }
  const res = performance.getEntriesByType('resource');
  const byHost = {};
  for (const r of res) { let h; try { h = new URL(r.name).host; } catch { h = '?'; } const k = h + ' ' + (r.responseStatus || 0); byHost[k] = (byHost[k] || 0) + 1; }
  let probe = null;
  if (${JSON.stringify(PROBE)}) { try { const pr = await fetch(${JSON.stringify(PROBE)}); probe = 'HTTP ' + pr.status; } catch (e) { probe = 'blocked: ' + e.message; } }
  const s = T.store.getState();
  // what fills the tile cache: per dataset (top 12), per loading state, used or not, and the bytes of each
  const cacheBy = {}, states = {}, used = { used: 0, unused: 0 };
  for (const t of tiles.lruCache.itemSet?.keys?.() ?? []) {
    const d = datasetOf(t) || '(no dataset)';
    const e = cacheBy[d] || (cacheBy[d] = { n: 0, mb: 0 });
    e.n++; e.mb += (tiles.lruCache.bytesMap?.get(t) || 0) / 1e6;
    const st = t.internal?.loadingState ?? t.__loadingState; states[st] = (states[st] || 0) + 1;
    tiles.lruCache.isUsed(t) ? used.used++ : used.unused++;
  }
  const cacheTop = Object.entries(cacheBy).sort((a, b) => b[1].n - a[1].n).slice(0, 12).map(([k, v]) => k + ': ' + v.n + ' tiles, ' + v.mb.toFixed(0) + ' MB');
  // where the camera is (ECEF, in the tiles group's frame) and the tiles the traversal used, first 25
  const cam = T.camera.position, gm = tiles.group.matrixWorld.elements;
  const usedTiles = [];
  for (const t of tiles.lruCache.usedSet ?? []) {
    if (usedTiles.length >= 25) break;
    const bv = t.boundingVolume || {};
    usedTiles.push({ depth: t.internal?.depth ?? t.__depth, uri: String(t.content?.uri ?? '').slice(-90), name: t.metadata?.properties?.name,
      ge: t.geometricError, sphereR: bv.sphere?.[3], region: !!bv.region, box: !!bv.box, children: t.children?.length ?? 0,
      state: t.internal?.loadingState, inFrustum: t.traversal?.inFrustum ?? t.__inFrustum, error: t.traversal?.error ?? t.__error });
  }
  let dsTree = null;
  if (${JSON.stringify(PROBE_DS)}) {
    let top = null; tiles.traverse?.((t) => { if (!top && t.metadata?.class === 'dataset' && String(t.metadata.properties?.name).includes(${JSON.stringify(PROBE_DS)})) top = t; return !!top; });
    if (!top) { const q = [tiles.root]; while (q.length && !top) { const t = q.shift(); if (t.metadata?.class === 'dataset' && String(t.metadata.properties?.name).includes(${JSON.stringify(PROBE_DS)})) top = t; else q.push(...(t.children || [])); } }
    dsTree = [];
    (function walk(t, d) { if (dsTree.length > 120) return; const tr = t.traversal || {}, i = t.internal || {};
      dsTree.push([d, i.loadingState, tr.used ? 'U' : '-', tr.visible ? 'V' : '-', tr.active ? 'A' : '-', tr.inFrustum ? 'F' : '-', tr.allChildrenReady ? 'R' : '-', +(tr.error ?? -1).toFixed(1), +(t.geometricError ?? -1).toFixed(1), t.refine, i.hasRenderableContent ? 'c' : '', (t.children || []).length].join(' '));
      if (d < 7) for (const c of t.children || []) walk(c, d + 1); })(top, 0);
  }
  return JSON.stringify({ dsTree, probe, camera: [cam.x, cam.y, cam.z].map((v) => Math.round(v)), cameraLen: Math.round(cam.length()), groupMatrix: gm.map((v) => +v.toFixed(3)), usedTiles, cacheTop, cacheStates: states, cacheUsed: used, cacheDatasets: Object.keys(cacheBy).length, stats: tiles.stats, visible: tiles.visibleTiles.size, perDataset, loadErrors: errors.slice(0, 40), loadErrorCount: errors.length,
    byHost, status: s.status, error: s.error ?? s.errorMessage ?? null, canvas: !!document.querySelector('canvas'), href: location.href,
    cache: { bytes: tiles.lruCache.cachedBytes, maxBytes: tiles.lruCache.maxBytesSize, items: tiles.lruCache.itemSet?.size, maxItems: tiles.lruCache.maxSize } });
})()`;

async function runView(v) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'cdp-views-'));
  const flags = [`--headless=new`, `--remote-debugging-port=0`, `--user-data-dir=${profile}`, `--window-size=1280,800`, '--hide-scrollbars',
    '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disk-cache-size=33554432'];   // a mosaic view downloads GBs: keep the profile small
  const chrome = spawn(CHROME, [...flags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  // always: kill Chrome and delete its profile, also when the view fails or the script is stopped (profiles filled C: once)
  const cleanup = () => { try { chrome.kill(); } catch {} };
  process.once('exit', cleanup);
  try { return await drive(v, chrome); }
  finally {
    cleanup(); process.off('exit', cleanup);
    await new Promise((r) => setTimeout(r, 800));
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }).catch(() => {});
  }
}

async function drive(v, chrome) {
  let port = 0;
  chrome.stderr.on('data', (d) => { const m = String(d).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/); if (m) port = Number(m[1]); });
  const t0 = Date.now();
  while (!port) { if (Date.now() - t0 > 20000) throw new Error('no devtools port'); await new Promise((r) => setTimeout(r, 200)); }
  // with an extension the first target may be its service worker: wait for the page
  let page;
  for (let i = 0; i < 50 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); if (!page) await new Promise((r) => setTimeout(r, 200)); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map();
  const log = { console: [], exceptions: [], failed: [], http: [] };
  const reqUrl = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    const p = m.params;
    if (m.method === 'Fetch.requestPaused') {
      if (p.responseErrorReason || p.responseStatusCode == null) send('Fetch.continueRequest', { requestId: p.requestId });   // failed before any response
      else if (p.request.method === 'OPTIONS') send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: CORS_HEADERS });
      else send('Fetch.continueResponse', { requestId: p.requestId, responseCode: p.responseStatusCode, responsePhrase: p.responseStatusText || undefined, responseHeaders: [...(p.responseHeaders || []).filter((h) => !/^access-control-/i.test(h.name)), ...CORS_HEADERS] });
      return;
    }
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(p.type)) log.console.push(`${p.type}: ${p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
    else if (m.method === 'Runtime.exceptionThrown') log.exceptions.push((p.exceptionDetails.exception?.description || p.exceptionDetails.text || '').slice(0, 400));
    else if (m.method === 'Network.requestWillBeSent') reqUrl.set(p.requestId, p.request.url);
    else if (m.method === 'Network.loadingFailed' && !p.canceled) log.failed.push(`${(reqUrl.get(p.requestId) || '').slice(0, 220)} — ${p.errorText}${p.corsErrorStatus ? ' CORS:' + p.corsErrorStatus.corsError : ''}${p.blockedReason ? ' blocked:' + p.blockedReason : ''}`);
    else if (m.method === 'Network.responseReceived' && p.response.status >= 400) log.http.push(`${p.response.status} ${p.response.url.slice(0, 220)}`);
  };
  // every call answers within 60 s (an evaluation: its settle time + 2 min), or resolves empty: one stuck command must not hang the whole run
  const send = (method, params = {}, ms = 60000) => new Promise((res) => {
    const id = ++seq; const timer = setTimeout(() => { pending.delete(id); res({ timeout: method }); }, ms);
    pending.set(id, (m) => { clearTimeout(timer); res(m); }); ws.send(JSON.stringify({ id, method, params }));
  });
  let lastEval = null;
  const evalJs = async (expression) => { const m = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, (v.settle ?? SETTLE) + 120000); lastEval = m; return m.result?.result?.value; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  // only what tiles and tilesets load through (fetch, XHR): the page's own documents and scripts are left alone
  if (CORS_EXT) await send('Fetch.enable', { patterns: ['Fetch', 'XHR'].map((resourceType) => ({ urlPattern: '*', resourceType, requestStage: 'Response' })) });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  let url = v.url || `${VIEWER}/?${v.query}`;
  if (CESIUM) url = url.replace(/([?&])renderer=[^&]*&?/, '$1').replace(/[?&]$/, '') + (url.includes('?') ? '&' : '?') + 'renderer=cesium';
  await send('Page.navigate', { url });
  let ready = false;
  const t1 = Date.now();
  while (Date.now() - t1 < TIMEOUT) { if (await evalJs(CESIUM ? "(() => { const v = window.viewer; if (!v) return false; for (let i = 0; i < v.scene.primitives.length; i++) { const p = v.scene.primitives.get(i); if (p && p.root && p.tileFailed) return true; } return false; })()" : '!!(window.tiles3dtr && window.tiles3dtr.tiles)')) { ready = true; break; } await new Promise((r) => setTimeout(r, 1000)); }
  let result = null;
  if (!ready) result = { notReadyEval: JSON.stringify(lastEval).slice(0, 600) };
  if (ready) { try { result = JSON.parse(await evalJs((CESIUM ? EVAL_CESIUM : EVAL)(v.settle ?? SETTLE))); } catch (e) { result = { evalError: String(e) }; } }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const png = path.join(outDir, `${v.name}.png`);
  if (shot.result?.data) await fs.writeFile(png, Buffer.from(shot.result.data, 'base64'));
  ws.close();
  const dedupe = (a) => { const m = new Map(); for (const x of a) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].map(([k, n]) => (n > 1 ? `${n}× ${k}` : k)).slice(0, 40); };
  return { name: v.name, url, ready, png, ...result, console: dedupe(log.console), exceptions: dedupe(log.exceptions), failed: dedupe(log.failed), http: dedupe(log.http) };
}

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));   // runs the 'exit' cleanups
const report = [];
for (const v of views) {
  process.stderr.write(`${v.name} … `);
  try {
    const r = await runView(v);
    report.push(r);
    process.stderr.write(`${r.ready ? 'ready' : 'NOT READY'}, ${r.visible ?? '?'} visible, ${Object.keys(r.perDataset || {}).length} datasets, ${r.loadErrorCount ?? '?'} load errors, ${r.failed.length} failed requests\n`);
  } catch (e) { report.push({ name: v.name, error: String(e) }); process.stderr.write(`error ${e}\n`); }
  await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 1));
}
console.log(path.join(outDir, 'report.json'));
