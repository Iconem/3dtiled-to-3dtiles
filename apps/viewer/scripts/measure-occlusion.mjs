// measure-occlusion.mjs: walk a fixed camera path through a tileset in the viewer, in headless Chrome, once without the
// occlusion plugin and once per mode, and print what was loaded each time.
//
//   node apps/viewer/scripts/measure-occlusion.mjs --viewer http://localhost:5199 [--kind mesh|points]
//        [--tileset <url>] [--type mesh|pointcloud] [--path path.json]
//        [--modes off,measure,cap,cap-delay] [--sse 8] [--sub 2] [--shots <dir>] [--out result.json]
//        [--width 1280] [--height 720] [--occ scale=0.25,k=3] [--level 0.5] [--gpu] [--trace 20]
//
// The viewer has to be running (`pnpm exec vite --port 5199` in apps/viewer, or a built copy under `vite preview`).
// Without --tileset (or OCCLUSION_TILESET in the environment) the synthetic interior of occlusion-fixture.mjs is
// written to a temporary folder and served from this process. A private tileset goes in the environment variable: its
// URL is never printed, and only its counts are.
//
// A walk stops at every step until nothing loads any more and the plugin has no read on its way, so the counts do not
// depend on the machine's speed (the times do: headless Chrome draws in software). Each mode is a fresh Chrome
// profile: nothing is cached from the mode before.
//
//   requests, MB   what the tileset's host served, from Chrome's network events
//   --shots        a picture of the 3D view at every waypoint; each mode is then compared with `off`, pixel by pixel
//   --level f      without --path: the height of the walk in the root's volume, 0 its bottom, 1 its top (default 0.5);
//                  an interior is walked near its floor, e.g. 0.05
//   --gpu          let Chrome use the machine's GPU (default: software rendering, the same everywhere); the report
//                  names the renderer it got
//   --trace n      the first n reads of the plugin, one line each: frame, pass, each drawn tile as depth:pixels
//
// For a private tileset every request that does not go to the viewer's own host is counted (its tiles may be served
// from another host than its tileset.json), and addresses are cut out of page errors.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { buildFixture } from './occlusion-fixture.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const viewer = opt('viewer', 'http://localhost:5199').replace(/\/$/, '');
const kind = opt('kind', 'mesh');
const modes = opt('modes', 'off,measure,cap').split(',');
const width = Number(opt('width', 1280)), height = Number(opt('height', 720));
const sub = Math.max(1, Number(opt('sub', 2)));
const shots = opt('shots', null), outFile = opt('out', null);
const settleMs = Number(opt('settle', 45000));
let tileset = opt('tileset', process.env.OCCLUSION_TILESET || null);
const isPrivate = !!tileset;
let waypoints = opt('path', null) ? JSON.parse(fs.readFileSync(opt('path', null), 'utf8')) : null;

// ── the fixture, served from here ─────────────────────────────────────────────────────────────────────────────────
let server = null;
if (!tileset) {
  const dir = opt('fixture', path.join(os.tmpdir(), 'occlusion-fixture'));
  const built = buildFixture(dir, { kind });
  waypoints ??= built.path;
  console.log(`fixture: synthetic interior, ${kind}, ${built.tiles} tiles, ${(built.bytes / 1048576).toFixed(1)} MB`);
  server = http.createServer((req, res) => {
    const file = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(dir)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (e, data) => {
      const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
      if (e) { res.writeHead(404, headers); res.end(); return; }
      res.writeHead(200, { ...headers, 'Content-Type': file.endsWith('.json') ? 'application/json' : 'model/gltf-binary', 'Content-Length': data.length });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  tileset = `http://127.0.0.1:${server.address().port}/${kind}/tileset.json`;
}
const type = opt('type', isPrivate ? 'mesh' : kind === 'points' ? 'pointcloud' : 'mesh');
const tilesOrigin = new URL(tileset).origin, viewerOrigin = new URL(viewer).origin;
const counted = (url) => { const u = new URL(url); return u.origin === tilesOrigin || (isPrivate && /^https?:$/.test(u.protocol) && u.origin !== viewerOrigin); };

// ── what runs in the page ─────────────────────────────────────────────────────────────────────────────────────────
const PAGE = String.raw`(() => {
  const H = () => window.tiles3dtr;
  const tiles = () => H().tiles;
  const plugin = () => tiles().getPluginByName('OCCLUSION_REFINE_PLUGIN');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const counts = { frames: 0, loads: 0, visibleSum: 0, visibleMax: 0 };
  let hooked = null, pose = null, why = null;
  const TRACE = __TRACE__, trace = [];
  function hook() {
    const t = tiles();
    if (hooked === t) return;
    hooked = t;
    // after the viewer's controls have run in a frame, before the tiles are chosen and drawn
    t.addEventListener('update-before', apply);
    t.addEventListener('load-model', () => counts.loads++);
    // --trace: the first reads, one line each: frame, pass, the drawn tiles as depth:pixels, and the root's verdict after it
    const pl = plugin();
    if (pl && TRACE) {
      const depth = (x) => { let d = 0; for (; x.parent; x = x.parent) d++; return d; }, read = pl.onRead;
      pl.onRead = function (pass, drawn, pixels, meta) {
        const out = read.call(this, pass, drawn, pixels, meta);
        if (trace.length < TRACE) trace.push('f' + t.frameCount + ' p' + pass + ' ' + meta.objects + ' objects [' + drawn.slice(0, 24).map((x, i) => depth(x) + ':' + pixels[i]).join(' ') + (drawn.length > 24 ? ' …' : '') + '] root ' + ['unknown', 'visible', 'occluded'][this.judge.stateOf(t.root)] + ' want ' + this.stats.frame.wantRefine + ' wait ' + this.stats.frame.waiting + ' lock ' + this.stats.frame.locked + ' cap ' + this.stats.frame.capped);
        return out;
      };
    }
    t.addEventListener('update-after', () => { counts.frames++; const v = t.visibleTiles.size; counts.visibleSum += v; counts.visibleMax = Math.max(counts.visibleMax, v); });
  }
  // the root's volume in the tileset's frame: centre, radius, and which way is up there
  function frame() {
    const root = tiles().root, bv = root.boundingVolume, m = root.engineData?.transform?.elements ?? [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    let c, r;
    if (bv.box) { const b = bv.box; c = [b[0], b[1], b[2]]; r = Math.hypot(b[3] + b[6] + b[9], b[4] + b[7] + b[10], b[5] + b[8] + b[11]); }
    else if (bv.sphere) { c = bv.sphere.slice(0, 3); r = bv.sphere[3]; }
    else return null;
    const at = [m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12], m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13], m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14]];
    const l = Math.hypot(...at), up = l > 1e6 ? at.map((v) => v / l) : [0, 0, 1];
    // half the volume's height along up: the default path can then be walked near the floor (--level)
    const scale = Math.hypot(m[0], m[1], m[2]);
    let half = r * scale;
    if (bv.box) { const b = bv.box, axis = (i) => { const x = b[i], y = b[i + 1], z = b[i + 2]; return Math.abs((m[0] * x + m[4] * y + m[8] * z) * up[0] + (m[1] * x + m[5] * y + m[9] * z) * up[1] + (m[2] * x + m[6] * y + m[10] * z) * up[2]); }; half = axis(3) + axis(6) + axis(9); }
    return { centre: at, radius: r * scale, up, half };
  }
  function apply() {
    if (!pose) return;
    const t = tiles(), camera = t.cameras[0];
    t.group.updateWorldMatrix(true, false);
    const m = t.group.matrixWorld.elements;
    const point = (p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
    const u = pose.up, d = [m[0] * u[0] + m[4] * u[1] + m[8] * u[2], m[1] * u[0] + m[5] * u[1] + m[9] * u[2], m[2] * u[0] + m[6] * u[1] + m[10] * u[2]], l = Math.hypot(...d);
    camera.position.set(...point(pose.p));
    camera.up.set(d[0] / l, d[1] / l, d[2] / l);
    camera.lookAt(...point(pose.look));
    camera.updateMatrixWorld();
  }
  async function settle(maxMs) {
    const t0 = performance.now();
    let quiet = 0;
    why = null;
    while (performance.now() - t0 < maxMs) {
      apply();
      H().invalidate();
      await sleep(50);
      const s = tiles().stats, p = plugin();
      const busy = s.downloading + s.parsing + (s.queued || 0) > 0 || (p && p.pass && (p.pass.reading || p.pass.dirty || p.stats.read.pending > 0));
      quiet = busy ? 0 : quiet + 1;
      if (quiet >= 8) return performance.now() - t0;
      // what a step that never settles is waiting for
      why = { downloading: s.downloading, parsing: s.parsing, queued: s.queued || 0, reading: !!p?.pass?.reading, dirty: !!p?.pass?.dirty, pending: p?.stats.read.pending ?? 0 };
    }
    return -1;
  }
  return {
    canvas() { return [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; },
    ready() { try { return !!(H() && tiles() && tiles().root && tiles().cameras.length); } catch { return false; } },
    frame,
    async step(p, look, up, maxMs) {
      hook();
      pose = { p, look, up };
      const ms = await settle(maxMs);
      const t = tiles(), s = t.stats, pl = plugin(), camera = t.cameras[0];
      // where the camera really is, back in the tileset's frame: the viewer's controls may have had their say
      const inv = t.group.matrixWorld.clone().invert(), e = camera.matrixWorld.elements;
      const at = camera.position.clone().applyMatrix4(inv), dir = camera.position.clone().set(-e[8], -e[9], -e[10]).transformDirection(inv), side = camera.position.clone().set(e[0], e[1], e[2]).transformDirection(inv);
      const want = [look[0] - p[0], look[1] - p[1], look[2] - p[2]], wl = Math.hypot(...want);
      return {
        ms, off: Math.hypot(at.x - p[0], at.y - p[1], at.z - p[2]), turn: Math.acos(Math.min(1, (dir.x * want[0] + dir.y * want[1] + dir.z * want[2]) / wl)) * 180 / Math.PI,
        roll: Math.asin(Math.min(1, Math.abs(side.x * up[0] + side.y * up[1] + side.z * up[2]))) * 180 / Math.PI, visible: t.visibleTiles.size, used: s.used, inCache: s.inCache, cachedBytes: t.lruCache.cachedBytes, near: camera.near, far: camera.far,
        frame: pl ? { ...pl.stats.frame } : null, read: pl ? { ...pl.stats.read } : null,
        flips: pl ? pl.stats.total.flips : 0, collapses: pl ? pl.stats.total.collapses : 0, reopens: pl ? pl.stats.total.reopens : 0, passes: pl ? pl.stats.total.passes : 0,
        why: ms < 0 ? why : null,
      };
    },
    totals() {
      const t = tiles(), pl = plugin();
      return { ...counts, trace, gl: (() => { try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); } catch { return 'unknown'; } })(), inCache: t.stats.inCache, cachedBytes: t.lruCache.cachedBytes, errorTarget: t.errorTarget, plugin: pl ? { ...pl.stats.total, mode: pl.mode, delay: pl.delayRefinement, scale: pl.scale, pointsScale: pl.pointsScale } : null };
    },
  };
})()`;

// ── Chrome over the DevTools protocol (as scripts/cdp-screenshot.mjs) ─────────────────────────────────────────────
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('no Chrome or Edge found');

async function open(url) {
  const profile = await fsp.mkdtemp(path.join(os.tmpdir(), 'occlusion-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    '--hide-scrollbars', '--no-first-run', ...(args.includes('--gpu') ? ['--enable-gpu', '--ignore-gpu-blocklist'] : ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let port = 0;
  chrome.stderr.on('data', (d) => { const m = String(d).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/); if (m) port = Number(m[1]); });
  for (const t0 = Date.now(); !port;) { if (Date.now() - t0 > 20000) throw new Error('Chrome did not start'); await new Promise((r) => setTimeout(r, 100)); }
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map(), net = { requests: 0, bytes: 0, failed: 0 }, ours = new Set(), errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    const p = m.params;
    if (m.method === 'Network.requestWillBeSent') { try { if (counted(p.request.url)) ours.add(p.requestId); } catch { /* data: */ } }
    else if (m.method === 'Network.loadingFinished' && ours.delete(p.requestId)) { net.requests++; net.bytes += p.encodedDataLength; }
    else if (m.method === 'Network.loadingFailed' && ours.delete(p.requestId)) net.failed++;
    else if (m.method === 'Runtime.exceptionThrown') errors.push(String(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text).split('\n')[0].replace(/https?:\/\/\S+/g, '<address>'));
  };
  const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => {
    const r = (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result;
    if (r?.exceptionDetails) throw new Error(`page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r?.result?.value;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  return {
    send, evaluate, net, errors,
    async close() { ws.close(); chrome.kill(); await new Promise((r) => setTimeout(r, 300)); await fsp.rm(profile, { recursive: true, force: true }).catch(() => {}); },
  };
}

function modeQuery(mode) {
  const occ = ['quiet', ...(opt('occ', '') ? opt('occ', '').split(',') : [])];
  if (mode === 'off') return '';
  if (mode === 'measure') return `&occlusion=measure&occ=${occ.join(',')}`;
  if (mode === 'cap') return `&occlusion=cap&occ=${occ.join(',')}`;
  if (mode === 'cap-delay') return `&occlusion=cap&occ=${[...occ, 'delay'].join(',')}`;
  throw new Error(`unknown mode ${mode}`);
}

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

async function walk(mode) {
  const sse = opt('sse', null);
  const url = `${viewer}/?renderer=3dtrjs&load=${encodeURIComponent(tileset)}&type=${type}&globe=0&collision=0&zauto=0${sse ? `&sse=${sse}` : ''}${modeQuery(mode)}`;
  const page = await open(url);
  const t0 = Date.now();
  try {
    await page.evaluate(`window.__occ = ${PAGE.replace('__TRACE__', String(Number(opt('trace', 0)) || 0))}; 0`);
    for (const t = Date.now(); !(await page.evaluate('window.__occ.ready()'));) {
      if (Date.now() - t > 180000) throw new Error(`the viewer did not load the tileset in 3 minutes (${page.net.requests} tile requests, ${page.net.failed} failed; page errors: ${page.errors.slice(0, 3).join(' | ') || 'none'})`);
      await new Promise((r) => setTimeout(r, 500));
    }
    const frame = await page.evaluate('window.__occ.frame()');
    let stops = waypoints;
    if (!stops) {
      // no path given: along a horizontal line through the middle of the root's volume, then a turn there
      if (!frame) throw new Error('no --path, and the root volume is not a box or a sphere');
      const { radius: r, up } = frame, level = Number(opt('level', 0.5));
      const c = frame.centre.map((v, i) => v + up[i] * (2 * level - 1) * frame.half);
      const a = Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const e1 = [up[1] * a[2] - up[2] * a[1], up[2] * a[0] - up[0] * a[2], up[0] * a[1] - up[1] * a[0]], l1 = Math.hypot(...e1);
      for (let i = 0; i < 3; i++) e1[i] /= l1;
      const e2 = [up[1] * e1[2] - up[2] * e1[1], up[2] * e1[0] - up[0] * e1[2], up[0] * e1[1] - up[1] * e1[0]];
      const at = (k) => c.map((v, i) => v + e1[i] * k * r);
      stops = [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map((k) => ({ p: at(k), look: at(k + 0.05) }));
      for (const d of [e2, e1.map((v) => -v), e2.map((v) => -v)]) stops.push({ p: at(0.3), look: at(0.3).map((v, i) => v + d[i] * 0.05 * r) });
    }
    const up = frame?.up ?? [0, 0, 1];
    const steps = [];
    let timeouts = 0;
    for (let i = 0; i < stops.length; i++) {
      const from = stops[Math.max(0, i - 1)], to = stops[i];
      for (let k = i === 0 ? sub : 1; k <= sub; k++) {
        const t = k / sub, p = lerp(from.p, to.p, t), look = lerp(from.look, to.look, t);
        const s = await page.evaluate(`window.__occ.step(${JSON.stringify(p)}, ${JSON.stringify(look)}, ${JSON.stringify(up)}, ${settleMs})`);
        if (!s) throw new Error('the page was reloaded during the walk (a dev server reloads it when a file of the viewer is edited)');
        if (s.ms < 0) { timeouts++; console.log(`\n${mode}: step ${steps.length} did not settle in ${settleMs / 1000} s: ${JSON.stringify(s.why)}; flips ${s.flips}, closed ${s.collapses}, reopened ${s.reopens}, passes ${s.passes}`); }
        steps.push({ waypoint: i, t, ...s, requests: page.net.requests, bytes: page.net.bytes });
      }
      if (shots) {
        const dir = path.join(shots, mode);
        await fsp.mkdir(dir, { recursive: true });
        // the 3D view only: the page around it shows the tileset's address
        const box = await page.evaluate(`(() => { const r = window.__occ.canvas().getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, scale: 1 }; })()`);
        const shot = await page.send('Page.captureScreenshot', { format: 'png', clip: box });
        await fsp.writeFile(path.join(dir, `${String(i).padStart(2, '0')}.png`), Buffer.from(shot.result.data, 'base64'));
      }
      process.stdout.write(`\r${mode}: waypoint ${i + 1}/${stops.length}, ${page.net.requests} requests   `);
    }
    process.stdout.write('\n');
    const totals = await page.evaluate('window.__occ.totals()');
    if (totals.trace?.length) console.log(totals.trace.join('\n'));
    return { mode, seconds: (Date.now() - t0) / 1000, waypoints: stops.length, steps, timeouts, net: { ...page.net }, totals, errors: page.errors.slice(0, 5) };
  } finally {
    await page.close();
  }
}

// ── screenshots: a small PNG reader (8-bit RGB or RGBA, no interlace: what Chrome writes) ─────────────────────────
function readPng(file) {
  const b = fs.readFileSync(file), idat = [];
  let w = 0, h = 0, channels = 0;
  for (let o = 8; o < b.length;) {
    const len = b.readUInt32BE(o), kind = b.toString('latin1', o + 4, o + 8);
    if (kind === 'IHDR') { w = b.readUInt32BE(o + 8); h = b.readUInt32BE(o + 12); channels = b[o + 17] === 6 ? 4 : b[o + 17] === 2 ? 3 : 0; if (b[o + 16] !== 8 || !channels || b[o + 20]) throw new Error('unsupported PNG'); }
    else if (kind === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), line = w * channels, out = Buffer.alloc(h * line);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (line + 1)], src = y * (line + 1) + 1, dst = y * line;
    for (let x = 0; x < line; x++) {
      const a = x >= channels ? out[dst + x - channels] : 0, up = y ? out[dst + x - line] : 0, c = x >= channels && y ? out[dst + x - line - channels] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      out[dst + x] = v & 255;
    }
  }
  return { w, h, channels, data: out };
}
/** The share of pixels that differ by more than `tolerance` on a channel. */
function differ(a, b, tolerance = 12) {
  if (a.w !== b.w || a.h !== b.h) return 1;
  let n = 0;
  for (let i = 0; i < a.w * a.h; i++) {
    const p = i * a.channels, q = i * b.channels;
    if (Math.abs(a.data[p] - b.data[q]) > tolerance || Math.abs(a.data[p + 1] - b.data[q + 1]) > tolerance || Math.abs(a.data[p + 2] - b.data[q + 2]) > tolerance) n++;
  }
  return n / (a.w * a.h);
}

// ── run ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const results = [];
try {
  for (const mode of modes) results.push(await walk(mode));
} finally {
  server?.close();
}

const mb = (n) => (n / 1048576).toFixed(1);
const base = results.find((r) => r.mode === 'off') ?? results[0];
const pct = (v, b) => (b ? `${v <= b ? '-' : '+'}${Math.abs(100 * (v - b) / b).toFixed(0)} %` : '');
console.log(`\ntileset: ${isPrivate ? '(private, from the environment)' : `synthetic interior, ${kind}`}; ${base.waypoints} waypoints, ${base.steps.length} steps; error target ${base.totals.errorTarget}; ${width}×${height}; drawn by ${base.totals.gl}`);
for (const r of results) {
  const worst = (f) => Math.max(...r.steps.map(f));
  console.log(`${r.mode}: camera off its path by ${worst((s) => s.off).toFixed(2)} m, ${worst((s) => s.turn).toFixed(1)}° in direction, ${worst((s) => s.roll).toFixed(1)}° in roll, at worst; near plane ${Math.min(...r.steps.map((s) => s.near)).toPrecision(2)} to ${worst((s) => s.near).toPrecision(2)} m`);
}
console.log(['mode', 'requests', 'MB', 'vs off', 'in cache', 'cache MB', 'visible avg/max', 'frames', 'seconds', 'timeouts'].join(' | '));
for (const r of results) {
  const t = r.totals;
  console.log([r.mode, r.net.requests, mb(r.net.bytes), r === base ? '' : `${pct(r.net.requests, base.net.requests)} requests, ${pct(r.net.bytes, base.net.bytes)} MB`, t.inCache, mb(t.cachedBytes),
    `${(t.visibleSum / Math.max(1, t.frames)).toFixed(0)}/${t.visibleMax}`, t.frames, r.seconds.toFixed(0), r.timeouts].join(' | '));
}
for (const r of results) {
  const p = r.totals.plugin;
  if (!p) continue;
  const last = r.steps.map((s) => s.read).filter(Boolean), avg = (f) => last.reduce((a, s) => a + f(s), 0) / Math.max(1, last.length);
  const frames = r.steps.map((s) => s.frame).filter(Boolean), favg = (f) => frames.reduce((a, s) => a + f(s), 0) / Math.max(1, frames.length);
  console.log(`\n${r.mode}: ${p.passes} passes, ${last[0]?.width}×${last[0]?.height}, pass ${(p.passMs / Math.max(1, p.passes)).toFixed(1)} ms, read ${(p.readMs / Math.max(1, p.reads)).toFixed(0)} ms, decode ${(p.decodeMs / Math.max(1, p.reads)).toFixed(2)} ms`);
  console.log(`  at a settled step, on average: ${avg((s) => s.drawn).toFixed(0)} tiles drawn, ${avg((s) => s.zeroPixel).toFixed(0)} without a pixel (${(100 * avg((s) => s.zeroPixelBytes) / Math.max(1, avg((s) => s.drawnBytes))).toFixed(0)} % of drawn bytes)`);
  console.log(`  tiles that want to refine: ${favg((s) => s.wantRefine).toFixed(0)}, hidden ${favg((s) => s.hidden).toFixed(0)} in ${favg((s) => s.hiddenTops).toFixed(0)} subtrees${p.mode === 'cap' ? `, capped ${favg((s) => s.capped).toFixed(0)}, waiting ${favg((s) => s.waiting).toFixed(0)}, locked ${favg((s) => s.locked).toFixed(0)}` : ''}`);
  console.log(`  loaded below hidden tiles: ${avg((s) => s.hiddenLoaded).toFixed(0)} tiles, ${mb(avg((s) => s.hiddenLoadedBytes))} MB`);
  console.log(`  over the walk: ${p.loads} models (${mb(p.loadBytes)} MB in memory), avoidable ${p.avoidableLoads} (${mb(p.avoidableBytes)} MB), ${p.avoidableDownloads} of ${p.downloads} downloads`);
  console.log(`  flips ${p.flips}, closed ${p.collapses}, reopened ${p.reopens}`);
}
if (shots && base.mode === 'off') {
  for (const r of results) {
    if (r === base) continue;
    const shares = [];
    for (let i = 0; i < r.waypoints; i++) {
      const name = `${String(i).padStart(2, '0')}.png`;
      shares.push(differ(readPng(path.join(shots, 'off', name)), readPng(path.join(shots, r.mode, name))));
    }
    r.imageDiff = shares;
    console.log(`\n${r.mode} against off, pixels that differ: mean ${(100 * shares.reduce((a, b) => a + b, 0) / shares.length).toFixed(3)} %, worst ${(100 * Math.max(...shares)).toFixed(3)} % (waypoint ${shares.indexOf(Math.max(...shares))})`);
  }
}
for (const r of results) if (r.errors.length) console.log(`\n${r.mode}: page errors: ${r.errors.join(' | ')}`);
if (outFile) {
  fs.writeFileSync(outFile, JSON.stringify({ kind: isPrivate ? 'private' : kind, width, height, results }, null, 1));
  console.log(`\nwritten ${outFile}`);
}
process.exit(0);
