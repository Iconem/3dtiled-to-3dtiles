/**
 * buildings/timeatlas-heights.js — heights for Time Atlas' 2024 footprints of Venice, which carry none.
 *
 * Time Atlas holds one record per building in the dataset `venice-contemporary-cloudpoints`, measured from an aerial
 * point cloud: `max_height`, `mean_height`, an area, a volume, sometimes a name. A record does not name its
 * footprint; it names a point of interest, and the points of interest are served as vector tiles. So the join is by
 * place, not by id:
 *
 *   1. the records, once: one request for the whole dataset (7,334 records, 2 MB gzipped), kept on disk for 30 days.
 *      One page, because the API's pages overlap when the list is read in several (4 pages of 2,000 gave 6,035
 *      distinct records of 7,334);
 *   2. per building tile, the points of interest of that tile: one request;
 *   3. a point's heights go to the footprint it lies in (footprints.js joinPoints).
 *
 * That is two requests per building tile, the footprints and the points. A join by id would take a request per
 * building: record, observation, footprint. When either read fails the tile is built with the default height.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Pbf from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { fetchPublic } from './xyz-source.js';

const DATASET = 'venice-contemporary-cloudpoints';
const API = 'https://api.timeatlas.eu/v1';
const RECORDS_MS = 30 * 24 * 3600 * 1000;
const PAGE = 10000;   // the most the API gives in one page (20000 is answered 400)
const cacheDir = () => process.env.BUILDINGS_CACHE_DIR || fileURLToPath(new URL('../../../.local/buildings-cache/', import.meta.url));

/** What a building's record says, slimmed: { [point of interest id]: [max_height, mean_height, name] }. */
export function slimRecords(items) {
  const out = {};
  for (const r of items ?? []) {
    const m = r?.metadata ?? {}, max = Number(m.max_height), mean = Number(m.mean_height);
    if (!(max > 0) && !(mean > 0)) continue;
    const name = typeof m.aulic_name === 'string' && !/^unknown/i.test(m.aulic_name) ? m.aulic_name : '';
    for (const poi of r.has_points_of_interest ?? []) out[poi] = [max > 0 ? max : mean, mean > 0 ? mean : max, name];
  }
  return out;
}

let records = null;   // Promise<{ [poi]: [max, mean, name] }>
/** The dataset's records by point of interest: from disk when younger than 30 days, else read from Time Atlas. */
export function heightRecords() {
  records ??= (async () => {
    const file = path.join(cacheDir(), `timeatlas-${DATASET}.json`);
    try {
      const kept = JSON.parse(await readFile(file, 'utf8'));
      if (Date.now() - kept.at < RECORDS_MS && kept.byPoi && Object.keys(kept.byPoi).length) return kept.byPoi;
    } catch { /* not there, or not readable: read it again */ }
    const body = await fetchPublic(`${API}/historical-records?dataset_slug=${DATASET}&per_page=${PAGE}&page=1`, { limit: 64 * 1024 * 1024, timeoutMs: 60_000, accept: 'application/json' });
    const list = body ? JSON.parse(new TextDecoder().decode(body)) : null;
    const byPoi = slimRecords(list?.items);
    if (!Object.keys(byPoi).length) throw new Error('Time Atlas answered no height record');
    if (list.total > list.items.length) console.warn(`[buildings] Time Atlas heights: ${list.items.length} of ${list.total} records came in one page; the rest get the default height`);
    try { await mkdir(cacheDir(), { recursive: true }); await writeFile(file, JSON.stringify({ at: Date.now(), dataset: DATASET, byPoi })); }
    catch (e) { console.warn(`[buildings] Time Atlas heights not kept on disk: ${e.message}`); }
    return byPoi;
  })();
  records.catch(() => { records = null; });
  return records;
}

/** The points of interest of a vector tile whose record is known, as { x, y (fractions of the tile), props }. */
export function heightPoints(bytes, byPoi) {
  const hits = new VectorTile(new Pbf(bytes)).layers.hits;
  const out = [];
  if (!hits) return out;
  for (let i = 0; i < hits.length; i++) {
    const f = hits.feature(i), rec = byPoi[f.properties._id];
    if (!rec || f.type !== 1) continue;
    const p = f.loadGeometry()[0]?.[0];
    if (!p) continue;
    out.push({ x: p.x / hits.extent, y: p.y / hits.extent, props: { max_height: rec[0], mean_height: rec[1], ...(rec[2] ? { '@name': rec[2] } : {}) } });
  }
  return out;
}

/** The heights to join to the footprints of tile z/x/y; null when Time Atlas does not answer. */
export async function timeAtlasHeightPoints(z, x, y) {
  try {
    const [byPoi, tile] = await Promise.all([heightRecords(), fetchPublic(`${API}/mvt/poi/${z}/${x}/${y}?dataset_slug=${DATASET}`)]);
    return tile ? heightPoints(tile, byPoi) : [];
  } catch (e) {
    console.warn(`[buildings] Time Atlas heights for ${z}/${x}/${y}: ${e.message}; the default height is used`);
    return null;
  }
}

/** For tests: forget the records read. */
export const forgetHeightRecords = () => { records = null; };
