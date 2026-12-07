import type { AssetType } from './formats';
import type { CameraPose } from './cameraPose';

/**
 * The renderer a dataset opens in by default, when it is not the page's own. Esri's Gaussian-splat tilesets (ArcGIS
 * Reality Studio builds on ArcGIS Online: 3D Tiles 1.1, KHR_gaussian_splatting + SPZ, ESRI_crs) open in CesiumJS,
 * which reads them natively and draws them as Esri meant; 3DTilesRendererJS draws them through the splat plugin.
 * A link that names its `renderer=` keeps it.
 */
export function preferredRenderer(url: string, type: AssetType | string | undefined): 'cesium' | null {
  if (/arcgis\.com\/.*\/3DTilesServer\/tileset\.json/i.test(url) && type === 'splat') return 'cesium';
  // the splats-world mosaic: Esri splat services only
  if (/\/aggregate\/tileset\.json\?(.*&)?set=splats-world(&|$)/.test(url)) return 'cesium';
  return null;
}

/**
 * A load handed to the renderer switch (App.tsx): TopBar sets it, then changes `renderer=`; the switch effect loads
 * it in the new renderer instead of carrying the old renderer's tileset and camera over.
 */
export const pendingSwitchLoad: { current: { url: string; type: AssetType; flyTo?: { lon: number; lat: number; height: number }; pose?: CameraPose | null } | null } = { current: null };
