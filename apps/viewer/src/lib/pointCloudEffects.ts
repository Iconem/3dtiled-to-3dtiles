/**
 * 3d-tiles-renderer's PointCloudEffectsPlugin (point shape, EDL, and since 0.5.5 Potree's adaptive point size for
 * implicit ADD octrees) with two changes:
 *
 * - The viewer's sizes are kept. With adaptive size off, the plugin puts back each octree material's size as it was
 *   loaded (the glTF's 1 px) whenever any of its settings changes (shape, EDL, min/max size). The viewer sizes those
 *   points itself (fixed px or the tile's spacing, see applyPointSize in ThreeDTRjsViewer), so the size it set, kept
 *   in `material.userData.viewerSize`, wins.
 * - Points of a nested renderer are left to their own plugin. A native mosaic leaf (lib/nativeLeaves.ts) holds the
 *   groups of child renderers: a change of setting walks into them, and 0.5.5 throws on a material it did not load.
 *
 * `withMapScale` is for both this plugin and lib/potreePlugin.ts: the octree's sizes are metres, so on the flat map
 * they are multiplied by the Mercator scale of the tile (lib/mapProjection.ts; 1 on the globe).
 */
import { PointCloudEffectsPlugin as BasePointCloudEffectsPlugin } from '3d-tiles-renderer/plugins';
import { mapScaleOf } from './mapProjection';

export const withMapScale = (Base: any) => class extends Base {
  constructor(options?: any) { super(options); }
  processTileModel(scene: any, tile: any) {
    super.processTileModel(scene, tile);
    const k = mapScaleOf(tile);
    if (k === 1) return;
    scene.traverse((o: any) => {
      if (!o.isPoints) return;
      o.material.userData.mapScale = k;
      if (o.material.activeNodes) o.material.size *= k;
    });
  }
  _applyToMaterial(material: any) {
    super._applyToMaterial(material);
    if (material.activeNodes) material.size *= material.userData.mapScale ?? 1;
  }
};

export type ViewerPointSize = { size: number; sizeAttenuation: boolean };

/** Records the size the viewer gave a points material, so the plugin keeps it (see above). */
export function setViewerPointSize(material: any, size: number, sizeAttenuation: boolean) {
  material.userData.viewerSize = { size, sizeAttenuation } satisfies ViewerPointSize;
  material.size = size;
  if (material.sizeAttenuation !== sizeAttenuation) {
    material.sizeAttenuation = sizeAttenuation;
    material.needsUpdate = true;
  }
}

export class PointCloudEffectsPlugin extends (withMapScale(BasePointCloudEffectsPlugin) as any) {
  constructor(options?: Record<string, unknown>) {
    super(options);
  }

  _applyToMaterial(material: any) {
    if (!this._materialInfo.has(material)) return;
    super._applyToMaterial(material);
    const own: ViewerPointSize | undefined = material.userData?.viewerSize;
    if (own && !material.activeNodes) setViewerPointSize(material, own.size, own.sizeAttenuation);
  }
}
