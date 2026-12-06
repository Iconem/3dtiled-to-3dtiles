#!/usr/bin/env node
// Probe a public OGC 3D Tiles tileset (or I3S layer) and report whether it streams
// anonymously, sends CORS headers, where it is, how big, and whether a leaf tile is textured.
//
// Usage:
//   node probe-3dtiles.mjs <url> [--referer <value>] [--max-depth 30] [--json]
//   node probe-3dtiles.mjs --list urls.txt            (one URL per line, '#' comments allowed)
//
// Output: one JSON object per URL on stdout (fields match found.json: cors, needs, textured,
// lon, lat, approxKm2, tested, notes). No credentials are used or stored.

import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const ORIGIN = "https://example.org";
const args = process.argv.slice(2);
const opt = { referer: "", maxDepth: 30, list: "" };
const urls = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--referer") opt.referer = args[++i];
  else if (a === "--max-depth") opt.maxDepth = +args[++i];
  else if (a === "--list") opt.list = args[++i];
  else if (a === "--concurrency") opt.conc = +args[++i];
  else urls.push(a);
}
if (opt.list) {
  for (const line of readFileSync(opt.list, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (t && !t.startsWith("#")) urls.push(t.split(/\s+/)[0]);
  }
}

async function get(url, { timeout = 30000 } = {}) {
  const headers = { Origin: ORIGIN, "User-Agent": "Mozilla/5.0 (3d-tiles-probe)" };
  if (opt.referer) headers.Referer = opt.referer;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { headers, signal: ctl.signal, redirect: "follow" });
    let buf = Buffer.from(await r.arrayBuffer());
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf); // pre-gzipped without header
    return { status: r.status, acao: r.headers.get("access-control-allow-origin"), type: r.headers.get("content-type"), buf, finalUrl: r.url };
  } finally {
    clearTimeout(t);
  }
}

// --- geodesy -----------------------------------------------------------------------------
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
function ecefToLonLat([x, y, z]) {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - E2));
  for (let i = 0; i < 6; i++) {
    const N = A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
    const h = p / Math.cos(lat) - N;
    lat = Math.atan2(z, p * (1 - E2 * N / (N + h)));
  }
  return [lon * 180 / Math.PI, lat * 180 / Math.PI];
}
const mul4 = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const rot4 = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
const len = (v) => Math.hypot(...v);

function locate(tile, parentTransform) {
  const T = tile.transform || parentTransform;
  const bv = tile.boundingVolume || {};
  if (bv.region) {
    const [w, s, e, n] = bv.region;
    const lat = (s + n) / 2;
    const km2 = ((e - w) * A * Math.cos(lat) / 1000) * ((n - s) * A / 1000);
    return { lon: ((w + e) / 2) * 180 / Math.PI, lat: lat * 180 / Math.PI, approxKm2: +km2.toFixed(2), how: "region" };
  }
  if (bv.box) {
    const b = bv.box;
    let c = b.slice(0, 3), ax = [b.slice(3, 6), b.slice(6, 9), b.slice(9, 12)];
    if (T) { c = mul4(T, c); ax = ax.map((v) => rot4(T, v)); }
    const L = ax.map(len).sort((p, q) => q - p);
    const km2 = (2 * L[0] / 1000) * (2 * L[1] / 1000);
    if (len(c) > 6.0e6) { const [lon, lat] = ecefToLonLat(c); return { lon, lat, approxKm2: +km2.toFixed(2), how: "box" }; }
    return { lon: null, lat: null, approxKm2: +km2.toFixed(2), how: "box-local(no geo transform)" };
  }
  if (bv.sphere) {
    let c = bv.sphere.slice(0, 3);
    if (T) c = mul4(T, c);
    const r = bv.sphere[3];
    const km2 = (2 * r / 1000) ** 2 / 2;
    if (len(c) > 6.0e6) { const [lon, lat] = ecefToLonLat(c); return { lon, lat, approxKm2: +km2.toFixed(2), how: "sphere" }; }
    return { lon: null, lat: null, approxKm2: +km2.toFixed(2), how: "sphere-local" };
  }
  return { lon: null, lat: null, approxKm2: null, how: "none" };
}

// --- content inspection ------------------------------------------------------------------
function glbInfo(buf) {
  if (buf.toString("ascii", 0, 4) !== "glTF") return null;
  const jsonLen = buf.readUInt32LE(12);
  const j = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
  const arr = (x) => (Array.isArray(x) ? x : x ? Object.values(x) : []); // glTF 1.0 uses objects
  j.images = arr(j.images); j.textures = arr(j.textures); j.meshes = arr(j.meshes);
  for (const m of j.meshes) m.primitives = arr(m.primitives);
  return {
    images: (j.images || []).length,
    textures: (j.textures || []).length,
    meshes: (j.meshes || []).length,
    splat: JSON.stringify(j.extensionsUsed || []).match(/gaussian|SPZ/i) != null,
    points: (j.meshes || []).some((m) => m.primitives.some((p) => p.mode === 0)),
    color: (j.meshes || []).some((m) => m.primitives.some((p) => p.attributes && (p.attributes.COLOR_0 != null || p.attributes._COLOR != null))),
    ext: j.extensionsUsed || [],
  };
}
function contentInfo(buf) {
  const magic = buf.toString("ascii", 0, 4);
  if (magic === "glTF") return { kind: "glb", ...glbInfo(buf) };
  if (magic === "b3dm" || magic === "i3dm") {
    const ftj = buf.readUInt32LE(12), ftb = buf.readUInt32LE(16), btj = buf.readUInt32LE(20), btb = buf.readUInt32LE(24);
    let off = 28 + ftj + ftb + btj + btb;
    if (magic === "i3dm") off += 4;
    const g = glbInfo(buf.subarray(off));
    return { kind: magic, ...(g || { note: "external glTF" }) };
  }
  if (magic === "pnts") {
    const ftj = buf.readUInt32LE(12);
    const ft = JSON.parse(buf.toString("utf8", 28, 28 + ftj));
    return { kind: "pnts", points: true, color: !!(ft.RGB || ft.RGBA || ft.RGB565), images: 0 };
  }
  if (magic === "cmpt") {
    const inner = buf.subarray(16);
    return { kind: "cmpt", ...contentInfo(inner) };
  }
  return { kind: "unknown:" + JSON.stringify(magic) };
}

const contentUri = (t) => (t.content && (t.content.uri || t.content.url)) || (t.contents && t.contents[0] && (t.contents[0].uri || t.contents[0].url));

// Walk down the first branch that has content until a renderable leaf (non-JSON) is found
// deep enough to be representative (prefer depth >= 3 so we do not judge a coarse LOD only).
async function findLeaf(tsUrl, ts, depthBudget, pick = "first") {
  let tile = ts.root, base = tsUrl, path = 0, lastContent = null;
  const q = new URL(tsUrl).search; // keep query (some hosts need it on every request)
  while (tile && depthBudget-- > 0) {
    const uri = contentUri(tile);
    if (uri && !uri.includes("{")) {
      const u = new URL(uri, base);
      if (q && !u.search) u.search = q;
      if (/\.json(\?|$)/i.test(u.pathname) || /\/tileset(\?|$)/.test(u.pathname)) {
        const r = await get(u.href);
        if (r.status !== 200) return { err: `subtileset ${r.status}` };
        const sub = JSON.parse(r.buf.toString("utf8"));
        base = u.href; tile = sub.root; continue;
      }
      lastContent = u.href;
      if (!tile.children || !tile.children.length || path >= 4) {
        const r = await get(u.href);
        if (r.status !== 200) return { err: `content ${r.status}`, url: u.href };
        return { url: u.href, depth: path, info: contentInfo(r.buf) };
      }
    }
    if (ts.root.implicitTiling || tile.implicitTiling) return { err: "implicit tiling (not walked)", url: lastContent };
    if (!tile.children || !tile.children.length) break;
    // prefer a child that has content
    const withContent = tile.children.filter((c) => contentUri(c));
    const pool = withContent.length ? withContent : tile.children;
    tile = pick === "last" ? pool[pool.length - 1] : pool[0];
    path++;
  }
  if (lastContent) {
    const r = await get(lastContent);
    if (r.status === 200) return { url: lastContent, depth: path, info: contentInfo(r.buf) };
  }
  return { err: "no content found" };
}

async function probe3dtiles(url) {
  const out = { url, cors: false, needs: opt.referer ? `referer:${opt.referer}` : "", textured: null, lon: null, lat: null, approxKm2: null, tested: "", notes: "" };
  let r;
  try { r = await get(url); } catch (e) { out.tested = "fail:" + (e.name === "AbortError" ? "timeout" : e.message); return out; }
  out.cors = !!r.acao;
  if (r.status !== 200) { out.tested = `fail:http ${r.status}`; return out; }
  let ts;
  try { ts = JSON.parse(r.buf.toString("utf8")); } catch { out.tested = "fail:not json"; return out; }
  if (ts.layers || ts.layerType) return probeI3S(url, ts, out);
  if (!ts.root) { out.tested = "fail:no root"; return out; }
  const loc = locate(ts.root, null);
  Object.assign(out, { lon: loc.lon && +loc.lon.toFixed(5), lat: loc.lat && +loc.lat.toFixed(5), approxKm2: loc.approxKm2 });
  const notes = [`bv:${loc.how}`, `ver:${ts.asset && ts.asset.version}`];
  if (ts.asset && ts.asset.generator) notes.push(`gen:${ts.asset.generator}`);
  try {
    // sample two branches (first and last child) since some sets mix textured and untextured layers
    let leaf = await findLeaf(url, ts, opt.maxDepth, "first");
    if (leaf.err || !(leaf.info.images > 0)) {
      const alt = await findLeaf(url, ts, opt.maxDepth, "last").catch((e) => ({ err: e.message }));
      if (!alt.err && (alt.info.images > 0 || leaf.err)) leaf = alt;
    }
    if (leaf.err) { notes.push(leaf.err); out.tested = "ok:root-only"; }
    else {
      const i = leaf.info;
      notes.push(`leaf:${i.kind} d${leaf.depth} img${i.images ?? "?"}${i.ext && i.ext.length ? " ext:" + i.ext.join("+") : ""}`);
      out.textured = i.splat ? "splat" : i.images > 0 ? true : false;
      if (i.points) notes.push(i.color ? "points-coloured" : "points-no-colour");
      out.tested = "ok";
    }
  } catch (e) { notes.push("leaf error:" + e.message); out.tested = "ok:root-only"; }
  out.notes = notes.join("; ");
  return out;
}

async function probeI3S(url, j, out) {
  const layer = j.layers ? j.layers[0] : j;
  const ext = layer.fullExtent || (layer.store && layer.store.extent && { xmin: layer.store.extent[0], ymin: layer.store.extent[1], xmax: layer.store.extent[2], ymax: layer.store.extent[3] });
  if (ext) {
    out.lon = +((ext.xmin + ext.xmax) / 2).toFixed(5); out.lat = +((ext.ymin + ext.ymax) / 2).toFixed(5);
    if (Math.abs(out.lon) <= 180) out.approxKm2 = +(((ext.xmax - ext.xmin) * 111.32 * Math.cos(out.lat * Math.PI / 180)) * ((ext.ymax - ext.ymin) * 110.57)).toFixed(2);
  }
  out.textured = !!(layer.textureSetDefinitions || (layer.store && layer.store.textureEncoding));
  out.notes = `i3s ${layer.layerType} v${layer.store && layer.store.version}`;
  out.tested = "ok";
  return out;
}

// probe with limited concurrency; output order follows completion
let next = 0;
async function worker() {
  while (next < urls.length) {
    const u = urls[next++];
    const res = await probe3dtiles(u).catch((e) => ({ url: u, tested: "fail:" + e.message }));
    console.log(JSON.stringify(res));
  }
}
await Promise.all(Array.from({ length: opt.conc || 1 }, worker));
