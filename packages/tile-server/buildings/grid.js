/**
 * buildings/grid.js — the Web Mercator tile grid the buildings tileset is laid on: tile ↔ lon/lat, bounding
 * regions, and the geometric error of a zoom level. No imports beyond the server's screen-space-error target.
 */
import { SSE_TARGET } from '../../core/geometric-error.js';

const RAD = Math.PI / 180;
/** Web Mercator's equator, in metres. */
export const EQUATOR_M = 40075016.686;
/** The MVT buffer of Overture's tiles, as a fraction of a tile (64 units of 4096). */
export const BUFFER = 64 / 4096;

/** Longitude (degrees) of tile column `x` (may be fractional) at zoom `z`. */
export const tileLon = (x, z) => (x / 2 ** z) * 360 - 180;
/** Latitude (degrees) of tile row `y` (may be fractional, counted from the north) at zoom `z`. */
export const tileLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / RAD;
/** The tile [x, y] that holds a point at zoom `z`. */
export const tileAt = (lon, lat, z) => [
  Math.floor(((lon + 180) / 360) * 2 ** z),
  Math.floor(((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * 2 ** z),
];

/** Width of a tile in metres on the ground, at the latitude of its centre. */
export const tileWidthM = (z, y) => (EQUATOR_M * Math.cos(tileLat(y + 0.5, z) * RAD)) / 2 ** z;

/**
 * Geometric error of the content of zoom `z`: Web Mercator's own rule, a tile is right for about 512 px on screen.
 * With the server's target of 16 px that is the tile's width × 16 / 512 (about 50 m at z14 in Paris).
 */
export const levelError = (z, y) => (tileWidthM(z, y) * SSE_TARGET) / 512;

/**
 * 3D Tiles `region` of a tile, in radians, widened by `margin` tiles on every side: buildings that a tile owns
 * may stand up to the MVT buffer past its edge.
 */
export function tileRegion(z, x, y, minH, maxH, margin = BUFFER) {
  const n = 2 ** z;
  const west = Math.max(-180, tileLon(x - margin, z)), east = Math.min(180, tileLon(x + 1 + margin, z));
  const north = tileLat(Math.max(0, y - margin), z), south = tileLat(Math.min(n, y + 1 + margin), z);
  return [west * RAD, south * RAD, east * RAD, north * RAD, minH, maxH];
}

/** Whether z/x/y names a tile of the grid. */
export const isTile = (z, x, y) => Number.isInteger(z) && Number.isInteger(x) && Number.isInteger(y) && z >= 0 && z <= 24 && x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z;
