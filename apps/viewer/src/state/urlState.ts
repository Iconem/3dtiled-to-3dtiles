// The "shareable" state slice — synced to the browser's own address bar via nuqs, so a given view
// (format/mode/cache/params/url) is bookmarkable/shareable, matching the query-param-driven nature of
// the middleware endpoints themselves (?format=&cache=&prefetch=&transform=&url=). See the plan's
// "State" section. High-frequency/ephemeral state lives in ./store.ts (zustand) instead.
import { parseAsBoolean, parseAsInteger, parseAsString, parseAsStringEnum, useQueryStates } from 'nuqs';
import type { CacheScope, TilingMode, ToolName, ViewerMode } from '@/lib/middleware';

export type ActiveRenderer = 'cesium' | '3dtrjs';

// NOTE: the fully-resolved tileset URL (and the raw-url-mode toggle) deliberately live in the
// zustand store (./store.ts), NOT here. A resolved /stream URL nests its OWN query string inside a
// query value (…?format=copc&url=<encoded raw source>&cache=none…) — round-trippable via
// encodeURIComponent, but pushing that whole thing through ANOTHER layer of query-string
// serialization (nuqs → history.pushState → the browser's own URL parser) hit real, reproducible
// corruption in testing (nested `&`/`?` colliding with the outer param boundaries) and broke Vite's
// dev-server routing entirely. The preset id + these primitives already fully determine the URL on
// reload (TopBar re-derives and reloads it), so persisting the URL itself isn't needed for
// shareability anyway.
const urlStateParsers = {
  format: parseAsString.withDefault('copc'),
  mode: parseAsStringEnum<ViewerMode>(['stream', 'offline', 'tools']).withDefault('stream'),
  cache: parseAsStringEnum<CacheScope>(['none', 'hierarchy', 'all']).withDefault('none'),
  prefetch: parseAsInteger.withDefault(0),
  transform: parseAsString.withDefault(''),
  // Tileset-level op for the "3D Tiles" format group specifically — distinct from `transform` above
  // (a per-TILE glTF-Transform compression op that rides on /stream/tile requests). This instead picks
  // which /3dtiles-tools whole-tileset rewrite (if any) wraps the selected DIRECT preset's URL.
  tilesetOp: parseAsString.withDefault(''),
  centroids: parseAsBoolean.withDefault(false),
  // splats: spherical-harmonic degree asked of the server (`&sh=`), 0 = base colour only. RAD, streamed SOG, LCC2.
  sh: parseAsInteger.withDefault(0),
  // box-only formats (I3S, LCC, LCC2, GeoSplats): tile errors from the density of the content (`&ge=density`)
  // unset: the format's default (density for GeoSplats, the box rule for the others): see densityErrorOn
  ge: parseAsStringEnum<'box' | 'density'>(['box', 'density']),
  tiling: parseAsStringEnum<TilingMode>(['implicit', 'explicit']).withDefault('implicit'),
  renderer: parseAsStringEnum<ActiveRenderer>(['cesium', '3dtrjs']).withDefault('3dtrjs'),
  tool: parseAsStringEnum<ToolName>(['implicit-to-explicit', 'upgrade', 'packages']).withDefault('implicit-to-explicit'),
  preset: parseAsString.withDefault(''),
  // 3DTRjs only: mosaic leaves in their source format (Potree via PotreePlugin) instead of /stream.
  native: parseAsBoolean.withDefault(true),
  // 3DTRjs only: the map's projection. `3857`: a flat Web Mercator map (3d-tiles-renderer's projected surfaces) with the
  // tileset laid on it; unset: the globe.
  projection: parseAsStringEnum<'globe' | '3857'>(['globe', '3857']).withDefault('globe'),
  // COPC on /stream (also every COPC child of a mosaic): points on the ellipsoid (proj4 → ECEF per
  // tile grid) instead of the tangent plane. auto = on past a 20 km extent.
  curved: parseAsStringEnum<'auto' | 'on' | 'off'>(['auto', 'on', 'off']).withDefault('auto'),
  // Buildings made on request (/buildings), with the server's own value names: roofs, what they stand on (the
  // server's `terrain`; `terrain` here is the side panel's), colours, the wall colour (rrggbb) and the coarse levels.
  roofs: parseAsStringEnum<'shaped' | 'flat'>(['shaped', 'flat']).withDefault('shaped'),
  ground: parseAsStringEnum<'mapterhorn-ellipsoid' | 'none' | 'mapterhorn'>(['mapterhorn-ellipsoid', 'none', 'mapterhorn']).withDefault('mapterhorn-ellipsoid'),
  colors: parseAsStringEnum<'source' | 'plain'>(['source', 'plain']).withDefault('source'),
  facade: parseAsString.withDefault(''),
  parents: parseAsStringEnum<'thin' | 'full' | 'none'>(['thin', 'full', 'none']).withDefault('full'),
  // tiles without normals, feature ids and attribute table: `lean=1`
  lean: parseAsStringEnum<'0' | '1'>(['0', '1']).withDefault('0'),
  // landmark models (Open Landmarks) in place of the footprints they replace: `landmarks=1` reviewed, `all` with those in review
  landmarks: parseAsStringEnum<'0' | '1' | 'all'>(['0', '1', 'all']).withDefault('0'),
  // The camera: `lon,lat,height,heading,pitch,roll` (lib/cameraPose.ts), kept up to date as it moves, so a link opens
  // on the same view and a switch between two globes (Bing 3D, Google 3D) lands on the same place.
  view: parseAsString.withDefault(''),
  // The side panel's settings, so a link opens with the same controls, imagery, terrain, debug view, ground snap,
  // material, point style and the rest (lib/urlSettings.ts keeps them and the store in step). Empty = the store's
  // default, and left out of the URL.
  controls: parseAsString.withDefault(''),
  imagery: parseAsString.withDefault(''),
  terrain: parseAsString.withDefault(''),
  debug: parseAsString.withDefault(''),
  zauto: parseAsString.withDefault(''),
  clearance: parseAsString.withDefault(''),
  globe: parseAsString.withDefault(''),
  collision: parseAsString.withDefault(''),
  tbehind: parseAsString.withDefault(''),
  fov: parseAsString.withDefault(''),
  ortho: parseAsString.withDefault(''),
  sse: parseAsString.withDefault(''),
  asset: parseAsString.withDefault(''),
  material: parseAsString.withDefault(''),
  xray: parseAsString.withDefault(''),
  pcolor: parseAsString.withDefault(''),
  color: parseAsString.withDefault(''),
  psize: parseAsString.withDefault(''),
  pshape: parseAsString.withDefault(''),
  adaptive: parseAsString.withDefault(''),
  psizing: parseAsString.withDefault(''),
  edl: parseAsString.withDefault(''),
  edls: parseAsString.withDefault(''),
  shadeless: parseAsString.withDefault(''),
  brightness: parseAsString.withDefault(''),
  // manual image controls (lib/imageAdjust.ts): exposure, brightness offset, contrast, saturation, gamma
  iexp: parseAsString.withDefault(''),
  ibri: parseAsString.withDefault(''),
  icon: parseAsString.withDefault(''),
  isat: parseAsString.withDefault(''),
  igam: parseAsString.withDefault(''),
};

/** One hook, one URL sync — everything in the "shareable" slice. */
export function useUrlState() {
  return useQueryStates(urlStateParsers, { history: 'replace' });
}

/** Whether the 3DTRjs scene is the flat Web Mercator map. */
export function useFlatMap() {
  const [{ renderer, projection }] = useUrlState();
  return renderer === '3dtrjs' && projection === '3857';
}

/** Tooltip of a control the flat map does not have. */
export const GLOBE_ONLY = 'On the globe only. Turn off Flat map to use it.';
