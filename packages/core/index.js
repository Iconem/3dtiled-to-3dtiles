/**
 * 3dtiles-convert-core — shared machinery for the 3dtiled-to-3dtiles converters.
 *   SPZ-v2 + GLB splat encoder (async/parallel gzip), POINTS GLB, parallelism, format detection.
 * See ARCHITECTURE.md.
 */
export { buildSpzBuffer, shDegreeOf, shParam, SH_VALUES, SH_BAND_VALUES, buildSpzGlb, buildSplatTileGlb, computeBounds } from './spz-glb.js';
export { buildPointsGlb, buildPointsGlbDocument, srgbToLinear, pickAttributes, wantedAttributes, wantedAttributeNames, attributesSpec, POINT_ATTRIBUTES } from './points-glb.js';
export { parallelMap, WorkerPool, defaultConcurrency, tileWorkerCount, setTileWorkers, tilePool, tilePoolFor, runTileTask, runTileTaskOr, convertTiles, isMemoryFailure, tileFallbacks, ownBytes } from './parallel.js';
export { detectFormat, detectFormatByName } from './detect.js';
export { keyToCoords, coordsToKey, octreeChildKeys, octreeSubCube, cubeToBox,
         buildExplicitTree, buildSubtreeBuffer, keptSubtree, subtreeRootKeys,
         parseSubtreeBuffer, loadSubtree, subtreeBufferUri, morton2Decode, morton3Decode } from './tiling.js';
export { implicitVolume } from './implicit-volume.js';
export { DEG, llhToEcef, ecefToLlh, enuFrame, enuMatrix, georefFromCrs, crsToEcef, epsgOfCrs, ensureCrs, crsDefinition, curvedLocalizer, curvedTileLocalizer, curvedParam, placementParam, mat4Invert, cgcs2000Lon0, lccGeoref, LCC_LOCAL_UPRIGHT, mat4Multiply, placementMatrix, isEcefPlaced, applyPlacement, applyVerticalOffset, georeferenceOf, stampGeoreference } from './geo.js';
export { verticalUnitOf, verticalCodeUnit, i3sVerticalUnit, wktHeightsAreGravity } from './vertical.js';
export { Source } from './source.js';
export { CORS, sendJson, sendGlb, sendBin, sendErr } from './http.js';
export { buildImplicitTileset } from './octree.js';
export { decompressGlb, glbNeedsDecode } from './gltf-decompress.js';
export { decompressTile, compressTile } from './gltf-tiles.js';
export { leanGlb } from './gltf-lean.js';
export { compressGlb } from './gltf-compress.js';
export { progressStart, progressTick, progressDone, progressGet } from './progress.js';
export { LasWriter, writeLasBuffer, lasHeaderBuffer, lasRecordBuffer, LAS_RECORD_LEN } from './las-writer.js';
export { lasRecords, readLasField, LAS_RGB } from './las-format.js';
export { memoizeAsync, sizedLru } from './cache.js';
export { requestSource, fetchSource, fetchSourceJson, fetchSourceRange, isAbsent, httpStatusOf, hostLimit, isLenientHost } from './source-fetch.js';
export { openZip, writeZip } from './zip.js';
export { SSE_TARGET, DENSITY_K, screenDiameterError, boxSides, largestFace, densitySpacing, densityError, i3sLodError, geRuleParam } from './geometric-error.js';
export { eachTriangle, cutGlb, emptyGlb, pngOf } from './gltf-cut.js';
export { meshParts, coarseMesh, coarseGlb, meshAsPart, decodeImage } from './gltf-coarse.js';
export { buildExplicitTileset } from './implicit-expand.js';
