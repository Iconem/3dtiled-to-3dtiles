/**
 * The viewer's PointCloudEffectsPlugin: the vendored copy of 3DTilesRendererJS PR #1792 (point shape,
 * EDL, and Potree's adaptive point size for implicit ADD octrees, from an active-nodes texture), shared
 * with the Potree lab. When #1792 is released, import the base class from '3d-tiles-renderer/plugins'
 * and delete src/potree-lab/vendor.
 *
 * One addition. With adaptive size off, the vendored plugin puts back each octree material's size as
 * it was loaded (the glTF's 1 px) whenever any of its settings changes (shape, EDL, min/max size). The
 * viewer sizes those points itself (fixed px or the tile's spacing, see applyPointSize in
 * ThreeDTRjsViewer), so the size it set, kept in `material.userData.viewerSize`, wins.
 */
import { PointCloudEffectsPlugin as VendoredPointCloudEffectsPlugin } from '@/potree-lab/vendor/PointCloudEffectsPlugin.js';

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

export class PointCloudEffectsPlugin extends VendoredPointCloudEffectsPlugin {
  protected _applyToMaterial(material: any) {
    super._applyToMaterial(material);
    const own: ViewerPointSize | undefined = material.userData?.viewerSize;
    if (!own || material.activeNodes) return;
    material.size = own.size;
    if (material.sizeAttenuation !== own.sizeAttenuation) {
      material.sizeAttenuation = own.sizeAttenuation;
      material.needsUpdate = true;
    }
  }
}
