/**
 * tile-tasks-mesh.js — what a tile worker runs for the live server's mesh formats (see tile-tasks.js for the point
 * clouds, core's task-worker.js for the worker). Each task takes what the server's thread fetched and returns the GLB.
 */
import { i3sNodeGlb, threemxResourcesGlb, osgbUnitGlb } from './mesh-tile.js';
import { nexusNodeGlb } from '../nexus-to-3dtiles/src/nexus-glb.js';

const asBuffer = (u8) => (u8 ? Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength) : u8);

/** @param {{index:object, i:number, nodeBytes:Uint8Array, textures:[number,Uint8Array][]}} a one Nexus node's bytes and its textures' */
export const nexusTileTask = ({ index, i, nodeBytes, textures }) => nexusNodeGlb(index, i, asBuffer(nodeBytes), new Map(textures.map(([t, b]) => [t, asBuffer(b)])));

/** @param {{buf:Uint8Array, spec:object, texture?:{bytes:Uint8Array,mimeType:string}, rgbBuf?:Uint8Array|null, attrBufs?:{[name:string]:Uint8Array|null}|null}} a */
export const i3sTileTask = ({ buf, spec, texture, rgbBuf, attrBufs }) =>
  i3sNodeGlb(asBuffer(buf), spec, async () => (texture ? { ...texture, bytes: asBuffer(texture.bytes) } : undefined), async () => asBuffer(rgbBuf),
    async () => Object.fromEntries(Object.entries(attrBufs ?? {}).map(([k, b]) => [k, asBuffer(b)])));

/** @param {{resources:{data:Uint8Array, textureId:any, texture:{format:string,data:Uint8Array}|null}[]}} a the geometry buffers of one 3MX node, with their textures */
export const threemxTileTask = ({ resources }) => threemxResourcesGlb(resources);

/** @param {{bytes:Uint8Array, unitIdx:number}} a one .osgb file and the unit of it to build */
export const osgbTileTask = ({ bytes, unitIdx }) => osgbUnitGlb(asBuffer(bytes), unitIdx);
