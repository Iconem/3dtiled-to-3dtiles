/**
 * 3d-tiles-renderer's PotreePlugin with the four local changes 0.5.5 does not have:
 *
 * - Aborted hierarchy chunks. PotreeLoader marks a chunk loaded before fetching it, so a request
 *   aborted by lib/staleLoads.ts left the chunk "loaded" with no entries, and it was never fetched
 *   again. A failed load now forgets the chunk.
 * - A node with no hierarchy entry (its chunk never finished loading) stays a leaf for now, where
 *   `_expandChildren` would throw.
 * - The Potree 2 hierarchy read chunk by chunk with range requests. PotreeLoader downloads the whole hierarchy.bin
 *   before the first point: 862 MB for Strasbourg's 77 billion points, which never showed (fork branch
 *   `potree-hierarchy-ranges`, not sent yet).
 * - Linear colours as normalized uint16 (6 B/point) rather than float32 (12 B): lossless for 8-bit
 *   sRGB sources, where 8-bit linear would merge the darkest values.
 */
import { BufferAttribute } from 'three';
import { PotreePlugin as BasePotreePlugin } from '3d-tiles-renderer/plugins';
import { withMapScale } from './pointCloudEffects';

/**
 * One chunk of a Potree 2 hierarchy.bin, breadth first: type, childMask, numPoints, byteOffset and byteSize, 22 bytes an
 * entry. An entry of type 2 stands for a node whose own chunk is elsewhere in the file: it goes to `proxies`.
 */
function parseHierarchyChunk(buffer: ArrayBuffer, key: string, hierarchy: Map<string, any>, proxies: Map<string, { start: number; size: number }>) {
  const view = new DataView(buffer), queue = [key];
  for (let i = 0, o = 0; o + 22 <= buffer.byteLength; i++, o += 22) {
    const type = view.getUint8(o), childMask = view.getUint8(o + 1), numPoints = view.getUint32(o + 2, true);
    const byteOffset = view.getBigInt64(o + 6, true), byteSize = view.getBigInt64(o + 14, true), k = queue[i];
    if (type === 2 && i !== 0) { proxies.set(k, { start: Number(byteOffset), size: Number(byteSize) }); continue; }
    hierarchy.set(k, { childMask, numPoints: byteSize === 0n ? 0 : numPoints, byteOffset, byteSize });      // no data, no points (potree issue #1125)
    for (let c = 0; c < 8; c++) if (childMask & (1 << c)) queue.push(k + c);
  }
}

/** Make a PotreeLoader read a Potree 2 hierarchy as it goes down the octree. Other clouds load as they did. */
function readHierarchyInChunks(loader: any) {
  const load = loader.load.bind(loader), loadNodeData = loader.loadNodeData.bind(loader);
  const proxies = new Map<string, { start: number; size: number }>(), pending = new Map<string, Promise<void>>();
  let url = '';
  const chunk = async (key: string, start: number, size: number) => {
    const range = `bytes=${start}-${start + size - 1}`;
    const res = await loader.fetchData(url, { ...loader.fetchOptions, headers: { ...loader.fetchOptions?.headers, Range: range } });
    if (!res.ok) throw new Error(`PotreeLoader: Could not fetch "${url}" with status ${res.status}`);
    const whole = res.status !== 206, buffer = await res.arrayBuffer();      // a server without ranges sends the whole file
    const part = whole ? buffer.slice(start, start + size) : buffer;
    if (part.byteLength !== size) throw new Error(`PotreeLoader: "${url}" ${range} came back with ${part.byteLength} bytes`);
    parseHierarchyChunk(part, key, loader.hierarchy, proxies);
    proxies.delete(key);
    // the whole file is here: nothing is left to ask for
    if (whole) while (proxies.size) for (const [k, c] of [...proxies]) { proxies.delete(k); parseHierarchyChunk(buffer.slice(c.start, c.start + c.size), k, loader.hierarchy, proxies); }
  };
  loader.load = async (metaUrl: string) => {
    if (!/\/metadata\.json$/.test(metaUrl.split(/[?#]/)[0])) return load(metaUrl);
    const res = await loader.fetchData(metaUrl, loader.fetchOptions);
    if (!res.ok) throw new Error(`PotreeLoader: Could not fetch "${metaUrl}" with status ${res.status}`);
    const json = await res.json();
    if (json.encoding && json.encoding !== 'DEFAULT') throw new Error(`PotreeLoader: "${json.encoding}" encoded point data is not supported`);
    loader.version = 2;
    loader.metadata = json;
    loader.hierarchy = new Map();
    loader._octreeUrl = new URL('octree.bin', metaUrl).href;
    url = new URL('hierarchy.bin', metaUrl).href;
    proxies.clear(); pending.clear();
    await chunk('r', 0, json.hierarchy.firstChunkSize);
  };
  loader.loadNodeData = async (key: string, options: any) => {
    const p = proxies.get(key);
    if (p) {
      // without the node's abort signal: other nodes wait for the same chunk
      if (!pending.has(key)) pending.set(key, chunk(key, p.start, p.size).finally(() => pending.delete(key)));
      await pending.get(key);
    }
    return loadNodeData(key, options);
  };
}

export class PotreePlugin extends (withMapScale(BasePotreePlugin) as any) {
  constructor(options?: any) {
    super(options);
  }

  init(tiles: any) {
    super.init(tiles);
    const loader = this.loader;
    readHierarchyInChunks(loader);
    const loadNodeData = loader.loadNodeData.bind(loader);
    loader.loadNodeData = async (key: string, options: any) => {
      const chunks: Set<string> | null = loader._loadedChunks;
      const fresh = chunks && !chunks.has(key);
      try {
        return await loadNodeData(key, options);
      } catch (e) {
        if (fresh) chunks.delete(key);
        throw e;
      }
    };
    const parsePointData = loader.parsePointData.bind(loader);
    loader.parsePointData = (...args: any[]) => {
      const parsed = parsePointData(...args);
      const color = parsed.geometry.attributes.color;
      if (color?.array instanceof Float32Array) {
        const u16 = new Uint16Array(color.array.length);
        for (let i = 0; i < u16.length; i++) u16[i] = Math.round(color.array[i] * 65535);
        parsed.geometry.setAttribute('color', new BufferAttribute(u16, 3, true));
      }
      return parsed;
    };
  }

  _expandChildren(tile: any, key: string) {
    if (this.loader.hierarchy.has(key)) super._expandChildren(tile, key);
  }
}
