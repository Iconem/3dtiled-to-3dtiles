/**
 * stream-live.js — unified `/stream` dispatcher for TRUE online range-streaming. The ONE HTTP surface
 * for every format's range adapter (2026-07-02: the old direct /copc, /potree, /sog, /lcc, /rad, /i3s
 * endpoints were removed — they were a strict subset of what this already does).
 *
 * One front-door over the per-format range adapters (the format-specific range logic is irreducible —
 * a COPC LAZ chunk, a Potree octree-node byte range, etc. — but the entry point is unified):
 *
 *   GET /stream/tileset.json?url=<SRC>&format=<fmt>[&cache=none|hierarchy][&prefetch=N][&tiling=…][&ge=density]
 *   GET /stream/tile/<key>.glb?url=<SRC>&format=<fmt>       → one range-built tile from that adapter
 *   GET /stream/subtrees/<key>.subtree?url=<SRC>&format=<fmt>  → implicit-tiling subtree (octree fmts)
 *   GET /stream/threemx/node/<path>.json?url=<SRC>          → 3MX lazy-fragment continuation (one .3mxb)
 *   GET /stream/osgb/node/<path>.json?url=<SRC>             → OSGB lazy-fragment continuation (one .osgb)
 *   GET /stream/rad/subtree/<chunkIndex>.json?url=<SRC>     → RAD cache=none depth-cut continuation
 *   GET /stream/potree/node/<name>.json?url=<SRC>           → one hierarchy chunk of a curved Potree tree
 *   GET /stream/tileset.json?format=nexus&url=<….nxs|nxz>   → Nexus: the whole tree from the file's tables (nexus-live.js)
 *
 * I3S has no persisted spatial index to make a lazy/partial hierarchy read meaningful (see its
 * file-header comments), so it always fully materializes its explicit tree regardless of `cache=` —
 * matching the Potree 1.x `tiling=explicit` simplification. (2026-07-02: this removed its
 * `/stream/i3s/node,tile/…` lazy-fragment continuation routes.) RAD USED to be in the same boat and
 * had its own `/stream/rad/subtree/…` route removed the same day — reinstated once a cheaper per-chunk
 * topology read (see rad-live.js) made a depth-bounded lazy scan worth it again for cache=none. 3MX is
 * a genuine DAG with no persisted spatial index at all, so it keeps its own lazy continuation (above)
 * regardless of cache mode — the same shape RAD/I3S used to share, just for a format where "scan
 * everything eagerly" isn't cheap even once.
 *
 * threemx and geosplats (2026-07-02) moved here from their own standalone /threemx, /geosplats
 * endpoints — same ADAPTERS-registry pattern as every other format, so they now get cache=/prefetch=/
 * /tiles too. geosplats keeps a few of its own tuning query params (lod/frame/euler/scale/yaw/alt),
 * threaded through like tiling/centroids below.
 *
 * vs `/convert` (preprocess + cache: converts the whole dataset once, then serves static — works for
 * EVERY format, not just the ones with a range adapter); for formats without one, `/stream` returns
 * 501 pointing you at `/convert`.
 *
 * The tileset's relative content URIs (`tile/<key>.glb?url=…`) get `&format=<fmt>` appended so the
 * follow-up `/stream/tile/...` requests carry the format and dispatch to the same adapter.
 *
 * `&ge=density` (opt-in; i3s, lcc, lcc2, and a vpc without an overview; geosplats by default, `&ge=box` to opt out) derives each tile's geometric error
 * from the spacing of what the tile draws, the format's box rule kept as a ceiling (core/geometric-error.js). I3S
 * first uses the layer's own lodThreshold. It changes tileset JSON only, never a tile's bytes, so it is carried to
 * child TILESET URLs (a VPC's cells and nested VPCs) and not to tile URLs. Other formats ignore it; for Nexus `ge` is
 * a number, its own error factor.
 */
import { pathOfKey } from './path-key.js';
import { copcTileset, copcTile, copcSubtree, copcTileRe, copcDrain } from './copc-live.js';
import { eptTileset, eptTile, eptSubtree, eptTileRe, eptDrain, eptPage } from './ept-live.js';
import { potreeTileset, potreeTile, potreeSubtree, potreeTileRe, potreeDrain, potreeFragment } from './potree-live.js';
import { sogTileset, sogTile, sogTileRe } from './sog-live.js';
import { lccTileset, lccTile, lccTileRe } from './lcc-live.js';
import { lcc2Tileset, lcc2Tile, lcc2TileRe } from './lcc2-live.js';
import { radTileset, radTile, radTileRe, radSubtree } from './rad-live.js';
import { i3sTileset, i3sTile, i3sTileRe, i3sFragment } from './i3s-live.js';
import { threemxTileset, threemxTile, threemxTileRe, threemxNode } from './threemx-live.js';
import { osgbTileset, osgbTile, osgbTileRe, osgbNode } from './osgb-live.js';
import { geosplatsTileset, geosplatsTile, geosplatsTileRe } from './geosplats-live.js';
import { nexusTileset, nexusTile, nexusTileRe } from './nexus-live.js';
import { handleSelfContained } from './3dtiles-self-contained.js';
import { outputQuery, shapeTile } from './tile-output.js';
import { detectFormatByName, applyPlacement, applyVerticalOffset, stampGeoreference, placementParam, attributesSpec, geRuleParam } from '../core/index.js';
import { localSourceUrl } from '../core/source-fetch.js';
import { nameParam, tilesetOwnName, sourceName, formatName, firstName, stampName, NAME_SLOT, fillNameSlot, withoutNameParam } from './tileset-name.js';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
const gzipAsync = promisify(gzip);

// Tiles, subtrees and the tilesets kept below may be cached by the client (and a proxy) for an hour: a tile asked for
// again after the client evicted it is then not fetched, decoded and encoded once more. A source rewritten in place
// shows its old tiles for up to that long.
const MAX_AGE = 3600;
const CACHED = { 'Cache-Control': `public, max-age=${MAX_AGE}` };

// Finished tileset JSON (and its gzip), per request query, for an hour. Only for trees that do not grow as a lazy
// hierarchy loads: the formats whose tree is built from an index read whole, and COPC or Potree with cache=hierarchy
// (drained before the answer). Rebuilding these walked every node per request (I3S with ECEF trigonometry per node,
// SOG's stray scan twice, RAD's topology scan of about 700 range reads), then stringified a tree of up to 25k nodes.
const WHOLE_TREES = new Set(['i3s', 'nexus', 'lcc', 'lcc2', 'sog', 'rad', 'osgb', 'threemx', 'geosplats']);
const keepsTileset = (fmt, sp) => WHOLE_TREES.has(fmt) || ((fmt === 'copc' || fmt === 'potree' || fmt === 'ept') && sp.get('cache') === 'hierarchy');
// `&name=` is not part of the key: it changes two strings of the answer and nothing of the tree. The text is kept
// with a stand-in where the name goes (NAME_SLOT) and each request fills in its own (the source's name by default),
// so a dataset opened with and without a name, or under two names, is still built and kept once.
const tilesetJson = new Map();   // query without name → { text, name, gz: Map name → Promise, at }; insertion order = age
const TILESET_JSON_BYTES = 128 * 1024 * 1024;
let tilesetJsonBytes = 0;
const tilesetJsonKey = (sp) => withoutNameParam(sp).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('&');
function keepTilesetJson(key, text, name) {
  const old = tilesetJson.get(key);
  if (old) { tilesetJson.delete(key); tilesetJsonBytes -= old.text.length; }
  const entry = { text, name, gz: new Map(), at: Date.now() };
  tilesetJson.set(key, entry); tilesetJsonBytes += text.length;
  for (const [k, e] of tilesetJson) {
    if (tilesetJsonBytes <= TILESET_JSON_BYTES || k === key) break;
    tilesetJson.delete(k); tilesetJsonBytes -= e.text.length;
  }
  return entry;
}
function keptTilesetJson(key) {
  const e = tilesetJson.get(key);
  if (e && Date.now() - e.at > MAX_AGE * 1000) { tilesetJson.delete(key); tilesetJsonBytes -= e.text.length; return null; }
  return e ?? null;
}
const GZ_NAMES = 8;              // gzipped answers kept per tileset, one per name it was asked under
async function sendTilesetJson(req, res, entry, cacheable, asked = null) {
  const name = asked ?? entry.name;
  const base = { 'Content-Type': 'application/json', ...CORS, ...(cacheable ? CACHED : {}), Vary: 'Accept-Encoding' };
  if (entry.text.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    let gz = entry.gz.get(name);
    if (!gz) {
      if (entry.gz.size >= GZ_NAMES) entry.gz.delete(entry.gz.keys().next().value);
      entry.gz.set(name, gz = gzipAsync(fillNameSlot(entry.text, name), { level: 6 }));
    }
    const z = await gz;
    res.writeHead(200, { ...base, 'Content-Encoding': 'gzip', 'Content-Length': z.length });
    res.end(z);
    return;
  }
  res.writeHead(200, base);
  res.end(fillNameSlot(entry.text, name));
}


// Package formats are already 3D Tiles inside a single file — they don't "convert" geometry, they
// stream a tileset out of a .3tz/.3dtiles container. /stream delegates them to the self-contained
// handler (range-reads for .3tz, SQLite pages by range for .3dtiles). Accept explicit format= aliases or the extension.
const PACKAGE_FORMATS = new Set(['3tz', '3dtiles-pkg', '3dtiles', 'package', 'pkg']);
const isPackageUrl = (url) => /\.(3tz|3dtiles)(\?|$)/i.test(url);

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
const COORD_RE = /^\d+-\d+-\d+-\d+$/;

// format → range adapter. Add an entry here as each format gains a streaming adapter.
// Streamable iff the source lets us build the tileset WITHOUT a full geometry convert: COPC/Potree
// (octree boxes), SOG (lod-meta tree), LCC (grid cell boxes from index.bin), LCC2 (the manifest's tree
// of node boxes; its chunks are bundled SOGs, decoded by SOG's code). RAD has no persisted
// per-tile bounds, but a cheap centers-only pass yields them without the full SPZ encode — so it
// streams too (decode each chunk's center column for the tree, full-encode tiles on demand).
// COPC/Potree are octrees → support &tiling=implicit|explicit (default implicit) + on-the-fly subtrees.
const ADAPTERS = {
  copc:      { tileset: copcTileset,      tile: copcTile,      subtree: copcSubtree, tileRe: copcTileRe,      octree: true, drain: copcDrain },
  // EPT (Entwine Point Tile): ept.json + per-node hierarchy pages and data files, the COPC octree keys (ept-live.js)
  ept:       { tileset: eptTileset,       tile: eptTile,       subtree: eptSubtree, tileRe: eptTileRe,        octree: true, drain: eptDrain },
  potree:    { tileset: potreeTileset,    tile: potreeTile,    subtree: potreeSubtree, tileRe: potreeTileRe, octree: true, drain: potreeDrain },
  sog:       { tileset: sogTileset,       tile: sogTile,       tileRe: sogTileRe },
  lcc:       { tileset: lccTileset,       tile: lccTile,       tileRe: lccTileRe },
  lcc2:      { tileset: lcc2Tileset,      tile: lcc2Tile,      tileRe: lcc2TileRe },
  rad:       { tileset: radTileset,       tile: radTile,       tileRe: radTileRe },
  i3s:       { tileset: i3sTileset,       tile: i3sTile,       tileRe: i3sTileRe },
  threemx:   { tileset: threemxTileset,   tile: threemxTile,   tileRe: threemxTileRe },
  osgb:      { tileset: osgbTileset,      tile: osgbTile,      tileRe: osgbTileRe },
  geosplats: { tileset: geosplatsTileset, tile: geosplatsTile, tileRe: geosplatsTileRe },
  // Nexus (.nxs/.nxz): one file made for range requests; the tileset is built from its tables (nexus-live.js)
  nexus:     { tileset: nexusTileset,     tile: nexusTile,     tileRe: nexusTileRe },
};
// `vpc` streams too, without an adapter: a mosaic of COPC streams, built by /aggregate (see handleStream).
export const streamableFormats = [...Object.keys(ADAPTERS), 'vpc'];

// cache=refine: open lazily with nothing prefetched, then drain the whole hierarchy in the background
// as soon as a client asks for a tile below the root, i.e. once it refines into the dataset. What a
// mosaic's `&cache=hierarchy` asks of its children: only the datasets someone zooms into pay for a
// drain, and nobody waits on it (cache=hierarchy blocks the root answer for the whole drain).
// Source URL → its adapter's drain, until the first refining tile request starts it.
const drainOnRefine = new Map();
// depth of a tile token: "level-x-y-z" (implicit, COPC keys) or a Potree 1.x name ("r", "r04", …)
const tokenLevel = (tok) => (/^r[0-7]*$/.test(tok) ? tok.length - 1 : Number(tok.split('-')[0]) || 0);

/** `attributes=` as it is carried to the tiles: `all`, or the PDAL dimension names asked for (any case) as the table spells them; '' when nothing valid was asked. */
const attributesParam = (v) => attributesSpec(v);

// Append &format=<fmt> to every relative content/subtree URI (so the follow-up /stream/{tile,subtrees}
// requests carry the format and dispatch to the same adapter), while the tileset is serialized: an adapter may
// hand back a tree it keeps (the curved COPC tree is shared by every client), so it is never written to. Tagging
// it in place appended the suffix once more at each request, and the first client's &colors= won for the next.
// Handles both the explicit nested-tree uris and the implicit `{level}-{x}-{y}-{z}` templates.
// An adapter that writes absolute /stream/… URIs itself (3MX, OSGB: their fragments are served at other paths) gets only
// the output options (outputQuery): it writes its own &format=.
const taggedJson = (ts, suffix, out = '') => JSON.stringify(ts, (k, v) =>
  (k === 'uri' && typeof v === 'string' ? (v.startsWith('tile/') || v.startsWith('subtrees/') || v.startsWith('i3s/node/') || v.startsWith('potree/node/') || v.startsWith('ept/page/') ? v + suffix : out && v.startsWith('/stream/') ? v + out : v) : v));

// 3MX is an arbitrary DAG with no persisted spatial index (unlike RAD/I3S, which dropped this same kind
// of route once eager-scanning turned out to be cheap) — discovering its tree at all means fetching
// every .3mxb, so it genuinely needs a lazy per-node continuation. Namespaced under /stream/threemx/…
// since the shape (one child .3mxb → one fragment) doesn't fit the generic tile/subtree routes below.
async function handleThreemxNode(u, res) {
  const n = u.pathname.match(/^\/stream\/threemx\/node\/(.+)\.json$/);
  if (!n) return false;
  const url = u.searchParams.get('url');
  if (!url) { res.writeHead(400, CORS); res.end('missing ?url=<source url>'); return true; }
  // &ge and &bb: the error and the box of the tile that points here, which the fragment's root repeats (threemx-live.js)
  const ge = u.searchParams.has('ge') ? Number(u.searchParams.get('ge')) : undefined;
  const bb = u.searchParams.has('bb') ? u.searchParams.get('bb').split(',').map(Number) : undefined;
  const frag = await threemxNode(url, pathOfKey(n[1]), { ge, bb });
  if (!frag) { res.writeHead(404, CORS); res.end('no such node'); return true; }
  // threemx-live.js bakes absolute /stream/tile/…&format=threemx URIs itself (a relative "tile/…" here
  // would resolve against THIS fragment's own path, not /stream/): only the output options are carried on.
  res.writeHead(200, { 'Content-Type': 'application/json', ...CORS });
  res.end(taggedJson(frag, '', outputQuery(u.searchParams)));
  return true;
}

// OSGB spreads its hierarchy over its files as 3MX does (each .osgb names the file that refines it), so it has the
// same lazy continuation: one finer .osgb → one fragment. &ge and &bs carry the error and the bounding sphere of the
// tile that points here, which the fragment's root repeats (osgb-live.js).
async function handleOsgbNode(u, res) {
  const n = u.pathname.match(/^\/stream\/osgb\/node\/(.+)\.json$/);
  if (!n) return false;
  const url = u.searchParams.get('url');
  if (!url) { res.writeHead(400, CORS); res.end('missing ?url=<source url>'); return true; }
  const ge = u.searchParams.has('ge') ? Number(u.searchParams.get('ge')) : undefined;
  const bs = u.searchParams.has('bs') ? u.searchParams.get('bs').split(',').map(Number) : undefined;
  const frag = await osgbNode(url, pathOfKey(n[1]), { ge, bs, from: u.searchParams.get('from') || undefined });
  if (!frag) { res.writeHead(404, CORS); res.end('no such node'); return true; }
  res.writeHead(200, { 'Content-Type': 'application/json', ...CORS });
  res.end(taggedJson(frag, '', outputQuery(u.searchParams)));
  return true;
}

// I3S's continuation: the next levels under one node of a layer too large for one tree (i3s-live.js). &pe is the error the
// node has in the tileset above, which the fragment's root repeats. Its URIs are relative to this path (../../tile/…,
// <key>.json for the next fragments) and get &format=i3s and the output options here, as the root's do in taggedJson.
async function handleI3sNode(u, res) {
  const n = u.pathname.match(/^\/stream\/i3s\/node\/([\w-]+)\.json$/);
  if (!n) return false;
  const url = u.searchParams.get('url');
  if (!url) { res.writeHead(400, CORS); res.end('missing ?url=<source url>'); return true; }
  const pe = u.searchParams.has('pe') ? Number(u.searchParams.get('pe')) : undefined;
  const frag = await i3sFragment(url, n[1], { geRule: geRuleParam(u.searchParams.get('ge')), parentError: pe });
  if (!frag) { res.writeHead(404, CORS); res.end('no such node'); return true; }
  const suffix = '&format=i3s' + outputQuery(u.searchParams);
  res.writeHead(200, { 'Content-Type': 'application/json', ...CORS, ...CACHED });
  res.end(JSON.stringify(frag, (k, v) => (k === 'uri' && typeof v === 'string' ? v + suffix : v)));
  return true;
}

// RAD's cache=none continuation (see rad-live.js's file header + scanBoundedTopology comment) — a
// depth-cut external-tileset reference, same idea as threemx's node continuation above but for a
// format that DOES have real per-chunk bounds/topology once you bother reading them, just too many
// chunks to read them all up front for a fast first response.
async function handleRadSubtree(u, res) {
  const n = u.pathname.match(/^\/stream\/rad\/subtree\/(\d+)\.json$/);
  if (!n) return false;
  const url = u.searchParams.get('url');
  if (!url) { res.writeHead(400, CORS); res.end('missing ?url=<source url>'); return true; }
  const centroids = u.searchParams.get('centroids') === '1' || u.searchParams.get('centroids') === 'true';
  // &d and &pe: the depth of the fragment's root in the whole tree and the error it has in the fragment above (rad-live.js)
  const d = u.searchParams.has('d') ? Number(u.searchParams.get('d')) : undefined;
  const pe = u.searchParams.has('pe') ? Number(u.searchParams.get('pe')) : undefined;
  const ts = await radSubtree(url, n[1], { centroids, sh: u.searchParams.get('sh') || undefined, depth: d, parentError: pe });
  res.writeHead(200, { 'Content-Type': 'application/json', ...CORS });
  res.end(JSON.stringify(ts));
  return true;
}

// Potree's curved tree, one hierarchy chunk at a time (potree-live.js's potreeFragment). Its URIs are relative to this
// path (../../tile/…, <name>.json for the chunks below) and carry this request's own query on: &format=potree, &crs=,
// &placement=, &colors=, &attributes= and the output options, as the root tileset's tagged URIs did.
async function handlePotreeNode(u, res) {
  const n = u.pathname.match(/^\/stream\/potree\/node\/(r[0-7]+)\.json$/);
  if (!n) return false;
  const url = u.searchParams.get('url');
  if (!url) { res.writeHead(400, CORS); res.end('missing ?url=<source url>'); return true; }
  const frag = await potreeFragment(url, n[1], { crs: u.searchParams.get('crs') || undefined, placement: placementParam(u.searchParams.get('placement'), u.searchParams.get('curved')) });
  if (!frag) { res.writeHead(404, CORS); res.end('no such chunk (or the placement is not curved)'); return true; }
  const suffix = [...u.searchParams].filter(([k]) => k !== 'url').map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('');
  res.writeHead(200, { 'Content-Type': 'application/json', ...CORS, ...CACHED });
  res.end(JSON.stringify(frag, (k, v) => (k === 'uri' && typeof v === 'string' ? v + suffix : v)));
  return true;
}

// EPT's continuation: the tileset of one hierarchy page, for an explicit (curved) EPT tree (ept-live.js). Its URIs are
// relative to this path (../../tile/…, <key>.json for the next pages) and get the point options the tileset's had.
async function handleEptPage(u, res) {
  const n = u.pathname.match(/^\/stream\/ept\/page\/(\d+-\d+-\d+-\d+)\.json$/);
  if (!n) return false;
  const url = u.searchParams.get('url');
  if (!url) { res.writeHead(400, CORS); res.end('missing ?url=<source url>'); return true; }
  const sp = u.searchParams;
  const crs = sp.get('crs') || undefined;
  const placement = placementParam(sp.get('placement'), sp.get('curved')) ?? undefined;
  const curved = placement === 'curved' ? 'on' : placement ? 'off' : null;
  const frag = await eptPage(url, n[1], { crs, curved, placement });
  if (!frag) { res.writeHead(404, CORS); res.end('no such page'); return true; }
  const colorsQ = /^(u16|u8|f32)$/.test(sp.get('colors') || '') ? `&colors=${sp.get('colors')}` : '';
  const attrsQ = attributesParam(sp.get('attributes'));
  const suffix = '&format=ept' + colorsQ + (attrsQ ? `&attributes=${attrsQ}` : '') + (crs ? `&crs=${encodeURIComponent(crs)}` : '') + (placement ? `&placement=${placement}` : '') + outputQuery(sp);
  res.writeHead(200, { 'Content-Type': 'application/json', ...CORS, ...CACHED });
  res.end(JSON.stringify(frag, (k, v) => (k === 'uri' && typeof v === 'string' ? v + suffix : v)));
  return true;
}

/** Try to handle a /stream/* request. Returns true iff it owned the response. */
/**
 * A `+` in a request's query is a literal plus: file names carry them (PlanD's `Tile_+005_+006_OSGB.zip`, which
 * encodeURIComponent leaves as they are) and URLSearchParams would read each as a space, so the host answered 403 to
 * `Tile_ 005_ 006`. A space arrives as %20. Applied to req.url before any route parses it (server.js).
 */
export const literalPlus = (reqUrl) => (reqUrl.includes('+') ? reqUrl.replace(/\+/g, '%2B') : reqUrl);

/** &placement= (or &curved=) as the adapters take it: { placement: 'none'|'frame'|'curved'|undefined, curved: 'on'|'off'|null }. */
function placementOpts(sp) {
  const placement = placementParam(sp.get('placement'), sp.get('curved')) ?? undefined;
  return { placement, curved: placement === 'curved' ? 'on' : placement ? 'off' : null };
}

const LOCAL_BY_RANGES = new Set(['copc', 'ept', 'potree', 'sog', 'lcc', 'lcc2', 'rad', 'geosplats']);

/** For tileset-name.test.js: the kept tileset texts and their key. */
export const __test = { tilesetJson, tilesetJsonKey };

export async function handleStream(req, res, u) {
  if (!u.pathname.startsWith('/stream/')) return false;
  // A path on this machine is a file: URL from here on (source-fetch.js) for the adapters that read their source by
  // ranges through core's fetchers; OSGB, Nexus and the archives open a local path themselves and keep it.
  if (u.searchParams.has('url')) {
    const given = u.searchParams.get('format');
    u.searchParams.set('url', await localSourceUrl(u.searchParams.get('url'), (name) => LOCAL_BY_RANGES.has(given || detectFormatByName(name))));
  }
  if (await handleThreemxNode(u, res)) return true;
  if (await handleOsgbNode(u, res)) return true;
  if (await handleRadSubtree(u, res)) return true;
  if (await handleI3sNode(u, res)) return true;
  if (await handlePotreeNode(u, res)) return true;
  if (await handleEptPage(u, res)) return true;
  const url = u.searchParams.get('url');
  if (!url) { res.writeHead(400, CORS); res.end('missing ?url=<source url>'); return true; }
  const name = url.split('?')[0].split('/').pop() || '';
  const fmt = u.searchParams.get('format') || detectFormatByName(name);

  // Package formats (.3tz / .3dtiles): delegate to the self-contained handler. We remap the
  // /stream/<key> path to /3dtiles-self-contained/<key> and hand off; that handler reads the
  // container (range-reads for .3tz, SQLite pages by range for .3dtiles) and rewrites content URIs to itself.
  if (PACKAGE_FORMATS.has(fmt) || isPackageUrl(url)) {
    const key = u.pathname.slice('/stream/'.length) || 'tileset.json';
    const u2 = new URL(u.href);
    u2.pathname = `/3dtiles-self-contained/${key}`;
    return handleSelfContained(req, res, u2);
  }

  // A virtual point cloud (.vpc) has no tiles of its own: it indexes COPC files, each of which already
  // streams here. So its tileset is a mosaic of those streams, and /aggregate builds mosaics: the
  // request is handed over as /aggregate/tileset.json?vpc=<url> (vpc-live.js parses the file), nested
  // on the geodetic quadtree unless &nest= says otherwise. &cache=, &prefetch=, &curved=, &bv=, &ttl=,
  // &sniff= carry through; &format= does not (there it is a filter on the children).
  if (fmt === 'vpc') {
    if (u.pathname !== '/stream/tileset.json') { res.writeHead(404, CORS); res.end('a VPC has no tiles of its own: its leaves are /stream/tileset.json?format=copc&url=<item> tilesets'); return true; }
    const u2 = new URL(u.href);
    u2.pathname = '/aggregate/tileset.json';
    for (const k of ['url', 'format', 'set', 'urls', 'vpc']) u2.searchParams.delete(k);
    u2.searchParams.set('vpc', url);
    if (!u2.searchParams.has('nest')) u2.searchParams.set('nest', 'geodetic');
    const { handleAggregate } = await import('./aggregate-live.js');
    return handleAggregate(req, res, u2);
  }

  const adapter = ADAPTERS[fmt];
  if (!adapter) {
    res.writeHead(501, CORS);
    res.end(`no live-stream adapter for "${fmt || name}" yet (streamable: ${streamableFormats.join(', ')}). Use /convert for any format.`);
    return true;
  }

  if (u.pathname === '/stream/tileset.json') {
    const keep = keepsTileset(fmt, u.searchParams);
    const jsonKey = keep ? tilesetJsonKey(u.searchParams) : null;
    const hit = jsonKey && keptTilesetJson(jsonKey);
    const askedName = nameParam(u.searchParams);
    if (hit) { await sendTilesetJson(req, res, hit, true, askedName); return true; }
    // Unified live knobs (Axis B): cache=none|hierarchy (default none) + prefetch=<N levels>.
    // octree adapters also honor &tiling (default implicit). Non-octree (sog/lcc) ignore the lot.
    const cache = u.searchParams.get('cache');
    const hierarchy = cache === 'hierarchy' ? 'eager' : cache === 'none' || cache === 'refine' ? 'lazy' : null;
    // prefetch: 0 = warm nothing · N≥1 = warm N hierarchy levels in the background · -1 = warm ALL
    // (lazy cold start + full background drain). Applies to cache=none only. Default 1.
    const prefetch = cache === 'refine' ? 0
      : u.searchParams.has('prefetch') ? Math.trunc(Number(u.searchParams.get('prefetch')) || 0) : undefined;
    if (cache === 'refine' && adapter.drain && !drainOnRefine.has(url) && !drainOnRefine.has(`done:${url}`)) drainOnRefine.set(url, adapter.drain);
    const lazy = hierarchy !== 'eager';   // cache= absent or none → lazy (the default)
    // centroids: tiled-splat formats (sog/lcc/rad) emit glTF POINTS of splat centres instead of full
    // gaussians — a cheap preview. Affects the tileset (drops the KHR_gaussian_splatting requirement)
    // and each tile, so it must ride along on the child tile URIs too.
    const centroids = u.searchParams.get('centroids') === '1' || u.searchParams.get('centroids') === 'true';
    // sh: spherical-harmonic degree to keep in splat tiles (1..3; RAD, streamed SOG, LCC2), 0 or absent = base colour only
    const sh = Math.max(0, Math.min(3, Math.floor(Number(u.searchParams.get('sh'))) || 0));
    // geosplats-only tuning knobs (ignored by every other adapter, same pattern as tiling/centroids above).
    const geosplatsOpts = fmt === 'geosplats' ? {
      lod: u.searchParams.has('lod') ? Number(u.searchParams.get('lod')) : undefined,
      frame: u.searchParams.get('frame') || undefined,
      euler: u.searchParams.get('euler') === '1',
      scale: u.searchParams.has('scale') ? Number(u.searchParams.get('scale')) : undefined,
      yaw: u.searchParams.has('yaw') ? Number(u.searchParams.get('yaw')) : undefined,
      alt: u.searchParams.has('alt') ? Number(u.searchParams.get('alt')) : undefined,
    } : null;
    // nexus-only knobs (ignored by every other adapter): dag=levels|paths (the DAG → tree mapping, nexus-tileset.js)
    // and ge=<factor> (geometricError = factor × node error, default 8).
    const nexusOpts = fmt === 'nexus' ? { dag: u.searchParams.get('dag') || undefined, geScale: u.searchParams.has('ge') ? Number(u.searchParams.get('ge')) : undefined } : null;
    // crs: EPSG:<n> for point clouds whose file declares no CRS (copc/potree; ignored elsewhere).
    const crs = u.searchParams.get('crs') || undefined;
    // placement: none|frame|curved (or the older curved=on|off) overrides the extent rule of copc and potree for placing
    // points on the ellipsoid (default auto: curved past 20 km). Both forms go to the adapters; tile URLs carry &placement=.
    const { placement, curved } = placementOpts(u.searchParams);
    // depth=0: the root tile only (no children, no hierarchy drain) — what /aggregate needs to place a
    // child; honoured by copc-live's curved explicit tree, ignored where the root is already cheap.
    const depth = u.searchParams.has('depth') ? Math.max(0, Math.trunc(Number(u.searchParams.get('depth')))) : undefined;
    // ge=density: the opt-in density rule for the box-only formats (see the header); anything else leaves the rules as they are.
    // GeoSplats takes it by default (&ge=box for its box rule): its box errors are about 80 × the density ones, so the box
    // rule asks for every leaf of the scene and stalls once the tile cache is full (measured 2026-11-23).
    const geRule = fmt === 'geosplats' && !u.searchParams.has('ge') ? 'density' : geRuleParam(u.searchParams.get('ge'));
    const kept = await adapter.tileset(url, { tiling: u.searchParams.get('tiling'), lazy, hierarchy, prefetch, centroids, sh, crs, placement, curved, depth, geRule, ...geosplatsOpts, ...nexusOpts, splatBudget: u.searchParams.get('splatBudget'), up: u.searchParams.get('up') || undefined, center: u.searchParams.get('center') === '1', strays: u.searchParams.get('strays') || undefined });
    const ts = { ...kept, root: { ...kept.root } };   // placement writes root.transform: on a copy, not on a kept tree
    // User-directed globe placement (&lon=&lat=[&alt=][&heading=][&scale=]): attach a LOCAL dataset to
    // a real location so ANY 3D Tiles client (Cesium for Unreal/Unity, QGIS, native CesiumJS) streams
    // it in place — no viewer-side reorientation needed. Composes ON TOP of the adapter's own
    // local-upright root transform (SOG RX(−90), RAD RX(180), LCC upright, …), so each format's up-axis
    // convention stays normalized at the tileset level. Skipped when the source is already
    // georeferenced (its own placement wins) and for geosplats (own georef params: frame/yaw/alt).
    const placed = fmt !== 'geosplats' && applyPlacement(ts.root, u.searchParams, `stream:${fmt}`);
    // &dz=<m>: a dataset on the globe (its own georeference or the placement above) moved along local up
    applyVerticalOffset(ts.root, u.searchParams, `stream:${fmt}`);
    // asset.extras.georeference: the EXT_georeference numbers of the root anchor, for clients that read them as data
    stampGeoreference(ts, u.searchParams, placed);
    // colors: COLOR_0 storage of point tiles (u16 default, u8, f32; core/points-glb.js), carried to the tiles
    const colorsQ = /^(u16|u8|f32)$/.test(u.searchParams.get('colors') || '') ? `&colors=${u.searchParams.get('colors')}` : '';
    // attributes: the scalar attributes point tiles carry besides COLOR_0 (PDAL names: `Intensity,Classification`, …, or `all`); none by default
    const attrsQ = attributesParam(u.searchParams.get('attributes'));
    const out = outputQuery(u.searchParams);
    const suffix = `&format=${fmt}` + colorsQ + (attrsQ ? `&attributes=${attrsQ}` : '') + (centroids ? '&centroids=1' : '') + (sh ? `&sh=${sh}` : '') + (crs ? `&crs=${encodeURIComponent(crs)}` : '') + (placement ? `&placement=${placement}` : '') + out;
    // The tileset's name (tileset-name.js): the source's own (a Potree `name`), else its file stem or folder, else its
    // format. `&name=` wins, at send time: the text is kept with a stand-in for it.
    const ownName = firstName(tilesetOwnName(kept), sourceName(url), formatName(fmt));
    stampName(ts, NAME_SLOT);
    const text = taggedJson(ts, suffix, out);
    // a tree that says it was cut short is neither kept nor cached by the client: the next request reads it again
    const whole = keep && !ts.asset?.extras?.hierarchyIncomplete;
    await sendTilesetJson(req, res, whole ? keepTilesetJson(jsonKey, text, ownName) : { text, name: ownName, gz: new Map() }, whole, askedName);
    return true;
  }
  const m = u.pathname.match(/^\/stream\/tile\/(.+)\.glb$/);
  if (m && adapter.tileRe.test(m[1])) {
    const drain = drainOnRefine.get(url);
    if (drain && tokenLevel(m[1]) >= 1) {
      drainOnRefine.delete(url);
      drainOnRefine.set(`done:${url}`, null);
      drain(url).catch((e) => { drainOnRefine.delete(`done:${url}`); console.warn(`[stream] cache=refine drain failed for ${url.split('?')[0].slice(-80)}: ${e.message}`); });
    }
    const centroids = u.searchParams.get('centroids') === '1' || u.searchParams.get('centroids') === 'true';
    let glb = await adapter.tile(url, m[1], { centroids, sh: u.searchParams.get('sh') || undefined, crs: u.searchParams.get('crs') || undefined, ...placementOpts(u.searchParams),
      colors: u.searchParams.get('colors') || undefined, attributes: attributesParam(u.searchParams.get('attributes')) || undefined, strays: u.searchParams.get('strays') || undefined });
    if (!glb) { res.writeHead(404, CORS); res.end('no such node'); return true; }
    glb = await shapeTile(glb, u.searchParams);   // lean=1, transform= (tile-output.js)
    res.writeHead(200, { 'Content-Type': 'model/gltf-binary', ...CORS, ...CACHED });
    res.end(glb);
    return true;
  }
  const s = u.pathname.match(/^\/stream\/subtrees\/(.+)\.subtree$/);
  if (s && adapter.subtree && COORD_RE.test(s[1])) {
    // Awaited before the headers: a failed hierarchy read must be an error, not a 200 with an empty body, which a client
    // takes for a subtree it cannot parse and never asks for again.
    const subtree = await adapter.subtree(url, s[1]);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', ...CORS, ...CACHED });
    res.end(subtree);
    return true;
  }
  res.writeHead(404, CORS); res.end('not found');
  return true;
}
