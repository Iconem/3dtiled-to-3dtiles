/**
 * buildings/xyz-source.js — footprints from any vector tile source, given as an XYZ template (`&source=`).
 *
 * Overture's archive (source.js) says which tiles exist and never changes. A template says neither, so:
 *
 *   - the tree is bounded by a box (`&bbox=`, or the `bounds` of a TileJSON): a tile exists when it meets the box.
 *     A tile the source does not have (404, 204, an empty body) is an empty tile;
 *   - nothing is immutable: answers are kept for an hour (buildings-live.js), by the client and here;
 *   - the source is read at zoom 14, as Overture's is. `&minzoom=` at 12 or 13 lets the coarse parents be read too;
 *   - heights come from an attribute (`&height_attr=`), else from `&height=`;
 *   - a tile's buffer is not known: `&buffer=` states it (footprints.js sourceFootprints).
 *
 * `&source=` is also a short name of the table below (`timeatlas:venice-2024`), or the URL of a TileJSON.
 *
 * Outbound requests follow what /proxy and /stream allow: an absolute http(s) URL, redirects followed, no
 * credentials added. On top of that a tile is read with a timeout and a size cap, a few at a time per host.
 */
import { gunzipSync } from 'node:zlib';
import { tileLon, tileLat } from './grid.js';

/** The zoom the source is read at for full detail: the leaves of the tree. */
export const SOURCE_ZOOM = 14;
/** The most a source tile may weigh, once decompressed. */
export const MAX_TILE_BYTES = 16 * 1024 * 1024;
/** The most polygons one source tile may hold. */
export const MAX_FEATURES = 60_000;
const TIMEOUT_MS = 20_000;
const PER_HOST = 6;
const MAX_BUFFER = 1024;

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

const TIME_ATLAS = 'https://api.timeatlas.eu/v1/mvt/geometries';
/**
 * Sources with a short name. Each entry is what the request parameters would say; a parameter on the request wins.
 * `join` names a height join (buildings-live.js); `about` is where the data is described.
 *
 * Time Atlas (Venice Time Machine, EPFL): https://timeatlas.eu/terms grants use for research and teaching, with
 * enrichments under CC BY-SA 4.0. Its tiles are cut 256 units past their edge. Read on 2026-12-03.
 */
export const NAMED_SOURCES = {
  'timeatlas:venice-2024': {
    template: `${TIME_ATLAS}/980e7390-9c4e-5e56-a6ce-ab141a7fff5a/{z}/{x}/{y}`,
    layer: 'geometries', minzoom: 11, maxzoom: 21, buffer: 256,
    bbox: [12.30324, 45.39963, 12.36650, 45.46171],
    height: 12, heightAttr: 'mean_height', join: 'timeatlas-heights', parents: 'thin',
    name: 'Venice 2024 buildings (Time Atlas)',
    attribution: '© Time Atlas / EPFL — Footprints of contemporary buildings from 2024, CC BY-SA 4.0',
    license: 'CC-BY-SA-4.0', about: 'https://doi.org/10.5075/epfl-thesis-11172',
  },
  'timeatlas:venice-1808': {
    template: `${TIME_ATLAS}/524373ad-2701-5c13-8f4c-b2d1b0cb394a/{z}/{x}/{y}`,
    layer: 'geometries', minzoom: 11, maxzoom: 21, buffer: 256,
    bbox: [12.30650, 45.42415, 12.36984, 45.45221],
    height: 4, parents: 'none',
    name: 'Venice 1808 parcels (Time Atlas)',
    attribution: '© Time Atlas / EPFL — Parcels of 1808, CC BY-SA 4.0',
    license: 'CC-BY-SA-4.0', about: 'https://timeatlas.eu/',
  },
};
/** Time Atlas layers that are not buildings, so that asking for one says why it is not here. */
const NOT_BUILDINGS = {
  'timeatlas:venice-1808-streets': 'the 1808 street network is lines',
  'timeatlas:venice-1740-parishes': 'the 1740 parishes are administrative areas',
  'timeatlas:venice-medieval-zones': 'the medieval ownership zones are areas, not buildings',
};

const isNamed = (s) => /^[a-z][a-z0-9]*:(?!\/\/)[\w.-]+$/i.test(s);
const hasXyz = (s) => s.includes('{z}') && s.includes('{x}') && s.includes('{y}');
/** A value shown to people (a credit, a name): one line, no markup, no control characters. */
// eslint-disable-next-line no-control-regex
const ENTITIES = { '&copy;': '©', '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' };
const oneLine = (v, max) => String(v).replace(/<[^>]*>/g, '').replace(/&(copy|amp|nbsp|quot|#39|lt|gt);/g, (m) => ENTITIES[m]).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** A URL for a message or a log: its query may hold a key. */
const shortUrl = (url) => String(url).split('?')[0].slice(0, 160);

/** The outbound policy of /proxy and /stream: an absolute http(s) URL. Returns the parsed URL; throws a 400. */
export function outboundUrl(text, what = 'source') {
  let u;
  // the braces of a template are not valid in a host, and fine in a path: parse it with the tile 0/0/0
  try { u = new URL(String(text).replaceAll('{z}', '0').replaceAll('{x}', '0').replaceAll('{y}', '0')); }
  catch { throw bad(`${what} must be an absolute http(s) URL`); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw bad(`${what} must be an absolute http(s) URL`);
  if (u.username || u.password) throw bad(`${what} must not hold a user name or a password`);
  return u;
}

function numberParam(sp, name, { min, max, integer = false }) {
  if (!sp.has(name)) return undefined;
  const text = sp.get(name).trim(), v = Number(text);
  if (text === '' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) throw bad(`${name} is ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}`);
  return v;
}

function bboxParam(text) {
  const v = String(text).split(',').map((s) => (s.trim() === '' ? NaN : Number(s)));
  if (v.length !== 4 || v.some((n) => !Number.isFinite(n))) throw bad('bbox is west,south,east,north in degrees');
  const [w, s, e, n] = v;
  if (w < -180 || e > 180 || s < -90 || n > 90 || !(w < e) || !(s < n)) throw bad('bbox is west,south,east,north in degrees, west of east and south of north');
  return [w, Math.max(s, -85.0511), e, Math.min(n, 85.0511)];
}

const attrParam = (sp, name) => {
  if (!sp.has(name)) return undefined;
  const v = sp.get(name);
  // eslint-disable-next-line no-control-regex
  if (!v || v.length > 64 || /[\u0000-\u001f\u007f]/.test(v)) throw bad(`${name} is an attribute name of at most 64 characters`);
  return v;
};

/** The request parameters that describe a source, in the order they are written in every URI of the tileset. */
const PARAMS = ['source', 'layer', 'minzoom', 'maxzoom', 'bbox', 'buffer', 'height', 'height_attr', 'min_height_attr', 'attribution'];

/**
 * What `&source=` and its companions ask for, or null when the request names no source (Overture then).
 * Nothing is fetched here: a TileJSON is read by resolveSource.
 * @returns {null | {id:string, template?:string, tilejson?:string, layers:string[]|null, minzoom?:number, maxzoom?:number,
 *   bbox?:number[], buffer:number, height?:number, heightAttr?:string, minHeightAttr?:string, attribution?:string,
 *   name?:string, join?:string, parents?:string, license?:string, about?:string, label:string, query:string}}
 *   `query`: the source's part of every URI below the root, also the key of what is kept for it.
 */
export function parseSource(sp) {
  const source = (sp.get('source') || '').trim();
  if (!source) return null;   // the companions alone say nothing: Overture, as before
  if (source.length > 2000) throw bad('source is too long');
  let spec;
  if (isNamed(source) && !/^https?:/i.test(source)) {
    const id = source.toLowerCase();
    const named = NAMED_SOURCES[id];
    if (!named) throw bad(`${NOT_BUILDINGS[id] ? `${id}: ${NOT_BUILDINGS[id]}. ` : `unknown source "${source}". `}Named sources: ${Object.keys(NAMED_SOURCES).join(', ')}`);
    spec = { id, ...named, label: named.name };
  } else {
    const u = outboundUrl(source);
    spec = hasXyz(source) ? { id: source, template: source } : { id: source, tilejson: source };
    if (!spec.template && /\{[^}]*\}/.test(source)) throw bad('a source template holds {z}, {x} and {y}');
    spec.label = `vector tiles of ${u.hostname}`;
    spec.name = `Buildings (${u.hostname})`;
  }
  const layer = sp.get('layer');
  if (layer != null) {
    const names = layer.split(',').map((s) => s.trim()).filter(Boolean);
    if (!names.length || names.length > 16 || names.some((n) => n.length > 100)) throw bad('layer is one layer name, or a few separated by commas');
    spec.layers = names;
  } else spec.layers = spec.layer ? [spec.layer] : null;
  delete spec.layer;
  const minzoom = numberParam(sp, 'minzoom', { min: 0, max: 24, integer: true }), maxzoom = numberParam(sp, 'maxzoom', { min: 0, max: 24, integer: true });
  if (minzoom !== undefined) spec.minzoom = minzoom;
  if (maxzoom !== undefined) spec.maxzoom = maxzoom;
  if (sp.has('bbox')) spec.bbox = bboxParam(sp.get('bbox'));
  const buffer = numberParam(sp, 'buffer', { min: 0, max: MAX_BUFFER });
  spec.buffer = buffer ?? spec.buffer ?? 0;
  const height = numberParam(sp, 'height', { min: 0.1, max: 1000 });
  if (height !== undefined) spec.height = height;
  spec.heightAttr = attrParam(sp, 'height_attr') ?? spec.heightAttr;
  spec.minHeightAttr = attrParam(sp, 'min_height_attr') ?? spec.minHeightAttr;
  if (sp.has('attribution')) { const a = oneLine(sp.get('attribution'), 300); if (a) spec.attribution = a; }

  if (spec.template) checkZooms(spec);
  if (spec.template && !spec.bbox) throw bad('a source given as a template needs bbox=west,south,east,north: nothing else says where it has tiles');
  // what the request said, normalised, in a fixed order: the same source asked the same way is one key
  spec.query = PARAMS.filter((k) => sp.has(k)).map((k) => `${k}=${encodeURIComponent(k === 'source' ? spec.id : sp.get(k).trim())}`).join('&');
  return spec;
}

/** The source must have zoom 14, where every feature is. `minzoom` and `maxzoom` default to 14. */
function checkZooms(spec) {
  spec.minzoom ??= SOURCE_ZOOM; spec.maxzoom ??= SOURCE_ZOOM;
  if (spec.minzoom > SOURCE_ZOOM || spec.maxzoom < SOURCE_ZOOM) throw bad(`the source is read at zoom ${SOURCE_ZOOM}: minzoom ${spec.minzoom} to maxzoom ${spec.maxzoom} leaves it out`);
}

// ── reading ──────────────────────────────────────────────────────────────────────────────────────
const lanes = new Map();   // host → { active, queue }
/** At most PER_HOST requests to one host at a time. */
async function onHost(host, run) {
  let h = lanes.get(host);
  if (!h) lanes.set(host, h = { active: 0, queue: [] });
  if (h.active >= PER_HOST) await new Promise((go) => h.queue.push(go)); else h.active++;
  try { return await run(); }
  finally { const next = h.queue.shift(); if (next) next(); else h.active--; }
}

/** A body of at most `limit` bytes; throws past it, with the rest left unread. */
async function bodyUpTo(r, limit, what) {
  const tooBig = () => Object.assign(new Error(`${what} is larger than ${Math.round(limit / 1048576)} MB: refused`), { status: 502 });
  if (Number(r.headers.get('content-length')) > limit) { await r.body?.cancel().catch(() => {}); throw tooBig(); }
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); if (b.length > limit) throw tooBig(); return b; }
  const reader = r.body.getReader(), parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { await reader.cancel().catch(() => {}); throw tooBig(); }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/**
 * One GET of a public URL: http(s) only, a timeout, a size cap, a few at a time per host.
 * @returns {Promise<Uint8Array|null>} the body, gunzipped when it is gzip; null for 404, 410, 204 or an empty body
 */
export async function fetchPublic(url, { limit = MAX_TILE_BYTES, timeoutMs = TIMEOUT_MS, accept = '*/*' } = {}) {
  const u = outboundUrl(url, 'the source URL');
  return onHost(u.host, async () => {
    let r;
    try { r = await fetch(u.href, { headers: { Accept: accept }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) }); }
    catch (e) { throw Object.assign(new Error(`read ${shortUrl(url)} → ${e.name === 'TimeoutError' ? `no answer in ${timeoutMs / 1000} s` : (e.cause?.code || e.message)}`), { status: 502 }); }
    if (r.status === 404 || r.status === 410 || r.status === 204) { await r.body?.cancel().catch(() => {}); return null; }
    if (!r.ok) { await r.body?.cancel().catch(() => {}); throw Object.assign(new Error(`read ${shortUrl(url)} → HTTP ${r.status}`), { status: 502 }); }
    let body = await bodyUpTo(r, limit, shortUrl(url));
    if (!body.length) return null;
    // a tile stored gzipped and served without Content-Encoding
    if (body[0] === 0x1f && body[1] === 0x8b) {
      try { body = new Uint8Array(gunzipSync(body, { maxOutputLength: limit })); }
      catch { throw Object.assign(new Error(`${shortUrl(url)} is gzip that does not open, or larger than ${Math.round(limit / 1048576)} MB`), { status: 502 }); }
    }
    return body;
  });
}

/** One vector tile of a source, or null when the source has none there. */
export const sourceTile = (spec, z, x, y) => fetchPublic(spec.template.replaceAll('{z}', z).replaceAll('{x}', x).replaceAll('{y}', y), { accept: 'application/vnd.mapbox-vector-tile, application/x-protobuf, */*' });

const tilejsons = new Map();   // url → { at, promise }
const TILEJSON_MS = 3600 * 1000;
/**
 * A source ready to read: a template as it is; a TileJSON read (kept an hour) for its `tiles`, `bounds`, zooms and
 * `attribution`, which fill what the request left out.
 */
export async function resolveSource(spec) {
  if (spec.template) return spec;
  let kept = tilejsons.get(spec.tilejson);
  if (!kept || Date.now() - kept.at > TILEJSON_MS) {
    kept = { at: Date.now(), promise: fetchPublic(spec.tilejson, { limit: 1024 * 1024, accept: 'application/json' }).then((b) => {
      if (!b) throw bad('source: nothing at that URL');
      try { return JSON.parse(new TextDecoder().decode(b)); } catch { throw bad('source is neither a template with {z}/{x}/{y} nor a TileJSON'); }
    }) };
    kept.promise.catch(() => { if (tilejsons.get(spec.tilejson) === kept) tilejsons.delete(spec.tilejson); });
    tilejsons.set(spec.tilejson, kept);
    if (tilejsons.size > 64) tilejsons.delete(tilejsons.keys().next().value);
  }
  const tj = await kept.promise;
  const first = Array.isArray(tj?.tiles) ? tj.tiles.find((t) => typeof t === 'string' && hasXyz(t)) : null;
  if (!first) throw bad('source is neither a template with {z}/{x}/{y} nor a TileJSON with tiles');
  // `tiles` may be relative to the TileJSON; the braces must come back out of the resolved URL
  const template = decodeBraces(new URL(first, spec.tilejson).href);
  outboundUrl(template, 'the TileJSON\'s tiles');
  const out = { ...spec, template };
  const int = (v) => (Number.isInteger(v) && v >= 0 && v <= 24 ? v : undefined);
  out.minzoom ??= int(tj.minzoom); out.maxzoom ??= int(tj.maxzoom);
  checkZooms(out);
  if (!out.bbox && Array.isArray(tj.bounds) && tj.bounds.length === 4) { try { out.bbox = bboxParam(tj.bounds.join(',')); } catch { /* stated wrongly: asked for below */ } }
  if (!out.bbox) throw bad('this TileJSON states no bounds: add bbox=west,south,east,north');
  if (!out.attribution && typeof tj.attribution === 'string') out.attribution = oneLine(tj.attribution, 300) || undefined;
  return out;
}
const decodeBraces = (s) => s.replace(/%7B/gi, '{').replace(/%7D/gi, '}');

// ── the tree ─────────────────────────────────────────────────────────────────────────────────────
/** Whether tile z/x/y meets a box [west, south, east, north] in degrees. */
export function tileMeetsBbox(z, x, y, [w, s, e, n]) {
  return tileLon(x, z) < e && tileLon(x + 1, z) > w && tileLat(y + 1, z) < n && tileLat(y, z) > s;
}

/** The copyright line of a source's tilesets and tiles. */
export const sourceCopyright = (spec) => spec.attribution || `Buildings from ${spec.label}`;
