#!/usr/bin/env node
/**
 * tiler-detect.mjs — which program wrote a tileset? Read from the files themselves.
 *
 *   node scripts/tilers/tiler-detect.mjs <url> [--format=3dtiles|i3s|potree|ept|copc|sog|lcc2]   one tileset, prints its record
 *   node scripts/tilers/tiler-detect.mjs --set <set.json> [--set <other.json>…]             every entry of these sets
 *   node scripts/tilers/tiler-detect.mjs --all                                              every committed aggregate set
 *     [--out <file>]       where the records go, keyed by url (default with --all: scripts/tilers/aggregate-tilers.json)
 *     [--refresh]          ignore the cache
 *     [--retry-failed]     ask again only the entries whose last try failed
 *     [--timeout=<s>]      seconds per request (default 20)
 *     [--summary]          no network: rewrite the tables of scripts/tilers/README.md from --out and the set files
 *
 * At most 12 requests per tileset, 8 at a time overall (4 per host), 20 s each, two more tries with a pause on 429/5xx.
 * Only plain GETs of public addresses: an entry that asks for a key (its set has `requiresEnv`, or the host answers
 * 401/403) is skipped, and no key is ever sent. The one header added is the `Referer` the tile server itself sends to
 * the few public buckets that want their own viewer as the referring page (REFERERS, a copy of HOST_HEADERS in
 * packages/tile-server/proxy-live.js; allowed by the owner on 2026-12-26). Answers are cached under scripts/tilers/work/ (git-ignored).
 *
 * The signals, most trusted first, are described in scripts/tilers/README.md. Node 20+, no dependency.
 */
import fs from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { remoteZipFileSystem } from '../../packages/tile-server/remote-zip.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const SETS_DIR = path.join(REPO, 'packages/tile-server/aggregate-sets');
const DEFAULT_OUT = path.join(REPO, 'scripts/tilers/aggregate-tilers.json');
const WORK = path.join(HERE, 'work');
const CACHE = path.join(WORK, 'cache');
const README = path.join(HERE, 'README.md');

const UA = 'tileset-tiler-survey/1.0 (3d-tiles-converters scripts/tilers)';
const MAX_FETCH = 12;          // requests per tileset
const MAX_ACTIVE = 8;          // requests at a time, all hosts
const MAX_PER_HOST = 4;
// per request; --timeout=<s> for hosts whose tileset.json runs to megabytes (Tokyo's point clouds: 10 to 18 MB)
const TIMEOUT_MS = (Number(process.argv.find((a) => a.startsWith('--timeout='))?.slice(10)) || 20) * 1000;
const HEAD_BYTES = 262_144;    // first read of a tile
const MORE_BYTES = 4_194_304;  // second read when the glTF JSON chunk is longer than that
const HOST_GIVE_UP = 8;        // a host that failed this many entries in a row is not asked again in this run
const TODAY = new Date().toISOString().slice(0, 10);

/** One name per program. First match wins; the raw text stays in `tiler_version`. */
const NAMES = [
  [/metashape/i, 'Agisoft Metashape'], [/photoscan/i, 'Agisoft PhotoScan'],
  [/cesiumlab/i, 'cesiumlab'],
  [/context ?capture/i, 'Bentley ContextCapture'], [/itwin capture|reality modeling/i, 'Bentley iTwin Capture Modeler'],
  [/photomesh/i, 'Skyline PhotoMesh'], [/terraexplorer|skyline/i, 'Skyline TerraExplorer / PhotoMesh'],
  [/\bdji\b/i, 'DJI Terra'], [/\bfme\b/i, 'Safe FME'],
  [/reality ?capture/i, 'RealityCapture'], [/reality ?scan/i, 'RealityScan'],
  [/pix4d/i, 'Pix4D'], [/dronedeploy/i, 'DroneDeploy'], [/obj2tiles/i, 'Obj2Tiles'],
  [/\bmago\b/i, 'mago-3d-tiler'], [/py3dtiles/i, 'py3dtiles'], [/pg2b3dm/i, 'pg2b3dm'], [/gocesiumtiler/i, 'gocesiumtiler'],
  [/x3dm|vctilesconverter|virtual ?city ?systems|\bvcs\b/i, 'virtualcitySYSTEMS'],
  [/xtraserver/i, 'XtraServer (interactive instruments)'], [/ldproxy/i, 'ldproxy (interactive instruments)'],
  [/vricon/i, 'Vricon'], [/gisbox/i, 'GISBox'], [/daslod/i, 'DasLOD'], [/geofox/i, 'GeoFox'],
  [/bimangle/i, 'BimAngle'], [/cityjson-convert/i, 'cityjson-convert'], [/geoflow|\btyler\b/i, 'Geoflow / tyler'],
  [/citygml/i, 'CityGML converter'], [/tilebuilder/i, 'TileBuilder'],
  [/drone2map|\bD2M\b/, 'Esri Drone2Map'], [/site ?scan/i, 'Esri Site Scan'], [/cityengine/i, 'Esri CityEngine'],
  [/^(SURE|Reality Engine)\b|arcgis reality|nframes/i, 'Esri ArcGIS Reality (nFrames SURE)'],
  [/arcgis|\besri\b/i, 'Esri ArcGIS'],
  [/splat-transform/i, 'splat-transform (PlayCanvas)'],
  [/potreeconverter/i, 'PotreeConverter'], [/entwine/i, 'Entwine'], [/untwine/i, 'Untwine'], [/\bpdal\b/i, 'PDAL'],
  [/laszip dll/i, 'LASzip DLL'], [/lastools|lascopc|rapidlasso/i, 'LAStools'], [/qgis/i, 'QGIS'], [/cloudcompare/i, 'CloudCompare'],
  [/terrasolid|terrascan/i, 'Terrasolid'], [/global mapper/i, 'Global Mapper'], [/opals/i, 'OPALS'],
  [/nusamai/i, 'PLATEAU GIS Converter (nusamai)'], [/loaders\.gl/i, 'loaders.gl tile-converter'], [/3dgs-ply-3dtiles-converter/i, '3dgs-ply-3dtiles-converter'],
  [/vadstena/i, 'Melown Vadstena'],
  [/3d-tiles-tools/i, '3d-tiles-tools'], [/cesium ion/i, 'Cesium ion'], [/cesium/i, 'Cesium tools'],
  [/blender/i, 'Blender'], [/osgb/i, 'osgb converter'], [/collada2gltf/i, 'COLLADA2GLTF'], [/obj2gltf/i, 'obj2gltf'],
];
/** Generators that name whatever touched the file last (a converter, a decoder, a placeholder), not the tiler. */
const LAST_WRITERS = [/gltf-transform/i, /draco/i, /gltf-pipeline/i, /gltfpack/i, /meshoptimizer/i, /khronos/i, /collada2gltf/i, /obj2gltf/i,
  /^(unknown|none|null|test|generator|n\/a)$/i, /^[a-z]*@[0-9a-f]{20,}/i];
const LAST_WRITER_NAMES = [[/gltf-transform/i, 'glTF-Transform'], [/draco/i, 'draco_decoder'], [/gltf-pipeline/i, 'gltf-pipeline'], [/gltfpack|meshoptimizer/i, 'gltfpack'], [/collada2gltf/i, 'COLLADA2GLTF'], [/obj2gltf/i, 'obj2gltf']];
/** Words a publisher may use for the program on an ArcGIS item (tags, summary, description). Never a drone brand alone. */
const ITEM_WORDS = [
  [/drone2map|\bD2M\b/, 'Esri Drone2Map'], [/site ?scan/i, 'Esri Site Scan'], [/arcgis reality|nframes|\bSURE\b/, 'Esri ArcGIS Reality (nFrames SURE)'],
  [/context ?capture/i, 'Bentley ContextCapture'], [/itwin capture/i, 'Bentley iTwin Capture Modeler'],
  [/metashape/i, 'Agisoft Metashape'], [/photoscan/i, 'Agisoft PhotoScan'], [/pix4d/i, 'Pix4D'], [/dji terra/i, 'DJI Terra'],
  [/reality ?capture/i, 'RealityCapture'], [/realityscan/i, 'RealityScan'], [/photomesh/i, 'Skyline PhotoMesh'],
  [/dronedeploy/i, 'DroneDeploy'], [/webodm|opendronemap/i, 'OpenDroneMap'], [/cityengine/i, 'Esri CityEngine'], [/3dsurvey/i, '3Dsurvey'],
];
/**
 * I3S constants: a GUID that one program writes into every layer it exports, as the layer's `version` or the store's
 * `id`. No document says so: each was inferred from the layers whose publishers name the program (counts of 2026-12-24).
 */
const I3S_CONSTANTS = {
  // layer version of 482 layers of 90 publishers; all 112 whose ArcGIS item names a program name Metashape. Older
  // exports (store 1.6) carry it as the store id: 113 layers, 3 of the 5 named ones say Metashape
  '00294823-18be-4784-8ae2-3d6c2cd672ae': ['Agisoft Metashape', 'the publishers who name a program for a layer with this GUID name Metashape'],
  // store id of 27 layers of 17 publishers, among them Skyline's own cloud; the 3 named ones say PhotoMesh
  '21b25d6c-cb7c-47de-8c63-7fb0859643c1': ['Skyline PhotoMesh', "served by Skyline's own cloud, and the publishers who name a program name PhotoMesh"],
};
/** Esri ArcGIS Reality (the former nFrames SURE): the only signal these meshes carry. */
const SURE_NAMES = /_lv\d+_group_\d+_\d+\.(b3dm|glb)|\/L\d+\/[A-Z0-9]{1,3}\/-?\d+_-?\d+_-?\d+_lv\d+_\d+\.json/i;

const nameOf = (raw) => { const s = String(raw); const hit = NAMES.find(([re]) => re.test(s)); return hit ? hit[1] : s.trim().slice(0, 80); };
const known = (raw) => NAMES.some(([re]) => re.test(String(raw)));
const short = (s, n = 200) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- fetching, politely

class Gate {
  constructor(n) { this.n = n; this.q = []; }
  async enter() { if (this.n > 0) { this.n--; return; } await new Promise((r) => this.q.push(r)); }
  leave() { const r = this.q.shift(); if (r) r(); else this.n++; }
}
const all = new Gate(MAX_ACTIVE);
const perHost = new Map();
const hostGate = (h) => { if (!perHost.has(h)) perHost.set(h, new Gate(MAX_PER_HOST)); return perHost.get(h); };
const hostFails = new Map();

/**
 * Public buckets behind an S3 policy on the Referer of their own viewer: Tokyo's and Shizuoka's open point clouds (the
 * Tokyo Digital Twin viewer) and Digital Twin Victoria's catalogue. No login, cookie or token. A copy of HOST_HEADERS in
 * packages/tile-server/proxy-live.js (this script has no dependency): change both together.
 */
const TOKYO_VIEWER = 'https://3dview.tokyo-digitaltwin.metro.tokyo.lg.jp/';
const REFERERS = {
  'hxgn-cp-abs-samples.s3.amazonaws.com': 'https://samples.processing.services.hxgncontent.com/',
  'dtv-catalogue-assets-open.s3.ap-southeast-2.amazonaws.com': 'https://map.digitaltwin.vic.gov.au/',
  'tokyodt-open-catalog-bucket.s3.ap-northeast-1.amazonaws.com': TOKYO_VIEWER,
  'virtual-shizuoka-catalog-bucket.s3.ap-northeast-1.amazonaws.com': TOKYO_VIEWER,
};

class NeedsKey extends Error {}
class Budget extends Error {}

/** One tileset's requests: counted, cached nowhere (the record is what is cached). */
class Fetcher {
  constructor() { this.n = 0; }
  async get(url, { bytes } = {}) {
    const host = new URL(url).host;
    for (let attempt = 0; ; attempt++) {
      if (++this.n > MAX_FETCH) throw new Budget(`more than ${MAX_FETCH} requests`);
      const g = hostGate(host);
      await g.enter(); await all.enter();
      let res, body, err;
      try {
        res = await fetch(url, {
          headers: { 'user-agent': UA, accept: '*/*', ...(REFERERS[host] ? { referer: REFERERS[host] } : {}), ...(bytes ? { range: `bytes=0-${bytes - 1}` } : {}) },
          signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow',
        });
        if (res.ok) {
          // a host that ignores Range sends the whole tile: stop reading once we have what was asked for
          if (bytes && res.status !== 206) body = await readSome(res, bytes); else body = Buffer.from(await res.arrayBuffer());
        } else await res.body?.cancel().catch(() => {});
      } catch (e) { err = e; } finally { all.leave(); g.leave(); }
      if (body) return body;
      if (res && (res.status === 401 || res.status === 403)) throw new NeedsKey(`HTTP ${res.status}`);
      const again = attempt < 2 && (err ? !/abort|timeout/i.test(String(err.name + err.message)) || attempt < 1 : res.status === 429 || res.status >= 500);
      if (!again) throw new Error(err ? `${err.name}: ${err.cause?.code || err.message}` : `HTTP ${res.status}`);
      const wait = Number(res?.headers.get('retry-after')) * 1000 || 1500 * 3 ** attempt;
      await sleep(Math.min(wait, 20_000));
    }
  }
  async json(url) {
    const text = (await this.get(url)).toString('utf8').replace(/^\uFEFF/, '');
    try { return JSON.parse(text); } catch { throw new Error(`not JSON: ${short(text, 40)}`); }
  }
}
async function readSome(res, bytes) {
  const parts = []; let n = 0;
  const reader = res.body.getReader();
  while (n < bytes) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; }
  await reader.cancel().catch(() => {});
  return Buffer.concat(parts).subarray(0, bytes);
}

// ---------------------------------------------------------------- 3D Tiles

const join = (base, uri) => {
  const out = new URL(uri, base);
  const q = new URL(base).search;   // a query on the tileset (a layer, a version) is carried to what it names
  if (q && !out.search) out.search = q;
  return out.href;
};
const uriOf = (tile) => { const c = tile.content || tile.contents?.[0]; return c ? c.uri || c.url : undefined; };
const isJson = (u) => /\.json$/i.test(u.split(/[?#]/)[0]);

/** The first contents that are not tilesets, down the first branches that have one (nested tilesets are followed). */
async function* contentsOf(f, url, tileset, seen) {
  const stack = [{ node: tileset.root, base: url }];
  while (stack.length) {
    const { node, base } = stack.pop();
    if (!node) continue;
    let u = uriOf(node);
    if (u && node.implicitTiling) u = u.replace(/\{(level|x|y|z)\}/g, '0');
    const kids = (node.children || []).map((k) => ({ node: k, base }));
    // pushed in reverse, children with a content ahead of the others: the walk is depth first, first such branch first
    stack.push(...[...kids.filter((k) => uriOf(k.node)), ...kids.filter((k) => !uriOf(k.node))].reverse());
    if (!u) continue;
    const abs = join(base, u);
    if (isJson(u)) {
      seen.push(abs);
      let sub; try { sub = await f.json(abs); } catch (e) { if (e instanceof Budget || e instanceof NeedsKey) throw e; continue; }
      if (sub?.root) stack.push({ node: sub.root, base: abs });
    } else yield abs;
  }
}

/** { json, container, note } of a b3dm, i3dm, cmpt, pnts, glb or gltf from its first bytes; json is the glTF JSON, whole or cut. */
function readTile(buf) {
  let kind = buf.toString('latin1', 0, 4), wrap = [];
  let off = 0;
  for (let i = 0; i < 3 && kind === 'cmpt'; i++) { wrap.push('cmpt'); off += 16; kind = buf.toString('latin1', off, off + 4); }
  const label = (k) => [...wrap, k].join(' > ');
  if (kind === 'pnts') {
    const ftj = buf.readUInt32LE(off + 12);
    let keys = ''; try { keys = Object.keys(JSON.parse(buf.toString('utf8', off + 28, off + 28 + ftj))).join(','); } catch { /* cut */ }
    return { container: label('pnts'), note: keys && `feature table: ${keys}` };
  }
  let g = -1;
  if (kind === 'b3dm' || kind === 'i3dm') {
    const head = kind === 'b3dm' ? 28 : 32;
    if (buf.length >= off + head) {
      const at = off + head + buf.readUInt32LE(off + 12) + buf.readUInt32LE(off + 16) + buf.readUInt32LE(off + 20) + buf.readUInt32LE(off + 24);
      if (buf.toString('latin1', at, at + 4) === 'glTF') g = at;
    }
    if (g < 0) g = buf.indexOf('glTF', off + 4, 'latin1');   // the older b3dm headers (20 and 24 bytes)
    if (g < 0) return { container: label(kind), note: kind === 'i3dm' ? 'glTF by uri or past the first bytes' : 'no glTF in the first bytes' };
  } else if (kind === 'glTF') g = off;
  else if (kind === 'vctr' || kind === 'geom') return { container: label(kind) };
  else {
    const text = buf.toString('utf8').replace(/^\uFEFF/, '').trimStart();
    if (text[0] === '{' && /"(asset|scenes|buffers|meshes)"/.test(text)) return { container: 'gltf', ...parseCut(text) };
    return { container: label(`unknown (${short(kind.replace(/[^\x20-\x7e]/g, '?'), 8)})`) };
  }
  const version = buf.readUInt32LE(g + 4);
  const container = label(kind === 'glTF' ? 'glb' : kind) + (version === 1 ? ', glTF 1' : '');
  const len = version === 1 ? buf.readUInt32LE(g + 12) : buf.readUInt32LE(g + 12);
  const start = g + 20;   // glTF 1: magic, version, length, contentLength, contentFormat; glTF 2: 12-byte header + 8-byte chunk header
  const need = start + len;
  return { container, need, ...parseCut(buf.toString('utf8', start, Math.min(need, buf.length)), need > buf.length) };
}
/** The glTF JSON, or, when it is cut short, what a search of the text gives. */
function parseCut(text, cut = false) {
  if (!cut) { try { return { json: JSON.parse(text) }; } catch { /* fall through to the search */ } }
  const pick = (k) => { const m = text.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`)); return m ? JSON.parse(`"${m[1]}"`) : undefined; };
  const a = text.match(/"asset"\s*:\s*\{/);
  const asset = a ? text.slice(a.index, a.index + 2000) : '';
  const pickIn = (k) => { const m = asset.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`)); return m ? JSON.parse(`"${m[1]}"`) : undefined; };
  const ext = text.match(/"extensionsUsed"\s*:\s*\[([^\]]*)\]/);
  return { cut: true, json: { asset: { generator: pickIn('generator') ?? (a ? undefined : pick('generator')), copyright: pickIn('copyright'), version: pickIn('version') }, extensionsUsed: ext ? ext[1].split(',').map((s) => s.trim().replace(/"/g, '')).filter(Boolean) : undefined } };
}

async function detect3dTiles(f, url, ev) {
  const ts = await f.json(url);
  if (!ts || typeof ts !== 'object' || !ts.root) throw new Error('no root in the tileset');
  const asset = ts.asset && typeof ts.asset === 'object' ? ts.asset : {};
  ev.tileset_asset = asset;
  const seen = [];
  let content, tile, glGen;
  let tried = 0;
  try {
    for await (const c of contentsOf(f, url, ts, seen)) {
      if (tried >= 3 || f.n >= MAX_FETCH - 1) break;
      tried++;
      let buf; try { buf = await f.get(c, { bytes: HEAD_BYTES }); } catch (e) { if (e instanceof Budget) break; if (e instanceof NeedsKey) throw e; ev.content_error = `${e.message}`; continue; }
      let t = readTile(buf);
      if (t.cut && !t.json?.asset?.generator && t.need <= MORE_BYTES && f.n < MAX_FETCH) {
        try { t = readTile(await f.get(c, { bytes: t.need + 64 })); } catch { /* keep the cut read */ }
      }
      if (!content || t.json?.asset?.generator) { content = c; tile = t; }
      if (t.json?.asset?.generator) { glGen = String(t.json.asset.generator); break; }
      if (t.container.endsWith('pnts')) break;   // a point tile names nothing; its siblings will not either
    }
  } catch (e) { if (e instanceof NeedsKey && !content) throw e; if (!(e instanceof Budget) && !(e instanceof NeedsKey)) ev.walk_error = e.message; }
  ev.content = content; ev.container = tile?.container; ev.content_note = tile?.note;
  const g = tile?.json;
  if (g) {
    ev.gltf_generator = g.asset?.generator; ev.gltf_copyright = g.asset?.copyright; ev.gltf_extensions = g.extensionsUsed;
    if (!tile.cut) ev.gltf_traits = gltfTraits(g);
  }
  ev.names = seen.concat(content || []);

  const extras = asset.extras && typeof asset.extras === 'object' ? asset.extras : {};
  const tsGen = asset.generator ?? extras.generator ?? asset.generatetool ?? extras.generatetool ?? extras.vricon?.generator;
  const other = Object.fromEntries(Object.entries(asset).filter(([k]) => !['version', 'tilesetVersion', 'gltfUpAxis', 'extras', 'generator', 'generatetool', 'copyright', 'statistics'].includes(k)));
  if (SURE_NAMES.test(ev.names.join(' '))) return { tiler: 'Esri ArcGIS Reality (nFrames SURE)', tiler_version: tsGen ? String(tsGen) : null, tiler_from: 'file names' };
  if (glGen) {
    if (LAST_WRITERS.some((re) => re.test(glGen))) {
      // the tileset may still name the tiler; else the last writer is kept as read, flagged
      if (tsGen && known(tsGen)) return { tiler: nameOf(tsGen), tiler_version: String(tsGen), tiler_from: 'tileset asset generator' };
      if ('ion' in extras) return { tiler: 'Cesium ion', tiler_version: null, tiler_from: 'tileset asset.extras.ion' };
      const n = LAST_WRITER_NAMES.find(([re]) => re.test(glGen));
      return { tiler: n ? n[1] : glGen.slice(0, 80), tiler_version: glGen, tiler_from: 'glTF generator (last writer, not the tiler)' };
    }
    return { tiler: nameOf(glGen), tiler_version: glGen, tiler_from: 'glTF generator' };
  }
  if (tsGen != null && /^(SURE|Reality Engine)\b/.test(String(tsGen))) return { tiler: 'Esri ArcGIS Reality (nFrames SURE)', tiler_version: String(tsGen), tiler_from: 'tileset asset.extras.generator' };
  if (tsGen != null && String(tsGen).trim()) return { tiler: nameOf(tsGen), tiler_version: String(tsGen), tiler_from: 'tileset asset generator' };
  if ('ion' in extras) return { tiler: 'Cesium ion', tiler_version: null, tiler_from: 'tileset asset.extras.ion' };
  if (/Gaussian splat layer$/.test(String(extras.name ?? ''))) return { tiler: 'Esri ArcGIS Reality (nFrames SURE)', tiler_version: null, tiler_from: "tileset asset.extras.name (Esri's layer name, no generator)" };
  const rest = JSON.stringify({ ...other, ...Object.fromEntries(Object.entries(extras).filter(([k]) => k !== 'ion')) });
  if (rest !== '{}' && known(rest)) return { tiler: nameOf(rest), tiler_version: short(rest, 120), tiler_from: 'tileset asset' };
  return {};
}

/** What a viewer could tell a tiler by, kept as evidence: materials, normals, textures, node matrices. */
function gltfTraits(g) {
  const t = [];
  const prims = (Array.isArray(g.meshes) ? g.meshes : Object.values(g.meshes || {})).flatMap((m) => m.primitives || []);
  const mats = Array.isArray(g.materials) ? g.materials : Object.values(g.materials || {});
  if (prims.length) t.push(prims.some((p) => p.attributes && 'NORMAL' in p.attributes) ? 'normals' : 'no normals');
  if (mats.some((m) => m.doubleSided)) t.push('double-sided');
  const imgs = (Array.isArray(g.images) ? g.images : Object.values(g.images || {})).map((i) => i.mimeType || (i.uri && !i.uri.startsWith('data:') ? i.uri.split('.').pop() : '')).filter(Boolean);
  if (imgs.length) t.push(`textures ${[...new Set(imgs.map((m) => m.replace('image/', '')))].join('+')}`);
  const nodes = Array.isArray(g.nodes) ? g.nodes : Object.values(g.nodes || {});
  if (nodes.length) t.push(`${nodes.length} node${nodes.length > 1 ? 's' : ''}${nodes.some((n) => n.matrix) ? ' with a matrix' : ''}`);
  return t.join(', ') || undefined;
}

// ---------------------------------------------------------------- I3S

async function detectI3s(f, url, ev) {
  const m = url.match(/^(.*?\/SceneServer)(?:\/layers\/(\d+))?\/?(?:\?.*)?$/i);
  const service = m ? m[1] : url.replace(/[?#].*$/, '').replace(/\/$/, '');
  const svc = await f.json(`${service}?f=json`);
  if (svc?.error) throw svc.error.code === 499 || svc.error.code === 403 ? new NeedsKey(`ArcGIS error ${svc.error.code}`) : new Error(`ArcGIS error ${svc.error.code}: ${short(svc.error.message, 60)}`);
  const want = m?.[2] != null ? Number(m[2]) : undefined;
  let layer = (svc.layers || []).find((l) => want == null || l.id === want) || svc.layers?.[0];
  if (!layer?.store && f.n < MAX_FETCH) layer = await f.json(`${service}/layers/${want ?? 0}?f=json`);
  if (!layer?.store) throw new Error('no scene layer with a store');
  const s = layer.store;
  const hints = ['ZFactor', 'associatedLayerID', 'featureidMappedFromFS', 'serviceUpdateTimeStamp', 'updateEnabled', 'lastCached', 'requiresRebuild'].filter((k) => k in layer);
  ev.i3s = {
    layerType: layer.layerType, profile: s.profile, store_version: s.version, store_id: s.id, layer_version: layer.version,
    root: s.rootNode, nodes: layer.nodePages ? `node pages of ${layer.nodePages.nodesPerPage}${'rootIndex' in layer.nodePages ? ', rootIndex' : ''}` : s.index?.nodesPerPage ? `node pages of ${s.index.nodesPerPage} (${s.index.boundingVolumeType})` : 'one document per node',
    geometry: /draco/i.test(JSON.stringify(layer.geometryDefinitions || '')) ? 'draco + legacy buffers' : layer.geometryDefinitions ? 'legacy buffers' : s.defaultGeometrySchema ? `schema ${s.defaultGeometrySchema.ordering?.join(',')}` : undefined,
    textures: (s.textureEncoding || []).map((t) => t.replace('image/', '')).join('+') || undefined,
    normalReferenceFrame: s.normalReferenceFrame, hints: hints.length ? hints : undefined,
  };
  // stores before 1.7 keep one document per node: its id and its children's show how the writer names nodes
  if (!layer.nodePages && !s.index && s.rootNode && f.n < MAX_FETCH) {
    try {
      const root = await f.json(`${service}/layers/${layer.id ?? want ?? 0}/${s.rootNode.replace(/^\.\//, '')}?f=json`);
      ev.i3s.node_names = `root "${root.id}", children ${(root.children || []).slice(0, 3).map((c) => `"${c.id}"`).join(' ') || 'none'}; geometry ${root.geometryData?.[0]?.href ?? '-'}`;
    } catch (e) { if (e instanceof NeedsKey) throw e; }
  }
  // the ArcGIS item, when the service names one and the portal shows it without signing in: only program names are kept
  const item = svc.serviceItemId || layer.serviceItemId;
  const portal = /^https:\/\/[^/]*\.arcgis\.com\//.test(url) ? 'https://www.arcgis.com' : null;
  let said;
  if (item && portal && /^[0-9a-f]{32}$/.test(item) && f.n < MAX_FETCH) {
    try {
      const it = await f.json(`${portal}/sharing/rest/content/items/${item}?f=json`);
      if (!it.error) {
        const fields = { tags: (it.tags || []).join(' | '), keywords: (it.typeKeywords || []).join(' | '), title: it.title, summary: it.snippet, description: String(it.description || '').replace(/<[^>]+>/g, ' ') };
        for (const [field, text] of Object.entries(fields)) {
          const hit = text && ITEM_WORDS.find(([re]) => re.test(text));
          if (hit) { said = { tiler: hit[1], word: text.match(hit[0])[0], field }; break; }
        }
        ev.i3s.item = said ? `${said.field} say "${said.word}"` : 'public, names no program';
      } else ev.i3s.item = 'not public';
    } catch (e) { if (e instanceof Budget) { /* enough */ } else ev.i3s.item = 'not read'; }
  }
  const layerSaid = ITEM_WORDS.find(([re]) => re.test(`${layer.name ?? ''} ${layer.alias ?? ''} ${svc.serviceName ?? ''}`.replace(/_/g, ' ')));
  // what the writer itself left in the layer: its name as the layer's version (DJI Terra, Melown's vadstena), or a GUID
  // it always writes. Other layer versions are dataset names and say nothing ("…_OSGB" is the input's format)
  const lv = String(layer.version ?? '');
  if (/^dji terra\b|^vadstena\./i.test(lv)) return { tiler: nameOf(lv), tiler_version: lv, tiler_from: 'I3S layer version field' };
  for (const [key, where] of [[lv.toLowerCase(), 'layer version'], [String(s.id ?? '').toLowerCase(), 'store id']]) {
    const c = I3S_CONSTANTS[key.replace(/[{}]/g, '')];
    if (c) return { tiler: c[0], tiler_version: null, tiler_from: `I3S ${where} GUID (inferred: ${c[1]})` };
  }
  if (said) return { tiler: said.tiler, tiler_version: null, tiler_from: `ArcGIS item ${said.field} (the publisher's words)` };
  if (layerSaid) return { tiler: layerSaid[1], tiler_version: null, tiler_from: 'I3S layer or service name (the publisher\'s words)' };
  if (layer.layerType === '3DObject' && ('ZFactor' in layer || 'associatedLayerID' in layer || 'featureidMappedFromFS' in layer)) {
    return { tiler: 'Esri ArcGIS (scene layer built from features)', tiler_version: `I3S ${s.version}`, tiler_from: 'I3S layer keys (ZFactor, associatedLayerID)' };
  }
  return {};
}

// ---------------------------------------------------------------- point clouds and splats

async function detectPotree(f, url, ev) {
  const j = await f.json(url);
  ev.potree = { version: j.version, encoding: j.encoding, hierarchy: j.hierarchy ? `step ${j.hierarchy.stepSize}, depth ${j.hierarchy.depth}` : j.hierarchyStepSize != null ? `step ${j.hierarchyStepSize}` : undefined, octreeDir: j.octreeDir };
  const named = j.software || j.generator || j.creator;
  if (named) return { tiler: nameOf(named), tiler_version: String(named), tiler_from: 'Potree metadata software' };
  const v = String(j.version ?? '');
  if (/^2/.test(v) && j.hierarchy && j.attributes) return { tiler: 'PotreeConverter', tiler_version: `2.x (metadata.json version ${v}${j.encoding ? `, ${j.encoding} encoding` : ''})`, tiler_from: 'Potree metadata.json version' };
  if (/^1/.test(v) && (j.octreeDir || j.hierarchyStepSize != null)) return { tiler: 'PotreeConverter', tiler_version: `1.x (cloud.js version ${v})`, tiler_from: 'Potree cloud.js version' };
  return {};
}

async function detectEpt(f, url, ev) {
  const j = await f.json(url);
  ev.ept = { version: j.version, dataType: j.dataType, hierarchyType: j.hierarchyType, software: j.software };
  let build;
  if (!j.software) { try { build = await f.json(new URL('ept-build.json', url).href); } catch (e) { if (e instanceof NeedsKey) throw e; ev.ept.build = 'no ept-build.json'; } }
  if (build) ev.ept.build = { software: build.software, version: build.version };
  const sw = j.software || build?.software;
  if (!sw) return {};
  const ver = j.software ? (j.softwareVersion ?? j.pdalVersion ?? null) : build.version;
  return { tiler: nameOf(sw), tiler_version: [sw, ver].filter(Boolean).join(' '), tiler_from: j.software ? 'EPT ept.json software' : 'EPT ept-build.json software' };
}

async function detectCopc(f, url, ev) {
  const b = await f.get(url, { bytes: 1024 });
  if (b.toString('latin1', 0, 4) !== 'LASF') throw new Error('not a LAS file');
  const str = (o, n) => b.toString('latin1', o, o + n).replace(/\0.*$/s, '').trim();
  const headerSize = b.readUInt16LE(94);
  ev.las = {
    version: `${b[24]}.${b[25]}`, system_identifier: str(26, 32), generating_software: str(58, 32),
    created: `${b.readUInt16LE(92)}, day ${b.readUInt16LE(90)}`, point_format: b[104] & 0x3f,
    first_vlr: b.length > headerSize + 54 ? `${str(headerSize + 2, 16)} ${b.readUInt16LE(headerSize + 18)}` : undefined,
  };
  const sw = ev.las.generating_software, sys = ev.las.system_identifier;
  if (sw) return { tiler: nameOf(sw), tiler_version: sw + (sys ? ` (system identifier: ${sys})` : ''), tiler_from: /laszip dll/i.test(sw) ? 'LAS header generating software (a library: the program that called it is not named)' : 'LAS header generating software' };
  if (sys && known(sys)) return { tiler: nameOf(sys), tiler_version: sys, tiler_from: 'LAS header system identifier' };
  return {};
}

async function detectSog(f, url, ev) {
  let j = await f.json(url);
  if (!j.asset?.generator && Array.isArray(j.filenames) && j.filenames[0]) { ev.sog = { index: 'lod-meta.json names no generator' }; j = await f.json(new URL(j.filenames[0], url).href); }
  ev.sog = { ...ev.sog, version: j.version, generator: j.asset?.generator };
  const gen = j.asset?.generator;
  return gen ? { tiler: nameOf(gen), tiler_version: String(gen), tiler_from: 'SOG meta.json asset.generator' } : {};
}

// An XGRIDS LCC2 manifest (`*.lcc2`), or the one inside a scene zipped whole (read in place: remote-zip.js). XGRIDS'
// exporter names itself in `name` ("XGrids Lcc2 Splats") and its version in `description` ("…, GT 0.1.0.5").
async function detectLcc2(f, url, ev) {
  let j;
  if (/\.zip$/i.test(new URL(url).pathname)) {
    const zfs = await remoteZipFileSystem(url);
    const name = zfs.names.filter((n) => /\.lcc2$/i.test(n)).sort((a, b) => a.split('/').length - b.split('/').length)[0];
    if (!name) throw new Error('no *.lcc2 manifest in the zip');
    j = JSON.parse((await zfs.getFullDecompressed(name)).toString('utf8')); f.n += 3;
    ev.lcc2 = { zip: `manifest ${name.split('/').pop()}` };
  } else j = await f.json(url);
  ev.lcc2 = { ...ev.lcc2, name: j.name, description: j.description, version: j.version };
  const v = /\b(?:GT|version)\s+([\d.]+)/i.exec(j.description ?? '')?.[0] ?? null;
  return /xgrids/i.test(`${j.name} ${j.description}`) ? { tiler: 'XGRIDS LCC2 exporter', tiler_version: v, tiler_from: 'LCC2 manifest name and description' } : {};
}

// ---------------------------------------------------------------- one entry

const guessFormat = (url) => {
  const p = url.split(/[?#]/)[0].toLowerCase();
  if (/\/sceneserver(\/layers\/\d+)?\/?$/.test(p)) return 'i3s';
  if (p.endsWith('.copc.laz') || p.endsWith('.laz') || p.endsWith('.las')) return 'copc';
  if (p.endsWith('/ept.json')) return 'ept';
  if (p.endsWith('/cloud.js') || p.endsWith('/metadata.json')) return 'potree';
  if (p.endsWith('/lod-meta.json') || p.endsWith('/meta.json')) return 'sog';
  if (p.endsWith('.lcc2')) return 'lcc2';
  return '3dtiles';
};
const DETECT = { '3dtiles': detect3dTiles, i3s: detectI3s, potree: detectPotree, ept: detectEpt, copc: detectCopc, sog: detectSog, lcc2: detectLcc2 };

/** Evidence as one short line: what was read, enough to check the answer by hand. */
function evidenceLine(format, ev, error) {
  const p = [];
  if (error) p.push(error);
  if (ev.tileset_asset) p.push(`tileset asset ${short(JSON.stringify(ev.tileset_asset), 110)}`);
  if (ev.container) p.push(ev.container);
  if (ev.gltf_generator) p.push(`glTF generator "${short(ev.gltf_generator, 90)}"`);
  if (ev.gltf_extensions?.length) p.push(ev.gltf_extensions.join('+'));
  if (ev.gltf_traits) p.push(ev.gltf_traits);
  if (ev.content_note) p.push(ev.content_note);
  if (ev.content_error && !ev.container) p.push(`content: ${ev.content_error}`);
  if (ev.names?.length) { const last = ev.names[ev.names.length - 1]; try { p.push(`…/${new URL(last).pathname.split('/').slice(-3).join('/')}`); } catch { /* ignore */ } }
  for (const k of ['i3s', 'potree', 'ept', 'las', 'sog', 'lcc2']) {
    if (ev[k]) p.push(Object.entries(ev[k]).filter(([, v]) => v != null && v !== '').map(([key, v]) => `${key} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('; '));
  }
  return short(p.join(' · '), 420);
}

export async function identify(url, format) {
  const fmt = DETECT[format] ? format : guessFormat(url);
  const f = new Fetcher();
  const ev = {};
  let found = {}, error = null, state = 'ok';
  try { found = await DETECT[fmt](f, url, ev); } catch (e) {
    state = e instanceof NeedsKey ? 'skipped' : 'failed';
    error = e instanceof NeedsKey ? `skipped: the host asks for a key or a referer (${e.message})` : `not read: ${short(e.message, 90)}`;
  }
  return {
    tiler: found.tiler ?? null, tiler_version: found.tiler_version ?? null, tiler_from: found.tiler_from ?? null,
    evidence: evidenceLine(fmt, ev, error), checked: TODAY, format: fmt, state, requests: f.n,
  };
}

// ---------------------------------------------------------------- sets, cache, output

const cacheFile = (url) => path.join(CACHE, `${crypto.createHash('sha1').update(url).digest('hex')}.json`);
const publicRecord = ({ tiler, tiler_version, tiler_from, evidence, checked }) => ({ tiler, tiler_version, tiler_from, evidence, checked });

async function readSets(files) {
  const jobs = new Map();   // url -> { url, format, sets: [], skip? }
  for (const file of files) {
    const m = JSON.parse(await fs.readFile(file, 'utf8'));
    const set = path.basename(file, '.json');
    for (const e of m.entries ?? []) {
      if (!e.url || !/^https?:\/\//.test(e.url)) continue;
      const job = jobs.get(e.url) ?? { url: e.url, format: e.format || '3dtiles', sets: [] };
      job.sets.push(set);
      if (m.requiresEnv || e.requiresEnv) job.skip = `skipped: the set needs a key (${m.requiresEnv || e.requiresEnv})`;
      jobs.set(e.url, job);
    }
  }
  return jobs;
}
const setFiles = async () => (await fs.readdir(SETS_DIR)).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(SETS_DIR, f));

async function run(files, { out, refresh, retryFailed }) {
  mkdirSync(CACHE, { recursive: true });
  const jobs = [...(await readSets(files)).values()];
  const results = new Map();
  let next = 0, done = 0, fetched = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: 16 }, async () => {   // entries in flight; the gates above hold requests to 8
    while (next < jobs.length) {
      const job = jobs[next++];
      const file = cacheFile(job.url);
      let rec;
      if (job.skip) rec = { tiler: null, tiler_version: null, tiler_from: null, evidence: job.skip, checked: TODAY, format: job.format, state: 'skipped', requests: 0 };
      else {
        if (!refresh && existsSync(file)) { try { rec = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* read again */ } }
        if (rec && retryFailed && rec.state === 'failed') rec = undefined;
        if (!rec) {
          const host = new URL(job.url).host;
          if ((hostFails.get(host) ?? 0) >= HOST_GIVE_UP) rec = { tiler: null, tiler_version: null, tiler_from: null, evidence: `not read: ${host} did not answer the ${HOST_GIVE_UP} entries before this one`, checked: TODAY, format: job.format, state: 'failed', requests: 0, gaveUp: true };
          else {
            rec = await identify(job.url, job.format);
            fetched++;
            hostFails.set(host, rec.state === 'failed' && /fetch failed|Timeout|Abort|ENOTFOUND|ECONN|HTTP 5/i.test(rec.evidence) ? (hostFails.get(host) ?? 0) + 1 : 0);
          }
          if (!rec.gaveUp) await fs.writeFile(file, JSON.stringify({ url: job.url, ...rec }));
        }
      }
      results.set(job.url, rec);
      if (++done % 200 === 0) console.error(`  ${done}/${jobs.length}  (${fetched} asked, ${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }));
  const sorted = Object.fromEntries(jobs.map((j) => [j.url, publicRecord(results.get(j.url))]));
  if (out) {
    // one record per line, so a rerun gives a diff that can be read
    const lines = Object.entries(sorted).map(([u, r]) => `${JSON.stringify(u)}: ${JSON.stringify(r)}`);
    await fs.writeFile(out, `{\n${lines.join(',\n')}\n}\n`);
    console.error(`${lines.length} records -> ${path.relative(REPO, out)}`);
  }
  const named = [...results.values()].filter((r) => r.tiler).length, failed = [...results.values()].filter((r) => r.state === 'failed').length, skipped = [...results.values()].filter((r) => r.state === 'skipped').length;
  console.error(`${jobs.length} entries: ${named} named, ${jobs.length - named - failed - skipped} read but not named, ${failed} not read, ${skipped} skipped`);
  return sorted;
}

// ---------------------------------------------------------------- README tables

const UNNAMED = 'not named by the files', UNREAD = 'not read (host down, gone or behind a key)';
const rowName = (r) => (!r ? UNREAD : r.tiler ? (/last writer/.test(r.tiler_from || '') ? `${r.tiler} (last writer, not the tiler)` : r.tiler) : /^(not read|skipped)/.test(r.evidence || '') ? UNREAD : UNNAMED);

async function summary(out) {
  const records = JSON.parse(await fs.readFile(out, 'utf8'));
  const files = await setFiles();
  const byFormat = new Map(), bySet = [], formats = new Set();
  const seen = new Set();
  for (const file of files) {
    const m = JSON.parse(await fs.readFile(file, 'utf8'));
    const counts = new Map();
    for (const e of m.entries ?? []) {
      if (!e.url) continue;
      const name = rowName(records[e.url]);
      counts.set(name, (counts.get(name) ?? 0) + 1);
      if (seen.has(e.url)) continue;   // an entry listed in two sets counts once in the format table
      seen.add(e.url);
      const fmt = e.format || '3dtiles';
      formats.add(fmt);
      if (!byFormat.has(name)) byFormat.set(name, {});
      byFormat.get(name)[fmt] = (byFormat.get(name)[fmt] ?? 0) + 1;
    }
    bySet.push({ set: path.basename(file, '.json'), n: (m.entries ?? []).length, counts });
  }
  const last = (n) => (n === UNNAMED ? 1 : n === UNREAD ? 2 : 0);
  const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const cols = ['3dtiles', 'i3s', 'potree', 'ept', 'copc', 'sog', 'lcc2'].filter((c) => formats.has(c));
  const rows = [...byFormat.entries()].sort((a, b) => last(a[0]) - last(b[0]) || total(b[1]) - total(a[1]) || a[0].localeCompare(b[0]));
  const lines = [];
  lines.push(`Checked ${Object.values(records)[0]?.checked ?? TODAY}: ${seen.size} different addresses in ${files.length} sets.`, '');
  lines.push(`| Program | ${cols.join(' | ')} | all |`, `|---|${cols.map(() => '--:').join('|')}|--:|`);
  const big = rows.filter(([n, c]) => total(c) >= 3 || last(n)), small = rows.filter(([n, c]) => total(c) < 3 && !last(n));
  const others = {};
  for (const [, c] of small) for (const [k, v] of Object.entries(c)) others[k] = (others[k] ?? 0) + v;
  const row = ([name, c]) => `| ${name} | ${cols.map((k) => c[k] ?? '').join(' | ')} | ${total(c)} |`;
  lines.push(...big.filter(([n]) => !last(n)).map(row));
  if (small.length) lines.push(row([`Others, 1 or 2 entries each: ${small.map(([n]) => n).join(', ')}`, others]));
  lines.push(...big.filter(([n]) => last(n)).map(row));
  lines.push(`| **all** | ${cols.map((k) => rows.reduce((a, [, c]) => a + (c[k] ?? 0), 0)).join(' | ')} | ${seen.size} |`, '');
  lines.push('| Set | entries | programs |', '|---|--:|---|');
  for (const s of bySet) {
    const sorted = [...s.counts.entries()].sort((a, b) => last(a[0]) - last(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0]));
    const namedRows = sorted.filter(([n]) => !last(n)), rest = sorted.filter(([n]) => last(n));
    const shown = namedRows.slice(0, 8), more = namedRows.slice(8);
    const parts = [...shown.map(([n, c]) => `${n} ${c}`), ...(more.length ? [`${more.length} other programs ${more.reduce((a, [, c]) => a + c, 0)}`] : []), ...rest.map(([n, c]) => `${n} ${c}`)];
    lines.push(`| \`${s.set}\` | ${s.n} | ${parts.join(', ')} |`);
  }
  const text = await fs.readFile(README, 'utf8');
  const a = '<!-- tables:start -->', b = '<!-- tables:end -->';
  if (!text.includes(a) || !text.includes(b)) throw new Error(`README.md has no ${a} … ${b} block`);
  await fs.writeFile(README, `${text.slice(0, text.indexOf(a) + a.length)}\n${lines.join('\n')}\n${text.slice(text.indexOf(b))}`);
  console.error(`tables rewritten in ${path.relative(REPO, README)}`);
}

// ---------------------------------------------------------------- command line

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const flag = (n) => argv.includes(`--${n}`);
  const values = (n) => argv.flatMap((a, i) => (a === `--${n}` ? [argv[i + 1]] : a.startsWith(`--${n}=`) ? [a.slice(n.length + 3)] : [])).filter(Boolean);
  const sets = values('set');
  const out = values('out')[0] ? path.resolve(values('out')[0]) : flag('all') || flag('summary') ? DEFAULT_OUT : undefined;
  const url = argv.find((a) => /^https?:\/\//.test(a));
  if (flag('summary') && !flag('all') && !sets.length) await summary(out);
  else if (flag('all') || sets.length) {
    const files = flag('all') ? await setFiles() : sets.map((s) => (existsSync(s) ? path.resolve(s) : path.join(SETS_DIR, s.endsWith('.json') ? s : `${s}.json`)));
    const res = await run(files, { out, refresh: flag('refresh'), retryFailed: flag('retry-failed') });
    if (!out) console.log(JSON.stringify(res, null, 1));
    if (flag('summary')) await summary(out);
  } else if (url) console.log(JSON.stringify({ url, ...(await identify(url, values('format')[0])) }, null, 1));
  else { console.error('usage: tiler-detect.mjs <url> [--format=…] | --set <set.json> [--out <file>] | --all [--refresh] [--retry-failed] [--summary]'); process.exit(1); }
}
