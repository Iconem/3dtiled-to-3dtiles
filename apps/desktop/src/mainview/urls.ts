/**
 * Pure helpers: the tileset URL for a dataset, the preview and viewer links, and the CLI command
 * equivalent to an export. No DOM, no state — what the components compute from their inputs.
 */
import { CATALOG } from './catalog';
import { base, docsUrl, staticPort, viewerUrl } from './host';
import type { DatasetOptions } from './library';

export const PLACEMENT = ['lon', 'lat', 'alt', 'heading', 'scale'] as const;

export const EMPTY_FORM: Required<DatasetOptions> = { src: '', format: '', cache: 'none', lon: '', lat: '', alt: '', heading: '', scale: '', params: '' };

/**
 * The stream options of each format, as the demo viewer offers them (its pills and menus): the dataset card's Advanced
 * section shows those of the dataset's format, '' being the server's default. Kept as one query string in the form
 * (`params`); a key the current format does not read is not sent (advancedParams), so a value chosen for another
 * dataset does not follow. `send` maps a choice to what is sent when that differs from the choice (null: nothing):
 * how a format gets another default than the server's (the buildings' meshopt and lean, made for Blender).
 */
export interface StreamOption { key: string; label: string; formats: readonly string[]; choices: readonly { value: string; label: string }[]; title: string; send?: Readonly<Record<string, string | null>>; output?: boolean }
/**
 * `output`: the option shapes the tiles the server sends (compression, hierarchy, read-ahead), whatever the dataset is
 * read from. The card lists those apart, under Output, and a value kept in the form follows to the next dataset that
 * takes it (one chosen Meshopt stays Meshopt).
 */
const POINTS = ['copc', 'potree'] as const;
const SPLATS = ['sog', 'lcc', 'lcc2', 'rad', 'geosplats'] as const;
const MESHES = ['i3s', 'threemx', 'osgb', 'nexus', 'package'] as const;
/** Point clouds read through /stream: their tiles take meshopt too (Draco is for triangles). */
const POINT_STREAMS = ['copc', 'potree', 'vpc'] as const;
export const STREAM_OPTIONS: readonly StreamOption[] = [
  { key: 'tiling', label: 'Hierarchy', formats: POINTS, output: true, title: 'Implicit: subtrees of availability, read level by level (the default). Explicit: every tile written out in the tileset JSON, for clients without implicit tiling (needed by the extractor)',
    choices: [{ value: '', label: 'Implicit' }, { value: 'explicit', label: 'Explicit' }] },
  { key: 'attributes', label: 'Point attributes', formats: POINTS, title: 'LAS dimensions the tiles carry besides colour, to colour by them in a client (_INTENSITY, _CLASSIFICATION)',
    choices: [{ value: '', label: 'Colour only' }, { value: 'intensity', label: 'Intensity' }, { value: 'classification', label: 'Classification' }, { value: 'intensity,classification', label: 'Both' }] },
  { key: 'curved', label: 'Curvature', formats: ['copc', 'vpc', 'aggregate'], title: 'COPC placement. Tangent plane: exact at the origin, d²/2R above the ground away from it. Curved: each tile placed on the ellipsoid. Auto: curved past a 20 km extent',
    choices: [{ value: '', label: 'Auto' }, { value: 'on', label: 'Curved' }, { value: 'off', label: 'Tangent plane' }] },
  { key: 'sh', label: 'Harmonics', formats: ['rad', 'sog', 'lcc2'], title: 'View-dependent colour: keep the splats\' spherical harmonics up to this degree (larger tiles). Off: base colour only',
    choices: [{ value: '', label: 'Off' }, { value: '1', label: 'Degree 1' }, { value: '2', label: 'Degree 2' }, { value: '3', label: 'Degree 3' }] },
  { key: 'centroids', label: 'Splats as', formats: SPLATS, title: 'Points: each splat\'s centre as a glTF point, for clients that draw no Gaussian splats',
    choices: [{ value: '', label: 'Gaussians' }, { value: '1', label: 'Points' }] },
  { key: 'ge', label: 'Tile error', formats: ['i3s', 'lcc', 'lcc2', 'geosplats'], output: true, title: 'Box: from the size of each box (the default, density for GeoSplats). Density: from what the tile draws, never above the box rule; tiles refine later, so less is loaded',
    choices: [{ value: '', label: 'Default' }, { value: 'box', label: 'Box' }, { value: 'density', label: 'Density' }] },
  // compression: every mesh and point format (/stream, and /convert once per tile); not splats, whose Gaussian tiles
  // are compressed already (KHR_gaussian_splatting with SPZ)
  { key: 'transform', label: 'Compression', formats: MESHES, output: true, title: 'Re-encode each tile: Meshopt or Draco (smaller), or decompress (for clients without those decoders). About 20 ms more per tile on the server: worth it over a network, not on this computer.',
    choices: [{ value: '', label: 'As built' }, { value: 'meshopt', label: 'Meshopt' }, { value: 'draco', label: 'Draco' }, { value: 'decompress', label: 'Decompress' }] },
  { key: 'transform', label: 'Compression', formats: POINT_STREAMS, output: true, title: 'Meshopt: each point tile quantized and compressed, about a third of the bytes (Autzen: 1.7 MB to 0.6 MB a tile), for about 20 ms more per tile on the server. Worth it over a network, not on this computer.',
    choices: [{ value: '', label: 'As built' }, { value: 'meshopt', label: 'Meshopt' }] },
  { key: 'lean', label: 'Attributes', formats: MESHES, output: true, title: 'Lean: no normals, and no texture coordinates where there is no texture; faces that meet share their corners. NYC buildings (I3S): 14.5 MB to 2.1 MB of tiles, 0.37 MB on the wire with Meshopt against 1.15 MB. For a client that shades faces itself (Blender, 3DTilesRendererJS); CesiumJS draws such a tile unlit',
    choices: [{ value: '', label: 'All' }, { value: '1', label: 'Lean (no normals)' }] },
  // the demo viewer's other pills that change the URL: prefetch (lazy streams), and the aggregate's group bounds,
  // ground snap and newest-version filter
  { key: 'prefetch', label: 'Prefetch', formats: [...POINTS, 'vpc', ...SPLATS, ...MESHES, 'aggregate'], output: true, title: 'Stream mode only: hierarchy levels the server reads ahead in the background when the tileset opens (1 by default). 0 reads nothing ahead; more makes the first refinements quicker',
    choices: [{ value: '', label: 'Default (1)' }, { value: '0', label: 'None' }, { value: '2', label: '2 levels' }, { value: '3', label: '3 levels' }] },
  { key: 'bv', label: 'Group bounds', formats: ['aggregate'], title: 'How the mosaic’s group tiles are bounded: the quadtree cell itself (the default), or a sphere, region or box fitted to the datasets inside',
    choices: [{ value: '', label: 'Cell' }, { value: 'sphere', label: 'Sphere' }, { value: 'region', label: 'Region' }, { value: 'box', label: 'Box' }] },
  { key: 'snap', label: 'Ground snap', formats: ['aggregate'], title: 'Put each dataset on the ground, one by one: on the WGS84 ellipsoid, or on the Mapterhorn terrain (ellipsoidal heights, as Cesium World Terrain or a quantized-mesh terrain expect)',
    choices: [{ value: '', label: 'Off' }, { value: 'wgs84', label: 'Ellipsoid' }, { value: 'mapterhorn-ellipsoid', label: 'Terrain' }] },
  // buildings made on request (/buildings): what the mesh looks like and what it stands on
  { key: 'roofs', label: 'Roofs', formats: ['buildings'], title: 'Shaped: the roof each building states (gabled, hipped, dome…), where its footprint can carry one. Flat: every roof flat, a little quicker and lighter',
    choices: [{ value: '', label: 'Shaped' }, { value: 'flat', label: 'Flat' }] },
  { key: 'terrain', label: 'Ground', formats: ['buildings'], title: 'What buildings stand on. Terrain: Mapterhorn, in ellipsoidal heights (as Cesium World Terrain expects) or in sea-level heights. Ellipsoid: no terrain is read, tiles come quicker; for a client that draws no terrain',
    choices: [{ value: '', label: 'Terrain' }, { value: 'none', label: 'Ellipsoid (none)' }, { value: 'mapterhorn', label: 'Terrain, sea level' }] },
  { key: 'colors', label: 'Colours', formats: ['buildings'], title: 'From the source: the wall and roof colours a building states. Plain: one wall colour and one roof colour for all',
    choices: [{ value: '', label: 'From the source' }, { value: 'plain', label: 'Plain' }] },
  { key: 'facade', label: 'Wall colour', formats: ['buildings'], title: 'The colour of a wall that states none',
    choices: [{ value: '', label: 'Off-white' }, { value: 'ffffff', label: 'White' }, { value: 'c8c8c8', label: 'Grey' }, { value: 'd9c7a3', label: 'Sand' }, { value: 'b5654a', label: 'Brick' }] },
  { key: 'parents', label: 'From afar', formats: ['buildings'], title: 'What is drawn before the full detail (zoom 14) loads. All coarse: Overture’s coarse tiles as they are. Large buildings: those tiles thinned (lighter). Nothing: full detail only, from about 5 km',
    choices: [{ value: '', label: 'All coarse' }, { value: 'thin', label: 'Large buildings' }, { value: 'none', label: 'Nothing' }] },
  // the defaults here are meshopt and lean, the lightest tiles, which Blender reads (cesium-native decodes meshopt);
  // the server's own defaults stay plain and whole, for CesiumJS, which draws a tile without normals unlit
  { key: 'transform', label: 'Compression', formats: ['buildings'], output: true, title: 'Meshopt (the default): quantized, compressed tiles, gzipped too, 40 % of the bytes of a plain tile. None: plain glTF, gzipped, for a client without a meshopt decoder',
    choices: [{ value: '', label: 'Meshopt' }, { value: 'none', label: 'None (gzip)' }], send: { '': 'meshopt', none: null } },
  { key: 'lean', label: 'Attributes', formats: ['buildings'], output: true, title: 'Lean (the default): no normals, feature ids or attribute table, and faces share their corners: a third of the bytes. For a client that shades faces itself and picks no building, such as Blender. All: what CesiumJS needs to light the walls and name a building',
    choices: [{ value: '', label: 'Lean (no normals, no ids)' }, { value: 'all', label: 'All (normals, ids, table)' }], send: { '': '1', all: null } },
  { key: 'landmarks', label: 'Landmarks', formats: ['buildings'], title: 'Models of landmark buildings from Open Landmarks (Paris, San Francisco, London) in place of the extruded footprints, in the full-detail tiles. Reviewed: those whose rights were checked (24, all in Paris). With those in review: 88, rights not checked yet',
    choices: [{ value: '', label: 'None' }, { value: '1', label: 'Reviewed [24]' }, { value: 'all', label: 'Reviewed and in review [88]' }] },
  { key: 'latest', label: 'Versions', formats: ['aggregate'], title: 'Every version of a dataset, or only the newest of each',
    choices: [{ value: '', label: 'All' }, { value: '1', label: 'Newest only' }] },
];
export const optionsFor = (format: string) => STREAM_OPTIONS.filter((o) => o.formats.includes(format));

/** The Advanced options the dataset's format reads, as a query string ('' for none). */
export function advancedParams(o: DatasetOptions): string {
  const fmt = o.format || guessFormat(o.src);
  const given = new URLSearchParams(o.params ?? '');
  const q = new URLSearchParams();
  for (const opt of optionsFor(fmt)) {
    let v = given.get(opt.key) ?? '';
    if (!opt.choices.some((c) => c.value === v)) v = '';
    const sent = opt.send && v in opt.send ? opt.send[v] : v;
    if (sent) q.set(opt.key, sent);
  }
  if (q.has('centroids')) q.delete('sh');           // a point has no harmonics
  // dz: a vertical move in metres along local up, for a dataset already on the globe (the Iconem height hint sets it)
  const dz = Number(given.get('dz'));
  if (given.get('dz') && Number.isFinite(dz) && dz !== 0 && fmt !== 'aggregate' && fmt !== 'bing') q.set('dz', String(dz));
  return q.toString();
}

/** What a set manifest says of a dataset's placement on its platform (the `setPlacement` RPC). */
export interface PlatformPlacement { format: string; shift?: number[]; googleOffset?: number; cesiumOffset?: number; epsg?: string }

/**
 * The net height a platform moves a point cloud by, combined as the server's aggregate-placement.js does (the shift
 * first, then minus the Google offset, or else plus a typed Cesium offset, along local up): `{ dz }` when that is all
 * it does, `{ other: true }` when its shift also turns, scales or moves it sideways, null when it moves nothing or is
 * not a point cloud (a 3D Tiles shift goes through the tileset's own frame, not along up).
 */
export function platformHeight(p: PlatformPlacement | null): { dz: number } | { other: true } | null {
  if (!p || (p.format !== 'potree' && p.format !== 'copc')) return null;
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  let dz = 0;
  if (p.shift?.length === 16) {
    const s = p.shift;
    if (I.some((v, i) => Math.abs(s[i]! - v) > 1e-6) || Math.abs(s[15]! - 1) > 1e-6 || Math.hypot(s[12]!, s[13]!) > 0.005) return { other: true };
    dz = s[14]!;
  }
  dz += p.googleOffset ? -p.googleOffset : p.cesiumOffset ? p.cesiumOffset : 0;
  dz = Math.round(dz * 1000) / 1000;
  return dz ? { dz } : null;
}

/** Metres as the hint shows them: up to 2 decimals, a real minus sign. */
export const metres = (v: number) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${Math.abs(Math.round(v * 100) / 100)} m`;

/**
 * `/tiles` is the front door: it dispatches to /stream for cache=none|hierarchy and /convert for
 * cache=full, so the UI does not have to encode that routing rule a second time.
 */
export function buildUrlFrom(o: DatasetOptions): string {
  if (!base) return '';
  if (o.format === 'bing') return `${base}/bing/tileset.json`;
  if (o.format === 'buildings') { const q = advancedParams(o); return `${base}/buildings/tileset.json${q ? `?${q}` : ''}`; }
  if (!o.src) return '';
  if (o.format === 'aggregate') return aggregateUrl(o.src, o.cache, advancedParams(o));
  const q = new URLSearchParams();
  q.set('url', o.src);
  if (o.format) q.set('format', o.format);
  q.set('cache', o.cache);
  for (const k of PLACEMENT) {
    const v = o[k];
    if (v != null && v !== '') q.set(k, v);
  }
  for (const [k, v] of new URLSearchParams(advancedParams(o))) q.set(k, v);
  return `${base}/tiles/tileset.json?${q.toString()}`;
}

/** A set of the app's sets folder is named by its name; anything else is a manifest's path or URL. */
export const isSetName = (src: string) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(src.trim());

/**
 * An aggregate set's mosaic: `?set=<name>` for one in the app's sets folder, `?manifest=<path or URL>` for a manifest
 * read in place (a NAS, a web endpoint). Nested on the geodetic quadtree; `cache=hierarchy` opens children lazily.
 */
export function aggregateUrl(src: string, cache?: string, params = ''): string {
  if (!base || !src.trim()) return '';
  const q = new URLSearchParams();
  if (isSetName(src)) q.set('set', src.trim()); else q.set('manifest', src.trim().replace(/^"(.*)"$/, '$1'));
  q.set('nest', 'geodetic');
  if (cache === 'hierarchy') q.set('cache', 'hierarchy');
  for (const [k, v] of new URLSearchParams(params)) q.set(k, v);
  return `${base}/aggregate/tileset.json?${q.toString()}`;
}

/** The stock Cesium harness, served by the static server the main process started. */
export const previewUrl = (u: string) =>
  staticPort ? `http://127.0.0.1:${staticPort}/cesium-harness.html?url=${encodeURIComponent(u)}` : '';

/** The demo viewer, told to load a tileset on start (its `?load=` parameter). */
export function viewerLink(tilesetUrl: string, type = 'mesh'): string {
  if (!viewerUrl || !tilesetUrl) return '';
  return `${viewerUrl}/?mode=stream&format=3dtiles&renderer=3dtrjs&type=${type}&load=${encodeURIComponent(tilesetUrl)}`;
}

export const typeOfFormat = (format: string) => (['copc', 'potree', 'vpc'].includes(format) ? 'pointcloud' : ['sog', 'lcc', 'lcc2', 'rad', 'geosplats'].includes(format) ? 'splat' : 'mesh');
export const kindOf = (fmt: string) => CATALOG.find((g) => g.format === fmt)?.kind ?? 'mesh';
export const iconOf = (fmt: string) => CATALOG.find((g) => g.format === fmt)?.icon ?? '◱';

/**
 * The format a dataset's name says, for the format chip and the preview's renderer type: '' when the name does not
 * tell. The server detects on its own (and looks further than the name); this is only what the window shows.
 */
export function guessFormat(src: string): string {
  const name = src.trim().split('?')[0]!.replace(/[\\/]+$/, '').toLowerCase();
  if (!name) return '';
  if (/\.copc\.laz$/.test(name)) return 'copc';
  if (/\.vpc(\.gz)?$/.test(name) || /\.gridvpc(\.json)?(\.gz)?$/.test(name)) return 'vpc';
  if (/\.lcc2$/.test(name)) return 'lcc2';
  if (/\.nx[sz]$/.test(name)) return 'nexus';
  if (/(^|[\\/])(cloud\.js|metadata\.json)$/.test(name) || /hierarchy\.bin$/.test(name)) return 'potree';
  if (/(^|[\\/])lod-meta\.json$/.test(name)) return 'sog';
  if (/\.lcc$/.test(name)) return 'lcc';
  if (/\.rad$/.test(name)) return 'rad';
  if (/\.slpk$/.test(name) || /sceneserver/.test(name)) return 'i3s';
  if (/\.3mxb?$/.test(name)) return 'threemx';
  if (/\.osgb$/.test(name) || /(^|[\\/])metadata\.xml$/.test(name) || /_osgb\.zip$/.test(name) || /grididx_osgb\.csv$/.test(name)) return 'osgb';
  if (/\.(3tz|3dtiles)$/.test(name)) return 'package';
  return '';
}

/**
 * A word that is a random key, not a name: 10 characters or more, at least 3 digits and 3 letters, switching between
 * digits and letters 4 times or more ("7qaz52XkpwR08MLnBtUv41"). Names keep their digits together ("V2", "L93",
 * "20mm", "2023", "3dtiles", "Building3DModelV2").
 */
const randomWord = (w: string) => w.length >= 10 && (w.match(/\d/g)?.length ?? 0) >= 3 && (w.match(/[a-z]/gi)?.length ?? 0) >= 3
  && (w.match(/\d(?=[a-z])|[a-z](?=\d)/gi)?.length ?? 0) >= 4;
/** How much of a segment is random keys, split at _ - . and spaces: a share id with an underscore in it is still one. */
function randomShare(t: string): number {
  const random = t.split(/[_\-. ]+/).filter(randomWord).reduce((n, w) => n + w.length, 0);
  return t.length ? random / t.length : 0;
}

/** A path segment that names nothing: a UUID, a hash, a long run of digits or hex, a random key, or a generic word. */
export function isOpaqueName(s: string): boolean {
  const t = s.replace(/\.[a-z0-9]{1,6}$/i, '');
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)
    // a hash (6 hex digits or more, a digit among them), a long number, or a long run of letters and digits with no
    // separator, as share links and storage keys are ("Q4TZ8W1cHdLmPvRs0YbE7nXa2KfG5jUw"); names have _ - . or spaces
    || (/^[0-9a-f]{6,}$/i.test(t) && /\d/.test(t)) || /^\d{5,}$/.test(t)
    || (t.length >= 16 && /\d/.test(t) && /[a-z]/i.test(t) && !/[_\-. ]/.test(t))
    || randomShare(t) >= 0.5
    || /^(s|api|v\d+|data|files?|tiles?|tileset|scene|layers?|\d+|output|out|public|static|assets?|latest|sceneserver|mapserver|featureserver|services|rest|arcgis|hosted)$/i.test(t);
}

const ADJ = ['amber', 'bold', 'calm', 'dusky', 'eager', 'fair', 'gentle', 'hazel', 'ivory', 'jolly', 'keen', 'lofty', 'mellow', 'noble', 'olive', 'proud', 'quiet', 'rosy', 'sunny', 'tidy', 'urban', 'vivid', 'warm', 'young', 'zesty', 'brisk', 'crisp', 'misty', 'stony', 'sandy', 'silver', 'velvet'];
const NOUN = ['arch', 'basin', 'cairn', 'delta', 'fjord', 'grove', 'harbor', 'island', 'keep', 'lagoon', 'mesa', 'nave', 'oasis', 'plaza', 'quarry', 'ridge', 'spire', 'temple', 'valley', 'wharf', 'abbey', 'bridge', 'canyon', 'dune', 'forum', 'gate', 'hill', 'tower', 'vault', 'cliff', 'citadel', 'atrium'];

/** Three friendly words, always the same for the same source: the last fallback for a name. */
export function friendlyName(src: string): string {
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return `${ADJ[h % 32]}-${ADJ[(h >>> 5) % 32]}-${NOUN[(h >>> 10) % 32]}`;
}

/**
 * Short display name from a path or URL: the entry file name is the same for every dataset, and share links end in
 * an id, so the nearest readable segment wins, then three friendly words. The dataset's own title (datasetTitle,
 * read afterwards) replaces it when the source has one.
 */
export function nameFor(src: string): string {
  const clean = src.split(/[?#]/)[0]!.replace(/[\\/]+$/, '');
  // decoded before it is split: an encoded slash (%2F) inside a segment is a folder too
  let path = clean.replace(/^[a-z]+:\/\/[^/]+/i, '');
  try { path = decodeURIComponent(path); } catch { /* kept as typed */ }
  const parts = path.split(/[\\/]/).filter(Boolean);
  if (parts.length && /^(tileset\.json|cloud\.js|metadata\.json|lod-meta\.json|meta\.lcc|ept\.json|3dscenelayer\.json)$/i.test(parts[parts.length - 1]!)) parts.pop();
  for (let i = parts.length - 1; i >= 0 && i >= parts.length - 5; i--) {
    if (!isOpaqueName(parts[i]!) && !/^[a-z]:$/i.test(parts[i]!)) return parts[i]!;
  }
  return friendlyName(src);
}

export const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

const docsBase = docsUrl.replace(/\/$/, '');
export const DOC_LINKS = {
  exportDoc: docsBase ? `${docsBase}/guide/desktop-app#export-to-a-folder` : '#',
  cliDoc: docsBase ? `${docsBase}/guide/cli-usage#export-a-tileset-to-a-folder` : '#',
  middleware: base ? `${base}/` : '#',
};

// ── export ──────────────────────────────────────────────────────────────────────────────────────

/** The export card's own settings, next to the dataset form. */
export interface ExportSettings {
  outDir: string;
  method: 'crawl' | 'convert';
  runner: 'server' | 'cli';
  depth: string;
  verify: string;
  hierarchyErrors: string;
  /** Tile worker threads: '' is one thread, 'auto' (the app's default), or a count. The app's one setting (App.tsx). */
  workers: string;
  keepImplicit: boolean;
  pack3tz: boolean;
  pack3dtiles: boolean;
  convTiling: string;
  convScale: string;
  convGeScale: string;
  convGeLayer: string;
  convCentroids: boolean;
  /** Splats: the highest degree of spherical harmonics kept, '' for none. */
  convSh: string;
  /** Streamed SOG: the scene's up axis ('' is z) and the splats merged into one tile ('' is the converter's 100 000). */
  convUp: string;
  convSplatBudget: string;
  /** Nexus: how its DAG becomes a tree ('' is levels). */
  convDag: string;
}

/**
 * What the offline converter of each format reads (packages/convert, and the `convert()` of each *-to-3dtiles
 * package): the export form shows these and no others. A format that is not listed has no offline converter (3MX,
 * OSGB, GeoSplats, a VPC): it is exported by copying the stream.
 */
export const CONVERT_OPTIONS: Record<string, readonly ConvertOption[]> = {
  copc: ['tiling'], potree: ['tiling'],
  rad: ['scale', 'geScale', 'geLayer', 'sh', 'centroidsOnly'],
  sog: ['splatBudget', 'up', 'sh', 'centroidsOnly'],
  lcc: ['centroidsOnly'], lcc2: ['sh', 'centroidsOnly'],
  nexus: ['dag', 'geScale'],
  i3s: [],
};
export type ConvertOption = 'tiling' | 'scale' | 'geScale' | 'geLayer' | 'sh' | 'up' | 'splatBudget' | 'dag' | 'centroidsOnly';
/** The format the form goes by: the one chosen, else what the name says, else '' (the converter looks in the file). */
export const formatOf = (f: DatasetOptions) => f.format || guessFormat(f.src);

export const DEFAULT_EXPORT: ExportSettings = {
  outDir: '', method: 'crawl', runner: 'server', depth: '', verify: 'sample', hierarchyErrors: 'error', workers: 'auto',
  keepImplicit: true, pack3tz: false, pack3dtiles: false,
  convTiling: '', convScale: '', convGeScale: '', convGeLayer: '', convCentroids: false,
  convSh: '', convUp: '', convSplatBudget: '', convDag: '',
};

/** What `POST /export` takes, built from the dataset form and the export card. */
export function exportRequest(f: DatasetOptions, s: ExportSettings) {
  const depth = s.depth.trim();
  const pack = [s.pack3tz && '3tz', s.pack3dtiles && '3dtiles'].filter(Boolean) as string[];
  // only what this format's converter reads: an option typed for another dataset does not follow to this one
  const reads = new Set<ConvertOption>(CONVERT_OPTIONS[formatOf(f)] ?? []);
  const options: Record<string, unknown> = {};
  for (const [v, key] of [[s.convTiling, 'tiling'], [s.convUp, 'up'], [s.convDag, 'dag']] as const) {
    if (v && reads.has(key)) options[key] = v;
  }
  for (const [v, key] of [[s.convScale, 'scale'], [s.convGeScale, 'geScale'], [s.convGeLayer, 'geLayer'], [s.convSh, 'sh'], [s.convSplatBudget, 'splatBudget']] as const) {
    if (v.trim() !== '' && reads.has(key)) options[key] = Number(v.trim());
  }
  if (s.convCentroids && reads.has('centroidsOnly')) options['centroidsOnly'] = true;
  return {
    method: s.method,
    url: buildUrlFrom(f), src: f.src, format: f.format, outDir: s.outDir.trim(),
    maxDepth: depth === '' ? null : Number(depth), keepImplicit: s.keepImplicit, pack, options,
    verify: s.verify,
    hierarchyErrors: s.hierarchyErrors,
    workers: s.workers || null,
  };
}

export type ExportRequest = ReturnType<typeof exportRequest>;

const q = (s: string) => `"${s.replace(/"/g, '\\"')}"`;

/**
 * The CLI doing the same thing, as argv arrays (after `node`, from the repo root): what the card
 * displays AND what "Run in: CLI subprocess" executes, so the two cannot drift. `then` is the pack
 * step for the offline converter, whose default path has no `--pack`.
 */
export function exportCliArgs(r: ExportRequest): { args: string[]; then?: string[] } {
  const out = r.outDir || '<empty folder>';
  if (r.method === 'crawl') {
    const args = ['packages/convert/cli.js', 'export', r.url || '<tileset url>', out];
    if (r.maxDepth != null) args.push('--max-depth', String(r.maxDepth));
    if (r.keepImplicit) args.push('--keep-implicit');
    if (r.pack.length) args.push('--pack', r.pack.join(','));
    if (r.verify !== 'sample') args.push('--verify', r.verify);
    if (r.hierarchyErrors !== 'error') args.push('--hierarchy-errors', r.hierarchyErrors);
    // no --workers: a crawl's tiles are built by the server it reads from, not by this process
    return { args };
  }
  const o = r.options;
  const args = ['packages/convert/cli.js', r.src || '<source>', out];
  if (r.format) args.push('--format', r.format);
  if (o['tiling']) args.push('--tiling', String(o['tiling']));
  for (const [key, fl] of [['scale', '--scale'], ['geScale', '--ge-scale'], ['geLayer', '--ge-layer'], ['sh', '--sh'], ['splatBudget', '--splat-budget'], ['up', '--up'], ['dag', '--dag']] as const) {
    if (o[key] != null) args.push(fl, String(o[key]));
  }
  if (o['centroidsOnly']) args.push('--centroids-only');
  if (r.verify !== 'sample') args.push('--verify', r.verify);
  if (r.hierarchyErrors !== 'error') args.push('--hierarchy-errors', r.hierarchyErrors);
  if (r.workers) args.push('--workers', r.workers);
  if (!r.pack.length) return { args };
  const name = out.split(/[\\/]/).filter(Boolean).pop() || 'tileset';
  return { args, then: ['scripts/pack-3dtiles.mjs', out, `${out}/${name}`] };
}

/** Shell-ish rendering for display/copy: plain tokens bare, anything else (paths, URLs) quoted. */
const shellLine = (args: string[]) => ['node', ...args].map((a) => (/^[\w.,/=-]+$/.test(a) ? a : q(a))).join(' ');

/** The CLI command doing the same thing (from the repo root; `3dtiled` once the package is linked). */
export function exportCli(r: ExportRequest): string {
  const { args, then } = exportCliArgs(r);
  return then ? `${shellLine(args)}\n# then (writes both .3tz and .3dtiles):\n${shellLine(then)}` : shellLine(args);
}

/** One block per step of the run, as the progress bar shows it. */
export interface Steps { step: number | null; steps: number; done?: number | null; total?: number | null }

/** A tiler run's progress: its step (`[2/4] label`, packages/tilers), and the count the step reports, if any. */
export interface TilerProgress extends Steps { unit?: string; rate?: number | null }

/**
 * The tilers CLI's output → the step it is at (the last `[i/n] …` line) and, after that line, the last
 * `TILER_PROGRESS {"done":…,"total":…,"unit":…,"rate":…}` a step printed (Roofer's buildings, the CityJSON reader's tiles).
 */
export function tilerProgress(lines: string[]): TilerProgress | null {
  let at = -1, step = 0, steps = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^\[(\d+)\/(\d+)\] /.exec(lines[i]!);
    if (m) { at = i; step = Number(m[1]); steps = Number(m[2]); break; }
  }
  if (at < 0) return null;
  for (let i = lines.length - 1; i > at; i--) {
    const l = lines[i]!;
    if (!l.startsWith('TILER_PROGRESS ')) continue;
    try {
      const p = JSON.parse(l.slice('TILER_PROGRESS '.length)) as { done?: number; total?: number | null; unit?: string; rate?: number };
      return { step, steps, done: p.done ?? null, total: p.total ?? null, unit: p.unit, rate: p.rate ?? null };
    } catch { break; }
  }
  return { step, steps, done: null, total: null };
}

/** "[2/3] Downloading tiles: 14/315 · 3 tilesets · 1.8 MB" → the step it reports, from the last such line. */
export function stepsFromCliOutput(lines: string[]): Steps | null {
  const m = [...lines].reverse().map((l) => /\[(\d+)\/(\d+)\] [^:·]+?(?:: (\d+)\/(\d+))?(?: ·|\s*$)/.exec(l)).find(Boolean);
  if (!m) return null;
  return { step: Number(m[1]), steps: Number(m[2]), done: m[3] ? Number(m[3]) : null, total: m[4] ? Number(m[4]) : null };
}
