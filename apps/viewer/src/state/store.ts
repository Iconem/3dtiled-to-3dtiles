// Ephemeral / high-frequency state — everything that would be noisy or pointless to sync to the URL
// (crop drag positions, live camera readouts, status/timing-log lines, error text). See urlState.ts
// for the shareable slice. Mirrors viewer.html's remaining module-level `let`s.
import { create } from 'zustand';
import type { AssetType } from '@/lib/formats';
import { DEFAULT_BASEMAP, type BasemapId } from '@/lib/basemaps';
import type { TerrainMode } from '@/lib/terrainModes';
import type { DatasetMarker } from '@/lib/aggregate';
import { IMAGE_IDENTITY, type ImageAdjust } from '@/lib/imageAdjust';

export interface CropBbox {
  w: number; s: number; minH: number; e: number; n: number; maxH: number;
  /** The box turned about its centre, degrees clockwise from north; 0 is the plain lon/lat box. */
  heading: number;
}

interface ViewerStore {
  // Light/dark — persisted to localStorage under the same key index.html's inline script reads
  // synchronously before first paint (see index.html), so toggling here and reloading never flashes
  // the other theme.
  theme: 'light' | 'dark';
  setTheme: (v: 'light' | 'dark') => void;

  // Sidebar fold — UI-only, not persisted; resets open each session (folded on a phone, where it covers the map).
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;

  // The type of the currently-loaded asset (mesh/pointcloud/splat) — drives per-type SSE defaults and
  // renderer behavior (e.g. Cesium's splat vs. point-cloud shading paths). Set on preset selection.
  currentType: AssetType;
  setCurrentType: (v: AssetType) => void;

  // The URL bar field + raw-url-mode toggle — kept HERE, not in urlState.ts's nuqs slice: a resolved
  // /stream URL nests its own query string as a value, and round-tripping that through ANOTHER
  // query-string layer (nuqs) corrupted it in testing. See urlState.ts's comment for the full story.
  urlField: string;
  rawUrlMode: boolean;
  setUrlField: (v: string) => void;
  setRawUrlMode: (v: boolean) => void;

  // The last fully-resolved (never raw) URL actually handed to a renderer's load() — distinct from
  // urlField, which in raw-url mode displays the unwrapped source instead. Used to replay the same
  // load into whichever renderer becomes newly active when the RENDERER pill is switched.
  lastLoadUrl: string;
  setLastLoadUrl: (v: string) => void;

  // Basemap / terrain
  basemap: BasemapId;
  // 'auto' = Mapterhorn (ellipsoid) in each renderer's native form (lib/terrarium.ts), 'wgs84' = flat
  // ellipsoid, 'cesium' = Cesium World Terrain (Ion), 'google' = Google Photorealistic 3D Tiles.
  terrainMode: TerrainMode;
  // Globe drawn at all? Off for datasets that sit under the terrain, or a cloud seen from below;
  // the terrain choice is kept for when it comes back.
  globeVisible: boolean;
  setBasemap: (v: ViewerStore['basemap']) => void;
  setTerrainMode: (v: ViewerStore['terrainMode']) => void;
  setGlobeVisible: (v: boolean) => void;

  // Tileset & LOD
  maxSSE: number | null; // null = per-type default
  /** What "auto" resolves to for the loaded tileset (set by the active viewer), shown in the input. */
  autoSSE: number | null;
  setAutoSSE: (v: number | null) => void;
  assetVisible: boolean;
  /** The mosaic marker last clicked or tapped on the map (3DTRjs). */
  pickedDataset: DatasetMarker | null;
  ortho: boolean;
  // 'cells' draws the loaded tileset's OWN tiles (a mosaic's quadtree cells and dataset roots);
  // 'tiles' is the renderer's own debug view of every tile it holds (lib/mosaicOutlines.ts).
  debugMode: 'off' | 'cells' | 'cells-only' | 'tiles';
  shadeless: boolean;
  brightness: number;
  /** Manual image controls, both renderers (lib/imageAdjust.ts); IMAGE_IDENTITY = no pass at all. */
  imageAdjust: ImageAdjust;
  fov: number;
  controlMode: 'auto' | 'globe' | 'orbit' | 'env' | 'trackball' | 'fly'; // 3DTRJS only
  // 3DTRJS globe/env controls: roll the camera back to north-up whenever the user is not rotating.
  // 3DTRJS: draw the globe/terrain first and clear the depth buffer before the data, so datasets
  // under the DEM stay visible (the terrain then never occludes the data).
  terrainBehind: boolean;
  pointSize: number; // 3DTRJS only
  setMaxSSE: (v: number | null) => void;
  setAssetVisible: (v: boolean) => void;
  setOrtho: (v: boolean) => void;
  setDebugMode: (v: ViewerStore['debugMode']) => void;
  // Point clouds (both renderers): px size; adaptive = size from the tile's geometric error / point
  // spacing (Cesium: attenuation); eye-dome lighting in both; the sprite shape is 3DTRjs-only
  // (PointCloudEffectsPlugin), Cesium draws squares.
  pointAdaptive: boolean;
  /** 3DTRjs, when pointAdaptive: 'octree' sizes each point by the deepest loaded tile around it (Potree's
   *  adaptive size, implicit ADD octrees such as /stream's COPC and Potree); 'tile' by its own tile's spacing. */
  pointSizing: 'octree' | 'tile';
  setPointSizing: (v: ViewerStore['pointSizing']) => void;
  pointShape: 'square' | 'round' | 'sphere';
  /** 3DTRjs: how the content is drawn — its own materials, see-through (x-ray) or wireframe. */
  materialMode: 'default' | 'xray' | 'wireframe' | 'features';
  setMaterialMode: (v: ViewerStore['materialMode']) => void;
  /** X-ray: opacity of the points (meshes draw at 60 % of it) and whether points keep their colours or go white. */
  xrayOpacity: number;
  setXrayOpacity: (v: number) => void;
  /** Points: their own colours, one colour, by height, or by a LAS attribute the tiles carry (lib/pointColorBy.ts). */
  pointColorMode: 'rgb' | 'color' | 'height' | 'intensity' | 'classification';
  setPointColorMode: (v: ViewerStore['pointColorMode']) => void;
  /** Points in one colour (`pointColorMode: 'color'`), CSS hex. */
  pointColor: string;
  /** Points by height (`pointColorMode: 'height'`): metres at the two ends of the ramp, null = fit to what is loaded. */
  pointHeightRange: [number, number] | null;
  setPointHeightRange: (v: [number, number] | null) => void;
  setPointColor: (v: string) => void;
  edl: boolean;
  edlStrength: number;
  setPointAdaptive: (v: boolean) => void;
  setPointShape: (v: ViewerStore['pointShape']) => void;
  setEdl: (v: boolean) => void;
  setEdlStrength: (v: number) => void;
  setShadeless: (v: boolean) => void;
  setBrightness: (v: number) => void;
  setImageAdjust: (patch: Partial<ImageAdjust>) => void;
  setFov: (v: number) => void;
  setControlMode: (v: ViewerStore['controlMode']) => void;
  setTerrainBehind: (v: boolean) => void;
  setPointSize: (v: number) => void;

  // Crop & extract
  crop: CropBbox;
  maxGE: number;
  lasStream: boolean;
  enuFrame: boolean;
  splatFormat: string;
  splatClip: boolean;
  /** where Crop & Extract runs: the tile server's /extract, or this browser (lib/browserExtract.ts) */
  extractWhere: 'server' | 'browser';
  cropGizmoOn: boolean;
  setCrop: (v: Partial<CropBbox>) => void;
  setMaxGE: (v: number) => void;
  setLasStream: (v: boolean) => void;
  setEnuFrame: (v: boolean) => void;
  setSplatFormat: (v: string) => void;
  setSplatClip: (v: boolean) => void;
  setExtractWhere: (v: 'server' | 'browser') => void;
  setCropGizmoOn: (v: boolean) => void;
  // Shared between the crop-box gizmo and the tileset-placement gizmo (3DTRJS only) — drei's
  // TransformControls only ever does ONE of translate/rotate/scale at a time (W/E/R keys cycle it in
  // plain three.js apps, but this app has no keyboard focus story for the canvas), so it needs an
  // explicit UI control instead of only being reachable via keyboard shortcuts a user wouldn't know about.
  gizmoMode: 'translate' | 'rotate' | 'scale';
  setGizmoMode: (v: ViewerStore['gizmoMode']) => void;
  // Where the tileset gizmo stands, which is also the point it turns and scales about: `auto` the data under
  // the centre (else the bottom face of an octree's cube, else the root origin or the centre), `centre` the
  // centre of the bounds, `bottom` the centre of the root box's bottom face, `origin` the root tile's origin.
  gizmoAnchor: 'auto' | 'centre' | 'bottom' | 'origin';
  setGizmoAnchor: (v: ViewerStore['gizmoAnchor']) => void;

  // Navigation
  collisionEnabled: boolean;
  setCollisionEnabled: (v: boolean) => void;

  // Local frame
  localFrame: { lon: number; lat: number; alt: number; range: number; zOffset: number };
  setLocalFrame: (v: Partial<ViewerStore['localFrame']>) => void;
  /** Keep the Z offset snapped to the ground, re-measured as the terrain under the tileset refines. */
  zOffsetAuto: boolean;
  // true/false once the user has touched the Auto toggle; null while only the viewer has set it
  zOffsetAutoByUser: boolean | null;
  /** Metres added above the measured ground by Snap and Auto, so a scan sits above most of the terrain. */
  zOffsetClearance: number;
  setZOffsetClearance: (v: number) => void;
  setZOffsetAuto: (v: boolean, byUser?: boolean) => void;
  /** The Z offset before the last snap (3DTRjs single tileset), so a snap can be undone. */
  zOffsetUndo: number | null;
  setZOffsetUndo: (v: number | null) => void;
  // 3DTRJS only — shows a translate/rotate/scale gizmo (drag, or W/E/R keys) on the loaded tileset's
  // own transform, for manually positioning non-georeferenced content instead of typing lon/lat/alt.
  tilesetGizmoOn: boolean;
  setTilesetGizmoOn: (v: boolean) => void;

  // Status / timing log / error
  statusLine: string;
  timingLog: string[];
  error: string | null;
  setStatus: (msg: string) => void;
  tlogReset: (label?: string) => void;
  tlog: (msg: string) => void;
  showError: (msg: string) => void;
  hideError: () => void;
}

let tlogT0 = 0;

const THEME_KEY = '3d-tiled-theme';

function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  localStorage.setItem(THEME_KEY, theme);
}

export const useViewerStore = create<ViewerStore>((set, get) => ({
  theme: (localStorage.getItem(THEME_KEY) as 'light' | 'dark' | null) ?? 'dark',
  setTheme: (v) => { applyTheme(v); set({ theme: v }); },

  sidebarCollapsed: typeof matchMedia !== 'undefined' && matchMedia('(max-width: 767px)').matches,
  setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),

  currentType: 'pointcloud',
  setCurrentType: (v) => set({ currentType: v }),

  urlField: '',
  rawUrlMode: false,
  setUrlField: (v) => set({ urlField: v }),
  setRawUrlMode: (v) => set({ rawUrlMode: v }),

  lastLoadUrl: '',
  setLastLoadUrl: (v) => set({ lastLoadUrl: v }),

  // Esri imagery alone (not 'google'): mt1.google.com's raw tile endpoint is an unofficial hotlink
  // that sometimes answers with an HTML error page instead of image bytes — Cesium's imagery pipeline
  // doesn't gracefully skip that ("InvalidStateError: the source image could not be decoded"). Esri's
  // tile service is public, keyless and sends CORS headers (lib/basemaps.ts). No label layer by
  // default: a plain satellite ground reads best under point clouds; 'esri' adds the labels.
  basemap: DEFAULT_BASEMAP,
  terrainMode: 'auto',
  setBasemap: (v) => set({ basemap: v }),
  setTerrainMode: (v) => set({ terrainMode: v }),
  globeVisible: true,
  setGlobeVisible: (v) => set({ globeVisible: v }),

  maxSSE: null,
  autoSSE: null,
  setAutoSSE: (v) => set({ autoSSE: v }),
  assetVisible: true,
  pickedDataset: null,
  ortho: false,
  debugMode: 'off',
  pointAdaptive: true,
  pointSizing: 'octree',
  setPointSizing: (v) => set({ pointSizing: v }),
  pointShape: 'round',
  materialMode: 'default',
  setMaterialMode: (v) => set({ materialMode: v }),
  xrayOpacity: 0.35,
  setXrayOpacity: (v) => set({ xrayOpacity: v }),
  pointColorMode: 'rgb',
  setPointColorMode: (v) => set({ pointColorMode: v }),
  pointColor: '#ffffff',
  setPointColor: (v) => set({ pointColor: v }),
  pointHeightRange: null,
  setPointHeightRange: (v) => set({ pointHeightRange: v }),
  edl: true,
  edlStrength: 1,
  shadeless: false,
  // 1: the colours the tiles carry, as 3DTRjs draws them. It was 1.6 from the first viewer (July 2026): CesiumJS then
  // drew every mesh and cloud 1.6× brighter in linear light (×1.23 on screen), the washed-out Les Invalides of
  // 2026-12-08, measured at a constant 0.81 ratio against 3DTRjs over the whole brightness range.
  brightness: 1,
  imageAdjust: IMAGE_IDENTITY,
  fov: 60,
  controlMode: 'auto',
  terrainBehind: true,
  pointSize: 2,
  setMaxSSE: (v) => set({ maxSSE: v }),
  setAssetVisible: (v) => set({ assetVisible: v }),
  setOrtho: (v) => set({ ortho: v }),
  setDebugMode: (v) => set({ debugMode: v }),
  setPointAdaptive: (v) => set({ pointAdaptive: v }),
  setPointShape: (v) => set({ pointShape: v }),
  setEdl: (v) => set({ edl: v }),
  setEdlStrength: (v) => set({ edlStrength: v }),
  setShadeless: (v) => set({ shadeless: v }),
  setBrightness: (v) => set({ brightness: v }),
  setImageAdjust: (patch) => set((s) => ({ imageAdjust: { ...s.imageAdjust, ...patch } })),
  setFov: (v) => set({ fov: v }),
  setControlMode: (v) => set({ controlMode: v }),
  setTerrainBehind: (v) => set({ terrainBehind: v }),
  setPointSize: (v) => set({ pointSize: v }),

  crop: { w: NaN, s: NaN, minH: -50, e: NaN, n: NaN, maxH: 800, heading: 0 },
  maxGE: 0,
  lasStream: true,
  enuFrame: true,
  splatFormat: 'spz',
  splatClip: true,
  extractWhere: 'server',
  cropGizmoOn: false,
  setCrop: (v) => set((s) => ({ crop: { ...s.crop, ...v } })),
  setMaxGE: (v) => set({ maxGE: v }),
  setLasStream: (v) => set({ lasStream: v }),
  setEnuFrame: (v) => set({ enuFrame: v }),
  setSplatFormat: (v) => set({ splatFormat: v }),
  setSplatClip: (v) => set({ splatClip: v }),
  setExtractWhere: (v) => set({ extractWhere: v }),
  setCropGizmoOn: (v) => set({ cropGizmoOn: v }),
  gizmoMode: 'translate',
  setGizmoMode: (v) => set({ gizmoMode: v }),
  gizmoAnchor: 'auto',
  setGizmoAnchor: (v) => set({ gizmoAnchor: v }),

  collisionEnabled: true,
  setCollisionEnabled: (v) => set({ collisionEnabled: v }),

  localFrame: { lon: -122.4194, lat: 37.7749, alt: 0, range: 200, zOffset: 0 },
  setLocalFrame: (v) => set((s) => ({ localFrame: { ...s.localFrame, ...v } })),
  zOffsetAuto: false,
  zOffsetAutoByUser: null,
  setZOffsetAuto: (v, byUser = false) => set(byUser ? { zOffsetAuto: v, zOffsetAutoByUser: v } : { zOffsetAuto: v }),
  zOffsetClearance: 10,
  setZOffsetClearance: (v) => set({ zOffsetClearance: v }),
  zOffsetUndo: null,
  setZOffsetUndo: (v) => set({ zOffsetUndo: v }),
  tilesetGizmoOn: false,
  setTilesetGizmoOn: (v) => set({ tilesetGizmoOn: v }),

  statusLine: 'Ready. Select a preset or enter a tileset.json URL.',
  timingLog: [],
  error: null,
  setStatus: (msg) => set({ statusLine: msg }),
  tlogReset: (label) => {
    tlogT0 = performance.now();
    set({ timingLog: label ? [`▶ ${label}`] : [] });
  },
  tlog: (msg) => {
    const dt = tlogT0 ? `+${((performance.now() - tlogT0) / 1000).toFixed(2)}s ` : '';
    const line = dt + msg;
    set((s) => ({ timingLog: [...s.timingLog, line].slice(-14) }));
    console.log('[timing]', line);
  },
  showError: (msg) => set({ error: msg }),
  hideError: () => set({ error: null }),
}));
