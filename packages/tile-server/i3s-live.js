/**
 * i3s-live.js — live **I3S → OGC 3D Tiles** streaming middleware (on-the-fly serving).
 *
 * "v2", built on the loaders.gl SDK for robust I3S/SLPK access (@loaders.gl/i3s SLPK archive +
 * scene-layer/nodepage parsing), reusing this repo's proven I3S geometry decoder + ENU placement.
 *
 * Like the other streaming adapters, the tree is built from metadata only:
 *   tileset.json  → read 3dSceneLayer.json, then the nodes level by level from the root, reading only the node pages
 *                   those levels are on, up to a budget of nodes (BUDGET.root). A layer that fits is one whole tree. In a
 *                   larger one the nodes of the last level read point to a fragment, /stream/i3s/node/<key>.json, which
 *                   reads the next few levels under it when a client opens that branch (BUDGET.fragmentLevels), and so on.
 *                   Each node's bounding box comes from its OBB (no geometry decode). One shared root transform.
 *   tile/<i>.glb  → fetch ONE node's uncompressed DefaultGeometrySchema buffer, decode it, place
 *                   vertices in the shared root frame, and build a glTF (TRIANGLES / POINTS) on demand.
 *
 * Placement: a WGS84 layer is placed in an ENU frame at its root. A layer in a projected CRS (a "local" scene: UTM, Web
 * Mercator, a national grid) is placed exactly: every vertex and every box corner goes through proj4 to the root frame
 * (georefFromCrs at the root's centre), curved as COPC's points are (core/geo.js), so a layer 100 km wide stays on the
 * ellipsoid. A layer whose heights are above sea level (its heightModelInfo, or a vertical CRS such as EPSG:5773, which
 * most ArcGIS meshes declare) gets the EGM96 geoid height added at every vertex and box corner (core/geoid.js): without
 * it such a layer sat 45 m too low in Germany, 41 m in Brisbane. A layer with no CRS proj4 can read stays at its raw
 * coordinates.
 *
 * Layers without node pages (I3S 1.6 and older): every node is its own 3dNodeIndexDocument, which names its children.
 * They are read the same way, level by level, one document per node, and each node's box is its bounding sphere's cube
 * (or its OBB when it has one).
 *
 * Three source modes (auto-detected from the URL):
 *   • Live ArcGIS SceneServer  — url = …/SceneServer[/layers/<id>]; resources come from the REST API
 *     (`?f=json` for JSON, plain binary for geometry) — never a static `3dSceneLayer.json` file.
 *   • REST / extracted-SLPK dir — url = …/3dSceneLayer.json[.gz]; resources fetched file-by-file
 *     (best for large layers like NYC — we never pull the whole dataset).
 *   • SLPK archive             — url = ….slpk, OR any URL whose response is a zip regardless of its
 *     path (e.g. ArcGIS Online's `…/content/items/<id>/data` download endpoint has no `.slpk` in the
 *     URL at all — detected by sniffing the first bytes for the local PKZIP magic, or by a
 *     Content-Disposition filename ending `.slpk`). Read via loaders.gl over ranged HTTP GETs when the
 *     host honors Range (the common case) — only the ZIP central directory + whichever nodes/textures a
 *     request actually needs get fetched, not the whole archive; falls back to buffering it all only if
 *     Range isn't supported.
 *
 * Mesh geometry: uncompressed only (Draco gated out). PointCloud geometry: uncompressed OR
 * LEPCC-compressed (`encoding: "lepcc-xyz"`, decoded via ../i3s-to-3dtiles/src/lepccDecode.js, a JS
 * port of Esri's own github.com/Esri/lepcc). Textures ARE embedded when the node's material
 * references a raster (JPEG/PNG) format in `textureSetDefinitions` — DDS/KTX2/Basis-encoded textures
 * have no decoder here and are silently skipped (geometry still renders, untextured), same gating
 * philosophy as Draco.
 *
 *   GET /stream/tileset.json?format=i3s&url=<3dSceneLayer.json | .slpk | SceneServer URL>[&ge=density]
 *   GET /stream/i3s/node/<key>.json?format=i3s&url=<same URL>[&ge=density]&pe=<error>   (the levels under one node)
 *   GET /stream/tile/<key>.glb?format=i3s&url=<same URL>[&attributes=Intensity,Classification]
 * `&attributes=` (point clouds): the tiles carry the layer's intensity (`lepcc-intensity`, as `_INTENSITY`, uint16) and
 * its classification (CLASS_CODE, as `_CLASSIFICATION`, uint8) beside POSITION and COLOR_0, the glTF attributes the
 * COPC, EPT and Potree tiles use (core/points-glb.js). Each is one more request a node, so a layer with an RGB
 * attribute reads none unless asked. A layer without one (lidar with no colour) sends both by default, so it can be
 * shaded; `&attributes=none` turns that off.
 * A node's key is its index in the node pages, or its id in a layer without them.
 *
 * Units. A layer in degrees has its heights in metres: the I3S specification says so, whatever unit the layer states. A
 * layer in a projected CRS has them in the unit it states (core/vertical.js i3sVerticalUnit), metres when it states none.
 */
import { tilesetAsset, generator } from '../core/generator.js';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { parseSLPKArchive } from '@loaders.gl/i3s';
import { geodeticToEcef, childIndices, obbToBox, obbToFrameBox, i3sBoxError, i3sNodeLod } from '../i3s-to-3dtiles/src/i3sParse.js';
import { i3sNodeGlb } from './mesh-tile.js';
import { decodeI3sDraco, isDraco } from '../i3s-to-3dtiles/src/dracoDecode.js';
import { tilePoolFor, runTileTaskOr, ownBytes, enuFrame, memoizeAsync, requestSource, fetchSource as fetchBuf, fetchSourceRange, densityError, i3sLodError, DENSITY_K, georefFromCrs, curvedLocalizer, wantedAttributeNames } from '../core/index.js';
import { proj4ForCode } from '../core/epsg.js';
import { i3sVerticalUnit } from '../core/vertical.js';
import { sourceCrs } from './source-crs.js';
import { geoidHeight, i3sHeightsAreGravity } from '../core/geoid.js';

// How many nodes a tileset.json reads before it cuts the tree into fragments, and how many levels (and nodes at most)
// each fragment reads under its node. A tree that ends within the budget is served whole. One that does not is cut at
// the end of its deepest level of at most BUDGET.maxFrontier nodes, so each fragment holds a few hundred nodes rather than a
// leaf or two (levels grow about 3.5 times each). A layer without node pages reads one document per node, so it reads
// fewer before it cuts.
const BUDGET = { root: 4000, fragmentLevels: 4, fragment: 4000, legacy: 300, maxFrontier: 256 };
/** For the tests: smaller budgets, to cut a small tree. */
export const __test = { budget: (b) => Object.assign(BUDGET, b) };

const MESH_TYPES  = new Set(['IntegratedMesh', '3DObject']);
const POINT_TYPES = new Set(['PointCloud']);

const gunzipIfNeeded = (buf) => (buf[0] === 0x1f && buf[1] === 0x8b) ? zlib.gunzipSync(buf) : buf;

// A live ArcGIS SceneServer (not a pre-extracted local mirror) uses REST resource paths + `?f=json`
// for JSON, not a static-file tree — `nodepages/<p>.json` doesn't exist as a URL; the real endpoint is
// `.../layers/<id>/nodepages/<p>?f=json`. Binary resources (geometry) drop both the `?f=json` and the
// `.bin`/`.json` suffix our generic `rel` naming carries. Verified live against a real ArcGIS-hosted
// IntegratedMesh SceneServer (root node + nodepages/0 both confirmed reachable this way).
function arcgisSceneServerReader(url) {
  const m = url.match(/^(.*\/SceneServer)(?:\/layers\/(\d+))?/i);
  const base = m[1], layerId = m[2] || '0';
  return async (rel) => {
    const isJson = rel.endsWith('.json');
    // a node's own document (layers without node pages) is the node's REST resource itself
    const path = rel.replace(/\/3dNodeIndexDocument\.json$/, '').replace(/\.(json|bin)$/, '');
    const restPath = rel === '3dSceneLayer.json' ? `layers/${layerId}` : `layers/${layerId}/${path}`;
    return fetchBuf(`${base}/${restPath}${isJson ? '?f=json' : ''}`);
  };
}

// Does `url` look like an SLPK (zip) archive when the URL itself gives no clue, and does the host
// honor byte-range requests? A single tiny ranged GET answers both: ArcGIS Online's download endpoint
// answers with `Content-Disposition: attachment; filename="Foo.slpk"` and no `.slpk` anywhere in the
// URL path, so a pure extension check misses it — fall back to sniffing the local-file-header PKZIP
// magic (0x50 0x4B, "PK") in the first bytes. `Content-Range: bytes 0-3/<total>` on a real 206 gives
// the archive's total size AND proves range support, both needed for HttpRangeReadableFile below.
async function probeSlpk(url, slpkByName = false) {
  try {
    const r = await requestSource(url, { headers: { Range: 'bytes=0-3' } });
    const cd = r.headers.get('content-disposition') || '';
    const b = r.body;
    const looksLikeSlpk = /\.slpk"?\s*$/i.test(cd) || (b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b);
    if (!looksLikeSlpk) return null;
    const cr = r.headers.get('content-range');
    const total = cr && r.status === 206 ? Number(cr.split('/')[1]) : NaN;
    return { supportsRange: r.status === 206 && Number.isFinite(total), size: total };
  } catch (e) {
    // a host that ignores Range is refused (core/source-fetch.js): fatal for an archive, named so or declared so
    if (e.transient || slpkByName || (e.rangeIgnored && /\.slpk"?\s*$/i.test(e.headers?.get('content-disposition') || ''))) throw e;
    return null;
  }
}

// Minimal loaders.gl ReadableFile backed by ranged HTTP GETs instead of an in-memory buffer — lets
// parseSLPKArchive read only the ZIP central directory + whichever nodes/textures a request actually
// needs. Buffering the WHOLE archive first (the previous approach) meant even the very first
// tileset.json had to wait for a full download — verified against the live Rancho Mesh .slpk (286 MB):
// ~27s cold before any response at all, which is what "SLPK not resolving" looks like from a browser
// that gives up waiting. Same range-adapter philosophy as every other format here (COPC/LCC/etc).
class HttpRangeReadableFile {
  constructor(url, size) { this.url = url; this.size = size; this.bigsize = BigInt(size); }
  async close() {}
  async stat() { return { size: this.size, bigsize: this.bigsize, isDirectory: false }; }
  async read(start = 0, length) {
    const s = Number(start);
    const b = await fetchSourceRange(this.url, s, length != null ? Number(length) : this.size - s);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
}

// Build a uniform getFile(relPath) → Buffer (gunzipped) over an SLPK archive, a live ArcGIS SceneServer,
// or a plain HTTP base dir (extracted SLPK mirror).
async function makeFileReader(url) {
  if (/\/SceneServer(\/|$|\?)/i.test(url)) return arcgisSceneServerReader(url);
  const looksLikeJson = /\.json(\.gz)?(\?|$)/i.test(url);
  const looksLikeSlpkUrl = /\.slpk(\?|$)/i.test(url);
  const probe = !looksLikeJson ? await probeSlpk(url, looksLikeSlpkUrl) : null;
  if (looksLikeSlpkUrl || probe) {
    // Range reads only (the ZIP central directory + whichever nodes/textures a request actually needs): an archive on
    // a host that does not answer Range with its size is refused, not downloaded whole.
    if (!probe?.supportsRange) throw Object.assign(new Error(`${url.split('?')[0].slice(-120)}: the host does not answer range requests with the file size, and an SLPK is not downloaded whole`), { status: 502 });
    const fileProvider = new HttpRangeReadableFile(url, probe.size);
    const archive = await parseSLPKArchive(fileProvider, undefined, 'slpk');
    return async (rel) => {
      let last;
      for (const mode of ['raw', 'http']) {
        try {
          const f = await archive.getFile(rel, mode);
          const bytes = f instanceof ArrayBuffer ? new Uint8Array(f) : new Uint8Array(await f.arrayBuffer());
          return gunzipIfNeeded(Buffer.from(bytes));
        } catch (e) { if (e.transient) throw e; last = e; }
      }
      throw new Error(`SLPK getFile ${rel}: ${last?.message}`);
    };
  }
  // REST / extracted dir: url points at 3dSceneLayer.json[.gz]; resolve siblings relative to its dir.
  // NOTE: a static host with SPA fallback (Vite) answers missing paths with 200 + index.html instead
  // of 404, so we must reject HTML and prefer the .gz variant (extracted SLPKs store resources gzip'd).
  const base = url.replace(/\/[^/]*$/, '/');
  // A mirror stores its resources one way, gzipped or plain: the spelling that answered last is asked first, so a plain
  // mirror is not asked for a `.gz` that is not there before every file (the other spelling is still tried after it).
  let plainFirst = false;
  return async (rel) => {
    for (const cand of plainFirst ? [rel, rel + '.gz'] : [rel + '.gz', rel]) {
      let r;
      try { r = await requestSource(base + cand); }
      catch (e) { if (e.transient) throw e; continue; }
      // A static host with SPA fallback (Vite) answers a missing path with 200 + index.html.
      // Detect that via Content-Type only — NOT by sniffing the first byte: binary geometry can
      // legitimately start with 0x3C (e.g. vertexCount 66108 = 0x1023C → first LE byte 0x3C).
      if ((r.headers.get('content-type') || '').includes('text/html')) continue;
      plainFirst = cand === rel;
      return gunzipIfNeeded(r.body);
    }
    throw Object.assign(new Error(`HTTP getFile ${rel} (nor .gz) under ${base}`), { status: 404 });
  };
}

// ── Per-URL context (cached): scene layer + flattened node table + ENU frame ───────────────────

// memoizeAsync caches FAILURES too — a broken source (unreachable, unsupported layerType/LEPCC, ...)
// fails fast on retry instead of re-running the whole SLPK/SceneServer read every time (see cache.js).
const getCtx = memoizeAsync(async (url) => {
  const getFile = await makeFileReader(url);
  const sl = JSON.parse((await getFile('3dSceneLayer.json')).toString('utf8'));

  const layerType = sl.layerType;
  if (!MESH_TYPES.has(layerType) && !POINT_TYPES.has(layerType))
    throw new Error(`I3S layerType "${layerType}" not supported (mesh/point only)`);

  // Pick the uncompressed geometry buffer; gate out Draco-only (LEPCC point clouds are decoded via
  // lepccDecode.js — see decodeDefaultGeometry's dispatch on schema.encoding).
  const defs = sl.geometryDefinitions || [];
  let uncompressedBufferIndex = -1, hasDraco = false;
  for (const d of defs) {
    const bufs = d.geometryBuffers || [];
    for (let i = 0; i < bufs.length; i++) {
      if (bufs[i].compressedAttributes) hasDraco = true;
      else if (uncompressedBufferIndex < 0) uncompressedBufferIndex = i;
    }
    if (uncompressedBufferIndex >= 0) break;
  }
  // A Draco-only mesh layer is read through its Draco buffer (dracoDecode.js, see serveTileGlb).

  // Texture lookup: materialDefinitions[].pbrMetallicRoughness.baseColorTexture.textureSetDefinitionId
  // → textureSetDefinitions[].formats[] (each a {name, format} — the SAME logical texture encoded
  // multiple ways, e.g. a plain "jpg" alongside a mipmapped "dds"). We only have a decoder for
  // browser-native raster formats (jpg/png) — pick that one, or null if the layer only ships
  // compressed variants (dds/ktx2/basis), matching the Draco/LEPCC "gate, don't crash" pattern.
  const materialDefs = sl.materialDefinitions || [];
  const textureSetDefs = sl.textureSetDefinitions || [];
  const RASTER_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
  function textureFormatFor(materialDefIdx) {
    const md = materialDefs[materialDefIdx];
    const tsId = md?.pbrMetallicRoughness?.baseColorTexture?.textureSetDefinitionId;
    if (tsId == null) return null;
    const formats = textureSetDefs[tsId]?.formats || [];
    const raster = formats.find(f => RASTER_EXT[f.format?.toLowerCase()]);
    return raster ? { name: raster.name, ext: raster.format.toLowerCase(), mimeType: RASTER_EXT[raster.format.toLowerCase()] } : null;
  }

  const nodesPerPage = sl.nodePages?.nodesPerPage ?? sl.store?.index?.nodesPerPage ?? 64;
  const schema = sl.store?.defaultGeometrySchema || null;
  // A mesh node's geometry is laid out as the uncompressed buffer of ITS geometry definition says (position, normal,
  // uv0, color, uvRegion, in that order, the ones present), which need not match defaultGeometrySchema: Tallinn's LoD2
  // lists a region there that its buffers do not have. Per definition: that layout and the buffer's index.
  const GEOMETRY_ORDER = ['position', 'normal', 'uv0', 'color', 'uvRegion'];
  const geometries = new Map();
  const geometryOf = (node) => {
    const d = node.mesh?.geometry?.definition ?? 0;
    if (!geometries.has(d)) {
      const bufs = defs[d]?.geometryBuffers || [];
      const i = bufs.findIndex((b) => !b.compressedAttributes);
      const b = bufs[i];
      const own = b && !schema?.encoding && GEOMETRY_ORDER.some((k) => b[k]) ? {
        ...schema,
        ordering: GEOMETRY_ORDER.filter((k) => b[k]).map((k) => (k === 'uvRegion' ? 'region' : k)),
        vertexAttributes: Object.fromEntries(GEOMETRY_ORDER.filter((k) => b[k]).map((k) => [k === 'uvRegion' ? 'region' : k, { valueType: b[k].type, valuesPerElement: b[k].component }])),
      } : null;
      // the Draco buffer, when there is one: read when the uncompressed one is not served (serveTileGlb)
      const draco = bufs.findIndex((x) => x.compressedAttributes?.encoding === 'draco');
      geometries.set(d, { schema: own ?? schema, bufIdx: i >= 0 ? i : uncompressedBufferIndex >= 0 ? uncompressedBufferIndex : 0, draco });
    }
    return geometries.get(d);
  };
  const sr = sl.spatialReference || sl.store?.spatialReference;
  const wkid = sr?.latestWkid ?? sr?.wkid;
  // WGS84 and the geographic datums within a metre or so of it (CGCS2000, ETRS89, GDA94/2020, NAD83, JGD2011, …)
  const isGeographic = [4326, 4490, 4258, 4283, 7844, 4269, 6668, 4612].includes(wkid);
  // Metres per unit of a layer in degrees: 1, but for the few that name a vertical CRS in feet (a projected one: below).
  const zUnit = isGeographic ? i3sVerticalUnit(sl, true) : 1;
  // Heights above sea level (EGM96 for most ArcGIS meshes, DHHN2016, NAP, …) get the EGM96 geoid height added (core/geoid.js).
  const geoid = i3sHeightsAreGravity(sl);
  // Node boxes no bigger than the layer itself (i3sObbCap): one broken layer (Lota House: a 5 km extent, node boxes of
  // 400 to 5 600 km, a root of 162 000 km) otherwise drew from every view on Earth and, in a mosaic, starved the rest.
  const obbCap = i3sObbCap(sl, isGeographic);
  // the box's centre in metres; its half-sizes follow its own axes, and as they are they still hold the node
  const readObb = (obb) => { clampObb(obb, obbCap); if (zUnit !== 1 && obb?.center) obb.center[2] *= zUnit; return obb; };

  // PointCloud RGB (when present) is NOT part of DefaultGeometrySchema — it's a separate per-node
  // resource, `nodes/<res>/attributes/<key>` (see lepccDecode.js's header comment for the URL
  // convention wrinkle that hid this for a while). Find the attributeStorageInfo entry, if any.
  const rgbAttrInfo = (sl.attributeStorageInfo || []).find(a => /rgb/i.test(a.encoding || a.name || ''));
  const rgbAttrKey = rgbAttrInfo ? rgbAttrInfo.key : null;
  const pointAttrs = i3sPointAttributeInfo(sl);
  // a short name for this layer in its tiles (the primitive's extras.layer): a client fits one intensity range per layer
  const layerId = createHash('sha1').update(url).digest('hex').slice(0, 8);

  // The nodes, read when a tree or a tile asks for them. With node pages, node i is on page floor(i / nodesPerPage),
  // and a page is read once. Without them (I3S 1.6 and older), each node is its own document, read once.
  const legacy = !sl.nodePages && !sl.store?.index && !!sl.store?.rootNode;
  const nodes = legacy ? new Map() : [];
  const parse = (b) => JSON.parse(b.toString('utf8'));
  let rootKey = 0, getNode, loadAllPages = async () => {};
  if (!legacy) {
    const addNodes = (pg) => { pg.nodes.forEach((n, i) => { n.key = Number.isInteger(n.index) ? n.index : pg.first + i; readObb(n.obb); nodes[n.key] = n; }); };
    const pages = new Map();
    // A page that could not be read is forgotten, so the next request asks for it again. Some SceneServers answer a
    // missing page with HTTP 200 and an ArcGIS error envelope (`{error:{code:404}}`): a page with no `nodes` is empty.
    const page = (p) => {
      if (!pages.has(p)) {
        const read = getFile(`nodepages/${p}.json`).then(parse).then((pg) => {
          const list = Array.isArray(pg.nodes) ? pg.nodes : [];
          addNodes({ nodes: list, first: p * nodesPerPage });
          return list.length;
        });
        read.catch(() => pages.delete(p));
        pages.set(p, read);
      }
      return pages.get(p);
    };
    getNode = async (key) => {
      const i = Number(key);
      if (!Number.isInteger(i) || i < 0) return null;
      if (!nodes[i]) await page(Math.floor(i / nodesPerPage));
      return nodes[i] ?? null;
    };
    // every page, for an export (cache=hierarchy): in batches, until a short or empty page
    loadAllPages = async () => {
      for (let p = 0; ; p += 8) {
        const counts = await Promise.all(Array.from({ length: 8 }, (_, i) => page(p + i).catch((e) => { if (e.transient) throw e; return 0; })));
        if (counts.some((c) => c < nodesPerPage)) return;
      }
    };
    if (!(await page(0))) throw new Error('No node pages (nodepages/0.json).');
  } else {
    // A 3dNodeIndexDocument as a node of the node pages: its id is its key, its children are ids, its geometry and
    // texture are its own resources, and a node without an OBB gets its bounding sphere's cube.
    const fromDocument = (d) => {
      const [x, y, z, r] = d.mbs || [0, 0, 0, 0];
      const tex = d.textureData?.[0]?.href;
      return {
        key: String(d.id), index: String(d.id),
        obb: readObb(d.obb ?? { center: [x, y, z], halfSize: [r, r, r], quaternion: [0, 0, 0, 1] }),
        children: (d.children || []).map((c) => String(c.id)),
        lodSelection: d.lodSelection,
        mesh: d.geometryData?.length ? { geometry: { resource: String(d.id) }, material: tex ? { resource: String(d.id), legacyTexture: tex.split('/').pop() } : undefined } : undefined,
      };
    };
    rootKey = String(sl.store.rootNode).split('/').pop();
    getNode = (key) => {
      const id = String(key);
      if (!/^[\w-]+$/.test(id)) return Promise.resolve(null);
      if (!nodes.has(id)) {
        const read = getFile(`nodes/${id}/3dNodeIndexDocument.json`).then(parse).then((d) => (d?.id != null ? fromDocument(d) : null));
        read.catch(() => nodes.delete(id));
        nodes.set(id, read);
      }
      return nodes.get(id);
    };
    if (!(await getNode(rootKey))) throw new Error(`No root node document (${sl.store.rootNode}).`);
  }
  const root = await getNode(rootKey);

  // The root frame. WGS84: the ENU frame at the root OBB centre (geometry and boxes in ENU metres; only the root tile
  // carries the ENU→ECEF transform, descendants inherit it, as in the offline converter). A projected CRS: the frame
  // georefFromCrs gives at the root centre, and every point placed into it exactly (curvedLocalizer).
  const originGeo  = isGeographic ? root.obb.center : [0, 0, 0];
  const originEcef = geodeticToEcef(originGeo);
  const { EAST, NORTH, UP } = enuFrame(originGeo[0], originGeo[1]);
  const toEnu = (e) => { const dx=e[0]-originEcef[0], dy=e[1]-originEcef[1], dz=e[2]-originEcef[2];
    return [dx*EAST[0]+dy*EAST[1]+dz*EAST[2], dx*NORTH[0]+dy*NORTH[1]+dz*NORTH[2], dx*UP[0]+dy*UP[1]+dz*UP[2]]; };
  let projected = null;
  if (!isGeographic && wkid) {
    const crs = proj4ForCode(wkid === 102100 || wkid === 102113 ? 3857 : wkid) ?? sr?.wkt ?? await sourceCrs(`EPSG:${wkid}`).then((c) => c.crs, () => null);
    const zUnit = i3sVerticalUnit(sl, false);                 // a projected layer's heights are in the unit it states
    const origin = root.obb.center.slice(0, 3);
    const undulation = geoid ? geoidHeight : undefined;
    const transform = crs && georefFromCrs(origin, crs, 'i3s', { undulation, zUnit });
    const toLocal = transform && curvedLocalizer(origin, crs, transform, 'i3s', { undulation, zUnit });
    if (toLocal) projected = { crs, origin, transform, toLocal, zUnit };
    else console.warn(`[i3s-live] ${url}: EPSG:${wkid} is not a CRS this server reads, the layer stays at its raw coordinates`);
  }

  console.log(`[i3s-live] ${url} → ${layerType} v${sl.store?.version}, ${legacy ? 'node documents' : `node pages of ${nodesPerPage}`}, `
    + `${isGeographic ? 'WGS84' : projected ? `EPSG:${wkid}` : 'local'}${geoid && (isGeographic || projected) ? ', heights above sea level (+ EGM96 geoid)' : ''}`);
  return {
    getFile, getNode, rootKey, legacy, loadAllPages, schema, geometryOf, isGeographic, zUnit, projected, geoid, layerType, textureFormatFor, rgbAttrKey, pointAttrs, layerId,
    textureEncoding: sl.store?.textureEncoding || [],
    isPoint: POINT_TYPES.has(layerType),
    // how a node's lodThreshold reads (mesh layers: nodePages; point clouds: store.index), for &ge=density
    lodMetric: sl.nodePages?.lodSelectionMetricType ?? sl.store?.index?.lodSelectionMetricType ?? null,
    bufIdx: uncompressedBufferIndex >= 0 ? uncompressedBufferIndex : 0,
    originEcef, EAST, NORTH, UP, toEnu,
    names: { textureExt: false, flatGeometry: false, draco: false },   // how this layer spells its resources, learnt from the last answers (serveTileGlb)
  };
});

/**
 * The scalar attributes of a point-cloud layer that /stream can pass (`&attributes=`), by glTF name, from its
 * attributeStorageInfo: INTENSITY (`lepcc-intensity`, or plain integers) and CLASS_CODE (plain bytes).
 * @returns {{_INTENSITY?:{key:string, encoding?:string, valueType?:string}, _CLASSIFICATION?:{key:string, encoding?:string, valueType?:string}}}
 */
export function i3sPointAttributeInfo(sl) {
  const out = {}, info = sl?.attributeStorageInfo || [];
  const pick = (a) => ({ key: String(a.key), encoding: a.encoding || undefined, valueType: a.attributeValues?.valueType });
  const intensity = info.find((a) => /^lepcc-intensity$/i.test(a.encoding || '')) ?? info.find((a) => /^intensity$/i.test(a.name || '') && !a.encoding);
  const cls = info.find((a) => /^class_?code$|^classification$/i.test(a.name || '') && !a.encoding);
  if (intensity?.key != null) out._INTENSITY = pick(intensity);
  if (cls?.key != null) out._CLASSIFICATION = pick(cls);
  return out;
}

/**
 * The scalar attributes a point tile of this layer carries, by glTF name. Asked for (`&attributes=Intensity,…`): those
 * the layer has. Nothing asked: none for a layer with an RGB attribute (its tiles stay two requests a node), and for one
 * without colour its intensity and classification, so that a lidar cloud can be shaded instead of drawing white.
 * `&attributes=none` (or `0`) asks for positions alone.
 * @param {{isPoint:boolean, rgbAttrKey:any, pointAttrs:object}} ctx
 * @param {string|null|undefined} asked
 * @returns {string[]}
 */
export function i3sTileAttributes(ctx, asked) {
  if (!ctx?.isPoint || !ctx.pointAttrs) return [];
  if (/^(none|0|false)$/i.test(String(asked ?? '').trim())) return [];
  if (asked) return wantedAttributeNames(asked).filter((k) => ctx.pointAttrs[k]);
  return ctx.rgbAttrKey == null ? Object.keys(ctx.pointAttrs) : [];
}

// ── Node boxes larger than the layer ─────────────────────────────────────────────────────────────
// Some published layers carry node OBBs far larger than the data: Lota_House_HR_SL (tiles.arcgis.com, a house in
// Brisbane, store.extent 5 km wide) has leaf boxes with half-sizes of 400 to 5 600 km and a root of 162 744 km. A 3D
// Tiles client then finds the layer in view, and refines it, from anywhere on Earth. No node can be larger than the
// layer's own extent, so the half-sizes are capped to twice the extent's half-diagonal (or its height range, and
// never below 1 km), in the units the OBB uses: metres for a geographic layer, CRS units for a projected one.
const M_PER_DEG = 111320;
/** The largest half-size a node of this layer may have, or null when the layer states no usable extent. */
export function i3sObbCap(sl, isGeographic) {
  let ext = sl?.store?.extent;
  if (!(Array.isArray(ext) && ext.length >= 4) && sl?.fullExtent) { const f = sl.fullExtent; ext = [f.xmin, f.ymin, f.xmax, f.ymax]; }
  if (!Array.isArray(ext) || ext.length < 4 || !ext.slice(0, 4).every(Number.isFinite)) return null;
  const [x0, y0, x1, y1] = ext;
  let hx = Math.abs(x1 - x0) / 2, hy = Math.abs(y1 - y0) / 2;
  if (isGeographic) {
    if (Math.abs(y0) > 90 || Math.abs(y1) > 90) return null;              // not degrees after all
    const lat = ((y0 + y1) / 2) * Math.PI / 180;
    hx *= M_PER_DEG * Math.max(Math.cos(lat), 0.01); hy *= M_PER_DEG;
  }
  const half = Math.hypot(hx, hy);
  if (!(half > 0)) return null;
  const f = sl?.fullExtent, dz = f && Number.isFinite(f.zmin) && Number.isFinite(f.zmax) ? Math.abs(f.zmax - f.zmin) : 0;
  return Math.max(1000, 2 * half, dz);
}
/** Caps an OBB's half-sizes (in place) to `cap`; returns the OBB. */
export function clampObb(obb, cap) {
  if (!cap || !Array.isArray(obb?.halfSize)) return obb;
  if (obb.halfSize.some((h) => h > cap)) obb.halfSize = obb.halfSize.map((h) => Math.min(h, cap));
  return obb;
}

// ── Bounding box from OBB (cheap pass — no geometry) ──────────────────────────────────────────
// Convert the node OBB to an axis-aligned box in the shared root frame by enclosing its 8 corners.
// (Enclosing AABB always contains whatever the OBB contains, so the box ⊇ mesh regardless of the
//  OBB orientation — avoids the offline draft's "rotated box doesn't contain mesh" pitfall.)
// Shared with the offline converter (i3sParse.js), which derives its geometric errors from the same box.
// A projected layer's corners go through proj4 to the root frame; between corners the surface bends by up to d²/8R
// (0.7 m over 6 km), which the box is padded by.
const EARTH_R = 6378137;
function obbToEnuBox(ctx, obb) {
  if (!ctx.projected) {
    // a geographic OBB centre is (lon, lat, height): heights above sea level move up by the geoid height there
    if (ctx.geoid && ctx.isGeographic) { const [lon, lat, h] = obb.center; obb = { ...obb, center: [lon, lat, h + geoidHeight(lon, lat)] }; }
    return obbToFrameBox(obb, ctx.isGeographic, ctx.toEnu);
  }
  const { toLocal } = ctx.projected;
  const e = obbToBox(obb, false), p = new Float64Array(3);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    toLocal(e[0]+sx*e[3]+sy*e[6]+sz*e[9], e[1]+sx*e[4]+sy*e[7]+sz*e[10], e[2]+sx*e[5]+sy*e[8]+sz*e[11], p);
    for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
  }
  const d = Math.hypot(max[0] - min[0], max[1] - min[1]), pad = d * d / (8 * EARTH_R) / Math.min(1, ctx.projected.zUnit);   // z is in the layer's unit
  const c = [0, 1, 2].map((k) => (min[k] + max[k]) / 2), h = [0, 1, 2].map((k) => Math.max((max[k] - min[k]) / 2 + pad, 0.5));
  return [c[0], c[1], c[2], h[0], 0, 0, 0, h[1], 0, 0, 0, h[2]];
}

/** A node's OBB as an axis-aligned box in its CRS, [x0,y0,z0, x1,y1,z1]: the grid its vertices are placed on (mesh-tile.js). */
function obbSourceBox(obb) {
  const e = obbToBox(obb, false), ex = [0, 1, 2].map((k) => Math.abs(e[3+k]) + Math.abs(e[6+k]) + Math.abs(e[9+k]));
  return [e[0] - ex[0], e[1] - ex[1], e[2] - ex[2], e[0] + ex[0], e[1] + ex[1], e[2] + ex[2]];
}

/**
 * `&ge=density`: the error of every node with children, from the top down (core/geometric-error.js).
 *   1. the layer's own answer, when the node has a `lodThreshold` the layer's `lodSelectionMetricType` explains:
 *      the screen size of the node's bounding sphere above which it is refined, turned into the error that switches
 *      at the same distance for a 16 px target. Node pages store an OBB and no sphere, so the sphere is the OBB's
 *      (radius = the length of halfSize). Capped by the parent's error only.
 *   2. else the density rule: min(k · √(largest face of the OBB / vertexCount), the box rule, the parent's error),
 *      k = 1 for mesh vertices, 1.5 for points. A point cloud's `density-threshold` is the same rule with the
 *      layer's own area in place of the face, and is capped the same way.
 * Leaves stay at 0. `vertexCount` is in the node pages (`mesh.geometry.vertexCount`; top-level for a point cloud).
 */
function applyDensityRule(ctx, tile, nodeOf, parentError) {
  if (!tile.children?.length && tile.frontier == null) return;
  const node = nodeOf.get(tile), half = node.obb?.halfSize;
  const count = node.mesh?.geometry?.vertexCount ?? node.vertexCount;
  const lod = i3sNodeLod(node, ctx.lodMetric);
  const own = lod && half ? i3sLodError({ ...lod, radius: Math.hypot(...half), vertexCount: count }) : null;
  const boxError = tile.geometricError;
  if (own != null) tile.geometricError = Math.min(own, /density/i.test(lod.metricType) ? boxError : Infinity, parentError);
  else tile.geometricError = densityError({ sides: half?.map((h) => 2 * h), count, k: ctx.isPoint ? DENSITY_K.points : DENSITY_K.mesh, boxError, parentError });
  for (const c of tile.children ?? []) applyDensityRule(ctx, c, nodeOf, tile.geometricError);
}

const nodeHasGeometry = (n) => !!(n.mesh?.geometry) || Number.isInteger(n.resourceId);

/** The texture of a layer without node pages: its name from the node's document, its format the layer's first raster one. */
function legacyTextureFormat(ctx, name) {
  const png = ctx.textureEncoding.find((e) => /png/i.test(e)) && !ctx.textureEncoding.some((e) => /jpe?g/i.test(e));
  return png ? { name, ext: 'png', mimeType: 'image/png' } : { name, ext: 'jpg', mimeType: 'image/jpeg' };
}

/**
 * The nodes under `startKeys`, read level by level: a level is read whole, then the next one if there is room for it
 * within `budget` nodes and `maxLevels` levels. When the budget stops it before the tree ends, the levels below the
 * deepest one of at most BUDGET.maxFrontier nodes are dropped again (their pages stay read, for the fragments). Returns the
 * nodes kept, by key.
 */
async function readLevels(ctx, startKeys, maxLevels, budget) {
  if (ctx.legacy) budget = Math.min(budget, BUDGET.legacy);
  const byKey = new Map(), levels = [];
  let keys = startKeys, cut = false;
  while (keys.length) {
    const read = (await Promise.all(keys.map((k) => ctx.getNode(k).catch((e) => { if (e.transient) throw e; return null; }))))
      .filter((n) => n && !byKey.has(n.key));
    for (const n of read) byKey.set(n.key, n);
    levels.push(read);
    const next = read.flatMap((n) => childIndices(n)).filter((k) => !byKey.has(k));
    if (!next.length || levels.length >= maxLevels) break;
    if (byKey.size + next.length > budget) { cut = true; break; }
    keys = next;
  }
  if (cut) while (levels.length > 1 && levels[levels.length - 1].length > BUDGET.maxFrontier) for (const n of levels.pop()) byKey.delete(n.key);
  return byKey;
}

/**
 * The tiles of the nodes read (readLevels), from `node` down. A node whose children were not read is a frontier: after
 * the error pass it gets one child, with its box and its error, whose content is the fragment of the levels under it.
 * `uris.tile(key)` and `uris.fragment(key, error)` spell the URIs, which differ between a tileset.json and a fragment.
 */
function nodeTiles(ctx, node, byKey, nodeOf, uris, seen = new Set()) {
  seen.add(node.key);
  const box = obbToEnuBox(ctx, node.obb);
  const tile = { boundingVolume: { box }, geometricError: 0, refine: 'REPLACE' };
  if (nodeHasGeometry(node)) tile.content = { uri: uris.tile(node.key) };
  const childKeys = childIndices(node), kids = [];
  for (const k of childKeys) { const c = byKey.get(k); if (c && !seen.has(k)) kids.push(nodeTiles(ctx, c, byKey, nodeOf, uris, seen)); }
  if (kids.length) tile.children = kids;
  else if (childKeys.some((k) => !byKey.has(k))) tile.frontier = node.key;
  // GE shrinks with depth: half the box diagonal for interior nodes, 0 at leaves (the offline converter's rule too).
  tile.geometricError = i3sBoxError(box, childKeys.length > 0);
  nodeOf.set(tile, node);
  return tile;
}

/** Each frontier tile points to its fragment, with the error it was given (after the density pass, which may lower it). */
function linkFragments(tile, uris) {
  if (tile.frontier != null) {
    // the error as the URI spells it, so the fragment's root repeats exactly the pointer's
    const error = +tile.geometricError.toPrecision(9);
    tile.children = [{ boundingVolume: tile.boundingVolume, geometricError: error, refine: 'REPLACE',
      content: { uri: uris.fragment(tile.frontier, error) } }];
    delete tile.frontier;
    return;
  }
  for (const c of tile.children ?? []) linkFragments(c, uris);
}

const uriSet = (url, geRule, tilePrefix, fragmentPrefix) => {
  const enc = encodeURIComponent(url), ge = geRule === 'density' ? '&ge=density' : '';
  return {
    tile: (key) => `${tilePrefix}${key}.glb?url=${enc}`,
    fragment: (key, error) => `${fragmentPrefix}${key}.json?url=${enc}${ge}&pe=${error}`,
  };
};

async function buildTileset(ctx, urlParam, { geRule, hierarchy, depth } = {}) {
  // cache=hierarchy (an export) reads the whole tree; depth=0 the root alone (what /aggregate needs to place a child)
  const whole = hierarchy === 'eager';
  if (whole) await ctx.loadAllPages();
  const byKey = await readLevels(ctx, [ctx.rootKey], depth === 0 ? 1 : Infinity, whole ? Infinity : BUDGET.root);
  const rootNode = byKey.get(ctx.rootKey);
  if (!rootNode) throw new Error(`I3S root node (${ctx.rootKey}) missing`);
  const nodeOf = new Map();                               // tile → its node, for the density pass
  const uris = uriSet(urlParam, geRule, 'tile/', 'i3s/node/');
  const root = nodeTiles(ctx, rootNode, byKey, nodeOf, uris);
  if (geRule === 'density') applyDensityRule(ctx, root, nodeOf, Infinity);
  if (depth === 0) { delete root.children; delete root.frontier; } else linkFragments(root, uris);
  if (ctx.isGeographic) {
    const { EAST:E, NORTH:N, UP:U, originEcef:o } = ctx;
    root.transform = [ E[0],E[1],E[2],0, N[0],N[1],N[2],0, U[0],U[1],U[2],0, o[0],o[1],o[2],1 ];
  } else if (ctx.projected) root.transform = ctx.projected.transform.slice();
  return {
    asset: tilesetAsset('i3s'),
    geometricError: root.geometricError || 1e6,
    root,
    extensionsUsed: ['3DTILES_content_gltf'],
  };
}

/**
 * The fragment under one node: a tile with the node's box and the error it had in the tileset above (`parentError`),
 * whose children are the next BUDGET.fragmentLevels levels of nodes, cut again at their own frontier. It inherits the root
 * transform from the tileset that points to it, so it has none. Its URIs are relative to /stream/i3s/node/.
 */
async function buildFragment(ctx, urlParam, key, { geRule, parentError } = {}) {
  const node = await ctx.getNode(key);
  if (!node) return null;
  const byKey = await readLevels(ctx, childIndices(node), BUDGET.fragmentLevels, BUDGET.fragment);
  const nodeOf = new Map(), uris = uriSet(urlParam, geRule, '../../tile/', '');
  const box = obbToEnuBox(ctx, node.obb);
  const error = Number.isFinite(parentError) ? parentError : i3sBoxError(box, true);
  const seen = new Set([node.key]);
  const children = childIndices(node).map((k) => byKey.get(k)).filter(Boolean).map((c) => nodeTiles(ctx, c, byKey, nodeOf, uris, seen));
  if (geRule === 'density') for (const c of children) applyDensityRule(ctx, c, nodeOf, error);
  const root = { boundingVolume: { box }, geometricError: error, refine: 'REPLACE', children };
  linkFragments(root, uris);
  return { asset: tilesetAsset('i3s'), geometricError: error, root, extensionsUsed: ['3DTILES_content_gltf'] };
}

// Minimal valid glTF 2.0 GLB with an empty scene — served when a node advertises content but its
// geometry is missing/empty, so renderers don't error on a 404 (they just draw nothing for it).
const EMPTY_GLB = (() => {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: generator('i3s') }, scene: 0, scenes: [{ nodes: [] }] }), 'utf8');
  const pad = (4 - (json.length & 3)) & 3;
  const out = Buffer.allocUnsafe(12 + 8 + json.length + pad);
  let o = 0;
  out.writeUInt32LE(0x46546C67, o); o += 4; out.writeUInt32LE(2, o); o += 4; out.writeUInt32LE(out.length, o); o += 4;
  out.writeUInt32LE(json.length + pad, o); o += 4; out.writeUInt32LE(0x4E4F534A, o); o += 4;
  json.copy(out, o); o += json.length; out.fill(0x20, o, o + pad);
  return out;
})();

// An ArcGIS answer of HTTP 200 whose body is a JSON error ({"error":{"code":404,…}}), not the resource asked for.
export const isJsonError = (b) => !!b && b.length < 4096 && b[0] === 0x7b && b.toString('latin1', 0, Math.min(b.length, 64)).includes('"error"');

const MESH_TASKS = new URL('./tile-tasks-mesh.js', import.meta.url).href;   // what a tile worker runs (TILED_WORKERS)

async function serveTileGlb(ctx, key, opts = {}) {
  const node = await ctx.getNode(key);
  if (!node || !nodeHasGeometry(node)) return EMPTY_GLB;
  const res = node.mesh?.geometry ? node.mesh.geometry.resource : node.resourceId;

  const layout = ctx.geometryOf(node);
  // &attributes=: the ones asked for that this point cloud has, { glTF name: { key, encoding, valueType } }, or null
  // Nothing asked, and a point cloud without an RGB attribute: its intensity and classification (i3sTileAttributes).
  const wanted = i3sTileAttributes(ctx, opts.attributes);
  const attrInfo = wanted.length ? Object.fromEntries(wanted.map((k) => [k, ctx.pointAttrs[k]])) : null;
  const spec = { schema: layout.schema, isGeographic: ctx.isGeographic, zUnit: ctx.zUnit, center: node.obb?.center, originEcef: ctx.originEcef,
    EAST: ctx.EAST, NORTH: ctx.NORTH, UP: ctx.UP, isPoint: ctx.isPoint, wantsRgb: ctx.isPoint && ctx.rgbAttrKey != null, attributes: attrInfo, layerId: attrInfo ? ctx.layerId : undefined, geoid: ctx.geoid,
    projected: ctx.projected && node.obb ? { crs: ctx.projected.crs, origin: ctx.projected.origin, transform: ctx.projected.transform, zUnit: ctx.projected.zUnit, sc: obbSourceBox(node.obb), geoid: ctx.geoid } : null };
  const getTexture = async () => {
    // Texture: node.mesh.material.{definition,resource} — resource is the SAME per-node resource
    // bucket geometry uses, definition indexes materialDefinitions[] for the format lookup. Unlike
    // geometry (always literally `<n>.bin`), a texture's on-disk name convention differs by source mode:
    // a live ArcGIS SceneServer accepts the BARE name (`nodes/<res>/textures/0`, its REST layer strips
    // any `.bin`/`.json` suffix but otherwise serves whatever's asked); an SLPK archive has NO bare-name
    // alias at all (@loaders.gl's SLPKArchive only knows `.jpg`/`.png`/`.ktx`/… — verified: bare 404s,
    // `.jpg` succeeds), and an extracted-SLPK mirror keeps the same real on-disk filenames. Try bare
    // first (the common case), fall back to the real extension. A layer names all its textures one way: the
    // spelling that gave a picture last is tried first for the next node (ctx.names).
    let texture;
    const mat = node.mesh?.material;
    if (mat && (mat.legacyTexture || mat.resource >= 0)) {
      // a layer without node pages names its texture in the node's document, in the layer's first raster encoding
      const fmt = mat.legacyTexture ? legacyTextureFormat(ctx, mat.legacyTexture) : ctx.textureFormatFor(mat.definition ?? 0);
      if (fmt) {
        // Some ArcGIS SceneServer CDN responses come back HTTP 200 with a JSON error BODY instead of a
        // real 404 (observed intermittently against the live Rancho Mesh service) — validate the magic
        // bytes before trusting either candidate, so a flaky/mismatched response falls through to
        // "untextured" instead of embedding `{"error":...}` as if it were image data.
        const isRaster = (b) => b && b.length > 4 && (
          (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||                          // JPEG
          (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47));          // PNG
        const base = `nodes/${mat.resource}/textures/${fmt.name}`;
        const names = [base, `${base}.${fmt.ext}`];
        let bytes;
        for (const withExt of ctx.names.textureExt ? [true, false] : [false, true]) {
          try { const b = await ctx.getFile(names[withExt ? 1 : 0]); if (isRaster(b)) { bytes = b; ctx.names.textureExt = withExt; break; } } catch (e) { if (e.transient) throw e; /* try next */ }
        }
        if (bytes) texture = { bytes, mimeType: fmt.mimeType };
      }
    }
    return texture;
  };
  // PointCloud RGB: a separate per-node attribute resource (`nodes/<res>/attributes/<key>`, no trailing page segment).
  const getRgb = () => ctx.getFile(`nodes/${res}/attributes/${ctx.rgbAttrKey}`);
  // The texture and the RGB attribute are asked for with the geometry, not after it: a node is two requests either
  // way, and they now overlap (they were one round trip after the other). Awaited where they were, errors included.
  const texP = getTexture(); texP.catch(() => {});
  const rgbP = spec.wantsRgb ? getRgb() : null; rgbP?.catch(() => {});
  // The scalar attributes too: one resource each. One that cannot be read is left out of the tile (null), unless the
  // failure is transient: the tile is then an error, so it is asked again rather than cached without its attribute.
  const attrP = attrInfo ? Promise.all(wanted.map((k) => ctx.getFile(`nodes/${res}/attributes/${attrInfo[k].key}`).catch((e) => { if (e.transient) throw e; return null; })))
    .then((bufs) => Object.fromEntries(wanted.map((k, i) => [k, bufs[i]]))) : null;
  attrP?.catch(() => {});

  let buf;
  // The empty tile is for a node whose geometry is not there. One that could not be read is an error, so it gets asked again.
  // A layer keeps its geometry under one of two paths: the one that answered last is asked first (ctx.names).
  // A mesh layer may declare an uncompressed buffer and serve only its Draco one (ArcGIS answers HTTP 200 with a JSON
  // error body for the other): once that is seen, its Draco buffer is asked first (ctx.names.draco).
  const dracoPath = !ctx.isPoint && layout.draco >= 0 ? `nodes/${res}/geometries/${layout.draco}` : null;
  if (dracoPath && ctx.names.draco) {
    try { buf = await ctx.getFile(dracoPath); } catch (e) { if (e.transient) throw e; }
    if (!isDraco(buf)) buf = undefined;
  }
  if (!buf) {
    const paths = [`nodes/${res}/geometries/${layout.bufIdx}.bin`, `geometries/${res}.bin`];
    try { buf = await ctx.getFile(paths[ctx.names.flatGeometry ? 1 : 0]); if (isJsonError(buf)) throw new Error('JSON error body'); }
    catch (e) {
      if (e.transient) throw e;
      try { buf = await ctx.getFile(paths[ctx.names.flatGeometry ? 0 : 1]); if (isJsonError(buf)) throw new Error('JSON error body'); ctx.names.flatGeometry = !ctx.names.flatGeometry; }
      catch (e2) {
        if (e2.transient) throw e2;
        buf = undefined;
        if (dracoPath && !ctx.names.draco) {
          try { buf = await ctx.getFile(dracoPath); } catch (e3) { if (e3.transient) throw e3; }
          if (isDraco(buf)) ctx.names.draco = true; else buf = undefined;
        }
        if (!buf) return EMPTY_GLB;
      }
    }
  }
  if (isDraco(buf)) {
    // Draco → the uncompressed layout, read as such from here on (on this thread: a worker gets plain geometry)
    const d = await decodeI3sDraco(buf);
    if (!d) return EMPTY_GLB;
    buf = d.buf;
    spec.schema = { ...layout.schema, ...d.schema, encoding: undefined };
  }

  const here = async () => { const glb = await i3sNodeGlb(buf, spec, () => texP, () => rgbP ?? getRgb(), () => attrP); return glb ? Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength) : EMPTY_GLB; };
  const pool = tilePoolFor(MESH_TASKS);
  if (!pool) return here();
  // TILED_WORKERS: this thread fetches what the node may need (geometry, texture, RGB attribute); a worker decodes
  // and builds the GLB. A tile the workers had no memory for is built here instead (runTileTaskOr).
  const texture = await texP;
  let rgbBuf = null;
  if (spec.wantsRgb) { try { rgbBuf = await rgbP; } catch (e) { if (e.transient) throw e; } }
  const attrBufs = await attrP;
  const geometry = ownBytes(buf);
  const glb = await runTileTaskOr(pool, MESH_TASKS, 'i3sTileTask', { buf: geometry, spec, texture, rgbBuf, attrBufs }, [geometry.buffer], here);
  return !glb ? EMPTY_GLB : Buffer.isBuffer(glb) ? glb : Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength);
}

// Pure builders for the /stream dispatcher.
export const i3sTileRe = /^[\w-]+$/;
export async function i3sTileset(url, opts = {}) {
  return buildTileset(await getCtx(url), url, opts);
}
/** The fragment under node `key` (see buildFragment), or null when there is no such node. */
export async function i3sFragment(url, key, opts = {}) {
  return buildFragment(await getCtx(url), url, key, opts);
}
export async function i3sTile(url, key, opts = {}) { return serveTileGlb(await getCtx(url), key, opts); }

// Direct /i3s/* HTTP routes were removed 2026-07-02 — /stream/tileset.json?format=i3s&url=<…> covers tileset serving.
// The lazy fragment continuation (/stream/i3s/node/<key>.json) came back on 2026-12-05, cut by a node budget: reading
// every node page first made a 300,000-node layer a 108 MB tileset JSON, and a 3 s answer with whatever was read by then.
