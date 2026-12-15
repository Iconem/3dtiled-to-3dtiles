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
 */
import { PointCloudEffectsPlugin as BasePointCloudEffectsPlugin } from '3d-tiles-renderer/plugins';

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

export class PointCloudEffectsPlugin extends (BasePointCloudEffectsPlugin as any) {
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
