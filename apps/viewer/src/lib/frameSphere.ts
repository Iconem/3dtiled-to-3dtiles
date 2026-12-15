import * as Cesium from 'cesium';

/**
 * The sphere a camera frames a tileset with. The tile server gives an octree's root (COPC, Potree) the octree's cube, as
 * tall as the cloud is wide, and the box the points fill in `extras.tight.box`, in the same frame: the centre of a flat
 * cloud's cube is far above the points, which then open out of view. Without that box, the tileset's own sphere.
 * scripts/cesium-harness.html has the same function.
 */
export function frameSphere(tileset: Cesium.Cesium3DTileset): Cesium.BoundingSphere {
  const root = tileset.root;
  const b: unknown = root?.extras?.tight?.box;
  if (!Array.isArray(b) || b.length !== 12 || !b.every(Number.isFinite)) return tileset.boundingSphere;
  const m = root.computedTransform;
  const centre = Cesium.Matrix4.multiplyByPoint(m, new Cesium.Cartesian3(b[0], b[1], b[2]), new Cesium.Cartesian3());
  const halfAxes = Cesium.Matrix3.multiply(Cesium.Matrix4.getMatrix3(m, new Cesium.Matrix3()), Cesium.Matrix3.fromArray(b, 3), new Cesium.Matrix3());
  return Cesium.BoundingSphere.fromOrientedBoundingBox(new Cesium.OrientedBoundingBox(centre, halfAxes));
}
