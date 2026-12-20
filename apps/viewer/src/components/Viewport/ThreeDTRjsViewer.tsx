import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import { TransformControls, GizmoHelper, GizmoViewport } from '@react-three/drei';
import {
  TilesRenderer as TilesRendererR3F,
  TilesPlugin,
  GlobeControls,
  EnvironmentControls,
  CameraTransition,
} from '3d-tiles-renderer/r3f';
import { DebugTilesPlugin, XYZTilesOverlay, QuantizedMeshPlugin, CesiumIonAuthPlugin, ImageOverlayPlugin, GoogleCloudAuthPlugin, ImplicitTilingPlugin, GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
// meshopt-compressed tiles (`/stream?transform=meshopt`, and third-party tilesets): without the decoder GLTFLoader
// throws "setMeshoptDecoder must be called" and the tile fails. A small WebAssembly module, loaded on first use.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
// GeneratedSurfacePlugin is exported at runtime (3d-tiles-renderer/src/three/plugins/index.js) but
// missing from this package's .d.ts — imported via the namespace + cast to dodge the stale types.
import * as ThreeTilesPlugins from '3d-tiles-renderer/plugins';
// upstream's plugin, keeping the point sizes the viewer sets
import { PointCloudEffectsPlugin, setViewerPointSize } from '@/lib/pointCloudEffects';
import ThreeImageAdjust from './ThreeImageAdjust';
import { isIdentityAdjust } from '@/lib/imageAdjust';
const GeneratedSurfacePlugin = (ThreeTilesPlugins as any).GeneratedSurfacePlugin;
const TerrariumMeshPlugin = (ThreeTilesPlugins as any).TerrariumMeshPlugin;
import { WGS84_ELLIPSOID, type TilesRenderer as TilesRendererImpl } from '3d-tiles-renderer';
import { PivotPointMesh } from '3d-tiles-renderer/src/three/renderer/controls/PivotPointMesh.js';
import * as tilesCore from '3d-tiles-renderer/core';

// The imagery and Terrarium globes have no content to download: their `parseToMesh` is where the
// tile FETCHES its elevation grid and then its overlay image (TerrainRGBMeshPlugin awaits one, then
// the other), builds a 32×32 mesh and returns. 3DTRjs runs every parse through one shared queue of
// 5 jobs (DEFAULT_PARSE_QUEUE, sized for Draco / glTF decoding), so a close view that needs ~300
// terrain tiles (the leaves, their ancestors and siblings — `loadAncestors`) drains at five
// network round-trips at a time: measured headless, the fine imagery of a 400 m view finished 8-10 s
// after the camera got there while every single fetch took ~10 ms. These renderers get their own
// queue with 32 jobs; the data renderers keep the shared one (their parses are real CPU work).
const GLOBE_PARSE_QUEUE = new tilesCore.PriorityQueue();
GLOBE_PARSE_QUEUE.maxJobs = 32;
GLOBE_PARSE_QUEUE.priorityCallback = (tilesCore as any).unifiedPriorityCallback;   // exported, not typed
// The globes also get their own tile cache. 3DTRjs shares one LRU cache (DEFAULT_LRU_CACHE, 0.4 GiB)
// between every renderer, and a renderer whose cache is full requests nothing more. A terrain tile with
// its imagery texture weighs ~2.2 MB: measured headless at 150 m over Bastia, 161 globe tiles held
// 350 MB of the 429 and the 211 point tiles of the dataset 66 MB, so a pitched view or a long browse
// filled the cache with terrain and the data stopped refining (the "only the root loads" of Bastia).
// The data renderer and its native-leaf children keep the default cache to themselves.
const GLOBE_LRU_CACHE = new tilesCore.LRUCache();
GLOBE_LRU_CACHE.unloadPriorityCallback = (tilesCore as any).DEFAULT_LRU_CACHE.unloadPriorityCallback;
const useGlobeQueues = (t: any) => {
  if (!t) return;
  if (t.parseQueue !== GLOBE_PARSE_QUEUE) t.parseQueue = GLOBE_PARSE_QUEUE;
  if (t.lruCache !== GLOBE_LRU_CACHE) t.lruCache = GLOBE_LRU_CACHE;
};
const useGlobeCache = (t: any) => { if (t && t.lruCache !== GLOBE_LRU_CACHE) t.lruCache = GLOBE_LRU_CACHE; };
import { GaussianSplatPlugin } from '@/lib/splatPlugin';
// a .3tz read in place by range requests (vendored, MIT: src/vendor/3d-tiles-renderer-3tz/README.md)
import { Tiles3tzPlugin } from '@/vendor/3d-tiles-renderer-3tz/index.js';
import { GaussianSplatRenderer } from 'gaussian-splat-lite';
import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import type { ViewerHandle } from '@/lib/viewer-handle';
import { MW, type AssetType } from '@/lib/formats';
import { defaultSseFor } from '@/lib/utils';
import { decomposePlacement, isStreamUrl, placementMatrix, streamUrlPlacement } from '../../../../../packages/core/placement.js';
import { CESIUM_ION_TOKEN } from '@/lib/ion';
import { GOOGLE_MAPS_API_KEY } from '@/lib/google';
import { ecefToPose, poseToEcef, type CameraPose } from '@/lib/cameraPose';
import { installB3dmClientFixes } from '@/lib/b3dmClientFix';
import { useViewerStore } from '@/state/store';
import { RASTER_TERRAINS, resolveTerrainMode, sampleRasterTerrain, snapRasterFor, terrariumFromAncestor, type RasterTerrainId } from '@/lib/terrarium';
import { basemapLayers, type BasemapId } from '@/lib/basemaps';
import { tileDatasetId, type DatasetStyle } from '@/lib/datasetStyle';
import { applyPointsPickTolerance, installFilteredRaycast, pickPoint, pointerNdc } from '@/lib/picking';
import { drawOrthoFromNear, fitOrthoClip, scaleOrthoError, setRayFromCamera } from '@/lib/orthoClip';
import { CLOSEST, holdOnScreen, installRelativeZoomLimits, screenOf } from '@/lib/zoomLimits';
import { MERC_SIDE, applyOnGlobe, applyOnMap, mercLonLat, mercScaleAt, orthoSpan, setOrthoScale, setOrthoSpan, spanAt, viewFromGlobe, viewFromMap, type GroundView } from '@/lib/flatView';
import { MapProjectionPlugin, ecefToMap, mapScaleOf, toMap } from '@/lib/mapProjection';
import { FlatQuantizedMeshPlugin } from '@/lib/flatWorldTerrain';
import { FootprintGatePlugin } from '@/lib/footprintGate';
import { StaleLoadAbortPlugin } from '@/lib/staleLoads';
import { MotionLodPlugin, flight, motionLodPlugins, setMotionLodInvalidate } from '@/lib/motionLod';
import { fetchOutlines, outlineColor, type TileOutline } from '@/lib/mosaicOutlines';
import { datasetGroundSamples, offsetFromSamples, type GroundSample } from '@/lib/datasetGround';
import { applyHeightColors, fitHeightRange, restoreHeightColors, type HeightRange } from '@/lib/pointColors';
import { applyColorBy, autoColorBy, createColorByState, fitColorByRange, isColorBy, type ColorByState } from '@/lib/pointColorBy';
import { NativeLeavesPlugin, withNativeLeaves } from '@/lib/nativeLeaves';
import { OcclusionRefinePlugin } from '@/lib/occlusionRefine';
import { OCCLUSION, showOcclusionStats, hideOcclusionStats } from '@/lib/occlusionFlag';
import { AddRefinePointSizePlugin } from '@/lib/addRefinePointSize';
// Vendored from 3DTilesRendererJS master (unreleased), with local patches (size cap, child boxes).
import { useUrlState } from '@/state/urlState';
import { SNAP_HALF, SNAP_SAMPLES, SNAP_MIN_HITS, OPEN_THIN_M, OPEN_SHARE } from '@/lib/snapToGround';
import { datasetFocus, isAggregateUrl, type DatasetMarker } from '@/lib/aggregate';
import { useProjectionSwitch } from './useProjectionSwitch';
import { GroundSchemes, keepHeading, offNadirOf, useControlSchemes } from './controlSchemes';
import DatasetTooltip, { type TooltipChannel } from './DatasetTooltip';
import ThreeDatasetMarkers, { datasetsInView3d, type LoadedDatasets } from './ThreeDatasetMarkers';

// GlobeControls takes its ellipsoid frame from the TilesRenderer it sits in, i.e. the DATA tileset's group. For a
// georeferenced tileset that group is the identity, but a local scene is anchored at the Local Frame (frameToTileset
// moves and rotates its group), and the controls then orbited an Earth centred at the anchor: a stale, wrong pivot and
// up after moving from one tileset to another ("globe controls stall on the previous camera up or pivot"). The frame
// is the world itself, always.
const WORLD_FRAME = new THREE.Group();
WORLD_FRAME.updateMatrixWorld(true);

// EnvironmentControls / GlobeControls `state` values (3d-tiles-renderer/src/three/renderer/controls/EnvironmentControls.js)

// Fixes Clermont/Marseille-style crashes (see b3dmClientFix.ts) for tilesets loaded directly, with
// no ?tool=upgrade transform selected — those never touch packages/3dtiles-tools/upgrade.js's
// already-working server-side fixes for the exact same two real-world b3dm spec violations.
installB3dmClientFixes();

// GlobeControls/EnvironmentControls raycast the loaded scene on every drag/zoom interaction to find
// the point under the cursor to orbit/zoom around (so does our own double-click-to-pivot handler and
// "set crop box to view"), and three.js's DEFAULT Mesh.raycast checks every triangle brute-force —
// for a real-sized mesh/point-cloud tileset this is the actual per-frame cost behind "orbiting feels
// slow", not anything the frameloop="demand" switch above touches (that only helps the IDLE case).
// Patched once, globally: geometries opt in via `computeBoundsTree()` in onLoadModel below.
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

// Build a BVH for every mesh in a freshly-loaded tile so the raycasts above hit it instead of falling
// back to brute force. Points/Lines aren't meshes (no-op there — three-mesh-bvh is triangle-only).
// try/catch: a handful of malformed/degenerate tile geometries (zero triangles, no position attribute)
// throw inside computeBoundsTree rather than no-op — one bad tile shouldn't break the whole scene.
// Shared across every TilesRenderer instance (content + basemaps) — same pattern viewer.html used.
// Without this, any tileset whose glTF/GLB content is Draco-compressed (Bing 3D is the one that
// actually surfaced it: "THREE.GLTFLoader: No DRACOLoader instance provided") fails to decode geometry
// entirely, since 3d-tiles-renderer's GLTFExtensionsPlugin only wires Draco support when given a loader.
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
// Draco and KTX2 decode in workers, 4 each by default. A Bing 3D view is ~300 Draco + KTX2 tiles: measured on
// 2026-11-14, the downloads were done in 10 s and the decoding took 50 more, so use half the cores (4 to 8).
const DECODE_WORKERS = Math.max(4, Math.min(8, Math.floor((navigator.hardwareConcurrency || 8) / 2)));
dracoLoader.setWorkerLimit(DECODE_WORKERS);

// Draco-compressed point tiles (.pnts with 3DTILES_draco_point_compression, Tokyo's open aerial clouds): 3DTRjs's
// PNTSLoader asks its manager for a `.drc` handler, which no plugin registers. This one hands it the same DRACOLoader.
const DEVICE_GB = (typeof navigator !== 'undefined' && (navigator as any).deviceMemory) || 4;
// A phone's browser closes a page that holds much more than half a gigabyte, whatever memory the phone has (Safari does not say).
const HANDHELD = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
const TILE_CACHE_BYTES = HANDHELD ? 4e8 : DEVICE_GB >= 8 ? 2.5e9 : DEVICE_GB >= 4 ? 1.5e9 : 1e9;   // content tile cache cap (see the TilesRenderer ref)
const DRC = /\.drc$/i;   // one object: LoadingManager.removeHandler finds a handler by its regex's identity
class DracoPntsPlugin {
  tiles: any = null;
  init(tiles: any) { this.tiles = tiles; tiles.manager?.addHandler(DRC, dracoLoader); }
  dispose() { this.tiles?.manager?.removeHandler(DRC); }
}

// KTX2/BasisU-textured content (Bing 3D is the one that surfaced it: "THREE.GLTFLoader: setKTX2Loader
// must be called before loading KTX2 textures") needs a KTX2Loader too — unlike dracoLoader, it can't be
// a plain module-level singleton: `detectSupport(renderer)` needs the actual WebGLRenderer instance to
// pick GPU-native vs. software transcoding, which only exists once <Canvas> has mounted. Created inside
// Scene (below) via useMemo once `gl` is available instead. Pinned to this repo's exact `three` version
// (see root package.json) — the basis transcoder .wasm must match the loader JS that requests it.
const KTX2_TRANSCODER_PATH = 'https://unpkg.com/three@0.180.0/examples/jsm/libs/basis/';

// `TilesRendererBase.invokeOnePlugin('loadRootTileset')` runs the FIRST plugin (in registration-array
// order) that implements the hook — and `registerPlugin` inserts a LOWER-priority plugin EARLIER in
// that array (before any already-registered higher-priority one). QuantizedMeshPlugin sets
// `priority = -1000`; CesiumIonAuthPlugin defaults to 0 — so QuantizedMeshPlugin's OWN loadRootTileset
// ends up running FIRST regardless of JSX order, using `tiles.rootURL` still at CesiumIonAuthPlugin's
// un-resolved placeholder (`https://api.cesium.com/v1/assets/<id>/endpoint`) instead of the real,
// Ion-resolved terrain base URL. QuantizedMeshPlugin then builds `layer.json` against that placeholder,
// producing the malformed `.../assets/<id>/layer.json` request (real symptom: a 405 from Cesium Ion's
// API, which has no such route) — Ion's own endpoint-resolution never gets a chance to run first. Force
// a lower priority than QuantizedMeshPlugin's so CesiumIonAuthPlugin always wins that one hook.
class PrioritizedCesiumIonAuthPlugin extends (CesiumIonAuthPlugin as any) {
  constructor(...args: ConstructorParameters<typeof CesiumIonAuthPlugin>) {
    super(...args);
    this.priority = -2000;
  }
  // Tiles cut out of their parent in the page (the last terrain level under finer imagery, a child the server does not
  // have) are answered by the plugin that cuts them: asked of ion, they came back 404 and left holes near the camera.
  fetchData(url: any, options: any) { return /_tile_split\b/.test(String(url)) ? undefined : super.fetchData(url, options); }
}

// Where the globe is looked at when nothing says otherwise: most Iconem projects are in Europe and
// MENA. (The Canvas camera default sits on +Z, i.e. straight above the north pole; a world-sized
// mosaic root was framed from there: "globe controls start centred on the north pole".)
const ALULA = { lat: THREE.MathUtils.degToRad(26.6), lon: THREE.MathUtils.degToRad(37.9) };
const northAt = (lat: number, lon: number) => new THREE.Vector3(-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat));

function buildBoundsTrees(scene: THREE.Object3D) {
  scene.traverse((o: any) => {
    if (o.isMesh && o.geometry && !o.geometry.boundsTree) {
      try { o.geometry.computeBoundsTree(); } catch { /* leave unaccelerated for this one tile */ }
    }
  });
}

// Picking (double-click, middle-drag, the controls' own pivots, crop-to-view) goes through lib/picking:
// hidden objects, wireframes, transparent materials and back faces are never candidates, and the data
// wins over the terrain. `applyPointsPickTolerance` widens point hits to ~15 screen px, as points have
// no area; callers pass the last-framed tileset's bounding-sphere centre as the distance estimate.

/** Draws nothing; clears the depth buffer between the terrain (renderOrder 0) and the data (1). */
function makeClearDepthHook(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setDrawRange(0, 0);
  const hook = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  hook.frustumCulled = false;
  hook.renderOrder = 0.5;
  hook.raycast = () => {};
  hook.onBeforeRender = (renderer) => { renderer.clearDepth(); };
  return hook;
}

/** Data draws after the terrain (see makeClearDepthHook); the markers keep their own order. */
/**
 * Material modes (store.materialMode), applied per loaded model and re-applied on change:
 *   default    the content's own materials;
 *   xray       see-through: meshes as an additive, non-depth-writing tint (the structure reads through
 *              itself, a scan's interior shows through its walls), points additive at 35 %;
 *   wireframe  meshes as wireframe, points unchanged;
 *   features   one colour per feature: EXT_mesh_features ids (3d-tiles-renderer's GLTFMeshFeaturesExtension leaves a
 *              MeshFeatures on `userData.meshFeatures`), a `_feature_id_N` attribute as vertex colours (hashed hue
 *              per id), a feature-ID texture as the map (its channels are the ids), an implicit id per vertex; a
 *              3D Tiles 1.0 b3dm's `_BATCHID` (`_batchid` once loaded) the same way as a feature-ID attribute; a
 *              primitive with neither gets one colour per tile mesh, so tile boundaries show.
 * The original mesh material is kept on the object and restored by `default`. Points take their colour
 * independently, in every mode: their own (`rgb`), one colour, by height (lib/pointColors.ts), or by the intensity or
 * classification the tiles carry (lib/pointColorBy.ts; a tile without it keeps its own colours).
 */
type MaterialMode = 'default' | 'xray' | 'wireframe' | 'features';
type MaterialOpts = { mode: MaterialMode; opacity: number; points: 'rgb' | 'color' | 'height' | 'intensity' | 'classification'; color: string; range: HeightRange | null; stop: THREE.Object3D | null; colorBy: ColorByState };
const XRAY_MESH = new THREE.MeshBasicMaterial({ color: 0x9ad8ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const WIRE_MESH = new THREE.MeshBasicMaterial({ color: 0xdddddd, wireframe: true, transparent: true, opacity: 0.6, depthWrite: false });
const featureColor = (id: number, out: THREE.Color) => out.setHSL((((id + 1) * 2654435761) >>> 0) / 4294967296, 0.7, 0.55);
function featureMaterial(o: any): THREE.Material {
  if (o.userData.__featureMaterial) return o.userData.__featureMaterial;
  const g: THREE.BufferGeometry = o.geometry, mf = o.userData.meshFeatures;
  const info: any[] = mf?.getFeatureInfo?.() ?? [];
  const byTexture = info.find((f) => f.texture), byAttribute = info.find((f) => 'attribute' in f && f.attribute !== undefined);
  let mat: THREE.Material;
  if (byTexture && !byAttribute) {
    mat = new THREE.MeshBasicMaterial({ map: mf.getTextures()[byTexture.texture.index], side: THREE.DoubleSide });
  } else {
    const ids = byAttribute ? g.getAttribute(`_feature_id_${byAttribute.attribute}`) : (g.getAttribute('_batchid') ?? null);
    const idOf = ids ? (i: number) => ids.getX(i) : info.length ? (i: number) => i : () => o.id;
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3), col = new THREE.Color();
    for (let i = 0; i < n; i++) { featureColor(idOf(i), col); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    if (o.userData.__origColor === undefined) o.userData.__origColor = g.getAttribute('color') ?? null;
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  }
  o.userData.__featureMaterial = mat;
  return mat;
}
/**
 * A textured mesh drawn at the colours of its texture, as CesiumJS draws photogrammetry: an unlit MeshBasicMaterial
 * in place of the glTF loader's lit MeshStandardMaterial (I3S, b3dm, glTF, OSGB, 3MX meshes all come that way, most
 * without KHR_materials_unlit). Their light is baked into the texture; lit again by the scene, a mid-grey texel came
 * out at 38 to 57 % of its linear value, the dark and washed-out look of the satellite-mesh screenshots (2026-12-07).
 * Untextured meshes keep their lit material, which their shape needs.
 */
const UNLIT = new WeakMap<THREE.Material, THREE.MeshBasicMaterial>();   // one unlit copy per material (primitives share them)
function unlitBakedTexture(o: any) {
  const m = o.material;
  if (!o.isMesh || o.isPoints || !m || Array.isArray(m) || !m.map || m.isMeshBasicMaterial) return;
  if (!(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
  const seen = UNLIT.get(m);
  if (seen) { o.material = seen; return; }
  const basic = new THREE.MeshBasicMaterial({
    map: m.map, color: m.color, alphaMap: m.alphaMap, aoMap: m.aoMap, aoMapIntensity: m.aoMapIntensity,
    vertexColors: m.vertexColors, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest,
    side: m.side, depthWrite: m.depthWrite, depthTest: m.depthTest, wireframe: m.wireframe,
    polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits,
  });
  basic.name = m.name;
  basic.userData = { ...m.userData };
  UNLIT.set(m, basic);
  o.material = basic;
  m.dispose();                                                 // GPU program only: the textures stay, the copy holds them
}
function applyMaterialMode(o: any, { mode, opacity, points, color, range, stop, colorBy }: MaterialOpts) {
  if (o.isMesh && !o.isPoints) {
    if (mode !== 'features' && o.userData.__origColor !== undefined) {
      if (o.userData.__origColor) o.geometry.setAttribute('color', o.userData.__origColor); else o.geometry.deleteAttribute('color');
      delete o.userData.__origColor;
      o.userData.__featureMaterial?.dispose(); delete o.userData.__featureMaterial;
    }
    if (mode === 'default') {
      if (o.userData.__origMaterial) { o.material = o.userData.__origMaterial; delete o.userData.__origMaterial; }
      return;
    }
    if (!o.userData.__origMaterial) o.userData.__origMaterial = o.material;
    if (mode === 'features') { o.material = featureMaterial(o); return; }
    XRAY_MESH.opacity = opacity * 0.6;                          // shared: set on every apply, cheap
    o.material = mode === 'xray' ? XRAY_MESH : WIRE_MESH;
  } else if (o.isPoints && o.material) {
    // PointCloudMaterial extends PointsMaterial: three's own opacity / blending / vertexColors apply
    const m = o.material;
    const xray = mode === 'xray';
    // per object, unlike the rest: the colours live on the geometry, and a material can be shared
    const byHeight = points === 'height' && !!range;
    // RGB on a tile that says it has no colour (I3S lidar: intensity or classes only): painted by what it carries
    const by = isColorBy(points) ? points : points === 'rgb' ? autoColorBy(o) : null;
    const byAttr = !byHeight && by != null && applyColorBy(o, by, colorBy);
    if (byHeight) applyHeightColors(o, range!, stop);
    else if (!byAttr) restoreHeightColors(o);
    const key = `${xray ? opacity : ''}|${byHeight || byAttr ? 'painted+' : points}|${points === 'color' ? color : ''}`;
    if ((m.userData.__xray ?? '|rgb|') === key) return;
    m.userData.__xray = key;
    if (m.userData.__vertexColors === undefined) { m.userData.__vertexColors = m.vertexColors; m.userData.__color = m.color.getHex(); }
    m.transparent = xray; m.opacity = xray ? opacity : 1; m.depthWrite = !xray;
    m.blending = xray ? THREE.AdditiveBlending : THREE.NormalBlending;
    const flat = points === 'color';                           // one colour for every point (picker)
    m.vertexColors = flat ? false : byHeight || byAttr ? true : (m.userData.__vertexColors ?? m.vertexColors);
    if (flat) m.color.set(color);
    else if (byHeight || byAttr) m.color.setHex(0xffffff);
    else if (m.userData.__color !== undefined) m.color.setHex(m.userData.__color);
    m.needsUpdate = true;                                       // vertexColors toggles the program
  }
}

function setContentRenderOrder(scene: THREE.Object3D) {
  scene.traverse((o) => { o.renderOrder = 1; });
}

// R3F port of viewer.html's 3DTilesRendererJS section (lines ~1838-2753). Uses 3d-tiles-renderer's
// OFFICIAL /r3f components (<TilesRenderer>, <TilesPlugin>, <GlobeControls>, <EnvironmentControls>,
// <CameraTransition>) instead of hand-rolled imperative three.js — see the plan file for why. The
// Gaussian-splat plugin (3d-tiles-rendererjs-3dgs-plugin 0.3, on Gaussian Splat Lite) has no official R3F wrapper,
// so it's registered like any other TilesPlugin. Since 0.2 the plugin only loads the tiles: the application owns
// the one scene-level GaussianSplatRenderer that draws them (created below while a splat tileset is loaded).
//
// The crop-box 3D gizmo is drei's <TransformControls> (translate + scale) on a plain box mesh — a
// first-pass replacement for viewer.html's hand-rolled PivotControls-style gizmo; it edits the SAME
// crop bbox store state, converting through the tileset's ellipsoid when the loaded asset is
// georeferenced (globe mode) and treating the box as local-metric otherwise.

interface Props { visible: boolean }

type LoadArgs = { url: string; type: AssetType; sseOverride?: number | null; skipAutoFrame?: boolean } | null;

// Google's raw mt1.google.com tile hotlink sends no Access-Control-Allow-Origin header at all (unlike
// OSM's tile server, which does). That matters here because 3d-tiles-renderer's XYZTilesOverlay fetches
// tiles with plain `fetch()` (TiledImageSource.fetchItem, in 3d-tiles-renderer/src/three/plugins/images/
// sources/TiledImageSource.js) and feeds the bytes straight into `createImageBitmap` for a WebGL
// texture — NOT an <img> tag (which is how Cesium's own imagery pipeline gets away with hotlinking the
// same URL: a cross-origin <img> can be uploaded as a texture with no CORS headers at all, it just taints
// the canvas for pixel *readback*, which a basemap never needs). Under fetch()'s default `mode: 'cors'`,
// a response with no ACAO header makes the fetch() Promise reject outright, so the overlay never gets
// bytes and silently never textures anything.
//
// A first attempt forced `mode: 'no-cors'` for Google's fetches, reasoning that TiledImageSource never
// checks `res.ok` before `res.arrayBuffer()` so an opaque body should still decode — WRONG in practice:
// verified live that Chrome returns a genuinely EMPTY (0-byte) body for an opaque cross-origin response
// (a Spectre-era mitigation — opaque bodies aren't actually readable via fetch(), despite older docs/
// assumptions), so createImageBitmap always fails to decode.
//
// The actual fix: route Google's tile requests through this app's own tile-server, which already has a
// generic CORS-adding passthrough (`/proxy?url=<source>`, packages/tile-server/proxy-live.js) — verified
// live that fetching a tile THROUGH it returns a real, decodable 256×256 JPEG. Crucially, the proxy
// prefix must be applied via `preprocessURL` (an ImageOverlay constructor option, invoked in
// ImageOverlay.fetch() AFTER XYZImageSource.getUrl() has already substituted real x/y/z into the
// template) rather than baked into the raw URL template up front — `encodeURIComponent`-ing the whole
// `.../proxy?url=https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}` string turns the `{`/`}` into
// `%7B`/`%7D`, and XYZImageSource's placeholder-replace regex (which matches literal `{x}` etc.) then
// never matches — every tile silently requests the exact same broken literal-`{x}` URL forever. That's
// almost certainly what "a previous attempt through the proxy fired zero *varying* tile requests" was.
/**
 * An imagery overlay that fills a tile the server does not have from the closest coarser one. Esri's deepest level
 * exists in places only, and a missing image failed the whole ground tile it was for: a hole, at Palmyra under 600 m.
 */
class FilledTilesOverlay extends (XYZTilesOverlay as any) {
  private _template: RegExp;
  constructor(options: any) {
    super(options);
    this._template = new RegExp(options.url.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{([xyz])\}/g, '(?<$1>\\d+)'));
    this._raw = options.url;
  }
  async fetch(url: string, options: any = {}) {
    const ask = (u: string): Promise<Response | null> => super.fetch(u, options).then((res: Response) => (res.ok ? res : null), (e: Error) => { if (options?.signal?.aborted) throw e; return null; });
    const res = await ask(url), at = this._template.exec(url)?.groups;
    if (res || !at) return res ?? Promise.reject(new Error(`No image at ${url}`));
    for (let up = 1; up <= Math.min(6, +at.z); up++) {
      const n = 2 ** up, x = Math.floor(+at.x / n), y = Math.floor(+at.y / n);
      const parent = await ask(this._raw.replace('{z}', String(+at.z - up)).replace('{x}', String(x)).replace('{y}', String(y)));
      if (!parent) continue;
      const image = await createImageBitmap(await parent.blob()), w = image.width / n, h = image.height / n;
      const c = new OffscreenCanvas(image.width, image.height);
      c.getContext('2d')!.drawImage(image, (+at.x - x * n) * w, (+at.y - y * n) * h, w, h, 0, 0, c.width, c.height);
      image.close();
      return new Response(await c.convertToBlob({ type: 'image/png' }));
    }
    throw new Error(`No image at ${url}`);
  }
}
/** A basemap's layers as overlays, bottom first (lib/basemaps.ts) — Esri is imagery + a label layer. */
function makeBasemapOverlays(basemap: BasemapId): any[] {
  return basemapLayers(basemap).map((l) => new FilledTilesOverlay({
    url: l.url,
    levels: l.maxZoom + 1,
    preprocessURL: l.proxy ? (url: string) => `${MW}/proxy?url=${encodeURIComponent(url)}` : undefined,
  } as any));
}

// Real slippy-map (XYZ) tile draping over a procedurally-generated WGS84 ellipsoid — no real terrain
// tileset needed. GeneratedSurfacePlugin (its own, SEPARATE TilesRenderer, independent of whatever
// content-tileset is loaded below) generates the ellipsoid mesh itself and textures it directly from
// the overlay (`applyOverlayTexture: true`); ImageOverlayPlugin, by contrast, only textures EXISTING
// tile geometry, so it can't be used here on its own for a basemap-with-no-real-terrain case.
function Globe({ basemap, gl }: { basemap: BasemapId; gl: THREE.WebGLRenderer }) {
  // The first layer textures the generated surface; any further ones (labels) are layered on top by
  // ImageOverlayPlugin.
  const [pluginArgs, extra] = useMemo(() => {
    const [base, ...rest] = makeBasemapOverlays(basemap);
    if (!base) return [null, null];
    // useRecommendedSettings would pin errorTarget at 1 px: every imagery tile refined until one texel
    // is one pixel, four times the tiles of a 2 px target for no visible gain while flying.
    return [{ overlay: base, shape: 'ellipsoid' as const, applyOverlayTexture: true, useRecommendedSettings: false }, rest.length ? { renderer: gl, overlays: rest } : null];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);
  if (!pluginArgs) return null;
  // key={basemap}: GeneratedSurfacePlugin has no API to swap its `overlay` post-construction, so a
  // basemap change unregisters the old plugin instance and registers a fresh one (see makeBasemapOverlay
  // above) — but the plugin's own `dispose()` only releases overlay texture LOCKS for already-loaded
  // tiles, it never evicts their meshes. Those tiles keep the OLD overlay's texture baked into
  // `material.map` forever (until they happen to fall out of the LRU cache from panning/zooming), so
  // switching imagery left a patchwork of old-and-new tiles rather than a clean swap ("3DTRJS doing a
  // weird thing when switching xyz/tms tiles"). Forcing a full remount is the only reliable way to
  // guarantee every tile re-fetches against the new overlay.
  return (
    <TilesRendererR3F key={basemap} errorTarget={2} ref={useGlobeQueues} onLoadModel={(e: any) => buildBoundsTrees(e.scene)}>
      <TilesPlugin plugin={GeneratedSurfacePlugin as any} args={pluginArgs as any} />
      {extra && <TilesPlugin plugin={ImageOverlayPlugin as any} args={extra as any} />}
      <TilesPlugin plugin={StaleLoadAbortPlugin as any} />
      <TilesPlugin plugin={MotionLodPlugin as any} />
    </TilesRendererR3F>
  );
}

// Real Cesium World Terrain (Ion asset 1) via QuantizedMeshPlugin — actual elevation mesh, not the flat
// ellipsoid Globe above. CesiumIonAuthPlugin resolves the asset + attaches the token; QuantizedMeshPlugin
// fetches layer.json + per-tile quantized-mesh buffers and turns them into real geometry.
// ImageOverlayPlugin (NOT GeneratedSurfacePlugin — that one generates its own ellipsoid, which would
// fight with QuantizedMeshPlugin's real one) drapes the SAME basemap imagery on top of that real
// geometry when a basemap is selected; terrain itself still renders (bare, Cesium's own material) with
// basemap 'none'. This is the 3DTRJS equivalent of CesiumViewer's terrainMode==='cesium'.
// On the flat map (`flat`) the mesh is laid on the plane as it is built (lib/flatWorldTerrain.ts), and its imagery is
// unlit, as the raster terrains' is.
function TerrainGlobe({ basemap, gl, flat = false, onTiles }: { basemap: BasemapId; gl: THREE.WebGLRenderer; flat?: boolean; onTiles?: (t: any) => void }) {
  const overlays = useMemo(() => makeBasemapOverlays(basemap),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [basemap]);
  return (
    <TilesRendererR3F key={basemap} ref={(t: any) => { terrainTiles = t ?? null; useGlobeCache(t); onTiles?.(t ?? null); }} onLoadModel={(e: any) => buildBoundsTrees(e.scene)}>
      <TilesPlugin plugin={PrioritizedCesiumIonAuthPlugin as any} args={{ apiToken: CESIUM_ION_TOKEN, assetId: '1', autoRefreshToken: true } as any} />
      {flat && <TilesPlugin plugin={MapProjectionPlugin as any} args={{ content: false } as any} />}
      {flat ? <TilesPlugin plugin={FlatQuantizedMeshPlugin as any} args={{ unlit: overlays.length > 0 } as any} /> : <TilesPlugin plugin={QuantizedMeshPlugin as any} />}
      {overlays.length > 0 && <TilesPlugin plugin={ImageOverlayPlugin as any} args={{ renderer: gl, overlays } as any} />}
      <TilesPlugin plugin={StaleLoadAbortPlugin as any} />
      <TilesPlugin plugin={MotionLodPlugin as any} />
    </TilesRendererR3F>
  );
}

// Open Terrarium elevation (AWS Terrain Tiles, no key) via 3DTRjs's own TerrariumMeshPlugin, which
// displaces a shared surface mesh on the GPU and drapes the basemap on it. The live renderer is kept in
// a module variable so "snap to ground" can ask the plugin for heights (sampleCartographicElevation) —
// GPU-displaced geometry is invisible to a plain raycast.
let terrariumTiles: TilesRendererImpl | null = null;
/** The real-geometry terrain renderer on screen (World Terrain, Google 3D), if any. */
let terrainTiles: TilesRendererImpl | null = null;

/** The renderer's private symbol for a tile's measured heights. */
const heightRangeOf = (tile: any) => Object.getOwnPropertySymbols(tile).find((s) => s.description === 'HEIGHT_RANGE') as any;

/** One tile of Terrarium at 0 m (R 128, G 0, B 0), as PNG bytes. */
const flatTerrarium = new Map<number, Promise<ArrayBuffer>>();
function flatTerrariumTile(size: number) {
  let p = flatTerrarium.get(size);
  if (!p) {
    const c = new OffscreenCanvas(size, size), ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgb(128,0,0)';
    ctx.fillRect(0, 0, size, size);
    p = c.convertToBlob({ type: 'image/png' }).then((b) => b.arrayBuffer());
    flatTerrarium.set(size, p);
  }
  return p;
}
/**
 * The plugin decodes whatever comes back and has no per-tile fallback, so a missing tile failed and left
 * a hole. mapterhorn.com answers 404 in two cases, told apart by its complete level (z12): above it,
 * open ocean, which reads as sea level; below it, no regional DEM here (Geghard stops at z12, Rome at
 * z13, Tokyo at z16, Chamonix at z17), so the tile is cut out of the nearest ancestor that exists.
 */
class TerrariumFallbackPlugin extends TerrariumMeshPlugin {
  terrainId: RasterTerrainId;
  constructor(options: any) { super(options); this.terrainId = options.terrainId; }
  async loadRootTileset() {
    const tileset = await super.loadRootTileset();
    const source = this._source, fetchData = source.fetchData;
    source.fetchData = async (url: string, options: RequestInit) => {
      // Re:Earth answers 500 for its z0 tile (RasterTerrain.rootUrl)
      const root = RASTER_TERRAINS[this.terrainId].rootUrl;
      const at = root && /\/0\/0\/0\.\w+$/.test(url) ? root : url;
      // A server that makes its tiles on demand refuses some of them while it is busy (5xx, or no answer at all), and
      // the renderer asks once: the tile stayed a hole. Asked again, then cut out of an ancestor like a missing one.
      let res: Response | null = null;
      for (let wait = 500; ; wait *= 2) {
        res = await fetchData(at, options).catch((e: Error) => { if (options?.signal?.aborted) throw e; return null; });
        if ((res && res.status < 500) || wait > 4000) break;
        await new Promise((done) => setTimeout(done, wait));
        options?.signal?.throwIfAborted();
      }
      if (res && res.status !== 404 && res.status < 500) return res;
      const m = /(\d+)\/(\d+)\/(\d+)\.\w+$/.exec(url);
      const cut = m && await terrariumFromAncestor(this.terrainId, +m[1], +m[2], +m[3], res?.status !== 404).catch(() => null);
      return new Response(cut ?? await flatTerrariumTile(this.tileDimension));
    };
    // An image that does not decode (cut short by a server that was still making it: 88 tiles around Mount Fuji on one
    // first visit, none on the next): asked again past the HTTP cache, then cut out of an ancestor.
    const fetchItem = source.fetchItem;
    source.fetchItem = async (tokens: [number, number, number], signal: AbortSignal) => {
      try { return await fetchItem.call(source, tokens, signal); } catch (e: any) { if (e?.name !== 'InvalidStateError') throw e; }
      try {
        const again = await fetchData(source.getUrl(...tokens), { ...source.fetchOptions, cache: 'reload', signal });
        if (again.ok) return await source.processBufferToTexture(await again.arrayBuffer());
      } catch (e) { if (signal?.aborted) throw e; }
      const [x, y, z] = tokens, cut = await terrariumFromAncestor(this.terrainId, z, x, y, true).catch(() => null);
      return source.processBufferToTexture(cut ?? await flatTerrariumTile(this.tileDimension));
    };
    return tileset;
  }
  /**
   * The heights a tile is given before its own are read are its parent's, sampled at the parent's 65 x 65 vertices: a
   * ridge between them, or one the parent's coarser level smoothed, stood up to 370 m above its tile's volume (5 to 8 %
   * of the tiles over Fuji, Nepal and the Alps). At the edge of the screen such a tile was culled while its ridge was in
   * view. They are widened until the tile has its own.
   */
  _updateBoundingVolume(tile: any) {
    const key = heightRangeOf(tile), range = key && tile[key];
    if (range && tile.parent?.[key] === range) {
      const more = Math.max((range.max - range.min) * 0.3, tile.parent.geometricError || 0);
      tile[key] = { min: range.min - more, max: range.max + more };
    }
    super._updateBoundingVolume(tile);
  }
}
function TerrariumGlobe({ basemap, source, gl }: { basemap: BasemapId; source: RasterTerrainId; gl: THREE.WebGLRenderer }) {
  const [args, extra] = useMemo(() => {
    const [overlay = null, ...rest] = makeBasemapOverlays(basemap);
    const src = RASTER_TERRAINS[source];
    return [
      // Always unlit, as CesiumJS draws its globe (no scene lighting there by default): the imagery at its own colours.
      // Lit (MeshLambertMaterial under the scene's lights), a mid-grey pixel of imagery came out at 38 to 57 % of its
      // linear value, which read as dark, murky and washed out (2026-12-07). Imagery "None": painted black below, so
      // the ground is a plain black silhouette rather than a white hillshade competing with the data.
      { url: src.url, maxZoom: src.maxZoom, terrainId: source, tileDimension: src.tileSize, overlay, applyOverlayTexture: !!overlay, unlit: true },
      rest.length ? { renderer: gl, overlays: rest } : null,
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap, source]);
  return (
    // onLoadModel is always a function: the component registers whatever it is given as a listener, and
    // an undefined one throws at every dispatch, which failed each terrain tile as it loaded.
    <TilesRendererR3F key={`${basemap}|${source}`} ref={(t: any) => { terrariumTiles = t ?? null; useGlobeQueues(t); }}
      onLoadModel={(e: any) => { if (!args.overlay) e.scene.traverse((o: any) => { if (o.isMesh && o.material?.color) o.material.color.setRGB(0, 0, 0); }); }}>
      <TilesPlugin plugin={TerrariumFallbackPlugin as any} args={args as any} />
      {extra && <TilesPlugin plugin={ImageOverlayPlugin as any} args={extra as any} />}
      <TilesPlugin plugin={StaleLoadAbortPlugin as any} />
      <TilesPlugin plugin={MotionLodPlugin as any} />
    </TilesRendererR3F>
  );
}

// Google Photorealistic 3D Tiles — 3d-tiles-renderer's own first-party GoogleCloudAuthPlugin, using a
// real Google Maps Platform key (lib/google.ts) rather than brokering through Cesium ion. The plugin
// sets tiles.rootURL itself (https://tile.googleapis.com/v1/3dtiles/root.json) when unset, same
// self-resolving pattern as CesiumIonAuthPlugin above — no separate `url` prop needed. Already fully
// textured (real photos baked into the mesh) — no separate basemap imagery overlay needed or wanted
// here, unlike TerrainGlobe above.
function GoogleGlobe({ ktxLoader, flat = false, onTiles }: { ktxLoader: KTX2Loader; flat?: boolean; onTiles?: (t: any) => void }) {
  return (
    <TilesRendererR3F ref={(t: any) => { terrainTiles = t ?? null; useGlobeCache(t); onTiles?.(t ?? null); }} onLoadModel={(e: any) => buildBoundsTrees(e.scene)}>
      {flat && <TilesPlugin plugin={MapProjectionPlugin as any} />}
      <TilesPlugin plugin={GoogleCloudAuthPlugin as any} args={{ apiToken: GOOGLE_MAPS_API_KEY, autoRefreshToken: true } as any} />
      {/* Google Photorealistic 3D Tiles ships Draco-compressed (and sometimes KTX2-textured) geometry —
          same decoders as content below. */}
      <TilesPlugin plugin={GLTFExtensionsPlugin as any} args={{ dracoLoader, ktxLoader, meshoptDecoder: MeshoptDecoder } as any} />
      <TilesPlugin plugin={StaleLoadAbortPlugin as any} />
      <TilesPlugin plugin={MotionLodPlugin as any} />
    </TilesRendererR3F>
  );
}

// Drag directly on the loaded tileset's own root group — a manual alternative to typing lon/lat/alt
// for tilesets with no geographic locator. `pickScene` (set once `frameToTileset` confirms the
// tileset actually loaded — see the comment on its declaration) gates readiness instead of reading
// `tilesRef.current` directly in render: a plain ref mutation doesn't trigger a re-render, so toggling
// this gizmo on could easily land on a render where the ref was still null (tileset started loading
// but hadn't finished) and permanently return null for THIS render — nothing forced a follow-up
// render once the ref did populate. That's what "gizmo pill doesn't show it before I switch ortho/
// persp mode" actually was: switching modes just happened to trigger an UNRELATED re-render at a
// moment when the ref had since become valid.
/**
 * drei's TransformControls, with the camera controls held off for the length of a drag. drei pauses
 * `state.controls` itself on `dragging-changed`, but 3DTilesRendererJS's <CameraTransition> writes
 * `controls.enabled = !manager.animating` on every frame, which undid the pause one frame later: the
 * camera orbited under a gizmo drag. This runs after it (mounted later, same priority) and wins.
 */
function GizmoControls(props: React.ComponentProps<typeof TransformControls>) {
  const ref = useRef<any>(null);
  useFrame((state) => {
    const c: any = state.controls;
    if (ref.current?.dragging && c && c.enabled !== false) c.enabled = false;
  });
  // G, R, S choose move, rotate, scale while a gizmo is shown, as in Blender. Not while typing, and not
  // in Fly mode, where S is "backwards".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const st = useViewerStore.getState();
      if (st.controlMode === 'fly') return;
      const m = e.code === 'KeyG' ? 'translate' : e.code === 'KeyR' ? 'rotate' : e.code === 'KeyS' ? 'scale' : null;
      if (!m) return;
      st.setGizmoMode(m);
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return <TransformControls ref={ref} {...props} />;
}

/** Sent when the tileset's transform is set from outside the gizmo (typed numbers): its handles must follow. */
const PLACEMENT_SET_EVENT = 'tileset-placement-set';

/**
 * The axes in the corner. A click on one is ours to answer: drei's own turn measures the camera's distance from the
 * origin of the scene, not from what is looked at, and so threw a georeferenced view thousands of kilometres away. On the
 * globe the axes are the Earth's, which are no direction to look from: they only show the orientation there.
 */
function Compass({ renderPriority, onAxis }: { renderPriority: number; onAxis?: (axis: THREE.Vector3) => void }) {
  return (
    <GizmoHelper alignment="bottom-right" margin={[60, 60]} renderPriority={renderPriority}>
      <group onPointerDown={onAxis && ((e) => { if (!(e.object as THREE.Sprite).isSprite) return; e.stopPropagation(); onAxis(e.object.position); })}>
        <GizmoViewport disabled />
      </group>
    </GizmoHelper>
  );
}

function TilesetGizmo({ tilesRef, pickScene }: { tilesRef: React.MutableRefObject<TilesRendererImpl | null>; pickScene: THREE.Object3D | null }) {
  const on = useViewerStore((s) => s.tilesetGizmoOn);
  const mode = useViewerStore((s) => s.gizmoMode);
  const anchor = useViewerStore((s) => s.gizmoAnchor);
  const [proxy, setProxy] = useState<THREE.Object3D | null>(null);
  const [setFromOutside, setSetFromOutside] = useState(0);
  useEffect(() => {
    const bump = () => setSetFromOutside((v) => v + 1);
    window.addEventListener(PLACEMENT_SET_EVENT, bump);
    return () => window.removeEventListener(PLACEMENT_SET_EVENT, bump);
  }, []);
  // Where the handles stand. TransformControls attached directly to `tilesRef.current.group` draws them
  // at the GROUP's own position: for georeferenced content that is the Earth's centre (the placement is
  // in the root tile's transform, below the group). So a proxy is dragged instead, and its motion is
  // re-applied to the group about that pivot. The pivot is the root tile's own origin when it lies in
  // the data (what a placement moves), else the centre of the data; for a mosaic, whose centre is deep
  // in the Earth, the point the camera looks at. On the globe the proxy is turned to east, north, up,
  // so the arrows (space="local") read as those.
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);
  const baseGroupPos = useRef(new THREE.Vector3());
  const baseGroupQuat = useRef(new THREE.Quaternion());
  const baseGroupScale = useRef(new THREE.Vector3(1, 1, 1));
  const basePivot = useRef(new THREE.Vector3());
  const baseProxyQuat = useRef(new THREE.Quaternion());

  useEffect(() => {
    const tiles = tilesRef.current;
    if (!on || !proxy || !tiles) return;
    const sphere = new THREE.Sphere();
    tiles.group.updateWorldMatrix(true, false);
    const world = tiles.group.matrixWorld;
    const centre = (tiles as any).getBoundingSphere(sphere) ? sphere.center.clone().applyMatrix4(world) : null;
    const radius = sphere.radius * world.getMaxScaleOnAxis();
    const rt: number[] | undefined = (tiles.root as any)?.transform;
    const origin = rt ? new THREE.Vector3(rt[12], rt[13], rt[14]).applyMatrix4(world) : null;
    const groupPos = tiles.group.getWorldPosition(new THREE.Vector3());
    const onGlobe = camera.position.length() > 6378137 * 0.5;
    const up = centre && onGlobe ? WGS84_ELLIPSOID.getPositionToNormal(centre, new THREE.Vector3()) : camera.up.clone().normalize();
    // The centre of the root box's bottom face (the face lowest along the vertical), in world space; null
    // without a box. `cube`: its three sides equal, as the root of an octree (Potree, COPC) is.
    let bottom: THREE.Vector3 | null = null, cube = false;
    const rb: number[] | undefined = (tiles.root as any)?.boundingVolume?.box;
    if (rb) {
      const m = world.clone();
      if (rt) m.multiply(new THREE.Matrix4().fromArray(rt));
      const m3 = new THREE.Matrix3().setFromMatrix4(m);
      const axes = [0, 1, 2].map((i) => new THREE.Vector3(rb[3 + 3 * i], rb[4 + 3 * i], rb[5 + 3 * i]).applyMatrix3(m3));
      const halfUp = axes.reduce((s, a) => s + Math.abs(a.dot(up)), 0);
      bottom = new THREE.Vector3(rb[0], rb[1], rb[2]).applyMatrix4(m).addScaledVector(up, -halfUp);
      const sides = axes.map((a) => a.length());
      cube = Math.max(...sides) <= Math.min(...sides) * 1.01;
    }
    const pivot = (anchor === 'origin' ? origin
      : anchor === 'bottom' ? bottom
      : anchor === 'centre' ? centre
      : cube && bottom ? bottom
      : origin && centre && origin.distanceTo(centre) <= radius ? origin : centre)?.clone() ?? groupPos;
    // `auto`: better than any of those, the data itself, under the centre. An octree's root origin is the
    // centre of its cube (COPC) or a corner of it (Potree), often far above or below the points; a ray
    // dropped along the vertical through the centre lands on what is loaded, which is where a hand would
    // grab the model. Skipped for a mosaic (its centre is inside the Earth); when nothing is hit, the rule
    // above stands: the bottom face of an octree's cube, else the root origin when it lies in the data,
    // else the centre.
    if (anchor === 'auto' && centre && radius > 0 && !(onGlobe && centre.length() < 6.0e6)) {
      const rc = new THREE.Raycaster(centre.clone().addScaledVector(up, radius * 1.01), up.clone().negate(), 0, radius * 2.02);
      (rc as any).firstHitOnly = true;
      rc.params.Points = { threshold: Math.max(0.05, radius * 0.004) };
      let hit: THREE.Intersection | undefined;
      try { hit = rc.intersectObject(tiles.group, true)[0]; } catch { /* a tile mid-load */ }
      if (hit) pivot.copy(hit.point);
    }
    if (onGlobe && pivot.length() < 6.0e6) {
      // more than 300 km underground: nothing to grab there. The controls' pivot, else the ground ahead.
      const c: any = get().controls, probe = new THREE.Vector3();
      const ray = new THREE.Ray(camera.position.clone(), camera.getWorldDirection(new THREE.Vector3()));
      if (c?.target && c.target.lengthSq() > 0) pivot.copy(c.target);
      else if (c?.getPivotPoint?.(probe)) pivot.copy(probe);
      else if (WGS84_ELLIPSOID.intersectRay(ray, probe)) pivot.copy(probe);
    }
    basePivot.current.copy(pivot);
    baseGroupPos.current.copy(tiles.group.position);
    baseGroupQuat.current.copy(tiles.group.quaternion);
    baseGroupScale.current.copy(tiles.group.scale);
    proxy.position.copy(pivot);
    proxy.quaternion.identity();
    if (onGlobe && pivot.length() > 6.0e6) {
      const c = WGS84_ELLIPSOID.getPositionToCartographic(pivot, { lat: 0, lon: 0, height: 0 } as any);
      const { east, north } = enuAxes(c.lat, c.lon);
      const up = WGS84_ELLIPSOID.getPositionToNormal(pivot, new THREE.Vector3());
      proxy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, north, up));
    }
    baseProxyQuat.current.copy(proxy.quaternion);
    proxy.scale.set(1, 1, 1);
    proxy.updateMatrixWorld(true);
    get().invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, mode, anchor, proxy, setFromOutside]);

  const handleChange = useCallback(() => {
    const tiles = tilesRef.current;
    if (!proxy || !tiles) return;
    const pivot = basePivot.current;
    const dPos = proxy.position.clone().sub(pivot);
    const dq = proxy.quaternion.clone().multiply(baseProxyQuat.current.clone().invert());
    // one scale for the three axes (a placement has one): the handle that moved the most decides
    const sc = [proxy.scale.x, proxy.scale.y, proxy.scale.z].reduce((a, v) => (Math.abs(v - 1) > Math.abs(a - 1) ? v : a), 1);
    const k = Math.max(1e-6, Math.abs(sc));
    // turned and scaled about the pivot, not about the group's own distant origin
    const r = baseGroupPos.current.clone().sub(pivot).multiplyScalar(k).applyQuaternion(dq);
    tiles.group.position.copy(pivot).add(r).add(dPos);
    tiles.group.quaternion.copy(dq).multiply(baseGroupQuat.current);
    tiles.group.scale.copy(baseGroupScale.current).multiplyScalar(k);
    tiles.group.updateMatrixWorld(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proxy]);

  if (!on || !pickScene || !tilesRef.current) return null;
  return (
    <>
      <object3D ref={setProxy} />
      {proxy && <GizmoControls object={proxy} mode={mode} space="local" onChange={handleChange} />}
    </>
  );
}

// East and north at a lat/lon, true geographic axes (radians).
function enuAxes(lat: number, lon: number) {
  return {
    east: new THREE.Vector3(-Math.sin(lon), Math.cos(lon), 0),
    north: new THREE.Vector3(-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)),
  };
}

/**
 * The crop box in 3D, two-way with the sidebar's numbers (store.crop): it follows them, and a drag
 * writes back on release, so what is extracted is what is drawn. The box may be turned about the
 * vertical (store.crop.heading, an oriented box); a tilt has no meaning for it and snaps back on release.
 */
function CropGizmo({ tilesRef, pickScene }: { tilesRef: React.MutableRefObject<TilesRendererImpl | null>; pickScene: THREE.Object3D | null }) {
  // state, not a ref: TransformControls needs the mesh on the render it mounts, and the placement
  // below must re-run once the mesh exists
  const [box, setBox] = useState<THREE.Mesh | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const on = useViewerStore((s) => s.cropGizmoOn);
  const mode = useViewerStore((s) => s.gizmoMode);
  const crop = useViewerStore((s) => s.crop);

  const place = useCallback(() => {
    if (!box) return;
    const { w, s, e, n, minH, maxH, heading } = useViewerStore.getState().crop;
    if ([w, s, e, n, minH, maxH].some((v) => Number.isNaN(v))) return;
    const lat = THREE.MathUtils.degToRad((s + n) / 2), lon = THREE.MathUtils.degToRad((w + e) / 2);
    WGS84_ELLIPSOID.getCartographicToPosition(lat, lon, (minH + maxH) / 2, box.position);
    // Oriented to East/North/Up at its own position: TransformControls' `space="local"` then draws its
    // arrows along those axes. (east, up, south) is the proper rotation: (east, up, north) would mirror.
    const up = WGS84_ELLIPSOID.getPositionToNormal(box.position, new THREE.Vector3());
    const { east, north } = enuAxes(lat, lon);
    box.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, up, north.clone().negate()));
    // the heading: clockwise from north seen from above, so a negative turn about the box's own up (its Y)
    box.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -THREE.MathUtils.degToRad(heading || 0)));
    const R = 6378137;
    box.scale.set(
      Math.max(1, THREE.MathUtils.degToRad(e - w) * R * Math.cos(lat)),
      Math.max(1, maxH - minH),
      Math.max(1, THREE.MathUtils.degToRad(n - s) * R),
    );
    invalidate();
  }, [box, invalidate]);
  useEffect(place, [place, crop, on]);

  /** The dragged box back to lon/lat/heights. */
  const commit = useCallback(() => {
    if (!box) return;
    const c = WGS84_ELLIPSOID.getPositionToCartographic(box.position, { lat: 0, lon: 0, height: 0 } as any);
    const R = 6378137;
    const lat = THREE.MathUtils.radToDeg(c.lat), lon = THREE.MathUtils.radToDeg(c.lon);
    const halfLat = THREE.MathUtils.radToDeg(Math.abs(box.scale.z) / 2 / R);
    const halfLon = THREE.MathUtils.radToDeg(Math.abs(box.scale.x) / 2 / (R * Math.max(0.01, Math.cos(c.lat))));
    const halfH = Math.abs(box.scale.y) / 2;
    // Its turn about the vertical: where its own X axis points, in east and north at the place it now is.
    const { east, north } = enuAxes(c.lat, c.lon);
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(box.quaternion);
    const heading = Math.round(THREE.MathUtils.radToDeg(Math.atan2(-x.dot(north), x.dot(east))) * 10) / 10;
    useViewerStore.getState().setCrop({ w: lon - halfLon, e: lon + halfLon, s: lat - halfLat, n: lat + halfLat, minH: Math.round(c.height - halfH), maxH: Math.round(c.height + halfH), heading: Object.is(heading, -0) ? 0 : heading });
    place();                                                    // a tilt snaps back; crop may be unchanged
  }, [box, place]);

  if (!on || !pickScene || !tilesRef.current) return null;
  return (
    <>
      <mesh ref={setBox} raycast={() => {}} renderOrder={10}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="cyan" wireframe depthTest={false} transparent />
      </mesh>
      {box && <GizmoControls object={box} mode={mode} space="local" onMouseUp={commit} />}
    </>
  );
}

/** A mosaic leaf's own dataset id (tile metadata, raw from the tileset JSON). */
const threeTileId = (t: any): string | undefined => t.metadata?.properties?.id;

/**
 * Hide / tint one loaded content model by its dataset (the aggregate picker). Visibility is the
 * scene's own flag, which TilesRenderer leaves alone (it adds/removes the scene from its group).
 * Points get a flat colour; meshes keep their texture, multiplied by the tint.
 */
function styleDatasetModel(scene: THREE.Object3D, tile: any, st: DatasetStyle | null) {
  const id = st ? tileDatasetId(tile, threeTileId) : null;
  scene.visible = !(id && st!.hidden.has(id));
  const c = id ? st!.colors?.get(id) : undefined;
  scene.traverse((o: any) => {
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      if (!m.color) continue;
      const u = m.userData;
      if (c) {
        if (!u.dsOrig) u.dsOrig = { color: m.color.clone(), vertexColors: m.vertexColors };
        m.color.set(c);
        if (o.isPoints && m.vertexColors) { m.vertexColors = false; m.needsUpdate = true; }
      } else if (u.dsOrig) {
        m.color.copy(u.dsOrig.color);
        if (m.vertexColors !== u.dsOrig.vertexColors) { m.vertexColors = u.dsOrig.vertexColors; m.needsUpdate = true; }
        delete u.dsOrig;
      }
    }
  });
}

/** An ECEF polyline on the flat map; a local scene's is left as it is. */
function lineOnMap(line: number[]): number[] {
  if (Math.hypot(line[0], line[1], line[2]) < 1e6) return line;
  const p = new THREE.Vector3(), out = new Array<number>(line.length);
  let lon = Math.atan2(line[1], line[0]);
  for (let i = 0; i + 2 < line.length; i += 3) { ecefToMap(p.fromArray(line, i), lon, p).toArray(out, i); lon = p.x / 6378137; }
  return out;
}

/**
 * Debug 'cells': the loaded tileset's own declared tiles (lib/mosaicOutlines.ts) as line segments,
 * parented to the TilesRenderer group so they follow its placement. Never raycast (double-click and
 * the controls' pivot pick must not land on a debug line).
 */
function MosaicOutlines({ url, tilesRef, cellsOnly, flat }: { url: string; tilesRef: React.MutableRefObject<TilesRendererImpl | null>; cellsOnly: boolean; flat: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const [outlines, setOutlines] = useState<TileOutline[] | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setOutlines(null);
    fetchOutlines(url, ac.signal).then((o) => { if (!ac.signal.aborted) setOutlines(o); }).catch(() => {});
    return () => ac.abort();
  }, [url]);
  useEffect(() => {
    const group = tilesRef.current?.group;
    if (!outlines || !group) return;
    const objs: THREE.LineSegments[] = [];
    for (const o of outlines) {
      if (cellsOnly && o.leaf) continue;
      const pos: number[] = [];
      for (const line of flat ? o.lines.map(lineOnMap) : o.lines) for (let i = 0; i + 5 < line.length; i += 3) pos.push(line[i], line[i + 1], line[i + 2], line[i + 3], line[i + 4], line[i + 5]);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: outlineColor(o), depthTest: false, transparent: true, opacity: o.leaf ? 0.9 : 0.7 }));
      l.raycast = () => {};
      l.renderOrder = 10;
      group.add(l);
      objs.push(l);
    }
    invalidate();
    return () => { for (const l of objs) { group.remove(l); l.geometry.dispose(); (l.material as THREE.Material).dispose(); } invalidate(); };
  }, [outlines, cellsOnly, flat, tilesRef, invalidate]);
  return null;
}

/**
 * The globe and the flat map are two scenes; toggling hands the view over (lib/flatView.ts). The scene mounting gets
 * it as `start` and takes the camera there on its first frame, instead of framing the data loaded at that moment.
 */
type StartView = { view: GroundView; url: string | undefined } | null;
interface ProjectionHandle extends ViewerHandle {
  /** The current view, or null when there is none to carry over (a local scene away from the globe). */
  captureView(): GroundView | null;
  /** The view is applied and the ground and data it shows are loaded. */
  settled(): boolean;
}
const idle = (t: any, drawn = false) => !t || (!!t.rootTileset && t.stats.downloading + t.stats.parsing + (t.stats.queued ?? 0) === 0 && (!drawn || t.visibleTiles.size > 0));

const MAP_UP = new THREE.Vector3(0, 0, 1);
/** A view of the map from straight above is turned this much for Orbit: 0.1°, under a pixel. */
const MAP_OFF_NADIR = THREE.MathUtils.degToRad(0.1);
/** Where a ray meets the flat map's plane, when it does within sight. */
function mapPoint({ origin: o, direction: d }: THREE.Ray): THREE.Vector3 | null {
  const t = -o.z / d.z;
  return t > 0 && t < MERC_SIDE ? o.clone().addScaledVector(d, t) : null;
}
/** The up of a view of `target` along `view`: the vertical there, or north when the view is nearly vertical. */
function globeUp(target: THREE.Vector3, view: THREE.Vector3): THREE.Vector3 {
  if (target.length() <= 1e6) return new THREE.Vector3(0, 1, 0);   // local scenes keep +Y
  const up = WGS84_ELLIPSOID.getPositionToNormal(target, new THREE.Vector3());
  if (Math.abs(view.dot(up)) <= 0.95) return up;
  const c: any = {};
  WGS84_ELLIPSOID.getPositionToCartographic(target, c);
  return northAt(c.lat, c.lon);
}

/**
 * Moving the camera, the same on the globe and on the flat map (`flat`): the controls' pivot, the eased flights,
 * double-click to zoom to a point and middle-drag to zoom toward one.
 */
function useSceneNavigation({ tilesRef, controlsRef, navSceneRef, lastSphereCenterRef, flat = false }: {
  tilesRef: React.MutableRefObject<TilesRendererImpl | null>;
  controlsRef: React.MutableRefObject<any>;
  navSceneRef: React.MutableRefObject<THREE.Object3D | null>;
  lastSphereCenterRef: React.MutableRefObject<THREE.Vector3 | null>;
  flat?: boolean;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const store = useViewerStore;
  // Where the user is looking now: the orbit target, or globe/env's last zoom/drag pivot, sampled
  // every frame. A control scheme mounting mid-session starts from HERE, not from the tileset's
  // centre (which, after navigating away, could be a continent off: the "huge jump" on switching).
  const lastPivotRef = useRef<THREE.Vector3 | null>(null);

  // OrbitControls (drei) orbits around `.target`; GlobeControls/EnvironmentControls (3d-tiles-renderer)
  // orbit around `.pivotPoint`/`.zoomPoint` instead — neither has a dblclick-to-pivot built in, and
  // <CameraTransition>'s ortho↔perspective swap also reads whichever of these is set to decide what
  // point in space should stay visually fixed during the transition (see onBeforeToggle below), so
  // keeping this in sync is what fixes BOTH "double-click doesn't re-pivot" and the ortho zoom jump.
  const setControlsPivot = useCallback((point: THREE.Vector3, resetZoomState = false) => {
    const controls = controlsRef.current;
    if (!controls) return;
    // Orbit and Trackball on the flat map, straight above the point (the whole map, a flight to a city): keep the heading
    if (flat && resetZoomState && controls.target) keepHeading(camera.position, point, MAP_UP, new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), offNadirOf(controls, MAP_OFF_NADIR));
    if (controls.target) controls.target.copy(point);
    if (controls.pivotPoint) controls.pivotPoint.copy(point);
    (lastPivotRef.current ??= new THREE.Vector3()).copy(point);
    if ('zoomPoint' in controls) { controls.zoomPoint.copy(point); controls.zoomPointSet = true; }
    // Only used after a hard camera teleport (frameToTileset) — see call site for why this is NOT the
    // default for every setControlsPivot caller (double-click-to-pivot, camera tween, etc. all want the
    // controls' live interactive zoom/drag state left alone).
    if (resetZoomState) {
      // GlobeControls/EnvironmentControls.update() unconditionally clears `zoomPointSet` back to false
      // BEFORE checking `zoomDirectionSet` inside `_setFrame()` (see EnvironmentControls.js's `update()`
      // then `_setFrame()`) — `zoomDirectionSet` is only ever cleared by real pointer input, never by us
      // repositioning the camera programmatically. Left stale from free navigation (e.g. the user
      // scroll-zoomed way out to a whole-Earth view before hitting "Auto-zoom to tileset"), the very next
      // controls tick after we jump the camera back near the tileset re-raycasts along that STALE
      // direction from the camera's BRAND NEW position, produces a garbage `zoomPoint` on the opposite
      // side of the globe, and then rotates/shifts the camera to keep THAT point fixed on screen while
      // reconciling old-up vs. new-up — this is the actual mechanism behind "up is wrong after
      // free-navigate then auto-zoom-to-tileset" (verified live: without this reset, `zoomDirectionSet`/
      // `zoomPointSet` remained `true` with a stale `zoomPoint` millions of meters from the tileset after
      // calling frameToTileset, and the camera visibly teleported to the wrong side of the Earth on the
      // controls' next tick). Also drop any leftover drag/rotate/zoom state and cached zoom delta for the
      // same reason — none of it describes anything meaningful about the camera's brand new position.
      controls.zoomDirectionSet = false;
      controls.zoomDelta = 0;
      controls.resetState?.();
    }
    // FlyControls.update(delta) needs the frame's delta (undefined → NaN camera): drei's own frame
    // loop drives it; everything else can be nudged here
    if (!('movementSpeed' in controls)) controls.update?.();
  }, [camera, flat]);

  // Kill whatever motion the controls still carry (a drag's damping, a wheel zoom in flight) before
  // a scripted camera move; otherwise both drive the camera for the first frames ("the camera jumps
  // at the start of the animation").
  const stopControlsMotion = useCallback(() => {
    const c = controlsRef.current;
    if (!c) return;
    if (c.isEnvironmentControls) {
      c.resetState?.();
      c.zoomDelta = 0; c.zoomDirectionSet = false; c.zoomPointSet = false;
      c.dragInertia?.set(0, 0, 0); c.rotationInertia?.set(0, 0);
    } else {
      c._sphericalDelta?.set(0, 0, 0); c._panOffset?.set(0, 0, 0);
      if ('_scale' in c) c._scale = 1;
    }
  }, []);

  // rAF-driven eased camera tween — Canvas runs frameloop="demand", so each step must invalidate() to
  // actually get drawn. Used by double-click-to-zoom below (previously an instant one-frame jump).
  const cameraTweenRef = useRef<number | null>(null);
  const animateCameraTo = useCallback((toPos: THREE.Vector3, toLookAt: THREE.Vector3, durationMs = 450, toSpan?: number) => {
    if (cameraTweenRef.current != null) cancelAnimationFrame(cameraTweenRef.current);
    const fromPos = camera.position.clone();
    // An orthographic view comes closer by its scale: the ground it spans goes to what perspective sees from `toPos`,
    // linearly, as the distance does.
    const fromSpan = orthoSpan(camera), endSpan = toSpan ?? spanAt(toPos.distanceTo(toLookAt), store.getState().fov);
    const controls = controlsRef.current;
    // Where the camera looks NOW: a point ON the view axis (not the pivot itself, which sits off-axis
    // after a pan or a globe drag), at the pivot's distance. Frame 0 of the tween then reproduces the
    // current view exactly. (It used to be the pivot, or 1 m ahead of the camera: the first frames
    // swung the view direction, "the camera jumps at the start of the animation".)
    const pivot = new THREE.Vector3();
    const hasPivot = controls?.target ? !!pivot.copy(controls.target) : !!controls?.getPivotPoint?.(pivot);
    const fromLookAt = camera.position.clone().addScaledVector(camera.getWorldDirection(new THREE.Vector3()),
      hasPivot ? camera.position.distanceTo(pivot) : camera.position.distanceTo(toLookAt));
    // lookAt() orients the roll from camera.up, which three defaults to ECEF +Y — an arbitrary
    // heading on the ground (it read as "facing west"). Use the local up at the target; when the view
    // is nearly vertical (up ∥ view direction, where lookAt degenerates), north instead.
    // the camera's REAL up right now, from its orientation: camera.up is only the hint lookAt() last
    // used, and is stale after a controls switch (the roll snapped on frame 0: "wrong camera up before
    // the transition")
    const fromUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const toView = toLookAt.clone().sub(toPos).normalize();
    // on the map +Z, or what is up on screen when the view goes straight down
    const toUp = !flat ? globeUp(toLookAt, toView) : Math.abs(toView.z) <= 0.9999 ? MAP_UP.clone() : fromUp.clone();
    if (flat && controls?.target) keepHeading(toPos = toPos.clone(), toLookAt, MAP_UP, toUp, offNadirOf(controls, MAP_OFF_NADIR));
    flight.active = true;                                    // coarse tiles while flying (lib/motionLod.ts)
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / durationMs);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease-in-out-quad
      camera.up.copy(fromUp).lerp(toUp, eased).normalize();   // the roll eases too, no snap
      camera.position.lerpVectors(fromPos, toPos, eased);
      if (fromSpan) setOrthoSpan(camera, THREE.MathUtils.lerp(fromSpan, endSpan, eased));
      const lookAt = new THREE.Vector3().lerpVectors(fromLookAt, toLookAt, eased);
      camera.lookAt(lookAt);
      setControlsPivot(lookAt);
      if (t >= 1) {
        flight.active = false;
        // OrbitControls cached camera.up as a quaternion at construction; EnvironmentControls keeps
        // its own `up`. Both must follow, or the next drag snaps the roll back.
        if (controls?._quat && controls._quatInverse) { controls._quat.setFromUnitVectors(camera.up, new THREE.Vector3(0, 1, 0)); controls._quatInverse.copy(controls._quat).invert(); }
        if (flat) camera.up.copy(MAP_UP);                       // (one up everywhere, which the controls keep)
        else if (controls?.up && controls.isEnvironmentControls && !controls.isGlobeControls) controls.up.copy(camera.up);
      }
      invalidate();
      cameraTweenRef.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    cameraTweenRef.current = requestAnimationFrame(step);
  }, [camera, invalidate, setControlsPivot, flat]);
  useEffect(() => () => { if (cameraTweenRef.current != null) cancelAnimationFrame(cameraTweenRef.current); flight.active = false; }, []);
  useEffect(() => { setMotionLodInvalidate(invalidate); return () => setMotionLodInvalidate(null); }, [invalidate]);

  // Double-click to re-pivot + zoom halfway toward the clicked point — mirrors CesiumViewer's own
  // LEFT_DOUBLE_CLICK handler (same 50%-lerp-toward-the-pick behavior) for consistency between
  // renderers, animated with an ease-in/ease-out tween instead of an instant one-frame jump. The
  // pick follows lib/picking: the data before the ground, never a hidden or back-facing surface.
  useEffect(() => {
    const dom = gl.domElement;
    function onDblClick(e: MouseEvent) {
      const raycaster = new THREE.Raycaster();
      applyPointsPickTolerance(raycaster, camera, dom, lastSphereCenterRef.current ?? camera.position);
      setRayFromCamera(raycaster, pointerNdc(e, dom), camera);
      const hit = pickPoint(raycaster, tilesRef.current?.group ?? null, navSceneRef.current)?.point ?? (flat ? mapPoint(raycaster.ray) : null);
      if (!hit) return;
      stopControlsMotion();
      const targetPos = camera.position.clone().lerp(hit, 0.5);
      // From nearly straight above, looking at the point from where the camera goes would turn the map about: the view keeps
      // its direction there, and only moves over the point.
      if (flat && hit.z < targetPos.z && (targetPos.z - hit.z) > 0.95 * targetPos.distanceTo(hit)) targetPos.copy(hit).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), -camera.position.distanceTo(hit) / 2);
      animateCameraTo(targetPos, hit, undefined, (orthoSpan(camera) ?? 0) / 2);   // half the distance; half the span in an orthographic view
    }
    dom.addEventListener('dblclick', onDblClick);
    return () => dom.removeEventListener('dblclick', onDblClick);
  }, [gl, camera, animateCameraTo, stopControlsMotion, flat]);

  // Middle-mouse-drag to smoothly dolly in/out — a continuous alternative to the mousewheel's
  // discrete zoom steps. Vertical drag distance maps to a fraction of the current camera-to-pivot
  // distance moved per frame (not a fixed world-space speed), so it feels consistent whether you're
  // orbiting a whole city or a single point-cloud sample — exactly how the wheel-zoom step already
  // scales in these controls. The pivot is resolved ONCE, at drag-start, from the actual clicked
  // point on the loaded tileset (raycast, like double-click-to-zoom above) rather than re-derived
  // from controls.target every move — that's what makes it "zoom to that clicked point" instead of
  // always the screen/orbit center. A PivotPointMesh (the exact same white-ring marker class
  // GlobeControls/EnvironmentControls use for their own click-to-pivot indicator, deep-imported for
  // visual consistency — see the ambient .d.ts in src/types) is shown at that point for the duration
  // of the drag.
  //
  // MUST be Pointer Events, not Mouse Events: GlobeControls/EnvironmentControls install their own
  // `pointerdown` listener on this same element and call `preventDefault()` on it unconditionally (see
  // EnvironmentControls.js) — per the Pointer Events spec, that suppresses the browser's compatibility
  // `mousedown`/`mousemove`/`mouseup` events entirely for that interaction, so a mousedown-based handler
  // here would silently never fire (this was the actual "middle-click drag not working" bug — several
  // *other* listeners on the same element don't block each other, only the mouse-event fallback does).
  //
  // The drag only zooms, toward the picked point, and the release moves nothing on screen:
  // - Orbit / Trackball controls (perspective or orthographic) always look at `.target`, so it stays on the view
  //   axis, at the last distance between the camera and the picked point. The next rotation then turns at the
  //   radius of what was zoomed to, and a wheel step is in proportion to it.
  // - Globe / Environment controls keep no pivot between gestures: each rotate start picks the point under the
  //   cursor. Nothing to set there.
  //
  // The picked point stays where it is on screen. The controls do not see to that: in an orthographic view they hold
  // what is under the cursor, which has left the point, and levelling the camera turns it about another one. So after
  // each of their updates the camera slides in its own plane until the point is back (lib/zoomLimits.ts). Not once the
  // whole Earth is in view: GlobeControls then brings the globe back to the middle, and so it should.
  useEffect(() => {
    const dom = gl.domElement;
    let dragging = false;
    let lastY = 0;
    const pivot = new THREE.Vector3();
    const pivotMesh = new PivotPointMesh();
    pivotMesh.scale.setScalar(0.25); // same scale EnvironmentControls uses for its own indicator
    pivotMesh.raycast = () => {}; // never itself pickable
    pivotMesh.visible = false;
    function resolvePivot(e: PointerEvent): THREE.Vector3 {
      const raycaster = new THREE.Raycaster();
      applyPointsPickTolerance(raycaster, camera, dom, lastSphereCenterRef.current ?? camera.position);
      setRayFromCamera(raycaster, pointerNdc(e, dom), camera);
      const hit = pickPoint(raycaster, tilesRef.current?.group ?? null, navSceneRef.current)?.point ?? (flat ? mapPoint(raycaster.ray) : null);
      if (hit) return hit;
      const controls = controlsRef.current;
      if (controls?.target) return controls.target.clone();
      if (controls?.getPivotPoint) { const p = new THREE.Vector3(); controls.getPivotPoint(p); return p; }
      return camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(100));
    }
    // While a middle drag lasts, the controls' zoom point and direction come from the pivot, not from the cursor (which
    // moves up and down during the drag) nor from a fresh raycast (the controls drop their zoom point at every update
    // and whenever a tile loads). Their own methods are put back on release.
    let patched: any = null;
    let saved: { point: any; dir: any } | null = null;
    const place = new THREE.Vector2();                                    // the picked point on screen
    function steerControlsZoom(on: boolean) {
      if (patched && saved) { patched._updateZoomPoint = saved.point; patched._updateZoomDirection = saved.dir; delete patched.update; }
      patched = null; saved = null;
      const c = controlsRef.current;
      if (!on || !c?.isEnvironmentControls) return;
      patched = c;
      saved = { point: c._updateZoomPoint, dir: c._updateZoomDirection };
      c._updateZoomDirection = function (this: any) {
        this.zoomDirection.subVectors(pivot, this.camera.position).normalize();
        this.zoomDirectionSet = true;
      };
      c._updateZoomPoint = function (this: any) {
        this.zoomPoint.copy(pivot);
        this.zoomPointSet = true;
        this._zoomPointWasSet = true;                                     // getPivotPoint() answers the pivot too
        return true;
      };
      const update = c.update;                                            // the class's own
      c.update = function (this: any, dt?: number) {
        update.call(this, dt);
        if (this.isGlobeControls && !this._isNearControls()) screenOf(pivot, this.camera, place);
        else holdOnScreen(pivot, this.camera, place);
      };
    }
    function onPointerDown(e: PointerEvent) {
      if (e.button !== 1) return;
      dragging = true; lastY = e.clientY;
      pivot.copy(resolvePivot(e));
      screenOf(pivot, camera, place);
      // globe/env: the clicked point also becomes the rotate/zoom pivot. (Not for OrbitControls,
      // which re-aims the camera at .target: the view would jump to centre the point.)
      if (!controlsRef.current?.target) setControlsPivot(pivot);
      steerControlsZoom(true);
      pivotMesh.position.copy(pivot);
      pivotMesh.updateMatrixWorld();
      scene.add(pivotMesh);
      pivotMesh.visible = true;
      invalidate();
      e.preventDefault();
    }
    function onPointerMove(e: PointerEvent) {
      if (!dragging) return;
      const dy = e.clientY - lastY;
      lastY = e.clientY;
      // Globe / Environment controls: the drag feeds the controls' own zoom, the wheel's path, aimed at the point
      // picked on button down. GlobeControls then keeps the camera's up on the globe's up as it closes in, tilts
      // toward the Earth's centre and zooms out to the whole globe the way a wheel turn does; moving the camera
      // ourselves along the line to the point left the horizon rolled once the point was far from the screen centre.
      const env = controlsRef.current;
      if (env?.isEnvironmentControls && patched === env) {
        env.zoomDelta += dy * 0.6;                                        // drag down (+dy) zooms in (a positive delta, like a wheel turn away)
        env.zoomPointSet = false; env.zoomDirectionSet = false;           // re-aimed at the pivot by the patch below
        env.needsUpdate = true;
        invalidate();
        return;
      }
      const toCam = camera.position.clone().sub(pivot);
      // Drag DOWN (+dy) dollies in, drag up dollies out ("dragging down should always zoom in").
      const scale = Math.exp(-dy * 0.005);
      const ortho = (camera as any).isOrthographicCamera;
      // never onto the point, nor out of sight of the Earth; each step is a share of what is left, so nothing else stops it
      const size = (ortho ? orthoSpan(camera)! : toCam.length()) * scale;
      if (scale < 1 ? size < CLOSEST : size > 1e8) return;
      const delta = toCam.multiplyScalar(scale - 1);                     // camera displacement
      if (ortho) {
        // an orthographic view zooms by its scale, not its distance: move sideways only, so the point holds its place
        const fwd = camera.getWorldDirection(new THREE.Vector3());
        delta.addScaledVector(fwd, -delta.dot(fwd));
        (camera as THREE.OrthographicCamera).zoom /= scale;
        (camera as THREE.OrthographicCamera).updateProjectionMatrix();
      }
      camera.position.add(delta);
      // OrbitControls: slide the target by the same amount, so the view direction holds and the zoom
      // converges on the CLICKED point rather than the screen centre (its own middle-drag is off, below)
      const controls = controlsRef.current;
      if (controls?.target) controls.target.add(delta);
      if (controls && !('movementSpeed' in controls)) controls.update?.();   // not FlyControls (needs a delta)
      invalidate();
    }
    function onPointerUp(e: PointerEvent) {
      if (e.button !== 1 || !dragging) return;
      dragging = false;
      if (patched?.zoomDelta) patched.update(1 / 60);                     // the last move's zoom, while it is still aimed
      steerControlsZoom(false);
      pivotMesh.visible = false;
      pivotMesh.removeFromParent();
      const c = controlsRef.current;
      if (c?.target) {
        const view = camera.getWorldDirection(new THREE.Vector3());
        c.target.copy(camera.position).addScaledVector(view, Math.max(camera.position.distanceTo(pivot), 1e-3));
        (lastPivotRef.current ??= new THREE.Vector3()).copy(c.target);
        c.update?.();
      }
      invalidate();
    }
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      steerControlsZoom(false);
      pivotMesh.removeFromParent();
      pivotMesh.dispose();
    };
  }, [gl, camera, invalidate, scene, setControlsPivot, flat]);

  return { lastPivotRef, setControlsPivot, stopControlsMotion, animateCameraTo };
}

/**
 * The loaded tileset's content, the same on the globe and on the flat map (`flat`): its plugins' options, point sizes,
 * materials, colours and splats, the datasets of a mosaic (style, markers, which are on screen).
 */
function useTilesContent({ loadArgs, tilesRef, pickScene, flat = false }: {
  loadArgs: LoadArgs;
  tilesRef: React.MutableRefObject<TilesRendererImpl | null>;
  /** The content's group once it is placed. */
  pickScene: THREE.Object3D | null;
  flat?: boolean;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const store = useViewerStore;
  const ktxLoader = useMemo(() => {
    const loader = new KTX2Loader();
    loader.setTranscoderPath(KTX2_TRANSCODER_PATH);
    loader.setWorkerLimit(DECODE_WORKERS);
    loader.detectSupport(gl);
    return loader;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl]);
  const pointAdaptive = useViewerStore((s) => s.pointAdaptive);
  const pointSizing = useViewerStore((s) => s.pointSizing);
  const maxSSE = useViewerStore((s) => s.maxSSE);
  const assetVisible = useViewerStore((s) => s.assetVisible);
  const pointSize = useViewerStore((s) => s.pointSize);
  // Native mosaic leaves (3DTRjs only): an /aggregate URL is ALWAYS requested with &native=1 (the
  // mosaic is the same either way: the extension sits beside each leaf's /stream link), and the
  // NativeLeavesPlugin switches each Potree leaf between its PotreePlugin child and its /stream child
  // in place — so the checkbox never remounts the renderer. See lib/nativeLeaves.ts.
  const [{ native }] = useUrlState();
  const tilesUrl = loadArgs ? withNativeLeaves(loadArgs.url) : undefined;
  // Google Photorealistic 3D Tiles loaded as the DATA (the "Google 3D" pill): its root.json names its children by
  // root-relative paths with a session, and every one of them must also carry the key, which only
  // GoogleCloudAuthPlugin appends (seen 2026-11-13: the root loaded, all 37 first tiles failed, a blank globe).
  const isGoogleData = /tile\.googleapis\.com/.test(tilesUrl ?? '');
  const datasetStyleRef = useRef<DatasetStyle | null>(null);
  // colour by intensity: the ramp's range, per tileset (lib/pointColorBy.ts fits it from the first tiles)
  const colorByState = useMemo(() => createColorByState(), [tilesUrl]);
  useEffect(() => { store.getState().setPointHeightRange(null); }, [tilesUrl]);

  useEffect(() => {
    if (tilesRef.current) tilesRef.current.group.visible = assetVisible;
    invalidate();
  }, [assetVisible, invalidate]);

  const [markers, setMarkers] = useState<DatasetMarker[] | null>(null);
  // Which datasets of a mosaic have tiles on screen right now — the markers hand off to the data only
  // for these (ThreeDatasetMarkers). Sampled every few frames from the renderer's visible set.
  const loadedRef = useRef<LoadedDatasets>({ ids: new Set(), version: 0 });
  const frameCounter = useRef(0);
  useFrame(() => {
    if (!markers || ++frameCounter.current % 10 !== 0) return;
    const ids = new Set<string>();
    tilesRef.current?.visibleTiles.forEach((t: any) => { const id = tileDatasetId(t, threeTileId); if (id) ids.add(id); });
    const cur = loadedRef.current;
    if (ids.size !== cur.ids.size || [...ids].some((i) => !cur.ids.has(i))) { cur.ids = ids; cur.version++; }
  });
  const setDatasetStyle = useCallback((style: DatasetStyle | null) => {
    datasetStyleRef.current = style;
    tilesRef.current?.forEachLoadedModel((sc: THREE.Object3D, tile: any) => styleDatasetModel(sc, tile, style));
    // native Potree leaves: their points live in child renderers, styled per model as they load —
    // a model that arrived while its dataset was hidden must be re-shown too
    const nativePlugin = (tilesRef.current as any)?.getPluginByName?.('NATIVE_LEAVES_PLUGIN');
    nativePlugin?.forEachChildModel((sc: THREE.Object3D, leaf: any) => styleDatasetModel(sc, leaf, style));
    invalidate();
  }, [invalidate]);

  const isSplat = loadArgs?.type === 'splat';
  // The splat plugin is registered for every tileset: it passes any glTF without Gaussian primitives on to the usual
  // loader. It used to be on only for `type=splat` and mosaics, so an Esri splat tileset opened any other way (a
  // ?load= link without &type=splat, a custom URL, a dataset of a mosaic opened on its own) loaded its tiles as plain
  // glTF POINTS: black dots, no splats (CesiumJS reads KHR_gaussian_splatting whatever the type). The scene-level
  // renderer that draws them starts for a splat or mosaic URL, a root tileset that declares the extension, or the
  // first splat tile that arrives (splatsSeen).
  const [splatsSeen, setSplatsSeen] = useState(false);
  const splatsSeenRef = useRef(false);
  useEffect(() => { splatsSeenRef.current = false; setSplatsSeen(false); }, [loadArgs?.url]);
  const withSplats = isSplat || splatsSeen || isAggregateUrl(loadArgs?.url ?? '');
  const isPoints = loadArgs?.type === 'pointcloud';
  const defaultSSE = defaultSseFor(loadArgs?.type, loadArgs?.url);   // see CesiumViewer: 2 px for points
  const errorTarget = loadArgs?.sseOverride ?? maxSSE ?? defaultSSE;
  const autoSSE = loadArgs ? loadArgs.sseOverride ?? defaultSSE : null;
  useEffect(() => { store.getState().setAutoSSE(autoSSE); }, [autoSSE]);

  // Read fresh in onLoadContentModel below (called from 3d-tiles-renderer's own event, not a React
  // effect) — a plain closure over `pointSize` would capture whatever value was current when
  // TilesRendererR3F itself last remounted, not the slider's current value.
  const pointSizeRef = useRef(pointSize);
  pointSizeRef.current = pointSize;
  const pointAdaptiveRef = useRef(pointAdaptive);
  pointAdaptiveRef.current = pointAdaptive;
  const materialMode = useViewerStore((s) => s.materialMode);
  const xrayOpacity = useViewerStore((s) => s.xrayOpacity);
  const pointColorMode = useViewerStore((s) => s.pointColorMode);
  const pointColor = useViewerStore((s) => s.pointColor);
  const pointHeightRange = useViewerStore((s) => s.pointHeightRange);
  const materialOpts = useMemo((): MaterialOpts => ({ mode: materialMode, opacity: xrayOpacity, points: pointColorMode, color: pointColor, range: pointHeightRange, stop: tilesRef.current?.group ?? null, colorBy: colorByState }), [materialMode, xrayOpacity, pointColorMode, pointColor, pointHeightRange, pickScene, colorByState]);
  const materialModeRef = useRef(materialOpts);
  materialModeRef.current = materialOpts;
  /**
   * Point size for one tile. Fixed: `pointSize` px. Adaptive: a world-space size from the tile's
   * geometric error — for a Potree/COPC-derived tile that is its point spacing — so coarse tiles
   * close their gaps and fine tiles stay sharp (what the potree lab's "size from tile GE" does, and
   * Cesium's attenuation approximates). Half the px size acts as the multiplier.
   */
  /**
   * A tile's point spacing. /stream's Potree/COPC tiles say it (geometricError = spacing); a 3D Tiles
   * point cloud's geometric error is whatever its author chose (Iconem's Angkor: many times the
   * spacing, so every point drew as a blob). Estimate it from the tile itself (points over a disc of
   * the geometry's bounding radius) and trust the geometric error only when it agrees.
   */
  const pointSpacing = (o: any, tile: any): number => {
    const g = o.geometry;
    const n = g?.attributes?.position?.count ?? 0;
    if (!n) return tile.geometricError;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const est = g.boundingSphere.radius * Math.sqrt(Math.PI / n);
    const ge = tile.geometricError;
    return est > 0 && ge > 4 * est ? est : ge;
  };
  const applyPointSize = (o: any, tile: any) => {
    const k = mapScaleOf(tile) * (tilesRef.current?.group.userData.scale ?? 1);   // sizes in metres, on the flat map in its own
    if (!o.isPoints || !o.material) return;
    // PotreePlugin, and PointCloudEffectsPlugin in 'octree' mode, size the points per point from
    // their active-nodes texture
    if (tile?.internal?.nativeLeaf || o.material.uniforms?.uActiveNodes?.value) return;
    // The material is PointCloudEffectsPlugin's PointCloudMaterial (swapped in by processTileModel
    // before this runs): shape, min/max size, EDL and the ADD child boxes live there. Tiles outside
    // an implicit octree (explicit tilesets, meshes' points) are sized from their tile in both modes.
    const adaptive = pointAdaptiveRef.current && Number.isFinite(tile?.geometricError) && tile.geometricError > 0;
    if (o.material.isPointCloudMaterial) setViewerPointSize(o.material, adaptive ? pointSpacing(o, tile) * k * pointSizeRef.current * 0.5 : pointSizeRef.current, adaptive);
    else {
      o.material.sizeAttenuation = adaptive;
      o.material.size = adaptive ? pointSpacing(o, tile) * k * pointSizeRef.current * 0.5 : pointSizeRef.current;
      o.material.needsUpdate = true;
    }
  };
  /** Potree-style per-point size: adaptive on, 'octree' sizing (the default). */
  const octreeSizing = () => { const s = store.getState(); return s.pointAdaptive && s.pointSizing === 'octree'; };

  // PointCloudEffectsPlugin options, read from the store at construction (getters), for the parent
  // renderer, every /stream child and every native Potree leaf (PotreePlugin extends the same class).
  const effectsArgs = useMemo(() => ({
    get pointShape() { return store.getState().pointShape; },
    get edlStrength() { const s = store.getState(); return s.edl ? s.edlStrength : 0; },
    get minPointSize() { return Math.min(2, store.getState().pointSize); },
    get maxPointSize() { return THREE.MathUtils.clamp(store.getState().pointSize * 8, 12, 48); },
    // Potree's adaptive size; the px slider scales the spacing, as it does PotreePlugin's (pointScale = px / 2)
    get adaptivePointSize() { return octreeSizing(); },
    get pointScale() { return store.getState().pointSize / 2; },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  const applyEffects = useCallback(() => {
    const tiles = tilesRef.current as any;
    if (!tiles) return;
    const s = store.getState();
    const apply = (p: any) => {
      if (!p) return;
      p.pointShape = s.pointShape;
      p.edlStrength = s.edl ? s.edlStrength : 0;
      p.minPointSize = Math.min(2, s.pointSize);
      p.maxPointSize = THREE.MathUtils.clamp(s.pointSize * 8, 12, 48);
      // PotreePlugin (native leaves) extends the same class and always sizes per point: the size mode is for 3D Tiles
      if (p.name === 'POINT_CLOUD_EFFECTS_PLUGIN') { p.adaptivePointSize = octreeSizing(); p.pointScale = s.pointSize / 2; }
    };
    apply(tiles.getPluginByName?.('POINT_CLOUD_EFFECTS_PLUGIN'));
    tiles.getPluginByName?.('NATIVE_LEAVES_PLUGIN')?.forEachEffects(apply);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidate]);
  const pointShape = useViewerStore((s) => s.pointShape);
  const edl = useViewerStore((s) => s.edl);
  const edlStrength = useViewerStore((s) => s.edlStrength);
  useEffect(() => { applyEffects(); }, [pointShape, edl, edlStrength, pointSize, pointAdaptive, pointSizing, loadArgs, applyEffects]);

  // ONE args object for the plugin's lifetime. <TilesPlugin> re-instantiates its plugin whenever
  // `args` changes (a shallow compare), and an inline literal with a fresh arrow function did that on
  // EVERY Scene render: a terrain, point-size or controls change disposed the Potree child renderers,
  // and the new plugin never re-claims already-parsed leaves ("switching terrain / changing point
  // size / switching controls disables the Potree tileset" with native leaves on).
  const gltfArgs = useMemo(() => ({ dracoLoader, ktxLoader, meshoptDecoder: MeshoptDecoder }), [ktxLoader]);
  const gltfArgsRef = useRef(gltfArgs);
  gltfArgsRef.current = gltfArgs;
  const nativeRef = useRef(native);
  const urlRef = useRef(tilesUrl);
  urlRef.current = tilesUrl;
  nativeRef.current = native;
  const nativeArgs = useMemo(() => ({
    // read at construction: a renderer remount (new URL) picks up the checkbox's current state
    get mode() { return nativeRef.current ? 'native' : 'stream'; },
    pointScale: pointSizeRef.current / 2,
    // a mosaic refines to 4 px, so that many clouds at once stay light; the /world set has one, seen up close: 2 px, as alone
    get errorTarget() { return /[?&]set=world-sampler\b/.test(urlRef.current ?? '') ? 2 : null; },
    // a /stream child renderer gets the same plugin set as the parent's own /stream leaves
    createStreamPlugins: () => [
      new ImplicitTilingPlugin(),
      new (GLTFExtensionsPlugin as any)(gltfArgsRef.current),
      new (PointCloudEffectsPlugin as any)({ ...effectsArgs }),
      new AddRefinePointSizePlugin(),
    ],
    effectOptions: () => ({ ...effectsArgs }),
    // every child renderer (native and /stream) drops the downloads the camera left behind; with ?occlusion= it joins
    // the parent's ID pass (lib/occlusionRefine.ts: one pass for a WebGLRenderer)
    extraPlugins: () => [new StaleLoadAbortPlugin(), ...(OCCLUSION ? [new OcclusionRefinePlugin({ renderer: gl, mode: OCCLUSION.mode, ...OCCLUSION.options })] : [])],
    // on the flat map each child projects its own tiles (lib/mapProjection.ts)
    project: flat ? (frame: THREE.Matrix4, leaf: any) => (leaf.engineData.map ? new MapProjectionPlugin({ frame, lonNear: leaf.engineData.map.lon }) : null) : null,
    // a child's model is treated like one of the parent's own: pickable, styled, sized
    onChildModel: (sc: THREE.Object3D, leaf: any, childTile: any) => {
      buildBoundsTrees(sc);
      setContentRenderOrder(sc);
      styleDatasetModel(sc, leaf, datasetStyleRef.current);
      sc.traverse((o: any) => { applyPointSize(o, childTile); applyMaterialMode(o, materialModeRef.current); });
      if (store.getState().pointColorMode === 'height' && !store.getState().pointHeightRange) fitPointHeightsRef.current();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  // Mosaic dataset roots load only once they span this many pixels (lib/footprintGate.ts)
  // (a picker-hidden dataset is masked too: no loading, its tiles leave the cache)
  const gateArgs = useMemo(() => ({ minPixels: 24, idOf: threeTileId, isHidden: (id: string) => !!datasetStyleRef.current?.hidden.has(id) }), []);
  // the checkbox flips the variant in place (both stay mounted; see lib/nativeLeaves.ts)
  useEffect(() => {
    const plugin = (tilesRef.current as any)?.getPluginByName?.('NATIVE_LEAVES_PLUGIN');
    if (plugin) plugin.mode = native ? 'native' : 'stream';
    invalidate();
  }, [native, invalidate]);
  // The scene-level splat renderer (Gaussian Splat Lite): one for the scene, alive while a splat tileset is loaded.
  // Without it the tiles load and nothing is drawn. `onDirty` asks for a frame, since the canvas renders on demand
  // (a sort finishing in its worker changes the image without any React state changing).
  useEffect(() => {
    if (!withSplats) return;
    // blurAmount 0.3 with no pre-blur is the antialiased look the Spark-based plugin drew with (and the legacy page
    // sets the same); Gaussian Splat Lite's own defaults are the other way round.
    const splats = new GaussianSplatRenderer({ renderer: gl as any, onDirty: () => invalidate(), maxStdDev: Math.sqrt(8), blurAmount: 0.3, preBlurAmount: 0, focalAdjustment: 2 });
    scene.add(splats);
    invalidate();
    return () => { scene.remove(splats); splats.dispose(); invalidate(); };
  }, [withSplats, gl, scene, invalidate]);

  // Point size was only ever (re)applied by the rAF-throttled effect below, which fires on slider drag
  // or on the INITIAL loadArgs change — but tiles for a large point cloud keep streaming in well after
  // that first effect run finds nothing yet to restyle (`tiles.group` is still empty at that instant).
  // Every subsequently-loaded tile then rendered at three.js's PointsMaterial default size until the
  // user nudged the slider by hand. Apply it per newly-loaded tile too, not just on slider changes.
  const onLoadContentModel = useCallback((e: any) => {
    buildBoundsTrees(e.scene);
    setContentRenderOrder(e.scene);
    // first, so that a dataset's tint and the material modes act on the material that is drawn
    e.scene.traverse(unlitBakedTexture);
    styleDatasetModel(e.scene, e.tile, datasetStyleRef.current);
    // a Gaussian splat in a tileset not typed `splat` (a ?load= link, a custom URL): start the splat renderer
    if (!splatsSeenRef.current) e.scene.traverse((o: any) => { if (o.name === 'GaussianSplatTileMesh') { splatsSeenRef.current = true; setSplatsSeen(true); } });
    e.scene.traverse((o: any) => { applyPointSize(o, e.tile); applyMaterialMode(o, materialModeRef.current); });   // any points, whatever the preset's type
    if (store.getState().pointColorMode === 'height' && !store.getState().pointHeightRange) fitPointHeightsRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // rAF-throttled: the point-size slider's onValueChange fires on every drag tick (dozens of times a
  // second), and traversing the WHOLE tiles group to restyle every Points mesh is not free for a large
  // cloud with many loaded tiles — doing that traversal synchronously on every single tick is exactly
  // why dragging this slider specifically felt slow with 3DTRJS open (Cesium's point-size path is a
  // single shared style set, not a per-mesh JS traversal, so it doesn't have this cost). Collapse any
  // number of rapid pointSize changes into at most one traversal per animation frame.
  // Material mode: every loaded model, the native children included, then redraw.
  const lastPointColorMode = useRef(materialOpts.points);
  useEffect(() => {
    const tiles = tilesRef.current;
    if (!tiles) return;
    // picking intensity again fits its range over what is loaded now
    if (materialOpts.points !== lastPointColorMode.current && isColorBy(materialOpts.points)) {
      const pts: THREE.Object3D[] = [];
      tiles.forEachLoadedModel((sc: THREE.Object3D) => sc.traverse((o: any) => { if (o.isPoints) pts.push(o); }));
      fitColorByRange(materialOpts.colorBy, materialOpts.points, pts);
    }
    lastPointColorMode.current = materialOpts.points;
    tiles.forEachLoadedModel((sc: THREE.Object3D) => sc.traverse((o: any) => applyMaterialMode(o, materialOpts)));
    (tiles as any).getPluginByName?.('NATIVE_LEAVES_PLUGIN')?.forEachChildModel((sc: THREE.Object3D) => sc.traverse((o: any) => applyMaterialMode(o, materialOpts)));
    invalidate();
  }, [materialOpts, loadArgs, invalidate]);
  // Colour by height: the range comes from what is loaded, when asked (the sidebar's Fit), when the mode
  // is picked with no range yet, and from the first tiles that arrive if nothing was loaded by then.
  const fitPointHeights = useCallback(() => {
    const tiles = tilesRef.current as any;
    if (!tiles) return false;
    const pts: THREE.Object3D[] = [];
    const add = (sc: THREE.Object3D) => sc.traverse((o: any) => { if (o.isPoints) pts.push(o); });
    tiles.forEachLoadedModel(add);
    tiles.getPluginByName?.('NATIVE_LEAVES_PLUGIN')?.forEachChildModel(add);
    const range = fitHeightRange(pts, tiles.group);
    if (range) store.getState().setPointHeightRange(range);
    return !!range;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fitPointHeightsRef = useRef(fitPointHeights);
  fitPointHeightsRef.current = fitPointHeights;
  useEffect(() => { if (pointColorMode === 'height' && !pointHeightRange) fitPointHeights(); }, [pointColorMode, pointHeightRange, loadArgs, fitPointHeights]);

  const pointSizeRaf = useRef<number | null>(null);
  useEffect(() => {
    if (isSplat) return;
    if (pointSizeRaf.current != null) cancelAnimationFrame(pointSizeRaf.current);
    pointSizeRaf.current = requestAnimationFrame(() => {
      pointSizeRaf.current = null;
      const tiles = tilesRef.current;
      if (!tiles) return;
      tiles.forEachLoadedModel((sc: THREE.Object3D, tile: any) => sc.traverse((o: any) => applyPointSize(o, tile)));
      const nativePlugin = (tiles as any).getPluginByName?.('NATIVE_LEAVES_PLUGIN');
      if (nativePlugin) {
        nativePlugin.pointScale = pointSize / 2;
        nativePlugin.forEachChildModel((sc: THREE.Object3D, _leaf: any, ct: any) => sc.traverse((o: any) => applyPointSize(o, ct)));
      }
      invalidate();
    });
    return () => { if (pointSizeRaf.current != null) cancelAnimationFrame(pointSizeRaf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointSize, pointAdaptive, pointSizing, loadArgs, isSplat, invalidate]);

  /** The splat renderer starts at once for a tileset whose root declares splats (Esri: 3DTILES_content_gltf lists KHR_gaussian_splatting). */
  const onRoot = useCallback(() => {
    const gltfExt = (tilesRef.current as any)?.rootTileset?.extensions?.['3DTILES_content_gltf'];
    if ([...(gltfExt?.extensionsUsed ?? []), ...(gltfExt?.extensionsRequired ?? [])].some((x: string) => /^KHR_gaussian_splatting/.test(x))) { splatsSeenRef.current = true; setSplatsSeen(true); }
  }, []);
  /** Cache and parse queue of the content renderer. */
  const setTiles = (t: any) => {
    (tilesRef as React.MutableRefObject<any>).current = t;
    if (t?.lruCache && (HANDHELD || t.lruCache.maxBytesSize < TILE_CACHE_BYTES)) { t.lruCache.minBytesSize = 0.6 * TILE_CACHE_BYTES; t.lruCache.maxBytesSize = TILE_CACHE_BYTES; }
    if (t?.parseQueue) t.parseQueue.maxJobs = loadArgs?.type === 'mesh' ? 16 : 5;
  };

  return { ktxLoader, tilesUrl, isGoogleData, isSplat, isPoints, errorTarget, markers, setMarkers, loadedRef, setDatasetStyle, onLoadContentModel, onRoot, setTiles, applyEffects, fitPointHeights,
    plugins: { isGoogleData, isSplat, gltfArgs, effectsArgs, gateArgs, nativeArgs } };
}

/** What the loaded tileset's renderer is made of, on the globe and on the flat map alike. */
function ContentPlugins({ url, tilesRef, isGoogleData, isSplat, gltfArgs, effectsArgs, gateArgs, nativeArgs, flat = false }: {
  url: string; tilesRef: React.MutableRefObject<TilesRendererImpl | null>; flat?: boolean;
} & ReturnType<typeof useTilesContent>['plugins']) {
  const debugMode = useViewerStore((s) => s.debugMode);
  const gl = useThree((s) => s.gl);
  // ?occlusion=measure|cap (lib/occlusionFlag.ts): no control in the side panel yet
  const occlusionArgs = useMemo(() => (OCCLUSION ? { renderer: gl, mode: OCCLUSION.mode, onStats: showOcclusionStats, ...OCCLUSION.options } : null), [gl]);
  useEffect(() => hideOcclusionStats, []);
  return (
    <>
      {flat && <TilesPlugin plugin={MapProjectionPlugin as any} />}
      {/* 3D Tiles 1.1 implicit tiling (OCTREE/QUADTREE `.subtree` expansion) — unlike Cesium, 3DTRJS
          has no built-in support for `implicitTiling` root nodes; without this plugin a tileset that
          streams with tiling=implicit (COPC/Potree's default, and any 3D Tiles 1.1 source that ships
          implicit roots) never expands past the root tile. Plug-and-play, no options, and a no-op on
          explicit tilesets (only triggers on nodes that actually carry `implicitTiling`). */}
      <TilesPlugin plugin={ImplicitTilingPlugin as any} />
      {/* a root URL ending in .3tz is read from the archive itself; any other URL is left alone */}
      <TilesPlugin plugin={Tiles3tzPlugin as any} />
      {isGoogleData && <TilesPlugin plugin={GoogleCloudAuthPlugin as any} args={{ apiToken: GOOGLE_MAPS_API_KEY, autoRefreshToken: true } as any} />}
      <TilesPlugin plugin={GLTFExtensionsPlugin as any} args={gltfArgs as any} />
      <TilesPlugin plugin={DracoPntsPlugin as any} />
      {/* point sprites: shape, min/max size, EDL — the same plugin the potree lab and the native
          Potree leaves use, so one sidebar block drives all of them */}
      {!isSplat && <TilesPlugin plugin={PointCloudEffectsPlugin as any} args={effectsArgs as any} />}
      <TilesPlugin plugin={AddRefinePointSizePlugin as any} />
      {/* mosaics: a dataset root loads once it is big enough on screen; downloads the camera left
          behind are dropped (lib/footprintGate.ts, lib/staleLoads.ts). No motion LOD here: the
          data keeps its own level of detail while the camera moves (lib/motionLod.ts is for the
          globe renderers) */}
      <TilesPlugin plugin={FootprintGatePlugin as any} args={gateArgs as any} />
      <TilesPlugin plugin={StaleLoadAbortPlugin as any} />
      <TilesPlugin plugin={NativeLeavesPlugin as any} args={nativeArgs as any} />
      <TilesPlugin plugin={GaussianSplatPlugin as any} />
      {/* last: the nested renderers of the native leaves update before its pass, and its cap is the last word on a tile's error */}
      {occlusionArgs && <TilesPlugin plugin={OcclusionRefinePlugin as any} args={occlusionArgs as any} />}
      {debugMode === 'tiles' && <TilesPlugin plugin={DebugTilesPlugin as any} displayBoxBounds colorMode={7} />}
      {(debugMode === 'cells' || debugMode === 'cells-only') && <MosaicOutlines url={url} tilesRef={tilesRef} cellsOnly={debugMode === 'cells-only'} flat={flat} />}
    </>
  );
}

const Scene = forwardRef<ViewerHandle, { loadArgs: LoadArgs; tooltip: TooltipChannel; start: StartView }>(function Scene({ loadArgs, tooltip, start }, ref) {
  const tilesRef = useRef<TilesRendererImpl | null>(null);
  // Individually-selected (not `const {...} = useThree()`, which subscribes to the ENTIRE R3F root
  // state — including `pointer`/`viewport`, which update on every mouse move) — that pattern was
  // re-rendering this whole component, and everything it computes, dozens of times a second while
  // dragging to orbit, which is very likely most of what read as "3DTRJS is slow".
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const imageAdjusting = useViewerStore((s) => !isIdentityAdjust(s.imageAdjust));
  const invalidate = useThree((s) => s.invalidate);
  const store = useViewerStore;
  const sceneHandleRef = useRef<ProjectionHandle | null>(null);       // the devtools hook's way to the handle
  const [pendingFlyTo, setPendingFlyTo] = useState<{ lon: number; lat: number; height: number } | null>(null);
  const [pendingPose, setPendingPose] = useState<CameraPose | null>(null);
  const controlsRef = useRef<any>(null);
  const [pickScene, setPickScene] = useState<THREE.Object3D | null>(null);
  const content = useTilesContent({ loadArgs, tilesRef, pickScene });
  const { ktxLoader, tilesUrl, isPoints, errorTarget, markers, setMarkers, loadedRef, setDatasetStyle, onLoadContentModel, applyEffects, fitPointHeights } = content;
  // Cached local "up" (ellipsoid surface normal) at the loaded tileset's own location — set once in
  // frameToTileset, read by applyZOffsetInternal. null for non-georeferenced content (flat world-Y is
  // already correct "up" there — it's only wrong for content sitting elsewhere on the globe's surface).
  const upDirRef = useRef<THREE.Vector3 | null>(null);
  // Base position `applyZOffsetInternal` nudges away from — (0,0,0) normally, or the ENU anchor
  // `frameToTileset` places a non-georeferenced tileset at (see below) when one has been applied.
  const localAnchorRef = useRef<THREE.Vector3>(new THREE.Vector3());
  // Last-framed tileset bounding-sphere center — re-applied as the pivot/target whenever `controlMode`
  // switches to a control scheme that wasn't mounted at load time (e.g. loading in 'globe' mode, then
  // switching to 'orbit' afterward). Without this, a freshly-mounted OrbitControls initializes its own
  // `.target` at the default (0,0,0) — for georeferenced (ECEF-scale) content that's ~Earth's center,
  // not the tileset ("orbit pivot/target should be the tileset origin, not earth center").
  const lastSphereCenterRef = useRef<THREE.Vector3 | null>(null);
  const lastSphereRadiusRef = useRef(0);
  const framedAtRef = useRef(0);                              // performance.now() of the last frameToTileset
  // Whether THIS load needed the synthetic ENU anchor below (null = not yet determined). Decided ONCE,
  // on the fresh-load call, from the tileset's true native bounding sphere (still near local origin at
  // that point) — and then REUSED as-is on every later re-frame (e.g. "Auto-zoom to tileset"). Re-testing
  // `sphere.center.length()` on a later call is unsound: by then `tiles.group`'s transform already IS the
  // anchor we applied, so the (now world-space) sphere sits near the real ellipsoid surface regardless of
  // whether this content is genuinely georeferenced or was only synthetically anchored here — indistinguishable
  // from the "real georeferenced" case, so a later call would wrongly take the `else` branch below and
  // reset `tiles.group.quaternion` to identity, wiping the east/north/up basis while leaving position at
  // the anchor point. That is the exact mechanism behind "up is wrong after clicking Auto-zoom" even with
  // zero free navigation in between — reproduces in every controls mode because it happens before any
  // controls code ever runs.
  const needsEnuAnchorRef = useRef<boolean | null>(null);

  // Z-offset used to be a flat `group.position.y = v` — correct only for local/non-georeferenced
  // content near the world origin. For real georeferenced content sitting somewhere else on the
  // ellipsoid, world +Y isn't "up" at that point (it's only ever "up" relative to Earth's own center),
  // so a flat Y-set nudged the content sideways/diagonally instead of vertically — reported as "Z
  // offset applied in the same weird CRS rather than ENU". Move along the cached local-up direction
  // instead when one is available.
  const applyZOffsetInternal = useCallback((tiles: TilesRendererImpl, v: number) => {
    const anchor = localAnchorRef.current;
    if (upDirRef.current) tiles.group.position.copy(anchor).addScaledVector(upDirRef.current, v);
    else tiles.group.position.set(anchor.x, anchor.y + v, anchor.z);
  }, []);

  const terrainBehind = useViewerStore((s) => s.terrainBehind);
  const gizmoOn = useViewerStore((s) => s.cropGizmoOn || s.tilesetGizmoOn);
  const ortho = useViewerStore((s) => s.ortho);
  const debugMode = useViewerStore((s) => s.debugMode);
  const fov = useViewerStore((s) => s.fov);
  const basemap = useViewerStore((s) => s.basemap);
  const terrainMode = useViewerStore((s) => s.terrainMode);
  const terrain = resolveTerrainMode(terrainMode, '3dtrjs');
  const globeVisible = useViewerStore((s) => s.globeVisible);
  // Whether the WGS84-radius wireframe globe is meaningful to show at all — see frameToTileset below.
  const [showGlobe, setShowGlobe] = useState(true);
  useEffect(() => { if (!loadArgs) setShowGlobe(true); }, [loadArgs]);
  // The controls' closest approach to the pivot, from the framed content's size: 1 m on a globe or a building, a
  // few mm on a scan smaller than a metre (the Stanford dragon, 0.12 m, framed 0.37 m away, was pushed to 1 m).
  const [minDist, setMinDist] = useState(1);
  // EnvironmentControls keeps a sphere of `cameraRadius` (5 m by default) around the camera clear of the scene,
  // terrain included: framed 0.37 m from the dragon, the camera was pushed 7.9 m away once the terrain under it had
  // loaded, and the dragon left the view. A quarter of the framed radius, 5 m at most.
  const [camRadius, setCamRadius] = useState(5);
  // The controls also lift the camera above whatever is under it (`adjustHeight`), terrain included, by raycasting
  // down from above: a coarse terrain tile that for a moment stands 2.6 m above the camera framed on the dragon
  // pushed it off the scene for good. Off for a scene under 20 m across, where a terrain tile's error is of the
  // scene's own size; on for everything else, where it keeps the camera out of the ground.
  const [adjustHeight, setAdjustHeight] = useState(true);
  useEffect(() => { setPickScene(null); }, [tilesUrl]);

  // GlobeControls/EnvironmentControls default to raycasting the WHOLE R3F scene (3d-tiles-renderer's
  // own ControlsBaseComponent falls back to useThree's default scene when no `scene` prop is given) to
  // find the point under the cursor to orbit/pivot around — which sweeps up our OWN UI furniture too:
  // the crop/tileset TransformControls gizmo handles, the bottom-right GizmoHelper compass, lights.
  // That's very likely the "Cannot read properties of null (reading 'layers')" crash reported with
  // these controls — none of that furniture is meant to be pickable, and TransformControls in
  // particular churns internal helper objects during a drag. Scope the raycast to just the loaded
  // content group once it's actually mounted (set from onLoadRootTileset below, so it's never a stale
  // ref read at render time) instead of the whole scene. (`pickScene`, above.)
  // What the globe/env controls raycast to find the point under the cursor: the content AND the
  // globe/terrain renderers (one group around both, below). With the content group alone, a drag
  // that started on the terrain found nothing: EnvironmentControls then fell back to its default
  // plane (world Y = 0, through the Earth's centre) and did nothing useful ("only middle-drag works").
  const [navScene, setNavScene] = useState<THREE.Object3D | null>(null);
  const navSceneRef = useRef<THREE.Object3D | null>(null);
  navSceneRef.current = navScene;
  const { lastPivotRef, setControlsPivot, stopControlsMotion, animateCameraTo } = useSceneNavigation({ tilesRef, controlsRef, navSceneRef, lastSphereCenterRef });

  // The controls scheme on screen (controlSchemes.tsx). The vertical is the ellipsoid normal on the globe, world +Y for a
  // local tileset.
  const pivotProbe = useMemo(() => new THREE.Vector3(), []);
  const cartoProbe = useMemo(() => ({ lat: 0, lon: 0, height: 0 }), []);
  const schemes = useControlSchemes({ controlsRef, lastPivotRef, space: {
    far: 'globe',
    offNadir: THREE.MathUtils.degToRad(2),
    verticalAt: (p, out) => (p.length() > 6378137 * 0.5 ? WGS84_ELLIPSOID.getPositionToNormal(p, out) : out.set(0, 1, 0)),
    heightAboveGround: () => {
      if (camera.position.length() <= 6378137 * 0.5) return null;
      WGS84_ELLIPSOID.getPositionToCartographic(camera.position, cartoProbe);
      const ground = terrain === 'wgs84' ? 0 : (terrariumTiles as any)?.getPluginByName?.('TERRARIUM_MESH_PLUGIN')?.sampleCartographicElevation(cartoProbe.lat, cartoProbe.lon);
      return cartoProbe.height - (ground ?? 0);
    },
    lookedAt: () => {
      const raycaster = new THREE.Raycaster();
      setRayFromCamera(raycaster, new THREE.Vector2(0, 0), camera);
      return pickPoint(raycaster, tilesRef.current?.group ?? null, navSceneRef.current)?.point ?? null;
    },
  } });
  const { scheme: controlMode, autoSwitch } = schemes;

  // The controls pick with the viewer's rule (lib/picking): no hidden objects, wireframes, transparent
  // materials or back faces, and the data before the terrain. Re-run whenever a control scheme
  // (re)mounts; the install is idempotent per instance.
  useEffect(() => {
    installFilteredRaycast(controlsRef.current, () => tilesRef.current?.group ?? null, () => navSceneRef.current);
    installRelativeZoomLimits(controlsRef.current);
  }, [controlMode, navScene, pickScene]);

  // Terrain first, then the data on a cleared depth buffer (store.terrainBehind).
  const clearDepthHook = useMemo(makeClearDepthHook, []);
  useEffect(() => () => { clearDepthHook.geometry.dispose(); (clearDepthHook.material as THREE.Material).dispose(); }, [clearDepthHook]);
  useEffect(() => { invalidate(); }, [terrainBehind, invalidate]);

  useEffect(() => {
    if ('fov' in camera) (camera as THREE.PerspectiveCamera).fov = fov;
    (camera as THREE.PerspectiveCamera).updateProjectionMatrix?.();
    invalidate();
  }, [fov, camera, invalidate]);

  // Nothing flies the camera to the loaded content otherwise — the Canvas camera starts at a fixed
  // deep-space default (see the `camera` prop below) and stays there, so any tileset not centered
  // exactly under that default view direction never appears (reported as "3DTRJS shows nothing").
  // Frame the camera on the root tile's bounding sphere as soon as it's known, and sync whichever
  // controls are active (orbit target, or globe/environment controls' internal state) to match.
  const frameToTileset = useCallback((tiles: TilesRendererImpl | null, isFreshLoad = false) => {
    if (!tiles) return;
    const sphere = new THREE.Sphere();
    if (!(tiles as any).getBoundingSphere(sphere)) return;
    tiles.group.updateWorldMatrix(true, false);
    sphere.applyMatrix4(tiles.group.matrixWorld);

    // A tileset with no real geographic placement loads with its own local origin near (0,0,0) — bake
    // the user's Local Frame lon/lat/alt in as an ENU anchor so the globe/basemap machinery below (which
    // all key off "is the bounding sphere far from world origin") treats it the same as real
    // georeferenced content instead of hiding the globe for it entirely ("3DTRJS should also display the
    // globe for local tilesets, at the user-defined lon/lat/alt"). Skip this for content that's ALREADY
    // georeferenced (its own tileset.json root transform already placed it on the real ellipsoid) —
    // re-anchoring that would visibly relocate already-correct content.
    const ellipsoidForAnchor = (tiles as any).ellipsoid;
    // "Centre near the origin" alone does not mean local content: a worldwide /aggregate mosaic is
    // bounded by an Earth-centred sphere (centre 0,0,0, radius ~6 400 km). A planet-sized sphere is
    // global data, and anchoring it to the local frame would fling every dataset off the globe.
    const planetScale = (sp: THREE.Sphere) => sp.center.length() <= 6378137 * 0.5 && sp.radius > 6378137 * 0.5;
    // Decide (and cache) this ONLY on the fresh-load call — see needsEnuAnchorRef's own comment for why
    // re-deriving it from `sphere.center.length()` on a later re-frame call is unsound.
    if (isFreshLoad) needsEnuAnchorRef.current = sphere.center.length() <= 6378137 * 0.5 && !planetScale(sphere) && !!ellipsoidForAnchor;
    // A local scene lands at the frame's altitude whatever the terrain there is, inside or under it as often as
    // not (an LCC2 showroom, a Nexus statue): a fresh load of one turns the ground snap on, which measures the
    // scene's own ground against the terrain and keeps it there as the terrain refines; a georeferenced load
    // turns it back off, since its heights are its own. Only while the user has not touched the toggle: once
    // they have, their choice holds across loads ("auto Z reactivates by itself even when I disabled it").
    if (isFreshLoad && store.getState().zOffsetAutoByUser == null && store.getState().zOffsetAuto !== !!needsEnuAnchorRef.current) store.getState().setZOffsetAuto(!!needsEnuAnchorRef.current);
    if (needsEnuAnchorRef.current && ellipsoidForAnchor) {
      const { lon, lat, alt } = store.getState().localFrame;
      const anchor = new THREE.Vector3();
      ellipsoidForAnchor.getCartographicToPosition(THREE.MathUtils.degToRad(lat), THREE.MathUtils.degToRad(lon), alt, anchor);
      const up = ellipsoidForAnchor.getPositionToNormal(anchor, new THREE.Vector3());
      // True east and north, as the server's placement (&lon=&lat=) and the Cesium renderer use: a local scene then
      // faces the same way in all three. (An axis picked off the scene's Y, as before, left it turned by an angle
      // that depends on where it is: 46 degrees at the default frame.)
      const { east, north } = enuAxes(THREE.MathUtils.degToRad(lat), THREE.MathUtils.degToRad(lon));
      // A tileset's OWN local frame is Z-up, not Y-up — glTF content (Y-up per spec) already went
      // through the standard Y-up→Z-up conversion one level below `tiles.group` when it was loaded as
      // a tile, and every already-working root `transform` in this codebase confirms it: geo.js's
      // enuMatrix (used for every real COPC/Potree georef) is column-major [East, North, Up, origin] —
      // local X→east, Y→north, Z→UP. The previous version of this fix put `up` in the Y column, which
      // is off by a 90° tip (verified live: the Potree "Lion 2.0" preset landed with its head on the
      // ground instead of pointing up) — `up` belongs in the THIRD column, matching enuMatrix exactly.
      localAnchorRef.current.copy(anchor);
      tiles.group.position.copy(anchor);
      tiles.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, north, up));
      tiles.group.updateWorldMatrix(true, false);
      (tiles as any).getBoundingSphere(sphere);
      sphere.applyMatrix4(tiles.group.matrixWorld);
    } else {
      localAnchorRef.current.set(0, 0, 0);
      tiles.group.quaternion.identity();
    }

    // Cache the local "up" direction (the ellipsoid surface normal at the tileset's OWN, pre-offset
    // location) for applyZOffsetInternal below — must come from THIS bounding sphere, before the group
    // moves; a flat world-Y offset (the previous behavior) only means "up" for content sitting near the
    // world origin — for real georeferenced content sitting somewhere else on the globe's surface, "up"
    // there is the ellipsoid's surface normal at that point, not the world +Y axis.
    upDirRef.current = sphere.center.length() > 6378137 * 0.5 && (tiles as any).ellipsoid
      ? (tiles as any).ellipsoid.getPositionToNormal(sphere.center, new THREE.Vector3())
      : null;
    // Z offset composes onto the tileset's own transform, so a freshly-loaded tileset needs it applied
    // before we frame the camera on it — previously it only took effect the next time the user actually
    // edited the Z-offset field on an already-loaded tileset. Re-derive the sphere afterward so framing
    // below reflects the actual (offset-applied) final position, not the pre-offset one.
    const zOffset = store.getState().localFrame.zOffset;
    if (zOffset) {
      applyZOffsetInternal(tiles, zOffset);
      tiles.group.updateWorldMatrix(true, false);
      (tiles as any).getBoundingSphere(sphere);
      sphere.applyMatrix4(tiles.group.matrixWorld);
    }
    // A tileset with no real geographic placement loads with its own local origin near (0,0,0) — its
    // group transform is never moved onto the WGS84 ellipsoid (that's what 3d-tiles-renderer's
    // ReorientationPlugin is for, and we intentionally don't register it: it would also recenter — and
    // thus visually relocate — the many already-correctly-georeferenced presets this app tests against).
    // Showing the real-scale Earth sphere next to such local-only content is what read as "the globe
    // misplaced vs. the tileset": the tiny content sits deep inside a 6,378 km sphere it has no real
    // relationship to, invisible once the camera below auto-frames tightly on the small local content.
    // Only draw the globe when the bounding sphere is actually far enough from the origin to plausibly
    // BE a point on Earth's surface — the same heuristic ReorientationPlugin itself uses internally.
    const global = planetScale(sphere);
    const geoReferenced = sphere.center.length() > 6378137 * 0.5 || global;
    setShowGlobe(geoReferenced);
    const fovRad = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov ?? fov);
    // a whole-planet root's sphere is bigger than the Earth (every dataset around the globe): frame
    // the Earth itself, not that sphere, or the globe is a marble
    const dist = global ? 2.6 * 6378137 : (sphere.radius / Math.sin(fovRad / 2)) * 1.5;
    // EnvironmentControls assumes world +Y is "up", which is only true for local/non-georeferenced
    // content — real Earth-surface content needs the actual ellipsoid normal at that point instead, or
    // orbiting tilts the camera against the true horizon ("env mode has the wrong up" without this).
    // GlobeControls already derives this itself; setting it here too is harmless (same value either way).
    // (no single surface normal for a whole-planet sphere — it is framed from wherever the camera is)
    const ellipsoid = geoReferenced && !global ? (tiles as any).ellipsoid : null;
    const surfaceUp = ellipsoid ? ellipsoid.getPositionToNormal(sphere.center, new THREE.Vector3()) : null;
    let dir: THREE.Vector3;
    if (surfaceUp) {
      // For georeferenced content, `camera.position - sphere.center` trends toward the SAME direction
      // as the surface normal itself for any far-off camera default (the world-origin term dominates) —
      // i.e. the naive approach direction is nearly always straight down from directly overhead. That's
      // fine for the DISTANCE, but camera.up gets set to that same surface normal a few lines down, and
      // lookAt() degenerates (cross(up, forward) ≈ 0) when the approach direction is parallel to up —
      // producing a garbage view matrix, which is exactly "auto-zoom often can't see the tileset" from a
      // top-down start. Approach from a fixed 35° pitch above the local horizon instead — a normal
      // "3/4 aerial" angle that's never parallel to up, so lookAt() always has a well-defined orientation.
      const helper = Math.abs(surfaceUp.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const east = new THREE.Vector3().crossVectors(helper, surfaceUp).normalize();
      const north = new THREE.Vector3().crossVectors(surfaceUp, east).normalize();
      const pitch = THREE.MathUtils.degToRad(35);
      // camera SOUTH of the target, so the view faces north and, with camera.up = surface normal,
      // north is up on screen (it used to sit north of it, looking south: "globe is not north up")
      dir = surfaceUp.clone().multiplyScalar(Math.sin(pitch)).addScaledVector(north, -Math.cos(pitch)).normalize();
    } else if (global) {
      // a whole-planet root (an aggregate mosaic): from above AlUla, north up
      dir = WGS84_ELLIPSOID.getPositionToNormal(WGS84_ELLIPSOID.getCartographicToPosition(ALULA.lat, ALULA.lon, 0, new THREE.Vector3()), new THREE.Vector3());
      camera.up.copy(northAt(ALULA.lat, ALULA.lon));
    } else {
      dir = camera.position.clone().sub(sphere.center);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      dir.normalize();
    }
    camera.position.copy(sphere.center).addScaledVector(dir, dist);
    camera.near = Math.max(dist * 0.01, 0.1);
    // The far plane must also reach back to the globe sphere (always centered at world origin) when
    // it's shown — basing it purely on the local content's own size (as below) clipped the globe out
    // of view entirely for real georeferenced content sitting millions of meters from world origin.
    camera.far = geoReferenced
      ? Math.max(dist + sphere.radius * 4, camera.position.length() + 6378137 * 1.5)
      : dist + sphere.radius * 4;
    if (surfaceUp) camera.up.copy(surfaceUp);
    camera.lookAt(sphere.center);
    // (the whole Earth: at its limb, which is nearer than its centre)
    setOrthoScale(camera, global ? Math.sqrt(dist * dist - 6378137 * 6378137) : dist, store.getState().fov);
    (camera as THREE.PerspectiveCamera).updateProjectionMatrix?.();
    // EnvironmentControls.getUpDirection() (unlike GlobeControls, which overrides it with real
    // per-point ellipsoid math) just returns `this.up`, which defaults to world +Y — wrong for
    // georeferenced content sitting elsewhere on the globe's surface ("env controls should have ENU as
    // up vector"). GlobeControls ignores this.up entirely (its own override takes over), so setting it
    // unconditionally here is harmless for that mode.
    if (surfaceUp && controlsRef.current?.up) controlsRef.current.up.copy(surfaceUp);
    lastSphereCenterRef.current = sphere.center.clone();
    lastSphereRadiusRef.current = sphere.radius;
    framedAtRef.current = performance.now();
    setMinDist(global ? 1 : THREE.MathUtils.clamp(sphere.radius / 20, 0.005, 1));
    setCamRadius(global ? 5 : THREE.MathUtils.clamp(sphere.radius / 4, 0.01, 5));
    setAdjustHeight(global || sphere.radius > 20);
    // resetZoomState=true: this just hard-teleported the camera (a fresh load, or "Auto-zoom to
    // tileset" after the user free-navigated far away) — see setControlsPivot's comment for why any
    // stale zoom/drag state from before the jump must not survive into the controls' next tick.
    setControlsPivot(sphere.center, true);
    setPickScene(tiles.group);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, invalidate, setControlsPivot]);

  // Re-sync the pivot/target and up-vector whenever a DIFFERENT control scheme mounts (e.g. loading a
  // tileset in the default 'globe' mode, then switching to 'orbit' afterward) — a freshly-mounted
  // OrbitControls/EnvironmentControls otherwise starts at its own default (0,0,0 target, world +Y up),
  // which frameToTileset above never gets a chance to correct since it only runs once at load time.
  // The pivot is the point last looked at (lastPivotRef), and "up" is the ellipsoid normal THERE: the
  // normal at the tileset's centre is degrees off once the camera has moved a few hundred km, which
  // read as "orbit/env up is not north-aligned when far away".
  const resyncControls = useCallback(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const pivot = lastPivotRef.current ?? lastSphereCenterRef.current;
    if (!pivot) return;
    const up = pivot.length() > 6378137 * 0.5 ? WGS84_ELLIPSOID.getPositionToNormal(pivot, new THREE.Vector3()) : new THREE.Vector3(0, 1, 0);
    camera.up.copy(up);
    if (controls.up) controls.up.copy(up);
    // OrbitControls turned camera.up into a quaternion once, at construction: refresh it
    if (controls._quat && controls._quatInverse) {
      controls._quat.setFromUnitVectors(up, new THREE.Vector3(0, 1, 0));
      controls._quatInverse.copy(controls._quat).invert();
    }
    setControlsPivot(pivot, true);
    invalidate();
  }, [setControlsPivot, invalidate, camera]);
  useEffect(() => { resyncControls(); }, [controlMode, resyncControls]);

  // The view of the flat map the user comes from: taken on the first frame with the camera and the controls in place,
  // before the controls' own update (-1).
  const startRef = useRef(start);
  const startUrl = start?.url;
  useFrame(({ camera: cam }) => {
    const s = startRef.current;
    if (!s || cam !== camera || !controlsRef.current || !!(cam as any).isOrthographicCamera !== ortho) return;
    startRef.current = null;
    lastPivotRef.current = applyOnGlobe(s.view, cam);
    resyncControls();
  }, -2);

  // Nothing loaded yet: the Earth seen from above AlUla, north up (see ALULA).
  useEffect(() => {
    if (loadArgs || start) return;
    const E = WGS84_ELLIPSOID;
    camera.position.copy(E.getCartographicToPosition(ALULA.lat, ALULA.lon, 1.4e7, new THREE.Vector3()));
    camera.up.copy(northAt(ALULA.lat, ALULA.lon));
    camera.lookAt(0, 0, 0);
    setOrthoScale(camera, camera.position.length(), store.getState().fov);
    (camera as THREE.PerspectiveCamera).updateProjectionMatrix?.();
    setControlsPivot(E.getCartographicToPosition(ALULA.lat, ALULA.lon, 0, new THREE.Vector3()), true);
    invalidate();
  }, [loadArgs, start, camera, setControlsPivot, invalidate]);

  // Per frame: remember the current pivot, and keep the clip planes sane for orbit/env. GlobeControls
  // sets near/far itself (adjustCamera, from the horizon); OrbitControls and EnvironmentControls never
  // touch them, so they stayed at whatever frameToTileset chose for the first framing distance: zoom
  // from a city overview to a facade and the near plane (1 % of that first distance) eats the facade.
  useFrame(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    // GlobeControls.adjustCamera() floors the near plane at 1 m (lerp(1, 1000) by altitude, for the globe), which
    // clips away a scene smaller than a metre: the Stanford dragon (0.12 m), framed 0.37 m from the camera, was
    // entirely inside the near plane and "nxs showed nothing". Wrapped once per controls: close to the content
    // the near plane follows the distance (the depth buffer is logarithmic, so a near:far of 1e9 costs nothing).
    if (controls.isGlobeControls && !controls.__nearWrapped) {
      controls.__nearWrapped = true;
      const orig = controls.adjustCamera.bind(controls);
      controls.adjustCamera = (cam: any) => {
        orig(cam);
        const c = lastSphereCenterRef.current;
        if (!cam.isPerspectiveCamera) return;
        const d = Math.min(c ? cam.position.distanceTo(c) : Infinity, cam.position.distanceTo(controls.pivotPoint), cam.position.distanceTo(controls.zoomPoint));
        if (d < 100 && cam.near > d * 0.01) { cam.near = Math.max(d * 0.01, CLOSEST / 10); cam.updateProjectionMatrix(); }
      };
    }
    // Safety net for "the controls froze until I switched them": drei's TransformControls disables
    // the default controls for the length of a gizmo drag and re-enables them on release; a gizmo
    // unmounted (or remounted) mid-drag never re-enables them. No gizmo shown = controls enabled.
    if (!gizmoOn && controls.enabled === false) { controls.enabled = true; invalidate(); }
    // (a just-mounted OrbitControls still has its default target at the origin, until the effect above
    // gives it the pivot: a frame in between must not overwrite that pivot with the Earth's centre)
    if (controls.target) { if (controls.target.lengthSq() > 0) (lastPivotRef.current ??= new THREE.Vector3()).copy(controls.target); }
    else if (controls.getPivotPoint && controls.getPivotPoint(pivotProbe)) (lastPivotRef.current ??= new THREE.Vector3()).copy(pivotProbe);


    // The camera's roll is the controls' own business: GlobeControls keeps the camera up on the local
    // vertical when near the surface and nudges it toward north only from far away (its
    // _alignCameraUp / _alignCameraUpToNorth); nothing here fights that.
    const geoCam = camera.position.length() > 6378137 * 0.5;
    autoSwitch();
    if (!(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return;
    const pivot = lastPivotRef.current ?? lastSphereCenterRef.current;
    // EnvironmentControls takes its "up" from `this.up`, set once; a camera that travelled far from
    // where it was set has a stale up, and a drag whose ray is near-parallel to that up is refused
    // (DRAG_PLANE_THRESHOLD): the "controls froze" of env mode. Keep it the ellipsoid normal here.
    if (controls.isEnvironmentControls && !controls.isGlobeControls && controls.up && geoCam) {
      WGS84_ELLIPSOID.getPositionToNormal(camera.position, pivotProbe);
      if (controls.up.dot(pivotProbe) < 0.99999) { controls.up.copy(pivotProbe); camera.up.copy(pivotProbe); }
    }
    if (controlMode === 'globe') return;
    // Fly: metres per second scaled to the height above the ground (a city in a few seconds from
    // 2 km up, a facade at walking pace); roll stays slow.
    if (controlMode === 'fly' && 'movementSpeed' in controls) {
      let alt = 100;
      if (geoCam) { WGS84_ELLIPSOID.getPositionToCartographic(camera.position, cartoProbe); alt = Math.max(cartoProbe.height, 2); }
      else if (lastSphereCenterRef.current) alt = Math.max(camera.position.distanceTo(lastSphereCenterRef.current), 2);
      controls.movementSpeed = alt * 0.5;
    }
    if (!pivot) return;
    const d = camera.position.distanceTo(pivot);
    const geo = pivot.length() > 6378137 * 0.5;
    // EnvironmentControls' fallback plane (a drag or zoom that hits no geometry) is world Y = 0 by
    // default, i.e. through the Earth's centre: make it the local horizontal plane at the pivot.
    if (controls.fallbackPlane && controls.isEnvironmentControls && !controls.isGlobeControls) {
      const up = geo ? WGS84_ELLIPSOID.getPositionToNormal(pivot, pivotProbe) : pivotProbe.set(0, 1, 0);
      controls.fallbackPlane.setFromNormalAndCoplanarPoint(up, pivot);
    }
    // The pivot can sit kilometres away (an orbit target left behind, the horizon under a globe
    // drag) while the camera is a few metres above a facade: the near plane also follows the
    // camera's own height above the ellipsoid, or the content beneath it is clipped away
    // ("the tileset disappears in orbit", "terrain disappears").
    let base = d;
    if (geo) { WGS84_ELLIPSOID.getPositionToCartographic(camera.position, cartoProbe); base = Math.min(d, Math.max(cartoProbe.height, 1)); }
    // logarithmicDepthBuffer is on (see <Canvas>), so a near:far ratio of 1e9 costs no precision
    const near = THREE.MathUtils.clamp(base * 2e-4, Math.max(Math.min(0.02, d * 0.01), CLOSEST / 10), 1000);
    const far = geo ? camera.position.length() + 6378137 * 2.5 : Math.max(d * 200, 1e4);
    if (Math.abs(camera.near - near) > near * 0.05 || Math.abs(camera.far - far) > far * 0.05) {
      camera.near = near;
      camera.far = far;
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    }
  });

  // The same for an orthographic camera (GlobeControls sets its own): before the tiles update (priority 0), which
  // cull with these planes. See lib/orthoClip.ts.
  const contentSphere = useMemo(() => new THREE.Sphere(), []);
  useFrame(({ camera: cam }) => {
    if (controlMode === 'globe' || !(cam as THREE.OrthographicCamera).isOrthographicCamera) return;
    const c = lastSphereCenterRef.current;
    if (c) contentSphere.set(c, lastSphereRadiusRef.current);
    fitOrthoClip(cam as THREE.OrthographicCamera, { earth: cam.position.length() > 6378137 * 0.5 }, c ? contentSphere : null, controlsRef.current?.target ?? null);
  }, -0.5);
  useEffect(() => drawOrthoFromNear(scene, () => ({ earth: camera.position.length() > 6378137 * 0.5 })), [scene, camera]);

  // Canvas runs frameloop="demand" (see below) — controls/TilesRenderer/CameraTransition all invalidate()
  // themselves on their own 'change'/'needs-update' events, but a bare controls/plugin remount (switching
  // globe/orbit/env, toggling debug tiles, changing basemap or LOD target) has nothing queued yet, so it'd
  // otherwise sit frozen until the next interaction.
  useEffect(() => { invalidate(); }, [controlMode, debugMode, basemap, terrainMode, errorTarget, invalidate]);

  /**
   * Snap the loaded scene to the ground (the "Snap to ground" button, and the auto mode's re-snaps): ONE Z offset for
   * everything the data renderer holds (a tileset, or the datasets of a scene loaded together as one mosaic).
   * 1. Preferred, once content is drawn: the method of the Blender add-on's Match Height to Terrain, on what is on
   *    screen. A grid over the footprint; at each node a ray down from above and a ray up from below, against the data
   *    and against the terrain. Where top and bottom agree in both, the node is open ground (a square, a street); under
   *    a roof, a canopy or over a basement they do not, and the node is left out. The offset is the median of
   *    terrain − data over the open nodes (lib/snapToGround.ts).
   * 2. The dataset's own top geometry binned on an 8 × 8 grid, by the same rule (each bin's low and high points;
   *    lib/datasetGround.ts, shared with the server's &snap=): before anything is drawn, or with too little open ground
   *    on screen. The samples are read once per tileset URL; a re-snap only re-reads the terrain.
   * 3. The rendered tops against the terrain (80th percentile), then the terrain at the anchor of a local scene.
   */
  // Set when the last snap measured open ground on screen (1.): the auto mode stops re-measuring as data arrives.
  const snapOnScreenRef = useRef(false);
  const groundSamplesCache = useRef(new Map<string, Promise<GroundSample[] | null>>());
  // A local tileset is measured where it is anchored (frameToTileset's ENU basis at the Local Frame, without
  // the Z offset): the samples are then absolute like a georeferenced tileset's, and the cache is per anchor.
  const groundSamplesFor = useCallback((url: string, frame: number[] | null) => {
    const key = frame ? `${url}|${frame.map((v) => v.toFixed(2)).join(',')}` : url;
    let p = groundSamplesCache.current.get(key);
    if (!p) { p = datasetGroundSamples(url, { frame }).catch(() => null); groundSamplesCache.current.set(key, p); }
    return p;
  }, []);
  const snapToGroundInternal = useCallback(async (): Promise<string> => {
    const tiles = tilesRef.current;
    if (!tiles) return 'Load a tileset first.';
    const E = WGS84_ELLIPSOID;
    const mode = resolveTerrainMode(store.getState().terrainMode, '3dtrjs');
    const rasterId = snapRasterFor(mode);
    const raster = rasterId != null;
    // the dataset's ground bins land this far above the terrain (store.zOffsetClearance)
    const clearance = store.getState().zOffsetClearance || 0;
    const clearanceNote = clearance ? `, +${clearance} m clearance` : '';
    const terrarium = raster ? (terrariumTiles as any)?.getPluginByName?.('TERRARIUM_MESH_PLUGIN') : null;
    const raycaster = new THREE.Raycaster();
    /** Terrain under a lon/lat: the raster tiles directly, or a ray against whatever real ground is shown. */
    const groundAt = async (lonDeg: number, latDeg: number): Promise<number | null> => {
      if (mode === 'wgs84') return 0;
      if (rasterId) return sampleRasterTerrain(rasterId, lonDeg, latDeg);
      const lat = THREE.MathUtils.degToRad(latDeg), lon = THREE.MathUtils.degToRad(lonDeg);
      const pt = E.getCartographicToPosition(lat, lon, 20000, new THREE.Vector3());
      const nrm = E.getCartographicToNormal(lat, lon, new THREE.Vector3());
      raycaster.set(pt, nrm.negate());
      // the terrain renderer itself: the rest of the scene holds markers, gizmos and debug lines
      const hit = terrainTiles ? raycaster.intersectObject(terrainTiles.group, true)[0] : undefined;
      if (!hit) return null;
      const c: any = {};
      E.getPositionToCartographic(hit.point, c);
      return c.height;
    };

    snapOnScreenRef.current = false;
    const sides: [any, THREE.Side][] = [];
    /** Both faces of every mesh material under `root`, so a ray from below hits a ground mesh from behind. */
    const doubleSided = (root: THREE.Object3D | null | undefined) => root?.traverse((o: any) => {
      if (!o.isMesh || !o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.side !== THREE.DoubleSide) { sides.push([m, m.side]); m.side = THREE.DoubleSide; }
    });
    /** The heights where a vertical line through p meets `root`: from above (top) and from below (bottom). */
    const topBottom = (root: THREE.Object3D, p: THREE.Vector3, n: THREE.Vector3, reach: number) => {
      const c: any = {};
      raycaster.set(p.clone().addScaledVector(n, reach), n.clone().negate());
      const down = raycaster.intersectObject(root, true)[0];
      raycaster.set(p.clone().addScaledVector(n, -reach), n);
      const up = raycaster.intersectObject(root, true)[0];
      if (!down || !up) return null;
      const top = E.getPositionToCartographic(down.point, c).height;
      const bottom = E.getPositionToCartographic(up.point, c).height;
      return { top, bottom, lat: c.lat, lon: c.lon };
    };
    /** 1. On screen, top and bottom of the data and of the terrain on a grid (see above). */
    const measureOnScreen = async () => {
      const sphere = new THREE.Sphere();
      if (!(tiles as any).getBoundingSphere(sphere)) return null;
      tiles.group.updateMatrixWorld(true);
      sphere.applyMatrix4(tiles.group.matrixWorld);
      const up = E.getPositionToNormal(sphere.center, new THREE.Vector3());
      const east = new THREE.Vector3().crossVectors(Math.abs(up.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), up).normalize();
      const north = up.clone().cross(east).normalize();
      const reach = Math.min(sphere.radius * 0.5, 5000);
      const far = sphere.radius * 2 + 1000;
      // a NARROW column for points, like Cesium's pick volume: a wide one returns the highest point around
      const column = Math.max(0.5, reach / 100);
      raycaster.params.Points.threshold = column;
      // One surface: top and bottom this close. 1.5 m (the add-on's rule), less on a scene smaller than 75 m (a
      // statue is all "thin"), plus the column's own slope for points.
      const thin = Math.min(OPEN_THIN_M, Math.max(0.02, sphere.radius * 0.02)) + (isPoints ? 0.5 * column : 0);
      const realTerrain = mode !== 'wgs84' && !raster && !!terrainTiles;
      const nodes: { data: { top: number; bottom: number; lat: number; lon: number }; ground: { top: number; bottom: number } | null }[] = [];
      doubleSided(tiles.group);
      if (realTerrain) doubleSided(terrainTiles!.group);
      try {
        for (let i = -SNAP_HALF; i <= SNAP_HALF; i++) {
          for (let j = -SNAP_HALF; j <= SNAP_HALF; j++) {
            const p = sphere.center.clone().addScaledVector(east, (i / SNAP_HALF) * reach).addScaledVector(north, (j / SNAP_HALF) * reach);
            const n = E.getPositionToNormal(p, new THREE.Vector3());
            const data = topBottom(tiles.group, p, n, far);
            if (!data) continue;
            // World Terrain / Google 3D: real geometry, read both ways like the data
            const ground = realTerrain ? topBottom(terrainTiles!.group, p, n, 20000) : null;
            if (realTerrain && !ground) continue;
            nodes.push({ data, ground });
          }
        }
      } finally {
        for (const [m, side] of sides) m.side = side;           // before any frame is drawn: the casts are synchronous
        sides.length = 0;
      }
      const open: number[] = [], tops: number[] = [];
      for (const { data, ground } of nodes) {
        let gTop: number | null = null, gOpen = true;
        if (ground) { gTop = ground.top; gOpen = ground.top - ground.bottom <= thin; }
        else if (mode === 'wgs84') gTop = 0;
        else if (terrarium) gTop = terrarium.sampleCartographicElevation(data.lat, data.lon);
        else if (rasterId) gTop = await sampleRasterTerrain(rasterId, THREE.MathUtils.radToDeg(data.lon), THREE.MathUtils.radToDeg(data.lat));
        if (gTop == null || !Number.isFinite(gTop)) continue;
        tops.push(gTop - data.top);
        if (gOpen && data.top - data.bottom <= thin) open.push(gTop - data.top);
      }
      return { open, tops, nodes: nodes.length };
    };
    const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

    let screen = await measureOnScreen();
    if (screen && screen.open.length >= Math.max(SNAP_MIN_HITS, OPEN_SHARE * screen.nodes)) {
      let total = 0, last = '';
      for (let pass = 0; pass < 2 && screen && screen.open.length >= Math.max(SNAP_MIN_HITS, OPEN_SHARE * screen.nodes); pass++) {
        const dz = median(screen.open) + clearance;             // converges: the next pass measures -clearance
        total += dz;
        const next = +(store.getState().localFrame.zOffset + dz).toFixed(2);
        store.getState().setLocalFrame({ zOffset: next });
        applyZOffsetInternal(tiles, next);
        invalidate();
        last = `${screen.open.length} open-ground points of ${screen.nodes}, spread ${(Math.max(...screen.open) - Math.min(...screen.open)).toFixed(1)} m`;
        if (Math.abs(dz) < 0.25) break;
        // moving the data changes which level of detail is on screen: measure once more
        await new Promise((r) => setTimeout(r, 1500));
        screen = await measureOnScreen();
      }
      snapOnScreenRef.current = true;
      return `Snapped to ground: moved ${total.toFixed(2)} m (Z offset now ${store.getState().localFrame.zOffset} m) — ${last}, top and bottom agreeing in the data and the terrain${clearanceNote}.`;
    }

    // 2. The dataset's own top geometry, binned (lib/datasetGround.ts). Renderer-independent.
    const frame = needsEnuAnchorRef.current ? new THREE.Matrix4().compose(localAnchorRef.current, tiles.group.quaternion, new THREE.Vector3(1, 1, 1)).elements.slice() : null;
    const samples = await groundSamplesFor(store.getState().lastLoadUrl, frame);
    if (samples) {
      const terrain = await Promise.all(samples.map((s) => groundAt(s.lon, s.lat)));
      const r = offsetFromSamples(samples, terrain);
      if (r) {
        const next = +(r.dz + clearance).toFixed(2);            // absolute: the samples come from the file
        store.getState().setLocalFrame({ zOffset: next });
        applyZOffsetInternal(tiles, next);
        invalidate();
        const how = r.by === 'open ground' ? `${r.open} open-ground bins of ${r.used}` : `${r.used} low bins, ${r.open} open`;
        return `Snapped to ground: Z offset ${next} m — from the dataset's own top geometry (${how}, spread ${r.spread.toFixed(1)} m${clearanceNote}).`;
      }
    }
    // 3. Fallback (compressed or unreadable content, little open ground): the rendered tops against the terrain.
    let total = 0, last = '';
    for (let pass = 0; pass < 2; pass++) {
      if (pass > 0 || !screen) screen = await measureOnScreen();
      if (!screen) return 'The tileset has no bounds yet.';
      const diffs = [...screen.tops].sort((a, b) => a - b);
      if (diffs.length < SNAP_MIN_HITS) {
        // 3. Nothing of the content is drawn yet, and it is a local scene anchored at height 0: a scene smaller than
        // the terrain's height above the ellipsoid (the metre-wide CesiumGS samples, under 16 m of San Francisco)
        // sits buried, the camera is pushed up by the terrain and never sees it, so it never loads and nothing
        // can be measured. Put the anchor on the terrain for now (the content's own ground is near z = 0 in such a
        // scene); the retry on the next loaded model measures for real.
        if (needsEnuAnchorRef.current && pass === 0 && store.getState().localFrame.zOffset === 0) {
          const lf = store.getState().localFrame;
          const h = await groundAt(lf.lon, lf.lat);
          if (h != null && Number.isFinite(h) && Math.abs(h) > 0.5) {
            const next = +(h + clearance).toFixed(2);
            store.getState().setLocalFrame({ zOffset: next });
            applyZOffsetInternal(tiles, next);
            invalidate();
            return `Z offset ${next} m from the terrain at the anchor, until the content is drawn and can be measured (${diffs.length} of ${SNAP_SAMPLES} samples hit it).`;
          }
        }
        return `Snap to ground: only ${diffs.length} of ${SNAP_SAMPLES} samples hit both the dataset and the terrain — zoom in so more of both is loaded, then retry.`;
      }
      const dz = diffs[Math.floor(0.8 * (diffs.length - 1))] + clearance;   // converges: the next pass measures -clearance
      total += dz;
      const next = +(store.getState().localFrame.zOffset + dz).toFixed(2);
      store.getState().setLocalFrame({ zOffset: next });
      applyZOffsetInternal(tiles, next);
      invalidate();
      last = `${diffs.length}/${SNAP_SAMPLES} samples, spread ${(diffs[diffs.length - 1] - diffs[0]).toFixed(1)} m`;
      if (Math.abs(dz) < 0.25) break;
      await new Promise((r) => setTimeout(r, 1500));
    }
    // (2 and 3 are provisional: the auto mode measures again on screen as content arrives)
    return `Snapped to ground: moved ${total.toFixed(2)} m (Z offset now ${store.getState().localFrame.zOffset} m; ${last}).`;
  }, [invalidate, applyZOffsetInternal, groundSamplesFor, isPoints]);

  // Auto snap: re-measure whenever the terrain under the tileset refines (a terrain tile arrives), the
  // terrain mode changes, or a new tileset loads — debounced, one run at a time, quiet unless the offset
  // moved. Mosaics snap server-side (&snap=, per dataset; the sidebar toggles it), not here.
  const zOffsetAuto = useViewerStore((s) => s.zOffsetAuto);
  const zOffsetClearance = useViewerStore((s) => s.zOffsetClearance);
  useEffect(() => {
    if (!zOffsetAuto || !pickScene || isAggregateUrl(store.getState().lastLoadUrl)) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false, again = false, cancelled = false, measured = false, provisional = 0;
    const run = async () => {
      if (cancelled) return;
      if (running) { again = true; return; }
      running = true;
      const before = store.getState().localFrame.zOffset;
      const msg = await snapToGroundInternal().catch((e) => `Auto snap failed: ${e?.message ?? e}`);
      running = false;
      if (cancelled) return;
      const after = store.getState().localFrame.zOffset;
      // Final once open ground was measured on screen; from the bins (drawn nothing yet, or little open ground) it is
      // measured again as content arrives, a limited number of times.
      measured = /^Snapped/.test(msg) && (snapOnScreenRef.current || ++provisional > 20);
      if (Math.abs(after - before) > 0.05 || !/^Snapped/.test(msg)) store.getState().setStatus(`Auto Z offset: ${msg}`);
      // The snap moved the content by more than its own size right after it was framed (the 0.12 m dragon, lifted
      // 26 m onto the terrain): the camera, still where the framing left it, looked at the ground. Frame it again;
      // a later or a smaller snap leaves the camera where the user has it.
      if (Math.abs(after - before) > lastSphereRadiusRef.current && performance.now() - framedAtRef.current < 20000 && tilesRef.current) frameToTileset(tilesRef.current);   // not a fresh load: the anchor stays
      if (again) { again = false; schedule(); }
    };
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(run, 1000); };
    schedule();
    // Raster terrains are sampled from their tiles at a fixed zoom, independently of what is drawn, so
    // one measurement per terrain mode is final; only real-geometry terrain (World Terrain, Google 3D)
    // refines under the tileset as the camera gets closer.
    // The renderer itself mounts a moment after this effect runs, hence the watch for it.
    const realGeometry = snapRasterFor(terrain) == null && terrain !== 'wgs84';
    let t: TilesRendererImpl | null = null;
    const watchTerrain = setInterval(() => {
      if (!realGeometry || t === terrainTiles) return;
      t?.removeEventListener('load-model', schedule);
      t = terrainTiles;
      t?.addEventListener('load-model', schedule);
    }, 500);
    // On any terrain, a first try can find nothing to measure (content the bins cannot read, whose
    // fallback picks the rendered data): new data retries until a measurement lands.
    const data = tilesRef.current;
    const retry = () => { if (!measured) schedule(); };
    data?.addEventListener('load-model', retry);
    return () => { cancelled = true; if (timer) clearTimeout(timer); clearInterval(watchTerrain); t?.removeEventListener('load-model', schedule); data?.removeEventListener('load-model', retry); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zOffsetAuto, zOffsetClearance, pickScene, terrainMode, loadArgs, snapToGroundInternal]);

  useImperativeHandle(ref, (): ProjectionHandle => (sceneHandleRef.current = {
    load() { /* handled via loadArgs prop from the outer component (URL change remounts TilesRenderer) */ },
    setBasemap() { /* the globe surface TilesRenderer below is always mounted; no per-provider imagery yet (first pass) */ },
    setTerrainMode() { /* Cesium-only (Ion World Terrain / Google Photorealistic 3D Tiles) — no-op here */ },
    setMaxSSE(v) { store.getState().setMaxSSE(v); },
    toggleAssetVisible(show) { store.getState().setAssetVisible(show); },
    setOrtho(on) { store.getState().setOrtho(on); },
    setDebugMode(mode) { store.getState().setDebugMode(mode); },
    applyPointShading() { store.getState().setPointAdaptive(store.getState().pointAdaptive); /* the effect above re-applies */ applyEffects(); },
    applyShading() { /* shadeless/brightness is a Cesium-only CustomShader path; splats+meshes here use plain materials */ },
    setFov(deg) { store.getState().setFov(deg); },
    flyToLocalFrame(lon, lat, alt, range) {
      flyToLocalFrameInternal(lon, lat, alt, range);
    },
    applyLocalFrame(lon, lat, alt, range) {
      flyToLocalFrameInternal(lon, lat, alt, range);
    },
    applyZOffset(v) {
      const tiles = tilesRef.current;
      if (!tiles) return;
      applyZOffsetInternal(tiles, v);
      invalidate();
    },
    loadIonAsset() { store.getState().setStatus('Ion loading via 3DTRJS: not yet wired in this first pass.'); },
    toggleCollision() {},
    useCurrentView() {
      const p = camera.position;
      const tiles = tilesRef.current;
      const ellipsoid = (tiles as any)?.ellipsoid;
      if (ellipsoid) {
        const carto: any = {};
        ellipsoid.getPositionToCartographic(p, carto);
        return { lon: THREE.MathUtils.radToDeg(carto.lon), lat: THREE.MathUtils.radToDeg(carto.lat), alt: carto.height, range: 200 };
      }
      return { lon: 0, lat: 0, alt: p.length(), range: 200 };
    },
    setCropToView() {
      const tiles = tilesRef.current;
      const ellipsoid = (tiles as any)?.ellipsoid;
      if (!tiles || !ellipsoid) { store.getState().setStatus('Load a tileset in 3DTRJS to set the crop box from view.'); return null; }
      // Raycast the viewport's actual corners against the loaded content FIRST, but fall back to the
      // bare ellipsoid surface per-corner when a ray misses the tileset geometry — e.g. zoomed out on
      // a georeferenced dataset (Strasbourg) so the visible ground extends past the tileset's own
      // extent. Without this fallback, corners that miss the tileset were just dropped, so the box
      // silently shrank to "wherever the tileset happens to be" instead of the true viewport ground
      // footprint ("set box to view uses the tileset rather than the viewport footprint on ellipsoid/
      // terrain"). A per-corner ellipsoid intersection is a flat-ground approximation (no real terrain
      // elevation), which is fine for a rough crop-box starting point.
      const raycaster = new THREE.Raycaster();
      applyPointsPickTolerance(raycaster, camera, gl.domElement, lastSphereCenterRef.current ?? camera.position);
      const corners: THREE.Vector3[] = [];
      for (const [nx, ny] of [[0, 0], [-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
        setRayFromCamera(raycaster, new THREE.Vector2(nx, ny), camera);
        const hit = pickPoint(raycaster, tiles.group, navSceneRef.current);
        if (hit) { corners.push(hit.point.clone()); continue; }
        const ground = ellipsoid.intersectRay(raycaster.ray, new THREE.Vector3());
        if (ground) corners.push(ground);
      }
      let w: number, e: number, s: number, n: number, minH: number, maxH: number, heading = 0;
      if (corners.length) {
        // Project each corner into a local East-North-Up tangent frame at their centroid and take
        // min/max in TRUE east/north METERS there, rather than raw lon/lat min/max — plain degree
        // min/max is skewed by cos(latitude) (a degree of longitude is NOT the same ground distance as
        // a degree of latitude except at the equator) and doesn't correspond to any consistent
        // screen-aligned rectangle for an off-axis camera either way (reported as "doesn't use ENU" +
        // "weird ratio vs screen"). Converting the resulting east/north half-extents back to degrees
        // with the correct per-axis scale keeps the box the crop store expects (a plain geographic
        // bbox, no rotation field) while making its SIZE track true ground distance at the view center.
        // This still won't exactly match the screen's aspect ratio for a camera not looking straight
        // down or due north — that would need a rotated box, which the crop data model doesn't support.
        const center = new THREE.Vector3();
        corners.forEach((c) => center.add(c));
        center.divideScalar(corners.length);
        const centerCarto: any = {};
        ellipsoid.getPositionToCartographic(center, centerCarto);
        const { east: geoEast, north: geoNorth } = enuAxes(centerCarto.lat, centerCarto.lon);
        // The box is turned to the camera's heading (an oriented box), so its sides follow the screen's: the way
        // the camera looks along the ground, or its up vector when it looks straight down.
        const look = camera.getWorldDirection(new THREE.Vector3());
        let he = look.dot(geoEast), hn = look.dot(geoNorth);
        if (Math.hypot(he, hn) < 0.2) { const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion); he = camUp.dot(geoEast); hn = camUp.dot(geoNorth); }
        const headingRad = Math.atan2(he, hn), ch = Math.cos(headingRad), sh = Math.sin(headingRad);
        const east = geoEast.clone().multiplyScalar(ch).addScaledVector(geoNorth, -sh);    // the box's own east and north
        const north = geoEast.clone().multiplyScalar(sh).addScaledVector(geoNorth, ch);
        let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
        const heights: number[] = [];
        const rel = new THREE.Vector3();
        for (const c of corners) {
          rel.subVectors(c, center);
          const de = rel.dot(east), dn = rel.dot(north);
          minE = Math.min(minE, de); maxE = Math.max(maxE, de);
          minN = Math.min(minN, dn); maxN = Math.max(maxN, dn);
          const carto: any = {};
          ellipsoid.getPositionToCartographic(c, carto);
          heights.push(carto.height);
        }
        const R = 6378137;
        const cosLat = Math.max(0.1, Math.cos(centerCarto.lat));
        // the box's centre, back in true east and north, then its half sizes along its own axes
        const midE = (minE + maxE) / 2, midN = (minN + maxN) / 2, halfE = (maxE - minE) / 2, halfN = (maxN - minN) / 2;
        const cE = midE * ch + midN * sh, cN = -midE * sh + midN * ch;
        w = THREE.MathUtils.radToDeg(centerCarto.lon + (cE - halfE) / (R * cosLat));
        e = THREE.MathUtils.radToDeg(centerCarto.lon + (cE + halfE) / (R * cosLat));
        s = THREE.MathUtils.radToDeg(centerCarto.lat + (cN - halfN) / R);
        n = THREE.MathUtils.radToDeg(centerCarto.lat + (cN + halfN) / R);
        heading = Math.round(THREE.MathUtils.radToDeg(headingRad) * 10) / 10;
        // Five points of a surface say little about the height of what stands on it: a flat view would
        // give a box with no height, and an extract of nothing. A quarter of its width above and below, up to 1 km.
        const pad = THREE.MathUtils.clamp(0.25 * Math.max(maxE - minE, maxN - minN), 10, 1000);
        minH = Math.min(...heights) - pad; maxH = Math.max(...heights) + pad;
      } else {
        // No ray hit anything visible (e.g. camera framing content too loosely) — fall back to the
        // tileset's own bounding sphere so this always produces a usable box instead of no-oping.
        const sphere = new THREE.Sphere();
        if (!(tiles as any).getBoundingSphere(sphere)) { store.getState().setStatus('Point the 3DTRJS camera at the tileset, then retry.'); return null; }
        tiles.group.updateWorldMatrix(true, false);
        sphere.applyMatrix4(tiles.group.matrixWorld);
        const centerCarto: any = {};
        ellipsoid.getPositionToCartographic(sphere.center, centerCarto);
        const dLat = THREE.MathUtils.radToDeg(sphere.radius / 6378137);
        const dLon = dLat / Math.max(0.1, Math.cos(centerCarto.lat));
        const centerLat = THREE.MathUtils.radToDeg(centerCarto.lat);
        const centerLon = THREE.MathUtils.radToDeg(centerCarto.lon);
        w = centerLon - dLon; e = centerLon + dLon; s = centerLat - dLat; n = centerLat + dLat;
        minH = centerCarto.height - sphere.radius; maxH = centerCarto.height + sphere.radius;
      }
      store.getState().setCrop({ w, s, e, n, minH: Math.round(minH), maxH: Math.round(maxH), heading });
      return [w, s, store.getState().crop.minH, e, n, store.getState().crop.maxH];
    },
    getExtractMatrix() {
      const tiles = tilesRef.current;
      if (!tiles) return null;
      const g = tiles.group;
      // Full TRS, not just translation — matches CesiumViewer's getExtractMatrix (which returns the
      // whole modelMatrix). Position-only missed the local-frame ENU anchor's rotation (see
      // frameToTileset) and any TilesetGizmo rotate/scale edit.
      if (g.position.lengthSq() === 0 && g.quaternion.w === 1 && g.scale.x === 1 && g.scale.y === 1 && g.scale.z === 1) return null;
      g.updateMatrix();
      return Array.from(g.matrix.elements);
    },
    flyToCity(lon, lat, height) { setPendingFlyTo({ lon, lat, height }); },
    captureView() {
      if (startRef.current) return startRef.current.view;
      camera.updateMatrixWorld();
      const r = camera.position.length();
      if (r < 6.2e6 || r > 1e9) return null;                      // a local scene
      const raycaster = new THREE.Raycaster();
      setRayFromCamera(raycaster, new THREE.Vector2(0, 0), camera);
      const ground = WGS84_ELLIPSOID.intersectRay(raycaster.ray, new THREE.Vector3());
      // from far up the globe's tiles are coarse facets, kilometres under the surface: the ellipsoid is nearer the truth
      const far = !ground || ground.distanceTo(camera.position) < 1e5 || (camera as any).isOrthographicCamera;
      const hit = far ? pickPoint(raycaster, tilesRef.current?.group ?? null, navSceneRef.current) : null;
      // looking at the sky: the ground under the camera
      const target = hit?.point ?? ground ?? WGS84_ELLIPSOID.getPositionToSurfacePoint(camera.position, new THREE.Vector3());
      return viewFromGlobe(camera, target);
    },
    settled: () => !startRef.current && [...motionLodPlugins].every((p: any) => idle(p.tiles, true)) && idle(loadArgs ? tilesRef.current : null),
    getCameraPose() {
      // the scene's frame is ECEF on a globe; a camera nowhere near the ellipsoid is in a local scene, which has no pose
      const p = camera.position, r = p.length();
      if (r < 6.2e6 || r > 1e8) return null;
      const d = camera.getWorldDirection(new THREE.Vector3()), u = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      return ecefToPose([p.x, p.y, p.z], [d.x, d.y, d.z], [u.x, u.y, u.z]);
    },
    setCameraPose(pose) { setPendingPose(pose); },
    setDatasetMarkers(list) { setMarkers(list); },
    setDatasetStyle,
    snapToGround() { return snapToGroundInternal(); },
    flyToSphere(lon, lat, height, radius, nearest) { flyToSphereInternal(lon, lat, height, radius, nearest); },
    datasetsInView(list, minFraction) {
      const g = tilesRef.current?.group;
      g?.updateMatrixWorld(true);
      return datasetsInView3d(list, camera, g ? g.matrixWorld : null, minFraction);
    },
    autoZoomToTileset() { frameToTileset(tilesRef.current); },
    setControlMode(mode) { store.getState().setControlMode(mode); },
    fitPointHeights() { return fitPointHeights(); },
    setPointSize(px) { store.getState().setPointSize(px); },
    showCropGizmo() { store.getState().setCropGizmoOn(true); return true; },
    hideCropGizmo() { store.getState().setCropGizmoOn(false); },
    showTilesetGizmo() { store.getState().setTilesetGizmoOn(true); },
    hideTilesetGizmo() { store.getState().setTilesetGizmoOn(false); },
    getTilesetPlacement() {
      const tiles = tilesRef.current;
      const url = store.getState().lastLoadUrl;
      if (!tiles || !url) return null;
      const g = tiles.group;
      g.updateMatrix();
      const matrix = Array.from(g.matrix.elements);
      const moved = matrix.some((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) > 1e-9);
      // The five numbers describe the placement the SERVER applies. A /stream URL that already carries one is moved
      // by the group's matrix on top of it; a local scene has none yet, and the group's matrix (the local frame's
      // anchor, then the gizmo) is it. A source placed by its own data takes no such parameters.
      const own = isStreamUrl(url) ? streamUrlPlacement(url) : null;
      const local = !!needsEnuAnchorRef.current;
      const numbers = own ? decomposePlacement(new THREE.Matrix4().fromArray(matrix).multiply(new THREE.Matrix4().fromArray(own)).elements)
        : local ? decomposePlacement(matrix) : null;
      const sphere = new THREE.Sphere();
      const hasSphere = (tiles as any).getBoundingSphere(sphere);
      return {
        numbers, matrix, moved,
        sphere: hasSphere ? [sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius] : null,
        geometricError: Number((tiles as any).root?.geometricError) || 0,
        streamUrl: isStreamUrl(url) && numbers ? url : null,
        url,
      };
    },
    setTilesetPlacement(p) {
      const tiles = tilesRef.current;
      const url = store.getState().lastLoadUrl;
      if (!tiles || !url || ![p.lon, p.lat, p.alt, p.heading, p.scale].every(Number.isFinite) || !(p.scale > 0)) return false;
      const own = isStreamUrl(url) ? streamUrlPlacement(url) : null;
      if (!own && !needsEnuAnchorRef.current) return false;
      const g = tiles.group;
      g.updateMatrix();
      // from the placement it has to the one asked for: whatever else the matrix holds (a tilt, a scale by axis)
      // rides along, and the same step holds whether the server placed it first or not
      const full = own ? g.matrix.clone().multiply(new THREE.Matrix4().fromArray(own)) : g.matrix;
      const cur = decomposePlacement(full.elements);
      const from = new THREE.Matrix4().fromArray(placementMatrix(cur.lon, cur.lat, cur.alt, cur.heading, cur.scale));
      const to = new THREE.Matrix4().fromArray(placementMatrix(p.lon, p.lat, p.alt, p.heading, p.scale));
      to.multiply(from.invert()).multiply(g.matrix).decompose(g.position, g.quaternion, g.scale);
      g.updateMatrixWorld(true);
      window.dispatchEvent(new Event(PLACEMENT_SET_EVENT));        // the gizmo re-anchors on the new transform
      invalidate();
      return true;
    },
  }), [camera, invalidate, frameToTileset, applyZOffsetInternal, animateCameraTo, snapToGroundInternal, fitPointHeights]);

  /**
   * Frame a dataset from its bounding sphere: 3 radii out, pitched ~35° down, approaching from the
   * side the camera is already on (so a click never swings the view around the globe).
   */
  function flyToSphereInternal(lon: number, lat: number, height: number, radius: number, nearest = 150) {
    const g = tilesRef.current?.group;
    g?.updateMatrixWorld(true);
    const lat_ = THREE.MathUtils.degToRad(lat), lon_ = THREE.MathUtils.degToRad(lon);
    const E = WGS84_ELLIPSOID;
    const center = E.getCartographicToPosition(lat_, lon_, height, new THREE.Vector3());
    const up = E.getCartographicToNormal(lat_, lon_, new THREE.Vector3());
    if (g) { center.applyMatrix4(g.matrixWorld); up.transformDirection(g.matrixWorld); }
    const side = camera.position.clone().sub(center);
    side.addScaledVector(up, -side.dot(up));
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0).addScaledVector(up, -up.x);
    side.normalize();
    const range = Math.max(nearest, radius * 3);
    const pos = center.clone()
      .addScaledVector(up, range * Math.sin(THREE.MathUtils.degToRad(35)))
      .addScaledVector(side, range * Math.cos(THREE.MathUtils.degToRad(35)));
    animateCameraTo(pos, center, 1200);
  }

  /** Above lon/lat, `range` over `alt`, looking down; `groundAt`: how far below the camera the ground is. */
  function flyToLocalFrameInternal(lon: number, lat: number, alt: number, range: number, groundAt = range) {
    // WGS84 when no tileset has loaded yet: a preset's fly-to is issued right after load() and must
    // not depend on the tileset having arrived.
    const ellipsoid = (tilesRef.current as any)?.ellipsoid ?? WGS84_ELLIPSOID;
    const pos = new THREE.Vector3();
    ellipsoid.getCartographicToPosition(THREE.MathUtils.degToRad(lat), THREE.MathUtils.degToRad(lon), alt, pos);
    const dir = pos.clone().normalize();
    camera.position.copy(pos.clone().add(dir.multiplyScalar(range)));
    // north up, like Cesium's fly-to (three's default up is ECEF +Y, an arbitrary heading on the ground)
    const la = THREE.MathUtils.degToRad(lat), lo = THREE.MathUtils.degToRad(lon);
    camera.up.set(-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la));
    camera.lookAt(pos);
    setOrthoScale(camera, groundAt, store.getState().fov);
    invalidate();
  }

  // A city's height is the camera's, give or take 800 m, not its ground's.
  const flyToCityInternal = (f: { lon: number; lat: number; height: number }) => flyToLocalFrameInternal(f.lon, f.lat, f.height, 800, f.height + 800);

  // An exact camera pose (viewer-handle's setCameraPose): position, direction and up, as given.
  function applyCameraPose(pose: CameraPose) {
    const { position, direction, up } = poseToEcef(pose);
    camera.position.set(position[0], position[1], position[2]);
    camera.up.set(up[0], up[1], up[2]);
    camera.lookAt(position[0] + direction[0], position[1] + direction[1], position[2] + direction[2]);
    setOrthoScale(camera, camera.position.distanceTo(groundAhead()), store.getState().fov);
    camera.updateMatrixWorld();
    invalidate();
  }
  // The orbit pivot once a pose or a fly-to has placed the camera: the ground it looks at, its view ray against the
  // ellipsoid; looking above the horizon, a point ahead at the camera's height. It used to be the camera position
  // stretched to the equatorial radius: away from the equator that point is above any camera lower than ~10 km
  // (11 km up at Autzen, 44 deg N), and the orbit target turned the view to the empty sky. No raycast of the
  // tileset: its tiles have barely started loading here.
  function groundAhead(): THREE.Vector3 {
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const hit = WGS84_ELLIPSOID.intersectRay(new THREE.Ray(camera.position.clone(), dir), new THREE.Vector3());
    if (hit) return hit;
    const height = Math.abs(WGS84_ELLIPSOID.getPositionToCartographic(camera.position, {} as any).height);
    return camera.position.clone().addScaledVector(dir, Math.max(height, 100));
  }
  const pendingPoseRef = useRef<CameraPose | null>(null);
  useEffect(() => {
    if (!pendingPose) return;
    pendingPoseRef.current = pendingPose;
    applyCameraPose(pendingPose);
    // the controls' old target would otherwise turn the camera back to it on their next tick
    setControlsPivot(groundAhead(), true);
    setPendingPose(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPose, loadArgs]);

  // Fly at once, and again when the root tileset arrives (onLoadRootTileset below), so the controls
  // pick up the new pivot rather than the one from before the tileset existed.
  const pendingFlyToRef = useRef<typeof pendingFlyTo>(null);
  useEffect(() => {
    if (!pendingFlyTo) return;
    pendingFlyToRef.current = pendingFlyTo;
    flyToCityInternal(pendingFlyTo);
    setPendingFlyTo(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFlyTo, loadArgs]);

  return (
    <>
      {/* Untextured meshes (buildings, CAD): three's lights are physical, an ambient light of intensity pi gives a
          diffuse surface its own colour. 0.6 pi all round plus 0.4 pi from one side spans 60 to 100 % of it (the old
          1.2 + 0.6 spanned 37 to 57 %: dull). Textured meshes are drawn unlit (unlitBakedTexture). */}
      <ambientLight intensity={0.6 * Math.PI} />
      <directionalLight position={[1, 1, 1]} intensity={0.4 * Math.PI} />
      {/* Base globe surface. Hidden entirely for tilesets with no real geographic placement (see the
          comment in frameToTileset above). terrainMode 'cesium' gets REAL elevation (Cesium World
          Terrain via QuantizedMeshPlugin, TerrainGlobe above) with imagery draped on top as an optional
          overlay layer; 'google' gets Google's own already-textured Photorealistic 3D Tiles (GoogleGlobe
          above, same Ion token, no basemap overlay needed); otherwise a real OSM/Google-tile-draped
          WGS84 ellipsoid (Globe above) when imagery is on, or a plain wireframe sphere as a ground
          reference when imagery is off. */}
      <group ref={setNavScene}>
      {showGlobe && globeVisible && (terrain === 'cesium' ? (
        <TerrainGlobe basemap={basemap} gl={gl} />
      ) : terrain === 'terrarium' || terrain === 'mapterhorn' || terrain === 'mapterhorn-ellipsoid' ? (
        <TerrariumGlobe basemap={basemap} source={terrain} gl={gl} />
      ) : terrain === 'google' ? (
        <GoogleGlobe ktxLoader={ktxLoader} />
      ) : basemap === 'none' ? (
        <mesh>
          <sphereGeometry args={[6378137, 64, 64]} />
          <meshBasicMaterial color="#1a2a3a" wireframe />
        </mesh>
      ) : (
        <Globe basemap={basemap} gl={gl} />
      ))}
      {loadArgs && (
        <TilesRendererR3F
          // 3d-tiles-renderer's cache refuses a tile past 0.4 GB of decoded content (textures at their GPU size):
          // the textured Unio shell's Nexus nodes decode to about 30 MB each (every node carries the JPEGs its
          // patches name), so its 14th node was refused and the level never completed: nothing drawn. 1 GB, which
          // a 2026 laptop GPU has, with the trim starting at 0.6 GB. HD satellite meshes (Vantor's Athens) decode to about
          // 8 MB a tile: 1 GB held 123 tiles at the Acropolis and every leaf after was refused, an empty view. So the cap
          // follows the machine's memory (navigator.deviceMemory, Chromium only, capped at 8): 2.5 GB at 8 GB or more,
          // 1.5 GB at 4, else 1 GB; the trim starts at 60 % of it.
          // The parse queue is 3d-tiles-renderer's shared one, 5 jobs. A mesh tile's parse mostly waits on the Draco
          // and KTX2 workers, so 5 at a time left them idle: Bing 3D drew its view in 60 s, 50 of them a backlog of
          // ~110 decoded tiles draining at 3 a second. 16 for meshes; points and splats parse on the main thread
          // and keep 5.
          ref={content.setTiles}
          url={tilesUrl}
          errorTarget={errorTarget}
          // 3d-tiles-renderer's default also loads every sibling of a used tile, in or out of view: a tree whose
          // levels are a tile's children (a Nexus mesh: 187 nodes in 9 levels for the gargoyle) then loads ALL its
          // levels before the first view (51 s on production), a city loads what is behind the camera. CesiumJS
          // loads what the view needs: so does this. The ancestors still load, to stand in while the children do.
          loadSiblings={false}
          // Skipped when the caller (a flyTo-tagged preset — e.g. Bing's per-city pills, which all
          // load the SAME global tileset URL) is about to issue its OWN flyToCity right after load()
          // — this async auto-frame (fires once the tileset.json fetch resolves) would otherwise land
          // AFTER and override that flyTo with the tileset's own (possibly world-sized) bounding sphere.
          onLoadRootTileset={() => {
            // devtools / headless inspection — the counterpart of CesiumViewer's window.viewer
            (window as any).tiles3dtr = { tiles: tilesRef.current, globeLru: GLOBE_LRU_CACHE, scene, camera, invalidate, store, terrarium: () => terrariumTiles, terrain: () => terrainTiles, handle: () => sceneHandleRef.current, controls: () => controlsRef.current, motionLod: () => [...motionLodPlugins], flight };
            if (start && startUrl === loadArgs?.url) {
              // back from the flat map: frameToTileset places the data and sets the controls up, the view stays
              const was = { p: camera.position.clone(), q: camera.quaternion.clone(), zoom: (camera as any).zoom, pivot: lastPivotRef.current?.clone() };
              frameToTileset(tilesRef.current, true);
              camera.position.copy(was.p); camera.quaternion.copy(was.q);
              (camera as THREE.PerspectiveCamera).zoom = was.zoom;
              (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
              camera.updateMatrixWorld();
              if (was.pivot) { lastPivotRef.current = was.pivot; resyncControls(); }
            } else if (!loadArgs?.skipAutoFrame) frameToTileset(tilesRef.current, true);
            content.onRoot();
            const fly = pendingFlyToRef.current;
            pendingFlyToRef.current = null;
            if (fly && loadArgs?.skipAutoFrame) {
              flyToCityInternal(fly);
              setControlsPivot(groundAhead(), true);
            }
            const pose = pendingPoseRef.current;
            pendingPoseRef.current = null;
            if (pose && loadArgs?.skipAutoFrame) {
              applyCameraPose(pose);
              setControlsPivot(groundAhead(), true);
            }
          }}
          onLoadModel={onLoadContentModel}
          onLoadError={(e: any) => {
            // `tile === null` means the ROOT tileset.json itself failed (nothing will ever show) —
            // worth a user-visible error. A per-TILE failure (tile is a real tile) just means one
            // piece is missing out of a potentially huge tree; that's already visible via 3d-tiles-
            // renderer's own console.error per tile, and popping a modal for every one would be
            // very noisy on a large tileset with sporadic failures. Previously 3DTRJS had NO
            // user-visible error surfacing at all for a totally-failed load (silent blank viewport).
            if (e.tile) return;
            store.getState().showError(`Failed to load tileset:\n${e.error?.message || String(e.error) || 'unknown error'}`);
            store.getState().setStatus('Load failed.');
          }}
        >
          <ContentPlugins url={loadArgs.url} tilesRef={tilesRef} {...content.plugins} />
          {/* enableDoubleTapZoom off: the controls' own double-click zoom raced our animated one
              (it starts on pointerup, ours on dblclick: a jump, then the tween) */}
          {controlMode === 'globe' && <GlobeControls ref={controlsRef} scene={navScene ?? undefined} ellipsoid={WGS84_ELLIPSOID} ellipsoidFrame={WORLD_FRAME as any} enableDamping dampingFactor={0.05} minDistance={minDist} cameraRadius={camRadius} adjustHeight={adjustHeight} enableDoubleTapZoom={false} />}
          {controlMode === 'env' && <EnvironmentControls ref={controlsRef} scene={navScene ?? undefined} enableDamping dampingFactor={0.05} minDistance={minDist} cameraRadius={camRadius} adjustHeight={adjustHeight} enableDoubleTapZoom={false} />}
        </TilesRendererR3F>
      )}
      <GroundSchemes controlsRef={controlsRef} schemes={schemes} />
      </group>
      {terrainBehind && <primitive object={clearDepthHook} />}
      <CameraTransition
        mode={ortho ? 'orthographic' : 'perspective'}
        onBeforeToggle={(manager: any) => {
          const controls = controlsRef.current;
          if (controls?.isEnvironmentControls) {
            // GlobeControls/EnvironmentControls already do the right thing by default (this mirrors
            // CameraTransition's own built-in EnvironmentControls-aware branch) — getPivotPoint() reads
            // their real navigation focus, and adjustCamera() is what actually keeps the transition from
            // clipping/jumping. Our EARLIER attempt at this only set fixedPoint and skipped adjustCamera
            // entirely, which is very likely why the transition still looked wrong even with a pivot set.
            controls.getPivotPoint(manager.fixedPoint);
            manager.syncCameras();
            controls.adjustCamera(manager.perspectiveCamera);
            controls.adjustCamera(manager.orthographicCamera);
            return;
          }
          // OrbitControls has no such awareness, and the library's OWN fallback for this branch assumes
          // whatever the camera is looking at sits a fixed 50 units in front of it — wildly wrong for
          // content auto-framed at real-world (often kilometers-to-millions-of-meters) scale, which
          // produced the dramatic zoom jump switching in/out of orthographic. Use its tracked `.target`
          // (kept in sync by frameToTileset and double-click) instead.
          if (controls?.target) manager.fixedPoint.copy(controls.target);
          else manager.fixedPoint.set(0, 0, -1).transformDirection(camera.matrixWorld).multiplyScalar(50).add(camera.position);
          manager.syncCameras();
          // the transition camera blends both cameras' clip planes: the orthographic one has none of its own yet
          const c = lastSphereCenterRef.current;
          fitOrthoClip(manager.orthographicCamera, { earth: camera.position.length() > 6378137 * 0.5 }, c ? new THREE.Sphere(c, lastSphereRadiusRef.current) : null, manager.fixedPoint);
        }}
      />
      {markers && markers.length > 0 && (
        <ThreeDatasetMarkers list={markers} tilesRef={tilesRef} tooltip={tooltip} loadedRef={loadedRef} onPick={(d) => {
          flyToSphereInternal(...datasetFocus(d));
          store.getState().setStatus(`${d.name}${d.project ? ` — ${d.project}` : ''} [${d.format}]`);
          store.setState({ pickedDataset: d });
        }} />
      )}
      <CropGizmo tilesRef={tilesRef} pickScene={pickScene} />
      <TilesetGizmo tilesRef={tilesRef} pickScene={pickScene} />
      {/* renderPriority 1 makes drei's Hud draw the scene itself first; while the image pass (ThreeImageAdjust) draws
          it, the compass waits for that pass (2) and only adds itself on top. */}
      <Compass renderPriority={imageAdjusting ? 2 : 1} />
    </>
  );
});

// ── Flat Web Mercator map (?projection=3857) ─────────────────────────────────────────────────────────────────────
// 3d-tiles-renderer lays its generated surfaces on a plane in a named projection (TilesRenderer.surface, a
// ProjectedSurface; NASA-AMMOS/3DTilesRendererJS#1728, demo #1735): the basemap imagery (GeneratedSurfacePlugin) and
// the raster terrains (TerrariumMeshPlugin) take `projection: 'EPSG:3857'`. Their plane is the projection's
// normalized square, one unit for the whole world; its group is scaled here to Web Mercator metres (2πR a side).
// Content tilesets are unrolled onto it tile by tile (lib/mapProjection.ts, after #1704); one with no place on Earth
// stands as a block at the Local Frame. Content, markers, flights, double-click and middle-drag are the globe's own
// code (useTilesContent, useSceneNavigation), and so are Cesium World Terrain and Google 3D (TerrainGlobe and
// GoogleGlobe, `flat`). Not here: snap to ground (a mosaic's, done by the server, is), the crop and transform gizmos;
// the side panel says so. The control schemes are the globe's (controlSchemes.tsx), with Environment in the place of Globe.

// The flat map's terrain keeps a tile cache of its own, as the globe's does (GLOBE_LRU_CACHE): planar terrain tiles
// hold their elevation grid and their imagery, about 4 MB each.
const FLAT_LRU_CACHE = new tilesCore.LRUCache();
FLAT_LRU_CACHE.unloadPriorityCallback = (tilesCore as any).DEFAULT_LRU_CACHE.unloadPriorityCallback;
FLAT_LRU_CACHE.minBytesSize = 0.25 * TILE_CACHE_BYTES;
FLAT_LRU_CACHE.maxBytesSize = 0.4 * TILE_CACHE_BYTES;

/**
 * Terrain heights on the flat map, at the Mercator scale of their own latitude (sec φ), as the data's are: with one
 * scale for the whole map, only the place it was taken from had its hills at their height. The plane's unit normals,
 * along which the heights are added, take that scale as their length.
 */
class MercatorTerrainPlugin extends TerrariumFallbackPlugin {
  constructor(options: any) { super({ ...options, projection: 'EPSG:3857', heightScale: 1 / MERC_SIDE }); }
  _createTerrainMesh(tile: any, subview: any) {
    const mesh = super._createTerrainMesh(tile, subview);
    const { position, normal } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) normal.setZ(i, mercScaleAt((position.getY(i) + mesh.position.y) * MERC_SIDE));
    const m = mesh.material, unit = m.onBeforeCompile;
    m.onBeforeCompile = (shader: any) => { unit(shader); shader.vertexShader = shader.vertexShader.replace('normalize( normal ) * (', 'normal * ('); };
    m.customProgramCacheKey = () => 'mercator-terrain';
    return mesh;
  }
  createBoundingVolume(...args: any[]) {
    const bv = super.createBoundingVolume(...args), b = bv.box;
    const k = mercScaleAt((Math.abs(b[1]) + b[7]) * MERC_SIDE);
    b[2] *= k; b[11] *= k;
    return bv;
  }
  _updateBoundingVolume(tile: any) {
    const b = tile.boundingVolume.box, own = this._heightScale;
    let min = Infinity, max = -Infinity;
    for (const k of [mercScaleAt((Math.abs(b[1]) + b[7]) * MERC_SIDE), mercScaleAt(Math.max(Math.abs(b[1]) - b[7], 0) * MERC_SIDE)]) {
      this._heightScale = own * k;
      super._updateBoundingVolume(tile);
      min = Math.min(min, b[2] - b[11]); max = Math.max(max, b[2] + b[11]);
    }
    this._heightScale = own;
    b[2] = (min + max) / 2; b[11] = (max - min) / 2;
    if (tile.engineData?.boundingVolume) tile.engineData.boundingVolume.setObbData(b, tile.engineData.transform);
  }
}

const FlatMapScene = forwardRef<ViewerHandle, { loadArgs: LoadArgs; tooltip: TooltipChannel; start: StartView }>(function FlatMapScene({ loadArgs, tooltip, start }, ref) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const store = useViewerStore;
  const basemap = useViewerStore((s) => s.basemap);
  const terrainMode = useViewerStore((s) => s.terrainMode);
  const globeVisible = useViewerStore((s) => s.globeVisible);
  const terrainBehind = useViewerStore((s) => s.terrainBehind);
  const imageAdjusting = useViewerStore((s) => !isIdentityAdjust(s.imageAdjust));
  const ground = globeVisible ? resolveTerrainMode(terrainMode, '3dtrjs') : 'wgs84';
  const raster = snapRasterFor(ground);
  /** Terrain made of real tiles, with their own renderer. */
  const solid = ground === 'cesium' || ground === 'google' ? ground : null;
  const tilesRef = useRef<TilesRendererImpl | null>(null);
  const baseRef = useRef<TilesRendererImpl | null>(null);
  const controlsRef = useRef<any>(null);
  const [navScene, setNavScene] = useState<THREE.Group | null>(null);
  const navSceneRef = useRef<THREE.Object3D | null>(null);
  navSceneRef.current = navScene;
  const [pickScene, setPickScene] = useState<THREE.Object3D | null>(null);
  const ortho = useViewerStore((s) => s.ortho);
  const fov = useViewerStore((s) => s.fov);
  const probe = useMemo(() => new THREE.Vector3(), []);
  const startRef = useRef(start);                                 // the globe's view, until it is applied
  const viewSetRef = useRef(!!start);                             // the camera has a place of its own: leave it there
  const sphereRef = useRef<THREE.Sphere | null>(null);            // the data's bounds on the map
  const lastSphereCenterRef = useRef<THREE.Vector3 | null>(null);
  const [small, setSmall] = useState(false);                      // under 20 m, as on the globe: see adjustHeight there
  const { lastPivotRef, setControlsPivot, stopControlsMotion, animateCameraTo } = useSceneNavigation({ tilesRef, controlsRef, navSceneRef, lastSphereCenterRef, flat: true });

  /** The point in the middle of the screen: the data or the ground, else the map's plane. */
  const lookedAt = useCallback((cam: THREE.Camera = camera) => {
    const raycaster = new THREE.Raycaster();
    setRayFromCamera(raycaster, new THREE.Vector2(0, 0), cam);
    return pickPoint(raycaster, tilesRef.current?.group ?? null, navSceneRef.current)?.point ?? mapPoint(raycaster.ray);
  }, [camera]);
  /**
   * Metres from the camera to the ground under it, the data aside. The map's z is metres times the Mercator scale of
   * the place, and the terrain's heights carry it too. `rough`: the ground is only looked for where it can change what
   * "Auto" does (from 3 km up, and under the highest summit plus 6 km).
   */
  const heightAboveGround = useCallback((rough = false) => {
    const { x, y, z } = camera.position, k = mercScaleAt(y), span = orthoSpan(camera);
    if (span !== null) {
      // an orthographic camera zooms by its scale and stays where it is: the height a perspective one would have, seeing
      // as much from the same angle
      const slope = Math.max(-camera.getWorldDirection(probe).z, 0.05), at = mapPoint(new THREE.Ray(camera.position, probe));
      return ((span / spanAt(1, store.getState().fov)) * slope) / mercScaleAt(at?.y ?? y);
    }
    const height = z / k, base = baseRef.current;
    if (!base || Math.abs(x) > MERC_SIDE / 2 || Math.abs(y) > MERC_SIDE / 2 || (rough && height > 15000)) return height;
    if (raster) {
      const { lon, lat } = mercLonLat(x, y);
      return height - ((base as any).getPluginByName('TERRARIUM_MESH_PLUGIN')?.sampleCartographicElevation(lat, lon) ?? 0) * MERC_SIDE;
    }
    if (!solid) return height;
    const down = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 0, -1));
    const hit = pickPoint(down, null, base.group);
    return hit ? hit.distance / k : height;
  }, [camera, probe, raster, solid, store]);
  const schemes = useControlSchemes({ controlsRef, lastPivotRef, space: {
    far: 'env',
    offNadir: MAP_OFF_NADIR,
    verticalAt: (_, out) => out.copy(MAP_UP),
    heightAboveGround: () => heightAboveGround(true),
    lookedAt: () => lookedAt(),
    unitsPerMetre: () => mercScaleAt(camera.position.y),
  } });
  const { scheme, autoSwitch } = schemes;
  const content = useTilesContent({ loadArgs, tilesRef, pickScene, flat: true });
  const { markers, setMarkers } = content;
  const clearDepthHook = useMemo(makeClearDepthHook, []);
  useEffect(() => () => { clearDepthHook.geometry.dispose(); (clearDepthHook.material as THREE.Material).dispose(); }, [clearDepthHook]);
  useEffect(() => { invalidate(); }, [terrainBehind, content.errorTarget, invalidate]);

  const [baseArgs, baseExtra] = useMemo(() => {
    const [overlay = null, ...rest] = makeBasemapOverlays(basemap);
    const extra = rest.length ? { renderer: gl, overlays: rest } : null;
    if (raster) {
      const src = RASTER_TERRAINS[raster];
      return [{ url: src.url, maxZoom: src.maxZoom, terrainId: raster, tileDimension: src.tileSize, overlay, applyOverlayTexture: !!overlay, unlit: true, useRecommendedSettings: false }, extra];
    }
    return [overlay ? { overlay, projection: 'EPSG:3857', applyOverlayTexture: true, useRecommendedSettings: false } : null, extra];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap, raster]);

  const setBase = useCallback((t: any) => {
    baseRef.current = t ?? null;
    if (!t) return;
    t.group.scale.setScalar(MERC_SIDE);
    scaleOrthoError(t);
    t.group.updateMatrixWorld(true);
    // its own queue and cache (see GLOBE_PARSE_QUEUE): sharing the data's, a cloud's first tile waited behind ~120 of
    // the ground's, half a minute
    t.parseQueue = GLOBE_PARSE_QUEUE;
    t.lruCache = FLAT_LRU_CACHE;
  }, []);

  const setSolid = useCallback((t: any) => { baseRef.current = t; }, []);

  /** How near the ground and the point the map scheme goes, from the size of the data. (Orbit and the others have no such limit.) */
  const fitApproach = useCallback(() => {
    const c = controlsRef.current, r = sphereRef.current?.radius ?? Infinity;
    if (!c?.isEnvironmentControls) return;
    c.minDistance = THREE.MathUtils.clamp(r / 20, 0.005, 0.2);
    c.cameraRadius = THREE.MathUtils.clamp(r / 4, 0.01, 2);       // kept above the terrain, as on the globe
  }, []);

  /** Put the data on the map: each tile is there already (MapProjectionPlugin), a local scene goes to the Local Frame. */
  const place = useCallback(() => {
    const tiles = tilesRef.current;
    if (!tiles) return;
    const sphere = new THREE.Sphere();
    if (!(tiles as any).getBoundingSphere(sphere)) return;
    const { group } = tiles, lf = store.getState().localFrame;
    const projected = !!(tiles as any).getPluginByName('MAP_PROJECTION_PLUGIN')?.active;
    let k: number;
    if (projected) {
      k = mercScaleAt(sphere.center.y);
      group.matrix.makeTranslation(0, 0, lf.zOffset * k);
    } else {
      // its own frame is east, north, up already; the Mercator scale makes it as large as the map is there
      const at = toMap(lf.lon * THREE.MathUtils.DEG2RAD, lf.lat * THREE.MathUtils.DEG2RAD, lf.alt + lf.zOffset, new THREE.Vector3());
      k = mercScaleAt(at.y);
      group.matrix.makeScale(k, k, k).setPosition(at);
    }
    group.matrixAutoUpdate = false;
    group.userData.map = projected;                               // what the group holds: map metres, or the scene's own
    group.userData.scale = projected ? 1 : k;
    group.updateMatrixWorld(true);
    sphereRef.current = sphere.applyMatrix4(group.matrixWorld);
    lastSphereCenterRef.current = sphere.center.clone();
    setSmall(sphere.radius < 20);
    fitApproach();
    setPickScene(group);
    invalidate();
  }, [fitApproach, invalidate, store]);

  /** The whole map from above, north up. */
  const wholeMap = useCallback((cam: THREE.Camera) => {
    cam.position.set(0, 0, MERC_SIDE * 0.9);
    cam.quaternion.identity();
    cam.up.set(0, 0, 1);
    setOrthoScale(cam, MERC_SIDE * 0.9, store.getState().fov);
    cam.updateMatrixWorld();
    setControlsPivot(new THREE.Vector3(), true);
  }, [setControlsPivot, store]);

  /** Look at the data as the globe does: from the south, 35° above the horizon; a worldwide set is the whole map. */
  const frame = useCallback(() => {
    place();
    const s = sphereRef.current;
    if (!s) return;
    stopControlsMotion();
    viewSetRef.current = true;
    invalidate();
    if (s.radius > MERC_SIDE / 4) { wholeMap(camera); return; }
    const fovDeg = store.getState().fov, dist = (Math.max(s.radius, 0.01) / Math.sin(THREE.MathUtils.degToRad(fovDeg) / 2)) * 1.5, pitch = THREE.MathUtils.degToRad(35);
    camera.up.set(0, 0, 1);
    camera.position.copy(s.center).add(probe.set(0, -Math.cos(pitch) * dist, Math.sin(pitch) * dist));
    camera.lookAt(s.center);
    setOrthoScale(camera, dist, fovDeg);
    camera.updateMatrixWorld();
    setControlsPivot(s.center, true);
  }, [camera, invalidate, place, probe, setControlsPivot, stopControlsMotion, store, wholeMap]);

  // A local scene with no height of its own stands on the terrain at its anchor, or the terrain hides it. (The globe
  // measures it against the ground; here it is its origin that is put there.)
  const raise = useCallback(async () => {
    const tiles = tilesRef.current, st = store.getState(), { lon, lat, zOffset, alt } = st.localFrame;
    const under = raster ?? (solid && 'mapterhorn-ellipsoid');     // World Terrain and Google 3D: heights on the ellipsoid
    if (!tiles || tiles.group.userData.map || !under || zOffset !== 0 || alt !== 0 || st.zOffsetAutoByUser === false) return;
    const h = await sampleRasterTerrain(under, lon, lat);
    const now = store.getState().localFrame;
    if (h == null || !Number.isFinite(h) || tilesRef.current !== tiles || now.lon !== lon || now.lat !== lat || now.zOffset !== 0) return;
    st.setLocalFrame({ zOffset: +h.toFixed(2) });
    const before = sphereRef.current?.center.clone();
    place();
    if (!before) return;
    const up = probe.subVectors(sphereRef.current!.center, before);   // the view rises with it
    camera.position.add(up);
    camera.updateMatrixWorld();
    setControlsPivot(sphereRef.current!.center, true);
  }, [camera, place, probe, raster, solid, setControlsPivot, store]);

  /** The map scheme tilts no closer than 9° to the horizon: a shallower view (Orbit allows them) keeps its own tilt. */
  const keepTilt = useCallback((c: any, cam: THREE.Camera) => {
    const tilt = Math.acos(THREE.MathUtils.clamp(-cam.getWorldDirection(probe).z, -1, 1));
    c.maxAltitude = THREE.MathUtils.clamp(tilt + 1e-3, 0.45 * Math.PI, Math.PI / 2);
  }, [probe]);

  // Controls that just mounted (another scheme, the other camera) take over the view as it is. OrbitControls aims the
  // camera at the origin as soon as it is made, so the view is noted here, before the controls render, and put back.
  const viewRef = useRef<{ scheme: string; camera: THREE.Camera; position: THREE.Vector3; quaternion: THREE.Quaternion; taken?: boolean } | null>(null);
  const formerRef = useRef(scheme);
  if (viewRef.current?.scheme !== scheme || viewRef.current.camera !== camera) {
    formerRef.current = viewRef.current?.scheme as typeof scheme ?? scheme;
    viewRef.current = { scheme, camera, position: camera.position.clone(), quaternion: camera.quaternion.clone() };
  }
  const takeOver = useCallback(() => {
    const c = controlsRef.current;
    if (!c) return;
    camera.up.copy(MAP_UP);                                       // the map's up is +Z everywhere
    // zooming out stops with the map still in view (an orthographic Trackball compares its zoom with maxDistance squared)
    if ('maxDistance' in c) c.maxDistance = 'dynamicDampingFactor' in c && (camera as any).isOrthographicCamera ? Math.sqrt(1 / MERC_SIDE) : 2 * MERC_SIDE;
    if ('minZoom' in c) c.minZoom = 1 / MERC_SIDE;
    if (c.isEnvironmentControls) { c.up.copy(MAP_UP); c.fallbackPlane?.normal.copy(MAP_UP); }   // no globe: a fixed up and a ground plane
    const view = viewRef.current!, switched = formerRef.current !== scheme, fresh = !view.taken;
    view.taken = true;
    if (fresh && viewSetRef.current && !startRef.current && (switched || c.target)) {
      camera.position.copy(view.position);
      camera.quaternion.copy(view.quaternion);
      camera.updateMatrixWorld();
      // Orbit and Trackball aim at their target: the point in the middle of the screen, or the view would turn
      const ahead = camera.getWorldDirection(new THREE.Vector3());
      const pivot = (!switched && lastPivotRef.current) || lookedAt() || camera.position.clone().addScaledVector(ahead, Math.max(Math.abs(heightAboveGround()), 10) * 2 * mercScaleAt(camera.position.y));
      setControlsPivot(pivot, true);
    }
    invalidate();
    if (!c.isEnvironmentControls) return;
    fitApproach();
    if (fresh && switched) keepTilt(c, camera);
    installFilteredRaycast(c, () => tilesRef.current?.group ?? null, () => navSceneRef.current);   // the globe's picking rule
    installRelativeZoomLimits(c);
    // The controls keep the camera above what is under it. Not above a coarse tile that stands in for the ground until
    // its children load: the zoom 1 tile is 270 m up at a seaside, and the camera stayed there, off the dataset. (On
    // the globe such a tile cuts under the surface.)
    if (!c.__settledGround) {
      const below = c._getPointBelowCamera.bind(c);
      c.__settledGround = true;
      c._getPointBelowCamera = (...args: any[]) => {
        const hit = below(...args), base = baseRef.current;
        if (!hit?.onTerrain || !base) return hit;
        for (const tile of base.visibleTiles as Set<any>) {
          let o = hit.object;
          while (o && o !== tile.engineData.scene) o = o.parent;
          if (o) return tile.children.length && tile.traversal.error > base.errorTarget ? null : hit;
        }
        return hit;
      };
    }
  }, [camera, fitApproach, heightAboveGround, invalidate, keepTilt, lastPivotRef, lookedAt, scheme, setControlsPivot]);
  // Orbit, Trackball and Fly are there at once; the environment controls hand themselves over in a later effect
  useLayoutEffect(takeOver, [takeOver, navScene]);
  useEffect(() => { if (controlsRef.current?.isEnvironmentControls) takeOver(); }, [takeOver, navScene]);

  useEffect(() => {
    if ('fov' in camera) { (camera as THREE.PerspectiveCamera).fov = fov; (camera as THREE.PerspectiveCamera).updateProjectionMatrix(); }
    invalidate();
  }, [fov, camera, invalidate]);

  // The globe's view, or the whole map from above when there is neither that nor data: once, on the first frame with
  // the camera and the controls in place, before the controls' update (-1).
  useFrame(({ camera: cam }) => {
    const s = startRef.current;
    if ((!s && viewSetRef.current) || cam !== camera || !controlsRef.current || !!(cam as any).isOrthographicCamera !== ortho) return;
    startRef.current = null;
    viewSetRef.current = true;
    if (!s) { wholeMap(cam); return; }
    setControlsPivot(applyOnMap(s.view, cam), true);
    if (controlsRef.current.isEnvironmentControls) keepTilt(controlsRef.current, cam);
  }, -2);

  useFrame(() => {
    const c = controlsRef.current;
    if (!c || !viewSetRef.current || startRef.current) return;
    if (c.target) (lastPivotRef.current ??= new THREE.Vector3()).copy(c.target);
    // Fly: half the height above the ground in a second, as on the globe
    else if ('movementSpeed' in c) c.movementSpeed = Math.max(heightAboveGround(), 2) * 0.5 * mercScaleAt(camera.position.y);
    autoSwitch();
  });

  useEffect(() => drawOrthoFromNear(scene, () => ({ map: { side: MERC_SIDE } })), [scene]);

  // Clip planes. EnvironmentControls never sets them (GlobeControls does, from the globe's horizon), so the flat map
  // drew with whatever the globe had left on the camera: after a zoomed-out globe, a near plane 14,000 km away and an
  // empty map. Set here every frame, before the tiles cull with them (priority 0): near from the height above the map
  // and the distance to the pivot, far at the map's farthest corner (the depth buffer is logarithmic in perspective,
  // so that range costs no precision); for an orthographic camera see lib/orthoClip.ts.
  const fitClip = useCallback((cam: THREE.Camera) => {
    if ((cam as THREE.OrthographicCamera).isOrthographicCamera) {
      fitOrthoClip(cam as THREE.OrthographicCamera, { map: { side: MERC_SIDE } }, sphereRef.current, controlsRef.current?.target ?? null);
      return;
    }
    const p = cam as THREE.PerspectiveCamera;
    const c = controlsRef.current;
    const at: THREE.Vector3 | null = c?.target ?? (c?.getPivotPoint ? c.getPivotPoint(probe) : lastSphereCenterRef.current);
    const pivot = at ? at.distanceTo(p.position) : Infinity;
    const near = THREE.MathUtils.clamp(Math.min(pivot, Math.max(Math.abs(p.position.z), 1)) * 2e-4, CLOSEST / 10, 1000);
    const s = sphereRef.current;
    const far = 1.01 * Math.max(Math.hypot(Math.abs(p.position.x) + MERC_SIDE / 2, Math.abs(p.position.y) + MERC_SIDE / 2, p.position.z),
      s ? s.center.distanceTo(p.position) + s.radius : 0);
    if (Math.abs(p.near - near) > near * 0.05 || Math.abs(p.far - far) > far * 0.005) { p.near = near; p.far = far; p.updateProjectionMatrix(); }
  }, [probe]);
  useFrame(({ camera: cam }) => fitClip(cam), -0.5);

  // devtools / headless inspection, with or without a tileset
  const sceneHandleRef = useRef<ProjectionHandle | null>(null);
  useEffect(() => {
    (window as any).tiles3dtr = { flat: true, get tiles() { return tilesRef.current; }, base: () => baseRef.current, get camera() { return controlsRef.current?.camera ?? camera; }, invalidate, store: useViewerStore, controls: () => controlsRef.current, sphere: () => sphereRef.current, handle: () => sceneHandleRef.current, flight };
  }, [camera, invalidate]);

  /** A point of the ground on the map, the data's Z offset included. */
  const onMap = (lon: number, lat: number, h: number) => toMap(THREE.MathUtils.degToRad(lon), THREE.MathUtils.degToRad(lat), h, new THREE.Vector3());
  /** Above lon/lat, north up: `range` over `alt`, `groundAt` over the ground. */
  const flyAbove = (lon: number, lat: number, alt: number, range: number, groundAt = range) => {
    const at = onMap(lon, lat, alt), k = mercScaleAt(at.y);
    stopControlsMotion();
    camera.position.copy(at); camera.position.z += range * k;
    camera.quaternion.identity();
    camera.up.set(0, 0, 1);
    setOrthoScale(camera, groundAt * k, store.getState().fov);
    camera.updateMatrixWorld();
    viewSetRef.current = true;
    startRef.current = null;
    at.z = Math.min(at.z, camera.position.z - groundAt * k);
    setControlsPivot(at, true);
    invalidate();
  };
  /** Frame a dataset from its bounding sphere: 3 radii out, 35° down, on the heading the view has. */
  const flyToSphere = (lon: number, lat: number, height: number, radius: number, nearest = 150) => {
    const center = onMap(lon, lat, height).applyMatrix4(tilesRef.current?.group.userData.map ? tilesRef.current.group.matrixWorld : new THREE.Matrix4());
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    if (Math.abs(ahead.z) > 0.95) ahead.set(0, 1, 0).applyQuaternion(camera.quaternion);   // from above: what is up on screen
    ahead.z = 0;
    ahead.normalize();
    const range = Math.max(nearest, radius * 3) * mercScaleAt(center.y), pitch = THREE.MathUtils.degToRad(35);
    stopControlsMotion();
    viewSetRef.current = true;
    startRef.current = null;
    animateCameraTo(center.clone().addScaledVector(ahead, -range * Math.cos(pitch)).add(probe.set(0, 0, range * Math.sin(pitch))), center, 1200);
  };
  /** The compass: from above (Z), the heading kept, or 35° down from the side clicked, as far from what is on screen as now. */
  const lookFrom = (axis: THREE.Vector3) => {
    if (axis.z < 0) return;                                       // from under the ground
    const raycaster = new THREE.Raycaster();
    setRayFromCamera(raycaster, new THREE.Vector2(0, 0), camera);
    const at = pickPoint(raycaster, tilesRef.current?.group ?? null, navSceneRef.current)?.point.clone() ?? mapPoint(raycaster.ray)?.clone();
    if (!at) return;
    const pitch = THREE.MathUtils.degToRad(35), dir = axis.z > 0 ? MAP_UP.clone() : axis.clone().normalize().multiplyScalar(Math.cos(pitch)).setZ(Math.sin(pitch));
    stopControlsMotion();
    animateCameraTo(at.clone().addScaledVector(dir, camera.position.distanceTo(at)), at, 700, orthoSpan(camera) ?? undefined);
  };
  /** The camera as a pose on Earth (lib/cameraPose.ts): its place and its height there, its orientation to north and up. */
  const getPose = (): CameraPose => {
    const { x, y, z } = camera.position, half = MERC_SIDE / 2;
    const { lon, lat } = mercLonLat(THREE.MathUtils.euclideanModulo(x + half, MERC_SIDE) - half, THREE.MathUtils.clamp(y, -half, half));
    const enu = WGS84_ELLIPSOID.getEastNorthUpFrame(lat, lon, z / mercScaleAt(y), new THREE.Matrix4());
    const p = new THREE.Vector3().setFromMatrixPosition(enu);
    const d = camera.getWorldDirection(new THREE.Vector3()).transformDirection(enu), u = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).transformDirection(enu);
    return ecefToPose([p.x, p.y, p.z], [d.x, d.y, d.z], [u.x, u.y, u.z]);
  };
  const setPose = (pose: CameraPose) => {
    const { direction, up } = poseToEcef(pose);
    const at = onMap(pose.lon, pose.lat, pose.height);
    const enu = WGS84_ELLIPSOID.getEastNorthUpFrame(THREE.MathUtils.degToRad(pose.lat), THREE.MathUtils.degToRad(pose.lon), pose.height, new THREE.Matrix4()).invert();
    const z = new THREE.Vector3(...direction).transformDirection(enu).negate(), y = new THREE.Vector3(...up).transformDirection(enu);
    stopControlsMotion();
    camera.position.copy(at);
    camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
    camera.up.set(0, 0, 1);
    camera.updateMatrixWorld();
    const ground = mapPoint(new THREE.Ray(at, z.clone().negate())) ?? at.clone().addScaledVector(z, -Math.max(at.z, 100));
    setOrthoScale(camera, at.distanceTo(ground), store.getState().fov);
    viewSetRef.current = true;
    startRef.current = null;
    setControlsPivot(ground, true);
    invalidate();
  };

  // A page opened straight on the flat map places the camera before the map's own camera and controls exist: that call
  // waits here for the first frame with both (placed at once, it moved the canvas's default camera, then thrown away).
  const placing = { flyToSphere, flyAbove, setPose };
  const readyRef = useRef(false);
  const earlyRef = useRef<(() => void) | null>(null);
  const placingRef = useRef(placing);
  placingRef.current = placing;
  const whenReady = <K extends keyof typeof placing>(name: K, ...args: Parameters<(typeof placing)[K]>) => {
    const go = () => (placingRef.current[name] as (...a: unknown[]) => void)(...args);
    if (readyRef.current) go(); else { earlyRef.current = go; invalidate(); }
  };
  useFrame(({ camera: cam }) => {
    if (readyRef.current || cam !== camera || !controlsRef.current || !!(cam as any).isOrthographicCamera !== ortho) return;
    readyRef.current = true;
    earlyRef.current?.();
    earlyRef.current = null;
  }, -2.5);

  useImperativeHandle(ref, () => {
    const say = (what: string) => store.getState().setStatus(`${what}: on the globe only. Turn off Flat map to use it.`);
    const handle: any = {
      autoZoomToTileset() { frame(); void raise(); },
      flyToSphere: (...a: Parameters<typeof flyToSphere>) => whenReady('flyToSphere', ...a),
      flyToCity: (lon: number, lat: number, height: number) => whenReady('flyAbove', lon, lat, height, 800, height + 800),   // the camera's height, as on the globe
      flyToLocalFrame: (lon: number, lat: number, alt: number, range: number) => whenReady('flyAbove', lon, lat, alt, range),
      applyLocalFrame(lon: number, lat: number, alt: number, range: number) { place(); flyAbove(lon, lat, alt, range); },
      applyZOffset: () => place(),
      setDatasetMarkers: (list: DatasetMarker[] | null) => setMarkers(list),
      setDatasetStyle: content.setDatasetStyle,
      datasetsInView: (list: DatasetMarker[], minFraction: number) => datasetsInView3d(list, camera, tilesRef.current?.group.matrixWorld ?? null, minFraction, true),
      fitPointHeights: content.fitPointHeights,
      applyPointShading: content.applyEffects,
      setPointSize: (px: number) => store.getState().setPointSize(px),
      setDebugMode: (mode: any) => store.getState().setDebugMode(mode),
      setMaxSSE: (v: number | null) => store.getState().setMaxSSE(v),
      toggleAssetVisible: (show: boolean) => store.getState().setAssetVisible(show),
      setOrtho: (on: boolean) => store.getState().setOrtho(on),
      setFov: (deg: number) => store.getState().setFov(deg),
      setControlMode: (mode: any) => store.getState().setControlMode(mode),
      captureView() {
        if (startRef.current) return startRef.current.view;
        camera.updateMatrixWorld();
        const raycaster = new THREE.Raycaster();
        setRayFromCamera(raycaster, new THREE.Vector2(0, 0), camera);
        // past the map's edge, its plane; looking at the sky, the ground under the camera
        const target = pickPoint(raycaster, tilesRef.current?.group ?? null, navScene)?.point ?? mapPoint(raycaster.ray) ?? new THREE.Vector3(camera.position.x, camera.position.y, 0);
        return viewFromMap(camera, target);
      },
      settled: () => !startRef.current && idle(baseRef.current, true) && idle(loadArgs ? tilesRef.current : null),
      getCameraPose: getPose,
      setCameraPose: (pose: CameraPose) => whenReady('setPose', pose),
      useCurrentView() { const p = getPose(); return { lon: p.lon, lat: p.lat, alt: p.height, range: 200 }; },
      snapToGround: () => Promise.resolve('Snap to ground: on the globe only. Turn off Flat map to use it.'),
      setCropToView() { say('Crop from the view'); return null; },
      showCropGizmo() { say('Crop gizmo'); return false; },
      showTilesetGizmo() { say('Transform gizmo'); },
      getExtractMatrix: () => null,
      getTilesetPlacement: () => null,
      setTilesetPlacement: () => false,
    };
    // the rest (imagery, terrain) is read from the store
    return (sceneHandleRef.current = new Proxy(handle, { get: (t, p) => (p in t ? t[p] : () => undefined) }) as ProjectionHandle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, place, raise, camera, navScene, baseArgs, loadArgs, animateCameraTo, setControlsPivot, stopControlsMotion, content.setDatasetStyle, content.fitPointHeights, content.applyEffects]);

  return (
    <>
      {/* as on the globe */}
      <ambientLight intensity={0.6 * Math.PI} />
      <directionalLight position={[1, -2, 3]} intensity={0.4 * Math.PI} />
      <group ref={setNavScene}>
        {ground === 'cesium' ? (
          <TerrainGlobe flat basemap={basemap} gl={gl} onTiles={setSolid} />
        ) : ground === 'google' ? (
          <GoogleGlobe flat ktxLoader={content.ktxLoader} onTiles={setSolid} />
        ) : baseArgs && (raster ? (
          <TilesRendererR3F key={`${basemap}|${raster}`} ref={setBase} errorTarget={2}
            onLoadModel={(e: any) => { if (!(baseArgs as any).overlay) e.scene.traverse((o: any) => { if (o.isMesh && o.material?.color) o.material.color.setRGB(0, 0, 0); }); }}>
            <TilesPlugin plugin={MercatorTerrainPlugin as any} args={baseArgs as any} />
            {baseExtra && <TilesPlugin plugin={ImageOverlayPlugin as any} args={baseExtra as any} />}
          </TilesRendererR3F>
        ) : (
          <TilesRendererR3F key={basemap} ref={setBase} errorTarget={2}>
            <TilesPlugin plugin={GeneratedSurfacePlugin as any} args={baseArgs as any} />
            {baseExtra && <TilesPlugin plugin={ImageOverlayPlugin as any} args={baseExtra as any} />}
          </TilesRendererR3F>
        ))}
        {loadArgs && (
          <TilesRendererR3F
            key={loadArgs.url}
            ref={(t: any) => { content.setTiles(t ?? null); scaleOrthoError(t); }}
            url={content.tilesUrl}
            errorTarget={content.errorTarget}
            loadSiblings={false}
            onLoadRootTileset={() => {
              content.onRoot();
              if (!loadArgs.skipAutoFrame && !(start && start.url === loadArgs.url)) frame();
              else place();
              void raise();
            }}
            onLoadModel={content.onLoadContentModel}
            onLoadError={(e: any) => {
              if (e.tile) return;                                  // one tile of many: see the globe's
              store.getState().showError(`Failed to load tileset:\n${e.error?.message || String(e.error) || 'unknown error'}`);
              store.getState().setStatus('Load failed.');
            }}
          >
            <ContentPlugins url={loadArgs.url} tilesRef={tilesRef} {...content.plugins} flat />
          </TilesRendererR3F>
        )}
      </group>
      {terrainBehind && <primitive object={clearDepthHook} />}
      {scheme === 'env' && <EnvironmentControls ref={controlsRef} scene={navScene ?? undefined} enableDamping dampingFactor={0.05} adjustHeight={!!(raster || solid) && !small} enableDoubleTapZoom={false} />}
      <GroundSchemes controlsRef={controlsRef} schemes={schemes} />
      <CameraTransition
        mode={ortho ? 'orthographic' : 'perspective'}
        onBeforeToggle={(manager: any) => {
          // the scale to keep is the one at the point in the middle of the screen
          const cam: THREE.Camera = manager.camera, at = controlsRef.current?.target ?? lookedAt(cam);
          if (at) manager.fixedPoint.copy(at);
          else manager.fixedPoint.copy(cam.position).addScaledVector(cam.getWorldDirection(new THREE.Vector3()), Math.max(Math.abs(cam.position.z), 100));
          manager.syncCameras();
          fitClip(manager.perspectiveCamera);
          fitClip(manager.orthographicCamera);
        }}
      />
      {markers && markers.length > 0 && (
        <ThreeDatasetMarkers flat list={markers} tilesRef={tilesRef} tooltip={tooltip} loadedRef={content.loadedRef} onPick={(d) => {
          flyToSphere(...datasetFocus(d));
          store.getState().setStatus(`${d.name}${d.project ? ` — ${d.project}` : ''} [${d.format}]`);
          store.setState({ pickedDataset: d });
        }} />
      )}
      <Compass renderPriority={imageAdjusting ? 2 : 1} onAxis={lookFrom} />
    </>
  );
});

const ThreeDTRjsViewer = forwardRef<ViewerHandle, Props>(function ThreeDTRjsViewer({ visible }, ref) {
  const [loadArgs, setLoadArgs] = useState<LoadArgs>(null);
  // ?projection=3857: the flat Web Mercator map (FlatMapScene above) instead of the globe
  const [{ projection }] = useUrlState();
  const flatMap = projection === '3857';
  const sceneRef = useRef<ViewerHandle | null>(null);
  const rootRef = useRef<RootState | null>(null);
  const { shown, stillRef } = useProjectionSwitch<NonNullable<StartView>>({
    flat: flatMap, visible, root: rootRef,
    capture: () => { const view = (sceneRef.current as ProjectionHandle | null)?.captureView?.(); return view ? { view, url: loadArgs?.url } : null; },
    settled: () => (sceneRef.current as ProjectionHandle | null)?.settled?.() ?? false,
  });
  // The Scene lives inside <Canvas>, which mounts its children a few frames AFTER this component.
  // A call made in between — a preset pill's flyToCity right after load(), markers pushed on the first
  // render — used to hit a null ref and vanish (the Angkor pills then stayed on the whole globe). Calls
  // that must not be lost wait here until the Scene's handle arrives.
  const sceneQueue = useRef<((h: ViewerHandle) => void)[]>([]);
  const whenScene = useCallback((f: (h: ViewerHandle) => void) => {
    if (sceneRef.current) f(sceneRef.current);
    else sceneQueue.current.push(f);
  }, []);
  const mosaicRef = useRef<{ markers: DatasetMarker[] | null; style: DatasetStyle | null }>({ markers: null, style: null });
  const setSceneRef = useCallback((h: ViewerHandle | null) => {
    sceneRef.current = h;
    if (!h) return;
    const q = sceneQueue.current;
    sceneQueue.current = [];
    // a scene mounting (the globe or the flat map, on a toggle) has the mosaic's markers and style from the one before
    h.setDatasetMarkers?.(mosaicRef.current.markers);
    if (mosaicRef.current.style) h.setDatasetStyle?.(mosaicRef.current.style);
    for (const f of q) f(h);
  }, []);
  const tooltipRef: TooltipChannel = useRef(null);

  useImperativeHandle(ref, (): ViewerHandle => ({
    load(url, type, opts) { setLoadArgs({ url, type, sseOverride: opts?.sseOverride, skipAutoFrame: opts?.skipAutoFrame }); },
    setBasemap: (...a) => sceneRef.current?.setBasemap(...a),
    setTerrainMode: (...a) => sceneRef.current?.setTerrainMode(...a),
    setMaxSSE: (...a) => sceneRef.current?.setMaxSSE(...a),
    toggleAssetVisible: (...a) => sceneRef.current?.toggleAssetVisible(...a),
    setOrtho: (...a) => sceneRef.current?.setOrtho(...a),
    setDebugMode: (...a) => sceneRef.current?.setDebugMode(...a),
    applyPointShading: () => sceneRef.current?.applyPointShading(),
    applyShading: (...a) => sceneRef.current?.applyShading(...a),
    setFov: (...a) => sceneRef.current?.setFov(...a),
    flyToLocalFrame: (...a) => sceneRef.current?.flyToLocalFrame(...a),
    applyLocalFrame: (...a) => sceneRef.current?.applyLocalFrame(...a),
    applyZOffset: (...a) => sceneRef.current?.applyZOffset(...a),
    loadIonAsset: (...a) => sceneRef.current?.loadIonAsset(...a),
    toggleCollision: (...a) => sceneRef.current?.toggleCollision(...a),
    useCurrentView: () => sceneRef.current?.useCurrentView() ?? null,
    setCropToView: () => sceneRef.current?.setCropToView() ?? null,
    getExtractMatrix: () => sceneRef.current?.getExtractMatrix() ?? null,
    flyToCity: (...a) => whenScene((h) => h.flyToCity(...a)),
    getCameraPose: () => sceneRef.current?.getCameraPose?.() ?? null,
    setCameraPose: (...a) => whenScene((h) => h.setCameraPose?.(...a)),
    autoZoomToTileset: () => sceneRef.current?.autoZoomToTileset(),
    setDatasetMarkers: (list) => { mosaicRef.current.markers = list; sceneRef.current?.setDatasetMarkers?.(list); },
    setDatasetStyle: (style) => { mosaicRef.current.style = style; sceneRef.current?.setDatasetStyle?.(style); },
    snapToGround: () => sceneRef.current?.snapToGround?.() ?? Promise.resolve('3DTRjs scene not ready.'),
    flyToSphere: (...a) => whenScene((h) => h.flyToSphere?.(...a)),
    datasetsInView: (list, f) => sceneRef.current?.datasetsInView?.(list, f) ?? [],
    setControlMode: (...a) => sceneRef.current?.setControlMode?.(...a),
    fitPointHeights: () => sceneRef.current?.fitPointHeights?.() ?? false,
    setPointSize: (...a) => sceneRef.current?.setPointSize?.(...a),
    showCropGizmo: () => sceneRef.current?.showCropGizmo?.() ?? false,
    hideCropGizmo: () => sceneRef.current?.hideCropGizmo?.(),
    showTilesetGizmo: () => sceneRef.current?.showTilesetGizmo?.(),
    hideTilesetGizmo: () => sceneRef.current?.hideTilesetGizmo?.(),
    getTilesetPlacement: () => sceneRef.current?.getTilesetPlacement?.() ?? null,
    setTilesetPlacement: (p) => sceneRef.current?.setTilesetPlacement?.(p) ?? false,
  }), [whenScene]);

  return (
    <div style={{ position: 'absolute', inset: 0, visibility: visible ? 'visible' : 'hidden' }}>
      {/* frameloop="demand": R3F's default ('always') redraws every single display refresh forever,
          whether or not anything changed — the actual source of the "constantly slow" feeling, not
          React re-renders (already fixed via useThree selectors above). Every piece in this scene
          (TilesRenderer's 'needs-render'/'needs-update' events, GlobeControls/EnvironmentControls/
          OrbitControls' 'change'/'start'/'end' events, CameraTransition's own animation loop) already
          calls invalidate() itself when it has something new to draw — that's what makes demand mode
          safe here instead of freezing mid-load or mid-orbit. */}
      {/* `flat`: R3F's Canvas defaults to ACESFilmicToneMapping (its own opinionated default, not a
          three.js default) — a nonlinear rolloff that visibly darkens/desaturates vertex colors and
          textures with no on-screen control for it. Point clouds/splats especially carry final,
          already-correct sRGB color data (not HDR meant for filmic tone mapping) and just looked dim
          compared to the identical data in Cesium (which does no such tone mapping) — this is the
          "hidden brightness multiplier" affecting potree/COPC/mesh content alike. */}
      <Canvas frameloop="demand" flat camera={{ fov: 60, near: 0.1, far: 1e8, position: [0, 0, 1e7] }} gl={{ logarithmicDepthBuffer: true }} onCreated={(s) => { rootRef.current = s; }}>
        {shown.flat ? (
          <FlatMapScene key="flat" ref={setSceneRef} loadArgs={loadArgs} tooltip={tooltipRef} start={shown.start} />
        ) : (
          <Scene key="globe" ref={setSceneRef} loadArgs={loadArgs} tooltip={tooltipRef} start={shown.start} />
        )}
        <ThreeImageAdjust />
      </Canvas>
      <canvas ref={stillRef} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'none', pointerEvents: 'none' }} />
      <DatasetTooltip channel={tooltipRef} visible={visible} />
    </div>
  );
});

export default ThreeDTRjsViewer;
