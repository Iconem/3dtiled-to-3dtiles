/**
 * i3s-live.js — live **I3S → OGC 3D Tiles** streaming middleware (on-the-fly serving).
 *
 * "v2", built on the loaders.gl SDK for robust I3S/SLPK access (@loaders.gl/i3s SLPK archive +
 * scene-layer/nodepage parsing), reusing this repo's proven I3S geometry decoder + ENU placement.
 *
 * Like the other streaming adapters, the tree is built from metadata only:
 *   tileset.json  → read 3dSceneLayer.json + all nodepages (node OBBs + children + mesh refs).
 *                   Each node's bounding box comes from its OBB (no geometry decode). Content URIs
 *                   route back to our /tile endpoint. One shared ENU→ECEF root transform.
 *   tile/<i>.glb  → fetch ONE node's uncompressed DefaultGeometrySchema buffer, decode it, place
 *                   vertices in the shared ENU frame, and build a glTF (TRIANGLES / POINTS) on demand.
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
 *   GET /stream/tile/<nodeIndex>.glb?format=i3s&url=<same URL>
 */
import zlib from 'node:zlib';
import { parseSLPKArchive } from '@loaders.gl/i3s';
import { geodeticToEcef, childIndices, obbToFrameBox, i3sBoxError, i3sNodeLod } from '../i3s-to-3dtiles/src/i3sParse.js';
import { i3sNodeGlb } from './mesh-tile.js';
import { tilePoolFor, runTileTaskOr, ownBytes, enuFrame, memoizeAsync, requestSource, fetchSource as fetchBuf, fetchSourceRange, densityError, i3sLodError, DENSITY_K } from '../core/index.js';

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
    const restPath = rel === '3dSceneLayer.json' ? `layers/${layerId}` : `layers/${layerId}/${rel.replace(/\.(json|bin)$/, '')}`;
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
  if (uncompressedBufferIndex < 0 && hasDraco)
    throw new Error('I3S layer is Draco-only — not supported (no Draco decoder in this adapter).');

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
  const sr = sl.spatialReference || sl.store?.spatialReference;
  const isGeographic = (sr?.latestWkid === 4326 || sr?.wkid === 4326);

  // PointCloud RGB (when present) is NOT part of DefaultGeometrySchema — it's a separate per-node
  // resource, `nodes/<res>/attributes/<key>` (see lepccDecode.js's header comment for the URL
  // convention wrinkle that hid this for a while). Find the attributeStorageInfo entry, if any.
  const rgbAttrInfo = (sl.attributeStorageInfo || []).find(a => /rgb/i.test(a.encoding || a.name || ''));
  const rgbAttrKey = rgbAttrInfo ? rgbAttrInfo.key : null;

  // Load node pages: page 0 synchronously (fast cold start), then remaining pages in parallel background.
  const nodes = [];
  const addNodes = (pg) => { for (const n of pg.nodes) { if (Number.isInteger(n.index)) nodes[n.index] = n; else nodes.push(n); } };

  const pg0 = JSON.parse((await getFile('nodepages/0.json')).toString('utf8'));
  addNodes(pg0);
  if (!nodes.length) throw new Error('No node pages (nodepages/0.json). Legacy 3dNodeIndexDocument not supported.');
  let _allPagesLoaded = pg0.nodes.length < nodesPerPage;   // true if single page

  // Pull remaining pages in parallel batches in the background so the full explicit tree is ready —
  // always (2026-07-02: dropped the lazy on-demand-page mode; I3S has no persisted spatial index to make
  // a partial read meaningful, and node pages are cheap JSON metadata, not geometry, so eager cold start
  // is already fast). `i3sTileset` waits up to 3s for this before falling back to whatever's loaded.
  // A page that could not be read is not the end of the pages: it stops the load with an error, and the next call resumes
  // from that page. Taking it for the end lost every node after it, for the life of the process.
  let nextPage = 1, pagesLoad = null;
  const loadPages = () => {
    if (_allPagesLoaded) return Promise.resolve();
    return pagesLoad ??= (async () => {
      const BATCH = 8;
      while (!_allPagesLoaded) {
        const batch = Array.from({ length: BATCH }, (_, i) => nextPage + i);
        const results = await Promise.allSettled(batch.map(p => getFile(`nodepages/${p}.json`).then(b => JSON.parse(b.toString('utf8')))));
        for (const r of results) {
          if (r.status === 'rejected' && r.reason?.transient) throw r.reason;
          // Some SceneServers answer a missing page with HTTP 200 + an ArcGIS error envelope
          // (`{error:{code:404,...}}`) instead of a real 404 — `getFile` sees that as success, so this
          // isn't caught by `.status !== 'fulfilled'`. Treat a page with no `.nodes` array the same as
          // end-of-pagination (verified against USGSNYC_2014_LiDAR, whose page 0 has exactly
          // nodesPerPage nodes, forcing this exact boundary case).
          if (r.status !== 'fulfilled' || !Array.isArray(r.value.nodes)) { _allPagesLoaded = true; break; }
          addNodes(r.value);
          nextPage++;
          if (r.value.nodes.length < nodesPerPage) { _allPagesLoaded = true; break; }
        }
      }
    })().finally(() => { pagesLoad = null; });
  };
  loadPages().catch(e => console.warn(`[i3s-live] node pages stopped at ${nextPage}, the next tileset request resumes: ${e.message}`));

  // Shared ENU frame at the root OBB centre (geometry + boxes stored in ENU metres; only the root
  // tile carries the ENU→ECEF transform — descendants inherit it, mirroring the offline converter).
  const originGeo  = isGeographic ? nodes[0].obb.center : [0, 0, 0];
  const originEcef = geodeticToEcef(originGeo);
  const { EAST, NORTH, UP } = enuFrame(originGeo[0], originGeo[1]);
  const toEnu = (e) => { const dx=e[0]-originEcef[0], dy=e[1]-originEcef[1], dz=e[2]-originEcef[2];
    return [dx*EAST[0]+dy*EAST[1]+dz*EAST[2], dx*NORTH[0]+dy*NORTH[1]+dz*NORTH[2], dx*UP[0]+dy*UP[1]+dz*UP[2]]; };

  console.log(`[i3s-live] ${url} → ${layerType} v${sl.store?.version}, ${nodes.length} nodes from page 0 (${isGeographic ? 'WGS84' : 'local'})`
    + `${_allPagesLoaded ? '' : ' — loading remaining pages in background'}`);
  return {
    getFile, nodes, schema, isGeographic, layerType, textureFormatFor, rgbAttrKey,
    isPoint: POINT_TYPES.has(layerType),
    // how a node's lodThreshold reads (mesh layers: nodePages; point clouds: store.index), for &ge=density
    lodMetric: sl.nodePages?.lodSelectionMetricType ?? sl.store?.index?.lodSelectionMetricType ?? null,
    bufIdx: uncompressedBufferIndex >= 0 ? uncompressedBufferIndex : 0,
    originEcef, EAST, NORTH, UP, toEnu,
    loadPages, get _allPagesLoaded() { return _allPagesLoaded; },
    names: { textureExt: false, flatGeometry: false },   // how this layer spells its resources, learnt from the last answers (serveTileGlb)
  };
});

// ── Bounding box from OBB (cheap pass — no geometry) ──────────────────────────────────────────
// Convert the node OBB to an axis-aligned box in the shared ENU frame by enclosing its 8 corners.
// (Enclosing AABB always contains whatever the OBB contains, so the box ⊇ mesh regardless of the
//  OBB orientation — avoids the offline draft's "rotated box doesn't contain mesh" pitfall.)
// Shared with the offline converter (i3sParse.js), which derives its geometric errors from the same box.
const obbToEnuBox = (ctx, obb) => obbToFrameBox(obb, ctx.isGeographic, ctx.toEnu);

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
  if (!tile.children?.length) return;
  const node = nodeOf.get(tile), half = node.obb?.halfSize;
  const count = node.mesh?.geometry?.vertexCount ?? node.vertexCount;
  const lod = i3sNodeLod(node, ctx.lodMetric);
  const own = lod && half ? i3sLodError({ ...lod, radius: Math.hypot(...half), vertexCount: count }) : null;
  const boxError = tile.geometricError;
  if (own != null) tile.geometricError = Math.min(own, /density/i.test(lod.metricType) ? boxError : Infinity, parentError);
  else tile.geometricError = densityError({ sides: half?.map((h) => 2 * h), count, k: ctx.isPoint ? DENSITY_K.points : DENSITY_K.mesh, boxError, parentError });
  for (const c of tile.children) applyDensityRule(ctx, c, nodeOf, tile.geometricError);
}

const nodeHasGeometry = (n) => !!(n.mesh?.geometry) || Number.isInteger(n.resourceId);

function buildTileset(ctx, urlParam, geRule) {
  const enc = encodeURIComponent(urlParam);
  const nodeOf = new Map();                               // tile → its node, for the density pass

  const buildTile = (idx, seen) => {
    const node = ctx.nodes[idx];
    if (!node || seen.has(idx)) return null;
    seen.add(idx);
    const box = obbToEnuBox(ctx, node.obb);
    const tile = { boundingVolume: { box }, geometricError: 0, refine: 'REPLACE' };
    if (nodeHasGeometry(node)) tile.content = { uri: `tile/${idx}.glb?url=${enc}` };
    const kids = [];
    for (const ci of childIndices(node)) { const c = buildTile(ci, seen); if (c) kids.push(c); }
    if (kids.length) tile.children = kids;
    // GE shrinks with depth: half the box diagonal for interior nodes, 0 at leaves (the offline converter's rule too).
    tile.geometricError = i3sBoxError(box, kids.length > 0);
    nodeOf.set(tile, node);
    return tile;
  };

  const root = buildTile(0, new Set());
  if (!root) throw new Error('I3S root node (index 0) missing');
  if (geRule === 'density') applyDensityRule(ctx, root, nodeOf, Infinity);
  if (ctx.isGeographic) {
    const { EAST:E, NORTH:N, UP:U, originEcef:o } = ctx;
    root.transform = [ E[0],E[1],E[2],0, N[0],N[1],N[2],0, U[0],U[1],U[2],0, o[0],o[1],o[2],1 ];
  }
  return {
    asset: { version: '1.1' },
    geometricError: root.geometricError || 1e6,
    root,
    extensionsUsed: ['3DTILES_content_gltf'],
  };
}

// Minimal valid glTF 2.0 GLB with an empty scene — served when a node advertises content but its
// geometry is missing/empty, so renderers don't error on a 404 (they just draw nothing for it).
const EMPTY_GLB = (() => {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] }), 'utf8');
  const pad = (4 - (json.length & 3)) & 3;
  const out = Buffer.allocUnsafe(12 + 8 + json.length + pad);
  let o = 0;
  out.writeUInt32LE(0x46546C67, o); o += 4; out.writeUInt32LE(2, o); o += 4; out.writeUInt32LE(out.length, o); o += 4;
  out.writeUInt32LE(json.length + pad, o); o += 4; out.writeUInt32LE(0x4E4F534A, o); o += 4;
  json.copy(out, o); o += json.length; out.fill(0x20, o, o + pad);
  return out;
})();

const MESH_TASKS = new URL('./tile-tasks-mesh.js', import.meta.url).href;   // what a tile worker runs (TILED_WORKERS)

async function serveTileGlb(ctx, idx) {
  const node = ctx.nodes[idx];
  if (!node || !nodeHasGeometry(node)) return EMPTY_GLB;
  const res = node.mesh?.geometry ? node.mesh.geometry.resource : node.resourceId;

  const spec = { schema: ctx.schema, isGeographic: ctx.isGeographic, center: node.obb?.center, originEcef: ctx.originEcef,
    EAST: ctx.EAST, NORTH: ctx.NORTH, UP: ctx.UP, isPoint: ctx.isPoint, wantsRgb: ctx.isPoint && ctx.rgbAttrKey != null };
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
    if (mat && mat.resource >= 0) {
      const fmt = ctx.textureFormatFor(mat.definition ?? 0);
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

  let buf;
  // The empty tile is for a node whose geometry is not there. One that could not be read is an error, so it gets asked again.
  // A layer keeps its geometry under one of two paths: the one that answered last is asked first (ctx.names).
  const paths = [`nodes/${res}/geometries/${ctx.bufIdx}.bin`, `geometries/${res}.bin`];
  try { buf = await ctx.getFile(paths[ctx.names.flatGeometry ? 1 : 0]); }
  catch (e) {
    if (e.transient) throw e;
    try { buf = await ctx.getFile(paths[ctx.names.flatGeometry ? 0 : 1]); ctx.names.flatGeometry = !ctx.names.flatGeometry; }
    catch (e2) { if (e2.transient) throw e2; return EMPTY_GLB; }
  }

  const here = async () => { const glb = await i3sNodeGlb(buf, spec, () => texP, () => rgbP ?? getRgb()); return glb ? Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength) : EMPTY_GLB; };
  const pool = tilePoolFor(MESH_TASKS);
  if (!pool) return here();
  // TILED_WORKERS: this thread fetches what the node may need (geometry, texture, RGB attribute); a worker decodes
  // and builds the GLB. A tile the workers had no memory for is built here instead (runTileTaskOr).
  const texture = await texP;
  let rgbBuf = null;
  if (spec.wantsRgb) { try { rgbBuf = await rgbP; } catch (e) { if (e.transient) throw e; } }
  const geometry = ownBytes(buf);
  const glb = await runTileTaskOr(pool, MESH_TASKS, 'i3sTileTask', { buf: geometry, spec, texture, rgbBuf }, [geometry.buffer], here);
  return !glb ? EMPTY_GLB : Buffer.isBuffer(glb) ? glb : Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength);
}

// Pure builders for the /stream dispatcher.
export const i3sTileRe = /^\d+$/;
export async function i3sTileset(url, opts = {}) {
  const ctx = await getCtx(url);
  // Wait up to 3 s for all node pages so the explicit tree is complete; page 0 is always ready, so a
  // huge layer still degrades to "root + whatever loaded so far" instead of failing outright. Such a
  // tree says so: an export asks again with cache=hierarchy, which waits for every page.
  const pages = ctx.loadPages();
  pages.catch(() => {});
  await (opts.hierarchy === 'eager' ? pages : Promise.race([pages, new Promise(r => setTimeout(r, 3000))]));
  const ts = buildTileset(ctx, url, opts.geRule);
  if (!ctx._allPagesLoaded) ts.asset.extras = { hierarchyIncomplete: true };
  return ts;
}
export async function i3sTile(url, key) { return serveTileGlb(await getCtx(url), Number(key)); }

// Direct /i3s/* HTTP routes were removed 2026-07-02 — /stream/tileset.json?format=i3s&url=<…> already
// covers tileset serving. The lazy fragment continuation (/stream/i3s/node/<n>.json) and lazy tile mode
// (&lazy=1) were removed the same day: I3S has no persisted spatial index to make a partial read
// meaningful, and node pages are cheap JSON metadata (not geometry), so eager cold start is already
// fast — always explicit, matching the Potree 1.x `tiling=explicit` simplification. See CHANGELOG.
