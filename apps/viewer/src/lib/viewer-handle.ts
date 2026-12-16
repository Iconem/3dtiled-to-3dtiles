import type { AssetType } from './formats';
import type { DatasetMarker } from './aggregate';
import type { DatasetStyle } from './datasetStyle';
import type { BasemapId } from './basemaps';
import type { TerrainMode } from './terrainModes';
import type { CameraPose } from './cameraPose';
import type { DecomposedPlacement, Placement } from '../../../../packages/core/placement.js';

/**
 * Renderer-agnostic contract both CesiumViewer and ThreeDTRjsViewer implement via
 * useImperativeHandle — TopBar/Sidebar call these without knowing which renderer is mounted.
 */
export interface ViewerHandle {
  // skipAutoFrame: the caller is about to issue its OWN flyToCity() right after this — set true so
  // the renderer's normal "auto-frame camera on the newly-loaded tileset's bounds" behavior doesn't
  // race against it. Both renderers fire their auto-frame asynchronously once the tileset.json fetch
  // resolves, which can land AFTER (and override) an immediately-issued flyToCity — the actual bug
  // behind "Berlin/Washington pills don't zoom to their own location" (all Bing city pills load the
  // SAME global tileset URL, so the auto-frame target is the whole-world bounding sphere, not the city).
  load(url: string, type: AssetType, opts?: { sseOverride?: number | null; skipAutoFrame?: boolean }): void;
  setBasemap(id: BasemapId): void;
  setTerrainMode(mode: TerrainMode): void;
  /** Draw the globe (terrain/ellipsoid) at all; the loaded tileset is untouched. 3DTRjs reads the store. */
  setGlobeVisible?(visible: boolean): void;
  setMaxSSE(v: number | null): void;
  toggleAssetVisible(show: boolean): void;
  setOrtho(on: boolean): void;
  /** 'cells': outlines of the tileset's own declared tiles; 'tiles': the renderer's full debug view. */
  setDebugMode(mode: 'off' | 'cells' | 'tiles'): void;
  /** Re-apply the store's point-cloud shading (size, adaptive sizing, shape, EDL) to the loaded tileset. */
  applyPointShading(): void;
  applyShading(shadeless: boolean, brightness: number): void;
  setFov(deg: number): void;
  flyToLocalFrame(lon: number, lat: number, alt: number, range: number): void;
  applyLocalFrame(lon: number, lat: number, alt: number, range: number): void;
  applyZOffset(v: number): void;
  loadIonAsset(assetId: number, token: string, isSplat: boolean): void;
  toggleCollision(enabled: boolean): void;
  useCurrentView(): { lon: number; lat: number; alt: number; range: number } | null;
  setCropToView(): [number, number, number, number, number, number] | null; // w,s,minH,e,n,maxH
  getExtractMatrix(): number[] | null;
  flyToCity(lon: number, lat: number, height: number): void;
  /** Where the camera is on the globe and how it looks (cameraPose.ts); null off a globe (a local scene) or before the viewer exists. */
  getCameraPose?(): CameraPose | null;
  /** Put the camera exactly there. Like flyToCity, it may be called right after load(): pass skipAutoFrame to load(). */
  setCameraPose?(pose: CameraPose): void;
  autoZoomToTileset(): void;
  // Aggregate mosaics (optional — both renderers implement them; callers fall back when absent).
  /** Show one "there is data here" marker per dataset, or clear them with null. */
  setDatasetMarkers?(list: DatasetMarker[] | null): void;
  /**
   * Hide and/or tint datasets of the loaded mosaic in place (by their tile metadata id) — the picker's
   * show/hide and colour modes, without reloading the tileset. null restores everything.
   */
  setDatasetStyle?(style: DatasetStyle | null): void;
  /** Frame a dataset from its bounding sphere (degrees, metres). */
  /** `nearest`: how close the camera may come, in metres (150 unless told otherwise). */
  flyToSphere?(lon: number, lat: number, height: number, radius: number, nearest?: number): void;
  /**
   * Ids of the datasets whose bounds are inside the view frustum AND span at least `minFraction` of
   * the viewport height — i.e. the ones that are, or are about to be, actually rendering.
   */
  datasetsInView?(list: DatasetMarker[], minFraction: number): string[];
  /**
   * Move the loaded tileset vertically onto the active terrain: sample the dataset's own surface and
   * the terrain on a grid around its centre and apply the difference as the Z offset. Resolves to a
   * status line.
   */
  snapToGround?(): Promise<string>;
  // 3DTRJS-only — no-ops on CesiumViewer.
  setControlMode?(mode: 'auto' | 'globe' | 'orbit' | 'env' | 'trackball' | 'fly'): void;
  /** Colour by height: refit the ramp to the points loaded now. False when there are none. */
  fitPointHeights?(): boolean;
  setPointSize?(px: number): void;
  showCropGizmo?(): boolean;
  hideCropGizmo?(): void;
  showTilesetGizmo?(): void;
  hideTilesetGizmo?(): void;
  /** Where the loaded tileset stands now, after the local frame, the Z offset and the transform gizmo; null before a load. */
  getTilesetPlacement?(): TilesetPlacement | null;
  /**
   * Put the tileset at these five numbers (the ones getTilesetPlacement reads). A tilt or a scale by axis the gizmo
   * gave is kept on top. False when the source takes no placement (it is georeferenced by its own data).
   */
  setTilesetPlacement?(p: Placement): boolean;
}

/** The loaded tileset's placement, as the transform gizmo left it (lib/…/core/placement.js). */
export interface TilesetPlacement {
  /** The five numbers `/stream` takes, with how far the matrix is from them; null for a source georeferenced by its own data. */
  numbers: DecomposedPlacement | null;
  /** The viewer's own matrix on the tileset (column-major), to burn into a root. */
  matrix: number[];
  /** Has it been moved at all (is the matrix not the identity). */
  moved: boolean;
  /** Bounding sphere of the tileset in its own frame, [x, y, z, radius]; null when unknown. */
  sphere: number[] | null;
  geometricError: number;
  /** The loaded URL when it is a `/stream` one that takes placement parameters; null otherwise. */
  streamUrl: string | null;
  /** The loaded URL. */
  url: string;
}
