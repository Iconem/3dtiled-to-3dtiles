/**
 * buildings/source.js — where the footprints come from: Overture Maps' buildings PMTiles, one archive per release
 * (`https://tiles.overturemaps.org/<release>/buildings.pmtiles`, MVT, zooms 5 to 14 with every building attribute).
 *
 *   - the release: the latest one named by Overture's STAC catalog, looked up again every few hours; a release
 *     never changes once published, so tiles of a named release can be cached for good;
 *   - a tile's bytes: one range read (plus the directory reads the pmtiles library caches);
 *   - which tiles exist: read from the archive's directories alone, no tile data. A tile's descendants at one zoom
 *     are a contiguous run of PMTiles ids (ids follow a Hilbert curve), so "is there any building under this tile"
 *     is one range lookup. Low zooms cannot answer it: Overture leaves out a low-zoom tile where buildings are
 *     sparse, although z14 has them.
 *
 * BUILDINGS_PMTILES overrides the URL template (a mirror; `{release}` is replaced), BUILDINGS_RELEASE pins the
 * release used when a request names none.
 */
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { PMTiles, FetchSource, SharedPromiseCache, findTile, zxyToTileId } from 'pmtiles';

const gunzipAsync = promisify(gunzip);

export const FALLBACK_RELEASE = '2026-11-18.0';   // used until the catalog answers, and when it does not
const STAC = 'https://stac.overturemaps.org/catalog.json';
const REFRESH_MS = 6 * 3600 * 1000;
const template = () => process.env.BUILDINGS_PMTILES || 'https://tiles.overturemaps.org/{release}/buildings.pmtiles';

/** The deepest zoom of the archive: the one with every building, at full detail. */
export const MAX_ZOOM = 14;

/** Whether a string looks like an Overture release (`2026-11-18.0`). */
export const isRelease = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}\.\d+$/.test(s);

const latest = { value: null, at: 0, pending: null };
/** The release to use when a request names none: BUILDINGS_RELEASE, else the catalog's latest (refreshed every 6 h). */
export async function latestRelease(fetchImpl = fetch) {
  if (isRelease(process.env.BUILDINGS_RELEASE)) return process.env.BUILDINGS_RELEASE;
  if (latest.value && Date.now() - latest.at < REFRESH_MS) return latest.value;
  latest.pending ??= (async () => {
    try {
      const r = await fetchImpl(STAC, { signal: AbortSignal.timeout(8000) });
      const name = r.ok ? (await r.json()).latest : null;
      if (isRelease(name)) latest.value = name;
    } catch { /* keep what we had */ }
    latest.value ??= FALLBACK_RELEASE;
    latest.at = Date.now(); latest.pending = null;
    return latest.value;
  })();
  // a known release is not held up by the refresh
  return latest.value ?? latest.pending;
}

const decompress = async (buf, compression) => {
  if (compression === 1 || compression === 0) return buf;
  if (compression === 2) { const out = await gunzipAsync(new Uint8Array(buf)); return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength); }
  throw new Error('buildings: PMTiles compression not supported');
};

const archives = new Map();
/** The archive of a release: the pmtiles handle and its header (read once). */
export function archive(release) {
  let a = archives.get(release);
  if (!a) {
    if (!isRelease(release)) throw new Error(`not an Overture release: ${release}`);
    const pm = new PMTiles(new FetchSource(template().replace('{release}', release)), new SharedPromiseCache(200), decompress);
    a = { pm, header: pm.getHeader() };
    a.header.catch(() => archives.delete(release));   // a failed open is tried again
    archives.set(release, a);
    if (archives.size > 4) archives.delete(archives.keys().next().value);
  }
  return a;
}

/** First PMTiles id of a zoom level. */
const zoomBase = (z) => (4 ** z - 1) / 3;

/** The ids, at zoom `at`, of the tiles under (or equal to) z/x/y: [first, end). */
export function descendantIds(z, x, y, at = MAX_ZOOM) {
  const span = 4 ** (at - z);
  const first = zoomBase(at) + (zxyToTileId(z, x, y) - zoomBase(z)) * span;
  return [first, first + span];
}

/** Whether a directory tree holds a tile with an id in [a, b). `dirOf(entry)` reads a directory; null is the root. */
export async function anyIdInRange(dirOf, a, b) {
  const walk = async (entry, depth) => {
    const dir = await dirOf(entry);
    let lo = 0, hi = dir.length - 1, i = 0;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (dir[m].tileId <= a) { i = m; lo = m + 1; } else hi = m - 1; }
    for (; i < dir.length && dir[i].tileId < b; i++) {
      const e = dir[i];
      if (e.runLength > 0) { if (e.tileId + e.runLength > a) return true; }
      else if (depth < 3 && await walk(e, depth + 1)) return true;
    }
    return false;
  };
  return walk(null, 0);
}

const dirReader = (a, header) => (entry) => (entry
  ? a.pm.cache.getDirectory(a.pm.source, header.leafDirectoryOffset + entry.offset, entry.length, header)
  : a.pm.cache.getDirectory(a.pm.source, header.rootDirectoryOffset, header.rootDirectoryLength, header));

const known = new Map();   // "release|z/x/y" → Promise<boolean>
/** Whether any building tile of the deepest zoom lies under z/x/y (z ≤ 14). */
export function hasBuildings(release, z, x, y) {
  const key = `${release}|${z}/${x}/${y}`;
  let p = known.get(key);
  if (!p) {
    p = (async () => {
      const a = archive(release), header = await a.header;
      const [first, end] = descendantIds(z, x, y, Math.min(MAX_ZOOM, header.maxZoom));
      return anyIdInRange(dirReader(a, header), first, end);
    })();
    p.catch(() => known.delete(key));
    known.set(key, p);
    if (known.size > 200_000) known.delete(known.keys().next().value);
  }
  return p;
}

/** The directory entry of one tile ({ offset, length }), or null when the archive has no such tile. */
export async function tileEntry(release, z, x, y) {
  const a = archive(release), header = await a.header;
  if (z < header.minZoom || z > header.maxZoom) return null;
  const id = zxyToTileId(z, x, y), read = dirReader(a, header);
  let entry = null;
  for (let depth = 0; depth <= 3; depth++) {
    const e = findTile(await read(entry), id);
    if (!e) return null;
    if (e.runLength > 0) return e;
    entry = e;
  }
  return null;
}

/** One tile's vector-tile bytes, decompressed, or null when the archive has no such tile. */
export async function tileBytes(release, z, x, y) {
  const e = await tileEntry(release, z, x, y);
  if (!e) return null;
  const a = archive(release), header = await a.header;
  const got = await a.pm.source.getBytes(header.tileDataOffset + e.offset, e.length, undefined, header.etag);
  return new Uint8Array(await decompress(got.data, header.tileCompression));
}
