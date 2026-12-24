/**
 * vendor-share-live.js — 3D Tiles behind a vendor's public share link (Pix4D, DroneDeploy, Bentley iTwin).
 *
 * None of these vendors serves tiles anonymously, but each one hands any visitor of a public share a short-lived key,
 * fetched by its own share page: the tiles can only stream through a server that does the same. This one does:
 *
 *   GET /vendor/<vendor>/<id>/<path inside the dataset>
 *
 * - pix4d       id = project id. Its public share token gives 12 h AWS STS keys for the project folder
 *               (cloud.pix4d.com/project/api/v3/projects/<id>/s3_credentials/?shareToken=), and every S3 GET is
 *               SigV4-signed with them.
 * - dronedeploy id = map (plan) id. Its share JWT, sent as `x-dd-public-token` to the plan API, gives a 4-day tiles JWT
 *               for 3d-tiles-prod.dronedeploy.com, sent with every tile as `accept: *\/*;access_token=<JWT>`.
 * - itwin       id = reality data id. With an iTwin share key (`Authorization: Basic`, made by the iTwin's owner through
 *               Bentley's documented "Create iTwin share") or the client credentials of one's own iTwin service app,
 *               /reality-management/reality-data/<id>/readaccess gives a SAS container URL, appended to every GET.
 *
 * The path mirrors the dataset's own tree, so its relative content URIs resolve against this URL as they would against
 * the original, and every tile key ends with the tile's own extension (3DTilesRendererJS picks its loader by it). A
 * tileset JSON is repaired (tileset-health.js) and named like /proxy's; absolute URIs into the dataset are rewritten to
 * this route. Nothing secret reaches the browser: keys, signatures and SAS queries are added here, on the way out.
 *
 * The share tokens are public (each vendor's own share page fetches them) and committed in vendor-shares.json beside this
 * file, read unless VENDOR_SHARES_FILE names another (an empty VENDOR_SHARES_FILE turns vendor shares off):
 *
 *   { "pix4d": { "<projectId>": { "shareToken": "…" } },
 *     "dronedeploy": { "<mapId>": { "shareJwt": "…" } },
 *     "itwin": { "<realityDataId>": { "iTwinId": "…", "shareKey": "…" } } }   (or "clientId" + "clientSecret")
 *
 * A committed set entry names its share with `share: { vendor, id, path }` (no secret) and is left out of the mosaic
 * where the file, or its record, is absent (shareAvailable).
 *
 * A slow or failing vendor cannot stall the server: every upstream request has a timeout, each vendor has a bounded
 * number of requests in flight and a bounded queue (503 beyond it), a failed key fetch is remembered for a minute, and
 * a key is fetched once however many tiles wait for it.
 */
import { passThroughAsset } from '../core/generator.js';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CORS, sendErr } from '../core/index.js';
import { nameParam, tilesetOwnName, firstName, stampName } from './tileset-name.js';
import { repairTileset, summarise } from './tileset-health.js';

export const VENDOR_PATH_PREFIX = '/vendor/';
const VENDORS = ['pix4d', 'dronedeploy', 'itwin'];

const LIMITS = {
  keyTimeoutMs: 15_000,          // fetching a vendor key
  tileTimeoutMs: 30_000,         // fetching one tile or tileset
  failTtlMs: 60_000,             // a failed key fetch is not retried before this
  maxInFlight: 16,               // upstream requests per vendor at once
  maxQueued: 256,                // waiting beyond them; more is refused (503)
  maxBytes: 256 * 1024 * 1024,   // one upstream answer
};
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;

// ── the private file ─────────────────────────────────────────────────────────────────────────────

const COMMITTED_SHARES = fileURLToPath(new URL('./vendor-shares.json', import.meta.url));
let filed = { path: null, mtimeMs: -1, checkedAt: 0, data: null };
/** The parsed VENDOR_SHARES_FILE, re-read when it changes (checked at most every 5 s); null when unset or unreadable. */
export function vendorShares() {
  const file = process.env.VENDOR_SHARES_FILE ?? COMMITTED_SHARES;
  if (!file) return null;
  const now = Date.now();
  if (filed.path === file && now - filed.checkedAt < 5000) return filed.data;
  let mtimeMs = -1;
  try { mtimeMs = statSync(file).mtimeMs; } catch { /* absent */ }
  if (filed.path !== file || filed.mtimeMs !== mtimeMs) {
    let data = null;
    if (mtimeMs >= 0) {
      try { data = JSON.parse(readFileSync(file, 'utf8')); }
      catch (e) { console.warn(`[vendor] unreadable VENDOR_SHARES_FILE: ${e.message}`); }
    }
    filed = { path: file, mtimeMs, checkedAt: now, data };
  } else filed.checkedAt = now;
  return filed.data;
}

const recordOf = (vendor, id) => {
  const r = vendorShares()?.[vendor]?.[id];
  return r && typeof r === 'object' ? r : null;
};

/** A set entry's share is servable here: its vendor is known and the private file holds its record. */
export function shareAvailable(entry) {
  const s = entry?.share;
  if (!s) return true;
  return VENDORS.includes(s.vendor) && ID_RE.test(String(s.id)) && !!recordOf(s.vendor, String(s.id));
}

/** The URL a mosaic hands out for a share entry: the dataset's root document through this route. */
export function vendorShareUrlFor(share, origin) {
  const segs = String(share.path || '').split('/').filter(Boolean).map(encodeSeg);
  return `${origin}${VENDOR_PATH_PREFIX}${share.vendor}/${encodeURIComponent(share.id)}/${segs.join('/')}`;
}

// ── encoding ─────────────────────────────────────────────────────────────────────────────────────

/** RFC 3986 encoding of one path segment (what SigV4 and Azure expect; encodeURIComponent leaves !'()* as they are). */
const encodeSeg = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** `a/b%20c/d.b3dm` → ['a', 'b c', 'd.b3dm'], or null for a path leaving the dataset (`..`) or badly encoded. */
function relSegments(rest) {
  const out = [];
  for (const raw of rest.split('/')) {
    if (!raw || raw === '.') continue;
    let s;
    try { s = decodeURIComponent(raw); } catch { return null; }
    if (s === '..' || s.includes('/') || s.includes('\\')) return null;
    out.push(s);
  }
  return out.length ? out : null;
}

// ── the vendors ──────────────────────────────────────────────────────────────────────────────────

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const hmac = (k, s) => createHmac('sha256', k).update(s).digest();

/** A SigV4 query-signed GET URL for an S3 object (UNSIGNED-PAYLOAD, host header only). `segs`: the key's segments. */
export function presignS3(creds, segs, { now = new Date(), expires = 3600 } = {}) {
  const host = creds.host || `${creds.bucket}.s3.${creds.region}.amazonaws.com`;
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const day = stamp.slice(0, 8), scope = `${day}/${creds.region}/s3/aws4_request`;
  const path = '/' + segs.map(encodeSeg).join('/');
  const q = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${creds.access_key}/${scope}`, 'X-Amz-Date': stamp,
    'X-Amz-Expires': String(Math.max(1, Math.min(604800, Math.floor(expires)))), 'X-Amz-SignedHeaders': 'host',
    ...(creds.session_token ? { 'X-Amz-Security-Token': creds.session_token } : {}),
  };
  const qs = Object.keys(q).sort().map((k) => `${encodeSeg(k)}=${encodeSeg(q[k])}`).join('&');
  const canonical = ['GET', path, qs, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n');
  let k = hmac(`AWS4${creds.secret_key}`, day); k = hmac(k, creds.region); k = hmac(k, 's3'); k = hmac(k, 'aws4_request');
  return `https://${host}${path}?${qs}&X-Amz-Signature=${createHmac('sha256', k).update(toSign).digest('hex')}`;
}

const jwtPayload = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8')); } catch { return null; } };

async function getJson(fetchImpl, url, init, what) {
  const r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(LIMITS.keyTimeoutMs) });
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status}`);
  return r.json();
}

/**
 * Per vendor: (id, record, fetch) → a session { base: URL prefix of the dataset (ends with '/'), expiresAt (ms),
 * request(segs) → { url, headers } }. Segments are relative to `base`.
 */
export const RESOLVERS = {
  async pix4d(id, rec, fetchImpl) {
    if (!rec.shareToken) throw new Error('pix4d: record has no shareToken');
    const c = await getJson(fetchImpl,
      `https://cloud.pix4d.com/project/api/v3/projects/${encodeURIComponent(id)}/s3_credentials/?shareToken=${encodeURIComponent(rec.shareToken)}`,
      { headers: { Accept: 'application/json' } }, 'pix4d credentials');
    if (!c?.access_key || !c.secret_key || !c.bucket || !c.region) throw new Error('pix4d credentials: unexpected reply');
    const prefix = String(c.key || '').split('/').filter(Boolean);
    const expiresAt = Date.parse(c.expiration) || Date.now() + 3600_000;
    return {
      base: `https://${c.bucket}.s3.${c.region}.amazonaws.com/${prefix.map(encodeSeg).join('/')}${prefix.length ? '/' : ''}`,
      expiresAt,
      request: (segs) => ({ url: presignS3(c, [...prefix, ...segs], { expires: Math.min(3600, (expiresAt - Date.now()) / 1000) }), headers: {} }),
    };
  },

  async dronedeploy(id, rec, fetchImpl) {
    if (!rec.shareJwt) throw new Error('dronedeploy: record has no shareJwt');
    const r = await fetchImpl(`https://www.dronedeploy.com/api/v1/plan/${encodeURIComponent(id)}`, {
      headers: { 'x-dd-public-token': rec.shareJwt, Accept: 'application/json' }, signal: AbortSignal.timeout(LIMITS.keyTimeoutMs),
    });
    if (!r.ok) throw new Error(`dronedeploy plan: HTTP ${r.status}`);
    const text = await r.text();
    // The tiles JWT sits in the plan's layers (layer.layers[n].jwt); found by its audience, wherever it is.
    const tiles = [...new Set(text.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) || [])]
      .map((t) => ({ t, p: jwtPayload(t) }))
      .find(({ p }) => p && /3d_tiles/.test(String(p.aud || '')) && /^https:\/\/[^/]+\.dronedeploy\.com\//.test(String(p.template || '')));
    if (!tiles) throw new Error('dronedeploy plan: no 3D tiles token');
    const base = tiles.p.template.endsWith('/') ? tiles.p.template : `${tiles.p.template}/`;
    return {
      base,
      expiresAt: Number(tiles.p.exp) * 1000 || Date.now() + 3600_000,
      request: (segs) => ({ url: base + segs.map(encodeSeg).join('/'), headers: { accept: `*/*;access_token=${tiles.t}` } }),
    };
  },

  async itwin(id, rec, fetchImpl) {
    if (!rec.iTwinId) throw new Error('itwin: record has no iTwinId');
    let auth;
    if (rec.shareKey) auth = `Basic ${rec.shareKey}`;
    else if (rec.clientId && rec.clientSecret) {
      // One's own iTwin service application (client credentials), as Bentley documents for server-side apps.
      const t = await getJson(fetchImpl, 'https://ims.bentley.com/connect/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: rec.clientId, client_secret: rec.clientSecret, scope: rec.scope || 'itwin-platform' }).toString(),
      }, 'itwin token');
      if (!t?.access_token) throw new Error('itwin token: unexpected reply');
      auth = `Bearer ${t.access_token}`;
    } else throw new Error('itwin: record needs shareKey, or clientId and clientSecret');
    const ra = await getJson(fetchImpl,
      `https://api.bentley.com/reality-management/reality-data/${encodeURIComponent(id)}/readaccess?iTwinId=${encodeURIComponent(rec.iTwinId)}`,
      { headers: { Authorization: auth, Accept: 'application/vnd.bentley.itwin-platform.v1+json' } }, 'itwin readaccess');
    const sas = ra?._links?.containerUrl?.href;
    if (!sas) throw new Error('itwin readaccess: no container URL');
    const u = new URL(sas);
    const base = u.origin + u.pathname.replace(/\/?$/, '/');
    const expiresAt = Date.parse(u.searchParams.get('se') || '') || Date.now() + 3600_000;
    return { base, expiresAt, request: (segs) => ({ url: base + segs.map(encodeSeg).join('/') + u.search, headers: {} }) };
  },
};

// ── sessions, limits ─────────────────────────────────────────────────────────────────────────────

const sessions = new Map();   // `${vendor}/${id}` → { promise, value?, failedAt?, error? }
let fetchImpl = (...a) => fetch(...a);

/** Renewed this long before the key expires: a tenth of its lifetime, between 1 and 30 minutes. */
const margin = (s) => Math.max(60_000, Math.min(30 * 60_000, (s.expiresAt - (s.fetchedAt || Date.now())) / 10));

async function session(vendor, id, { force = false } = {}) {
  const k = `${vendor}/${id}`;
  const cur = sessions.get(k);
  const now = Date.now();
  if (!force && cur) {
    if (cur.value && now < cur.value.expiresAt - margin(cur.value)) return cur.value;
    if (cur.error && now - cur.failedAt < LIMITS.failTtlMs) throw cur.error;
    if (cur.pending) return cur.pending;
  }
  if (force && cur?.pending) return cur.pending;
  const rec = recordOf(vendor, id);
  if (!rec) throw Object.assign(new Error(`no ${vendor} share "${id}" in VENDOR_SHARES_FILE`), { status: 404 });
  const entry = { pending: null };
  entry.pending = RESOLVERS[vendor](id, rec, fetchImpl).then(
    (v) => { v.fetchedAt = Date.now(); sessions.set(k, { value: v }); return v; },
    (e) => { const err = Object.assign(new Error(e.message), { status: 502 }); sessions.set(k, { error: err, failedAt: Date.now() }); throw err; },
  );
  sessions.set(k, entry);
  return entry.pending;
}

const gates = new Map();   // vendor → { active, queue }
async function gated(vendor, fn) {
  let g = gates.get(vendor);
  if (!g) gates.set(vendor, (g = { active: 0, queue: [] }));
  if (g.active >= LIMITS.maxInFlight) {
    if (g.queue.length >= LIMITS.maxQueued) throw Object.assign(new Error(`${vendor}: too many requests waiting`), { status: 503 });
    await new Promise((resolve) => g.queue.push(resolve));
  } else g.active++;
  try { return await fn(); }
  finally { const next = g.queue.shift(); if (next) next(); else g.active--; }
}

async function fetchUpstream(s, segs) {
  const { url, headers } = s.request(segs);
  const r = await fetchImpl(url, { headers, signal: AbortSignal.timeout(LIMITS.tileTimeoutMs) });
  const len = Number(r.headers.get('content-length'));
  if (len > LIMITS.maxBytes) throw Object.assign(new Error('upstream answer too large'), { status: 502 });
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > LIMITS.maxBytes) throw Object.assign(new Error('upstream answer too large'), { status: 502 });
  return { status: r.status, type: r.headers.get('content-type') || 'application/octet-stream', buf };
}

// ── tileset rewriting ────────────────────────────────────────────────────────────────────────────

/** Absolute URIs that point into the dataset become this route; relative ones already resolve against it. */
function rewriteTree(node, base, routeBase) {
  if (!node || typeof node !== 'object') return;
  const fix = (uri) => {
    if (typeof uri !== 'string' || !/^https?:\/\//i.test(uri)) return uri;
    const plain = uri.split(/[?#]/)[0];
    return plain.startsWith(base) ? routeBase + plain.slice(base.length) : uri;
  };
  const c = node.content;
  if (c && typeof c === 'object') { if ('uri' in c) c.uri = fix(c.uri); else if ('url' in c) c.url = fix(c.url); }
  for (const x of node.contents || []) if (x && typeof x === 'object' && 'uri' in x) x.uri = fix(x.uri);
  const sub = node.implicitTiling?.subtrees;
  if (sub && typeof sub.uri === 'string') sub.uri = fix(sub.uri);
  for (const ch of node.children || []) rewriteTree(ch, base, routeBase);
}

// ── the route ────────────────────────────────────────────────────────────────────────────────────

export async function handleVendorShare(req, res, u) {
  if (!u.pathname.startsWith(VENDOR_PATH_PREFIX)) return false;
  const m = /^\/vendor\/([a-z0-9]+)\/([^/]+)\/(.+)$/.exec(u.pathname);
  if (!m) { sendErr(res, 400, 'expected /vendor/<pix4d|dronedeploy|itwin>/<id>/<path>'); return true; }
  const [, vendor, rawId, rest] = m;
  let id;
  try { id = decodeURIComponent(rawId); } catch { id = ''; }
  if (!VENDORS.includes(vendor)) { sendErr(res, 404, `unknown vendor "${vendor}" (pix4d, dronedeploy, itwin)`); return true; }
  if (!ID_RE.test(id)) { sendErr(res, 400, 'bad share id'); return true; }
  const segs = relSegments(rest);
  if (!segs) { sendErr(res, 400, 'bad path'); return true; }
  if (!vendorShares()) { sendErr(res, 404, 'vendor shares are not configured here (VENDOR_SHARES_FILE)'); return true; }

  try {
    let s = await session(vendor, id);
    let up = await gated(vendor, () => fetchUpstream(s, segs));
    // A key revoked or rotated before its stated expiry: fetch a new one, once.
    if (up.status === 401 || up.status === 403) {
      s = await session(vendor, id, { force: true });
      up = await gated(vendor, () => fetchUpstream(s, segs));
    }
    const name = segs[segs.length - 1];
    if (up.status === 200 && (/json/i.test(up.type) || /\.json$/i.test(name))) {
      let json = null;
      try { json = JSON.parse(up.buf.toString('utf8')); } catch { /* not JSON after all */ }
      if (json && json.asset && json.root) {
        const fixed = repairTileset(json);
        if (fixed.repairs.length) {
          json = fixed.tileset;
          json.asset.extras = { ...(json.asset.extras || {}), repaired: summarise(fixed.repairs) };
        }
        json.asset = passThroughAsset(json.asset, 'vendor-share');
        rewriteTree(json.root, s.base, `${VENDOR_PATH_PREFIX}${vendor}/${encodeURIComponent(id)}/`);
        stampName(json, firstName(nameParam(u.searchParams), tilesetOwnName(json), name.replace(/\.json$/i, '')));
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600', ...CORS });
        res.end(JSON.stringify(json));
        return true;
      }
    }
    res.writeHead(up.status, { 'Content-Type': up.type, ...(up.status === 200 ? { 'Cache-Control': 'public, max-age=3600' } : {}), ...CORS });
    res.end(up.buf);
  } catch (e) {
    const status = e.status || (e.name === 'TimeoutError' || e.name === 'AbortError' ? 504 : 502);
    sendErr(res, status, `vendor share ${vendor}/${id}: ${e.message}`);
  }
  return true;
}

export const __test = {
  relSegments, encodeSeg, rewriteTree, sessions, gates,
  setFetch(f) { fetchImpl = f; },
  reset() {
    sessions.clear(); gates.clear(); filed = { path: null, mtimeMs: -1, checkedAt: 0, data: null }; fetchImpl = (...a) => fetch(...a);
    Object.assign(LIMITS, { keyTimeoutMs: 15_000, tileTimeoutMs: 30_000, failTtlMs: 60_000, maxInFlight: 16, maxQueued: 256 });
  },
  LIMITS,
};
