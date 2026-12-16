/**
 * vertical.js — what a CRS says about heights: their unit, and whether they are above sea level.
 *
 * The rule: a vertical unit the source ADVERTISES is used, and nothing is guessed. A source that states none has its
 * heights read as metres, also when its horizontal unit is the foot: a plain `PROJCS` in feet says nothing about z.
 * (By the LAS convention such a file's heights are often in feet too, but many are in metres.)
 *
 * Read from: WKT1 (`VERT_CS[…, UNIT[name, metres]]`), Esri's WKT (`VERTCS[…]`), WKT2 (`VERTCRS[…, LENGTHUNIT[…]]`, and the
 * `up` axis of a 3D CRS), PROJJSON, a proj string's `+vunits=` / `+vto_meter=`, an EPSG code (vertical, compound, or
 * `EPSG:<horizontal>+<vertical>`), and an I3S layer's `vcsWkid` and `heightModelInfo.heightUnit`.
 *
 * No imports: the browser uses it too (the viewer's COPC plugin).
 */

// The EPSG and Esri vertical CRSs whose unit is not the metre (through PROJ's proj.db).
const FT = 0.3048, FT_US = 1200 / 3937;
const VERTICAL_CODE_UNITS = {
  5614: FT, 6130: FT, 6131: FT, 6132: FT, 8050: FT, 8051: FT, 8228: FT,
  5702: FT_US, 6358: FT_US, 6359: FT_US, 6360: FT_US, 8052: FT_US, 8053: FT_US,
  5754: 0.3048007491, 10919: FT_US,
  105703: FT_US, 105796: FT_US, 105797: FT, 105798: FT_US, 115808: FT_US, 115809: FT,
};
// The EPSG compound CRSs with such a vertical part: a US state plane + NAVD88 for nearly all.
const compoundCodeUnit = (n) => (n >= 8712 && n <= 8800 || n === 7406 || n === 7407 ? FT_US : n >= 8700 && n <= 8711 || n >= 9502 && n <= 9504 ? FT : null);
/** Metres per unit of an EPSG vertical CRS code when that unit is not the metre, else null. */
export const verticalCodeUnit = (code) => VERTICAL_CODE_UNITS[String(code ?? '').trim()] ?? null;

const PROJ_UNITS = { m: 1, km: 1000, dm: 0.1, cm: 0.01, mm: 0.001, ft: FT, 'us-ft': FT_US, 'ind-ft': 0.30479841, yd: 0.9144, 'us-yd': 3600 / 3937 };

const usable = (v) => (Number.isFinite(v) && v > 0 ? v : null);

/** The balanced `KEYWORD[…]` block that starts at the first match of `re`, or null. */
function wktBlock(wkt, re) {
  const start = wkt.search(re);
  if (start < 0) return null;
  let depth = 0, quoted = false;
  for (let i = wkt.indexOf('[', start); i < wkt.length; i++) {
    if (wkt[i] === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (wkt[i] === '[') depth++;
    else if (wkt[i] === ']' && --depth === 0) return wkt.slice(start, i + 1);
  }
  return wkt.slice(start);
}

const VERTICAL_PART = /\b(VERT_CS|VERTCS|VERTCRS|VERTICALCRS)\s*\[/i;
const UNIT = /\b(?:LENGTHUNIT|UNIT)\s*\[\s*"[^"]*"\s*,\s*([0-9.eE+-]+)/i;

/** The vertical part of a WKT (`VERT_CS[…]`, `VERTCS[…]`, `VERTCRS[…]`), or null. */
export const verticalWkt = (wkt) => (typeof wkt === 'string' ? wktBlock(wkt, VERTICAL_PART) : null);

/** The vertical CRS of a PROJJSON object, or null. */
function verticalJson(crs) {
  if (!crs || typeof crs !== 'object') return null;
  if (crs.source_crs) return verticalJson(crs.source_crs);                       // a BoundCRS
  if (/^VerticalCRS$/i.test(crs.type ?? '')) return crs;
  return Array.isArray(crs.components) ? crs.components.map(verticalJson).find(Boolean) ?? null : null;
}
const jsonUnit = (axis) => (axis?.unit === 'metre' ? 1 : usable(Number(axis?.unit?.conversion_factor)));

/** Metres per vertical unit, when `crs` (WKT, PROJJSON, proj string, `EPSG:<n>`) advertises one, else null. */
export function verticalUnitOf(crs) {
  if (crs && typeof crs === 'object') {
    const v = verticalJson(crs) ?? (crs.source_crs ?? crs.components?.[0] ?? crs);
    return jsonUnit((v.coordinate_system?.axis ?? []).find((a) => a.direction === 'up' || a.direction === 'down'));
  }
  if (typeof crs !== 'string') return null;
  const part = verticalWkt(crs);
  if (part) return usable(Number(UNIT.exec(part)?.[1]));
  if (/\+proj=/.test(crs)) {
    const to = usable(Number(/\+vto_meter=([0-9.eE+-]+)/.exec(crs)?.[1]));
    return to ?? PROJ_UNITS[/\+vunits=([\w-]+)/.exec(crs)?.[1]] ?? null;
  }
  const code = /^\s*EPSG:(\d+)(?:\+(?:EPSG:)?(\d+))?\s*$/i.exec(crs);
  if (code) return verticalCodeUnit(code[2] ?? code[1]) ?? (code[2] ? null : compoundCodeUnit(+code[1]));
  // a WKT2 3D CRS: the unit of its own "up" axis
  const axis = wktBlock(crs, /\bAXIS\s*\[\s*"[^"]*"\s*,\s*up\b/i);
  return axis ? usable(Number(/\bLENGTHUNIT\s*\[\s*"[^"]*"\s*,\s*([0-9.eE+-]+)/i.exec(axis)?.[1])) : null;
}

// `heightUnit` of an I3S `heightModelInfo`, as the specification lists them (and `feet`, which Esri's tools write too).
const FT_SEARS = 12 / 39.370147;
const I3S_HEIGHT_UNITS = {
  meter: 1, millimeter: 0.001, centimeter: 0.01, decimeter: 0.1, kilometer: 1000,
  foot: FT, feet: FT, 'us-foot': FT_US, 'us-inch': FT_US / 12, 'us-yard': 3 * FT_US, 'us-mile': 5280 * FT_US,
  'clarke-foot': 0.3047972654, 'clarke-yard': 0.9143917962, 'clarke-link': 0.201166195164,
  'sears-foot': FT_SEARS, 'sears-yard': 3 * FT_SEARS, 'sears-chain': 66 * FT_SEARS, 'sears-1922-truncated-chain': 20.116756,
  'benoit-1895-b-chain': 792 / 39.370113, 'indian-yard': 36 / 39.370142, 'indian-1937-yard': 0.91439523, 'gold-coast-foot': 6378300 / 20926201,
};
/**
 * Metres per unit of height of an I3S layer.
 *
 * A layer is in the unit of the vertical CRS it names (`vcsWkid`), else of its `heightUnit`, or of the vertical part of its
 * WKT; metres when it states none. For a layer in geographic coordinates the specification asks for metres
 * (obb.cmn.md, "global scene layer"), and there only the vertical CRS counts: of the 13 shipped ones that mention feet,
 * 12 do so in `heightUnit` alone, beside a vertical CRS in metres or none, and those that can be told from the ground hold
 * metres. The other names a CRS in feet (EPSG:8228, the I-64 Poplar Street bridge in Saint Louis), and its heights are feet.
 */
export function i3sVerticalUnit(layer, isGeographic) {
  const sr = layer?.spatialReference || layer?.store?.spatialReference;
  const stated = verticalCodeUnit(sr?.latestVcsWkid) ?? verticalCodeUnit(sr?.vcsWkid);
  if (isGeographic) return stated ?? 1;
  return stated ?? I3S_HEIGHT_UNITS[String(layer?.heightModelInfo?.heightUnit ?? '').toLowerCase()]
    ?? verticalUnitOf(sr?.wkt) ?? 1;
}

/**
 * Whether a WKT (or PROJJSON) carries a vertical CRS of heights above sea level, as COPC and LAS files write it: a
 * vertical part that is not an ellipsoidal height (by its name, by the WKT1 datum type 2002, or, in Esri's WKT, by a
 * horizontal `DATUM` in the place of a `VDATUM`).
 */
export function wktHeightsAreGravity(crs) {
  const json = verticalJson(crs);
  if (json) return !/ellipsoid/i.test(json.name ?? '');
  const part = verticalWkt(crs);
  if (!part) return false;
  return !(/ellipsoid/i.test(part.slice(0, 200)) || /\bVERT_DATUM\s*\[\s*"[^"]*"\s*,\s*2002\b/i.test(part) || /^VERTCS\s*\[\s*"[^"]*"\s*,\s*DATUM\s*\[/i.test(part));
}
