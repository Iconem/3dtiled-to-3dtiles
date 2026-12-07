/**
 * gltf-version.js — which glTF version a 3D Tiles tileset's tiles carry, from one tile.
 *
 * cesium-native (the Blender add-on, Cesium for Unreal/Unity) refuses glTF 1.0, so an aggregate member whose b3dm hold
 * glTF 1.0 is handed out through /3dtiles-tools?tool=upgrade instead (entry flag `upgrade: true`, set by
 * scripts/aggregate-probe-gltf.mjs). `gltfVersionOfTile` reads a tile's first bytes; `probeGltfVersion` walks a tileset
 * to its first content tile and reads that.
 */

import { upstreamFetch } from './proxy-live.js';

/**
 * A content uri against the tileset that names it, the tileset's query carried over when the uri has none: a signed or
 * embed link (Agisoft Cloud's `tileset.json?embed=…`) answers its tiles only with that query, as /proxy resolves them.
 */
export function resolveTileUri(uri, base) {
  const abs = new URL(uri, base);
  const q = new URL(base).search;
  if (!/^[a-z][a-z\d+.-]*:/i.test(uri) && !uri.includes('?') && q) abs.search = q;
  return abs.href;
}

const u32 = (b, o) => (o + 4 <= b.length ? b.readUInt32LE(o) : -1);
const GLTF = 0x46546c67, JSON_CHUNK = 0x4e4f534a;

/** `asset.version` in the start of a glTF JSON (it may be cut short, so a regex, not JSON.parse). */
function assetVersionOf(text) {
  const m = /"asset"\s*:\s*\{[^{}]*?"version"\s*:\s*"([^"]*)"/.exec(text);
  return m ? m[1] : null;
}

/** A GLB at `off` → { glbVersion, assetVersion }. GLB 1: 20-byte header then the JSON scene; GLB 2: a JSON chunk. */
function glbAt(b, off) {
  if (u32(b, off) !== GLTF) return null;
  const glbVersion = u32(b, off + 4);
  let start, len;
  if (glbVersion === 1) { len = u32(b, off + 12); start = off + 20; }
  else if (u32(b, off + 16) === JSON_CHUNK) { len = u32(b, off + 12); start = off + 20; }
  const assetVersion = start ? assetVersionOf(b.toString('utf8', start, Math.min(b.length, start + Math.max(0, len)))) : null;
  return { glbVersion, assetVersion };
}

/** First offset at or after `from` where a GLB starts (legacy b3dm headers are 20 or 24 bytes, not 28). */
function findGlb(b, from) {
  for (let o = from; o + 12 <= b.length && o < from + 64; o += 4) if (u32(b, o) === GLTF) return o;
  const i = b.indexOf('glTF', from, 'ascii');
  return i >= 0 ? i : -1;
}

/**
 * A tile's first bytes → { kind, glbVersion?, assetVersion?, gltf: 1 | 2 | null }.
 * kind: b3dm | i3dm | cmpt | pnts | glb | gltf | tileset | unknown. `gltf` is the major glTF version (null: no glTF,
 * a pnts, or an i3dm whose glTF is referenced by URI).
 */
export function gltfVersionOfTile(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const magic = b.toString('ascii', 0, 4);
  const major = (r) => (r?.glbVersion === 1 || /^1(\.|$)/.test(r?.assetVersion ?? '') || r?.assetVersion === '0.8' ? 1 : r?.glbVersion === 2 ? 2 : null);
  if (magic === 'b3dm' || magic === 'i3dm') {
    const head = magic === 'b3dm' ? 28 : 32;
    if (magic === 'i3dm' && u32(b, 28) === 0) return { kind: 'i3dm', gltf: null };   // glTF by URI
    const spec = head + u32(b, 12) + u32(b, 16) + u32(b, 20) + u32(b, 24);
    const off = u32(b, spec) === GLTF ? spec : findGlb(b, 12);
    const r = off >= 0 ? glbAt(b, off) : null;
    return { kind: magic, ...(r ?? {}), gltf: major(r) };
  }
  if (magic === 'cmpt') {
    // the first inner tile stands for the rest
    const inner = gltfVersionOfTile(b.subarray(16));
    return { ...inner, kind: `cmpt/${inner.kind}` };
  }
  if (magic === 'pnts') return { kind: 'pnts', gltf: null };
  if (magic === 'glTF') { const r = glbAt(b, 0); return { kind: 'glb', ...r, gltf: major(r) }; }
  const text = b.toString('utf8', 0, Math.min(b.length, 1 << 16)).trimStart();
  if (text.startsWith('{')) {
    if (/"root"\s*:/.test(text) && /"geometricError"\s*:/.test(text)) return { kind: 'tileset', gltf: null };
    const assetVersion = assetVersionOf(text);
    return { kind: 'gltf', assetVersion, gltf: major({ assetVersion }) ?? (assetVersion?.startsWith('2') ? 2 : null) };
  }
  return { kind: 'unknown', gltf: null };
}

/** The first content node of a tileset, depth first; its uri. */
function firstContentUri(node) {
  if (!node) return null;
  const c = node.content ?? node.contents?.[0];
  const uri = c?.uri ?? c?.url;
  if (uri) return uri;
  for (const ch of node.children ?? []) { const x = firstContentUri(ch); if (x) return x; }
  return null;
}

/** Up to `max` bytes of `url` (a Range request; a server that ignores it is read only that far). */
async function head(url, { max = 256 * 1024, timeoutMs = 30000, fetchImpl = upstreamFetch } = {}) {
  const r = await fetchImpl(url, { headers: { Range: `bytes=0-${max - 1}` }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  if (!r.body?.getReader) return Buffer.from(await r.arrayBuffer()).subarray(0, max);
  const reader = r.body.getReader(), parts = [];
  let n = 0;
  while (n < max) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; }
  reader.cancel().catch(() => {});
  return Buffer.concat(parts.map((p) => Buffer.from(p))).subarray(0, max);
}

/**
 * A tileset URL → { kind, glbVersion, assetVersion, gltf, tile, depth } of its first content tile, following nested
 * tileset.json (up to 6 deep). Throws when nothing can be read.
 */
export async function probeGltfVersion(tilesetUrl, opts = {}) {
  let url = tilesetUrl;
  for (let depth = 0; depth < 6; depth++) {
    const r = await (opts.fetchImpl ?? upstreamFetch)(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 30000) });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    const ts = await r.json();
    // implicit tiling is 3D Tiles 1.1, whose content is glTF 2.0 (a templated uri names no file to read)
    if (ts.root?.implicitTiling) return { kind: 'implicit', gltf: 2, tile: null, depth };
    const uri = firstContentUri(ts.root);
    if (!uri) return { kind: 'empty', gltf: null, tile: null, depth };
    const tile = resolveTileUri(uri, url);
    if (/\.json$/i.test(new URL(tile).pathname)) { url = tile; continue; }
    const info = gltfVersionOfTile(await head(tile, opts));
    if (info.kind === 'tileset') { url = tile; continue; }
    return { ...info, tile, depth };
  }
  throw new Error('nested tileset.json deeper than 6');
}
