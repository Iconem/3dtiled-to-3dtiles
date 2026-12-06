/**
 * geoid.js — EGM96 geoid heights, to turn a height above sea level into a height above the WGS84 ellipsoid.
 *
 * 3D Tiles and ECEF want ellipsoidal heights. Many sources store heights above sea level instead: most ArcGIS
 * integrated meshes (vertical datum EPSG:5773, EGM96), and national layers in DHHN2016, NAP, NGF-IGN69 and the like.
 * Placed as if ellipsoidal, they sit too low by the geoid height N: +45 m in Germany, +50 m in France, +30 m in
 * Estonia, −30 m in India. h = H + N fixes it.
 *
 * The grid is NGA's EGM96 at 15′ (PROJ's us_nga_egm96_15.tif, public domain), stored in centimetres as int16
 * second differences (along each row, then down the columns) and gzipped: 700 KB instead of 4 MB. Bilinear
 * between grid nodes, which stays within a few centimetres of the full model away from steep mountains.
 * A national datum differs from EGM96 by up to a metre or two (DHHN2016 vs EGM96: under 1 m in Germany):
 * far better than the tens of metres of no correction, not a survey-grade transformation.
 *
 * Node only (reads the grid file). The browser-safe geo.js takes the height function as an option instead.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const W = 1440, H = 721, STEP = 0.25;   // columns from lon −180, rows from lat +90, pixel centres
let grid = null;

function load() {
  const b = gunzipSync(readFileSync(new URL('./data/egm96-15.i16.gz', import.meta.url)));
  const d = new Int16Array(b.buffer, b.byteOffset, W * H);
  const g = new Float32Array(W * H), colSum = new Int32Array(W);
  for (let r = 0; r < H; r++) {
    let v = 0;
    for (let c = 0; c < W; c++) {
      colSum[c] += d[r * W + c];          // undo the difference down the columns: the row's own first differences
      v += colSum[c];                     // undo the difference along the row: the value
      g[r * W + c] = v / 100;
    }
  }
  return g;
}

/** EGM96 geoid height N in metres at (lon, lat) in degrees: ellipsoidal height = height above sea level + N. */
export function geoidHeight(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return 0;
  grid ??= load();
  let x = ((lon + 180) / STEP) % W; if (x < 0) x += W;
  const y = Math.min(H - 1, Math.max(0, (90 - lat) / STEP));
  const c0 = Math.floor(x), r0 = Math.min(H - 2, Math.floor(y));
  const c1 = (c0 + 1) % W, fx = x - c0, fy = y - r0;
  const a = grid[r0 * W + c0], b = grid[r0 * W + c1], c = grid[(r0 + 1) * W + c0], e = grid[(r0 + 1) * W + c1];
  return (a + (b - a) * fx) + ((c + (e - c) * fx) - (a + (b - a) * fx)) * fy;
}

/**
 * Whether an I3S layer's heights are above sea level: its `heightModelInfo` says so, or it names a vertical CRS that is
 * not one of Esri's ellipsoidal ones (115700–115999). A layer that says nothing is taken as ellipsoidal, as before.
 */
export function i3sHeightsAreGravity(layer) {
  const model = layer?.heightModelInfo?.heightModel;
  if (model === 'ellipsoidal') return false;
  if (model === 'gravity_related_height') return true;
  const sr = layer?.spatialReference || layer?.store?.spatialReference;
  const vcs = sr?.latestVcsWkid ?? sr?.vcsWkid;
  return Number.isInteger(vcs) && !(vcs >= 115700 && vcs <= 115999);
}

/**
 * Whether a WKT (or compound WKT) carries a vertical CRS of heights above sea level, as COPC and LAS files write it:
 * a VERT_CS / VERTCRS part that is not an ellipsoidal height.
 */
export function wktHeightsAreGravity(wkt) {
  if (typeof wkt !== 'string') return false;
  const i = wkt.search(/VERT_CS\[|VERTCRS\[|VERTICALCRS\[/i);
  if (i < 0) return false;
  return !/ellipsoid(al)?[ _-]?height/i.test(wkt.slice(i, i + 200));
}
