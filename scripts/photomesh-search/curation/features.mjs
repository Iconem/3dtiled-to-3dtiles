/**
 * features.mjs — what the review reads of each entry: its set, kind, footprint size, and the title, owner, organisation,
 * summary, description and tags of its portal item (items.jsonl, orgs.jsonl) when it is hosted on ArcGIS.
 */
import path from 'node:path';
import { here, allEntries, urlKey, serviceRoot, readJsonl } from './lib.mjs';
import { orgIdOf } from './agol-orgs.mjs';

const M = 111320;
/** Longer and shorter side of the baked footprint (its bounding box), in metres; from the sphere when there is no outline. */
export function sizeOf(bounds) {
  const fp = bounds?.footprint;
  if (Array.isArray(fp) && fp.length >= 3) {
    const ring = Array.isArray(fp[0][0]) ? fp.flat() : fp;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const w = (x1 - x0) * M * Math.cos(((y0 + y1) / 2) * Math.PI / 180), h = (y1 - y0) * M;
    return { long: Math.max(w, h), short: Math.min(w, h), centre: [(x0 + x1) / 2, (y0 + y1) / 2], from: 'footprint' };
  }
  const r = bounds?.sphere?.[3] ?? (bounds?.box ? Math.hypot(...bounds.box.slice(3, 6)) : null);
  return r ? { long: 2 * r / Math.SQRT2, short: null, centre: null, from: 'sphere' } : { long: null, short: null, centre: null, from: null };
}
const KIND = { 'buildings-3d': 'buildings', plateau: 'buildings', 'splats-world': 'splat', funes: 'splat', 'esri-pointclouds': 'pointcloud', 'esri-pointclouds-intensity': 'pointcloud',
  'pointclouds-world': 'pointcloud', 'japan-pointclouds': 'pointcloud', 'lidar-usa': 'pointcloud', 'lidar-usa-regional': 'pointcloud', flai: 'pointcloud' };
export function features() {
  const items = new Map(readJsonl(path.join(here, 'items.jsonl')).map((r) => [r.key, r]));
  const orgs = new Map(readJsonl(path.join(here, 'orgs.jsonl')).map((r) => [r.orgId, r]));
  return allEntries().map(({ set, e }) => {
    const key = urlKey(e.url), rec = serviceRoot(e.url) ? items.get(key) : null, it = rec?.item ?? null;
    const orgId = orgIdOf(e.url), org = orgs.get(orgId);
    const kind = KIND[set] ?? (/splat/i.test(`${e.name} ${it?.typeKeywords ?? ''}`) ? 'splat' : /PointCloud/.test(`${it?.typeKeywords ?? ''}`) || e.pointAttributes || ['ept', 'copc', 'potree'].includes(e.format) ? 'pointcloud' : 'mesh');
    return { set, e, key, arcgis: !!serviceRoot(e.url), rec, it, orgId, org: org?.name ?? null, kind, size: sizeOf(e.bounds),
      host: (() => { try { return new URL(e.url.replace(/^.*[?&]url=/, (m) => (m.includes('url=') ? '' : m))).host; } catch { return ''; } })() };
  });
}
