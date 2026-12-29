# Which program wrote each tileset of the aggregate sets

`tiler-detect.mjs` reads the name of the program that wrote a tileset from the tileset's own files. Its answers
for every entry of `packages/tile-server/aggregate-sets/*.json` are in
`scripts/tilers/aggregate-tilers.json`, keyed by the entry's `url`.

Node 20 or later, no dependency.

## Run it

    node scripts/tilers/tiler-detect.mjs <url>                     one tileset, prints its record
    node scripts/tilers/tiler-detect.mjs <url> --format=i3s        when the address does not show the format
    node scripts/tilers/tiler-detect.mjs --set photomeshes-world   one set (a name or a path; repeat --set for more)
    node scripts/tilers/tiler-detect.mjs --all --summary           every set, then the tables below

| Option | Effect |
|---|---|
| `--out <file>` | where the records are written. With `--all`: `scripts/tilers/aggregate-tilers.json` |
| `--refresh` | ask every entry again |
| `--retry-failed` | ask again only the entries that could not be read last time |
| `--summary` | rewrite the tables at the end of this page from the records and the set files (no network when given alone) |

Answers are cached in `scripts/tilers/work/cache/`, one file per address (git-ignored). A second run asks only what
is new. A full run is about 30,000 requests and takes about 30 minutes.

To copy the answers into the set files:

    node scripts/tilers/merge-tilers.mjs --dry-run
    node scripts/tilers/merge-tilers.mjs

It adds `tiler` and `tiler_from` to each entry whose record names a program, matched by `url`, and touches nothing
else. Run it when nobody else is editing the set files.

The docs page *Aggregate tilers* (`apps/docs/content/docs/guide/aggregate-tilers.mdx`) shows the same counts, per
program and format, per set and per signal, from `apps/docs/public/data/aggregate-tilers.json`. Rebuild it after a
merge, with no network:

    node scripts/tilers/tilers-stats.mjs

## How it asks

- At most 12 requests per tileset, 8 at a time in all, 4 per host, 20 s each.
- A 429 or a 5xx is tried twice more, after 1.5 s and 4.5 s, or after the server's `Retry-After`.
- A host that fails 8 entries in a row is left alone for the rest of the run.
- Tiles are read by their first 256 KB (`Range`), and once more up to 4 MB when the glTF JSON is longer.
- Only plain GETs. A set with `requiresEnv` is skipped. A host that answers 401 or 403 is skipped. No key or token
  is sent. The four buckets that answer only a request from their viewer (Tokyo, Shizuoka, Digital Twin Victoria, and
  Leica Geosystems' sample meshes since 2026-12-27) get the `Referer` the tile server sends them (`HOST_HEADERS` in
  `proxy-live.js`), allowed by the owner on 2026-12-26.
- `--timeout=<s>` (default 20) gives each request longer: Tokyo's `tileset.json` files weigh 10 to 18 MB.
- For an I3S layer on ArcGIS Online it reads the public item of the service (`serviceItemId`) and keeps only the
  name of a program found there. Owners and descriptions are not kept.

## A record

    "https://…/tileset.json": { "tiler": "Agisoft Metashape", "tiler_version": "Agisoft Metashape",
      "tiler_from": "glTF generator", "evidence": "tileset asset {…} · b3dm · …", "checked": "2026-12-24" }

| Field | Meaning |
|---|---|
| `tiler` | the program, under one name per program; `null` when the files name none |
| `tiler_version` | the text the name came from (`FME 2024.1.3.0`, `SURE 2026.1.4`, `Entwine 2.1.0`), or `null` |
| `tiler_from` | the signal that gave the name (below) |
| `evidence` | what was read, in one line: enough to check the answer by hand |
| `checked` | the day it was read |

To put a new program under one name, add a line to `NAMES` in `tiler-detect.mjs`.

## The signals, most trusted first

### 3D Tiles

1. **File names.** A root that points to `L<n>/<XX>/<x>_<y>_<z>_lv<n>_0.json` and tiles named
   `<x>_<y>_<z>_lv<N>_group_<i>_<j>.b3dm` are Esri ArcGIS Reality, the former nFrames SURE. These meshes name no
   program anywhere. The proof is Esri's own demo tileset of Zürich, published as made with ArcGIS Reality, which has
   this layout:
   <https://tiles.arcgis.com/tiles/oQnbmhWcCuy4gMUa/arcgis/rest/services/Zurich__mesh_3dtiles/3DTilesServer/tileset.json>.
   `tiler_from`: `file names`.
2. **The glTF `asset.generator`** of the first content: `Agisoft Metashape`, `TerraExplorer`, `ContextCapture`,
   `DJI Terra`, `FME`… The content is the first tile down the first branch that has one, through nested tilesets,
   inside a b3dm, i3dm, cmpt or glb, glTF 1 included. Up to three tiles are tried until one names a generator.
   `tiler_from`: `glTF generator`.
3. **The tileset's `asset`**: `generator`, `extras.generator` (Esri's Gaussian splat layers say `SURE 2026.1.4` or
   `Reality Engine 2025.5.7` there), `generatetool` (cesiumlab), `extras.ion` (Cesium ion), or the layer name
   `Gaussian splat layer` that Esri writes when it gives no generator.
4. **Nothing**: `tiler` is `null` and the evidence is kept.

**Last writer, not the tiler.** `glTF-Transform`, `draco_decoder`, `gltf-pipeline`, `gltfpack`, `COLLADA2GLTF`,
`obj2gltf` and placeholder strings name whatever wrote the file last. If the tileset's asset names a tiler, that one is taken. Otherwise the
name is kept as read and `tiler_from` says `glTF generator (last writer, not the tiler)`.

### I3S

I3S has no field for the program that wrote a layer. What the script reads, most trusted first:

1. **The layer's `version` field**, where a program writes its own name in it: `DJI Terra`, and the dataset names
   of Melown's pipeline (`vadstena.…`). Other layers hold a GUID there, or a dataset name that says nothing.
   `tiler_from`: `I3S layer version field`.
2. **A GUID one program always writes** (`I3S_CONSTANTS` in the script). These are inferred, not documented, and
   `tiler_from` says so:
   - `00294823-18be-4784-8ae2-3d6c2cd672ae` as the layer's `version`: 482 layers of 90 publishers, and all 112 of
     them whose ArcGIS item names a program name Metashape. Store 1.6 layers carry the same GUID as the store's
     `id` (113 layers; of the 5 whose item names a program, 3 say Metashape).
   - `21b25d6c-cb7c-47de-8c63-7fb0859643c1` as the store's `id`: 27 layers of 17 publishers, among them Skyline's own
     cloud; the 3 whose item names a program say PhotoMesh.
3. **The publisher's words.** The tags, keywords, title, summary and description of the service's public ArcGIS
   item, then the layer and service names, are searched for a program (`Drone2Map`, `Site Scan`, `ArcGIS Reality`,
   `ContextCapture`, `Metashape`, `Pix4D`, `PhotoMesh`…). A drone's brand alone is not taken. This is what the
   publisher wrote, not what the files say: `tiler_from` ends with `(the publisher's words)`. Drone2Map before
   2023 ran on Pix4D's engine, so the tag does not say which engine made the mesh.
4. **Layer keys.** A `3DObject` layer with `ZFactor`, `associatedLayerID` or `featureidMappedFromFS` was built by
   ArcGIS from a feature layer (ArcGIS Pro or ArcGIS Online publishing): `Esri ArcGIS (scene layer built from
   features)`.
5. **Otherwise `null`.** The evidence keeps what could tell writers apart later: layer type, store profile, version
   and id, the layer's `version` GUID, node pages or one document per node (with the root's and its children's ids
   and the geometry path), geometry buffers, texture formats, `normalReferenceFrame`.

Integrated meshes and point cloud scene layers without any of these stay unnamed: 3,930 of the 6,724 I3S entries.
A layer `version` of `1.6` goes with Pix4D on the 11 layers whose publisher names a program (31 layers in all): too
few to make a rule of.

### Point clouds and splats

| Format | Read | `tiler_from` |
|---|---|---|
| Potree | `metadata.json` (format 2.0, written by PotreeConverter 2) or `cloud.js` (format 1.x, PotreeConverter 1). Neither holds the converter's own version | `Potree metadata.json version`, `Potree cloud.js version` |
| EPT | `software` in `ept.json` (Untwine), else `software` and `version` in `ept-build.json` (Entwine) | `EPT ept.json software`, `EPT ept-build.json software` |
| COPC | the LAS header: generating software (bytes 58 to 89), then system identifier (bytes 26 to 57), from the first 1 KB. `LASzip DLL 3.4 r3` is the compression library: the program that called it is not named, and `tiler_from` says so | `LAS header generating software`, `LAS header system identifier` |
| SOG | `asset.generator` of `meta.json`, or of `lod-meta.json` | `SOG meta.json asset.generator` |
| 3D Tiles `pnts` | a point tile holds no generator: only the tileset's `asset` can name the writer | as for 3D Tiles |

## Limits

- One tileset, one name: a tileset joined from several tilers gets the name found in its first tiles.
- A generator is a string anybody can write. Skyline's tiles say `TerraExplorer` whether PhotoMesh or TerraExplorer
  wrote them.
- A re-hosted tileset keeps the name of the program that wrote the tiles, not of the service that hosts it.
- An ArcGIS Reality mesh gives no version and no product (Reality Studio, Reality for ArcGIS Pro, SURE).
- The LAS header of a COPC file may name the program that wrote the source LAS, kept by the converter.
- Entries behind a key are not read: 72 on 2026-12-26, among them Vexcel (10) and ArcGIS services that ask for a
  token (18). The 141 of the Tokyo, Shizuoka and Victoria buckets, skipped until 2026-12-24 for want of a `Referer`,
  are read since 2026-12-26: 136 named (Tokyo 67 and Shizuoka 35 by Cesium ion; Victoria 33 by i3s-to-3dtiles and 1
  by Bentley ContextCapture), 5 read but not named.
- A name the script does not know is kept as the file gives it (`tjh`, `ClientFormatEncoding`, `DasV0713`).
- The item of an ArcGIS service is read on ArcGIS Online only, not on other portals.

## Counts

Rewritten by `--summary`. An address listed in several sets counts once in the first table and once per set in the
second.

<!-- tables:start -->
Checked 2026-12-24: 11789 different addresses in 25 sets.

| Program | 3dtiles | i3s | potree | ept | copc | sog | lcc2 | all |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| Entwine |  |  |  | 3083 |  |  |  | 3083 |
| Esri Drone2Map |  | 1056 |  |  |  |  |  | 1056 |
| Esri Site Scan |  | 713 |  |  |  |  |  | 713 |
| PotreeConverter |  |  | 671 |  |  |  |  | 671 |
| Agisoft Metashape | 37 | 604 |  |  |  |  |  | 641 |
| Safe FME | 314 |  |  |  |  |  |  | 314 |
| Esri ArcGIS Reality (nFrames SURE) | 281 | 23 |  |  |  |  |  | 304 |
| Skyline TerraExplorer / PhotoMesh | 244 |  |  |  |  |  |  | 244 |
| Cesium ion | 138 |  |  |  |  |  |  | 138 |
| DJI Terra | 2 | 116 |  |  |  |  |  | 118 |
| LASzip DLL |  |  |  |  | 113 |  |  | 113 |
| Bentley ContextCapture | 20 | 88 |  |  |  |  |  | 108 |
| Pix4D | 1 | 45 |  |  |  |  |  | 46 |
| Skyline PhotoMesh |  | 42 |  |  |  |  |  | 42 |
| i3s-to-3dtiles | 33 |  |  |  |  |  |  | 33 |
| Esri ArcGIS (scene layer built from features) |  | 31 |  |  |  |  |  | 31 |
| Esri ArcGIS | 26 |  |  |  |  |  |  | 26 |
| PLATEAU GIS Converter (nusamai) | 14 |  |  |  |  |  |  | 14 |
| Melown Vadstena |  | 13 |  |  |  |  |  | 13 |
| Bentley iTwin Capture Modeler | 7 | 3 |  |  |  |  |  | 10 |
| glTF-Transform (last writer, not the tiler) | 10 |  |  |  |  |  |  | 10 |
| virtualcitySYSTEMS | 9 |  |  |  |  |  |  | 9 |
| 3dgs-ply-3dtiles-converter | 6 |  |  |  |  |  |  | 6 |
| cesiumlab | 6 |  |  |  |  |  |  | 6 |
| XGRIDS LCC2 exporter |  |  |  |  |  |  | 6 | 6 |
| RealityCapture |  | 5 |  |  |  |  |  | 5 |
| splat-transform (PlayCanvas) |  |  |  |  |  | 4 |  | 4 |
| GeoFox | 3 |  |  |  |  |  |  | 3 |
| GISBox | 3 |  |  |  |  |  |  | 3 |
| qwertyuiop@774bd4fe67703fbf60f9c02f3ba7963qwertyuiop (last writer, not the tiler) | 3 |  |  |  |  |  |  | 3 |
| tjh | 3 |  |  |  |  |  |  | 3 |
| Vricon | 3 |  |  |  |  |  |  | 3 |
| Others, 1 or 2 entries each: loaders.gl tile-converter, TileBuilder, 3dgs-io, Agisoft PhotoScan, cityjson-convert, ClientFormatEncoding, COLLADA2GLTF (last writer, not the tiler), DasLOD, DasV0713, from_supersplat.py, Geoflow / tyler, Luciad_Tileset_V1.0, OpenDroneMap, osgb converter, PDAL, pg2b3dm, XtraServer (interactive instruments) | 16 | 2 |  |  | 1 |  |  | 19 |
| not named by the files | 100 | 3748 |  |  | 1 |  |  | 3849 |
| not read (host down, gone or behind a key) | 77 | 47 | 9 | 9 |  |  |  | 142 |
| **all** | 1356 | 6536 | 680 | 3092 | 115 | 4 | 6 | 11789 |

| Set | entries | programs |
|---|--:|---|
| `aerometrex` | 11 | Bentley ContextCapture 11 |
| `buildings-3d` | 75 | Esri ArcGIS (scene layer built from features) 28, virtualcitySYSTEMS 6, TileBuilder 2, Cesium ion 1, cityjson-convert 1, Geoflow / tyler 1, glTF-Transform (last writer, not the tiler) 1, RealityCapture 1, 2 other programs 2, not named by the files 9, not read (host down, gone or behind a key) 23 |
| `cities` | 57 | Skyline TerraExplorer / PhotoMesh 21, Bentley ContextCapture 6, Esri ArcGIS Reality (nFrames SURE) 3, Skyline PhotoMesh 2, Agisoft Metashape 1, not named by the files 21, not read (host down, gone or behind a key) 3 |
| `disasters` | 234 | Esri Site Scan 233, Skyline PhotoMesh 1 |
| `esri-3d` | 2 | Esri ArcGIS Reality (nFrames SURE) 2 |
| `esri-pointclouds-intensity` | 367 | Esri Drone2Map 1, not named by the files 365, not read (host down, gone or behind a key) 1 |
| `esri-pointclouds` | 954 | Esri Drone2Map 96, Esri Site Scan 64, Agisoft Metashape 5, Pix4D 3, DJI Terra 2, Agisoft PhotoScan 1, not named by the files 782, not read (host down, gone or behind a key) 1 |
| `esri-sites` | 2609 | Esri Drone2Map 779, Agisoft Metashape 399, Esri Site Scan 265, DJI Terra 83, Bentley ContextCapture 44, Pix4D 25, Esri ArcGIS Reality (nFrames SURE) 9, Skyline PhotoMesh 8, 5 other programs 14, not named by the files 980, not read (host down, gone or behind a key) 3 |
| `flai` | 113 | LASzip DLL 113 |
| `funes` | 2 | splat-transform (PlayCanvas) 2 |
| `heritage-meshes` | 35 | Agisoft Metashape 10, Esri Drone2Map 7, Esri Site Scan 2, not named by the files 16 |
| `japan-pointclouds` | 109 | Cesium ion 108, not named by the files 1 |
| `lidar-usa-regional` | 2236 | Entwine 2236 |
| `lidar-usa` | 841 | Entwine 841 |
| `openheritage3d` | 441 | PotreeConverter 441 |
| `photomeshes-world` | 1184 | Agisoft Metashape 197, Esri ArcGIS Reality (nFrames SURE) 54, Esri Site Scan 53, Skyline TerraExplorer / PhotoMesh 45, Bentley ContextCapture 40, Esri Drone2Map 32, Skyline PhotoMesh 25, DJI Terra 12, 18 other programs 54, not named by the files 625, not read (host down, gone or behind a key) 47 |
| `plateau` | 315 | Safe FME 301, PLATEAU GIS Converter (nusamai) 14 |
| `pointclouds-world` | 403 | PotreeConverter 224, Entwine 6, Cesium ion 3, Agisoft Metashape 1, Esri ArcGIS Reality (nFrames SURE) 1, Esri Site Scan 1, not named by the files 143, not read (host down, gone or behind a key) 24 |
| `restricted-meshes` | 242 | i3s-to-3dtiles 33, Esri ArcGIS Reality (nFrames SURE) 19, Esri Drone2Map 16, Melown Vadstena 12, Esri Site Scan 5, DJI Terra 4, Pix4D 4, Agisoft Metashape 2, 6 other programs 8, not named by the files 139 |
| `small-scans` | 264 | Esri Drone2Map 53, Esri ArcGIS 10, Esri Site Scan 9, Esri ArcGIS Reality (nFrames SURE) 6, Pix4D 5, 3dgs-ply-3dtiles-converter 4, DJI Terra 4, Agisoft Metashape 2, 4 other programs 4, not named by the files 160, not read (host down, gone or behind a key) 7 |
| `splats-world` | 148 | Esri ArcGIS Reality (nFrames SURE) 110, Esri ArcGIS 15, Cesium ion 8, 3dgs-ply-3dtiles-converter 2, not named by the files 13 |
| `vendor-meshes` | 790 | Skyline TerraExplorer / PhotoMesh 177, Esri Site Scan 61, Esri Drone2Map 59, Esri ArcGIS Reality (nFrames SURE) 41, Agisoft Metashape 22, DJI Terra 13, Cesium ion 10, Pix4D 8, 11 other programs 23, not named by the files 358, not read (host down, gone or behind a key) 18 |
| `vendor-scans` | 345 | Esri ArcGIS Reality (nFrames SURE) 59, Esri Site Scan 20, Esri Drone2Map 13, XGRIDS LCC2 exporter 6, Agisoft Metashape 2, Cesium ion 1, Esri ArcGIS 1, from_supersplat.py 1, not named by the files 237, not read (host down, gone or behind a key) 5 |
| `vexcel` | 10 | not read (host down, gone or behind a key) 10 |
| `world-sampler` | 11 | Entwine 2, splat-transform (PlayCanvas) 2, Cesium ion 1, PotreeConverter 1, Skyline PhotoMesh 1, Skyline TerraExplorer / PhotoMesh 1, not named by the files 1, not read (host down, gone or behind a key) 2 |
<!-- tables:end -->

## Where this came from

A first version, in Python and for the 3D Tiles entries of the open set only, was written beside the Blender add-on
(<https://blender-3dtiles.iconem.com/dev/gltf-to-blender/#other-tilers-that-overlap-their-tiles>), which is where the
ArcGIS Reality file-name rule was found. What the tilers' tiles look like is on the docs page
`apps/docs/content/docs/references/tiling/meshes.mdx`.
