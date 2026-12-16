/**
 * tile-tasks.js — what a tile worker runs for the live server (core's task-worker.js imports this module by URL
 * and calls one export per task). Each task takes the tile's raw bytes, fetched by the server's thread, and
 * returns the finished GLB: the LAZ / brotli decode and the glTF encode are the CPU cost of a tile, and they
 * leave the event loop this way. Only when TILED_WORKERS is set; otherwise the same functions of
 * points-tile.js run in the server's thread.
 */
import { Las } from 'copc';
import { curvedLocalizer, wantedAttributeNames } from '../core/index.js';
import { geoidHeight } from '../core/geoid.js';
import { decodePotree2Node } from '../potree-to-3dtiles/src/potree2.js';
import { decodePotree1Node } from '../potree-to-3dtiles/src/potree1.js';
import { copcViewGlb, potreeDataGlb, eptTileGlb } from './points-tile.js';

export const TILE_TASKS = new URL(import.meta.url).href;

const asBuffer = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength);

// A curved placement is a proj4 closure, which cannot cross to a worker: it is rebuilt here from what made it,
// once per dataset and CRS.
const localizers = new Map();
function localizerFor({ origin, crs, transform, geoid, zUnit }) {
  const k = `${origin.join(',')}|${crs}|${geoid ? 'geoid' : ''}|${zUnit ?? ''}`;
  if (!localizers.has(k)) { if (localizers.size > 64) localizers.clear(); localizers.set(k, curvedLocalizer(origin, crs, transform, 'copc-live', { undulation: geoid ? geoidHeight : undefined, zUnit })); }
  return localizers.get(k);
}

/**
 * @param {{compressed:Uint8Array, header:object, eb:any, pointCount:number, origin:number[], colors?:string,
 *          attributes?:string|null, curved?:{origin:number[],crs:string,transform:number[]}|null, subCube?:number[]}} a
 */
export async function copcTileTask({ compressed, header, eb, pointCount, origin, colors, attributes, curved, subCube }) {
  const { pointDataRecordFormat, pointDataRecordLength } = header;
  const buffer = await Las.PointData.decompressChunk(compressed, { pointCount, pointDataRecordFormat, pointDataRecordLength });
  const view = Las.View.create(buffer, header, eb);
  return copcViewGlb(view, { origin, colors, attributes, toLocal: curved ? localizerFor(curved) : null, subCube, records: { buffer, header, eb } });
}

/**
 * @param {{kind:'2'|'1', raw:Uint8Array, node:object, origin:number[], colors?:string, attributes?:string|null,
 *          meta?:{scale:number[],offset:number[]}, schema?:object, spec?:object,
 *          curved?:{origin:number[],crs:string,transform:number[],geoid?:boolean}|null, subCube?:number[]}} a
 *   kind '2': Potree 2.0 (`meta`, `schema`, node { numPoints }); kind '1': Potree 1.x (`spec`, node { name, box }).
 *   `curved` + `subCube` (the node's box) for a curved placement, as for COPC.
 */
export async function potreeTileTask({ kind, raw, node, origin, colors, attributes, meta, schema, spec, curved, subCube }) {
  const bytes = asBuffer(raw);
  const only = wantedAttributeNames(attributes);            // a tile that carries no scalar attribute decodes none
  const data = kind === '2' ? decodePotree2Node(meta, schema, node, bytes, only) : await decodePotree1Node(spec, node, bytes, only);
  return potreeDataGlb(data, { origin, colors, attributes, toLocal: curved ? localizerFor(curved) : null, subCube });
}

/**
 * @param {{bytes:Uint8Array, dataType:string, schema:object[], rgb8?:boolean|'auto', origin:number[], colors?:string,
 *          attributes?:string|null, curved?:object|null, subCube?:number[]|null}} a  one EPT tile's file (ept-live.js)
 */
export async function eptTileTask({ bytes, curved, ...o }) {
  return eptTileGlb(bytes, { ...o, toLocal: curved ? localizerFor(curved) : null });
}
