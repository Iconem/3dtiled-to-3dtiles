/**
 * The Gaussian splat plugin (0.3.1) with its memory counted again. It reports the size of its splats through
 * `calculateBytesUsed`, which 3d-tiles-renderer 0.5.5 no longer calls: a tile's memory is what is tracked in
 * `tiles.resourceTracker`. Without this, splat tiles would count for next to nothing and the cache's byte limits
 * would never evict them. Delete once the plugin tracks its own memory.
 */
import { GaussianSplatPlugin as BaseGaussianSplatPlugin } from '3d-tiles-rendererjs-3dgs-plugin';

const bytesOf = (BaseGaussianSplatPlugin as any).prototype.calculateBytesUsed;

export class GaussianSplatPlugin extends (BaseGaussianSplatPlugin as any) {
  calculateBytesUsed = undefined;                            // the renderer warns about plugins that still have it
  // on load, not in processTileModel: an aborted load must not leave its bytes on the tile
  private _track = ({ scene, tile }: any) => {
    const bytes = bytesOf?.call(this, tile, scene) ?? 0;
    if (bytes > 0) this._splatTiles.resourceTracker.track(tile, scene, { label: 'splats', bytes });
  };
  private _splatTiles: any = null;

  constructor(options?: any) {
    super(options);
  }

  init(tiles: any) {
    super.init(tiles);
    this._splatTiles = tiles;
    tiles.addEventListener('load-model', this._track);
  }

  dispose() {
    this._splatTiles?.removeEventListener('load-model', this._track);
    super.dispose();
  }
}
