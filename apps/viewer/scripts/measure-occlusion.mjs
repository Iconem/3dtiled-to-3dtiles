// measure-occlusion.mjs: walk a fixed camera path through a tileset in the viewer, in headless Chrome, once without the
// occlusion plugin and once per mode, and print what was loaded each time.
//
//   node apps/viewer/scripts/measure-occlusion.mjs --viewer http://localhost:5199 [--kind mesh|points] [--plan rooms|closed]
//        [--tileset <url>] [--type mesh|pointcloud|splat] [--path path.json]
//        [--modes off,measure,cap,cap-delay,cap-boxes,cap-boxes-delay,cap-mask,measure-boxes,fly-off,fly-cap,…] [--fly 150] [--sse 8] [--sub 2] [--shots <dir>] [--out result.json]
//        [--width 1280] [--height 720] [--occ scale=0.25,k=3] [--level 0.5] [--gpu] [--trace 20] [--levels]
//        [--query projection=3857] [--clip nx,ny,nz,d] [--fixture <dir>] [--reuse] [--route /world]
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
//   --levels       a table by depth in the tree: tiles drawn, without a pixel, seen by a few pixels only, hidden, capped,
//                  and how large they are
//   --query a=b&c  more parameters for the viewer's address (the flat map: projection=3857&globe=1)
//   --clip n,d     a clipping plane on the renderer, in the tileset's frame: nx,ny,nz,d keeps n·x + d > 0 (what a crop
//                  box that cuts the picture would do); the pass has to cut the same way, or a wall cut away still hides.
//                  With --clip-main-only the plane cuts the picture and not the pass: what a pass that ignored
//                  clipping planes would do, to compare
//   --reuse        with --fixture <dir>: do not write the fixture again if it is there
//
// Trials on points are modes too: cap-points (boxes=points), cap-real (realsize: the pass draws points sized from the
// octree at the viewer's size), cap-noshrink; they combine, as in cap-real-points-delay. The point size itself is a
// viewer parameter: --query "psize=6" (3×; 2 is 1×), --query "adaptive=0&native=false" (a fixed size, streamed leaves).
//
// A moving camera. A mode `fly-<mode>` (fly-off, fly-measure, fly-cap, fly-cap-delay) walks the same steps without
// stopping: each step is held for --fly milliseconds (150), whatever is loading. With --shots, every step of every mode
// is pictured (not only the waypoints), and each is compared with the same step of `off`, which waited at every step:
// how far the picture in flight is from the final one. `fly-off` gives what the flight alone costs. Also counted:
// tiles shown, tiles shown again within 60 frames of being hidden (flicker), the frame times, the work of a frame.
//
// A stop of a path is { p, look } in the tileset's frame, or { geo: [lon, lat, height, heading, pitch] } (degrees,
// metres above the ellipsoid) for a georeferenced tileset: the viewer places the camera, on the globe or the flat map.
//
// A set with native leaves (an /aggregate mosaic: a mesh beside Potree clouds) is also counted side by side: the
// mosaic's own renderer (its meshes) and the clouds' nested renderers. Per mode: the files of the clouds (Potree 1.8:
// cloud.js, .hrc, .bin) apart from the rest, the clouds in use at a stop, and the tiles of each side that the box
// verdict holds back, of which how many were not loaded yet, and the whole clouds (leaves of the mosaic) whose box is
// hidden (in the --out file, `split` of each step).
//
// For a tileset given by its address every request that does not go to the viewer's own host is counted (its tiles may
// be served from another host than its tileset.json), or only those to the hosts named in OCCLUSION_HOSTS (a,b), and
// addresses are cut out of page errors.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { buildFixture, fixtureInfo } from './occlusion-fixture.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const viewer = opt('viewer', 'http://localhost:5199').replace(/\/$/, '');
const kind = opt('kind', 'mesh'), plan = opt('plan', 'rooms');
const modes = opt('modes', 'off,measure,cap').split(',');
const width = Number(opt('width', 1280)), height = Number(opt('height', 720));
const sub = Math.max(1, Number(opt('sub', 2)));
const shots = opt('shots', null), outFile = opt('out', null);
const settleMs = Number(opt('settle', 45000)), flyMs = Number(opt('fly', 150));
const isFly = (m) => m.startsWith('fly-'), perStep = modes.some(isFly), levelsOn = args.includes('--levels');
const clip = opt('clip', null) ? opt('clip', null).split(',').map(Number) : null;
let tileset = opt('tileset', process.env.OCCLUSION_TILESET || null);
const isPrivate = !!tileset && !args.includes('--public');
let waypoints = opt('path', null) ? JSON.parse(fs.readFileSync(opt('path', null), 'utf8')) : null;

// ── the fixture, served from here ─────────────────────────────────────────────────────────────────────────────────
let server = null;
if (!tileset) {
  const dir = path.resolve(opt('fixture', path.join(os.tmpdir(), 'occlusion-fixture')));
  const info = fixtureInfo(plan, kind);
  const reuse = args.includes('--reuse') && fs.existsSync(path.join(dir, info.folder, 'tileset.json'));
  const built = reuse ? info : buildFixture(dir, { kind, plan });
  waypoints ??= built.path;
  console.log(`fixture: synthetic interior, plan ${plan}, ${kind}, ${reuse ? 'as written before' : `${built.tiles} tiles, ${(built.bytes / 1048576).toFixed(1)} MB`}`);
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
  tileset = `http://127.0.0.1:${server.address().port}/${info.folder}/tileset.json`;
}
const type = opt('type', isPrivate ? 'mesh' : kind === 'points' ? 'pointcloud' : 'mesh');
const tilesOrigin = new URL(tileset).origin, viewerOrigin = new URL(viewer).origin;
const external = server === null;
// OCCLUSION_HOSTS=a,b in the environment: count only the requests to hosts that contain one of these (a map's own tiles
// are then left out); never printed
const hosts = (process.env.OCCLUSION_HOSTS || '').split(',').filter(Boolean);
const counted = (url) => {
  const u = new URL(url);
  if (u.origin === tilesOrigin) return true;
  if (!external || !/^https?:$/.test(u.protocol) || u.origin === viewerOrigin) return false;
  return !hosts.length || hosts.some((h) => u.host.includes(h));
};

// ── what runs in the page ─────────────────────────────────────────────────────────────────────────────────────────
const PAGE = String.raw`(() => {
  const H = () => window.tiles3dtr;
  const tiles = () => H().tiles;
  const plugin = () => tiles().getPluginByName('OCCLUSION_REFINE_PLUGIN');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
  const counts = { frames: 0, loads: 0, visibleSum: 0, visibleMax: 0, shown: 0, reshown: 0, flyFrames: 0, flyMs: 0, flyWorst: 0, flySlow: 0, work: 0, workFrames: 0, workWorst: 0 };
  const hooked = new WeakSet(), hiddenAt = new WeakMap();
  let main = null, pose = null, why = null, flying = false, lastFrame = 0, workFrom = 0;
  // the 3D view: the largest canvas that is shown (the other renderer's canvas, of the same size, stays in the page, hidden)
  let view = null;
  const canvasOf = () => view ??= [...document.querySelectorAll('canvas')].filter((c) => c.clientWidth && getComputedStyle(c).visibility !== 'hidden').sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  const FEW = 8, TRACE = __TRACE__, CLIP = __CLIP__, CLIP_MAIN = __CLIP_MAIN__, RESHOW = 60, trace = [];
  // the renderer of the tileset, and those nested in its tiles (native Potree and COPC leaves)
  function renderers() {
    const t = tiles(), out = [t], n = t.getPluginByName('NATIVE_LEAVES_PLUGIN');
    if (n) n.mounted.forEach((m) => { const v = m[n.mode]; if (v) out.push(v.child); });
    return out;
  }
  // the counts of every plugin of the pass, added up (one a renderer)
  const SHARED = { index: 1, pass: 1, width: 1, height: 1, passMs: 1, readMs: 1, readFrames: 1, decodeMs: 1, objects: 1, frames: 1, passes: 1, reads: 1 };
  function stats() {
    const pl = plugin();
    if (!pl) return null;
    const members = pl.pass ? pl.pass.members : [pl], out = { frame: {}, read: {}, total: {} };
    for (const part of ['frame', 'read', 'total']) {
      for (const k in pl.stats[part]) out[part][k] = SHARED[k] ? pl.stats[part][k] : members.reduce((a, m) => a + (m.stats[part][k] || 0), 0);
    }
    return out;
  }
  function hook() {
    const t = tiles();
    for (const r of renderers()) {
      if (hooked.has(r)) continue;
      hooked.add(r);
      r.addEventListener('load-model', () => counts.loads++);
      // a tile shown again shortly after it was hidden: what the eye sees as flicker
      r.addEventListener('tile-visibility-change', ({ tile, visible }) => {
        if (!visible) { hiddenAt.set(tile, t.frameCount); return; }
        counts.shown++;
        const h = hiddenAt.get(tile);
        if (h !== undefined && t.frameCount - h <= RESHOW) counts.reshown++;
      });
    }
    if (main === t) return;
    main = t;
    // after the viewer's controls have run in a frame, before the tiles are chosen and drawn
    t.addEventListener('update-before', () => { workFrom = performance.now(); apply(); });
    // --trace: the first reads, one line each: frame, pass, the drawn tiles as depth:pixels, and the root's verdict after it
    const pl = plugin();
    if (pl && TRACE) {
      const depth = (x) => { let d = 0; for (; x.parent; x = x.parent) d++; return d; }, read = pl.onRead;
      pl.onRead = function (pass, drawn, pixels, meta) {
        const out = read.call(this, pass, drawn, pixels, meta);
        if (trace.length < TRACE) trace.push('f' + t.frameCount + ' p' + pass + ' ' + meta.width + 'x' + meta.height + ' ' + meta.objects + ' objects [' + drawn.slice(0, 24).map((x, i) => depth(x) + ':' + pixels[i]).join(' ') + (drawn.length > 24 ? ' …' : '') + '] root ' + ['unknown', 'visible', 'occluded'][this.judge.stateOf(t.root)] + ' want ' + this.stats.frame.wantRefine + ' wait ' + this.stats.frame.waiting + ' lock ' + this.stats.frame.locked + ' cap ' + this.stats.frame.capped);
        return out;
      };
    }
    t.addEventListener('update-after', () => {
      counts.frames++;
      let v = 0;
      for (const r of renderers()) v += r.visibleTiles.size;
      counts.visibleSum += v; counts.visibleMax = Math.max(counts.visibleMax, v);
      const now = performance.now();
      if (flying && lastFrame) { const dt = now - lastFrame; counts.flyFrames++; counts.flyMs += dt; counts.flyWorst = Math.max(counts.flyWorst, dt); if (dt > 33.4) counts.flySlow++; }
      lastFrame = now;
    });
    const scene = H().scene;
    if (scene) {
      // the work of a frame on the main thread: from the tiles' update to the end of the scene's render
      const after = scene.onAfterRender;
      scene.onAfterRender = function (...a) {
        after?.apply(this, a);
        if (flying && workFrom) { const w = performance.now() - workFrom; counts.work += w; counts.workFrames++; counts.workWorst = Math.max(counts.workWorst, w); }
        workFrom = 0;
      };
      if (CLIP) {
        // a clipping plane of the renderer, given in the tileset's frame
        const plane = { normal: { x: 0, y: 0, z: 1 }, constant: 0 }, before = scene.onBeforeRender;
        scene.onBeforeRender = function (renderer, ...a) {
          before?.call(this, renderer, ...a);
          const m = t.group.matrixWorld.elements, [nx, ny, nz, d] = CLIP;
          const n = [m[0] * nx + m[4] * ny + m[8] * nz, m[1] * nx + m[5] * ny + m[9] * nz, m[2] * nx + m[6] * ny + m[10] * nz], l = Math.hypot(...n);
          const scale = Math.hypot(m[0], m[1], m[2]);
          // a point of the plane, -d n, in the world
          const q = [-d * nx, -d * ny, -d * nz], w = [m[0] * q[0] + m[4] * q[1] + m[8] * q[2] + m[12], m[1] * q[0] + m[5] * q[1] + m[9] * q[2] + m[13], m[2] * q[0] + m[6] * q[1] + m[10] * q[2] + m[14]];
          plane.normal.x = n[0] / l; plane.normal.y = n[1] / l; plane.normal.z = n[2] / l;
          plane.constant = -(plane.normal.x * w[0] + plane.normal.y * w[1] + plane.normal.z * w[2]);
          void scale;
          renderer.clippingPlanes = [plane];
        };
        if (CLIP_MAIN) {
          // the plane cuts the picture only: taken away after each main render, the pass (before the next) has none
          const done = scene.onAfterRender;
          scene.onAfterRender = function (renderer, ...a) { done?.call(this, renderer, ...a); renderer.clippingPlanes = []; };
        }
      }
    }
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
  // a georeferenced stop: is the camera where it was put? The viewer may still move it (its own framing when a
  // tileset loads): it is then put back, and the step waits
  let geoOff = 0;
  function place() {
    const g = pose.geo, h = H().handle();
    h?.setCameraPose?.({ lon: g[0], lat: g[1], height: g[2], heading: g[3] ?? 0, pitch: g[4] ?? 0, roll: g[5] ?? 0 });
  }
  function inPlace() {
    if (!pose?.geo) return true;
    const g = pose.geo, now = H().handle()?.getCameraPose?.();
    if (!now) return true;
    const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    const metres = Math.hypot((now.lon - g[0]) * 111320 * Math.cos(g[1] * Math.PI / 180), (now.lat - g[1]) * 110540, now.height - g[2]);
    // straight down, the heading is free
    const angle = Math.max(Math.abs(now.pitch - (g[4] ?? 0)), Math.abs(g[4] ?? 0) > 89 ? 0 : turn(now.heading, g[3] ?? 0));
    geoOff = metres;
    if (metres < Math.max(0.05, g[2] * 1e-6) && angle < 0.1) return true;
    place();
    return false;
  }
  function apply() {
    if (!pose || pose.geo) return;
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
  function setPose(stop, up) {
    if (stop.geo) {
      // a georeferenced stop: the viewer places the camera itself, on the globe or on the flat map
      pose = { geo: stop.geo };
      place();
    } else pose = { p: stop.p, look: stop.look, up };
  }
  function busy() {
    let loading = 0;
    // (a nested renderer that has no root yet is still fetching it: its own counts are all zero until then)
    for (const r of renderers()) { const s = r.stats; loading += s.downloading + s.parsing + (s.queued || 0) + (r.root ? 0 : 1); }
    const p = plugin(), pass = p?.pass;
    return { loading, reading: !!pass?.reading, dirty: !!pass?.dirty, pending: pass ? pass.members.reduce((a, m) => a + m.stats.read.pending, 0) : 0 };
  }
  async function settle(maxMs) {
    const t0 = performance.now();
    let quiet = 0, updates = -1;
    why = null;
    while (performance.now() - t0 < maxMs) {
      apply();
      H().invalidate();
      await sleep(50);
      hook();
      const b = busy();
      // a check counts only if the renderer has updated since the last one: a page that draws no frame (Chrome still
      // starting, a long task) asks for nothing and would look at rest
      const n = tiles().frameCount;
      if (n === updates && !(b.loading || b.reading || b.dirty || b.pending)) continue;
      updates = n;
      if (!inPlace()) { quiet = 0; why = { ...b, moved: Math.round(geoOff) }; continue; }
      quiet = b.loading || b.reading || b.dirty || b.pending ? 0 : quiet + 1;
      if (quiet >= 8) return performance.now() - t0;
      // what a step that never settles is waiting for
      why = b;
    }
    return -1;
  }
  // the mosaic's renderer (its meshes) apart from the nested ones (the clouds of native leaves): the clouds in use at
  // this stop, and the box verdict's counts of each side; of the tiles whose box is hidden, those not loaded yet
  function split() {
    const t = tiles(), n = t.getPluginByName('NATIVE_LEAVES_PLUGIN'), pl = plugin();
    let mounted = 0, inUse = 0, leavesHidden = 0;
    if (n) n.mounted.forEach((m, tile) => { mounted++; if (t.visibleTiles.has(tile)) inUse++; });
    const blank = () => ({ boxHeld: 0, boxLeftOut: 0, capped: 0, wantRefine: 0, hidden: 0, hiddenLoaded: 0, hiddenNotLoaded: 0 });
    const side = { main: blank(), cloud: blank() };
    if (pl?.pass) for (const m of pl.pass.members) {
      const o = side[m.tiles === t ? 'main' : 'cloud'];
      for (const k of ['boxHeld', 'boxLeftOut', 'capped', 'wantRefine', 'hidden']) o[k] += m.stats.frame[k] || 0;
      for (const tile of m.wanted || []) if (m.boxOf?.get(tile)?.state === 2) {
        if (tile.engineData?.scene) o.hiddenLoaded++; else o.hiddenNotLoaded++;
        if (tile.internal?.nativeLeaf) leavesHidden++;      // a whole cloud: its leaf in the mosaic
      }
    }
    // each cloud, named by the half sizes of its root box (no address): box tests it asks for and the hidden ones
    const clouds = [];
    if (n && pl?.pass) n.mounted.forEach((mm, leaf) => {
      const c = mm.native?.child, b = c?.root?.boundingVolume?.box, mem = pl.pass.members.find((x) => x.tiles === c);
      if (!b || !mem) return;
      let wanted = 0, hidden = 0;
      for (const tile of mem.wanted || []) { wanted++; if (mem.boxOf?.get(tile)?.state === 2) hidden++; }
      clouds.push({ id: [3, 7, 11].map((i) => Math.round(b[i])).join('x'), inUse: t.visibleTiles.has(leaf), wanted, hidden, visible: c.visibleTiles.size });
    });
    return { mounted, inUse, leavesHidden, clouds, ...side };
  }
  function memberTotals() {
    const t = tiles(), pl = plugin(), keys = ['loads', 'loadBytes', 'boxHeldFrames', 'boxCloses', 'boxReopens', 'boxQueries', 'boxHidden', 'cappedFrames'];
    const out = { main: {}, cloud: {} };
    if (pl?.pass) for (const m of pl.pass.members) { const o = out[m.tiles === t ? 'main' : 'cloud']; for (const k of keys) o[k] = (o[k] || 0) + (m.stats.total[k] || 0); }
    return out;
  }
  function snapshot(ms) {
    const t = tiles(), st = stats(), camera = t.cameras[0];
    let visible = 0;
    for (const r of renderers()) visible += r.visibleTiles.size;
    const out = { ms, off: 0, turn: 0, roll: 0, visible, used: t.stats.used, inCache: t.stats.inCache, cachedBytes: t.lruCache.cachedBytes, near: camera.near, far: camera.far,
      frame: st ? st.frame : null, read: st ? st.read : null,
      flips: st ? st.total.flips : 0, collapses: st ? st.total.collapses : 0, reopens: st ? st.total.reopens : 0, passes: st ? st.total.passes : 0,
      shown: counts.shown, reshown: counts.reshown, why: ms === -1 ? why : null, split: split() };
    if (pose?.geo) { inPlace(); out.off = geoOff; }
    if (pose && !pose.geo) {
      // where the camera really is, back in the tileset's frame: the viewer's controls may have had their say
      const { p, look, up } = pose;
      const inv = t.group.matrixWorld.clone().invert(), e = camera.matrixWorld.elements;
      const at = camera.position.clone().applyMatrix4(inv), dir = camera.position.clone().set(-e[8], -e[9], -e[10]).transformDirection(inv), side = camera.position.clone().set(e[0], e[1], e[2]).transformDirection(inv);
      const want = [look[0] - p[0], look[1] - p[1], look[2] - p[2]], wl = Math.hypot(...want);
      out.off = Math.hypot(at.x - p[0], at.y - p[1], at.z - p[2]);
      out.turn = Math.acos(Math.min(1, (dir.x * want[0] + dir.y * want[1] + dir.z * want[2]) / wl)) * 180 / Math.PI;
      out.roll = Math.asin(Math.min(1, Math.abs(side.x * up[0] + side.y * up[1] + side.z * up[2]))) * 180 / Math.PI;
    }
    return out;
  }
  return {
    canvas: canvasOf,
    // hide everything but the view's canvas, and wait for two frames
    bare() {
      if (!document.getElementById('occ-bare')) {
        canvasOf().setAttribute('data-occ-view', '');
        const style = document.createElement('style');
        style.id = 'occ-bare';
        style.textContent = 'body * { visibility: hidden !important } canvas[data-occ-view] { visibility: visible !important }';
        document.head.appendChild(style);
      }
      H().invalidate();
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));
    },
    ready() { try { return !!(H() && tiles() && tiles().root && tiles().cameras.length); } catch { return false; } },
    frame,
    async step(stop, up, maxMs) {
      hook();
      setPose(stop, up);
      const ms = await settle(maxMs);
      return snapshot(ms);
    },
    // a step of a flight: held for ms, whatever is loading
    async fly(stop, up, ms) {
      hook();
      setPose(stop, up);
      flying = true;
      for (const t0 = performance.now(); performance.now() - t0 < ms;) { apply(); H().invalidate(); await nextFrame(); }
      flying = false; lastFrame = 0;
      hook();
      return snapshot(-2);
    },
    // by depth in the tree (a nested renderer's tiles apart, as c<depth>): the tiles the last pass judged, which are
    // those it drew and their ancestors
    levels() {
      const pl = plugin(), out = {};
      if (!pl?.pass) return out;
      const view = this.canvas().clientHeight;
      for (const m of pl.pass.members) {
        const t = m.tiles;
        if (!t || !m.active) continue;
        const child = t !== tiles(), camera = t.cameras[0], focal = camera.projectionMatrix.elements[5] * view / 2;
        const e = t.group.matrixWorld.elements, scale = Math.hypot(e[0], e[1], e[2]);
        m.judge.states.forEach((s, tile) => {
          if (s.pass !== m.judge.pass) return;
          let d = 0;
          for (let x = tile.parent; x; x = x.parent) d++;
          const o = out[(child ? 'c' : '') + d] ??= { judged: 0, drawn: 0, noOwn: 0, noneBelow: 0, few: 0, occluded: 0, want: 0, hidden: 0, capped: 0, radius: [], px: [], own: [], kb: [] };
          const capped = s.cappedFrame >= t.frameCount - 1, want = !!tile.children?.length && (capped || tile.traversal?.error > t.errorTarget), drawn = s.ownPass === m.judge.pass;
          o.judged++;
          if (drawn) { o.drawn++; if (!s.own) o.noOwn++; }
          if (s.pixels < m.judge.minPixels) o.noneBelow++;
          else if (s.pixels <= FEW) o.few++;
          if (s.state === 2) o.occluded++;
          if (want) o.want++;
          if (want && s.state === 2) o.hidden++;
          if (capped) o.capped++;
          const bv = tile.engineData?.boundingVolume, obb = bv?.obb ?? bv?.regionObb, box = obb?.box, te = obb?.transform.elements;
          const radius = scale * (bv?.sphere ? bv.sphere.radius : box ? 0.5 * Math.hypot(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) * Math.hypot(te[0], te[1], te[2]) : 0);
          const dist = tile.traversal?.distanceFromCamera ?? 0;
          o.radius.push(radius);
          o.px.push(Math.min(99999, 2 * radius * focal / Math.max(dist + radius, 1e-6)));
          if (drawn) { o.own.push(s.own); o.kb.push((t.resourceTracker?.getBytes?.(tile) || tile.internal?.bytesUsed || 0) / 1024); }
        });
      }
      return out;
    },
    totals() {
      const t = tiles(), st = stats(), pl = plugin();
      return { ...counts, trace, members: memberTotals(), gl: (() => { try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); } catch { return 'unknown'; } })(), inCache: t.stats.inCache, cachedBytes: t.lruCache.cachedBytes, errorTarget: t.errorTarget, renderers: renderers().length,
        plugin: pl ? { ...st.total, mode: pl.mode, delay: pl.delayRefinement, boxes: pl.boxes, scale: pl.scale, pointsScale: pl.pointsScale, members: pl.pass ? pl.pass.members.length : 1 } : null };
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
  const pending = new Map(), net = { requests: 0, bytes: 0, failed: 0, cloudRequests: 0, cloudBytes: 0 }, ours = new Set(), cloudIds = new Set(), errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    const p = m.params;
    if (m.method === 'Network.requestWillBeSent') { try { if (counted(p.request.url)) { ours.add(p.requestId); if (/(\.hrc|\.bin|\/cloud\.js)$/.test(new URL(p.request.url).pathname)) cloudIds.add(p.requestId); } } catch { /* data: */ } }
    else if (m.method === 'Network.loadingFinished' && ours.delete(p.requestId)) { net.requests++; net.bytes += p.encodedDataLength; if (cloudIds.delete(p.requestId)) { net.cloudRequests++; net.cloudBytes += p.encodedDataLength; } }
    else if (m.method === 'Network.loadingFailed' && ours.delete(p.requestId)) { net.failed++; cloudIds.delete(p.requestId); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(String(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text).split('\n')[0].replace(/https?:\/\/\S+/g, '<address>'));
  };
  const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => {
    const r = (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result;
    if (r?.exceptionDetails) throw new Error(`page: ${String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).replace(/https?:\/\/\S+/g, '<address>')}`);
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
  // measure or cap, then options: cap-delay, cap-boxes (the box verdict), cap-boxes-delay, cap-mask (boxes=mask),
  // cap-points (boxes=points), measure-boxes; trials on points: cap-real (realsize), cap-noshrink
  const [base, ...more] = mode.split('-'), known = { delay: 'delay', boxes: 'boxes', mask: 'boxes=mask', points: 'boxes=points', real: 'realsize', noshrink: 'noshrink' };
  if ((base !== 'measure' && base !== 'cap') || more.some((m) => !known[m])) throw new Error(`unknown mode ${mode}`);
  return `&occlusion=${base}&occ=${[...occ, ...more.map((m) => known[m])].join(',')}`;
}

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const mix = (a, b, t) => (b.geo ? { geo: lerp(a.geo, b.geo, t) } : { p: lerp(a.p, b.p, t), look: lerp(a.look, b.look, t) });
const J = JSON.stringify;

async function walk(mode) {
  const fly = isFly(mode), base = fly ? mode.slice(4) : mode;
  const q = new URLSearchParams({ renderer: '3dtrjs', load: tileset, type, globe: '0', collision: '0', zauto: '0' });
  if (opt('sse', null)) q.set('sse', opt('sse', null));
  for (const [k, v] of new URLSearchParams(opt('query', ''))) q.set(k, v);
  const page = await open(`${viewer}${opt('route', '/')}?${q}${modeQuery(base)}`);
  const t0 = Date.now();
  try {
    await page.evaluate(`window.__occ = ${PAGE.replace('__TRACE__', String(Number(opt('trace', 0)) || 0)).replace('__CLIP_MAIN__', String(args.includes('--clip-main-only'))).replace('__CLIP__', J(clip))}; 0`);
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
    const steps = [], levels = [];
    let timeouts = 0;
    const shot = async (n) => {
      const dir = path.join(shots, mode);
      await fsp.mkdir(dir, { recursive: true });
      // the 3D view alone: the page around it shows the tileset's address, and the panels and markers over it differ
      // from mode to mode and name the datasets, so all but the view's canvas is hidden from the first picture on
      await page.evaluate('window.__occ.bare()');
      const box = await page.evaluate(`(() => { const r = window.__occ.canvas().getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, scale: 1 }; })()`);
      const png = await page.send('Page.captureScreenshot', { format: 'png', clip: box });
      await fsp.writeFile(path.join(dir, `${String(n).padStart(3, '0')}.png`), Buffer.from(png.result.data, 'base64'));
    };
    const settled = async (stop) => {
      const s = await page.evaluate(`window.__occ.step(${J(stop)}, ${J(up)}, ${settleMs})`);
      if (!s) throw new Error('the page was reloaded during the walk (a dev server reloads it when a file of the viewer is edited)');
      if (s.ms < 0) { timeouts++; console.log(`\n${mode}: step ${steps.length} did not settle in ${settleMs / 1000} s: ${J(s.why)}; flips ${s.flips}, closed ${s.collapses}, reopened ${s.reopens}, passes ${s.passes}`); }
      return s;
    };
    let last = stops[0];
    for (let i = 0; i < stops.length; i++) {
      const from = stops[Math.max(0, i - 1)], to = stops[i];
      for (let k = i === 0 ? sub : 1; k <= sub; k++) {
        const t = k / sub, stop = mix(from, to, t);
        last = stop;
        // a flight starts from a settled view, as the walk it is compared with
        const s = fly && steps.length ? await page.evaluate(`window.__occ.fly(${J(stop)}, ${J(up)}, ${flyMs})`) : await settled(stop);
        if (!s) throw new Error('the page was reloaded during the walk (a dev server reloads it when a file of the viewer is edited)');
        steps.push({ waypoint: i, t, ...s, requests: page.net.requests, bytes: page.net.bytes });
        if (levelsOn && !fly && s.read) levels.push(await page.evaluate('window.__occ.levels()'));
        if (shots && perStep) await shot(steps.length - 1);
      }
      if (shots && !perStep) await shot(i);
      process.stdout.write(`\r${mode}: waypoint ${i + 1}/${stops.length}, ${page.net.requests} requests   `);
    }
    process.stdout.write('\n');
    // a flight: what it had asked for when it stopped, and how long the last view then takes to settle
    let landing = null;
    if (fly) {
      const flight = { requests: page.net.requests, bytes: page.net.bytes };
      const s = await settled(last);
      landing = { ...flight, settleMs: s.ms };
    }
    const totals = await page.evaluate('window.__occ.totals()');
    if (totals.trace?.length) console.log(totals.trace.join('\n'));
    return { mode, fly, seconds: (Date.now() - t0) / 1000, waypoints: stops.length, steps, levels, landing, timeouts, net: { ...page.net }, totals, errors: page.errors.slice(0, 5) };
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
/** The pictures of two modes, one by one: the share of pixels that differ at each. */
function compare(a, b) {
  const names = fs.readdirSync(path.join(shots, a)).filter((n) => n.endsWith('.png') && fs.existsSync(path.join(shots, b, n))).sort();
  return names.map((n) => differ(readPng(path.join(shots, a, n)), readPng(path.join(shots, b, n))));
}
const share = (list) => (list.length ? `mean ${(100 * list.reduce((a, b) => a + b, 0) / list.length).toFixed(3)} %, worst ${(100 * Math.max(...list)).toFixed(3)} % (picture ${list.indexOf(Math.max(...list))} of ${list.length})` : 'no pictures');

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
const median = (list) => { const s = list.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
console.log(`\ntileset: ${isPrivate ? '(private, from the environment)' : external ? '(given)' : `synthetic interior, plan ${plan}, ${kind}`}; ${base.waypoints} waypoints, ${base.steps.length} steps; error target ${base.totals.errorTarget}; ${width}×${height}; drawn by ${base.totals.gl}${base.totals.renderers > 1 ? `; ${base.totals.renderers} renderers (nested leaves)` : ''}`);
for (const r of results) {
  const worst = (f) => Math.max(...r.steps.map(f));
  console.log(`${r.mode}: camera off its path by ${worst((s) => s.off).toFixed(2)} m, ${worst((s) => s.turn).toFixed(1)}° in direction, ${worst((s) => s.roll).toFixed(1)}° in roll, at worst; near plane ${Math.min(...r.steps.map((s) => s.near)).toPrecision(2)} to ${worst((s) => s.near).toPrecision(2)} m`);
}
console.log(['mode', 'requests', 'MB', 'vs off', 'in cache', 'cache MB', 'visible avg/max', 'frames', 'seconds', 'timeouts'].join(' | '));
for (const r of results) {
  const t = r.totals, b = r.fly ? results.find((x) => x.mode === 'fly-off') ?? base : base;
  console.log([r.mode, r.net.requests, mb(r.net.bytes), r === b ? '' : `${pct(r.net.requests, b.net.requests)} requests, ${pct(r.net.bytes, b.net.bytes)} MB${b === base ? '' : ' (vs fly-off)'}`, t.inCache, mb(t.cachedBytes),
    `${(t.visibleSum / Math.max(1, t.frames)).toFixed(0)}/${t.visibleMax}`, t.frames, r.seconds.toFixed(0), r.timeouts].join(' | '));
}
if (base.steps.some((s) => s.split?.mounted)) {
  // a set with native leaves: the clouds apart from the meshes
  const cb = base.net.cloudBytes, cr = base.net.cloudRequests;
  console.log('\nclouds (nested renderers) apart from meshes: cloud files, MB, vs off | other files, MB | clouds in use a stop, of mounted | cloud tiles held back by their box a stop, of which not loaded | mosaic tiles held back a stop (meshes and whole clouds) | whole clouds whose box is hidden a stop');
  for (const r of results) {
    const s = r.steps.filter((x) => x.split), a = (f) => (s.reduce((v, x) => v + f(x.split), 0) / Math.max(1, s.length)).toFixed(1), n = r.net;
    console.log([r.mode, `${n.cloudRequests}, ${mb(n.cloudBytes)}${r === base ? '' : `, ${pct(n.cloudRequests, cr)} files, ${pct(n.cloudBytes, cb)} MB`}`, `${n.requests - n.cloudRequests}, ${mb(n.bytes - n.cloudBytes)}`,
      `${a((x) => x.inUse)} of ${a((x) => x.mounted)}`, `${a((x) => x.cloud.boxHeld)}, ${a((x) => x.cloud.hiddenNotLoaded)}`, a((x) => x.main.boxHeld), a((x) => x.leavesHidden ?? 0)].join(' | '));
  }
}
for (const r of results) {
  if (!r.fly) continue;
  const t = r.totals, l = r.landing;
  console.log(`\n${r.mode}: ${r.steps.length} steps of ${flyMs} ms; when the flight stops ${l.requests} requests (${mb(l.bytes)} MB), then ${l.settleMs < 0 ? 'no rest within the limit' : `${(l.settleMs / 1000).toFixed(1)} s to rest`} and ${r.net.requests} requests in all`);
  console.log(`  frames in flight ${t.flyFrames}: ${(t.flyMs / Math.max(1, t.flyFrames)).toFixed(1)} ms apart on average, ${t.flyWorst.toFixed(0)} ms at worst, ${t.flySlow} over 33 ms; work of a frame ${(t.work / Math.max(1, t.workFrames)).toFixed(2)} ms on average, ${t.workWorst.toFixed(1)} ms at worst`);
  console.log(`  tiles shown ${t.shown}, shown again within 60 frames of being hidden ${t.reshown}`);
}
for (const r of results) {
  const p = r.totals.plugin;
  if (!p) continue;
  const last = r.steps.map((s) => s.read).filter(Boolean), avg = (f) => last.reduce((a, s) => a + f(s), 0) / Math.max(1, last.length);
  const frames = r.steps.map((s) => s.frame).filter(Boolean), favg = (f) => frames.reduce((a, s) => a + f(s), 0) / Math.max(1, frames.length);
  console.log(`\n${r.mode}: ${p.passes} passes, ${last[0]?.width}×${last[0]?.height}, pass ${(p.passMs / Math.max(1, p.passes)).toFixed(1)} ms, read ${(p.readMs / Math.max(1, p.reads)).toFixed(0)} ms, decode ${(p.decodeMs / Math.max(1, p.reads)).toFixed(2)} ms${p.members > 1 ? `; ${p.members} plugins share the pass` : ''}`);
  console.log(`  at a ${r.fly ? '' : 'settled '}step, on average: ${avg((s) => s.drawn).toFixed(0)} tiles drawn, ${avg((s) => s.zeroPixel).toFixed(0)} without a pixel (${(100 * avg((s) => s.zeroPixelBytes) / Math.max(1, avg((s) => s.drawnBytes))).toFixed(0)} % of drawn bytes)`);
  console.log(`  tiles that want to refine: ${favg((s) => s.wantRefine).toFixed(0)}, hidden ${favg((s) => s.hidden).toFixed(0)} in ${favg((s) => s.hiddenTops).toFixed(0)} subtrees${p.mode === 'cap' ? `, capped ${favg((s) => s.capped).toFixed(0)}, waiting ${favg((s) => s.waiting).toFixed(0)}, locked ${favg((s) => s.locked).toFixed(0)}` : ''}`);
  console.log(`  loaded below hidden tiles: ${avg((s) => s.hiddenLoaded).toFixed(0)} tiles, ${mb(avg((s) => s.hiddenLoadedBytes))} MB`);
  console.log(`  over the walk: ${p.loads} models (${mb(p.loadBytes)} MB in memory), avoidable ${p.avoidableLoads} (${mb(p.avoidableBytes)} MB), ${p.avoidableDownloads} of ${p.downloads} downloads`);
  if (p.boxes) console.log(`  box verdict: ${(p.boxHeldFrames / Math.max(1, p.frames)).toFixed(1)} tiles held back a frame on average${p.mode === 'cap' ? '' : ' (if capped)'}, at a settled step ${favg((s) => s.boxHeld).toFixed(0)}${p.mode === 'cap' ? ` (${favg((s) => s.boxLeftOut).toFixed(0)} left out)` : ''}; boxes closed ${p.boxCloses}, opened again ${p.boxReopens}`);
  if (p.boxQueries) console.log(`  boxes: ${p.boxQueries} tested, ${p.boxHidden} hidden; tiles of points kept visible by their box ${p.boxKept}` + (p.boxHiddenLoads + p.boxUnreadLoads ? `; of ${p.loads} models, ${p.boxHiddenLoads} arrived with their box hidden (${mb(p.boxHiddenBytes)} MB), ${p.boxOnlyLoads} of them not below a hidden tile, and ${p.boxUnreadLoads} before their box was tested` : ''));
  console.log(`  flips ${p.flips}, closed ${p.collapses}, reopened ${p.reopens}`);
  if (!r.fly) console.log(`  tiles shown ${r.totals.shown}, shown again within 60 frames of being hidden ${r.totals.reshown}`);
  if (r.levels.length) {
    // --levels: the drawn tiles of every settled step, by depth
    const all = {};
    for (const step of r.levels) for (const [k, o] of Object.entries(step)) {
      const a = all[k] ??= { judged: 0, drawn: 0, noOwn: 0, noneBelow: 0, few: 0, occluded: 0, want: 0, hidden: 0, capped: 0, radius: [], px: [], own: [], kb: [] };
      for (const key of ['judged', 'drawn', 'noOwn', 'noneBelow', 'few', 'occluded', 'want', 'hidden', 'capped']) a[key] += o[key];
      for (const key of ['radius', 'px', 'own', 'kb']) a[key].push(...o[key]);
    }
    const n = r.levels.length, per = (v) => (v / n).toFixed(1);
    console.log(`  by depth (c: a nested renderer's own depth), per settled step: judged (drawn, or with tiles drawn below) | drawn | drawn with no pixel of its own | nothing shows of it or below | 1 to 8 pixels show of it and below | occluded | want to refine | of these hidden | capped | median radius m | median size on screen px | drawn: median own pixels | median KB`);
    for (const k of Object.keys(all).sort((a, b) => (a[0] === 'c') - (b[0] === 'c') || parseInt(a.replace('c', ''), 10) - parseInt(b.replace('c', ''), 10))) {
      const a = all[k];
      console.log(`    ${k.padStart(3)}: ${[per(a.judged), per(a.drawn), per(a.noOwn), per(a.noneBelow), per(a.few), per(a.occluded), per(a.want), per(a.hidden), per(a.capped), median(a.radius).toPrecision(3), median(a.px).toFixed(0), median(a.own).toFixed(0), median(a.kb).toFixed(0)].join(' | ')}`);
    }
    r.levelTable = Object.fromEntries(Object.entries(all).map(([k, a]) => [k, { steps: n, judged: a.judged, drawn: a.drawn, noOwn: a.noOwn, noneBelow: a.noneBelow, few: a.few, occluded: a.occluded, want: a.want, hidden: a.hidden, capped: a.capped, radius: median(a.radius), px: median(a.px), own: median(a.own), kb: median(a.kb) }]));
    delete r.levels;
  }
}
// against the pictures of `off`: of this run, or left in the folder by an earlier one (same tileset, same path)
if (shots && fs.existsSync(path.join(shots, 'off'))) {
  for (const r of results) {
    if (r.mode === 'off') continue;
    r.imageDiff = compare('off', r.mode);
    console.log(`\n${r.mode} against off${r.fly ? ' (which waited at every step)' : ''}, pixels that differ: ${share(r.imageDiff)}`);
    if (r.fly && r.mode !== 'fly-off' && results.some((x) => x.mode === 'fly-off')) {
      r.imageDiffFly = compare('fly-off', r.mode);
      console.log(`${r.mode} against fly-off, step by step: ${share(r.imageDiffFly)}`);
    }
  }
}
for (const r of results) if (r.errors.length) console.log(`\n${r.mode}: page errors: ${r.errors.join(' | ')}`);
if (outFile) {
  fs.writeFileSync(outFile, JSON.stringify({ kind: isPrivate ? 'private' : kind, plan, width, height, results }, null, 1));
  console.log(`\nwritten ${outFile}`);
}
process.exit(0);
