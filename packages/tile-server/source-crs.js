/**
 * source-crs.js — the CRS a dataset names by code, as a definition proj4 reads, for the sources that give nothing else: the
 * `SRS` of a 3MX or an OSGB export (`EPSG:2263`, or `EPSG:2263+6360` with a vertical CRS), the `wkid` of an I3S layer.
 *
 * proj4 knows two EPSG codes and core/epsg.js a few dozen families; a dataset can name any. A code met for the first time
 * is asked from epsg.io (the code and nothing else), once per process.
 */
import proj4 from 'proj4';
import { crsDefinition, verticalUnitOf, fetchSource, memoizeAsync } from '../core/index.js';

const lookUp = memoizeAsync(async (code) => {
  const def = (await fetchSource(`https://epsg.io/${code}.proj4`, { timeoutMs: 8000, attempts: 1 })).toString('utf8').trim();
  if (!def.startsWith('+proj')) throw new Error(`no proj4 definition for EPSG:${code}`);
  return def;
});

/**
 * @param {string} srs `EPSG:<n>`, `EPSG:<horizontal>+<vertical>`, or a definition (WKT, a proj string), returned as it is
 * @returns {Promise<{crs:string, zUnit:number}>} `zUnit`: metres per unit of height, 1 when `srs` states none
 * @throws when the code has no definition here nor at epsg.io
 */
export async function sourceCrs(srs, { define = lookUp } = {}) {
  const text = String(srs).trim(), m = /^EPSG\s*:\s*(\d+)(?:\s*\+\s*(?:EPSG\s*:\s*)?(\d+))?/i.exec(text);
  if (!m) return { crs: text, zUnit: verticalUnitOf(text) ?? 1 };
  const code = `EPSG:${m[1]}`;
  let crs = crsDefinition(code);
  if (crs === code) try { proj4(code); } catch { crs = await define(+m[1]); }
  return { crs, zUnit: verticalUnitOf(m[2] ? `${code}+${m[2]}` : code) ?? verticalUnitOf(crs) ?? 1 };
}
