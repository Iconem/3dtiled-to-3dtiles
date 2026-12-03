/**
 * Raster basemaps shared by both renderers. Esri World Imagery alone (no labels) is the default: a
 * clean satellite ground under point clouds, global, sharp, sends CORS headers (3DTRjs fetches tiles
 * with fetch(), so it needs them — Google's hotlink does not, and goes through /proxy), and needs no
 * key. Esri tiles are addressed {z}/{y}/{x}. "Esri + labels" adds the World Boundaries and Places
 * layer on top. Mapbox Satellite is listed when `VITE_MAPBOX_TOKEN` is set at build time.
 */
export type BasemapId = 'esri-sat' | 'esri' | 'mapbox' | 'google-sat' | 'google' | 'osm' | 'none';

export interface RasterLayer {
  url: string; maxZoom: number; credit: string; proxy?: boolean;
  /** Overlays only: the first zoom served, the tile side in pixels (256 when absent), and [west, south, east, north] in degrees. */
  minZoom?: number; tileSize?: number; bounds?: [number, number, number, number];
}
export interface Basemap { label: string; layers: RasterLayer[] }

const ESRI = 'https://services.arcgisonline.com/ArcGIS/rest/services';
// blankTile=false: where Esri has no imagery at a level it answers 404 instead of a grey "no data"
// tile, so the renderer keeps the parent's imagery there rather than drawing the placeholder.
const ESRI_IMAGERY: RasterLayer = { url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false`, maxZoom: 19, credit: 'Esri, Maxar, Earthstar Geographics' };
const MAPBOX_TOKEN = (import.meta.env.VITE_MAPBOX_TOKEN as string | undefined) || '';

export const BASEMAPS: { [K in Exclude<BasemapId, 'none'>]?: Basemap } = {
  'esri-sat': { label: 'Esri World Imagery', layers: [ESRI_IMAGERY] },
  esri: {
    label: 'Esri World Imagery + labels',
    layers: [
      ESRI_IMAGERY,
      { url: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, maxZoom: 19, credit: 'Esri' },
    ],
  },
  ...(MAPBOX_TOKEN ? {
    mapbox: {
      label: 'Mapbox Satellite',
      layers: [{ url: `https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token=${MAPBOX_TOKEN}`, maxZoom: 22, credit: '© Mapbox © Maxar' }],
    },
  } : {}),
  // lyrs=s: imagery alone, no labels or roads (lyrs=y is the hybrid below). Same keyless public tile
  // host as the hybrid, so the same /proxy for 3DTRjs.
  'google-sat': {
    label: 'Google Satellite',
    layers: [{ url: 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', maxZoom: 21, credit: 'Google Satellite', proxy: true }],
  },
  google: {
    label: 'Google Hybrid',
    layers: [{ url: 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', maxZoom: 21, credit: 'Google Hybrid', proxy: true }],
  },
  osm: {
    label: 'OpenStreetMap',
    layers: [{ url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, credit: '© OpenStreetMap contributors' }],
  },
};

/** The layers of a basemap, bottom first; none for 'none' or an id this build does not offer. */
/** The basemap a fresh session opens with: Mapbox Satellite when this build has a token, else Esri. */
export const DEFAULT_BASEMAP: BasemapId = MAPBOX_TOKEN ? 'mapbox' : 'esri-sat';

export const basemapLayers = (id: BasemapId): RasterLayer[] => (id === 'none' ? [] : BASEMAPS[id]?.layers ?? []);

/**
 * Imagery overlays: a raster drawn above the chosen basemap, inside its own bounds and zooms only, so
 * the basemap stays visible everywhere else. `overlay=<id>` in the page URL.
 *
 * Venice, historical: the scans published by Time Atlas (timeatlas.eu, the Venice Time Machine
 * project, EPFL), listed by https://timeatlas.eu/api/maps and served by EPFL's GeoServer. Read on
 * 2026-12-03: 512 px RGBA PNG, zooms 11 to 21, `Access-Control-Allow-Origin: *`, transparent outside
 * the sheet, rows counted from the top (the WMTS path is `{z}/{y}/{x}`, the cadastre's `{z}/{x}/{y}`),
 * and a 400 or 404 for a tile outside the map. Bounds are the API's `extent`. Terms
 * (timeatlas.eu/terms): research and teaching use; enrichments are CC BY-SA 4.0 unless stated
 * otherwise; the source documents may carry their own rights.
 */
export interface ImageryOverlay {
  label: string; year: number; group: string; layer: RasterLayer;
  /** A view of the whole map: degrees and metres above the ground. */
  flyTo: { lon: number; lat: number; height: number; place: string };
}

const TIME_ATLAS = 'Venice, historical (Time Atlas)';
const EPFL_GEOSERVER = 'https://geo-timemachine.epfl.ch/geoserver';
const VENICE = { lon: 12.335, lat: 45.4375, height: 5000, place: 'Venice' };
const timeAtlas = (year: number, label: string, name: string, url: string, bounds: RasterLayer['bounds'], holder?: string): ImageryOverlay => ({
  label: `${year} · ${label}`, year, group: TIME_ATLAS, flyTo: VENICE,
  layer: { url, minZoom: 11, maxZoom: 21, tileSize: 512, bounds, credit: `© Time Atlas / EPFL — ${name}${holder ? `, ${holder}` : ''}` },
});
const wmts = (layer: string) => `${EPFL_GEOSERVER}/gwc/service/wmts/rest/TimeMachine:${layer}/raster/EPSG:900913x2/EPSG:900913x2:{z}/{y}/{x}?format=image/png`;

export const IMAGERY_OVERLAYS: Record<string, ImageryOverlay> = {
  'venice-1729-harvard': timeAtlas(1729, 'Harvard Library map', 'Map of Venice from Harvard’s Library (c. 1729)', wmts('venice-1729-hlibrary'),
    [12.297567191858, 45.407571937538, 12.373090623095, 45.456241448398], 'Harvard Library'),
  'venice-1729-ughi': timeAtlas(1729, 'Ughi', 'Ughi’s Map of Venice (c. 1729)', wmts('venice-1729-lughi'),
    [12.299608739393, 45.415541169699, 12.371319068712, 45.455787430126]),
  'venice-1808-cadastre': timeAtlas(1808, 'Napoleonic cadastre', 'Cadastral Map of Venice (c. 1808)', `${EPFL_GEOSERVER}/www/tilesets/venice/sommarioni/{z}/{x}/{y}.png`,
    [12.3065061, 45.4241568, 12.3698376, 45.4522034]),
  'venice-1834-bertoja': timeAtlas(1834, 'Bertoja', 'Bertoja’s Map of Venice (1834)', wmts('venice-1834-bggallo'),
    [12.305245805397, 45.418042600443, 12.365777548871, 45.452385260466]),
  'venice-1838-clarke': timeAtlas(1838, 'Clarke', 'Clarke’s Map of Venice (1838)', wmts('venice-1838-wbclarke'),
    [12.297074785252, 45.414572854102, 12.373503870242, 45.45744631947]),
  'venice-1846-leventhal': timeAtlas(1846, 'Leventhal', 'Leventhal’s Map of Venice (1846)', wmts('venice-1846-nbleventhal'),
    [12.302482953973, 45.41611755547, 12.369334576162, 45.453939126155]),
};

/** The overlay of that id; undefined for '' (none) or an id this build does not know. */
export const imageryOverlay = (id: string): ImageryOverlay | undefined => (Object.hasOwn(IMAGERY_OVERLAYS, id) ? IMAGERY_OVERLAYS[id] : undefined);
