/**
 * lcc2-live.js — live **XGRIDS LCC2 → OGC 3D Tiles** middleware (on-the-fly, one chunk file per group of tiles).
 *
 * An LCC2 scene is a JSON manifest (`*.lcc2`) beside a `data/3dgs/` folder of chunk files. The manifest holds the whole
 * tree with a bounding box per node, and each node names a run of splats in one chunk: so the tileset is built from
 * the manifest alone (lcc-to-3dtiles/src/lcc2Manifest.js, where the mapping is described), and a tile is rows
 * [start, start+count) of its chunk.
 *
 *   GET /stream/tileset.json?format=lcc2&url=<….lcc2>
 *   GET /stream/tile/<file>_<start>_<count>.glb?format=lcc2&url=<….lcc2>   (run encoded in the name)
 *
 * It is its own adapter and not a branch of lcc-live.js because the two share a frame and nothing of the layout: LCC
 * range-reads 32-byte splats out of one data.bin by index.bin, LCC2 reads a tree of bundled SOG chunks. What LCC2 does
 * share is used as it is: LCC's georeferencing and upright transform (core), and streamed SOG's chunk decode, chunk
 * cache and range → GLB (sog-live.js), a chunk being a SOG either way.
 *
 * A chunk is a bundled `.sog` (a ZIP). Unless `&sh=` asks for harmonics, its `shN_*` planes are not in the tiles, so
 * they are not downloaded: the ZIP's
 * directory is read from the file's last bytes, then the span of the planes that are needed (sogBundle.js). A `.spz` or
 * `.ply` chunk (the whitepaper's other two types; LCC Studio writes SPZ too) is downloaded whole and decoded by
 * splat-transform's reader into the same table (sogChunk.js), so the tiles are cut the same way.
 *
 * A scene published as one ZIP (XGRIDS' own samples: `<Name>/<Name>.lcc2` beside `<Name>/data/3dgs/*.sog`) is read
 * where it lies, never downloaded whole: `url` ends in `.zip`, its directory is read from its end (remote-zip.js, the
 * reader the LCC zips use), the manifest is the `*.lcc2` entry, and each chunk is its own entry, read by
 * one range request when a tile first needs it and inflated alone (the samples DEFLATE every entry, a few MB each).
 * A chunk read so is whole, its shN planes with it: they are in the same deflated entry, so there is no skipping them.
 *
 *   GET /stream/tileset.json?format=lcc2&url=<….zip>
 */
import { memoizeAsync, fetchSource as fetchBuf, requestSource, shParam } from '../core/index.js';
import { readRange } from './range-getter.js';
import { parseLcc2, lcc2Tileset as buildTileset } from '../lcc-to-3dtiles/src/lcc2Manifest.js';
import { bundledSogFiles, withShN, withoutShN } from '../sog-to-3dtiles/src/sogBundle.js';
import { decodeSplatFile } from '../sog-to-3dtiles/src/sogChunk.js';
import { cachedChunk, decodeSogFiles, sogRangeGlb, shChunkKey, shChunkLimit } from './sog-live.js';
import { remoteZipFileSystem } from './remote-zip.js';

// What is asked of a chunk first: its end, where the ZIP directory is and, in the bundles seen, meta.json too.
const TAIL_BYTES = 64 * 1024;

// Per-URL context: the parsed manifest and a small LRU of decoded chunks. memoizeAsync caches FAILURES too (cache.js).
export const isZipUrl = (url) => /\.zip$/i.test(new URL(url).pathname);
/** The manifest entry of a zipped scene: the `*.lcc2` nearest the archive's root. */
export const zipManifestName = (names) => names.filter((n) => /\.lcc2$/i.test(n)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))[0];

const getCtx = memoizeAsync(async (url) => {
  let zip = null, text;
  if (isZipUrl(url)) {
    const zfs = await remoteZipFileSystem(url), name = zipManifestName(zfs.names);
    if (!name) throw new Error(`lcc2-live: no *.lcc2 manifest in ${url}`);
    zip = { zfs, base: name.slice(0, name.lastIndexOf('/') + 1) };
    text = (await zfs.getFullDecompressed(name)).toString('utf8');
  } else text = (await fetchBuf(url)).toString('utf8');
  const manifest = parseLcc2(text);
  console.log(`[lcc2-live] ${url} → ${manifest.files.length} ${manifest.splatType} chunk files, ${manifest.totalLevels} LODs, ${manifest.totalSplats} splats${manifest.meta.epsg ? ` (EPSG:${manifest.meta.epsg})` : ' (local upright, no EPSG)'}`);
  return { url, manifest, zip, chunks: new Map() };           // chunks: file index → promise of the decoded table (LRU)
});

/** The files of one bundled chunk, by name, without its shN planes unless `sh`: the tail, then the spans still missing. */
async function fetchBundle(url, sh = 0) {
  const keep = sh > 0 ? withShN : withoutShN;
  const { status, headers, body } = await requestSource(url, { headers: { Range: `bytes=-${TAIL_BYTES}` }, ok: (s) => (s >= 200 && s < 300) || s === 416 });
  // A 200 is a bundle no longer than the tail (a host that ignores Range for a longer one is refused: core/source-fetch.js),
  // which is then all there is to read. One that refuses a suffix range (416), or does not say how long the file is, is
  // asked for the whole bundle.
  const total = status === 206 ? Number(headers.get('content-range')?.match(/\/(\d+)\s*$/)?.[1]) : status === 416 ? NaN : body.length;
  if (!Number.isFinite(total)) { const whole = await fetchBuf(url); return bundledSogFiles(whole, whole.length, undefined, keep); }
  // The spans missing from the tail are asked for together, through the bundle's shared getter (range-getter.js): the
  // planes that are kept are merged into one read where the shN planes between them are small, left out where they are not.
  return bundledSogFiles(body, total, (begin, length) => readRange(url, begin, length), keep);
}

// A chunk backs many tiles (Tunis: 570 tiles in 140 chunks), so its decode is cached as an in-flight promise, like sog-live's.
// A bundled SOG is read in part and decoded as streamed SOG's chunks are (on a tile worker when there are any); an SPZ or
// PLY chunk is read whole and decoded on this thread.
const getChunkTable = (ctx, file, sh = 0) => cachedChunk(ctx.chunks, shChunkKey(file, sh), async () => {
  const name = ctx.manifest.files[file].split('/').pop();
  if (ctx.zip) {
    // one entry of the scene's ZIP: one range read of its compressed bytes, inflated alone
    const buf = await ctx.zip.zfs.getFullDecompressed(zipEntryName(ctx, file));
    if (/\.(spz|ply)$/i.test(name)) return decodeSplatFile(buf, name);
    return decodeSogFiles(new Map(Object.entries(await bundledSogFiles(buf, buf.length, undefined, sh > 0 ? withShN : withoutShN))), sh);
  }
  const url = chunkUrl(ctx, file);
  if (/\.(spz|ply)$/i.test(name)) return decodeSplatFile(await fetchBuf(url), name);
  return decodeSogFiles(new Map(Object.entries(await fetchBundle(url, sh))), sh);
}, shChunkLimit(sh));
// A chunk's entry in a zipped scene: its path relative to the manifest's folder, `./` and `../` resolved.
function zipEntryName(ctx, file) {
  const parts = [];
  for (const p of (ctx.zip.base + ctx.manifest.files[file]).split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return parts.join('/');
}
// Chunk paths are relative to the manifest; its query string (a signed URL's token) is carried over to them.
function chunkUrl(ctx, file) {
  const u = new URL(ctx.manifest.files[file], ctx.url);
  u.search = new URL(ctx.url).search;
  return u.href;
}

// Pure builders for the /stream dispatcher.
export const lcc2TileRe = /^\d+_\d+_\d+$/;
// hierarchy/prefetch are no-ops (the whole tree is in the manifest: cache=none ≡ cache=hierarchy). `centroids` → POINTS preview.
export async function lcc2Tileset(url, opts = {}) {
  const { manifest } = await getCtx(url);
  const enc = encodeURIComponent(url);
  return buildTileset(manifest, (run) => `tile/${run.file}_${run.start}_${run.count}.glb?url=${enc}`, { centroids: !!opts.centroids, tag: 'lcc2-live', density: opts.geRule === 'density' }).tileset;
}

/** The parsed manifest (a plain one, or the one inside a zipped scene): for the source listings (aggregate-sources-stats.mjs). */
export async function lcc2Manifest(url) { return (await getCtx(url)).manifest; }

export async function lcc2Tile(url, key, opts = {}) {
  const [file, start, count] = key.split('_').map(Number);
  const ctx = await getCtx(url);
  if (!ctx.manifest.files[file] || file === ctx.manifest.envFile) return null;
  const sh = opts.centroids ? 0 : shParam(opts.sh);
  return sogRangeGlb(await getChunkTable(ctx, file, sh), start, count, opts.centroids, sh);
}
