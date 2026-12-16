/**
 * 3dtiles-self-contained.js — serve .3tz (ZIP) and .3dtiles (SQLite) single-file packages.
 *
 * Endpoint: GET /3dtiles-self-contained/<key>?url=<path-or-URL>
 *
 *   <key>  = the tile path within the package, e.g. "tileset.json", "tiles/0/0/0.glb"
 *   ?url=  = local path, file:// URL, or http(s):// URL to the .3tz / .3dtiles file
 *
 * Examples:
 *   GET /3dtiles-self-contained/tileset.json?url=/abs/path/to/scene.3tz
 *   GET /3dtiles-self-contained/tileset.json?url=https://example.com/scene.3dtiles
 *   GET /3dtiles-self-contained/tiles/0/0/0.glb?url=/abs/path/to/scene.3tz
 *
 * Mirrors `npx 3d-tiles-tools serve` but in-process, CORS-open, and works for both local and
 * remote-hosted packages. tileset.json responses have all relative content URIs rewritten to
 * route back through this endpoint so follow-up tile requests resolve correctly.
 *
 * .3tz  format: ZIP with a `@3dtilesIndex1@` index. Remote or local, read in place by ranges (package-3tz.js): the end
 *               of the archive and its index once, then one range per tile. A host that ignores Range is refused.
 *
 * .3dtiles format: SQLite `media` table (key TEXT, content BLOB). A remote one is read by HTTP range requests, a few
 *               database pages per tile (sqlite-http.js, wa-sqlite): never downloaded whole, and a host that
 *               ignores Range is refused. A local one is opened in sql.js (pure WASM).
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { queryRemoteSqlite } from './sqlite-http.js';
import { read3tz } from './package-3tz.js';
import { outputQuery, shapeTile } from './tile-output.js';
import { nameParam, tilesetOwnName, sourceName, formatName, firstName, stampName } from './tileset-name.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

const MIME = {
  '.json': 'application/json', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.b3dm': 'application/octet-stream',
  '.pnts': 'application/octet-stream', '.bin': 'application/octet-stream',
  '.subtree': 'application/octet-stream', '.cmpt': 'application/octet-stream',
  '.ktx2': 'image/ktx2', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp',
};

// ── .3dtiles (SQLite: remote by range requests, local via sql.js) ─────────────────────────────

let _sqljs = null;
async function getSqlJs() {
  if (_sqljs) return _sqljs;
  const { default: initSqlJs } = await import('sql.js');
  _sqljs = await initSqlJs();
  return _sqljs;
}

// A local file, held in memory by sql.js: cached per path, the least recently used closed past a few.
const _sqlCache = new Map();
const LOCAL_DB_LIMIT = 4;
async function getLocalSqliteDb(urlParam) {
  const hit = _sqlCache.get(urlParam);
  if (hit) { _sqlCache.delete(urlParam); _sqlCache.set(urlParam, hit); return hit; }
  const SQL = await getSqlJs();
  const abs = urlParam.startsWith('file://') ? fileURLToPath(urlParam) : path.resolve(urlParam);
  const db = new SQL.Database(new Uint8Array(await fsp.readFile(abs)));
  _sqlCache.set(urlParam, db);
  while (_sqlCache.size > LOCAL_DB_LIMIT) { const [k, old] = _sqlCache.entries().next().value; _sqlCache.delete(k); old.close(); }
  console.log(`[3dtiles-self-contained] .3dtiles loaded: ${urlParam}`);
  return db;
}

async function read3dtiles(urlParam, key) {
  if (/^https?:\/\//i.test(urlParam)) {
    const rows = await queryRemoteSqlite(urlParam, 'SELECT content FROM media WHERE key = ?', [key]);
    if (!rows.length || rows[0][0] == null) return null;
    const v = rows[0][0];
    return typeof v === 'string' ? Buffer.from(v) : Buffer.from(v.buffer, v.byteOffset, v.byteLength);
  }
  const db = await getLocalSqliteDb(urlParam);
  const rows = db.exec('SELECT content FROM media WHERE key = ?', [key]);
  if (!rows.length || !rows[0].values.length) return null;
  return Buffer.from(rows[0].values[0][0]);
}

// ── URI rewriter ───────────────────────────────────────────────────────────────────────────────

// A relative `uri` (a tile, a subtree, a nested tileset; a glTF's buffer or image; a 1.0 tileset's `url`) → this endpoint,
// resolved against the folder of the file that names it. `{level}` and the other template variables stay as they are.
function rewriteSelfContainedUris(node, dir, query, parent = '') {
  if (Array.isArray(node)) { for (const v of node) rewriteSelfContainedUris(v, dir, query, parent); return; }
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if ((k === 'uri' || (k === 'url' && /^contents?$/.test(parent))) && typeof v === 'string' && v && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(v)) {
      const key = path.posix.normalize(dir + v.split(/[?#]/)[0]);
      node[k] = `/3dtiles-self-contained/${key}?url=${query}`;
    } else rewriteSelfContainedUris(v, dir, query, k);
  }
}

// A packer may gzip each file before it goes in (3d-tiles-tools does, when asked): a client expects the file itself.
const gunzipped = (buf) => (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf);

// ── HTTP handler ───────────────────────────────────────────────────────────────────────────────

/** Try to handle a /3dtiles-self-contained/* request. Returns true iff it owned the response. */
export async function handleSelfContained(req, res, u) {
  const PREFIX = '/3dtiles-self-contained/';
  if (!u.pathname.startsWith(PREFIX)) return false;

  const urlParam = u.searchParams.get('url');
  if (!urlParam) {
    res.writeHead(400, CORS);
    res.end('missing ?url=<path/to/file.3tz|.3dtiles|https://...>');
    return true;
  }

  const key = decodeURIComponent(u.pathname.slice(PREFIX.length));
  if (!key) {
    res.writeHead(400, CORS);
    res.end('specify a tile key, e.g. /3dtiles-self-contained/tileset.json?url=<path>');
    return true;
  }

  // Which container: the URL's own extension (before any query), else `&format=3tz|3dtiles` for a download link without one.
  const named = path.extname(urlParam.split(/[?#]/)[0]).toLowerCase();
  const format = u.searchParams.get('format');
  const asked = { '3tz': '.3tz', '3dtiles': '.3dtiles', '3dtiles-pkg': '.3dtiles' }[format];
  const known = named === '.3tz' || named === '.3dtiles';
  const ext = known ? named : asked;

  let buf;
  if (ext === '.3tz') buf = await read3tz(/^file:\/\//i.test(urlParam) ? fileURLToPath(urlParam) : urlParam, key);
  else if (ext === '.3dtiles') buf = await read3dtiles(urlParam, key);
  else {
    res.writeHead(400, CORS);
    res.end(`unsupported package extension "${named}" — expected .3tz or .3dtiles (or &format=3tz|3dtiles for an address without one)`);
    return true;
  }

  if (!buf) {
    res.writeHead(404, CORS);
    res.end(`key "${key}" not found in package`);
    return true;
  }

  // tileset.json / sub-tileset .json: rewrite relative content URIs.
  const keyExt = path.extname(key).toLowerCase();
  if (MIME[keyExt]) buf = gunzipped(buf);
  if (keyExt === '.json' || keyExt === '.gltf') {
    try {
      const ts = JSON.parse(buf.toString('utf8'));
      const dir = key.replace(/^\/+/, '').replace(/[^/]*$/, '');
      rewriteSelfContainedUris(ts, dir, encodeURIComponent(urlParam) + (known ? '' : `&format=${format}`) + outputQuery(u.searchParams));   // the output options, carried on (tile-output.js)
      // the package's root tileset is named: `&name=`, else the name it gives itself, else the package's file stem
      if (key === 'tileset.json' && ts.asset && ts.root) stampName(ts, firstName(nameParam(u.searchParams), tilesetOwnName(ts), sourceName(urlParam), formatName()));
      const out = Buffer.from(JSON.stringify(ts));
      res.writeHead(200, { 'Content-Type': MIME[keyExt], 'Content-Length': String(out.length), ...CORS });
      res.end(out);
      return true;
    } catch { /* not parseable JSON — fall through to raw serve */ }
  }

  // a GLB tile as the query asks for it: lean=1, transform= (a b3dm or pnts goes as it is)
  if (keyExt === '.glb' && outputQuery(u.searchParams)) buf = Buffer.from(await shapeTile(buf, u.searchParams));
  const mime = MIME[keyExt] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime, 'Content-Length': String(buf.length), ...CORS });
  res.end(buf);
  return true;
}
