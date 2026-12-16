/**
 * gltf-live.js — on-the-fly **glTF-Transform pipeline** over an existing 3D Tiles tileset.
 *
 * The generic per-tile transform tool (see README "Factory / composability"). Proxies an explicit
 * tileset and runs a glTF-Transform op chain on EACH tile GLB as it's requested — today the
 * **decompress** ops (Draco / EXT_meshopt / KTX2→PNG), tomorrow encode/simplify ops. Streaming model
 * like `/3dtiles-tools`: the tileset JSON is rewritten once (cheap), tiles transformed on demand.
 *
 *   GET /gltf/tileset.json?url=<tileset.json URL>&ops=decompress
 *   GET /gltf/tile.glb?url=<absolute tile GLB URL>&ops=decompress
 *
 * `ops` = comma list: `decompress` (= draco+meshopt+ktx) | `draco` | `meshopt` | `ktx`.
 * `tex` = what KTX2 textures become: `jpg` (default, the fastest encode) | `webp` (smallest) | `png` | `ktx2` (kept
 * as they are, for clients that read KTX2: re-encoding textures is most of the cost of a decode).
 * A tile with nothing to decode is passed on untouched; with TILED_WORKERS the decode runs on a tile worker.
 * Works on explicit and implicit tilesets: the `{level}/{x}/{y}/{z}` of an implicit one stay literal inside `url=`, so
 * the client fills them in as it would on the source (tileset-uris.js). Two more routes pass on what such a tileset names:
 *   GET /gltf/subtree.subtree?url=<absolute subtree URL>      GET /gltf/schema.json?url=, /gltf/buffer.bin?url=
 */
import { decompressTile, sendJson, sendGlb, sendErr, CORS } from '../core/index.js';
import { encodeTemplate, mapSubtreeUris, mapTilesetUris, resolveUri } from './tileset-uris.js';
import { nameParam, tilesetOwnName, nameFromTilesetUrl, formatName, firstName, stampName } from './tileset-name.js';

const opsToOpts = (ops, tex) => {
  const set = new Set((ops || 'decompress').split(',').map(s => s.trim()));
  const texFormat = (tex === 'png' || tex === 'jpg' || tex === 'webp' || tex === 'ktx2') ? tex : 'jpg';   // KTX2 → jpg (default) | png | webp | kept
  if (set.has('decompress')) return { draco: true, meshopt: true, ktx: true, texFormat };
  return { draco: set.has('draco'), meshopt: set.has('meshopt'), ktx: set.has('ktx'), texFormat };
};

async function fetchBuf(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`fetch ${url} → ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// A tileset's addresses → through /gltf: a nested tileset as another tileset, a tile as a tile, and an implicit tiling's
// subtrees and a metadata schema as they are (they are only passed on, so that a source without CORS can be read).
// The names end as the clients expect: 3DTilesRendererJS picks a file's loader by the extension of its path.
const through = (abs, kind, qs) => {
  const name = kind === 'subtree' ? 'subtree.subtree' : kind === 'schema' ? 'schema.json' : /\.json$/i.test(abs.split(/[?#]/)[0]) ? 'tileset.json' : 'tile.glb';
  return `${name}?url=${encodeTemplate(abs)}${kind === 'content' ? `&${qs}` : ''}`;
};

const PASSED_ON = { '/gltf/subtree.subtree': 'application/octet-stream', '/gltf/buffer.bin': 'application/octet-stream', '/gltf/schema.json': 'application/json' };

export async function handleGltf(req, res, u) {
  if (!u.pathname.startsWith('/gltf/')) return false;
  const url = u.searchParams.get('url');
  const ops = u.searchParams.get('ops') || 'decompress';
  const tex = u.searchParams.get('tex') || 'jpg';            // KTX2 output: jpg (default) | webp | png | ktx2 (kept)
  const qs = `ops=${encodeURIComponent(ops)}&tex=${encodeURIComponent(tex)}`;
  if (!url) { sendErr(res, 400, 'missing ?url='); return true; }

  try {
    if (u.pathname === '/gltf/tileset.json') {
      const ts = JSON.parse((await fetchBuf(url)).toString('utf8'));
      mapTilesetUris(ts, (uri, kind) => through(resolveUri(uri, url), kind, qs));
      // named after `&name=`, else as the tileset it reads names itself, else from that tileset's address
      if (ts.asset && ts.root) stampName(ts, firstName(nameParam(u.searchParams), tilesetOwnName(ts), nameFromTilesetUrl(url), formatName()));
      sendJson(res, ts);
      return true;
    }
    if (u.pathname === '/gltf/tile.glb') {
      sendGlb(res, await decompressTile(await fetchBuf(url), opsToOpts(ops, tex)));
      return true;
    }
    if (PASSED_ON[u.pathname]) {
      let buf = await fetchBuf(url);
      if (u.pathname === '/gltf/subtree.subtree') buf = mapSubtreeUris(buf, (uri) => `buffer.bin?url=${encodeURIComponent(resolveUri(uri, url))}`);
      res.writeHead(200, { 'Content-Type': PASSED_ON[u.pathname], ...CORS }); res.end(buf);
      return true;
    }
    sendErr(res, 404, 'not found');
  } catch (e) {
    console.error('[gltf-live]', e.message);
    if (!res.headersSent) sendErr(res, 500, e.message); else res.end();
  }
  return true;
}
