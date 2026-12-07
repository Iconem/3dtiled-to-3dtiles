/**
 * How wide a dataset is, in kilometres, for the size filters of /aggregate: `&min_km=` / `&max_km=` on tileset.json and
 * index.json, and the size-split sets (`world-small`, `world-large`, …).
 *
 * The extent is the longer side of the dataset's ground footprint (the closed [lon, lat] rings baked into a manifest's
 * `bounds.footprint` / `bounds.footprints`, or carried by a mosaic leaf's `extras.footprint`), measured on a local
 * equirectangular frame at the footprint's mid latitude: plenty for a 50 km threshold. A dataset without a footprint is
 * measured by its bounding sphere's diameter. Neither = unknown size (null).
 */

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LON_EQUATOR = 111.32;

/** The longer side, in km, of the lon/lat box of some rings ([[lon, lat], …] each), or null when there is no point. */
export function ringsExtentKm(rings) {
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  const lons = [];
  for (const ring of rings ?? []) for (const p of Array.isArray(ring) ? ring : []) {
    const [lon, lat] = p ?? [];
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    lons.push(lon);
    if (lat < s) s = lat;
    if (lat > n) n = lat;
  }
  if (!lons.length) return null;
  for (const lon of lons) { if (lon < w) w = lon; if (lon > e) e = lon; }
  let dLon = e - w;
  if (dLon > 180) {
    // across the antimeridian: the span is the complement of the widest gap between consecutive longitudes
    const sorted = [...lons].sort((a, b) => a - b);
    let gap = sorted[0] + 360 - sorted[sorted.length - 1];
    for (let i = 1; i < sorted.length; i++) gap = Math.max(gap, sorted[i] - sorted[i - 1]);
    dLon = 360 - gap;
  }
  const midLat = ((s + n) / 2) * Math.PI / 180;
  const width = dLon * KM_PER_DEG_LON_EQUATOR * Math.cos(midLat);
  const height = (n - s) * KM_PER_DEG_LAT;
  return Math.max(width, height);
}

/** The rings of a GeoJSON Polygon / MultiPolygon (a leaf's `extras.footprint`): outer rings only. */
const ringsOfGeometry = (g) => (g?.type === 'Polygon' ? [g.coordinates?.[0]]
  : g?.type === 'MultiPolygon' ? (g.coordinates ?? []).map((p) => p?.[0]) : []);

/**
 * Extent in km of a dataset given its `bounds` ({ sphere, footprint?, footprints? }) or a leaf ({ footprint: GeoJSON
 * geometry, sphere }): the footprint's longer side, else the sphere's diameter, else null.
 */
export function extentKm({ footprint, footprints, sphere } = {}) {
  const rings = Array.isArray(footprint) ? [footprint, ...(Array.isArray(footprints) ? footprints : [])]
    : footprint && typeof footprint === 'object' ? ringsOfGeometry(footprint) : [];
  const fromRings = ringsExtentKm(rings);
  if (fromRings != null && fromRings > 0) return fromRings;
  const r = Array.isArray(sphere) ? sphere[3] : null;
  return Number.isFinite(r) && r > 0 ? (2 * r) / 1000 : null;
}

/** The size split's threshold: below it a dataset is small, from it on large. */
export const SPLIT_KM = 50;

/**
 * A size rule → a predicate on an extent (km or null). `minKm` keeps extents >= it, `maxKm` extents <= it,
 * `belowKm` extents < it (the split's small half, so the two halves never share a dataset). Unknown sizes fail
 * every bound unless `unknown: 'keep'`.
 */
export function sizeTest({ minKm, maxKm, belowKm, unknown } = {}) {
  const bounded = minKm > 0 || maxKm > 0 || belowKm > 0;
  if (!bounded) return () => true;
  return (km) => {
    if (km == null) return unknown === 'keep';
    if (minKm > 0 && km < minKm) return false;
    if (maxKm > 0 && km > maxKm) return false;
    if (belowKm > 0 && km >= belowKm) return false;
    return true;
  };
}

/** `&min_km=` / `&max_km=` of a request → a size rule, or null when neither is a positive number. */
export function sizeRuleOfQuery(searchParams) {
  const num = (k) => { const v = Number(searchParams.get(k)); return v > 0 ? v : undefined; };
  const minKm = num('min_km'), maxKm = num('max_km');
  return minKm || maxKm ? { minKm, maxKm } : null;
}
