/**
 * iconem-local-placement.mjs — an approximate place on the globe for Iconem datasets in a LOCAL frame (scene CRS
 * `local`, no georeference in the files), from what the platform API knows of where they are. Without it such a
 * dataset has its centre at the ECEF origin and /aggregate leaves it out ("no georeference").
 *
 * What the API gives (read 2026-12-09 on api.iconem.com, from the rows scripts/iconem-share-links.mjs already lists):
 *   asset.location         EWKB hex of a Polygon in EPSG:4326: the asset's rectangle on the ground. Most local-frame
 *                          assets have none; where one exists it is the cloud.js box centred on the scene's point.
 *   scene.longitude/latitude   the scene's pin (scene.location_geojson, a Point, sometimes a Polygon)
 *   asset.cloudjs.tightBoundingBox   the Potree cloud's box in its own (local) coordinates
 *
 * The placement is /stream's own `&lon=&lat=&alt=` (core/geo.js applyPlacement): the local frame's origin at that
 * point, its axes east/north/up, no heading. It is written on the manifest entry as `lon`, `lat`, `alt`, which
 * aggregate-live childUrlFor puts on the dataset's /stream URL, plus `placement` saying how it was found, so a client
 * can tell it is approximate:
 *   api-rectangle     the centre of the asset's rectangle
 *   api-scene-point   the scene's pin
 *   api-shared-frame  the box lies inside the box of another dataset of the scene (or project) that is placed, away
 *                     from the origin: both are in one local frame (a detail scan inside a site-wide one), so
 *                     it takes that dataset's placement and keeps where it sits in it. A COPC converted from a Potree
 *                     cloud of the same scene (its name starts with the cloud's) is aligned on the cloud's root box.
 * The centre of the cloud's tight box goes on the point, its bottom on the terrain there (Mapterhorn, ellipsoidal
 * heights; the geoid when the terrain cannot be read). Headings are unknown: north is the frame's +Y.
 */
import { probeEntryBounds } from '../../packages/tile-server/aggregate-live.js';
import { sampleTerrain } from '../../packages/core/terrain.js';
import { geoidHeight } from '../../packages/core/geoid.js';

const A = 6378137, E2 = 6.69437999014e-3, DEG = Math.PI / 180;

/** The outer ring of an EWKB / WKB Polygon (or a MultiPolygon's first polygon) as [[lon, lat], …], or null. */
export function parseEwkbPolygon(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-f]+$/i.test(hex) || hex.length < 18) return null;
  const b = Buffer.from(hex, 'hex');
  let o = 0;
  const geometry = () => {
    const le = b[o] === 1; o += 1;
    const u32 = () => { const v = le ? b.readUInt32LE(o) : b.readUInt32BE(o); o += 4; return v; };
    const f64 = () => { const v = le ? b.readDoubleLE(o) : b.readDoubleBE(o); o += 8; return v; };
    const t = u32();
    let srid = null;
    if (t & 0x20000000) srid = u32();
    const hasZ = Boolean(t & 0x80000000), hasM = Boolean(t & 0x40000000), kind = t & 0xffff;
    const dims = 2 + (hasZ ? 1 : 0) + (hasM ? 1 : 0);
    if (kind === 6) {                                  // MultiPolygon: its first polygon
      if (u32() < 1) return null;
      const first = geometry();
      return first && { ...first, srid: srid ?? first.srid };
    }
    if (kind !== 3) return null;
    if (u32() < 1) return null;
    const n = u32();
    const ring = [];
    for (let i = 0; i < n; i++) { const p = []; for (let d = 0; d < dims; d++) p.push(f64()); ring.push([p[0], p[1]]); }
    return { ring, srid };
  };
  try {
    const g = geometry();
    if (!g || (g.srid != null && g.srid !== 4326) || g.ring.length < 4) return null;
    if (!g.ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90)) return null;
    return g.ring.map(([x, y]) => [+x.toFixed(7), +y.toFixed(7)]);
  } catch { return null; }
}

/** The centre of a ring's lon/lat extent. */
export function ringCentre(ring) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** Metres per degree of longitude and of latitude at `lat` (WGS84). */
export function metresPerDegree(lat) {
  const s = Math.sin(lat * DEG), w = Math.sqrt(1 - E2 * s * s);
  return [DEG * (A / w) * Math.cos(lat * DEG), DEG * A * (1 - E2) / (w * w * w)];
}

/**
 * Where a placed dataset's frame origin goes so that its `anchor` ({ e, n, u }: metres east, north, up of the origin in
 * the placed frame) lands at `target` ([lon, lat]) and `height` (ellipsoidal metres): { lon, lat, alt }.
 */
export function originFor([lon, lat], height, { e, n, u }) {
  const [mx, my] = metresPerDegree(lat);
  return { lon: +(lon - e / mx).toFixed(8), lat: +(lat - n / my).toFixed(8), alt: +(height - u).toFixed(2) };
}

/**
 * A dataset's anchor in its placed frame, from a probe of its /stream root placed at lon = lat = alt = 0 (where east,
 * north and up are ECEF +Y, +Z and +X): the centre and bottom of its native box through the reported native → ECEF
 * transform, else the centre and bottom of the root volume's outline and heights.
 */
export function anchorOf(info, nativeBox) {
  const T = info?.native?.transform;
  if (Array.isArray(T) && T.length === 16 && Array.isArray(nativeBox) && nativeBox.length === 6) {
    const [lx, ly, lz, ux, uy] = nativeBox;
    const p = [(lx + ux) / 2, (ly + uy) / 2, lz];
    const q = [0, 1, 2].map((r) => T[r] * p[0] + T[4 + r] * p[1] + T[8 + r] * p[2] + T[12 + r]);
    return { e: q[1], n: q[2], u: q[0] - A };
  }
  if (Array.isArray(info?.footprint) && Array.isArray(info?.heights)) {
    const [lon, lat] = ringCentre(info.footprint);
    const [mx, my] = metresPerDegree(0);
    return { e: lon * mx, n: lat * my, u: info.heights[0] };
  }
  return null;
}

/** The native point an anchor stands for: the centre and bottom of a native box. */
export const nativeAnchor = (box) => [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, box[2]];
const inside = (a, b, tol = 1) => a[0] >= b[0] - tol && a[1] >= b[1] - tol && a[2] >= b[2] - tol && a[3] <= b[3] + tol && a[4] <= b[4] + tol && a[5] <= b[5] + tol;
/** A box well away from its frame's origin: nesting then says something (every centred box contains every small centred one). */
const offOrigin = (b) => Math.hypot((b[0] + b[3]) / 2, (b[1] + b[4]) / 2) > Math.hypot(b[3] - b[0], b[4] - b[1]);

/**
 * The dataset whose local frame `e` shares, among `candidates` (entries of its scene, or of its project when its scene
 * has no pin): the smallest box `e`'s box fits in, `e`'s away from the origin; or, for a dataset without a native box,
 * the Potree cloud of its scene its name starts with (a COPC converted from it). Null when none.
 */
export function sharedFrameOf(e, candidates) {
  if (Array.isArray(e.nativeBox)) {
    if (!offOrigin(e.nativeBox)) return null;
    const hosts = candidates.filter((c) => c !== e && Array.isArray(c.nativeBox) && inside(e.nativeBox, c.nativeBox)
      && !(inside(c.nativeBox, e.nativeBox) && candidates.indexOf(c) > candidates.indexOf(e)));   // identical boxes: the first one hosts
    const vol = (b) => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
    return hosts.sort((a, b) => vol(a.nativeBox) - vol(b.nativeBox))[0] ?? null;
  }
  return candidates.find((c) => c !== e && c.sceneId === e.sceneId && c.format === 'potree' && e.name?.startsWith(c.name)) ?? null;
}

/**
 * Place the local-frame entries of a manifest (in place). Each candidate carries what iconem-share-links.mjs read from
 * the API: `scenePoint` [lon, lat], `apiRectangle` (ring), `nativeBox` [lx, ly, lz, ux, uy, uz]. Entries already on the
 * globe (their own georeference) are left as they are. Needs the tile server at `server` (Potree and COPC are probed
 * through its /stream). Returns { placed: { method: count }, unplaced: [name] }.
 */
export async function placeLocalEntries(entries, { server, log = console.log, terrain = 'mapterhorn-ellipsoid' } = {}) {
  const local = entries.filter((e) => e.epsg === 'local' && /^(potree|copc)$/.test(e.format));
  const probe = async (e, place) => {
    const x = { ...e };
    for (const k of ['lon', 'lat', 'alt', 'heading', 'bounds']) delete x[k];
    if (place) Object.assign(x, place);
    return probeEntryBounds(x, server, { fresh: true });
  };
  const atEquator = new Map(), state = new Map();
  for (const e of local) {
    let raw;
    try { raw = await probe(e, null); } catch (err) { log(`  probe failed  ${e.name}: ${String(err.message).slice(0, 100)}`); continue; }
    if (Math.hypot(...raw.sphere.slice(0, 3)) >= 1e6) continue;                 // georeferenced by its own files
    state.set(e, 'local');
    for (const k of ['lon', 'lat', 'alt', 'heading', 'placement']) delete e[k];
    delete e.bounds;                                                             // local bounds place nothing: bake again
    try { atEquator.set(e, await probe(e, { lon: 0, lat: 0, alt: 0 })); } catch (err) { log(`  probe failed  ${e.name}: ${String(err.message).slice(0, 100)}`); }
  }
  const ground = async (lon, lat) => {
    try { const h = await sampleTerrain(terrain, lon, lat); if (Number.isFinite(h)) return { h, src: terrain }; } catch { /* below */ }
    return { h: geoidHeight(lon, lat), src: 'geoid' };
  };
  const done = new Map();                                                         // entry → { lon, lat, alt }
  const counts = {};
  const set = (e, place, method, extra = {}) => {
    Object.assign(e, place, { placement: method }, extra);
    e.footprintFrom ??= 'geometry';          // the hull of its topmost tiles' points, the box outline when that fails
    done.set(e, place);
    counts[method] = (counts[method] ?? 0) + 1;
    log(`  ${method.padEnd(17)} ${e.project} / ${e.name}  → ${place.lon.toFixed(5)}, ${place.lat.toFixed(5)}, alt ${place.alt} m`);
  };
  const pending = [...state.keys()].filter((e) => atEquator.has(e));
  // 1. nested in another dataset's frame: decided first, placed once the host is
  const groupOf = (e) => pending.filter((c) => c.projectId === e.projectId && (e.scenePoint ? c.sceneId === e.sceneId : true));
  const hostOf = new Map(pending.map((e) => [e, sharedFrameOf(e, groupOf(e))]).filter(([, h]) => h));
  // 2. on their own pin
  const onPin = async (e) => {
    const rect = Array.isArray(e.apiRectangle) ? e.apiRectangle : null;
    const target = rect ? ringCentre(rect) : e.scenePoint;
    const anchor = target && anchorOf(atEquator.get(e), e.nativeBox);
    if (!anchor) return;
    const g = await ground(...target);
    set(e, originFor(target, g.h, anchor), rect ? 'api-rectangle' : 'api-scene-point', { altFrom: g.src });
  };
  for (const e of pending) if (!hostOf.has(e)) await onPin(e);
  // 3. shared frames (a host may itself be hosted: resolved in rounds)
  for (let round = 0; round < 4; round++) {
    for (const [e, host] of hostOf) {
      if (done.has(e) || !done.has(host)) continue;
      const O = done.get(host);
      let d;
      if (Array.isArray(e.nativeBox)) {
        // one native point (the guest's anchor) in both placed frames: the guest's origin moves by the difference
        const q = nativeAnchor(e.nativeBox);
        const box = [q[0], q[1], q[2], q[0], q[1], q[2]];
        const inHost = anchorOf(atEquator.get(host), box), inGuest = anchorOf(atEquator.get(e), box);
        if (inHost && inGuest) d = { e: inGuest.e - inHost.e, n: inGuest.n - inHost.n, u: inGuest.u - inHost.u };
      } else {
        // a converted copy: its root box on the host's
        const a = anchorOf({ footprint: atEquator.get(e).footprint, heights: atEquator.get(e).heights }, null);
        const b = anchorOf({ footprint: atEquator.get(host).footprint, heights: atEquator.get(host).heights }, null);
        if (a && b) d = { e: a.e - b.e, n: a.n - b.n, u: a.u - b.u };
      }
      if (!d) continue;
      const p = originFor([O.lon, O.lat], O.alt, d);
      set(e, p, 'api-shared-frame', { placementHost: host.assetId, ...(host.altFrom ? { altFrom: host.altFrom } : {}) });
    }
  }
  // 4. a guest whose host found no place: its own pin, if it has one
  for (const e of hostOf.keys()) if (!done.has(e)) await onPin(e);
  const unplaced = [...state.keys()].filter((e) => !done.has(e)).map((e) => `${e.project} / ${e.name}`);
  return { placed: counts, unplaced };
}
