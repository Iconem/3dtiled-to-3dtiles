/**
 * local-tileset.js — a finished 3D Tiles tileset on this machine (a tiler's output, `3dtiled merge`, an unpacked
 * download), served as a static host would. Nothing is converted.
 *
 *   GET /tiles|/stream|/convert/tileset.json?url=<path of a tileset JSON, or of the folder that holds tileset.json>
 *                               → that JSON, with its name and its placement (&lon=&lat=, &dz=) if asked
 *   GET /local/<absolute path>  → a file beside it. The path is a real one, so that a relative uri, `../` included,
 *                                 resolves as it does on disk.
 *
 * Same gate as any local source (core/source-fetch.js), or the tileset `3dtiled serve` was started with. `/local` answers only
 * for the folders of tilesets opened here, and only for the files a tileset is made of.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORS, detectFormatByName, applyPlacement, applyVerticalOffset, stampGeoreference } from '../core/index.js';
import { localSourcesAllowed } from '../core/source-fetch.js';
import { nameParam, tilesetOwnName, sourceName, formatName, firstName, stampName } from './tileset-name.js';

const octets = 'application/octet-stream';
const TYPES = { '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.b3dm': octets, '.i3dm': octets, '.pnts': octets, '.cmpt': octets,
  '.geom': octets, '.vctr': octets, '.subtree': octets, '.bin': octets, '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ktx2': 'image/ktx2' };

const opened = new Set();                 // folders `/local` may read from
const chosen = new Set();                 // files opened by whoever started the server, whatever the gate says

const under = (file, dir) => { const r = path.relative(dir, file); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
/** The url of a file or folder: `C:\a b\x` → `/local/C%3A/a%20b/x`. */
const localPath = (p) => `/local/${p.split(/[\\/]/).filter(Boolean).map(encodeURIComponent).join('/')}`;
const diskPath = (rest) => { const p = decodeURIComponent(rest); return path.resolve(/^[a-z]:/i.test(p) ? p : `/${p}`); };

/** The tileset JSON a source names, or null when it is not one: `{ file, tileset }`. */
export function readLocalTileset(src) {
  let file;
  try { file = /^file:\/\//i.test(src) ? fileURLToPath(src) : src; } catch { return null; }
  if (!path.isAbsolute(file)) return null;
  try {
    if (fs.statSync(file).isDirectory()) file = path.join(file, 'tileset.json');
    if (!/\.json$/i.test(file) || detectFormatByName(path.basename(file))) return null;       // ept.json, metadata.json… are other formats
    const tileset = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return tileset?.asset && tileset.root ? { file: path.resolve(file), tileset } : null;
  } catch { return null; }
}

/** `3dtiled serve <tileset>`: open it for every client, as the person at the machine asked for it by name. */
export function allowLocalTileset(src) {
  const t = readLocalTileset(src);
  if (t) chosen.add(t.file);
  return t?.file ?? null;
}

/** Relative uris (tiles, subtrees) → `/local/…`. A tileset beside this one, `../x/tileset.json`, opens its folder too. */
function rewrite(node, dir, parent = '') {
  if (Array.isArray(node)) { for (const v of node) rewrite(v, dir, parent); return; }
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if ((k === 'uri' || (k === 'url' && /^contents?$/.test(parent))) && typeof v === 'string' && v && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(v)) {
      if (v.startsWith('../')) { try { opened.add(path.dirname(path.resolve(dir, decodeURIComponent(v.split(/[?#]/)[0])))); } catch { /* a stray % */ } }
      node[k] = `${localPath(dir)}/${v}`;
    } else rewrite(v, dir, k);
  }
}

export async function handleLocalTileset(req, res, u) {
  const plain = (status, text) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...CORS }); res.end(text); return true; };

  if (u.pathname.startsWith('/local/')) {
    let file;
    try { file = diskPath(u.pathname.slice('/local/'.length)); } catch { return plain(400, 'bad path'); }
    const dir = [...opened].find((d) => under(file, d)), type = TYPES[path.extname(file).toLowerCase()];
    if (!dir || !type || path.relative(dir, file).split(path.sep).some((s) => s.startsWith('.'))) return plain(403, 'not a file of a tileset opened here');
    let stat; try { stat = fs.statSync(file); } catch { return plain(404, 'no such file'); }
    if (!stat.isFile()) return plain(404, 'no such file');
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'no-cache', ...CORS });
    if (req.method === 'HEAD') { res.end(); return true; }
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    return true;
  }

  if (!/^\/(tiles|stream|convert)\/tileset\.json$/.test(u.pathname)) return false;
  const src = u.searchParams.get('url');
  if (!src || !['', '3dtiles'].includes(u.searchParams.get('format') ?? '')) return false;
  if (!localSourcesAllowed() && !chosen.size) return false;
  const t = readLocalTileset(src);
  if (!t || !(localSourcesAllowed() || chosen.has(t.file))) return false;
  const { file, tileset } = t, dir = path.dirname(file);
  opened.add(dir);
  rewrite(tileset.root, dir);
  for (const s of tileset.schemaUri ? [tileset] : []) if (!/^([a-z][a-z0-9+.-]*:|\/)/i.test(s.schemaUri)) s.schemaUri = `${localPath(dir)}/${s.schemaUri}`;
  const placed = applyPlacement(tileset.root, u.searchParams, 'local');
  applyVerticalOffset(tileset.root, u.searchParams, 'local');
  if (placed) stampGeoreference(tileset, u.searchParams, placed);
  const stem = /^tileset\.json$/i.test(path.basename(file)) ? path.basename(dir) : sourceName(file);
  stampName(tileset, firstName(nameParam(u.searchParams), tilesetOwnName(tileset), stem, formatName('3dtiles')));
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', ...CORS });
  res.end(JSON.stringify(tileset));
  return true;
}
