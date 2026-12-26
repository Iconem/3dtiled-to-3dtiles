// Ported as pure functions from viewer.html's buildMiddlewareUrl/streamParams/assetUrl/srcUrl
// (lines ~694-797) — same algorithms, but read an explicit params object instead of globals.
import { MW, SDATA, ORIGIN, FORMATS, DIRECT, TOOLS_DATASETS, PSEUDO_FORMATS, STREAM_ONLY_FORMATS, fmtMeta, canCentroids, canSh, canDensityError, canPointAttributes, type Asset, type AssetType, type FormatMeta } from './formats';
import { COLOR_BY_DIMENSION, isColorBy } from './pointColorBy';
import { GOOGLE_MAPS_API_KEY } from './google';

export type TilesetOp = 'implicit-to-explicit' | 'upgrade' | '';

export type ViewerMode = 'stream' | 'offline' | 'tools';
export type CacheScope = 'none' | 'hierarchy' | 'all';
export type TilingMode = 'implicit' | 'explicit';
export type ToolName = 'implicit-to-explicit' | 'upgrade' | 'packages';

export const isRemoteUrl = (s: string) => /^https?:\/\//i.test(s);
export const srcUrl = (s: string) => (isRemoteUrl(s) ? s : `${SDATA}/${s}`);

export interface MiddlewareParams {
  selectedFormat: string;
  viewerMode: ViewerMode;
  cacheScope: CacheScope;
  prefetchN: number;
  transformOp: string;
  centroidsOnly: boolean;
  tilingMode: TilingMode;
  /** splats: spherical-harmonic degree to ask for, 0 or absent = base colour only */
  shDegree?: number;
  /** box-only formats (I3S, LCC, LCC2, GeoSplats): tile errors from the density of the content (`&ge=density`) */
  densityError?: boolean;
  /** point formats: the LAS dimensions the tiles carry besides colour (`&attributes=`), for colouring by them; '' = none */
  pointAttributes?: string;
  /** Buildings made on request (/buildings): what the mesh looks like and what it stands on */
  buildings?: BuildingsOptions;
}

/** The options of the tile server's /buildings (packages/tile-server/buildings-live.js), with its own value names. */
export interface BuildingsOptions {
  roofs: 'shaped' | 'flat';
  /** the server's `terrain`: Mapterhorn in ellipsoidal heights, the bare ellipsoid, or Mapterhorn in sea-level heights */
  ground: 'mapterhorn-ellipsoid' | 'none' | 'mapterhorn';
  colors: 'source' | 'plain';
  /** the colour of a wall that states none, as rrggbb; '' is the server's off-white */
  facade: string;
  parents: 'thin' | 'full' | 'none';
  /** tiles without normals, feature ids and attribute table (the server's `lean=1`): half the vertex bytes */
  lean: boolean;
  /** landmark models from Open Landmarks in place of the footprints they replace: none, the reviewed ones (`landmarks=1`), or those in review too (`all`) */
  landmarks: '0' | '1' | 'all';
}
export const BUILDINGS_DEFAULTS: BuildingsOptions = { roofs: 'shaped', ground: 'mapterhorn-ellipsoid', colors: 'source', facade: '', parents: 'full', lean: false, landmarks: '0' };
/** A wall colour as the server reads it (rrggbb, lower case), '' when it is not one. */
export const facadeHex = (v: string) => { const h = v.replace(/^#/, '').toLowerCase(); return /^[0-9a-f]{6}$/.test(h) ? h : ''; };

/**
 * The query of a /buildings tileset. A value equal to the server's default is left out, except `parents`, always
 * named: what is drawn from afar then does not depend on the server's own default. Only Meshopt is a compression
 * /buildings knows (it answers 400 to another `transform`).
 */
export function buildingsQuery(o: BuildingsOptions = BUILDINGS_DEFAULTS, transform = ''): string {
  const q = new URLSearchParams();
  if (o.roofs === 'flat') q.set('roofs', 'flat');
  if (o.ground !== 'mapterhorn-ellipsoid') q.set('terrain', o.ground);
  if (o.colors === 'plain') q.set('colors', 'plain');
  if (facadeHex(o.facade)) q.set('facade', facadeHex(o.facade));
  q.set('parents', o.parents);
  if (transform === 'meshopt') q.set('transform', 'meshopt');
  if (o.lean) q.set('lean', '1');
  if (o.landmarks !== '0') q.set('landmarks', o.landmarks);
  return q.toString();
}

export function streamParams(f: FormatMeta | undefined, p: Pick<MiddlewareParams, 'tilingMode' | 'centroidsOnly' | 'selectedFormat' | 'shDegree' | 'densityError'>) {
  let q = f?.octree ? `&tiling=${p.tilingMode}` : '';
  if (canCentroids(p.selectedFormat) && p.centroidsOnly) q += '&centroids=1';
  else if (canSh(p.selectedFormat) && p.shDegree) q += `&sh=${p.shDegree}`;
  if (p.selectedFormat === 'geosplats') q += `&ge=${p.densityError ? 'density' : 'box'}`; // density is the server's default there
  else if (canDensityError(p.selectedFormat) && p.densityError) q += '&ge=density';
  return q;
}

/** `&attributes=` for the side panel's point colour (`pcolor`): the dimension that mode reads, '' for RGB, one colour, height. */
export const pointAttributesFor = (format: string, pcolor: string) => (canPointAttributes(format) && isColorBy(pcolor) ? COLOR_BY_DIMENSION[pcolor] : '');

/** The density rule is on: asked for, or GeoSplats when nothing was asked (its default). */
export const densityErrorOn = (format: string, ge: 'box' | 'density' | null | undefined) => ge === 'density' || (ge == null && format === 'geosplats');

export function buildMiddlewareUrl(rawSrc: string, p: MiddlewareParams, fOverride?: FormatMeta) {
  const f = fOverride ?? fmtMeta(p.selectedFormat);
  const fmt = f ? f.fmt : p.selectedFormat;
  // `+` stays a plus (PlanD's Tile_+005_+006_OSGB.zip): encodeURIComponent leaves it, a query parser reads a space
  const enc = encodeURIComponent(rawSrc).replace(/\+/g, '%2B');
  if (p.cacheScope === 'all' && !STREAM_ONLY_FORMATS.has(fmt)) return `${MW}/convert/tileset.json?format=${fmt}&url=${enc}${streamParams(f, p)}`;
  let q = `&cache=${p.cacheScope === 'all' ? 'hierarchy' : p.cacheScope}`;
  if (p.cacheScope === 'none') q += `&prefetch=${p.prefetchN}`;
  if (p.transformOp) q += `&transform=${p.transformOp}`;
  if (p.pointAttributes && canPointAttributes(p.selectedFormat)) q += `&attributes=${p.pointAttributes}`;
  return `${MW}/stream/tileset.json?format=${fmt}&url=${enc}${q}${streamParams(f, p)}`;
}

export function assetUrl(f: FormatMeta, a: Asset, p: MiddlewareParams): string | null {
  if (p.viewerMode === 'offline') {
    if (!a.out) return null;
    return `${SDATA}/${a.out}/tileset.json`;
  }
  if (p.viewerMode === 'stream') {
    if (!f.stream) return null;
    const rawSrc = srcUrl(p.cacheScope === 'all' ? a.src! : (a.streamSrc ?? a.src!));
    return buildMiddlewareUrl(rawSrc, p, f) + (a.query ?? '');
  }
  return null;
}

export interface Preset {
  id: string;
  label: string;
  type: AssetType;
  url: string | null;
  rawSrc?: string;
  custom?: boolean;
  octree?: boolean;
  /** Splats: the spherical-harmonics degree the source holds, when it holds any (formats.ts `Asset.sh`). */
  sh?: number;
  flyTo?: { lon: number; lat: number; height: number };
  /** A whole-globe dataset (Bing 3D, Google 3D): switching between two of them keeps the camera where it is. */
  global?: boolean;
  /** Only offer this preset when the tile-server reports this aggregate set (see useAvailableSets). */
  requiresSet?: string;
  /** Only offer this preset when the tile-server does NOT have this set (a public stand-in for a local one). */
  unlessSet?: string;
}

/** Ported from viewer.html's currentPresets() — the asset-pill list for the current mode/format. */
export function currentPresets(p: MiddlewareParams & { toolName: ToolName; tilesetOp?: TilesetOp }): Preset[] {
  if (p.viewerMode === 'tools') {
    return (TOOLS_DATASETS[p.toolName] || []).map((a) => ({
      id: `tool-${p.toolName}-${a.id}`,
      label: a.label,
      type: a.type!,
      url:
        p.toolName === 'packages'
          ? `${MW}/3dtiles-self-contained/tileset.json?url=${encodeURIComponent(a.pkg!)}`
          : `${MW}/3dtiles-tools/tileset.json?tool=${encodeURIComponent(p.toolName)}&url=${encodeURIComponent(a.url!)}`,
    }));
  }
  if (p.selectedFormat === '3dtiles') {
    // Whole-tileset rewrite (implicit→explicit / legacy b3dm→1.1 upgrade) via the SAME generic
    // /3dtiles-tools endpoint the "Tools" mode pills already use — it already accepts an arbitrary
    // `url=`, not just the two hardcoded Tools presets, so any DIRECT tileset can be run through it.
    const wrap = (u: string) => (p.tilesetOp ? `${MW}/3dtiles-tools/tileset.json?tool=${p.tilesetOp}&url=${encodeURIComponent(u)}` : u);
    return DIRECT.map((d) => ({ id: d.id, label: `${d.icon} ${d.label}`, type: d.type, url: wrap(d.url) }));
  }
  if (p.selectedFormat === 'packages') {
    const viaServer: Preset[] = (TOOLS_DATASETS['packages'] || []).map((a) => ({
      id: `fmt-pkg-${a.id}`,
      label: `📦 ${a.label}`,
      type: a.type!,
      url: `${MW}/stream/tileset.json?format=${a.pkg!.toLowerCase().endsWith('.3tz') ? '3tz' : '3dtiles-pkg'}&url=${encodeURIComponent(a.pkg!)}`,
    }));
    // The same .3tz archives read in place by the browser (Tiles3tzPlugin, 3DTilesRendererJS only): range
    // requests on the archive itself, no tile server.
    const inPlace: Preset[] = (TOOLS_DATASETS['packages'] || []).filter((a) => a.pkg!.toLowerCase().endsWith('.3tz')).map((a) => ({
      id: `fmt-pkg-${a.id}-plugin`,
      label: `📦 ${a.label} · in place (3tz plugin)`,
      type: a.type!,
      url: /^https?:\/\//.test(a.pkg!) ? a.pkg! : `${ORIGIN}/${a.pkg!}`,
    }));
    return [...viaServer, ...inPlace];
  }
  if (p.selectedFormat === 'aggregate') {
    // /aggregate mosaics: one 3D Tiles endpoint over many datasets (see docs "Meta-tilesets").
    // `demo` sets are committed on the server; `iconem` is a machine-local set generated by
    // scripts/iconem-share-links.mjs. Mixed and point-cloud variants are typed `pointcloud` so the
    // point-size control reaches their points; meshes are unaffected by it.
    // The top bar's cache pill reaches every /stream child of a mosaic, which the server always opens
    // lazily: cache=none passes the prefetch on; cache=hierarchy makes the server drain a child's
    // hierarchy in the background once the client refines into it (/stream's cache=refine). `all`
    // (/convert) has no per-child meaning here: lazy.
    const cacheQ = p.cacheScope === 'hierarchy' ? '&cache=hierarchy' : `&prefetch=${p.prefetchN}`;
    const agg = (q: string) => `${MW}/aggregate/tileset.json?${q}${cacheQ}`;
    return [
      // Two mosaics: everything Iconem (a machine-local manifest of share links, so only where the
      // server has it — see TopBar's requiresSet filter), and every open or evaluation dataset from
      // outside Iconem. Sub-selections (Angkor, Mes Aynak, one format …) are the picker's job.
      // No dataset counts in these labels: TopBar prefixes each pill with its set's live count from demo.json.
      { id: 'agg-iconem-all', label: '🧩 Iconem — all formats', type: 'pointcloud', url: agg('set=iconem-full&nest=geodetic'), requiresSet: 'iconem-full' },
      // Iconem's public projects (those app.iconem.com shows without a login) are also a machine-local manifest:
      // shown only where the server has it and the full manifest is absent.
      { id: 'agg-iconem-public', label: '🧩 Iconem — public projects', type: 'mesh', url: agg('set=iconem-public&nest=geodetic'), requiresSet: 'iconem-public' },
      { id: 'agg-world', label: '🧩 World — every committed dataset (open + non-commercial + licence unknown + vendor demos + restricted)', type: 'mesh', url: agg('set=world&nest=geodetic') },
      // The same split by size (footprint under / from 50 km on its longer side): sites and cities apart from regions.
      { id: 'agg-world-small', label: '🧩 World — small datasets (under 50 km)', type: 'mesh', url: agg('set=world-small&nest=geodetic') },
      { id: 'agg-world-large', label: '🧩 World — large datasets (50 km and more)', type: 'mesh', url: agg('set=world-large&nest=geodetic') },
      { id: 'agg-world-all', label: '🧩 World + flai national LiDAR overviews + regional lidar (US, national and state-wide blocks)', type: 'mesh', url: agg('set=world-all&nest=geodetic') },
      { id: 'agg-open', label: '🧩 Open data — photomeshes, splats, point clouds, buildings, heritage', type: 'mesh', url: agg('set=open&nest=geodetic') },
      // Open data plus the regional lidar: the US lidar sets and the open sets' entries flagged `regional` (national or
      // state-wide lidar blocks, coarse region-wide surveys, since 2026-12-26): a set of its own, `open` unchanged.
      { id: 'agg-open-regional', label: '🧩 Open data + regional lidar (USGS 3DEP, NOAA, national and state-wide blocks)', type: 'mesh', url: agg('set=open-regional&nest=geodetic') },
      // The third licence class: the open sets' datasets whose source states no licence and no term (mostly public ArcGIS
      // items): out of Open data, in World.
      { id: 'agg-licence-unknown', label: '🧩 Licence unknown — public datasets whose source states no licence', type: 'mesh', url: agg('set=licence-unknown&nest=geodetic') },
      // Open with a non-commercial or no-derivatives clause (CC BY-NC, BY-NC-SA, BY-ND…): Open Heritage 3D's scans,
      // funes.world's splats and a few others. Out of Open data since 2026-12-23, in World.
      { id: 'agg-open-nc', label: '🧩 Open, non-commercial — Creative Commons NC / ND scans (Open Heritage 3D, funes.world…)', type: 'mesh', url: agg('set=open-nc&nest=geodetic') },
      // Interiors, building models, objects, homes and scans under 20 m: kept apart from the sites and cities, in no other set.
      { id: 'agg-small-scans', label: '🧩 Small scans — interiors, building models, objects, homes, scans under 20 m', type: 'mesh', url: agg('set=small-scans&nest=geodetic') },
      // Eleven scans under open licences, one or more per inhabited continent: what the /world page shows.
      { id: 'agg-world-sampler', label: '🧩 World sampler — a few open scans on every inhabited continent', type: 'pointcloud', url: agg('set=world-sampler&nest=geodetic') },
      // Straight from the producers: every 3D Tiles dataset of `world` a web page can read at its own address (open CORS,
      // a .json path, glTF 2.0 tiles, a sound tree): tiles come from their host, nothing through this server but the root.
      { id: 'agg-world-direct', label: '🧩 World — straight from the producers (no 3dtiled proxy)', type: 'pointcloud', url: agg('set=world&direct=browser&nest=geodetic') },
      // Plain 3D Tiles: every 3D Tiles dataset of `world` as it is (no glTF 1.0 upgrade, no point-cloud or I3S conversion).
      { id: 'agg-world-3dtiles', label: '🧩 World — plain 3D Tiles only (no conversion, no upgrade)', type: 'pointcloud', url: agg('set=world&format=3dtiles&upgrade=0&nest=geodetic') },
      { id: 'agg-esri-sites', label: '🧩 ArcGIS integrated meshes — single sites under 5 km²', type: 'mesh', url: agg('set=esri-sites&nest=geodetic') },
      { id: 'agg-plateau', label: '🧩 PLATEAU textured city models (Japan, CC BY 4.0)', type: 'mesh', url: agg('set=plateau&nest=geodetic') },
      { id: 'agg-esri-pointclouds', label: '🧩 ArcGIS colour point clouds — single surveys', type: 'pointcloud', url: agg('set=esri-pointclouds&nest=geodetic') },
      // Lidar without RGB (intensity or classification only): their tiles carry those attributes, and the viewer
      // shades a tile without colour by its intensity, else by its classes.
      { id: 'agg-esri-pointclouds-intensity', label: '🧩 ArcGIS lidar without colour — intensity or classes only', type: 'pointcloud', url: agg('set=esri-pointclouds-intensity&nest=geodetic') },
      // US public-domain lidar, one EPT per survey (USGS 3DEP projects, NOAA Digital Coast data sets): regional lidar,
      // under 50 km or not, so out of Open data and World (they blanket the country, as flai does); in open-regional and world-all.
      { id: 'agg-lidar-usa', label: '🧩 US lidar surveys under 50 km — USGS 3DEP and NOAA (public domain)', type: 'pointcloud', url: agg('set=lidar-usa&nest=geodetic') },
      { id: 'agg-lidar-usa-regional', label: '🧩 US regional lidar, 50 km and more — USGS 3DEP and NOAA (public domain)', type: 'pointcloud', url: agg('set=lidar-usa-regional&nest=geodetic') },
      // Not open data: survey, drone and engineering firms' point clouds and splat tilesets (mixed, so typed pointcloud).
      { id: 'agg-vendor-scans', label: '🧩 Vendor point clouds and splats (not open data)', type: 'pointcloud', url: agg('set=vendor-scans&nest=geodetic') },
      // Gaussian-splat tilesets (KHR_gaussian_splatting + SPZ): typed `splat` so the splat plugin is on for the mosaic.
      { id: 'agg-japan-pointclouds', label: '🧩 Japan colour aerial point clouds (Tokyo, Shizuoka, Yamanashi, Noto)', type: 'pointcloud', url: agg('set=japan-pointclouds&nest=geodetic') },
      { id: 'agg-splats-world', label: '🧩 Gaussian-splat tilesets worldwide', type: 'splat', url: agg('set=splats-world&nest=geodetic') },
    ];
  }
  if (p.selectedFormat === 'bing' || p.selectedFormat === 'google') {
    // Two whole-globe photogrammetry meshes with the same pills, so that one can be checked against the other at
    // the same place. Bing goes through the middleware (/bing unwraps its td1 manifest); Google Photorealistic 3D
    // Tiles are already 3D Tiles and load straight from Google with the deployment's own Maps key (google.ts).
    const bing = p.selectedFormat === 'bing';
    if (!bing && !GOOGLE_MAPS_API_KEY) return [];
    const globeUrl = bing ? `${MW}/bing/tileset.json?g=15530` : `https://tile.googleapis.com/v1/3dtiles/root.json?key=${GOOGLE_MAPS_API_KEY}`;
    const id = bing ? 'bing' : 'google', name = bing ? '🗺 Bing 3D' : '🌍 Google 3D';
    return [
      { id: `${id}-world`, label: `${name} — ${bing ? 'world (td1)' : 'world'}`, type: 'mesh', url: globeUrl, global: true },
      { id: `${id}-roma`, label: `${name} — Roma`, type: 'mesh', url: globeUrl, global: true, flyTo: { lon: 12.4924, lat: 41.8902, height: 1200 } },
      { id: `${id}-washington`, label: `${name} — Washington`, type: 'mesh', url: globeUrl, global: true, flyTo: { lon: -77.0353, lat: 38.8895, height: 1600 } },
      { id: `${id}-berlin`, label: `${name} — Berlin`, type: 'mesh', url: globeUrl, global: true, flyTo: { lon: 13.3777, lat: 52.5163, height: 1200 } },
    ];
  }
  if (p.selectedFormat === 'buildings') {
    // Overture Maps footprints, extruded by the tile server when a tile is asked for (/buildings): one tileset
    // for the whole world, so every preset is the same URL and another place to fly to.
    const url = `${MW}/buildings/tileset.json?${buildingsQuery(p.buildings, p.transformOp)}`;
    const at = (id: string, name: string, lon: number, lat: number, height = 1200): Preset => ({ id: `buildings-${id}`, label: `🏢 Buildings — ${name}`, type: 'mesh', url, global: true, flyTo: { lon, lat, height } });
    return [
      at('paris', 'Paris', 2.3376, 48.8606),
      at('montmartre', 'Montmartre (landmark model)', 2.3430, 48.8867, 500),
      at('freiburg', 'Freiburg', 7.8522, 47.9959, 900),
      at('manhattan', 'Manhattan', -73.9857, 40.7484, 1800),
      { id: 'buildings-world', label: '🏢 Buildings — world', type: 'mesh', url, global: true },
    ];
  }
  if (p.selectedFormat === 'threemx') {
    const tmx = (mdl: string) => `${MW}/stream/tileset.json?format=threemx&url=${encodeURIComponent(mdl)}`;
    // rawSrc = the actual .3mx/.3mxb source, NOT the MW-wrapped url — without it, toggling "raw url"
    // ON has nothing to switch the field to and silently keeps showing the wrapped middleware URL.
    return [
      { id: '3mx-tende', label: '🏛 Tende village (dept06, colormap)', type: 'mesh', url: tmx('https://3d.departement06.fr/3mx/2019_07_Village_Tende_Resolution/Scene/2019_07_Village_Tende_Resolution.3mx'), rawSrc: 'https://3d.departement06.fr/3mx/2019_07_Village_Tende_Resolution/Scene/2019_07_Village_Tende_Resolution.3mx' },
      { id: '3mx-byu', label: '🏛 BYU Athletic (RGB)', type: 'mesh', url: tmx('https://campusmodel.groups.et.byu.net/Athletic_Buildings_3MX/Scene/Athletic_Buildings_3MX.3mx'), rawSrc: 'https://campusmodel.groups.et.byu.net/Athletic_Buildings_3MX/Scene/Athletic_Buildings_3MX.3mx' },
      { id: '3mx-chapelle', label: '🏛 Chapelle (scanit, .3mxb)', type: 'mesh', url: tmx('https://www.scanit-alsace.fr/PARTAGE/CHAPELLE/Scene/Data/MESH.3mxb'), rawSrc: 'https://www.scanit-alsace.fr/PARTAGE/CHAPELLE/Scene/Data/MESH.3mxb' },
    ];
  }
  if (p.selectedFormat === 'geosplats') {
    const gs = (mdl: string) => `${MW}/stream/tileset.json?format=geosplats&url=${encodeURIComponent(mdl)}&lod=5&ge=${p.densityError ? 'density' : 'box'}`;
    // Same rawSrc fix as threemx above — the raw source is the MapTiler splats model.json URL.
    return [
      { id: 'gs-1', label: '✨ Jastrzębia Góra, Poland', type: 'splat', url: gs('https://api.maptiler.com/splats/019e67bf-b89b-743d-91dd-79f7f4b4bd4e/model.json?key=GKF1QdQ4MpjgqtKiQuxR'), rawSrc: 'https://api.maptiler.com/splats/019e67bf-b89b-743d-91dd-79f7f4b4bd4e/model.json?key=GKF1QdQ4MpjgqtKiQuxR' },
      { id: 'gs-2', label: '✨ Baltimore Hotel Miami', type: 'splat', url: gs('https://api.maptiler.com/splats/019e5ff3-e23b-7063-bed2-c385d3e96d99/model.json?key=mNLmXyaTH4gRlwJHSYWp'), rawSrc: 'https://api.maptiler.com/splats/019e5ff3-e23b-7063-bed2-c385d3e96d99/model.json?key=mNLmXyaTH4gRlwJHSYWp' },
    ];
  }
  const f = fmtMeta(p.selectedFormat);
  if (!f) return [];
  const pills: Preset[] = f.assets
    .map((a) => ({
      id: `${f.fmt}-${a.id}`,
      label: `${f.icon} ${a.label}`,
      type: a.type ?? f.type,
      url: assetUrl(f, a, p),
      octree: f.octree,
      sh: a.sh,
      rawSrc: srcUrl(a.streamSrc ?? a.src!),
    }))
    .filter((pr) => pr.url);
  pills.push({ id: `${f.fmt}-custom`, label: `${f.icon} ✎ custom url`, type: f.type, url: '__custom__', custom: true, octree: f.octree });
  return pills;
}

export { FORMATS, DIRECT, PSEUDO_FORMATS, fmtMeta, canCentroids };
