#!/usr/bin/env node
/**
 * aggregate-sources-stats.mjs — the sources table of the aggregate sets (docs: guide/aggregate-sources).
 *
 * Reads every entry of packages/tile-server/aggregate-sets/*.json, then, per dataset, its root document and the
 * first leaf content, and writes one JSON file the docs page fetches: apps/docs/public/data/aggregate-sources.json.
 *
 *   node scripts/aggregate-sources-stats.mjs                      # crawl what is missing or older than 30 days
 *   node scripts/aggregate-sources-stats.mjs --offline            # rebuild the rows from the manifests, no network
 *   node scripts/aggregate-sources-stats.mjs --only=cities,funes  # some sets only
 *   node scripts/aggregate-sources-stats.mjs --refresh            # crawl everything again
 *   node scripts/aggregate-sources-stats.mjs --retry-errors       # crawl again the datasets that failed last time
 *   node scripts/aggregate-sources-stats.mjs --tile-server=http://[::1]:3412   # referer-only hosts through its /proxy
 *
 * Polite: at most --concurrency datasets at a time (default 12), and at most 4 requests in flight per host (the
 * tile server's own fetcher, core/source-fetch.js, with its retries and backoff). A dataset reads a handful of
 * documents: the tree is counted only where that is cheap (an I3S layer's node pages, a Potree hierarchy.bin up to
 * 4 MB, COPC and EPT hierarchy pages up to 30, 3D Tiles trees up to 12 tileset files, 1 through /proxy). A dataset
 * gets 180 s at most. Elsewhere the counts are left
 * out or estimated, and `countKind` says which.
 *
 * Incremental: the output file is the cache. A dataset is crawled again only when its stats are missing, older than
 * --max-age-days, failed (with --retry-errors) or --refresh is given. The file is written every 50 datasets.
 *
 * Never stored: tokens, keys, cookies or signed URLs. Query parameters that look like credentials are cut from every
 * stored URL. Hosts that need an API key from the server's environment (Vexcel) are skipped. Hosts that answer only a
 * request with their viewer as referer (Tokyo, Shizuoka, Digital Twin Victoria) are read through a local tile
 * server's /proxy when --tile-server is given, and skipped otherwise. NSW Spatial Services hands an anonymous signed
 * cookie per service: core/source-fetch.js asks for it and keeps it in memory, as the tile server does.
 *
 * At the end it also runs scripts/aggregate-sets-flow.mjs (no network), so the Sankey diagram of the same page, which
 * set holds which, follows the set files (apps/docs/public/data/aggregate-sets-flow.json). Not with --out or --only.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SETS_DIR = path.join(ROOT, 'packages/tile-server/aggregate-sets');
const OUT_DEFAULT = path.join(ROOT, 'apps/docs/public/data/aggregate-sources.json');

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const OUT = args.out ? path.resolve(args.out) : OUT_DEFAULT;
const OFFLINE = Boolean(args.offline);
const REFRESH = Boolean(args.refresh);
const RETRY_ERRORS = Boolean(args['retry-errors']);
const MAX_AGE = Number(args['max-age-days'] ?? 30) * 86400_000;
const CONCURRENCY = Number(args.concurrency ?? 12);
const ONLY = args.only ? new Set(String(args.only).split(',')) : null;
const LIMIT = args.limit ? Number(args.limit) : Infinity;
const TILE_SERVER = typeof args['tile-server'] === 'string' ? args['tile-server'].replace(/\/$/, '') : null;
const VIEWER = 'https://demo.3dtiled.iconem.com';
const MIDDLEWARE = 'https://3dtiled.iconem.com';

process.env.TILED_RANGE_MAX_PER_HOST ??= String(args['per-host'] ?? 4);
const { requestSource } = await import('../packages/core/source-fetch.js');
// the licence class of an entry of an open set: 'unknown' when its licence states nothing (the tile server's rule)
const { licenceClass: serverLicenceClass, licenceNonCommercial } = await import('../packages/tile-server/aggregate-licence.js');

// ── sets: how the page splits them ──────────────────────────────────────────────────────────────────────────────────
// `world` = open + non-open (packages/tile-server/aggregate-sets/README or meta-tilesets.mdx). Within an open set, an entry
// whose licence states nothing is in the third class, licence unknown (aggregate-licence.js): rows say it in `access`.
// `blanket`: open data kept out of `open` and `world` for its extent, regional or national lidar (BLANKET_SETS in
// aggregate-live.js): `world-all` alone takes them, `open-regional` adds the US ones to `open`. Their entries are
// counted with no licence class (`access: 'blanket'`). An entry of another set flagged `regional` (national or state-wide
// lidar, or a coarse region-wide survey, since 2026-12-26) keeps its licence class and carries `regional: true`: out of `world`, in
// `world-all`, and in `open-regional` when open.
const SET_INFO = {
  cities: { open: true, section: 'cities' },
  'photomeshes-world': { open: true, section: 'cities' },
  'esri-3d': { open: true, section: 'cities' },
  'esri-sites': { open: true, section: 'cities' },
  'buildings-3d': { open: true, section: 'buildings' },
  plateau: { open: true, section: 'buildings' },
  'heritage-meshes': { open: true, section: 'heritage' },
  openheritage3d: { open: true, section: 'heritage' },
  flai: { open: true, blanket: true, section: 'pointclouds' },
  'japan-pointclouds': { open: true, section: 'pointclouds' },
  'pointclouds-world': { open: true, section: 'pointclouds' },
  'esri-pointclouds': { open: true, section: 'pointclouds' },
  'esri-pointclouds-intensity': { open: true, section: 'pointclouds' },
  // regional lidar, both (2026-12-25): out of `open` like flai
  'lidar-usa': { open: true, blanket: true, section: 'pointclouds' },
  'lidar-usa-regional': { open: true, blanket: true, section: 'pointclouds' },
  'splats-world': { open: true, section: 'splats' },
  // read entry by entry like the open sets: its two splats are CC BY-NC, so not open (`open-nc` serves them)
  funes: { open: true, section: 'splats' },
  'vendor-meshes': { open: false, section: 'vendor' },
  'vendor-scans': { open: false, section: 'vendor' },
  aerometrex: { open: false, section: 'vendor' },
  vexcel: { open: false, section: 'vendor' },
  'restricted-meshes': { open: false, section: 'restricted' },
  // interiors, building models, objects, homes and scans under 20 m: a set of its own, which the composite sets also
  // read by licence class (aggregate-live.js lists it with the open sets since 2026-12-24)
  'small-scans': { open: true, section: 'small' },
  // FEMA's disaster-area point clouds and meshes (round 6, 2026-12-26): public domain, an open set
  disasters: { open: true, section: 'disasters' },
};
const REFERER_HOSTS = new Set(['dtv-catalogue-assets-open.s3.ap-southeast-2.amazonaws.com', 'tokyodt-open-catalog-bucket.s3.ap-northeast-1.amazonaws.com', 'virtual-shizuoka-catalog-bucket.s3.ap-northeast-1.amazonaws.com']);
const KEY_HOSTS = new Set(['api.vexcelgroup.com']);
const SECRET_PARAM = /^(token|access_token|access|api_?key|key|sig|signature|policy|key-pair-id|expires|x-amz-.*|x-goog-.*|se|sp|sv|sr|skoid|sktid)$/i;

/** A URL without any query parameter that looks like a credential. */
function clean(url) {
  try {
    const u = new URL(url);
    const secret = [...u.searchParams.keys()].filter((k) => SECRET_PARAM.test(k));
    if (!secret.length) return url;                // as given: the viewer link needs the URL unchanged
    for (const k of secret) u.searchParams.delete(k);
    return u.href;
  } catch { return url; }
}

// ── geometry ────────────────────────────────────────────────────────────────────────────────────────────────────────
function ecefToLonLat([x, y, z]) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), b = a * (1 - f), ep2 = (a * a - b * b) / (b * b);
  const p = Math.hypot(x, y), th = Math.atan2(z * a, p * b);
  const lat = Math.atan2(z + ep2 * b * Math.sin(th) ** 3, p - e2 * a * Math.cos(th) ** 3);
  return [Math.atan2(y, x) * 180 / Math.PI, lat * 180 / Math.PI];
}
/** Area of a lon/lat ring on the sphere, km² (the spherical excess form of the shoelace). */
function ringAreaKm2(ring) {
  if (!Array.isArray(ring) || ring.length < 4) return null;
  const R = 6371.0088, rad = Math.PI / 180;
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [l1, p1] = ring[i], [l2, p2] = ring[i + 1];
    s += (l2 - l1) * rad * (2 + Math.sin(p1 * rad) + Math.sin(p2 * rad));
  }
  return Math.abs(s * R * R / 2);
}
const round = (v, d = 0) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

// ── licences: a few classes for the filter, the text stays as given ─────────────────────────────────────────────────
function licenceClass(t) {
  const s = String(t ?? '').trim();
  if (/restricted|viewing on .* only|internal use|for viewing on|commercial licence from/i.test(s)) return 'Restricted';
  // before the open patterns: "vendor demo, not declared open data" names open data to say it is not
  if (/vendor demo|staff demo|not declared open/i.test(s)) return 'Vendor demo';
  if (!s || /^(undefined|not stated|not checked|none stated)/i.test(s)) return 'Not stated';
  if (/cc0|public domain|no usage restrictions|without any limitations/i.test(s)) return 'CC0 / PD';
  if (/by-nc|by-nd|\bnc\b|non-?commercial/i.test(s)) return 'CC BY-NC/ND';
  if (/cc[ -]by|creativecommons\.org\/licenses\/by(-sa)?\/|attribution 4\.0|クリエイティブ・コモンズ/i.test(s)) return 'CC BY(-SA)';
  if (/etalab|licence ouverte|open[ -]government|\bogd\b|open data|odbl|dl-de|government open data|^open$/i.test(s)) return 'Other open';
  if (/not stated|none stated|unknown/i.test(s)) return 'Not stated';
  return 'Other terms';
}

/** The facet of a row: 'Not stated' exactly for the licence-unknown class, as the tile server draws it. */
function licenceFacet(licence, info, unknown) {
  if (unknown) return 'Not stated';
  const c = licenceClass(licence ?? (info.section === 'vendor' ? 'vendor demo' : ''));
  // "not stated per layer; the portal links CC BY 4.0": the server reads a licence there
  if (c === 'Not stated' && info.open) return serverLicenceClass(licence) === 'restricted' ? 'Restricted' : 'Other open';
  return c;
}

// ── viewer link ─────────────────────────────────────────────────────────────────────────────────────────────────────
// The URL the aggregate gives the dataset as a child (aggregate-live.js childUrlFor), on the public middleware.
/** A Pix4D, DroneDeploy or iTwin share entry (`share`) through a tile server's /vendor route (vendor-share-live.js). */
const shareUrl = (origin, e) => `${origin}/vendor/${e.share.vendor}/${encodeURIComponent(e.share.id)}/${String(e.share.path).split('/').map(encodeURIComponent).join('/')}`;
function childUrl(e) {
  const fmt = e.format || '3dtiles';
  if (fmt === '3dtiles' && e.share) return shareUrl(MIDDLEWARE, e);
  if (fmt === '3dtiles') return e.proxy ? `${MIDDLEWARE}/proxy?url=${encodeURIComponent(e.url)}` : e.url;
  const place = Number.isFinite(e.lon) && Number.isFinite(e.lat)
    ? `&lon=${e.lon}&lat=${e.lat}` + (e.alt != null ? `&alt=${e.alt}` : '') + (e.heading != null ? `&heading=${e.heading}` : '') : '';
  const params = Object.entries(e.params ?? {}).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
  return `${MIDDLEWARE}/stream/tileset.json?format=${encodeURIComponent(fmt)}&url=${encodeURIComponent(e.url)}&cache=none`
    + (e.crs ? `&crs=${encodeURIComponent(e.crs)}` : '') + place + params;
}
function assetType(e, set, stats) {
  // (a splat outside the splat sets, in vendor-scans or restricted-meshes: the leaf read says so; when it failed, the entry's name,
  // which search6/classify.mjs ends with "Gaussian splats" when the title lacks the word)
  if (set === 'splats-world' || e.format === 'sog' || stats?.content?.splats) return 'splat';
  if ((set === 'vendor-scans' || set === 'restricted-meshes') && e.format === '3dtiles' && (!stats?.content || stats.content.error) && /splat|gaussian|3dgs/i.test(e.name ?? '')) return 'splat';
  if (['potree', 'copc', 'ept'].includes(e.format) || set === 'japan-pointclouds' || /PointCloud/i.test(stats?.layerType ?? '') || stats?.content?.points) return 'pointcloud';
  return 'mesh';
}

// ── fetching ────────────────────────────────────────────────────────────────────────────────────────────────────────
const UA = { 'User-Agent': '3dtiled-sources-stats (open-source 3D Tiles tooling; polite crawler)' };
let requests = 0;
function via(url) {
  const host = new URL(url).hostname;
  if (REFERER_HOSTS.has(host) && TILE_SERVER && !url.startsWith(TILE_SERVER)) return `${TILE_SERVER}/proxy?url=${encodeURIComponent(url)}`;
  return url;
}
async function get(url, headers = {}) {
  requests++;
  const r = await requestSource(via(url), { headers: { ...UA, ...headers }, timeoutMs: 45_000, attempts: 2 });
  let body = r.body;
  if (body[0] === 0x1f && body[1] === 0x8b) { try { body = zlib.gunzipSync(body); } catch { /* not gzip after all */ } }
  return { status: r.status, headers: r.headers, body, raw: r.body.length };
}
async function json(url) {
  const { body } = await get(url);
  const j = JSON.parse(body.toString('utf8'));
  if (j && j.error && !j.root && !j.nodes) { const e = new Error(`service error ${j.error.code ?? ''} ${j.error.message ?? ''}`.trim()); e.status = j.error.code; throw e; }
  return j;
}
/** Total size from a one-byte range read, or null. */
async function sizeOf(url) {
  try {
    const r = await get(url, { Range: 'bytes=0-0' });
    const cr = r.headers.get('content-range');
    if (cr) return Number(cr.split('/')[1]) || null;
    return Number(r.headers.get('content-length')) || null;
  } catch { return null; }
}
async function range(url, start, length) {
  const r = await get(url, { Range: `bytes=${start}-${start + length - 1}` });
  const cr = r.headers.get('content-range');
  return { body: r.body, total: cr ? Number(cr.split('/')[1]) || null : null };
}
/** A child URI against its parent; a child without a query inherits the parent's (Agisoft Cloud, as /proxy does). */
function resolve(uri, base) {
  const u = new URL(uri, base);
  const b = new URL(base);
  if (!u.search && b.search && u.host === b.host && !/^https?:/i.test(uri)) u.search = b.search;
  return u.href;
}

// ── content: glTF, b3dm, i3dm, pnts, cmpt ───────────────────────────────────────────────────────────────────────────
function imageSize(b) {
  if (!b || b.length < 24) return null;
  if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), type: 'png' };
  if (b[0] === 0xab && b.toString('ascii', 1, 7) === 'KTX 20') return { w: b.readUInt32LE(20), h: b.readUInt32LE(24), type: 'ktx2' };
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const k = b.toString('ascii', 12, 16);
    if (k === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, type: 'webp' };
    if (k === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1, type: 'webp' }; }
    if (k === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), type: 'webp' };
  }
  if (b.toString('ascii', 0, 4) === 'DDS ') return { w: b.readUInt32LE(16), h: b.readUInt32LE(12), type: 'dds' };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), type: 'jpeg' };
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      i += 2 + b.readUInt16BE(i + 2);
    }
    return { w: null, h: null, type: 'jpeg' };
  }
  return null;
}
const EXT_LABEL = {
  KHR_draco_mesh_compression: 'Draco', EXT_meshopt_compression: 'meshopt', KHR_meshopt_compression: 'meshopt',
  KHR_texture_basisu: 'KTX2', EXT_texture_webp: 'WebP', KHR_mesh_quantization: 'quantized',
  KHR_gaussian_splatting_compression_spz: 'SPZ', KHR_gaussian_splatting_compression_spz_2: 'SPZ', KHR_spz_gaussian_splats_compression: 'SPZ',
  '3DTILES_draco_point_compression': 'Draco',
};
function glbStats(b) {
  if (b.toString('ascii', 0, 4) !== 'glTF') return { kind: 'unknown' };
  const jsonLen = b.readUInt32LE(12);
  const gl = JSON.parse(b.toString('utf8', 20, 20 + jsonLen).replace(/\0+$/, ''));
  let bin = null;
  const binStart = 20 + jsonLen;
  if (binStart + 8 <= b.length && b.readUInt32LE(binStart + 4) === 0x004e4942) bin = b.subarray(binStart + 8, binStart + 8 + b.readUInt32LE(binStart));
  // glTF 1.0 (old b3dm) keeps meshes, accessors and images in objects keyed by id, glTF 2.0 in arrays
  const list = (x) => (Array.isArray(x) ? x : Object.values(x ?? {}));
  let vertices = 0, triangles = 0, points = 0, splats = 0, prims = 0;
  for (const m of list(gl.meshes)) for (const p of list(m.primitives)) {
    prims++;
    const n = gl.accessors?.[p.attributes?.POSITION]?.count ?? 0;
    const mode = p.mode ?? 4;
    if (p.extensions && Object.keys(p.extensions).some((k) => /gaussian_splatting|spz/i.test(k))) splats += n;
    else if (mode === 0) points += n;
    else {
      vertices += n;
      const idx = p.indices != null ? gl.accessors?.[p.indices]?.count ?? 0 : n;
      if (mode === 4) triangles += Math.floor(idx / 3);
      else if (mode === 5 || mode === 6) triangles += Math.max(0, idx - 2);
    }
  }
  const comp = new Set(list(gl.extensionsUsed).map((x) => EXT_LABEL[x]).filter(Boolean));
  let tex = null, images = 0;
  const types = new Set();
  for (const img of list(gl.images)) {
    images++;
    let s = null;
    if (img.bufferView != null && bin) {
      const bv = gl.bufferViews[img.bufferView];
      if ((bv.buffer ?? 0) === 0) s = imageSize(bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + Math.min(bv.byteLength, 1 << 20)));
    } else if (img.uri?.startsWith('data:')) {
      s = imageSize(Buffer.from(img.uri.slice(img.uri.indexOf(',') + 1), 'base64'));
    }
    const t = s?.type ?? (img.mimeType ? img.mimeType.split('/')[1] : null);
    if (t) types.add(t === 'ktx2' ? 'KTX2' : t);
    if (s?.w && (!tex || s.w * s.h > tex.w * tex.h)) tex = { w: s.w, h: s.h };
  }
  return {
    kind: 'glb', prims,
    vertices: vertices || null, triangles: triangles || null, points: points || null, splats: splats || null,
    images: images || null, texture: tex ? `${tex.w}×${tex.h}` : null, textureTypes: [...types],
    compression: [...comp],
  };
}
function tileStats(b) {
  const magic = b.toString('ascii', 0, 4);
  if (magic === 'glTF') return glbStats(b);
  if (magic === 'b3dm') {
    const off = 28 + b.readUInt32LE(12) + b.readUInt32LE(16) + b.readUInt32LE(20) + b.readUInt32LE(24);
    return { ...glbStats(b.subarray(off)), kind: 'b3dm' };
  }
  if (magic === 'i3dm') {
    const ftj = JSON.parse(b.toString('utf8', 32, 32 + b.readUInt32LE(12)).trim() || '{}');
    const off = 32 + b.readUInt32LE(12) + b.readUInt32LE(16) + b.readUInt32LE(20) + b.readUInt32LE(24);
    const inner = b.readUInt32LE(28) === 1 ? glbStats(b.subarray(off)) : { kind: 'unknown' };
    return { ...inner, kind: 'i3dm', instances: ftj.INSTANCES_LENGTH ?? null };
  }
  if (magic === 'pnts') {
    const ftj = JSON.parse(b.toString('utf8', 28, 28 + b.readUInt32LE(12)).trim() || '{}');
    const comp = [];
    if (ftj.extensions?.['3DTILES_draco_point_compression']) comp.push('Draco');
    if (ftj.POSITION_QUANTIZED) comp.push('quantized');
    return { kind: 'pnts', points: ftj.POINTS_LENGTH ?? null, colour: ftj.RGB ? 'RGB' : ftj.RGBA ? 'RGBA' : ftj.RGB565 ? 'RGB565' : null, compression: comp };
  }
  if (magic === 'cmpt') {
    const n = b.readUInt32LE(12);
    let off = 16;
    const parts = [];
    for (let i = 0; i < n && off + 12 <= b.length; i++) { const len = b.readUInt32LE(off + 8); parts.push(tileStats(b.subarray(off, off + len))); off += len; }
    const first = parts[0] ?? { kind: 'unknown' };
    return { ...first, kind: `cmpt(${parts.map((p) => p.kind).join('+')})` };
  }
  return { kind: 'unknown' };
}

// ── 3D Tiles ────────────────────────────────────────────────────────────────────────────────────────────────────────
const isJsonUri = (u) => /\.json($|\?)/i.test(u) || /\/tileset(\?|$)/i.test(u) || /3DTilesServer\/tileset/i.test(u);
const contentUri = (t) => t.content?.uri ?? t.content?.url ?? t.contents?.[0]?.uri ?? null;

async function stats3dtiles(url) {
  // through the local /proxy each read is slow: the root file only, then the first leaf
  const budget = REFERER_HOSTS.has(new URL(url).hostname) ? 1 : 12;
  const root = await json(url);
  const out = {
    ver: root.asset?.version ?? null, rootGE: root.geometricError ?? root.root?.geometricError ?? null,
    refine: root.root?.refine ?? null, extensions: root.extensionsUsed ?? [],
  };
  const implicit = root.root?.implicitTiling ?? root.root?.extensions?.['3DTILES_implicit_tiling'];
  if (implicit) {
    out.depth = implicit.availableLevels ?? null; out.depthKind = 'declared';
    out.countKind = 'implicit'; out.tiling = `implicit ${implicit.subdivisionScheme ?? ''}`.trim();
    const tpl = contentUri(root.root);
    if (tpl) {
      const u = resolve(tpl.replace(/\{level\}/g, '0').replace(/\{x\}/g, '0').replace(/\{y\}/g, '0').replace(/\{z\}/g, '0'), url);
      out.content = await contentStats(u, 'root');
    }
    return out;
  }
  // count the tree while it is cheap: the root file, then external tileset files breadth first, up to 12 files
  // (read 4 at a time). A bigger tree is marked partial: its counts are what those files hold, a lower bound.
  let nodes = 0, leaves = 0, depth = 0, files = 1, pending = [];
  const walk = (tile, base, d) => {
    nodes++; depth = Math.max(depth, d);
    const c = contentUri(tile);
    const kids = tile.children ?? [];
    if (c && isJsonUri(c)) pending.push({ url: resolve(c, base), d: d + 1 });
    else if (!kids.length) leaves++;
    for (const k of kids) walk(k, base, d + 1);
  };
  walk(root.root, url, 0);
  let unread = 0;
  while (pending.length) {
    if (files >= budget) { unread += pending.length; break; }
    const batch = pending.splice(0, Math.min(4, budget - files));
    const got = await Promise.all(batch.map((n) => json(n.url).then((t) => ({ n, t }), () => null)));
    for (const g of got) { if (!g) { unread++; continue; } files++; walk(g.t.root, g.n.url, g.n.d); }
  }
  out.nodes = nodes; out.leaves = leaves; out.depth = depth; out.files = files;
  out.countKind = unread ? 'partial' : 'exact'; out.depthKind = unread ? 'partial' : 'exact';
  if (unread) out.unreadFiles = unread;

  // the first leaf: down the first child, through external tileset files (12 hops at most)
  let tile = root.root, base = url, hops = 0, lastContent = null, level = 0;
  for (;;) {
    const c = contentUri(tile);
    if (c && !isJsonUri(c)) lastContent = { url: resolve(c, base), level };
    if (tile.children?.length) { tile = tile.children[0]; level++; continue; }
    if (c && isJsonUri(c) && hops < 12) {
      try { const ext = await json(resolve(c, base)); base = resolve(c, base); tile = ext.root; hops++; level++; continue; } catch { break; }
    }
    break;
  }
  if (lastContent) out.content = await contentStats(lastContent.url, contentUri(tile) && resolve(contentUri(tile), base) === lastContent.url ? 'leaf' : 'deepest on the first branch', lastContent.level);
  return out;
}
async function contentStats(url, at, level = null) {
  try {
    const { body, raw } = await get(url);
    return { at, level, bytes: raw, ...tileStats(body) };
  } catch (e) { return { at, level, error: short(e) }; }
}

// ── I3S ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function statsI3s(url) {
  const m = url.match(/^(.*\/SceneServer)(?:\/layers\/(\d+))?/i);
  if (!m) throw new Error('not a SceneServer URL');
  const base = m[1];
  let id = m[2];
  const svc = await json(`${base}?f=json`).catch(() => null);
  if (id == null) id = String(svc?.layers?.[0]?.id ?? 0);
  const L = `${base}/layers/${id}`;
  const sl = await json(`${L}?f=json`);
  const out = {
    ver: sl.store?.version ?? svc?.serviceVersion ?? null, layerType: sl.layerType ?? null,
    profile: sl.store?.profile ?? null, layers: svc?.layers?.length ?? null,
  };
  const comp = new Set();
  for (const d of sl.geometryDefinitions ?? []) for (const g of d.geometryBuffers ?? []) if (g.compressedAttributes) comp.add(g.compressedAttributes.encoding === 'draco' ? 'Draco' : g.compressedAttributes.encoding);
  const enc = sl.store?.defaultGeometrySchema?.encoding ?? sl.store?.geometryEncoding;
  if (enc && /lepcc/i.test(enc)) comp.add('LEPCC');
  const texFormats = new Set();
  for (const t of sl.textureSetDefinitions ?? []) for (const f of t.formats ?? []) texFormats.add(String(f.format).toLowerCase() === 'ktx2' ? 'KTX2' : String(f.format).toLowerCase());
  const npp = sl.nodePages?.nodesPerPage ?? sl.store?.index?.nodesPerPage;
  if (!npp) { out.countKind = 'legacy'; out.content = { at: null, compression: [...comp], textureTypes: [...texFormats] }; return out; }

  const pages = new Map();
  const page = async (p) => {
    if (!pages.has(p)) pages.set(p, json(`${L}/nodepages/${p}?f=json`).then((pg) => (Array.isArray(pg.nodes) && pg.nodes.length ? pg.nodes : null)).catch((e) => { if (e.transient) throw e; return null; }));
    return pages.get(p);
  };
  const p0 = await page(0);
  if (!p0) throw new Error('no node page 0');
  // the last page: double, then halve
  let lo = 0, hi = null;
  if (p0.length >= npp) {
    for (let p = 1; p < 1 << 20; p *= 2) { if (await page(p)) lo = p; else { hi = p; break; } }
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (await page(mid)) lo = mid; else hi = mid; }
  }
  const last = await page(lo);
  out.nodes = lo * npp + last.length; out.pages = lo + 1;
  const nodeAt = async (i) => (await page(Math.floor(i / npp)))?.[i % npp] ?? null;
  // root and first branch
  const rootNode = p0[0];
  if (rootNode?.lodThreshold != null) out.rootLod = round(rootNode.lodThreshold, 2);
  out.lodMetric = sl.nodePages?.lodSelectionMetricType ?? sl.store?.index?.lodSelectionMetricType ?? null;
  if (out.pages <= 16) {
    for (let p = 0; p < out.pages; p++) await page(p);
    const all = [];
    for (let p = 0; p < out.pages; p++) all.push(...((await page(p)) ?? []));
    out.leaves = all.filter((n) => !n.children?.length).length;
    const pts = all.reduce((s, n) => s + (n.vertexCount ?? n.pointCount ?? 0), 0);
    if (/point/i.test(sl.layerType) && pts) out.points = pts;
    // depth: breadth first from the root
    const byIndex = new Map(all.map((n, i) => [n.index ?? i, n]));
    let level = [rootNode], d = 0;
    while (level.length) { const next = []; for (const n of level) for (const c of n.children ?? []) { const k = byIndex.get(c); if (k) next.push(k); } if (next.length) d++; level = next; }
    out.depth = d; out.depthKind = 'exact'; out.countKind = 'exact';
  } else {
    out.countKind = 'nodes only';
  }
  let n = rootNode, d = 0;
  while (n?.children?.length && d < 40) { n = await nodeAt(n.children[0]); d++; }
  if (out.depthKind !== 'exact') { out.depth = d; out.depthKind = 'first branch'; }
  const content = { at: 'leaf', level: d, compression: [...comp], textureTypes: [...texFormats] };
  const vc = n?.mesh?.geometry?.vertexCount ?? n?.vertexCount;
  if (/point/i.test(sl.layerType)) content.points = vc ?? null;
  else if (vc) { content.vertices = vc; content.triangles = Math.floor(vc / 3); }
  if (n?.mesh?.geometry?.featureCount) content.features = n.mesh.geometry.featureCount;
  // texture size of that leaf: a range read of its texture's header
  const res = n?.mesh?.material?.resource ?? n?.index;
  const tsd = sl.textureSetDefinitions?.[0]?.formats ?? [];
  const tf = tsd.find((f) => /jpg|jpeg|png/i.test(f.format)) ?? tsd.find((f) => /ktx2/i.test(f.format)) ?? tsd[0];
  if (tf && res != null && sl.materialDefinitions?.length) {
    try {
      const { body } = await range(`${L}/nodes/${res}/textures/${tf.name}`, 0, 65536);
      const s = imageSize(body);
      if (s?.w) content.texture = `${s.w}×${s.h}`;
    } catch { /* texture not readable by range */ }
  }
  out.content = content;
  return out;
}

// ── Potree ──────────────────────────────────────────────────────────────────────────────────────────────────────────
async function statsPotree(url) {
  const meta = await json(url);
  const out = { ver: String(meta.version ?? ''), spacing: round(meta.spacing, 4) };
  if (/cloud\.js$/i.test(url) || !meta.hierarchy) {
    out.points = meta.points ?? null;
    out.hierarchyStep = meta.hierarchyStepSize ?? null;
    out.countKind = null;
    out.attributes = Array.isArray(meta.pointAttributes) ? meta.pointAttributes.map((a) => a.name ?? a).join(' ') : null;
    out.content = { at: null, compression: /LAZ/i.test(JSON.stringify(meta.pointAttributes ?? '')) ? ['LAZ'] : [] };
    return out;
  }
  out.points = meta.points ?? null;
  out.depth = meta.hierarchy?.depth ?? null; out.depthKind = 'declared';
  out.encoding = meta.encoding ?? null;
  out.attributes = (meta.attributes ?? []).map((a) => a.name).join(' ');
  const hUrl = resolve('hierarchy.bin', url), oUrl = resolve('octree.bin', url);
  out.fileBytes = await sizeOf(oUrl);
  const hSize = await sizeOf(hUrl);
  out.hierarchyBytes = hSize;
  const content = { at: 'root', compression: meta.encoding && meta.encoding !== 'DEFAULT' ? [meta.encoding] : [] };
  if (hSize && hSize <= 4 << 20) {
    const { body } = await get(hUrl);
    let nodes = 0, leaves = 0;
    for (let o = 0; o + 22 <= body.length; o += 22) {
      const type = body[o], mask = body[o + 1];
      if (type === 2) continue;
      nodes++;
      if (type === 1 || mask === 0) leaves++;
    }
    out.nodes = nodes; out.leaves = leaves; out.countKind = 'exact';
    content.points = body.length >= 22 ? body.readUInt32LE(2) : null;
  } else {
    if (hSize) { out.nodes = Math.round(hSize / 22); out.countKind = 'estimate'; }
    try { const { body } = await range(hUrl, 0, 22); content.points = body.readUInt32LE(2); } catch { /* no range */ }
  }
  out.content = content;
  return out;
}

// ── COPC ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const RGB_FORMATS = new Set([2, 3, 5, 7, 8, 10]);
async function statsCopc(url) {
  const { body: h, total } = await range(url, 0, 589);
  if (h.toString('ascii', 0, 4) !== 'LASF') throw new Error('not a LAS file');
  const ver = `${h[24]}.${h[25]}`, pdrf = h[104] & 0x3f;
  const points = h[25] >= 4 ? Number(h.readBigUInt64LE(247)) : h.readUInt32LE(107);
  const out = { ver: `LAS ${ver}`, points, pointFormat: pdrf, colour: RGB_FORMATS.has(pdrf) ? 'RGB' : null, fileBytes: total };
  if (h.toString('ascii', 377, 381) !== 'copc') { out.countKind = null; out.note = 'no COPC info VLR'; return out; }
  const D = 429;
  out.spacing = round(h.readDoubleLE(D + 32), 4);
  out.halfSize = round(h.readDoubleLE(D + 24), 2);
  const off = Number(h.readBigUInt64LE(D + 40)), size = Number(h.readBigUInt64LE(D + 48));
  const keys = new Map();
  let subpages = [], pagesRead = 0, unread = 0;
  const readPage = async (o, s) => {
    const { body } = await range(url, o, s);
    pagesRead++;
    for (let i = 0; i + 32 <= body.length; i += 32) {
      const k = `${body.readInt32LE(i)}-${body.readInt32LE(i + 4)}-${body.readInt32LE(i + 8)}-${body.readInt32LE(i + 12)}`;
      const pc = body.readInt32LE(i + 28);
      if (pc === -1) subpages.push([Number(body.readBigUInt64LE(i + 16)), body.readInt32LE(i + 24)]);
      else keys.set(k, pc);
    }
  };
  await readPage(off, size);
  while (subpages.length) {
    const [o, s] = subpages.shift();
    if (pagesRead >= 30) { unread += 1 + subpages.length; break; }
    await readPage(o, s);
  }
  const { nodes, leaves, depth } = octreeCounts(keys);
  Object.assign(out, { nodes, leaves, depth, depthKind: unread ? 'partial' : 'exact', countKind: unread ? 'partial' : 'exact', hierarchyPages: pagesRead });
  if (unread) out.unreadPages = unread;
  out.content = { at: 'root', points: keys.get('0-0-0-0') ?? null, compression: ['LAZ'] };
  return out;
}
/** nodes, leaves (no child key present) and depth of a set of d-x-y-z keys. */
function octreeCounts(keys) {
  let nodes = 0, leaves = 0, depth = 0;
  for (const k of keys.keys()) {
    const [d, x, y, z] = k.split('-').map(Number);
    nodes++; depth = Math.max(depth, d);
    let child = false;
    for (let i = 0; i < 8 && !child; i++) if (keys.has(`${d + 1}-${2 * x + (i & 1)}-${2 * y + ((i >> 1) & 1)}-${2 * z + ((i >> 2) & 1)}`)) child = true;
    if (!child) leaves++;
  }
  return { nodes, leaves, depth };
}

// ── EPT ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function statsEpt(url) {
  const ept = await json(url);
  const names = (ept.schema ?? []).map((s) => s.name);
  const out = {
    ver: ept.version ?? null, points: ept.points ?? null, span: ept.span ?? null, dataType: ept.dataType ?? null,
    colour: names.includes('Red') ? 'RGB' : null, hierarchyType: ept.hierarchyType ?? null,
  };
  const keys = new Map();
  const queue = ['0-0-0-0'];
  let read = 0, unread = 0;
  while (queue.length) {
    const k = queue.shift();
    if (read >= 30) { unread += 1 + queue.length; break; }
    const h = await json(resolve(`ept-hierarchy/${k}.json`, url));
    read++;
    for (const [key, v] of Object.entries(h)) { if (v === -1) queue.push(key); else keys.set(key, v); }
  }
  const { nodes, leaves, depth } = octreeCounts(keys);
  Object.assign(out, { nodes, leaves, depth, depthKind: unread ? 'partial' : 'exact', countKind: unread ? 'partial' : 'exact', hierarchyPages: read });
  if (unread) out.unreadPages = unread;
  out.content = { at: 'root', points: keys.get('0-0-0-0') ?? null, compression: ept.dataType === 'laszip' ? ['LAZ'] : ept.dataType === 'zstandard' ? ['zstd'] : [] };
  return out;
}

// ── streamed SOG (funes) ────────────────────────────────────────────────────────────────────────────────────────────
async function statsSog(url) {
  const m = await json(url);
  let nodes = 0, leaves = 0, depth = 0;
  const walk = (n, d) => { nodes++; depth = Math.max(depth, d); if (!n.children?.length) leaves++; for (const c of n.children ?? []) walk(c, d + 1); };
  if (m.tree) walk(m.tree, 0);
  return {
    ver: `lod-meta ${m.version ?? ''}`.trim(), splats: m.count ?? null, lodLevels: m.lodLevels ?? null, chunks: m.filenames?.length ?? null,
    nodes: m.tree ? nodes : null, leaves: m.tree ? leaves : null, depth: m.tree ? depth : null, depthKind: 'exact', countKind: m.tree ? 'exact' : null,
    content: { at: null, splats: m.counts?.[0] ?? null, compression: ['SOG'] },
  };
}

// An XGRIDS LCC2 scene, its manifest plain or inside the scene's zip (read in place by lcc2-live.js): the manifest is the
// tree, so every count is exact; a tile's content is the coarsest level's chunk, SOG unless the manifest says otherwise.
async function statsLcc2(url) {
  const { lcc2Manifest, lcc2Tileset } = await import('../packages/tile-server/lcc2-live.js');
  const m = await lcc2Manifest(url), ts = await lcc2Tileset(url);
  let nodes = 0, leaves = 0, depth = 0;
  const walk = (n, d) => { nodes++; depth = Math.max(depth, d); if (!n.children?.length) leaves++; for (const c of n.children ?? []) walk(c, d + 1); };
  walk(ts.root, 0);
  return {
    ver: `lcc2 ${m.meta.version ?? ''}${/\.zip$/i.test(new URL(url).pathname) ? ' (zip)' : ''}`.trim(), splats: m.totalSplats ?? null, lodLevels: m.totalLevels ?? null, chunks: m.files.length,
    nodes, leaves, depth, depthKind: 'exact', countKind: 'exact',
    content: { at: null, splats: Array.isArray(m.lodSplats) && m.lodSplats.length ? m.lodSplats.at(-1) : null, compression: [String(m.splatType ?? '.sog').replace(/^\./, '').toUpperCase()] },
  };
}

// ── one dataset ─────────────────────────────────────────────────────────────────────────────────────────────────────
const short = (e) => String(e?.status ? `HTTP ${e.status}` : e?.message ?? e).replace(/https?:\/\/\S+/g, '<url>').slice(0, 120);
async function crawl(e) {
  const host = new URL(e.url).hostname;
  const t0 = Date.now();
  if (KEY_HOSTS.has(host)) return { at: new Date().toISOString(), ok: false, skipped: 'needs an API key (server environment)' };
  if (REFERER_HOSTS.has(host) && !TILE_SERVER) return { at: new Date().toISOString(), ok: false, skipped: 'referer-only host: run with --tile-server' };
  // a vendor share: readable only through a tile server that holds its token (VENDOR_SHARES_FILE)
  if (e.share && !TILE_SERVER) return { at: new Date().toISOString(), ok: false, skipped: 'vendor share: run with --tile-server' };
  const fn = { '3dtiles': stats3dtiles, i3s: statsI3s, potree: statsPotree, copc: statsCopc, ept: statsEpt, sog: statsSog, lcc2: statsLcc2 }[e.format];
  if (!fn) return { at: new Date().toISOString(), ok: false, skipped: `format ${e.format}` };
  try {
    let timer;
    const cap = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out after 180 s')), 180_000); });
    const s = await Promise.race([fn(e.share ? shareUrl(TILE_SERVER, e) : e.url), cap]).finally(() => clearTimeout(timer));
    return { at: new Date().toISOString(), ok: true, ms: Date.now() - t0, via: e.share ? 'tile server /vendor' : REFERER_HOSTS.has(host) ? 'tile server /proxy' : undefined, ...s };
  } catch (err) {
    return { at: new Date().toISOString(), ok: false, ms: Date.now() - t0, error: short(err) };
  }
}

// ── main ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// world-sampler holds copies of entries of the other sets: listing it would count them twice
const sets = fs.readdirSync(SETS_DIR).filter((f) => f.endsWith('.json') && f !== 'world-sampler.json').sort().map((f) => {
  const key = f.replace(/\.json$/, '');
  const j = JSON.parse(fs.readFileSync(path.join(SETS_DIR, f), 'utf8'));
  return { key, j };
});
let prev = { rows: [] };
try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* first run */ }
const cache = new Map(prev.rows.map((r) => [`${r.format}|${r.url}`, r.s]));

const rows = [];
for (const { key, j } of sets) {
  const info = SET_INFO[key] ?? { open: false, section: 'other' };
  j.entries.forEach((e, i) => {
    const b = e.bounds ?? {};
    const centre = Array.isArray(b.sphere) ? ecefToLonLat(b.sphere) : null;
    const url = clean(e.url);
    const licence = e.licence ?? null;
    // three classes: open, licence unknown (an open set's entry whose licence states nothing: out of `open`), not open
    // an entry of an open set under restricting terms is not open either: a Creative Commons NC/ND licence (`nc`)
    const cls = serverLicenceClass(licence), unknown = info.open && cls === 'unknown', isOpen = info.open && cls === 'open';
    const nc = info.open && licenceNonCommercial(licence);
    rows.push({
      id: `${key}:${i}`, set: key, open: isOpen, access: info.blanket ? 'blanket' : unknown ? 'unknown' : isOpen ? 'open' : 'not-open', ...(nc ? { nc: true } : {}), ...(e.regional ? { regional: true } : {}), section: info.section,
      name: e.name, format: e.format ?? '3dtiles', url, country: e.country ?? null,
      provider: e.provider ?? j.provider ?? e.project ?? null, project: e.project ?? null, scene: e.scene ?? null, date: e.date ?? null,
      licence: licence ?? j.attribution ?? null, licenceClass: licenceFacet(licence, info, unknown),
      attribution: e.attribution ?? j.attribution ?? null, doi: e.doi ?? null,
      lon: round(centre?.[0] ?? e.lon, 5), lat: round(centre?.[1] ?? e.lat, 5),
      radiusM: round(b.sphere?.[3]), boundsGE: round(b.geometricError, 2),
      areaKm2: round(ringAreaKm2(b.footprint), 3),
      viewer: url === e.url ? `${VIEWER}/?renderer=3dtrjs&load=${encodeURIComponent(childUrl(e))}` : null,
      s: cache.get(`${e.format ?? '3dtiles'}|${url}`) ?? null,
      _e: e,
    });
  });
}

const stale = (r) => !r.s || REFRESH || (RETRY_ERRORS && !r.s.ok && !r.s.skipped) || (Date.now() - Date.parse(r.s.at)) > MAX_AGE
  || (r.s.skipped && TILE_SERVER && (REFERER_HOSTS.has(new URL(r._e.url).hostname) || r._e.share));
// datasets read through the local /proxy last: they are slow, and would hold every worker
const slow = (r) => REFERER_HOSTS.has(new URL(r._e.url).hostname);
const todo = OFFLINE ? [] : rows.filter((r) => (!ONLY || ONLY.has(r.set)) && stale(r))
  .sort((a, b) => Number(slow(a)) - Number(slow(b))).slice(0, LIMIT);

function save() {
  const out = {
    generatedAt: new Date().toISOString(),
    note: 'Generated by scripts/aggregate-sources-stats.mjs from packages/tile-server/aggregate-sets. Do not edit.',
    sets: sets.map(({ key, j }) => ({ key, label: j.label, open: SET_INFO[key]?.open ?? false, ...(SET_INFO[key]?.blanket ? { blanket: true } : {}), section: SET_INFO[key]?.section ?? 'other', count: j.entries.length,
      unknown: rows.filter((r) => r.set === key && r.access === 'unknown').length, nc: rows.filter((r) => r.set === key && r.nc).length,
      ...(rows.some((r) => r.set === key && r.regional) ? { regional: rows.filter((r) => r.set === key && r.regional).length } : {}) })),
    rows: rows.map((r) => {
      const { _e, ...rest } = r;
      const t = rest.s ? { ...rest, type: assetType(_e, r.set, rest.s) } : { ...rest, type: assetType(_e, r.set, null) };
      return t;
    }),
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  // empty fields left out: the page reads every one with a default, and the file is a third smaller
  fs.writeFileSync(OUT, JSON.stringify(out, (k, v) => (v === null || v === undefined || (Array.isArray(v) && !v.length && k !== 'rows') ? undefined : v)));
}

const t0 = Date.now();
console.log(`${rows.length} datasets in ${sets.length} sets; ${todo.length} to crawl${OFFLINE ? ' (offline)' : ''}`);
let done = 0, failed = 0;
const queue = [...todo];
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
  while (queue.length) {
    const r = queue.shift();
    r.s = await crawl(r._e);
    if (!r.s.ok) failed++;
    if (++done % 50 === 0) {
      save();
      console.log(`  ${done}/${todo.length}  ${failed} failed or skipped  ${requests} requests  ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
}));
save();
const secs = Math.round((Date.now() - t0) / 1000);
console.log(`done: ${done} crawled, ${failed} failed or skipped, ${requests} requests, ${secs} s → ${path.relative(ROOT, OUT)}`);
// the page's Sankey diagram (which set holds which) from the same set files, unless this run wrote elsewhere or a part
if (!args.out && !ONLY) execFileSync(process.execPath, [path.join(ROOT, 'scripts/aggregate-sets-flow.mjs')], { stdio: 'inherit' });
