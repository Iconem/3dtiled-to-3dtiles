/**
 * tileset-json-cache.js — the finished tileset JSON a streamed source answers, kept in memory with its gzip.
 *
 * One store for every streaming route: /stream (the formats whose tree does not grow as a lazy hierarchy loads, and
 * COPC, Potree or EPT with cache=hierarchy; stream-live.js) and /3dtiles-tools?tool=upgrade (each tileset.json of a
 * remote 3D Tiles source, a document read whole; 3dtiles-tools-live.js). Same budget, same hour, same headers.
 * Tiles are never kept here: they go out with Cache-Control, and the client's HTTP cache keeps them.
 */
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { fillNameSlot, withoutNameParam } from './tileset-name.js';
const gzipAsync = promisify(gzip);
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

// Tiles, subtrees and the tilesets kept below may be cached by the client (and a proxy) for an hour: a tile asked for
// again after the client evicted it is then not fetched, decoded and encoded once more. A source rewritten in place
// shows its old tiles for up to that long.
export const MAX_AGE = 3600;
export const CACHED = { 'Cache-Control': `public, max-age=${MAX_AGE}` };

// `&name=` is not part of the key: it changes two strings of the answer and nothing of the tree. The text is kept
// with a stand-in where the name goes (NAME_SLOT) and each request fills in its own (the source's name by default),
// so a dataset opened with and without a name, or under two names, is still built and kept once.
export const tilesetJson = new Map();   // query without name → { text, name, gz: Map name → Promise, at }; insertion order = age
const TILESET_JSON_BYTES = 128 * 1024 * 1024;
let tilesetJsonBytes = 0;
export const tilesetJsonKey = (sp) => withoutNameParam(sp).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('&');
export function keepTilesetJson(key, text, name) {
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
export function keptTilesetJson(key) {
  const e = tilesetJson.get(key);
  if (e && Date.now() - e.at > MAX_AGE * 1000) { tilesetJson.delete(key); tilesetJsonBytes -= e.text.length; return null; }
  return e ?? null;
}
const GZ_NAMES = 8;              // gzipped answers kept per tileset, one per name it was asked under
export async function sendTilesetJson(req, res, entry, cacheable, asked = null) {
  const name = asked ?? entry.name;
  const base = { 'Content-Type': 'application/json', ...CORS, ...(cacheable ? CACHED : {}), Vary: 'Accept-Encoding' };
  if (entry.text.length > 1024 && /\bgzip\b/.test(req?.headers?.['accept-encoding'] || '')) {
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
