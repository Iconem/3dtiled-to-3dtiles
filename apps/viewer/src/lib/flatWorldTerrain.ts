/**
 * Cesium World Terrain (quantized mesh) on the flat Web Mercator map.
 *
 * Its tiles are small grids of a few hundred vertices that the library builds on the ellipsoid itself, so they are put
 * on the map as they are built, each vertex at its exact place. From there on everything is flat: the imagery is
 * draped by the library's own ImageOverlayPlugin, which asks the renderer's `surface` where a vertex is on Earth and
 * cuts the terrain's last level into finer imagery. (Projected later, in `processTileModel`, a tile would be flat or
 * not when that plugin reads it, depending on how soon its imagery answers.)
 *
 * Use it with `new MapProjectionPlugin({ content: false })`, which projects the tiles' volumes and errors.
 */
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { QuantizedMeshPlugin } from '3d-tiles-renderer/plugins';
import { ecefToMap, mapToGeo, toMap, type MapProjectionPlugin } from './mapProjection';

/** The map as a 3d-tiles-renderer surface (the interface of its Ellipsoid and ProjectedSurface). */
const MAP_SURFACE = {
  getCartographicToPosition: (lat: number, lon: number, h: number, out: THREE.Vector3) => toMap(lon, lat, h, out),
  getPositionToCartographic: (p: THREE.Vector3, out: any) => { const g = mapToGeo(p, out); out.height = g.h; return out; },
  getCartographicToNormal: (_lat: number, _lon: number, out: THREE.Vector3) => out.set(0, 0, 1),
  getPositionToNormal: (_p: THREE.Vector3, out: THREE.Vector3) => out.set(0, 0, 1),
  getEastNorthUpFrame: (lat: number, lon: number, h: number, out: THREE.Matrix4) => out.identity().setPosition(toMap(lon, lat, h, new THREE.Vector3())),
};

const v = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(), east = new THREE.Vector3(), north = new THREE.Vector3();

/** A terrain tile of the globe, on the map. `west`, `east`: its sides (radians). `unlit`: imagery at its own colours. */
function flatten(tile: THREE.Mesh, west: number, eastSide: number, unlit: boolean): THREE.Mesh {
  const pos = tile.geometry.getAttribute('position'), normal = tile.geometry.getAttribute('normal'), uv = tile.geometry.getAttribute('uv');
  const lon = (west + eastSide) / 2;
  const origin = ecefToMap(v.copy(tile.position), lon, new THREE.Vector3());
  const p = new Float32Array(pos.count * 3), m = normal && new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).add(tile.position);
    if (m) {
      up.copy(v).normalize();
      east.set(-v.y, v.x, 0).normalize();
      north.crossVectors(up, east);
      n.fromBufferAttribute(normal, i);
      n.set(n.dot(east), n.dot(north), n.dot(up)).normalize().toArray(m, i * 3);
    }
    const pole = uv && Math.hypot(v.x, v.y) < 1;                 // every longitude at once: its column of the grid has it
    ecefToMap(v, lon, n);
    if (pole) n.x = WGS84_ELLIPSOID.radius.x * (west + uv.getX(i) * (eastSide - west));
    n.sub(origin).toArray(p, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  if (m) g.setAttribute('normal', new THREE.BufferAttribute(m, 3));
  if (uv) g.setAttribute('uv', uv);
  g.setIndex(tile.geometry.index);
  for (const { start, count, materialIndex } of tile.geometry.groups) g.addGroup(start, count, materialIndex);
  const flat = new THREE.Mesh(g, unlit ? new THREE.MeshBasicMaterial() : tile.material);
  flat.position.copy(origin);
  flat.userData = tile.userData;
  return flat;
}

export class FlatQuantizedMeshPlugin extends (QuantizedMeshPlugin as any) {
  private unlit: boolean;
  constructor({ unlit = false, ...options }: any = {}) { super(options); this.unlit = unlit; }

  init(tiles: any) {
    super.init(tiles);
    tiles.surface = MAP_SURFACE;
  }

  parseToMesh(buffer: ArrayBuffer, tile: any, extension: string, url: string) {
    // A tile the server does not have is cut out of its parent, on the globe: from the mesh the base class kept, not
    // from the one drawn, which is flat.
    const parent = tile.parent?.engineData, drawn = parent?.scene;
    if (parent) parent.scene = null;
    let mesh: THREE.Mesh | undefined;
    try { mesh = super.parseToMesh(buffer, tile, extension, url); } finally { if (parent) parent.scene = drawn; }
    if (!mesh) return mesh;
    const [west, , east] = tile.boundingVolume.region;
    (this.tiles.getPluginByName('MAP_PROJECTION_PLUGIN') as MapProjectionPlugin).projectVolume(tile, tile.parent);   // its heights are known now
    return flatten(mesh, west, east, this.unlit);
  }
}
