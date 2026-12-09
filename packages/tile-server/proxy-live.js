/**
 * proxy-live.js — generic CORS proxy for otherwise-inaccessible-from-the-browser 3D Tiles sources.
 *
 * Some open-data hosts (Agisoft Cloud's `cloud.agisoft.com/api/...tileset.json`) don't send
 * `Access-Control-Allow-Origin` on ANY response — not the tileset.json, not the child tilesets, not the
 * tile GLBs — even though the data is public. Confirmed by curl against the real Agisoft Jam tileset:
 * no `access-control-allow-origin` header anywhere, and its `content.uri`s are RELATIVE ("Data/d000.glb",
 * "Data/e0000/tileset.json") — so a naive byte-passthrough of just the root would still 404/CORS-fail on
 * every child once the browser resolves those relative URIs against `/proxy`'s own path instead of the
 * original host. So this proxy is tileset-aware: for a JSON response that looks like a 3D Tiles tileset
 * (`asset` + `root`), it recursively rewrites every `content.uri` (and legacy `content.url`) to an
 * absolute `/proxy?url=<resolved-absolute-source>` — same trick as `/gltf`'s `rewriteTree` — so children
 * keep flowing back through this same proxy however deep the tree goes. Anything else (a tile GLB, a
 * non-tileset JSON, a subtree binary) is streamed through byte-for-byte.
 *
 *   GET /proxy?url=<absolute source URL>
 *
 * No credential/header forwarding beyond a plain GET — this is for public read-only tilesets (the access
 * token, if any, already lives in the query string of `url`), not an authenticated-request relay.
 *
 * Query-string inheritance: Agisoft Cloud's own access token lives on the tileset.json URL
 * (`?access=<token>`), but every child `content.uri` is a bare relative path with NO token of its own
 * ("Data/a.glb") — confirmed live: that path 302-redirects (denied) without the token, 200s with it.
 * So a resolved child URI that doesn't carry its own query string inherits the PARENT's — same as how a
 * browser would resolve a relative link, since query strings aren't part of path resolution at all.
 */
import { CORS, sendErr } from '../core/index.js';
import { nameParam, tilesetOwnName, sourceName, formatName, firstName, stampName } from './tileset-name.js';
import { repairTileset, summarise } from './tileset-health.js';

/**
 * Hosts whose API key is added HERE, from the server's environment, on the way out — the rewritten
 * child URIs sent to the browser never carry it (and any key a response echoes is stripped), so a
 * key-protected provider can sit in a public mosaic without leaking its key.
 */
const HOST_KEYS = {
  'api.vexcelgroup.com': { param: 'api_key', env: 'VEXCEL_API_KEY' },
};
function withKey(url) {
  const u = new URL(url);
  const k = HOST_KEYS[u.hostname];
  const v = k && process.env[k.env];
  if (v && !u.searchParams.has(k.param)) u.searchParams.set(k.param, v);
  return u.href;
}
function withoutKey(url) {
  try {
    const u = new URL(url);
    const k = HOST_KEYS[u.hostname];
    if (k) u.searchParams.delete(k.param);
    return u.href;
  } catch { return url; }
}

/**
 * Hosts that answer only requests carrying their own viewer as the referring page. Tokyo's open-data buckets (CC BY 4.0
 * point clouds of Tokyo, Shizuoka and the Noto peninsula) are behind an S3 bucket policy on the Referer of the Tokyo
 * Digital Twin viewer, and send open CORS once it passes. No login, cookie or token is involved.
 */
const TOKYO_VIEWER = 'https://3dview.tokyo-digitaltwin.metro.tokyo.lg.jp/';
// Digital Twin Victoria's public catalogue: an S3 bucket policy on the referer of its own map. Its meshes are licensed for
// viewing on that platform only: they sit in restricted-meshes, with that licence on every entry.
const HOST_HEADERS = {
  'dtv-catalogue-assets-open.s3.ap-southeast-2.amazonaws.com': { Referer: 'https://map.digitaltwin.vic.gov.au/' },
  'tokyodt-open-catalog-bucket.s3.ap-northeast-1.amazonaws.com': { Referer: TOKYO_VIEWER },
  'virtual-shizuoka-catalog-bucket.s3.ap-northeast-1.amazonaws.com': { Referer: TOKYO_VIEWER },
};
const hostHeaders = (url) => { try { return HOST_HEADERS[new URL(url).hostname]; } catch { return undefined; } };
/** A host this server adds an API key or a referring page for: its datasets cannot be read at their own address. */
export const needsUpstreamHelp = (url) => { try { const h = new URL(url).hostname; return Boolean(HOST_HEADERS[h] || HOST_KEYS[h]); } catch { return true; } };

/** fetch() as /proxy asks the upstream host: its API key and referring page added (the glTF probe, the upgrade tool). */
export function upstreamFetch(url, init = {}) {
  return fetch(withKey(url), { ...init, headers: { ...(hostHeaders(url) ?? {}), ...(init.headers ?? {}) } });
}

const isAbsUri = (u) => /^https?:\/\//i.test(u);
function resolveUri(uri, srcUrl) {
  if (isAbsUri(uri)) return uri;
  const [relPath, relQuery] = uri.split('?');
  const [srcPath, srcQuery] = srcUrl.split('?');
  const dir = srcPath.slice(0, srcPath.lastIndexOf('/') + 1);
  const query = relQuery ?? srcQuery;
  return dir + relPath + (query ? `?${query}` : '');
}

const TEMPLATE = /\{level\}|\{x\}|\{y\}|\{z\}/;
/**
 * An implicit-tiling template (`…/{level}_{x}_{y}.glb`, a subtrees uri) through the proxy, as a PATH: the
 * placeholders must survive for the renderer to fill them, which `?url=<encoded>` would not allow. The source's own
 * query rides in `q`. Every other query parameter is ignored by the handler: CesiumJS copies the parent tileset's
 * query onto its children (here `url=`, `name=`, the mosaic's `set=` …), and NRW's OGC API answered such a request
 * without CORS, so the proxied dataset lost all its subtrees in CesiumJS.
 */
export function proxyTemplate(abs) {
  const m = /^(https?):\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/i.exec(abs);
  if (!m) return abs;
  const path = (m[3] || '/').replace(/%7B(level|x|y|z)%7D/gi, '{$1}');   // URL parsing (withoutKey) encodes the braces
  return `${PROXY_PATH_PREFIX}${m[1].toLowerCase()}/${m[2]}${path}${m[4] ? `?q=${encodeURIComponent(m[4])}` : ''}`;
}
/** The source URL a /proxy/p/… path stands for, or null. */
export function proxyPathSource(u) {
  if (!u.pathname.startsWith(PROXY_PATH_PREFIX)) return null;
  const rest = u.pathname.slice(PROXY_PATH_PREFIX.length);
  const m = /^(https?)\/([^/]+)(\/.*)?$/i.exec(rest);
  if (!m) return null;
  const q = u.searchParams.get('q');
  return `${m[1]}://${m[2]}${m[3] || '/'}${q ? `?${q}` : ''}`;
}

/**
 * `/proxy/d/<r>/<scheme>/<host>/<path>`: a dataset whose host sends CORS, of which only the tileset JSON needs us (the
 * repairs and the GE cap of tileset-health.js). Its tiles keep their own address on their own host (no tile traffic
 * through this server); a nested tileset comes back the same way, with the same `r` (the dataset's radius). Path only,
 * no query of ours: CesiumJS copies a tileset's query onto every child request, which would reach the tiles' host.
 */
export const PROXY_DIRECT_PREFIX = '/proxy/d/';
export function proxyDirectPath(abs, r) {
  const m = /^(https?):\/\/([^/?#]+)([^?#]*)$/i.exec(String(abs));
  return m ? `${PROXY_DIRECT_PREFIX}${r > 0 ? Math.round(r) : 0}/${m[1].toLowerCase()}/${m[2]}${m[3] || '/'}` : null;
}
/** { url, r } for a /proxy/d/ path, or null. */
export function proxyDirectSource(u) {
  if (!u.pathname.startsWith(PROXY_DIRECT_PREFIX)) return null;
  const m = /^(\d+)\/(https?)\/([^/]+)(\/.*)?$/i.exec(u.pathname.slice(PROXY_DIRECT_PREFIX.length));
  return m ? { url: `${m[2]}://${m[3]}${m[4] || '/'}`, r: Number(m[1]) } : null;
}

function rewriteTree(node, srcUrl, capR = null, direct = false) {
  if (!node || typeof node !== 'object') return;
  const content = node.content;
  if (content && typeof content === 'object') {
    const uri = content.uri ?? content.url;
    if (typeof uri === 'string' && direct) {
      // /proxy/d/: a nested tileset through it again, a tile at its own address
      const abs = resolveUri(uri, srcUrl);
      const nested = /\.json$/i.test(abs.split(/[?#]/)[0]);
      const rewritten = !nested ? abs : proxyDirectPath(abs, capR) ?? withCap(proxyTemplate(withoutKey(abs)), capR);
      if ('uri' in content) content.uri = rewritten; else content.url = rewritten;
    } else if (typeof uri === 'string') {
      const abs = withoutKey(resolveUri(uri, srcUrl));
      // As a path, every one (proxyTemplate): the source's own path, so its extension, stays the end of the URL's path.
      // 3DTilesRendererJS picks a tile's loader by that extension (`/proxy?url=…b3dm` failed: "Cannot read properties
      // of null (reading 'toLowerCase')"), and an implicit template's placeholders must survive.
      // a nested tileset is capped with the DATASET's radius (`r`), not its own root's (Macao's nested roots are 4× larger)
      const rewritten = withCap(proxyTemplate(abs), /\.json$/i.test(abs.split(/[?#]/)[0]) ? capR : null);
      if ('uri' in content) content.uri = rewritten; else content.url = rewritten;
    }
  }
  const sub = node.implicitTiling?.subtrees;
  if (sub && typeof sub.uri === 'string') sub.uri = direct ? resolveUri(sub.uri, srcUrl) : proxyTemplate(withoutKey(resolveUri(sub.uri, srcUrl)));
  for (const c of node.children || []) rewriteTree(c, srcUrl, capR, direct);
}

/**
 * The proxy path for a resource. 3DTilesRendererJS tells an external tileset from a tile by the EXTENSION of the
 * content URI's path, and `/proxy` has none: a proxied nested tileset.json was fetched as a binary tile and failed
 * ("Cannot read properties of null (reading 'toLowerCase')"), and so did every proxied dataset of a mosaic (the
 * Aerometrex previews). A tileset goes through `/proxy/tileset.json`; a tile keeps `/proxy` (its magic bytes say
 * what it is). Both paths answer the same.
 */
/** `r=<metres>`, the dataset's radius the GE cap uses (tileset-health.js), on a proxied nested tileset's address. */
export const withCap = (url, r) => (r > 0 ? `${url}${url.includes('?') ? '&' : '?'}r=${Math.round(r)}` : url);

export const PROXY_TILESET_PATH = '/proxy/tileset.json';
export const PROXY_PATH_PREFIX = '/proxy/p/';
export const proxyPathFor = (abs) => (/\.json$/i.test(String(abs).split(/[?#]/)[0]) ? PROXY_TILESET_PATH : '/proxy');

export async function handleProxy(req, res, u) {
  const direct = proxyDirectSource(u);
  const fromPath = direct ? null : proxyPathSource(u);
  if (u.pathname !== '/proxy' && u.pathname !== PROXY_TILESET_PATH && !fromPath && !direct) return false;
  const url = direct ? direct.url : fromPath ? withoutKey(fromPath) : u.searchParams.get('url') && withoutKey(u.searchParams.get('url'));
  if (!url) { sendErr(res, 400, 'missing ?url=<source URL>'); return true; }
  if (!/^https?:\/\//i.test(url)) { sendErr(res, 400, 'url must be absolute http(s)'); return true; }

  try {
    const upstream = await upstreamFetch(url);
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const buf = Buffer.from(await upstream.arrayBuffer());

    if (/json/i.test(contentType) || url.split('?')[0].endsWith('.json')) {
      let json;
      try { json = JSON.parse(buf.toString('utf8')); } catch { json = null; }
      if (json && json.asset && json.root) {
        // Every tileset served here is repaired (tileset-health.js; nothing changes on a sound one): a non-finite or
        // MAX_VALUE GE, a planet-sized or NaN volume, a GE-0 parent… The mosaic routes the datasets the bake found
        // broken through here (aggregate-live childUrlFor, `bounds.repair`). What was changed is said in asset.extras.
        // `r`: the dataset's radius for the GE cap (the mosaic's bake knows it; a nested tileset gets its parent's)
        const capR = direct ? direct.r : Number(u.searchParams.get('r'));
        const fixed = repairTileset(json, { capRadius: capR > 0 ? capR : 'root' });
        if (fixed.repairs.length) {
          json = fixed.tileset;
          json.asset.extras = { ...(json.asset.extras || {}), repaired: summarise(fixed.repairs) };
          console.warn(`[proxy] repaired ${sourceName(url) || 'tileset'}: ${summarise(fixed.repairs)}`);
        }
        rewriteTree(json.root, url, fixed.capRadius, !!direct);
        // `&name=` is ours: it is read here and never part of `url`, the only thing the upstream host is asked.
        // Else the upstream tileset's own name, else a readable piece of its address (never a share-link token).
        stampName(json, firstName(nameParam(u.searchParams), tilesetOwnName(json), sourceName(url), formatName()));
        res.writeHead(upstream.status, { 'Content-Type': 'application/json', ...CORS });
        res.end(JSON.stringify(json));
        return true;
      }
    }
    res.writeHead(upstream.status, { 'Content-Type': contentType, ...CORS });
    res.end(buf);
  } catch (e) {
    sendErr(res, 502, `proxy fetch failed: ${e.message}`);
  }
  return true;
}
