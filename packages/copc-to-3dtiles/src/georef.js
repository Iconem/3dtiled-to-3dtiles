/**
 * georef.js  (copc-to-3dtiles)
 *
 * The root transform of a converted COPC, from the WKT CRS of the file: core's georefFromCrs at the dataset origin, with
 * the vertical unit the WKT advertises and the geoid when its heights are above sea level, so that a prebuilt COPC and
 * the live /stream one (tile-server/copc-live.js) land in exactly the same place.
 *
 * The copc library exposes VLR metadata (userId, recordId, contentOffset,
 * contentLength) but not the raw VLR data bytes.  We read them directly
 * from the file when needed.
 */

import fs    from 'fs/promises';
import { georefFromCrs, ecefToLlh } from '../../core/geo.js';
import { geoidHeight, wktHeightsAreGravity } from '../../core/geoid.js';

/**
 * Read the WKT string from the LASF_Projection/2112 VLR directly from the LAZ file, whole: a compound CRS's vertical part
 * says the unit of the heights and whether they are above sea level.
 */
async function readWktFromFile(filename, copc) {
  // Prefer whatever the library already parsed
  const fromLib = copc.info?.wkt ?? copc.header?.wkt;
  if (fromLib) return fromLib;

  const vlrs = copc.vlrs ?? copc.header?.vlrs ?? [];
  const vlr = vlrs.find(v => v.userId === 'LASF_Projection' && v.recordId === 2112);
  if (!vlr || !vlr.contentOffset || !vlr.contentLength) return null;

  let fh;
  try {
    fh = await fs.open(filename, 'r');
    const buf = Buffer.alloc(vlr.contentLength);
    await fh.read(buf, 0, vlr.contentLength, vlr.contentOffset);
    // Trim null bytes (LAS WKT records are often null-padded)
    return buf.toString('utf8').replace(/\0/g, '').trim() || null;
  } catch (e) {
    console.warn('[georef] Failed to read VLR bytes:', e.message);
    return null;
  } finally {
    // Always close — a throw in fh.read() would otherwise leak the handle.
    if (fh) await fh.close().catch(() => {});
  }
}

/**
 * @param {object}   copc      Copc instance
 * @param {string}   filename  Path to the .copc.laz file
 * @param {number[]} origin    [x, y, z] in dataset CRS (bbox centre)
 * @returns {{ transform: number[]|null, hasGeoref: boolean }}
 */
export async function buildEcefTransform(copc, filename, origin) {
  const wkt = await readWktFromFile(filename, copc);
  if (!wkt) {
    console.warn('[georef] No WKT CRS in COPC VLRs — local coordinate output');
    return { transform: null, hasGeoref: false };
  }
  const transform = georefFromCrs(origin, wkt, 'copc-offline', { undulation: wktHeightsAreGravity(wkt) ? geoidHeight : undefined });
  if (!transform?.every(Number.isFinite)) {
    console.warn('[georef] The CRS gives no position — local coordinate output');
    return { transform: null, hasGeoref: false };
  }
  const [lon, lat, h] = ecefToLlh(transform[12], transform[13], transform[14]);
  console.log(`[georef] lon=${lon.toFixed(6)} lat=${lat.toFixed(6)} h=${h.toFixed(2)} → ECEF [${transform.slice(12, 15).map((v) => v.toFixed(0)).join(',')}]`);
  return { transform, hasGeoref: true };
}
