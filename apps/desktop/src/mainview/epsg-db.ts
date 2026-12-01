/**
 * The whole EPSG database for the CRS fields: every code with its name and WKT, from @developmentseed/epsg (the EPSG
 * dataset as WKT, 316 KB gzipped, served with the view and read once, on the first CRS field opened). It names and
 * finds any code; proj4 strings come from packages/core/epsg.js (common codes) or, failing that, from epsg.io.
 */
import loadEPSG from '@developmentseed/epsg/all';
import csvUrl from '@developmentseed/epsg/all.csv.gz?url';

export interface DbEntry { code: string; name: string; norm: string }

let index: DbEntry[] | null = null;
let byCode: Map<number, string> | null = null;
let loading: Promise<void> | null = null;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ');

/** Read the database (once); resolves when names and WKT are known. */
export function loadEpsgDb(): Promise<void> {
  loading ??= loadEPSG(csvUrl).then((m) => {
    byCode = m;
    index = [...m].map(([n, wkt]) => {
      const name = /^\w+\["([^"]+)"/.exec(wkt)?.[1] ?? '';
      return { code: `EPSG:${n}`, name, norm: ` ${norm(name)} ` };
    });
  }).catch(() => { loading = null; });   // asked again next time
  return loading;
}

export const epsgDbReady = () => !!index;
/** The name of a code, '' while the database is not read or it does not know the code. */
export const dbName = (code: string) => { const w = byCode?.get(Number(code)); return w ? /^\w+\["([^"]+)"/.exec(w)?.[1] ?? '' : ''; };
export const dbWkt = (code: string) => byCode?.get(Number(code)) ?? '';

/** Codes whose name has every word of the query at the start of one of its words, or whose number starts with it. */
export function searchEpsgDb(query: string, limit = 60, skip: Set<string> = new Set()): DbEntry[] {
  if (!index) return [];
  const words = norm(query).split(' ').filter((w) => w && w !== 'epsg');
  if (!words.length) return [];
  const hits: DbEntry[] = [];
  for (const e of index) {
    if (skip.has(e.code)) continue;
    const code = e.code.slice(5);
    if (words.every((w) => e.norm.includes(` ${w}`) || (w.length >= 3 && /^\d+$/.test(w) && code.startsWith(w)))) hits.push(e);
    if (hits.length >= limit) break;
  }
  return hits;
}
