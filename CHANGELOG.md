# Changelog

All notable changes to **3dtiled-to-3dtiles** are documented here.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Changed — 2026-12-29 (XGRIDS scenes restricted; two placed by name, round 9)

- Aggregate sets: the XGRIDS sample scenes count as all rights reserved, the line each scene's manifest carries, and moved from `splats-world` to `vendor-scans` (not open). Two scenes with no georeference that name their site are placed there by name, not aligned: Stanford's Main Quad and the Grotta pool in Prague's Havlíčkovy sady. 6 XGRIDS scenes in all.
- Aggregate sets: the Stanford scene is shifted about 120 m so its footprint, not its scan's start, is centred on the Main Quad.

### Added — 2026-12-29 (zipped LCC2 scenes streamed; XGRIDS samples, round 8)

- Tile server: an LCC2 scene packed in a `.zip` streams by range reads: the archive's directory, then each chunk entry the first time a tile needs it (one range read and one inflate). The zip is never downloaded whole (a 2.5 GB scene shows its first levels after about 6 MB). Small zip reads are cached, so a chunk costs 2 requests instead of 7; LCC v1 zips gain too.
- Core: LCC georeferences in WGS 84 / UTM (EPSG 326xx/327xx) are placed.
- Aggregate sets: 4 XGRIDS sample scenes in `splats-world` (Shenzhen's Greater Bay Area Flower Show and Cultural Palace, Fuyang's Guan Temple, Xiangtan's Confucius Temple), licence not stated. Their 20 other samples have no georeference and are left out.

### Changed — 2026-12-27 (density floor, national crops, hardware makers' samples, round 7)

- Aggregate sets: city-, town- and county-wide lidar under 16 points/m² (0.25 m spacing) is flagged regional (243 entries, e.g. Seattle, Houston, Madrid's full cover, São Paulo 2017): out of `open` and `world`, kept in `open-regional` and `world-all`. Cantabria's 5 region-wide campaigns are flagged too.
- Aggregate sets: 111 cuts of national or state-wide lidar (city clips, campuses, stadiums, tiles of USGS 3DEP, AHN, IGN LiDAR HD, PNOA, NLS Finland, swissSURFACE3D…) dropped; county- or city-wide surveys and the Estonian town surveys stay. 6 cuts that are our only copy of their programme (ICGC, ACT, DGT, ZBGIS) are flagged regional instead.
- Aggregate sets: 215 sample datasets from capture-hardware makers: Wingtra (CC BY 4.0, 34 point clouds and a mesh, in open), Phoenix LiDAR Systems (157 Potree point clouds) and RIEGL (Hallstatt, VZ-600i) in `pointclouds-world` with no licence stated, and 22 Leica CityMapper-2 meshes (Munich, New York, Tokyo; "AS IS" demo data) in `vendor-meshes`.
- Tile server: the proxy sends Leica's sample-viewer Referer to its sample bucket, as it does for Tokyo, Shizuoka and Victoria.
- Counts: open 1,975, licence-unknown 4,492, open-regional 5,099, world 8,296, world-all 11,780. City page: 52 of the cities over a million covered (29 by open data, 4 by point clouds).

### Added — 2026-12-26 (disasters set; legacy I3S fixes, round 6)

- Aggregate sets: new `disasters` set, 234 FEMA / Civil Air Patrol Site Scan flights (224 point clouds, 10 meshes) after 16 events from 2020 to 2024 (hurricanes Ian, Fiona and Lee, eastern Kentucky floods, California storms, the Dixie Fire, 2024 tornadoes, Southeast Texas floods…), each with its event name, date and mission. Public domain (US federal works), so in `open`, `world`, `open-regional` and `world-all`. 6 test flights dropped.
- Aggregate sets: PG&E's Diablo Canyon coast lidar (about 12 pts/m²) flagged regional.
- Tile server: an I3S 1.6/1.7 layer with no `spatialReference` takes its CRS from `store.indexCRS`/`vertexCRS`, or WGS84 when its extent is in degrees (Vricon's Stockholm mesh now sits on Södermalm). Older I3S point-cloud layers name their node pages by first node (`nodepages/64`…): they were read only up to the first page and now load whole (about 51 layers).
- Curation: a density table of the 599 city-, town- and county-wide lidar entries kept in open and world, by points per m².

### Changed — 2026-12-26 (regional lidar narrowed, round 5)

- Aggregate sets: the `regional` flag now holds only national or state-wide lidar programmes and coarse region-wide surveys (39 entries: Slovenia's CLSS, AHN4 provinces, Connecticut and Delaware statewide, Grenada, Bizkaia's province PNOA, Oregon and Yakima consortium surveys, NOAA, DAERA and Scottish forestry coast and region surveys). Town-, city- and county-wide lidar (Tokyo, Shizuoka, Estonian towns, Strasbourg, Lille, Polish cities, Seattle, Houston…) is back in `open` and `world`.
- Madrid: 4 point clouds cut from the city lidar by kilometre blocks dropped as extracts. Capelle aan den IJssel's point cloud moved to restricted-meshes (the municipality reserves all rights).
- FEMA's 227 imagery-derived disaster point clouds (Ian, Fiona, Lee, eastern Kentucky floods, California storms, Dixie Fire, 2024 tornadoes…) stay as they are; their events, areas and densities are listed in the curation review for a possible disasters set.
- Counts: open 1,993, licence-unknown 4,542, open-regional 5,078, world 8,453, world-all 11,682. City page: 57 of the 505 cities over a million covered (29 by open data), 290 of the 3,204 largest places (171 by open data).

### Changed — 2026-12-26 (regional lidar out of open; portal licences, round 4)

- Aggregate sets: 629 entries of airborne programme lidar (Tokyo and Shizuoka, Estonian towns, US state and county lidar, AHN provinces, Galician PNOA, Slovenia's CLSS, Polish city ALS, Strasbourg and Lille metropolis lidar, …) are flagged `regional`. They leave `open`, `open-nc`, `licence-unknown` and `world`, and stay in `open-regional` and `world-all`; the city page counts them as blankets. FEMA's image-derived event point clouds and Houston's `complete_WSL` clouds are left as they are, pending a decision.
- Licences: 294 entries go from licence-unknown to open, the licence taken from the organisation's open-data portal (the item states none): Saitama (PDL1.0, now read as open), Madrid's area surveys (its tunnels, street corridors, bridges and footbridges dropped), Brest, Oberösterreich, Xunta de Galicia, Tallinn, ten German cities, Nice, Šiauliai, Klimadatastyrelsen, CRAIG and others. Rapa Nui and Vermont stay unknown.
- Counts: open 1,711 → 1,783, licence-unknown 4,919 → 4,283, open-regional 4,788 → 5,082, world 8,565 → 7,867, world-all 11,755 → 11,686.
- Tilers: the detector sends the Referer the tile server uses; 136 of the 141 Tokyo, Shizuoka and Digital Twin Victoria tilesets now name their tiler (Cesium ion; Terria's I3S converter; ContextCapture). 7,607 entries named.

### Changed — 2026-12-26 (Sankeys on phones; browser plugins plan)

- Docs: the two Sankey charts (city coverage, aggregate sources) scroll sideways inside their own box on phones instead of widening the page, with a fade on the right edge while part of the chart is hidden.
- Docs: the browser plugins plan records the scope confirmed on 2026-12-26: COPC first (an existing MapLibre plugin such as maplibre-gl-lidar for MapLibre maps, our CopcPlugin for 3DTilesRendererJS), VPC next, I3S only if needed.

### Changed — 2026-12-25 (US lidar out of open; tiler tables in the docs)
- `lidar-usa` (841 USGS 3DEP and NOAA surveys under 50 km) is regional lidar: it left `open` and `world`, like
  `lidar-usa-regional` and `flai`, and stays in `open-regional` and `world-all`; the city page hides it by default.
  New counts: open 1,711, world 8,565, open-regional 4,788, world-all 11,755.
- Docs: new page "Aggregate tilers" with the program that wrote each tileset, by format, by set and by how it was
  told (inferred names marked).

### Added — 2026-12-24 (which program wrote each tileset)
- Aggregate sets: 7,477 entries now carry `tiler` and `tiler_from`, the program that wrote their tiles and how it was
  told (file names, glTF or tileset `asset.generator`, I3S layer signals, Potree/EPT/COPC metadata, or the
  publisher's item). Entwine 3,083, Drone2Map 1,056, Site Scan 719, Metashape 641, PotreeConverter 481, FME 314,
  ArcGIS Reality (SURE) 304, Skyline 286, DJI Terra 118, ContextCapture 107… Rerun with
  `node scripts/tilers/tiler-detect.mjs --all`, then `node scripts/tilers/merge-tilers.mjs`.
- Docs, mesh tilers: ArcGIS Reality (nFrames SURE) entry, how to recognise its unnamed tiles and how they overlap
  (shared triangles along a wandering border: drop duplicates, never clip at a plane); Skyline, DJI Terra, cesiumlab
  entries; overlap table updated; "Which program wrote this tileset".

### Changed — 2026-12-24 (aggregate sets curated, round 3)
- Licences found for 66 more entries, each with its source in `org-terms.json`: Colombia's national parks (CC BY-SA),
  Kreis Unna, Regionalverband Ruhr, Solingen, Remscheid and Soest (dl-de), Lille's 2020 photomesh (Licence Ouverte)
  to open; Kassel and Braunschweig to not open.
- `small-scans` entries now also count in the sets of their licence class: open ones in `open`, unknown ones in
  `licence-unknown`, all of them in `world` (correcting round 2, where they were kept apart).
- 29 dropped surveys of named places restored (Nearmap's Statue of Liberty, US Capitol, Epcot…; Miami districts;
  Cuatro Ciénegas; central Bangkok…). Review lists with viewer links in `scripts/photomesh-search/curation/REVIEW.md`.
- The aggregate tileset names its maker too (`asset.generator`).
- New counts: open 2,552, open-nc 442, open-regional 4,788, licence-unknown 4,919, world 9,406, world-all 11,755.

### Changed — 2026-12-24 (our tiles name their maker; mago reality-mesh option)
- Every tileset.json and glTF we write now names its maker the same way: `asset.generator =
  "3dtiled-to-3dtiles <tool> <version>"` (copc, potree, ept, i3s, sog, lcc, rad, nexus, osgb, 3mx, merge, buildings,
  splats, points, extract, placement…). Tilesets we only pass through (proxy, repair, export) keep their own
  generator and get ours in `asset.extras.generator`, so the original tiler stays visible.
- Tiler, mago 3DTiler: "Reality mesh (photogrammetry)" is now a visible option, not hidden in Advanced. It stays
  off by default (still experimental upstream, needs OpenGL). It is sent only for the mesh types it reads, with
  notes when ADD refinement is ignored or Linux needs `xvfb-run`. New `--highDynamicRange` option beside it.
- Desktop type check runs again (TypeScript 6: no `baseUrl`); the viewer has a `typecheck` script.

### Changed — 2026-12-23 (aggregate sets curated, round 2)
- New set `open-nc` (442): non-commercial licences (CC BY-NC and variants) no longer count as open, among them 427
  of Open Heritage 3D's scans; its CC BY and CC BY-SA scans stay in `open`.
- New set `small-scans` (265): interiors, building models, objects, homes and scans under 20 m, kept apart from
  `world` and `open`.
- Organisation-wide terms found for 47 publishers (each with its source in
  `scripts/photomesh-search/curation/org-terms.json`): 257 entries left the unknown class.
- Utrecht's mesh ("All rights reserved") is no longer served as open data. Open-licensed entries in non-open sets
  promoted to open (14).
- Per-class extracts of point clouds are always dropped (350 more). The 3,681 doubtful entries each got a final
  status (969 kept, 83 to `small-scans`, 2,627 dropped, 2 left for review), listed in `unsure-resolved.jsonl`.
- Providers name the organisation, never an ArcGIS account name.
- New counts: open 2,471, open-nc 442, open-regional 4,707, licence-unknown 4,828, world 9,112, world-all 11,461.

### Changed — 2026-12-22 (aggregate sets curated: licence and relevance)
- Aggregate sets: every ArcGIS entry's licence re-read from its portal item and its organisation's terms; 677 entries
  of unknown licence turned out to state terms (594 open, 83 restricting); restricting entries left the open sets
  (217 moves). 3,575 entries removed as not worth showing: works and engineering surveys (2,198), class extracts of
  national lidar (549), twins (276), unidentified (205), tests, tiny scans, dead links, office interiors, BIM/CAD,
  objects, private homes. Every drop is listed with its reason in `scripts/photomesh-search/curation/drops.jsonl` and
  can be restored. New counts: open 2,714, open-regional 4,950, licence-unknown 7,016, world 11,934, world-all 14,283.

### Changed — 2026-12-22 (city page Sankey and mobile bar; tilers' overlap)
- docs city coverage: the Sankey follows every filter, with no "not covered" branch while "Covered only" is on (now
  in the filter bar); the filter bar stays under the top bar on phones too, secondary filters behind a "Filters" button.
- docs, mesh tilers: from the Blender add-on's measurements, how RealityScan simplifies past its splits, what a clean
  cut costs, and a table of which tilers overlap their tiles (76 public tilesets); rusty-tiles' shared borders.

### Changed — 2026-12-21 (three licence classes)
- Aggregate sets: datasets are open, not open, or of unknown licence (`aggregate-licence.js` reads each entry's
  `licence`). `open` keeps only entries with a stated open licence: 2,317 (was 11,820); `open-regional` 4,553; a new
  set `licence-unknown` holds the 9,503 others; `world` and `world-all` unchanged. The viewer and desktop list it.
- docs: the sources table, both Sankeys and the city coverage page show the three classes; "open only" on the city
  page now means a stated open licence. NRW licence entries checked against open.nrw (both Zero 2.0; sources added).

### Added — 2026-12-21 (docs: cutting RealityScan's tile overlap)
- docs, mesh tilers: how to cut away the overlap between RealityScan tiles, measured by the Blender add-on (one split
  plane for all levels, three ways of placing the cut, limits, why a tiler is the better place for it).

### Changed — 2026-12-21 (tight Potree boxes; open-regional set)
- viewer: native Potree leaves use the octree cube cut to the points' extent (Potree 2 position min/max, Potree 1.x
  `tightBoundingBox`) for frustum, error and the occlusion box test; the cube is kept only where the loader needs it.
  `&ptight=0` brings the cubes back. Mosaic leaves (`&native=1`) carry the tight box as `content.boundingVolume`.
- /stream: explicit and curved Potree trees cut every node box to the points (implicit trees keep the cube).
  Measured on San Pietro (design page 0.12): what loads barely changes; whole clouds drop out only where their box
  is entirely hidden, which a cloud joining several rooms rarely is.
- Aggregate sets: new `open-regional` (`open` plus the US regional lidar); `open` and `world` unchanged.

### Added — 2026-12-21 (search 8: big cities, GSD)
- Aggregate sets: 8 recent public ArcGIS layers (4 site meshes, 1 aerial mesh near Hsinchu, 2 splat tilesets, 1 point
  cloud; one point cloud that now asks for a token removed): open 11,820, world 15,509, world-all 17,858. No new city
  reaches 50 %; what blocks it is recorded in `scripts/photomesh-search/search8/drops.jsonl`.
- `gsdCm` on 62 meshes and splat tilesets and `density` on 10 more point clouds, only where the source states it; the
  city coverage page shows them.

### Changed — 2026-12-21 (city coverage page, round 2)
- docs city coverage: a second mode, the top 20 cities of every country (GeoNames cities15000, CC BY 4.0); a metro
  and a city-centre footprint, either driving the filters; a city counts as covered only from 25 / 50 (default) / 90 %,
  "Covered only" on by default; national and regional lidar blankets hidden by default; point density, USGS quality
  level or GSD shown when known; footprints from each dataset's first content tiles where fetched (cached); subsurface
  models and scale-model scans no longer count as scan meshes; dataset names open in the demo viewer; a Sankey (world →
  continent → covered cities → kinds → licence); the splat chip filters like the others. The page moves next to
  "Finding public photomeshes".

### Fixed — 2026-12-21 (occlusion with a mesh in front of clouds)
- viewer: the occlusion box verdict no longer asks about (or counts as held back) the children of an ADD tile that
  already meets the error target, which the renderer skips anyway; box queries drop 22–36 %. Design page 0.11: San
  Pietro with the nave as a tiled mesh and 10 Potree clouds: `cap`+`boxes` loads 10–13 % fewer cloud files at error
  target 8 (about 1 % at 16), same picture. The measure script reports clouds and meshes apart.

### Added — 2026-12-21 (city coverage page; Draco-only I3S layers)
- docs: new page "City coverage" (guide): the 505 cities of a million people or more (Natural Earth, public domain)
  and how much of each urban footprint the aggregate sets cover with scan meshes, point clouds, LoD1 or LoD2+ buildings
  and splats, open data or not. Sticky filter bar (city search, continent, country, kinds, open only, threshold), KPI
  tiles, ranked charts and a sortable table. Rebuilt offline by `scripts/coverage-stats/city-coverage.mjs`.
- I3S stream: layers whose uncompressed geometry buffer answers a JSON error now fall back to the Draco buffer
  (new `dracoDecode.js`, with the `i3s-scale_x/y` scaling); Draco-only layers are no longer refused. Fixes the HTTP
  500 on San Francisco's buildings, now back in `buildings-3d` (76 layers; open 11,813, world 15,502, world-all 17,851).
- docs sources table: lidar rows without statistics say "no stats" (the statistics crawl is dropped).

### Added — 2026-12-21 (occlusion on San Pietro's 12 Potree clouds)
- viewer: occlusion trial `&occ=realsize`: the ID pass draws points sized from the octree (native Potree leaves,
  adaptive mode) at the viewer's size, not one pixel wide. Off by default.
- scripts: `measure-occlusion.mjs` gains the modes `cap-real` and `cap-noshrink`, prints flicker for walks, and no
  longer counts a step as settled while a nested renderer has no root.
- docs: occlusion design 0.10: San Pietro's 12 Potree clouds as one scene at adaptive point size 1× and 3×. Capping
  and boxes save 0 to 0.4 % as built, 1 to 2 % with a pass that follows the adaptive size. The summary now says
  plainly that they are of little use on point clouds, and why.
- docs: future work: gap filling or a surface depth for points in the occlusion pass (long term, experimental).

### Added — 2026-12-20 (aggregate sets: US lidar, open buildings)
- **Aggregate sets: `lidar-usa`** (841 US lidar surveys under 50 km: 552 USGS 3DEP projects, public domain, and 289
  NOAA Digital Coast data sets, as EPT) joins `open`; **`lidar-usa-regional`** (2,236 surveys of 50 km and more) is in
  `world-all` only, like `flai`.
- `buildings-3d` gains 29 ArcGIS 3D-object layers whose item names an open licence (46 → 75).
- 303 lidar clouds without colour added to `vendor-scans` (+271) and `restricted-meshes` (+32), shaded by intensity
  or class.
- `funes` (CC BY-NC) leaves `open` and stays in `world`. `open` 11,812, `world` 15,501, `world-all` 17,850.
- **Tile server:** an ArcGIS point-cloud layer with no RGB attribute streams its intensity and classification by
  default; `&attributes=none` turns them off. EPT and COPC tiles without colour fields say so (`extras.colorless`,
  `extras.layer`), so the viewer shades them by intensity or class.
- Docs: set tables, search pass 8, the Sankey diagram and the sources table know the second `world-all`-only set.

### Changed — 2026-12-20 (merge --coarse budgets and re-texture)
- **`3dtiled merge --coarse`: default budgets are now 10,000 triangles and 1,024 px per group** (were 200,000 and
  2,048), about one tile of a photogrammetry tiler.
- **`--coarse`: a mesh whose texture islands stop the simplifier gets a new texture**, drawn from the old one onto
  simple charts, instead of colours by vertex. `--coarse-colours` keeps the old behaviour. On real RealityScan roots
  the groups declare 52 / 26 / 11 m where they declared 540 / 280 / 24 m.
- `--coarse`: a chunk with an empty root gives the first tiles with content in each branch, up to 4 levels down
  (was the root's children only). A chunk is simplified on its own only above 200,000 triangles; the merge says how
  many groups are no coarser than their chunks.
- `merge --max-children` is a true maximum: 4 no longer gives 8 groups for stacked chunks.
- Docs: the merge guide has the budget decision, the re-texture steps and a new table on real RealityScan roots.

### Added — 2026-12-20 (occlusion: box verdict before load)
- **viewer: occlusion plugin, box verdict before load** (`?occlusion=cap&occ=boxes`, off by default): a tile whose
  bounding box is hidden behind a mesh is held back before its file is requested, and opens as soon as the box shows.
  ADD children are left out, REPLACE children stay at their own level, a REPLACE tile whose children are all hidden
  does not refine. Closed-rooms mesh: 41 % fewer requests without `delay`, 49 % with it, same picture.
- viewer: points never hide a box before load; trial options `boxes=points`, `boxes=mask`, `nobox`, `noshrink`.
- scripts: `measure-occlusion.mjs` modes `cap-boxes`, `cap-boxes-delay`, `measure-boxes`, `cap-points`, `cap-mask`
  (and `fly-` forms); `--levels` shows tiles seen by 8 pixels or fewer.
- docs: occlusion design page, section 0.9: why capping saves nothing on point clouds (measured), and the box verdict.

### Added — 2026-12-20 (I3S intensity and classification)
- **I3S point clouds pass intensity and classification.** `/stream?format=i3s&attributes=Intensity,Classification`
  decodes the layer's `lepcc-intensity` and `CLASS_CODE` into `_INTENSITY` (uint16) and `_CLASSIFICATION` (uint8),
  as COPC and Potree tiles carry them. Off unless asked: each is one more request a node and a few bytes a point.
- **The `esri-pointclouds-intensity` set no longer draws white.** `/aggregate` asks each entry's stream for the
  attributes its `pointAttributes` names. Under *RGB* the viewer shades a tile without colour by its intensity, on a
  grey ramp fitted per cloud, else by its classes. The I3S pill and aggregates offer *Intensity* and *Classification*.
- I3S point tiles with attributes say `extras.colorless` when they have no colour, and name their layer in `extras.layer`.

### Added — 2026-12-20 (aggregate sets: intensity clouds, licence review)
- **New `esri-pointclouds-intensity` set: 785 ArcGIS lidar point clouds without colour** from 40 countries, public
  layers with an intensity (684), a classification (516) or a grey RGB (46); each entry says which in
  `pointAttributes`. In `open`. They draw white until `/stream` passes the I3S intensity and class attributes.
- **Licence review of the open sets:** 22 entries whose item restricts use left `open`: 20 to `restricted-meshes`
  (163 now), one each to `vendor-meshes` and `vendor-scans`. The rule now also reads "for educational use", Esri's
  G-141 form and a Norwegian non-commercial clause.
- **The 3,509 ArcGIS layers behind a token, checked again:** 3,465 sit in organisations whose subscription ended,
  20 are private, 22 have an unshared service and no published token. One answers again and joined `esri-pointclouds`.
- `open` 10,944, `world` 14,328, `world-all` 14,441. Viewer presets and the desktop set list gain `plateau`,
  `esri-pointclouds`, `esri-pointclouds-intensity`, `vendor-scans` (and `esri-sites` on desktop).

### Fixed — 2026-12-20 (merge review)
- **`3dtiled merge --coarse`: a group's error counts each texture's loss against its own tileset's error.** A detailed
  model beside a flyover no longer raises the flyover's error (8.1 m → 5.9 m on a real set). KTX2 input now has a test.

### Docs — 2026-12-20
- **docs: `--coarse` run on real RealityScan root tiles**, budgets compared on 64 chunks; RealityScan tiles measured
  per level (triangles, textures, errors, texture islands). `--max-children` is the size above which a group is cut,
  not a maximum.
- **docs: what a RealityScan / RealityCapture tileset's tree looks like** (tiling references, meshes): boxes all on the
  root's axes and tight to 0.01 mm, so siblings overlap (3.6 cm median); 2 to 7 children on no grid, closer to a
  k-d tree than an octree.

### Fixed — 2026-12-19 (occlusion plugin, second round of tests)
- **viewer: occlusion plugin (`?occlusion=`), point clouds are now safe to cap.** A refining tile's points are drawn
  smaller in the ID pass, and a tile of points is occluded only if its bounding box is hidden too (WebGL2 occlusion query).
- **viewer: occlusion plugin, clipping planes apply in the ID pass**, the renderer's and each material's.
- **viewer: occlusion plugin, `&occ=delay` no longer redraws a tile at the edge of the view forever.**
- **viewer: occlusion plugin, the shared pass keeps running** when the first renderer stops updating; an empty pass
  reads "no tile to draw yet" instead of "0×0" (this was the "stuck" pass on /world).
- **viewer: `&occ=boxes`** counts the models that arrive with their bounding box hidden (measure only, caps nothing).
- **scripts:** `measure-occlusion.mjs` gains a flight mode, geo stops, `--clip`, `--levels` and box stats;
  `occlusion-fixture.mjs --plan closed` writes an 80-room building.
- **docs: occlusion design page, second round of measurements:** capping saves 19–47 % of requests on closed rooms and
  16–37 % on the San Pietro meshes, with no visible change; nothing on point clouds, splats or open aerial scenes.

### Added — 2026-12-19 (aggregate sets past 10,000 open)
- **Aggregate sets: `open` passes 10,000 datasets** (7,016 → 10,181; `world` 13,542, `world-all` 13,655). Three new sets:
  `esri-pointclouds` (2,632 ArcGIS colour point clouds of single surveys, real colour checked), `plateau` (315 PLATEAU
  textured city models, CC BY 4.0) and `vendor-scans` (902 vendor point clouds and splats, in `world` only);
  `splats-world` grows from 146 to 336.
- Every licence text of the new entries was read: non-commercial, demonstration-only and "not without permission" items
  went to `restricted-meshes` (80 → 142). Layers behind a token, tile grids, twins, tests and misplaced layers are left
  out, each with its reason in `scripts/photomesh-search/search6/drops.jsonl`.
- Docs: a dated section on *Finding public photomeshes*, new counts on *Meta-tilesets* and *Aggregate sources*; the
  Sankey and sources table are regenerated.

### Added — 2026-12-19 (merge: coarse groups)
- **`3dtiled merge --coarse`**: every group of neighbours gets a light mesh of its own (the coarsest level of its tilesets,
  merged, simplified to `--coarse-triangles` 200000, one texture of `--coarse-texture` 2048 px) and becomes `REPLACE`, so a
  far view loads one file instead of every chunk's root. Written beside the tileset in `<name>-coarse/`. Its error comes
  from the mesh: the children's error, plus what the simplification moved, scaled by how much the texture shrank. Off by
  default; tried on generated tilesets only (64 chunks: 2 files from 3 km up instead of 129).

### Docs — 2026-12-18 (roadmap and drafts)
- *Occlusion culling, a design* opens with a short summary and how to try it on the demo viewer.
- Roadmap: preload a camera path, prefetch a swept frustum, coarser tiles while moving, load by attention, and an
  "export to simulator" idea (GLB to USD or MJCF). Upstream drafts: three more small fixes, and a fumadocs search issue.

### Added — 2026-12-18 (occlusion, measured)
- **Viewer: `?occlusion=measure|cap`**, off by default, no control in the panel. A small ID pass of the drawn tiles finds
  those nothing shows; `measure` only counts what capping would save, `cap` stops refining them. On a made-up 36-room
  building: 6 % fewer files (14 % with a refinement delay) for a mesh, with 0.07 % of pixels changed at worst. On San
  Pietro's interior, one open hall, 0 to 4 %. Points are not safe to cap yet. Docs: *Occlusion culling, a design*.

### Fixed — 2026-12-18 (docs search)
- **Docs search puts pages whose title matches first**, then pages with a matching heading. Fumadocs ranked pages by their
  best paragraph only, so *Upstream threads* came fifth for "upstream". Its *Watched closely upstream* section keeps the
  `#watched-closely` link.
- **Docs: how occlusion culling came about in Cesium for Unreal** (2022, Nithin Pranesh and Kevin Ring), on *Loading what
  walls hide*. The #790 comment draft now leads with how TSL's `mrt()` would fit.

### Added — 2026-12-18 (cut a hole where detailed models stand)
- **`3dtiled cut`**: a copy of a general model, an airborne mesh of a town, with a hole where detailed scans stand. The hole
  follows the scans' outline from above, pulled inwards by a margin, and only up to their height. It works on finished
  tilesets, every level, GLB and b3dm. Unchanged files are hard links. Docs: *Merge tilesets*.
- **`3dtiled cut` follows the outline closely**: triangles the edge crosses are split down to half a metre. A skirt
  that hangs from the opened edge is there but off by default (`--skirt 1`): seams are better hidden at runtime. It reads implicit tilesets and `.3tz` archives too, as rusty-tiles writes them.
- **Docs: *Loading what walls hide***: occlusion culling in Cesium for Unreal, threedtiles and Matterport's viewer, and a plan
  for ours. Not built.
- **Docs: *Occlusion culling, a design***: an `OcclusionRefinePlugin` for the viewer, measured first, then capping refinement.
- **Flat map: turning it off gives back another plugin's error hook** instead of removing it.

### Fixed — 2026-12-18 (merge)
- **`3dtiled merge` no longer calls overlapping parts a regular grid.**
- **A folder whose `tileset.json` only points at other tilesets merges those tilesets**, and says so. A folder with a tileset of
  its own and other tilesets below it now stops the merge with an error that lists them: pass its `tileset.json` to
  merge it as one, or the folders below it.

### Added — 2026-12-17 (merge tilesets on disk)
- **`3dtiled merge`**: one `tileset.json` over many, pointing at each root. A folder of chunks (RealityScan parts) is grouped by
  neighbours, as a quadtree or an octree. A recipe nests models: a flyover with holes, a palace in one, its interior, which
  loads only when the camera is near. Docs: *Merge tilesets*.
- **`3dtiled merge --unpack`** takes parts packed as `.3tz`: each is unpacked into a folder beside it, once. Long, narrow sites get
  four groups per level rather than two.
- **`3dtiled serve <tileset.json>` opens a finished tileset as it is**, and prints a link to our viewer. The server does the same
  for a local path on `/tiles`.
- **Docs: ideas for holes nobody cut**, in *Merge tilesets*: from above for a drone scan in an airborne model, and by lines of sight
  for the large triangles that one interior leaks into another.
- **Docs: *Masks made of many volumes***: what exists for masking with up to a million boxes, and what to build.
- **/world: the legend stays visible** when a scan is selected, and the phone's sheet rests as high as its text needs.

### Fixed — 2026-12-17 (desktop: a local tileset.json)
- **A finished 3D Tiles tileset on disk opens in the app.** Its file dialog offered `tileset.json`, but the server refused it.

### Added — 2026-12-17 (desktop: the tiler's own command)
- **Tile raw input shows the tool's own command line**, with its arguments, next to the one that goes through our CLI. One line
  per step, under *More options*, with a copy button, also for a tool that is not installed yet.
- `GET /tilers/command?tool=&input=&out=&opt.<option>=` gives the same (desktop and `TILED_ALLOW_EXPORT=1` only).
- **A warning before mago 3DTiler runs on a very large mesh.** It reads a mesh whole, at about 30 times the file's size in
  memory. When it runs out it can end on "Total Node Count 0" and say no more. The error now repeats the warning.

### Changed — 2026-12-17 (mago 3DTiler 1.18.1)
- **mago 3DTiler goes from 1.17.0 to 1.18.1**: it reports running out of memory, reads the up axis of an FBX, and tiles
  photogrammetry smaller than 25 m. The download is 415 MB.

### Changed — 2026-12-17 (viewer: /world)
- **Three scans replaced**, because their hosts do not let every browser read them: Palmyra, Salvation Mountain and Mount Fuji
  make way for Strasbourg's cathedral, Portland and Kakegawa Castle. Every host of the set now sends its CORS header.
- **Scans stand on the ground.** Helsinki was 18 m too low, Zomba 65 m and Gairagaun 39 m too high, Portland 1.5 m. The
  offsets are in the set itself.
- **The phone's panel is a sheet you drag**, by its handle or anywhere on it. The pills still scroll sideways.

### Fixed — 2026-12-17 (viewer)
- **Gaussian splats trembled in an orthographic view after flying in from afar.** The camera stood 7,000 km back, where 32-bit
  numbers step by half a metre. It now stands near the ground while drawing, with the same picture.
- **Terrain tiles went missing at the edge of the screen** with Mapterhorn. A tile whose own heights are not known yet used
  its parent's, which are coarser, and could be taken for out of view.
- A terrain tile its server fails to send is cut from the level above, instead of being drawn at sea level.
- **A very large Potree 2 cloud never showed.** The whole hierarchy was downloaded first: 862 MB for Strasbourg's 77 billion
  points. It is now read as you go down the cloud.

### Fixed — 2026-12-17 (tile-server: hosts that refuse bursts)
- **A host that drops connections under load is no longer pushed back to the level it refused** for ten minutes, and one failed
  burst lowers its limit once. Each retry cost a 10 s timeout, which made Palmyra and Salvation Mountain take minutes.

### Added — 2026-12-16 (viewer: /world, a small demo page)
- **`/world`: 11 open scans on every inhabited continent, on a globe or a flat map.** No top bar, one narrow panel: a pill per
  scan that flies to it, globe or flat map, perspective or orthographic, the controls, the ground (Google 3D, Cesium World
  Terrain, Mapterhorn) and the tiles' bounds. On a phone the panel is a sheet at the bottom. Its links keep the view:
  `/world?site=helsinki&projection=3857`.
- **`set=world-sampler` holds open licences only**: 5 meshes, 4 point clouds and 2 Gaussian splats, under CC BY or city open
  data. It replaces the first version, where seven clouds were non-commercial. New in it: the Temple of Bel at Palmyra before
  2015 and two splats, aligned by hand on the satellite image.
- Aggregate entries may say what they are and where to look: `kind`, `focus` and `page`, also in `/aggregate/index.json`.

### Added — 2026-12-16 (a single SOG file streams in tiles)
- **`/stream?format=sog` takes a plain SOG (`meta.json`)**, not only a streamed one: the splats are cut in tiles along a
  space-filling curve, with coarse levels on top, as a streamed SOG's are.

### Changed — 2026-12-16 (viewer: on a phone)
- **A tap on a dataset's marker flies to it**, in both renderers. A marker only answered to a mouse before.
- **The top bar folds** to one line with the dataset's name, and opens on a tap. The side panel and the dataset list start folded.
- The tile cache is capped at 400 MB on a phone, whose browser closes a heavier page.

### Fixed — 2026-12-16 (viewer: holes in the ground)
- **A place without Esri's deepest imagery left a hole in the ground** up close (Palmyra under 600 m). The missing image is
  now cut out of the level above.
- A terrain server that is busy is asked again, instead of leaving a hole.
- **A link that opens on the flat map with a camera of its own** opened on the Gulf of Guinea.

### Fixed — 2026-12-16 (viewer: the compass)
- **On the flat map, a click on an axis of the compass looks from that side**, or from above for Z, around what is on screen.
  It threw the camera thousands of kilometres away. On the globe the axes are the Earth's: they show the orientation, and a
  click does nothing.

### Added — 2026-12-16 (viewer: the controls mode works on the flat map)
- **Auto, Orbit, Map, Trackball and Fly on the flat map**, where the *Controls mode* select was off. *Map* is the drag-the-ground
  scheme, in place of Globe. Auto uses it from far away and Orbit near the ground, at the same heights as on the globe: Orbit
  under 3,000 m, Map above 6,000 m, in real metres above the terrain. A change of scheme moves nothing on screen.
- `?controls=` works on both, and *Globe* is kept for when you leave the map.
- **A double-click on the map seen from straight above** no longer leaves the view tilted to one side.

### Docs — 2026-12-16 (the flat map, plainer)
- **Three facts up front**: nothing is unpacked; vertices are moved only in tiles wider than 50 km, once, on the CPU; explicit
  and implicit tilesets behave the same. And how to move around on the map.

### Fixed — 2026-12-16 (heights in feet, every format)
- **A stated vertical unit is now used by I3S layers in a projected CRS, by 3MX and OSGB exports whose SRS is a pair of codes
  (`EPSG:2230+6360`), and by the CityJSON step of Roofer.** They were read in metres, and a 3MX with such an SRS was not placed
  at all. Checked on a quarry in Orange, California, published twice: in feet, and in metres. The two now agree within 0.6 m.
- **I3S layers in degrees use the vertical CRS they name** (`vcsWkid`), metres otherwise, as their specification asks. The I 64
  Poplar Street bridge in Saint Louis (NAVD88 in feet) comes down from 340 m too high. A `heightUnit` label alone is not used
  there: on the layers that can be checked, it is wrong. Nothing is guessed when a source states no unit.
- Compound EPSG codes in feet (8700 to 8800, 7406, 7407) and Esri's own codes are known.
- The heights of an aggregate's placement table and of an OSGB index are metres, and stay so when the CRS is in feet.

### Fixed — 2026-12-16 (31 datasets that were in the sea)
- **More CRSs are known without a network**: the local ones of Sweden (EPSG:3007 to 3018), Finland (3873 to 3885) and Germany
  (31462 to 31469), and 2230 and 3089 in the USA. An I3S or 3MX in another code is looked up at epsg.io, as OSGB was.
- 31 datasets of the shipped sets had no known CRS and were drawn at the equator. They are back in place, and their bounds
  were read again: 22 in Sweden, 5 in Germany, 2 in California, 1 in Finland, 1 in Kentucky.

### Fixed — 2026-12-16 (point-tiler keeps every point when asked; colours of LAS crops)
- **Tile raw input, point-tiler: a *Keep every point* option**, and the finest zoom says what it costs. The tool keeps one
  point per cell of about 1 m at its default zoom (18): 4 179 of our 20 000 sample points. That is its design, not a fault.
- **Colours of a LAS or COPC crop are the source's again.** They were written as the linear values a glTF tile holds, so a
  crop looked too dark.
- PotreeConverter 2's output was compared with its input, point by point: nothing is lost or changed.

### Fixed — 2026-12-16 (implicit tilesets through `/gltf` and `/proxy`)
- **`/gltf` reads implicit tilesets.** Their tile and subtree addresses were left as they were, so the client asked this
  server for them and got `missing ?url=`. They now go through `/gltf`, with `{level}`, `{x}`, `{y}` and `{z}` kept for the
  client to fill in: 60 of 60 tiles of a pg2b3dm sample, 456 of 456 of a streamed COPC, where there were none.
- **Both routes keep the variables of a template that has them in its query**, and follow tiles with several contents, a
  metadata schema, the 1.0 extensions for implicit tiling and several contents, and addresses that start with `/`.
- Exports and statistics fill in a template that names the same variable twice.

### Fixed — 2026-12-16 (crops to COPC)
- **A crop to COPC uses the PDAL that QGIS ships**, with the folders and data that one needs. It only knew `PDAL_BIN`, pixi and
  `PATH`; it now asks the same lookup as the tiler. Without any, the answer (501) says where it looked, before reading tiles.
- A LAS or COPC crop of a very wide box (over 10 degrees) no longer gets wrong coordinates: they overflowed when the box's
  centre was more than 2 147 km from the data.

### Fixed — 2026-12-16 (crops of splats)
- **Splats crop to LAS and COPC**: one point per splat centre, with its degree 0 colour. It gave 0 points, or an error. LAS
  has no field for an opacity: it goes to Intensity (0 clear, 65535 solid). SPZ in glTF and plain `KHR_gaussian_splatting`
  tiles are read, on the server and in the browser.
- **Splat crops of LCC and streamed SOG sources keep the right splats.** They were turned half a turn before they were
  compared with the box: a crop of the Guan Temple sample kept 866 013 splats of the 1 564 535 inside, and a crop of
  Skatepark kept none of 33 166. The saved scene was turned too.

### Fixed — 2026-12-16 (crops of implicit tilesets bounded by a region)
- **A crop of an implicit tileset whose root volume is a `region` finds its tiles.** pg2b3dm writes such tilesets: a crop of
  its Delaware sample gave 0 tiles, it now gives 60. A quadtree cuts longitude and latitude, an octree heights too. On the
  server and in the browser.
- A cropped tileset keeps each tile's own region or sphere. It wrote a box of 1 m in its place.
- **Implicit to explicit, and the exports that use it, place the tiles of a root box that is not centred on the origin**, cut
  a turned box along its own axes, and keep a quadtree's height.

### Fixed — 2026-12-16 (hosted `.3tz` archives)
- **A `.3tz` at a URL is served in place**, by range requests, as a hosted `.3dtiles` already was. It answered 501. The end
  of the archive and its index are read once, then one range per tile. `/3dtiles-self-contained`, `/stream`, crops and
  exports all take it. ZIP64, deflated and Zstandard entries are read, and an archive without an index. A host that ignores
  Range is refused, with an error that says so.
- **Our `.3tz` files now carry the index of the specification.** The packer wrote records of its own, which
  `3d-tiles-tools` refused ("Bad index buffer length"). Archives packed before still open here.
- A tileset in a folder of a package names its tiles from that folder, and files packed gzipped are served unpacked.
- Unpacking a package (`cache=full`) refuses an entry that would be written outside the output folder.

### Changed — 2026-12-16 (desktop: the tool list shows which tilers take the input)
- **Tile raw input: every tiler stays in the list, those that do not take the input greyed out**, each with what it reads.
  A group with no tool for the input starts folded and says so. For an FBX, that leaves mago 3DTiler.
- The input's label says when the file or folder is not found.

### Fixed — 2026-12-16 (desktop: files picked with the Windows dialog)
- **A path with an accent is read as it is.** It came back with a `�` in place of the letter, so the tool then looked for
  a file that does not exist.
- **The path picked is taken at once.** The app waited for the dialog's process to end, and dropped the path when a
  Windows add-on crashed it on the way out, or hung it. A dialog that fails now says so.

### Docs — 2026-12-16 (desktop app page)
- The gallery shows the format menu, and the update toast comes last.

### Fixed — 2026-12-16 (point clouds: heights in feet, and a COPC's heights above sea level)
- **A vertical unit the source states is used.** Autzen Stadium (heights in US survey feet, NAVD88) was drawn 3.28 times
  too tall: the COPC reader cut the vertical part off the CRS before anything read it. Its ground now sits 106.4 m above
  the ellipsoid, 0.25 m from the terrain tiles; it was at 422.9 m. This holds for COPC, EPT, Potree, VPC boxes and the
  offline converters, from WKT1, WKT2, Esri WKT, PROJJSON, proj strings and EPT vertical codes.
- **Nothing is guessed**: a source that states no vertical unit keeps its heights in metres, also when its horizontal unit
  is the foot (`packages/core/vertical.js`, and *Heights in feet* in the supported formats).
- **COPC files that state heights above sea level in a WKT1 get the geoid correction**, as EPT and Potree did: 22 m down in
  Oregon, 45 to 50 m up in France and Germany. The same cut had dropped it. Prebuilt COPC and Potree tilesets and VPC
  boxes now get it too, and a vertical datum marked ellipsoidal (WKT1 type 2002) does not.
- Tiles do not change, except curved ones: the root transform carries the unit. Kept conversions and kept mosaic bounds of
  point clouds are rebuilt. None of the 615 point clouds of the shipped sets that could be read is affected.

### Docs — 2026-12-16 (desktop app page: features first, all the screens, download buttons)
- **[The desktop app's page](/docs/guide/desktop-app) starts with what the app does**: the five tabs, then installing,
  updates, the previews, and the rest. The developer part has its own page,
  [Building the desktop app](/docs/guide/desktop-app-development).
- **All 14 screens in one grid at the top**, light or dark with the page. A click opens one large; the arrow keys go to the
  next, Esc closes. The grid loads small pictures, made by `docs-media.mjs pull`, and a full one only once opened.
- **Download buttons at the top**, for Windows and Linux, and for macOS on the Iconem fork. File sizes are up to date.
- **The open list of tilers is on the main page too**, under *Tile raw input*.

### Changed — 2026-12-16 (desktop: Mac builds on the Iconem fork only)
- **The Mac app is published on one release only**, the
  [Iconem fork's](https://github.com/Iconem/3dtiled-to-3dtiles/releases/tag/desktop-latest). The notes of the jo-chemla
  release say so. GitHub often had no Mac runner free for the second copy. Windows and Linux stay on both.
- On a Mac, the version in the app's footer opens that release.

### Docs — 2026-12-16 (upstream threads)
- **Every thread and draft checked again on GitHub.** glTF-Transform now asks for PR texts written by a person, the five draft branches
  were tested against the current upstream code, and two threads wait for an answer from us.

### Fixed — 2026-12-16 (extract: empty crops)
- **Cropping to GLB, LAS or COPC no longer comes back empty when the tiles use a glTF extension** (quantized or unlit
  tiles, as gocesiumtiler and rusty-tiles write). The tile-server did not declare `@gltf-transform/extensions` and got
  an older copy that cannot work with the glTF-Transform it uses, so each such tile was skipped. Both are declared now.
- **A crop where no tile could be read is now an error** that says why, not an empty file with a success code. A crop that
  lost only some tiles says how many in `X-Extract-Skipped`.

### Changed — 2026-12-16 (tilers: py3dtiles uses 4 jobs)
- **py3dtiles starts 4 jobs instead of one per core.** Each one is a whole Python process: with 18 of them Windows ran out
  of page file and the conversion hung. *Parallel jobs* still takes any number.

### Docs — 2026-12-16 (the flat map)
- **The viewer page has a section on the flat map**: what it unrolls (single tilesets, whole-earth sets, native clouds,
  splats, Google 3D, World Terrain), how, its limits, the `?projection=3857` link, and credit to Garrett Johnson's
  MapProjectionPlugin (3DTilesRendererJS #1704). The user guide links to it.

### Changed — 2026-12-16 (viewer: no vertex work on the flat map, but for very wide tiles)
- **Only tiles wider than 50 km have their vertices moved** to lie flat; every other tile takes one matrix and nothing
  else. The old rule compared two error estimates on each tile. Measured with the matrix alone: 0.7 px off at most on
  Autzen and on the city meshes of Paris and Strasbourg, which nobody can see, but up to thousands of pixels on a
  national cloud, whose coarse points were drawn twice. With the new rule no scene measured is more than 1 px off.

### Added — 2026-12-16 (viewer: Google 3D and Cesium World Terrain on the flat map)
- **The flat map now takes Google Photorealistic 3D Tiles and Cesium World Terrain** as its ground, as the globe does.
  Google's tiles are unrolled one by one like any other tileset; World Terrain is put on the map as each tile is built
  (`lib/flatWorldTerrain.ts`), so imagery is draped on it as before. Seen from straight above in an orthographic view,
  both match the flat map's own terrain to the pixel. Google 3D also works as a dataset.
- **World-wide tiles no longer leave gaps at the edges of the map.** A triangle across the antimeridian is drawn at both
  edges instead of being dropped, so coarse Google tiles overhang the map a little when it is seen whole.

### Fixed — 2026-12-16 (viewer: holes in Cesium World Terrain)
- **No more holes near the camera, on the globe either.** With imagery on, the terrain's finest tiles are split in four
  for sharper images; the Cesium ion plugin took those splits for files and asked the server for them, which has none.

### Fixed — 2026-12-16 (viewer: zooming in no longer stops, and stays on the point)
- **Middle-drag, the wheel and double-click zoom in as far as you like**, on the globe and on the flat map. In the
  orthographic view the globe stopped at 200 m across, and in perspective both stopped 4 to 5 m from the point. Each
  step now covers a share of the distance left, so the zoom slows down and stops only at a millimetre
  (`lib/zoomLimits.ts`).
- **The point picked on button down keeps its place on screen for the whole middle-drag.** In the orthographic view it
  slid by up to 128 px over a long drag, as the zoom followed the cursor; in perspective, by up to 210 px once at the
  limit. Measured now, with real mouse events: under 0.01 px, from 60 km away to 1 cm, and nothing moves on release.

### Changed — 2026-12-15 (viewer: middle-drag and double-click on the flat map)
- **The flat map has the globe's middle-drag and double-click zoom**: toward the point under the cursor, on the data, the
  terrain or the bare map, in perspective and orthographic views, with no jump on release. Both scenes share the code.

### Changed — 2026-12-15 (viewer: tilesets on the flat map)
- **The flat map shows everything the globe does**: single tilesets, whole sets, native Potree leaves and Gaussian
  splats. A set was taken for a scene without coordinates and put whole at San Francisco, native leaves and splats had
  nothing to draw them, and a single tileset waited up to half a minute behind the terrain.
- **Each tile is placed on its own** (`lib/mapProjection.ts`, after Garrett Johnson's MapProjectionPlugin,
  3DTilesRendererJS #1704). A tileset used to be one rigid block: 1.5 km from a site's centre it was 2.5 m off, and at
  Turku, 518 km from the centre of Finland's cloud, 46.6 km. Measured there now: 7 cm on average, 1.8 m at most on tiles
  whose own error is 28 m. A tile takes one matrix (a few microseconds); its vertices move only where that is more than
  10 cm and an eighth of the tile's error off, about 8 ms for a cloud tile of 13,000 points.
- **Set pills, dataset markers, search, city pills, *Auto-zoom* and *Fly to* work there**, in perspective and
  orthographic views, as do the list of datasets in view, point sizes, colours by height, outlines and terrain behind
  data. Switching from the globe keeps the markers.
- **What works on the globe only says so**: snap to ground (a set still snaps, on the server), the crop and transform
  gizmos, the controls mode, Google 3D and Cesium World Terrain.
- The camera no longer jumps above a coarse terrain tile that stands in for the ground while the map loads.

### Fixed — 2026-12-15 (viewer: zooming to a dataset in the orthographic view)
- **Set pills, dataset markers, search results, city pills, shared views and *Fly to* now zoom in the orthographic view
  too.** They moved the camera but not its scale, and an orthographic view shows the same ground from any distance, so
  it stayed as wide as before (19,000 km). The view now spans what perspective sees from there, within 5 % on the
  globe (11 % on a small local scene), and eases to it. The local frame's *Fly to* looks straight down from its range.
- **A wide orthographic view no longer loads every dataset of a set**: one too small on screen waits, as in perspective.

### Docs — 2026-12-15 (desktop app pictures)
- **New pictures of the desktop app**: *Stream live* with a running stream, the update toast on its own, the *Terrain* tab
  with two public sources and its list of sources. The tool list of *Tile raw input* is at the top of its page, with
  all four groups in view.

### Changed — 2026-12-15 (desktop: a smaller app, again)
- **289 MB and 6,464 files fewer on Windows**: the bundled server and its packages go from 554 to 265 MB. Gone: CesiumJS
  for browsers, the inspector of a splat tiler and its three.js, Spark, canvas, and the builds of sql.js, wa-sqlite,
  loaders.gl, three.js and PlayCanvas that nothing loads (`apps/desktop/scripts/prune-bundle.mjs`, on every platform). A
  package is left whole when its files move, or when something else starts to use it.
- **The bundled splat tools are found by their folder**, not through their entry point, which the app may leave out.

### Fixed — 2026-12-15 (desktop: 3d-tiles-tools can open .3dtiles)
- **The bundled 3d-tiles-tools reads and writes `.3dtiles` again.** It brings an older better-sqlite3, shipped without its
  compiled module. That copy is left out of the app, and the one the tile server uses takes its place. No feature of the
  app reached it: packing writes `.3dtiles` with sql.js, and `.3tz` needs no SQLite.

### Fixed — 2026-12-15 (Cesium: a flat point cloud opens in view)
- **The Cesium preview and the viewer's Cesium mode frame the points, not the octree's cube.** A COPC or Potree root's box
  is a cube as tall as the cloud is wide, so the camera aimed far above a flat cloud: Autzen Stadium opened on an empty
  map. They now use the points' own box, which the tile server gives in the root's `extras.tight.box`; a tileset without
  it is framed as before.

### Fixed — 2026-12-15 (desktop: Stream live goes 1, 2, 3, 4)
- **"3 Running streams" is always there.** It was hidden while empty, so the steps read 1, 2, 4. Without a stream it
  says what will appear in it.

### Fixed — 2026-12-15 (desktop: "UpdatePreparationBusy" when updating)
- **An update no longer fails with "UpdatePreparationBusy".** Electrobun's updater works under a lock, and the
  program that installed the last update keeps it while it deletes the old build, about 35 s after the new one has
  opened. The app looks for an update 4 s after its start, so a still newer release always met the lock. A download
  left behind by an app that crashed or was killed holds it too. The app now waits and asks again every 5 s, for up to
  15 minutes, the toast saying *Finishing the last update* or following the other download, and it uses what that
  download finished. If the lock never frees, the message is in plain words.
- **One update check at a time**: the check at start and *Check for updates* share one run. Quitting the app already
  stopped its download (checked with Electrobun 2.0.8's own binaries). Tests: `apps/desktop/test/update-prepare.test.mjs`.

### Docs — 2026-12-15 (desktop app pages)
- **The text of the desktop pages matches the app again**: five tabs, download sizes, the pinned versions, where the
  library is kept, the number of tools and samples, the theme in Settings, and Roofer as a beta. Their pictures are
  retaken from the current view with public samples (foldable tool groups, Roofer, the update toast, Cesium preview).

### Changed — 2026-12-15 (desktop: a smaller app, one update patch)
- **The app is 29 % smaller on Windows**: 260 MB and 3,156 files fewer, of 904 MB and 16,474. Every update reads, writes
  and checks the whole app, so updates have that much less to do. Gone from the bundled packages: WebGPU, SQLite and
  texture tools of other platforms, C++ sources and headers, a second copy of sharp's DLLs, and playcanvas' debug,
  profiler and minified builds (`apps/desktop/scripts/prune-bundle.mjs`, also for macOS and Linux). Checked on a copy of
  the Windows app: each of these packages still does its work, and twelve sources (every sample format) stream.
- **One update patch is kept on the release instead of eight.** Each patch makes the updater read and write the whole
  app, about as long as a full update (210 s and 221 s on one machine, its antivirus scanning), so a chain of them was
  slower than the full download on most connections. An app one build behind uses the patch; older ones download in full.

### Changed — 2026-12-15 (desktop: Roofer's input field)
- **With Roofer chosen, the input field asks for a "Classified LiDAR point cloud"** (LAS, LAZ or COPC, or a folder of
  them), so it is clear before you pick a file.

### Changed — 2026-12-15 (viewer: flat map clipping, same view on the globe and the flat map)
- **Fixed: the flat map was clipped or empty.** Its near and far planes were whatever the globe had last left on the
  camera: after a zoomed-out globe, nothing closer than 14,000 km was drawn. They now follow the height above the map,
  the pivot and the map's corners, in perspective and orthographic views.
- **Switching the flat map on or off keeps the place, scale, heading and tilt**, in both directions, with a short
  crossfade once the new view has its tiles. It is a crossfade of two matched views, not a morph of the globe. No fade
  when the system asks for reduced motion.
- **The flat map has an orthographic camera and the FOV setting**, stays above the terrain, and stops zooming out with
  the map still in view. In an orthographic view its tiles now refine (the renderer measures them without the map's
  scale, `scaleOrthoError`).
- *Auto-zoom to tileset* sets the scale of an orthographic view too.

### Changed — 2026-12-15 (viewer: middle-drag release, trackball, orthographic orbit)
- **After a middle-drag zoom the view stays still.** The drag still zooms toward the point under the cursor; on release
  the orbit pivot stays at the screen centre, at the camera's distance to that point. The turn toward the point and the
  one-off pivot of globe and environment controls (2026-12-11) are gone: those two pick the point under the cursor at
  each rotation.
- **Fixed: Trackball controls did not react** to a rotation or the wheel until something else redrew the view.
- **Fixed: the orthographic camera showed an empty view with Orbit, Trackball and Environment controls** once the scene
  was more than 2 km away, and double-click and middle-drag found nothing there. Its clip planes now follow the ground
  and the data in view (`lib/orthoClip.ts`). Double-click also zooms in an orthographic view.

### Changed — 2026-12-15 (viewer: 3d-tiles-renderer 0.5.5)
- **3d-tiles-renderer 0.5.4 → 0.5.5.** Adaptive point size for octree point clouds (our
  [#1792](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1792)) is now in the release, so the copy in
  `potree-lab/vendor` is gone: the viewer and the Potree lab both use the package. Raster terrain reads every
  elevation level and draws finer meshes.
- **Adapted to the release:** splat tiles count in the tile cache again (`lib/splatPlugin.ts`, as 0.5.5 measures memory
  another way), the child-box sizing follows the new point shader, and changing a point setting no longer fails on
  mosaics with native Potree leaves.
- **Fixed: `psizing=tile` in the URL was ignored.**

### Changed — 2026-12-11 (desktop: Roofer 1.1.0-beta.2, progress, index, Classify first)
- **Roofer buildings (beta) runs Roofer 1.1.0-beta.2.** It streams each building as soon as it is done; the run
  files it into its 1 km square and counts it. The tool card now shows a progress bar (one block per step) and
  *buildings done of total* with the rate. The beta also fixes an occasional hang at the end of a run.
- **Roofer works in 1 km tiles, its own default**, instead of 100 m. The 3D Tiles squares are 1 km too, counted
  from the CRS origin. *Tile size* moved to Advanced.
- **A `.lax` index is written next to the point cloud** before Roofer runs, when none is there (lasindex, from the
  open-source LGPL part of LAStools, downloaded on Windows only, as the Linux build needs a system library; only the program is kept from the 61 MB
  archive). Each tile then reads only its part of the file: on a 1 km² IGN LiDAR HD tile, 309 s → 190 s with 250 m
  tiles, 108 s → 94 s with 1 km tiles. COPC files are left alone (an index made them slower). *Index the point
  cloud* in Advanced turns it off.
- **Roofer takes COPC files** (`.copc.laz`, as IGN publishes LiDAR HD).
- **New option *Classify first*** (off): for a point cloud without ground (2) and building (6) classes, PDAL finds
  the ground and marks flat surfaces 2 m or more above it as buildings, before Roofer. Needs PDAL on the machine
  (QGIS ships it). The helper text now says the point cloud must be classified. At the end, the output says how many
  footprints got no model, and suggests *Classify first* when none did.
- **Tilers CLI: `install` takes the helper runtimes too** (`install lasindex`), and `run --install` fetches a tool's
  optional helpers. The macOS/Linux smoke test checks lasindex.

### Changed — 2026-12-11 (viewer: adaptive point size, flat map switch, middle-drag pivot)
- **Viewer (3DTRjs): point clouds get Potree's adaptive point size by default.** Each point takes the spacing of the
  finest tile loaded around it, so coarse tiles no longer draw blobs next to fine ones. It works on the octree point
  clouds the tile server streams (COPC, Potree, EPT as implicit 3D Tiles), as in the Potree lab. Point cloud settings
  has a *Size mode* list: *Adaptive (Potree)*, *Tile spacing* (the previous behaviour) or *Fixed* (URL `psizing=tile`,
  `adaptive=0`). Other tilesets fall back to their tile's spacing. The plugin is the lab's vendored copy of
  3DTilesRendererJS PR #1792, used by both until the PR is released.
- **Viewer (3DTRjs): the flat Web Mercator map is a switch**, *Flat map (Web Mercator)*, at the top of *Basemap &
  Terrain*. The URL is still `?projection=3857`.
- **Viewer (3DTRjs): in an orthographic view the middle-drag now zooms too.** (The pivot change made here was
  replaced on 2026-12-15.)

### Changed — 2026-12-11 (docs: Sankey links, upstream triage)
- **Docs: the Sankey on *Aggregate sources* links to the page.** Click a set to jump to its row in the summary table,
  or a group (Cities, Point clouds, Vendor demos…) to its section. The pointer and an underline show what is
  clickable; `world-small`, `world-large`, `opendata` and the vendors grouped as "others" have no place and stay
  plain. The jump lands below the sticky filter bar, and the row it lands on is highlighted.
- **Docs: upstream threads sorted.** The shared LRU cache, the shared parse queue and unretried Potree chunks are
  listed as known 3DTilesRendererJS behaviour to set up, not bugs. Brotli and LAZ Potree nodes are deferred. Two new
  drafts: a Roofer request for streamed point clouds and footprints from a URL, and hints for the 2D map projection
  (#1704). The `PotreePlugin` loader and root transform are explained in plain words.

### Changed — 2026-12-10 (desktop: update toast, tool list)
- **Desktop: the update toast says how long is left.** While the update downloads: the percentage, the megabytes and
  the seconds left, from a speed smoothed over the last few seconds ("—" until there are enough measures). Electrobun
  2.0.8 reports nothing while it reads the installed app before the download and checks the new one after it: the
  bar slides then, with the step's name and how long it has run.
- **Desktop: *Restart and install* sits under the toast's text**, not beside it.
- **Desktop: the tool list's groups fold.** A click on a group's name, or Enter or Space on it, folds or opens it; a
  chevron shows which. The group of the chosen tool stays open, a search looks in every group, and the folds are kept
  on this machine.
- **Desktop: with Roofer chosen, the input field asks for a LiDAR point cloud** (a LAS or LAZ file, or a folder of them).

### Docs — 2026-12-10 (Sankey reworked, formats summary, nav)
- **The aggregate-sets Sankey now reads from the biggest set down.** `world-all` splits into `world-small` (< 50 km),
  `world-large` (≥ 50 km) and `flai` (national LiDAR programmes). Each half sends its open and non-open shares on, then
  thematic groups (the sections of the Sources tables), then the sets. `esri-sites` and `esri-3d` are drawn as one Esri
  leaf. `aerometrex` is folded into `vendor-meshes`, split by vendor: ArcGIS Online / Esri 2,012, Skyline 212,
  Construkted Reality 28, Aerometrex 11, Pix4D 10, others 38. `scripts/aggregate-sets-flow.mjs` checks that every node
  and every column adds up (9,520). The diagram is drawn at the box's real width, scrolls on a phone, and its bands
  are stronger in light mode.
- **Supported formats opens with a summary table:** point clouds, meshes, Gaussian splats, 3D Tiles input and output,
  each format linked to its row and to its own page where there is one.
- **Aggregate sources moved out of the Guide group**, to the top of the sidebar above Finding public photomeshes. Its
  URL is unchanged.
- **Upstream threads:** the two glTF-Transform drafts (typed-array writes after #1877, weld on 4-byte words) are on the
  page in full; states re-read on 2026-12-10.

### Changed — 2026-12-10 (snap to ground: open ground, one offset per scene; middle-drag zoom; flat map)
- **Snap to ground measures open ground, the Blender add-on's way** (Match Height to Terrain): at each point of a grid
  over the footprint, a ray down from above and a ray up from below, against the data and against the terrain. Where top
  and bottom agree (within 1.5 m) in both, the point is open ground; under a roof, a canopy or over a basement they do
  not, and it is left out. The offset is the median of terrain minus data over the open points. In the 3DTRjs viewer
  this runs on what is drawn, for everything the scene holds at once (one Z offset); before anything is drawn, or with
  too little open ground on screen, the dataset's own top geometry is binned by the same rule (each bin's low and high
  points) and measured again as tiles arrive. Clermont-Ferrand (CRAIG mesh): 22 open points of 22, −0.89 m.
- **A snapped mosaic (`&snap=`) moves the datasets of one platform scene by one offset**, measured over all their bins
  together, instead of one offset per dataset that slid the pieces of a site against each other. A dataset alone keeps
  its own. `index.json` says which (`snap.scene: { group, datasets }`, and `snap.by`: open ground or low bins). The
  offsets are cached under new names (`snap-measures.json`, `snap-offsets-v2.json`), so the first snapped mosaic after
  the update measures again.
- **Middle-drag zoom on the globe goes through the controls' own zoom** (the wheel's path), aimed at the point picked on
  button down: GlobeControls keeps the camera's up on the globe's up and tilts as a wheel turn does, and the point stays
  under the cursor (headless: 160 px down, 4.5 km → 3.6 km, roll 0°).
- **Flat Web Mercator map in 3DTRjs (`projection=3857`, Map in the side panel):** imagery and the raster terrains on a
  plane through 3d-tiles-renderer 0.5.4's projected surfaces (NASA-AMMOS/3DTilesRendererJS#1728), the tileset laid on it
  as a block at the Mercator scale of its latitude, undistorted. The library does not reproject content tilesets yet
  (#1704 is open), so a dataset hundreds of kilometres wide, or a mosaic, is drawn as one block; snap to ground,
  markers, crop and the other globe tools stay on the globe.

### Changed — 2026-12-10 (glTF-Transform patch trimmed to what goes upstream)
- **The glTF-Transform writer patch keeps only the two changes meant for upstream:** a lone unpadded attribute copied
  whole (glTF-Transform#1877) and typed-array writes for padded and interleaved attributes (the follow-up pull request).
  Handing the array on without a copy and building the GLB in one allocation are dropped: they gained little and will
  not be offered upstream. Tiles are the same to the byte.

### Changed — 2026-12-10 (`lean=1` writes faster)
- **`lean=1` tiles are written one buffer view per attribute** (glTF-Transform's `VertexLayout.SEPARATE`, like every other
  writer here), which the patched writer copies whole: 6 to 9 ms less per 300 000-vertex tile, about 5 % of the lean
  step (welding takes most of it). Same geometry; the file's layout changes, not its content.
- **`lean=1` welds 2.5 times faster:** the same hash table and order as glTF-Transform's `weld`, but each vertex hashed
  and compared a 4-byte word at a time, not a byte at a time (300 000 vertices: 32 -> 13 ms). The whole lean step is
  1.4 to 2.1 times faster, and its output is the same to the byte (checked on six kinds of tile). Attributes that are
  not whole words, and morph targets, still go through the library's weld.
- **The viewer's in-browser extract writes separate buffers too**, like the server's `/extract`: faster to write, same content.

### Changed — 2026-12-09 (tight heights for the open point clouds)
- **The Potree and COPC point clouds in the open sets are re-baked from the box their points fill**, not the octree
  cube: 607 entries in `openheritage3d`, `flai`, `pointclouds-world` and `photomeshes-world`, 463 with new heights.
  Ancient Merv went from −94…3,774 m to −94…94 m, Finland NLS 2019 from a 1,170 km cube to −1…506 m. Spheres
  and outlines shrink to match, so the coverage map and the mosaic's group regions are tighter. EPT clouds keep
  their old bounds.

### Added — 2026-12-09 (docs: which aggregate set holds which)
- **A Sankey diagram** on the docs' *Aggregate sources* page: the source sets flow into `open` (7,016) or the non-open
  rest (2,391), which make `world` (9,407), split into `world-small` (9,304) and `world-large` (103); with `flai` (113)
  they make `world-all` (9,520). Band width is the number of datasets; hover a set or a band for its count, and
  `world-small` / `world-large` for their make-up. The figures come from the committed set files, resolved as the
  tile server does, by `scripts/aggregate-sets-flow.mjs` (run at the end of `aggregate-sources-stats.mjs` too), and
  machine-local sets never appear. Drawn by a small layout of its own: no new dependency.

### Added — 2026-12-09 (Roofer buildings, beta)
- **Roofer building reconstruction in the desktop app, behind Settings → Beta features → Roofer buildings (beta)**
  (off by default). *Tile raw input* then offers [Roofer](https://github.com/3DBAG/roofer) (3DBAG, TU Delft) for a LAS,
  a LAZ or a folder of them: pick the footprints (GeoPackage, GeoJSON, Shapefile), a tile size (100 m) and a level of
  detail (2.2, 1.3, 1.2), run, preview. Roofer 1.0.0 is downloaded on first use (Windows x64, Linux x64, macOS arm64,
  SHA-256 pinned) and writes CityJSONSeq; the new `packages/tilers/cityjson-to-3dtiles.js` writes one GLB per tile
  (one feature per building, its id, roof type and height in a property table) and a `tileset.json`, heights lifted
  by the EGM96 geoid unless they are ellipsoidal. Tool options may now be a second input file (`type: 'file'`), a
  step may run in a folder of its own (`cwd`), and a tool may be `beta`. A proof of concept: no coarser levels, no
  streamed point cloud or vector-tile footprints yet. Tests: `packages/tilers/test/cityjson.test.js`, and a Roofer
  case in `tilers.test.js`.

### Added — 2026-12-09 (local-frame Iconem datasets placed from the platform API)
- **`scripts/iconem-share-links.mjs` places datasets in a local frame.** Before, a scene whose CRS is `local` gave
  datasets centred on the Earth's core, which `/aggregate` left out. Each entry now carries the asset's rectangle
  from the API (`asset.location`, EWKB in EPSG:4326, as `apiRectangle`). Local scenes also carry the scene's pin
  (`scenePoint`) and the cloud's box (`nativeBox`). From these, `scripts/lib/iconem-local-placement.mjs` writes the
  `lon`/`lat`/`alt` that `/stream` already applies: the box centre on the rectangle's centre or the pin, its bottom on
  the Mapterhorn terrain. A box nested inside another dataset's box, away from the origin, shares that dataset's
  frame. A COPC converted from a Potree cloud of the same scene is aligned on that cloud. `placement` says which rule
  placed it (`api-rectangle`, `api-scene-point`, `api-shared-frame`). `--no-place` skips this step.
- **`/aggregate/index.json` and `footprints.geojson` carry `placement`** for such entries, so a client can tell that
  the place is approximate.
- **`scripts/aggregate-bake-bounds.mjs` falls back to `apiRectangle`** when it can read no outline from the data
  (`bounds.footprintFrom: "api-rectangle"`). The placed entries ask for `footprintFrom: "geometry"`, the hull of their
  topmost points.
- `scripts/iconem-public-set.mjs` leaves entries with a `placement` out of the public set.
- The platform script keeps a hand-set `crs` from the previous manifest, and drops bounds baked in a local frame.

### Added — 2026-12-09 (viewer pills, `&direct=browser`, vendor share tokens committed)
- **Three new aggregate pills** in the viewer: *World — straight from the producers (no 3dtiled proxy)*
  (`set=world&direct=browser`: 562 datasets, meshes, splats and point clouds whose tiles all load from their own host),
  *World — plain 3D Tiles only (no conversion, no upgrade)* (`set=world&format=3dtiles&upgrade=0`: 974) and *ArcGIS
  integrated meshes — single sites under 5 km²* (`set=esri-sites`: 4,284). A pill that narrows its set by query counts
  what that query keeps (`demo.json?direct=…&upgrade=…`, by format).
- **`&direct=browser`** on `/aggregate`: `&direct=1` for a web page, also leaving out hosts without CORS and addresses
  without a `.json` path.
- **The vendor share tokens are committed** (`packages/tile-server/vendor-shares.json`): they are public, fetched by each
  vendor's own share page. The server reads that file unless `VENDOR_SHARES_FILE` names another (empty turns shares off),
  so the 22 Pix4D and DroneDeploy datasets now load on every deployment. The search notes and probe scripts behind
  them are merged (`scripts/photomesh-search/search5/`).

### Changed — 2026-12-09 (Color correction, iconem-full)
- The viewer's *Image* panel is now *Color correction*.
- The full Iconem manifest is now `iconem-full.json` (set `iconem-full`), not `iconem.json`: the viewer's *Iconem — all
  formats* pill, the scripts and the docs use the new name. `set=iconem` still opens it, unlisted. The *Iconem — public
  projects* pill now shows wherever the server has `iconem-public`, beside the full set too.

### Removed — 2026-12-09
- Brisbane textured surface (pelican bucket) from `vendor-meshes` (now 2,300): leaves of 56 MB unpacked each stall
  3DTilesRendererJS, and its tree needed a repair to show at all. With the three circle-only photomeshes removed the same
  day, `world` is now 9,407 and `world-all` 9,520.

### Fixed — 2026-12-09 (Potree and COPC heights from the box the points fill)
- **`/aggregate` and the bake measure a point cloud on the box its points fill, not on its octree's cube.** A Potree or
  COPC root is a cube as tall as the cloud is wide, so baked heights, spheres and box outlines came out too big: the
  Mont-Dore terrain cloud (Potree, and its COPC copy) reached 2,993 m over ground at 996 m; it now tops out at
  1,384 m. The `/stream` root of a Potree cloud (Potree 1.x `tightBoundingBox`, Potree 2 the position attribute's
  `min`/`max`) and of a COPC file (the LAS header's min and max) carries that box as `root.extras.tight.box`, in the
  root tile's frame (curved placements included), and `childInfo` reads the sphere, footprint and heights from it.
  The tree itself is unchanged. Test: `potree-tight.test.js`.
- **The Iconem sets re-baked with it** (private manifests, not in the repo): 638 of 670 placed entries got lower
  tops and 650 smaller spheres (Venice's airborne cloud 7,927 m → 251 m, Delos 5,211 m → 152 m), outlines traced
  from the geometry. Six clouds (seven entries) whose coordinates are projected but whose files name no CRS were given one (`crs`)
  and are now placed; the 27 that are still in a local frame were removed (`iconem-full` 704 → 677 entries,
  `iconem-public` 100 → 99), all of the rest have an outline.
- **Open sets: circle-only outlines removed.** Three `photomeshes-world` entries were outlined only by circles
  (spheres all the way down, and no geometry readable): Tampere kuorimalli (Kelluu RPAS) 2025, Gdynia oblique
  photomesh 2017 (ObliView) and Gliwice oblique photomesh 2018 (ObliView). They are gone (`photomeshes-world` now
  1,453, `open` 7,016, `world` 9,407 with Brisbane out, `world-all` 9,520). The only entries placed by `lon`/`lat` alone, Open Heritage
  3D's 441 and funes.world's two heritage splats, stay.

### Changed — 2026-12-09 (docs: sources table with the ArcGIS catalogue crawl)
- **The [aggregate sources](https://docs.3dtiled.iconem.com/docs/guide/aggregate-sources) table lists 9,524
  datasets** (was 3,485), with the 6,017 ArcGIS integrated meshes of the catalogue crawl: the new `esri-sites` set
  (4,284, in the cities section), and 30 more in `photomeshes-world`, 1,681 in `vendor-meshes` and 22 in
  `restricted-meshes`. Each was read by `scripts/aggregate-sources-stats.mjs` (5,914 I3S, 103 3D Tiles, about 47 min
  at 4 requests per host). 9,492 of the 9,524 have stats. Of the new ones, 5 failed: one `esri-sites` layer and one
  `vendor-meshes` layer answer 404, and three Lo Barnechea layers answer 499 (token required). The others that are
  not read are older: Vexcel (API key, 10), four Japan point clouds behind a referer (no tile server for this run),
  and 13 `pointclouds-world` datasets (403 or unreachable).
- The summary gives `world` (9,407, all but `flai`) and `world-all` (9,520, after the removals of the same day). It used
  to call the total `world`.

### Added — 2026-12-09 (`&direct=1`)
- **`&direct=1`** on `/aggregate` (`tileset.json`, `index.json`, `index.geojson`, `footprints.geojson`, `demo.json`) hands
  out every 3D Tiles member at its producer's own address, nothing of this server in between (no `/proxy`, `/proxy/d/`,
  `/3dtiles-tools`, `/stream`, `/vendor`), for cesium-native readers (asked for the Blender add-on). Left out: other
  formats, glTF 1.0 members, vendor shares, hosts the server adds a key or a referring page for, and members whose
  own tree needs a repair to stream properly (`bounds.repair` other than `ge-root-below`, `ge-child-above`,
  `replace-empty-root`). `photomeshes-world` keeps 167 members, `esri-sites` 38, `world` 679.
- **Bake: root boxes mostly in the air are tightened around the data.** A root sphere whose centre is higher than a
  third of its radius is replaced by one around the footprint and heights (when under 80 % of it): Esri's
  3DTilesServer cubes. Alcobendas ZONA7 was listed 19.5 km up with a 36 km radius over a 22 km strip of mesh, so its
  framing showed nothing; it is now at 689 m, radius 13 km. 111 entries re-baked (92 `photomeshes-world`, 13
  `vendor-meshes`, 4 `esri-sites`, 2 `heritage-meshes`), among them the GSI historic air-photo meshes of Japan
  (radii of 17 to 35 km down to 4 to 12 km, heights of ~38 km down to under 1.2 km). The 49 3D Tiles members of
  `esri-sites` had their repair check run (11 `ge-cap`).

### Added — 2026-12-08 (vendor shares: Pix4D, DroneDeploy)
- **`/vendor/<pix4d|dronedeploy|itwin>/<id>/<path>`** streams 3D Tiles that sit behind a vendor's public share link.
  The server fetches the short-lived key the vendor's own share page fetches, keeps it until shortly before it
  expires, and signs or rewrites every tile request: AWS STS keys and SigV4 for PIX4Dcloud, the plan API's tiles JWT
  for DroneDeploy, the readaccess SAS for an iTwin share key. Timeouts, a bounded queue per vendor and a one-minute
  memory of failures keep a slow vendor from stalling the server. No token is in the repo: they are read from a
  private file named by `VENDOR_SHARES_FILE`, and a set entry (`share: { vendor, id, path }`) is left out where its
  token is absent.
- **22 datasets added through it** (found by `scripts/photomesh-search/search5`): 10 PIX4Dcloud meshes (eight Pix4D
  demo projects, Zuchwil's 6.5 km² WingtraOne flight among them, and two owners' shares, Laguna Beach and Kearny) and
  a DroneDeploy staff capture (mesh and point cloud) in `vendor-meshes` (now 620); GLOBHE's five CC BY humanitarian
  drone surveys (Zomba after storm Chalane, three Nepal earthquake sites, the Cantua Creek flood) as meshes in
  `photomeshes-world` (now 1,426) and as point clouds in `pointclouds-world` (now 422). Bounds and footprints baked
  from their geometry.
- The eight iTwin datasets of that search are not added: they were reachable only through other parties' keys (the
  CesiumJS Sandcastle's share keys, the iTwin.js sandbox's demo token). They need an iTwin share key from their owner.

### Added — 2026-12-08 (viewer image controls, live set counts)
- **Image controls** in the viewer's side panel (*Image*, folded by default): exposure, brightness, contrast,
  saturation and gamma, with a *Reset* button, the same maths in both renderers (3DTRjs: a full-screen pass over the
  frame; CesiumJS: a post-process stage). Nothing runs at the defaults, so the view is unchanged until a slider moves;
  CesiumJS's own tileset *Brightness* (1) is separate and unchanged. Kept in the link as `iexp= ibri= icon= isat= igam=`.
- **Dataset counts lead the aggregate set pills**: `3,372 · World …`, `146 · Gaussian-splat tilesets worldwide`, read
  live from the tile server's `/aggregate/demo.json` (no prefix while it is unknown). The counts once written into two
  labels (Japan 103, splats 115, both stale) are gone. The builder's library sources and set chips, and a mosaic's
  source pills in the search card, show their count first too.

### Added — 2026-12-08 (`&upgrade=0`)
- **`&upgrade=0`** on `/aggregate` (`tileset.json`, `index.json`, `index.geojson`, `footprints.geojson`, `demo.json`)
  leaves out the glTF 1.0 3D Tiles that the mosaic serves through the upgrade route: with `&format=3dtiles`, only the
  3D Tiles cesium-native loads as they are (asked for the Blender add-on's "3D Tiles only" library entry).

### Added — 2026-12-08 (ArcGIS integrated-mesh catalogue)
- **6,017 more ArcGIS integrated meshes**, from a crawl of the whole ArcGIS Online catalogue (every public item tagged
  `IntegratedMesh`, 11,856 items, 11,756 service URLs, no key), not only the meshes over 5 km² that terrain-viewer's
  coverage layer lists. A new set, **`esri-sites`**: 4,284 single-site meshes under 5 km² from 95 countries (a campus, a
  park, a bridge, a quarry, a cemetery), from public bodies, universities and personal accounts. It is in `open` and
  `world`, on the same terms as `photomeshes-world` (each entry carries its item's licence; most state none). 30 larger
  public meshes went to `photomeshes-world` (now 1,456), 1,681 vendor, survey-firm and Esri or Maxar staff meshes to
  `vendor-meshes` (now 2,301), and 22 items that say "internal use only", "client data" or "all rights reserved" to
  `restricted-meshes` (now 80). `open` now holds 7,019 datasets and `world` 9,411.
- Every new entry was probed (layer, root node, one geometry) and baked; each has a footprint. Dropped, each with its
  reason in `scripts/photomesh-search/esri-catalogue/drops.jsonl`: 1,492 items of services already held, 1,218 from
  Esri's test and publisher accounts (`scenelayerpublisher` …) and QA host, 1,336 layers behind a token or gone, 1,100
  twins (same service, same place and extent, or the same mesh as a held one), 378 tests, junk names and tiny objects,
  143 placed wrong (roots inside the planet, no georeference), 85 already vetted out by the earlier import, 44 index
  items over 4°, 43 packages. Scripts and the drop list in `scripts/photomesh-search/esri-catalogue/` (the raw crawl and probes, 17 MB, are not committed).

### Fixed — 2026-12-08 (geometric error cap, Brisbane, starved views)
- **Geometric errors are capped at 16 × the radius** in the repairing `/proxy` and the glTF 1.0 upgrade route: every
  tile whose GE is above 16 × min(the dataset's radius, its own) is brought down to it (`ge-cap` in
  `asset.extras.repaired`). Skyline's `1e30` roots, the Ruhr meshes' 2 200 km and Macao's 1 000 km made CesiumJS load
  them from anywhere on the planet: Macao tiles were drawn in a view of Brisbane, and the Ruhr and Brandenburg meshes
  took the requests of Macao's own view. The dataset's radius comes from the bake (`&r=` / the path), so a nested
  tileset is capped like its parent.
- **`/proxy/d/<radius>/<scheme>/<host>/<path>`**: only the tileset JSON of a repaired dataset goes through the server
  (repaired, capped); its tiles keep their own address. The mosaic uses it for a repaired dataset whose host sends CORS
  and whose address has no query; the others keep the full `/proxy`.
- **Brisbane draws again in CesiumJS** (24 tiles at 2 km, 0 before). Its ten empty levels end in GE 2 m over 2.4 km
  leaves, so the leaves only loaded within ~90 m. New pattern `ge-empty-small`: an empty tile with children, and no
  content above it, whose GE is below radius / 64 is raised to radius / 8 (blocking, repaired by the server, refused
  by nothing). A sparse octree's empty octants under drawn parents (COPC under `/stream`) are not flagged. 3DTRjs
  still draws nothing there: its page dies on the 56 MB leaves.
- **Bake**: `--repairs` re-reads the tree of kept entries and updates only `bounds.repair`; 140 entries re-marked
  (133 `ge-cap`, 7 `ge-empty-small`: Brisbane, swissTLM3D, Bremen LoD1, Basel 2026, Lucerne, Odaiba, Sabae).
- **`check-viewer-views`**: CesiumJS's `numberOfTilesWithContentReady` was reported as `failed`; now `contentReady`.
  `scripts/scan-tileset-health.mjs` also lists datasets still served uncapped.

### Changed — 2026-12-08 (Iconem public set renamed)
- The machine-local Iconem public set is now `iconem-public` (file `iconem-public.json`), not `iconem-open`: the viewer's
  *Iconem — public projects* pill, the docs and `scripts/iconem-public-set.mjs` use the new name.
- Future work: two new ideas, adaptive point size in Cesium for Unreal (with how we would build it) and a Roofer tab
  in the desktop app (LoD2 buildings from a point cloud and footprints, tile by tile).

### Added — 2026-12-08 (Esri integrated meshes)
- **405 more ArcGIS integrated meshes** in the aggregate sets, from the 914 Esri meshes that terrain-viewer's coverage
  layer listed and no set held: 254 in `photomeshes-world` (now 1,421: Dijon's 22 communes, Köln, Cottbus, Riga's LGIA
  tiles, Auckland's coastal cliffs, Sunshine Coast, Landkreis Cham, Montgomery County, FEMA's Dixie Fire captures,
  historic Japanese cities …), 147 in `vendor-meshes` (now 608: Esri staff demos, Portcoast's Vietnamese sites, APEM,
  Nearmap, Pix4D …) and 4 Queensland SISP meshes in `restricted-meshes` (now 58). Each was probed (item licence, layer,
  root node page, one geometry) and baked; all 405 are placed in `world`. Licence: the item's own, else "not stated".
- 509 dropped, each with its reason in `scripts/photomesh-search/esri-only/drops.jsonl`: Lithuania's 408 layers are
  Esri's automated publishing test (two clips near Anykščiai, republished weekly), not a national mesh; 34 twins, 37
  tests, junk names and processing variants, 20 placed wrong (roots inside the planet, no georeference, on the
  equator), 10 already listed or behind a token. Scripts and the candidate list in `scripts/photomesh-search/esri-only/`.

### Fixed — 2026-12-08 (night)
- **Macao draws again.** Its b3dm tiles are glTF 1.0 with textures in a folder next to them; the upgrade route answered
  500 because the converter could not reach them. The route now inlines those files before converting (a missing
  texture becomes a grey pixel), in `packages/tile-server/gltf1-inline.js`. The same pass decodes the UVs and normals
  Macao packs into one float per vertex (its glTF 1.0 shader unpacked them; glTF 2.0 has no shaders), and takes the
  placeholder texture off its UV-less surfaces: CesiumJS failed to compile both. Macao now draws in both renderers.
- **Tileset defects that stop finer tiles from loading are now caught in three places.** One list of patterns
  (`packages/tile-server/tileset-health.js`): a non-finite, negative or overflowing GE (Macao's `Number.MAX_VALUE`), GE 0
  on a tile with children, a child GE far above its parent's, missing, NaN, degenerate, planet-sized, underground,
  inverted or wildly-larger-than-parent volumes, NaN or singular transforms, implicit roots without subtrees. Each says
  whether it blocks loading; Skyline's `1e30` "always refine" roots are reported, not changed.
  - **Bake** (`scripts/aggregate-bake-bounds.mjs`): bounds that place nothing are refused and said; defects in a dataset's
    own tree are written as `bounds.repair`, and warns about broken bounds baked earlier.
  - **Server**: `/proxy` and the glTF 1.0 upgrade route repair every tileset they serve (`asset.extras.repaired` says
    what); a dataset with `bounds.repair` is handed out through them. The mosaic repairs a probed root before placing it,
    lists non-finite, underground and broken-transform datasets under `unplaced`, and every repair under a new
    `asset.extras.repaired`.
  - **Scan**: `scripts/scan-tileset-health.mjs` reads the root and first two levels of every dataset of a set. On
    `world-all` (3,079): 225 datasets with a defect, 9 blocking. Re-baked: Jiuquan and Chiba Makuhari (GE 0 on tiles
    with children), Helsinki 1915 (tiles without a GE), the three Macao meshes, Brisbane textured surface (a child box
    12× its parent). Point_CMTV_WSL1 (an I3S node 112 km underground) cannot be repaired.
- **Everything under `/proxy` is proxied as a path** (`/proxy/p/<scheme>/<host>/<path>`): implicit templates keep their
  placeholders and CesiumJS, which copies the parent's query onto every child request, loads NRW's subtrees again;
  and tiles keep their extension at the end of the path, which 3DTRjs picks its loader by (`/proxy?url=….b3dm` failed
  with "Cannot read properties of null (reading 'toLowerCase')": every proxied dataset's tiles, Aerometrex's too).
- **3d.ruhr meshes in 3DTRjs** (Ruhr 3D Mesh 2020 to 2025, through the glTF 1.0 upgrade route): a nested tileset whose
  address has its own query (`tileset.json?id=679`) was handed out as `…tileset.json%3Fid%3D679`, which 3DTRjs took for
  an unknown content type; its 139 Dortmund sub-tilesets never loaded. The tile key now ends in the extension again.
- **CesiumJS colours**: meshes and point clouds are drawn at the colours their tiles carry. The viewer's brightness
  default was 1.6, which made every mesh 1.6× too bright in linear light (Les Invalides looked washed out next to 3DTRjs).

### Changed — 2026-12-08
- **Footprints from the root tile's geometry.** Where a dataset's tree has only spheres (all 11 Aerometrex cities, the
  Taiwan building sets, Lille's 2020 photomesh) or gives no believable outline, the bake reads the topmost tiles with
  content and takes the convex hull of their vertices (b3dm, pnts and glb; Draco, meshopt and quantized positions are
  decoded). `aggregate-bake-bounds.mjs --footprint-source=tiles|geometry|auto` (auto by default) and a per-entry
  `footprintFrom: "geometry"` choose the source; `--format=<regex>` limits a bake to some formats. Aerometrex Denver
  21.6 → 18.6 km², Taipei buildings 303 → 246 km².
- **Impossible heights and loose spheres fixed**: root heights below −2 km or above 10 km (the cubes of the Estonia
  and Spain 25831 COPC roots, up to 7,443 km; Lota House's broken I3S boxes) come from the geometry, or are dropped;
  37 Estonia/Spain spheres whose centres sat 60–180 km up are re-centred on the data, and PLATEAU LOD1's sphere goes from
  1,726 to 872 km. Lota House's outline goes from 627 to 8 km².
- `datasetTopPositions` (packages/core/dataset-ground.js) reads quantized glb accessors and quantized pnts (so the
  ground offset estimate reads those tiles too), and Draco and meshopt glb where a decoder is set (`setGlbDecoder`;
  the bake sets gltf-decompress.js).
- **The built-in `opendata` entries have baked bounds** (sphere, GE, footprint, heights), in
  `packages/tile-server/opendata-bounds.json`, merged into them by url: terrain viewers read them like the
  committed sets, and `/aggregate` no longer probes their roots. Re-bake with
  `node scripts/aggregate-bake-bounds.mjs packages/tile-server/opendata-bounds.json --server=… --fresh`.
- Every 3D Tiles entry's footprint re-derived (128 now from the geometry, 95 impossible heights fixed); Frankfurt
  3D-Mesh 2018, Durban phase 0 and Umhlanga, which had none, are outlined. Only Vexcel's entries (no key here) lack one.

### Changed — 2026-12-07 (night)
- **Aggregate sources table re-crawled**: all 3,485 datasets, the 305 vendor finds and 405 Esri meshes included (0 failed).
- **Docs sidebar**: *Finding public photomeshes* sits at the top, before the changelog.
- **Docs screenshots** of the photomesh search page retaken with the true texture colours.

### Added — 2026-12-08
- **World split by size**: new sets `world-small` (footprint under 50 km on its longer side: sites, cities; 2,872) and
  `world-large` (50 km and more: regions, countries; 95), and the same for `photomeshes-world` (`photomeshes-world-small`
  1,160, `photomeshes-world-large` 7). They are rules on the baked bounds (footprint's longer side, else the bounding
  sphere's diameter: `packages/tile-server/aggregate-size.js`), not copies of entries. Datasets of unknown size go with
  the small ones. Viewer pills *World — small datasets* / *World — large datasets*, and the desktop app lists them.
- `&min_km=` / `&max_km=` on `/aggregate/tileset.json` (and `index.json`, `index.geojson`, `footprints.geojson`), measured
  by the same rule; datasets of unknown size are left out.
- `world-all` = `world` + `flai` (3,080), with a viewer pill *World + flai*.
- `scripts/export-aggregate-set.mjs <set> <out.json>`: a committed set as one resolved manifest (every entry, baked
  bounds kept) for a sets folder. `scripts/iconem-public-set.mjs`: builds the machine-local `iconem-open` manifest from
  the share-link manifest and the projects app.iconem.com lists to a visitor who is not logged in.

### Changed — 2026-12-08
- **flai left `world` and `open`**: its 113 country-wide LiDAR overviews buried the site-scale datasets. `open` now
  holds 2,441 datasets, `world` 2,967 (Vexcel's 10 not counted); `set=flai` and `world-all` still serve them.
- `index.json`'s `&max_km=` measures a dataset by its footprint's longer side when it has one (it used the sphere's
  diameter alone), and the selection applies it before the mosaic is built.
- `iconem-open` is now the Iconem datasets of the projects public on app.iconem.com (24 projects, 100 datasets), not the
  Angkor and Geghard demo; the viewer pill is *Iconem — public projects*.

### Added — 2026-12-07 (evening)
- **305 more datasets in the world sets**, found by searching vendor demo servers (ArcGIS Online keyword search for
  vendor and sensor names, Construkted Reality public uploads, Esri distributor org directories). 142 vendor demo meshes
  join `vendor-meshes`, 141 agency, university and school meshes join `photomeshes-world`, and 22 I3S colour point clouds
  (every one has an RGB attribute) join `pointclouds-world`. Nine I3S twins of datasets already in the sets were left
  out. The search scripts and report are in `scripts/photomesh-search/search4/`. With the members removed this afternoon,
  `open` now holds 2,554 datasets and `world` 3,080.
- Fixed the garbled spelling of São Paulo in its EPT entry (a UTF-8 text read as Latin-1).

### Changed — 2026-12-07 (evening)
- **Aggregate footprints follow the data**: the bake (`scripts/aggregate-bake-bounds.mjs`) reads each dataset's own tree
  down to at most 512 tiles (external tilesets, implicit subtrees, I3S node pages, COPC/EPT/Potree hierarchy nodes via
  `/stream`, within a request budget) and traces their union into rings, instead of outlining the root box. Disjoint
  data gets `bounds.footprints` (several rings); `bounds.footprint` stays one ring (the convex hull of the patches).
  A sanity check drops outlines wider than the dataset's sphere allows; broken root spheres (Taipei, New Taipei,
  Estonia 2018) are replaced around the data. Every committed set re-baked (vexcel kept: no key locally): footprints over 50 × 50 km
  193 → 157; PLATEAU 5.08 M → 59 k km², PNOA urban cores 193 k → 8.3 k, Hong Kong photomesh 689 k → 2.1 k, Finland 2023
  1.27 M → 144 k, Estonia 2018 13.2 M → 9.4 k, Levanger 49 k → 760; 240 entries now have several rings; Lota House, whose
  node boxes were broken, is outlined since its boxes are capped (see Fixed).
- **Mosaic counts**: the root `asset.extras` gains `formats` (datasets per source format) and
  `externalTilesets: { datasets, groups, inline }` (cut groups included); `/aggregate/demo.json` and
  `/aggregate/index.json` give the same per set / per query.
- The bake keeps an entry's baked bounds when its probe fails (a source that needs a key you do not have locally).
- **The leaves' `extras.footprint` is now that data outline** (it was the root volume's): a GeoJSON MultiPolygon when
  the dataset has several patches, in the mosaic and in `/aggregate/footprints.geojson`. `heights` stays the root
  volume's. `aggregate-bake-bounds.mjs --footprints[=missing]` re-derives both for entries whose bounds are kept.

### Added — 2026-12-07 (afternoon)
- **glTF 1.0 aggregate members load in cesium-native clients.** A 3D Tiles entry marked `"upgrade": true` is handed
  out as `/3dtiles-tools/tileset.json?tool=upgrade&url=<source>` instead of its raw URL, so the Blender add-on (and
  Cesium for Unreal/Unity) no longer fail with *Only binary glTF version 2 is supported, found version 1*.
  `scripts/aggregate-probe-gltf.mjs` reads one tile of every 3D Tiles member and sets the flag: 49 of 889 are glTF
  1.0 (Lyon 2023, Luxembourg 2020, Lille 2016 in `cities`; 38 in `photomeshes-world`; 4 in `restricted-meshes`; 3 in
  `vendor-meshes`; Lille in `opendata`).
- **`tool=upgrade` caches as `/stream` does**: its root and nested tileset.json are kept in `/stream`'s store of
  finished tilesets (128 MB, one hour, gzipped once; `tileset-json-cache.js`), as I3S, SOG or OSGB trees are: Lyon's
  22.6 MB nested tileset answers in 5 ms once kept (3.1 MB gzipped) instead of 0.8–1.0 s. Tiles are converted on each
  request, as `/stream`'s are, with `Cache-Control: max-age=3600`. It reads upstream as `/proxy` does (referer, API key),
  carries a tileset's query to its content (Agisoft `?embed=`) and keeps an upstream 404 a 404.
- **b3dm batch tables become glTF metadata** in `tool=upgrade`: a b3dm with `RTC_CENTER` or a batch table goes through
  3d-tiles-tools' `TileFormatsMigration.convertB3dmToGlb` (batch table → `EXT_structural_metadata` property table,
  `_BATCHID` → `EXT_mesh_features` feature ID, `RTC_CENTER` → root node translation), always answered as a GLB.
- **Dataset footprints**: each dataset leaf of `/aggregate/tileset.json` carries `extras.footprint`, a GeoJSON Polygon
  of its root volume's ground outline (a region's rectangle, a box's 4 ground corners; none for a sphere), and
  `extras.heights` [min, max]. New `/aggregate/footprints.geojson` (the selection and filters of index.json) lists them
  with id, name, format and url, and the index answers take `&max_km=`. Group regions take their extent from them:
  `set=cities` groups reached ±330 km (Spain's PNOA, a 327 km sphere); the widest now is Brandenburg's own 139 km-thick
  root box. Baked in every committed set (`aggregate-bake-bounds.mjs --footprints`): 2,682 of 2,781 datasets.
- **Seven members removed** that still fail on a second check: Denver 2 cm + street level (403), the Gdańsk 2022, 2018
  and 2016, Bolesławiec and Będzin county photomeshes (unverifiable TLS chain), Nanxun oblique block 1 (404).
- **Six Polish Potree clouds removed** from `pointclouds-world` (Gdańsk ALS 2022, Będzin county ALS 2011, 2019 and 2024,
  Bolesławiec ALS 2024 and 2025): their hosts' TLS chain cannot be verified (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`), as for
  the photomeshes removed above. `open` now holds 2,391 datasets and `world` 2,775.

### Changed — 2026-12-07 (afternoon)
- **Docs: screenshots open in a lightbox.** The image grids of the photomesh search page open full screen on click,
  with previous and next (arrows or swipe), Esc to close and the alt text as caption (`<Gallery>` in MDX).
- **Docs: the Potree hierarchy wording.** Lille's 249 MB `hierarchy.bin` is never read whole: Potree splits it in chunks
  read by byte range, its own form of subtrees, a few KB per request.

### Added — 2026-12-07 (afternoon)
- **Aggregate sources, a table of every dataset in the sets** (docs: *Aggregate sources*): all 2,788 datasets of
  `world`, one table per section (cities and urban photomeshes, buildings, heritage, point clouds, splats, vendor demos,
  restricted), with one filter bar for all of them: search, and faceted filters with counts for open or not, asset type,
  format, licence, set, country, provider, compression and crawl status. Columns: size (points, splats, file size),
  nodes, leaves and depth (exact, a lower bound or an estimate, as marked), root geometric error, the first leaf's
  triangles, points or splats, texture size and compression (Draco, meshopt, KTX2, SPZ, LEPCC, LAZ), per-format
  details (Potree spacing, COPC points and spacing, I3S layer type and version, EPT span), footprint area, centre and
  an **Open ↗** link to the demo viewer. Filters live in the address bar; CSV export. Linked from *Meta-tilesets* and
  *Finding public photomeshes*.
- **`scripts/aggregate-sources-stats.mjs`**, the crawler behind it: reads each dataset's root and first leaf, at most
  4 requests per host through the tile server's own fetcher, counts trees only where cheap, keeps its output as an
  incremental cache (`--refresh`, `--retry-errors`, `--offline`), never stores credential-like query parameters, skips
  key-protected hosts and reads referer-locked ones through a local tile server's `/proxy` (`--tile-server=`).

### Fixed — 2026-12-07 (afternoon)
- **Splat tilesets in 3DTRjs**: the splat plugin ran only for a `type=splat` load or a mosaic, so an Esri splat
  tileset opened any other way (a `?load=` link without `&type=splat`, a custom URL, a dataset of a mosaic opened on its
  own) loaded its tiles as plain glTF points: black dots, no splats. CesiumJS reads `KHR_gaussian_splatting` whatever
  the type. The plugin now runs for every tileset, and the splat renderer starts when the root tileset declares the
  extension or the first splat tile arrives. SPZ v3, the `..` content paths and `ESRI_crs` were never the problem.
- **Esri splat pills open in CesiumJS** by default (the eight `gs-*` pills, the splats-world mosaic and its
  "open in" links); the renderer pill still switches to 3DTRjs, and a link that names `renderer=` keeps it.
- **Switching renderer keeps the viewport**: the camera pose goes from one renderer to the other (it used to re-frame
  the whole tileset), and CesiumJS now takes the side panel's settings from the store on a switch and at start (field
  of view, orthographic, globe, collision, debug, LOD, shading). The same `view=` frames the same scene in both:
  CesiumJS kept its own 60° *horizontal* field of view, 3DTRjs a 60° vertical one. The address bar's `view=` follows
  the renderer on screen (after a switch it kept reading the hidden one).
- **Colours in 3DTRjs**: textured meshes (photogrammetry: I3S, b3dm, glTF, OSGB, 3MX) and the imagery on the terrain
  are drawn unlit, at the colours of their textures, as CesiumJS draws them. Lit by the scene, a mid-grey texel came out
  at 38 to 57 % of its linear value: dark, murky, washed out. The colour pipeline itself was right (sRGB textures and
  output, no tone mapping). Untextured meshes stay lit, now at 60 to 100 % of their colour instead of 37 to 57 %.
- **The world mosaic drew nothing, anywhere** (Strasbourg included). Two datasets broke it for all the others, and
  neither was a format or plugin problem: every format was blocked the same way.
  - Three Macao 3D Map meshes declare `geometricError` = `Number.MAX_VALUE`. Each group above a dataset doubles its
    children's largest error, so the next level up was `Infinity`, which JSON writes as `null`. With a null error
    on the mosaic root and its first groups, the renderer never opened them: 2,030 of the 2,788 datasets (the eastern
    half of the geodetic tree) could not load from any view. A dataset's reference error
    is now capped at 16 times its radius (its size is what that error means), and group errors are always finite.
  - One I3S layer, `Lota_House_HR_SL` (a house in Brisbane), declares node boxes of 400 to 5,600 km and a
    162,744 km root for a 5 km layer. Its mosaic sphere was 424,000 km across, so every camera on Earth was inside
    it: the footprint gate never held it back, and its tiles were queued and cached on every view (4,300 to 6,300
    tiles, about 1 GB, measured on production at six places). Three guards: the I3S reader caps node boxes to the
    layer's own extent (Lota now bakes to a 19 km sphere); a mosaic reports a child larger than the Earth under
    `unplaced` instead of mosaicking it; the viewer never loads a dataset root larger than the Earth.
- **Proxied datasets and OGC API tilesets failed in 3DTRjs** ("Cannot read properties of null (reading
  'toLowerCase')"). 3DTilesRendererJS tells an external tileset from a tile only by the `.json` of the content
  path, and `/proxy?url=…` has none: the Aerometrex previews, Vexcel's cities, every nested tileset behind the proxy
  and NRW's `…/3dtiles?f=json` were fetched as binary tiles. Tilesets now go through `/proxy/tileset.json?url=`
  (tiles keep `/proxy`, the same handler), and a 3D Tiles entry whose address has no `.json` path is referenced
  through it. The Aggregate Builder writes and reads the new form.
- **The tile server ran out of memory on the world set**: every source it opened (a Potree hierarchy, COPC or EPT
  pages, I3S node pages) was kept for the life of the process, and about 1,700 `/stream` sources took the heap past
  4 GB, twice. The per-source contexts are now a least-recently-used cache of 48 (`TILED_SOURCE_CTX_MAX`): a curved
  COPC context holds its whole 15,000 to 25,000-tile tree, and a cap of 256 still ran out at 4 GB.
- **A copied viewer link reopened the wrong thing**: `load=` wins over `preset=`, and picking a pill left the start
  `load=` in the address bar, so a link copied after choosing the World pill reopened the start URL. A pill now
  drops `load`, `type` and `fly`; the Load button writes its own URL. A `load=` link to a Gaussian-splat tileset
  without `&type=` now reads the root and loads it as splats, not as an empty mesh.
- `scripts/check-aggregate-sets.mjs` opens every dataset of every set as its mosaic references it (root, then one
  tile, with CORS checked) and summarises failures by set, format, host and reason; `scripts/check-viewer-views.mjs`
  opens the viewer headless on a list of views and reports visible datasets, load errors, failed requests and what
  fills the tile cache, optionally with an "allow CORS" browser extension
  emulated through DevTools.

### Added — 2026-12-07 (morning)
- **A per-city search, worldwide**: the top 50 cities of every country (top 150 in the USA, every European city over
  100,000) searched by five agents, one per region plus vendors and platforms. About 1,000 working records, merged:
  - `photomeshes-world` 1,031 (+196): whole-city meshes of Łódź, Gdańsk, Wrocław and 20 more Polish cities (MGGP Aero
    ObliView), Madrid (1,600 km²), Vienna (920 km²), Hamburg areas 2 to 5, Karlsruhe 2024, Lübeck, Riga (172 layers),
    Luxembourg, Macao 2019 to 2025, Ulaanbaatar, Hualien, Bangkok, Bizkaia (669 km², iTwin), Israeli cities, Derna before
    and after the flood, Monrovia, Qatar;
  - **a new `pointclouds-world` set, 401 colour point clouds** from 41 countries: Slovenia's national LiDAR (9 EPT,
    about 800 billion points), São Paulo (31.7 billion), NOAA's Portland, Sonoma, Tri-Cities and San Luis Obispo,
    Connecticut statewide, Polish city clouds, Cantabria, Geneva, Auckland, Christchurch, Chicago, FEMA flights. In `open`;
  - `splats-world` 146 (+31: downtown Dubai, Graz, Burghausen, Den Haag …), `vendor-meshes` 320 (+65: AAM Sydney,
    Vexcel Port Phillip, Nearmap Norfolk, EagleView, Aerowest Frankfurt, Esri China's Hong Kong), `restricted-meshes` 54
    (+8 Digital Twin Victoria meshes).
  - `open` 2,402 datasets, `world` 2,788.
- **EPT with folder paths**: Slovenia's EPTs name their files `ept-hierarchy/D/X/Y/Z.json` and `ept-data/D/X/Y/Z.laz`;
  the reader now tries that layout when the usual `D-X-Y-Z` root page is not there.
- **EPSG:2176, 2178, 2179** (PL-2000 zones 5, 7 and 8) are read without a network.
- **Docs**: the per-city pass on *Finding public photomeshes* (what worked: organisation directories, self-hosted
  servers named in web scenes, viewer configs), its scripts and shared agent brief in `scripts/photomesh-search/deep-dive/`.

### Added — 2026-12-07
- **EPT (Entwine Point Tile) streams live.** `/stream/tileset.json?format=ept&url=<…/ept.json>` (or any URL ending in
  `ept.json`) serves an EPT as 3D Tiles, read in place like COPC: `ept.json` and the root hierarchy page first, the
  other pages when a subtree reaches into them, one node file per tile (LAZ, or `binary` and `zstandard` records read
  by the schema). Implicit tiling by default; past a 20 km extent the points are placed on the ellipsoid, and each
  hierarchy page is then an external tileset (`/stream/ept/page/<key>.json`), read when a viewer reaches it, instead
  of the whole hierarchy up front. Geometric error from the node spacing (cube width / `span`, halved per level).
  16-bit colour fields that hold 8-bit values are read as 8-bit, an RGB of zeros gives white points, and a vertical
  CRS that is not ellipsoidal takes the EGM96 geoid. Tiles run on the tile workers (`TILED_WORKERS`). `format: "ept"`
  in `/aggregate` manifests and uploads. Measured: Lyon (13.8 G points) tileset in 0.4 s, a tile in 0.2 s; Lille
  0.5 s and 0.2 s; USGS 3DEP Wasatch 1.8 s and 1.2 s; São Paulo (31.7 G points) 3.4 s and 1.8 s, up to 25 s for a tile
  when its host is slow. Viewer: an EPT pill with São Paulo, Lille, Lyon and Wasatch.

### Changed — 2026-12-06 (evening)
- **`open` and `world` are regrouped.** `open` holds every open dataset (open licences, and public data whose source
  states no restriction): now with `splats-world`, `japan-pointclouds`, `flai` and Open Heritage 3D. `world` is `open`
  plus the sets that are not open data: `vendor-meshes`, `restricted-meshes`, Aerometrex and Vexcel. Both come from
  the same two lists, so `world` always extends `open`. `open` about 1,770 datasets, `world` about 2,090.
- **The 66 vendor demos of `photomeshes-world` moved to `vendor-meshes`** (255 now), among them the Vantor satellite
  meshes of Lisbon, Athens, Cape Town and Cusco: they are Esri staff demos, not open data. `photomeshes-world`: 835.
- **Viewer: every mosaic can hold splats.** The splat plugin and renderer now run for any `/aggregate` URL (the plugin
  passes tiles without Gaussian primitives on). New presets: *World*, and eight city splat sets in the 3D Tiles format
  (Stuttgart 52 GB, Phoenix twice, Stuttgart Reality Twin, Aruba, Milano, Zürich, Nova Lima).

### Added — 2026-12-06 (evening)
- **Digital Twin Victoria's 30 meshes** (Geelong, Ballarat, Bendigo, Melbourne councils …) in `restricted-meshes`
  (46 now): their bucket answers only with the referer of its own map, which `/proxy` adds; their licence (viewing on
  that platform only) is on every entry.
- **Ground footprints in the baked bounds.** `bounds.footprint` is the outline of a dataset's root bounding volume on
  the ground, a closed [lon, lat] ring (box corners through the root transform, or the region's rectangle): two to
  three times tighter than the bounding sphere's circle, for coverage maps. Every set is re-baked with it.

### Fixed — 2026-12-06 (evening)
- **Viewer: HD meshes no longer go blank up close.** The content tile cache was capped at 1 GB; Vantor's Athens mesh
  decodes to about 8 MB a tile, so at the Acropolis 123 tiles filled it and every leaf after was refused. The cap now
  follows the machine's memory: 2.5 GB at 8 GB or more, 1.5 GB at 4 GB, else 1 GB.
- **Docs: screenshots** of the Vantor satellite meshes (Athens, Paris, Lisbon, Cusco) and of the splat cities (Milano,
  Zürich, Stuttgart, Phoenix), far and close, on *Finding public photomeshes*.
- **I3S: normals of geographic layers.** They are stored in Earth-centred axes and were read as east-north-up, so
  Dresden's LOD3 roofs were shaded as if tilted by 90° minus the latitude (39°). Rotated into the tile's frame, they
  now match the geometry; fixed in `/stream` and in the offline converter.

### Added — 2026-12-06 (night)
- **Potree clouds are placed three ways, as COPC is: `&placement=none|frame|curved`.** `none` leaves the points in
  source coordinates with no root transform (a `&lon=&lat=` placement still applies). `frame` is the old behaviour:
  one root transform from the CRS, points on the tangent plane. `curved` places every point on the ellipsoid through
  proj4, as COPC has done past 20 km since October. Without the parameter, a cloud wider than 20 km is curved and a
  smaller one framed; `&curved=on|off` still works as an alias. Tile URLs carry `&placement=`. COPC and `/aggregate`
  take the same parameter (a mosaic forwards it to its COPC and Potree children).
- **A curved Potree tree is read one hierarchy chunk at a time.** Its root tileset is the first chunk; each chunk below
  is an external tileset at `/stream/potree/node/<name>.json`, read when a client refines into it. COPC drains its
  hierarchy for a curved tree; Potree reads its `hierarchy.bin` (Lille's is 249 MB, millions of nodes) by byte range, one chunk of a few KB per request, never whole.
  Boxes are fitted to each node's placed corners, clipped to the heights the points span. Works for Potree 2.0 and
  for 1.x with an `.hrc` hierarchy, on the server's thread and on tile workers.
- Measured on Lille's 22.7 billion points (EPSG:2154): the curved root tileset in 0.45–0.6 s cold, a chunk in
  30–40 ms. A point 28.6 km from the centre sits 64.0 m lower in `curved` than in `frame` (d²/2R: 64.3 m); near the
  centre the two agree to 1 cm. Strasbourg's 2022 IGN cloud (EPSG:3948): 101.5 m at 36 km.
- **Potree heights above sea level get the EGM96 geoid**, as COPC's do, when the cloud's WKT has such a vertical part.
- The viewer's *curved:* select shows for Potree too.

### Fixed — 2026-12-06 (night)
- **A framed Potree cloud was 0.35 % too wide.** Potree's octree is a cube, as tall as it is wide, and the tile
  origin sat at its centre: 22.6 km above the ground for Lille. The frame's x and y columns were measured there, which
  stretched every horizontal distance by (R+h)/R: 1 m at 300 m from the centre, 100 m at the edge of Lille. The origin
  now sits at the middle of the heights the points span (`metadata.json`'s position range, `cloud.js`'s tight box).
- A Potree 1.x `&tiling=explicit` tree with an `&crs=` override threw: the override was applied before the tree was
  built.
- No LCC change: the LCC and LCC2 samples are all site-scale (largest root box: Tunis, 325 × 183 m; Guan Temple,
  161 × 279 m), well under the 20 km where the tangent plane starts to matter.

### Added — 2026-12-06
- **A set's datasets get `&lean=` and `&transform=`.** Given on `/aggregate/tileset.json`, they are passed on to the
  datasets this server streams (`/stream`, `/tiles`, `/convert`: `transform=` and `lean=1`, with `lean=normals` taken
  as `lean=1`; `/buildings`: `lean` as asked and `transform=meshopt`), not to `/proxy` nor to other hosts. A mosaic
  hands out its datasets' URLs, so a client could not have them before: the Blender add-on now asks for lean, meshopt
  tiles of a whole set once. Added when the answer is written, like the datasets' names: no cache is read again.
- **Heights above sea level are placed right.** Most ArcGIS integrated meshes store heights above sea level (vertical
  datum EPSG:5773, EGM96), as do national layers in DHHN2016, NAP or NGF-IGN69. They used to sit too low by the geoid
  height: 45 m in Germany, 41 m in Brisbane. `/stream` now adds the EGM96 geoid height at every vertex and box corner
  when an I3S layer says so (`heightModelInfo` or `vcsWkid`) or a COPC file's compound WKT has such a vertical part.
  Checked against ellipsoidal terrain: 13 of the 16 restricted meshes now sit within 2 m of it. The grid is NGA's EGM96
  at 15′ (public domain, 700 KB, `packages/core/data/`).
- **A new `splats-world` set: 115 Gaussian-splat tilesets** over 1 GB from ArcGIS Online (3D Tiles 1.1,
  `KHR_gaussian_splatting` with SPZ), among them Stuttgart (52 GB), Phoenix (two flights, 21 and 23 GB), Milano, Aruba,
  Zürich, Boston, Les Andelys and Sofia. Most are ArcGIS Reality Studio builds; Esri staff items are marked as demos.
  In the desktop app's list and as a viewer preset that turns the splat plugin on. Not in *Open data* or `world`.
- **A new `restricted-meshes` set** for meshes that stream publicly but whose terms restrict use: the Queensland SISP
  meshes (Brisbane 2018, Ipswich, Sunshine Coast), Mesa, Nottingham 2018, 2023 and 2025, and Fullerton. Ten of them
  had slipped into `photomeshes-world` and moved here. Not in *Open data* or `world`.
- **Palmyra 3D in `heritage-meshes`**: IIMK RAS's model of the whole site (20 GB) and four of its monuments, as 3D
  Tiles from Agisoft Cloud through `/proxy`.
- **Slides:** one more page, on large I3S layers read on demand, any CRS and the geoid.
- **NSW Spatial Services' 40 reality meshes stream** (Sydney, Newcastle, Bathurst, Orange …, CC BY 4.0). Their layers
  answer only with three CloudFront cookies, which the service JSON hands to any visitor. The source reader now keeps
  a jar per service and renews it before it expires or after a 403. In `photomeshes-world`, with Salzburg's city mesh
  (its new address) and three towns of Caldas, Colombia: 722 entries.
- **A new `japan-pointclouds` set: 103 colour aerial point clouds** of Tokyo, Shizuoka and the Noto peninsula
  (CC BY 4.0). Their buckets answer only requests that name the Tokyo Digital Twin viewer as referring page:
  `/proxy` adds that header for those two hosts. In the desktop app's list and as a viewer preset.
- **181 more photomeshes in `photomeshes-world` (901 now, 54 countries)** from a second search aimed at 3D Tiles and
  Asia-Pacific: Nürnberg, Wuppertal, Bochum and the Ruhr, Koblenz, Trier, St. Pölten, Linz, Antibes, Vilnius 2019,
  Plzeň, Guangzhou, Hangzhou, and I3S layers of Japan, Taiwan, New Zealand, Australia, Malaysia and Indonesia.
- **A new `vendor-meshes` set: 189 vendor demo meshes** in 3D Tiles from 35 countries, mostly public Skyline demo
  servers (Los Angeles by Geomni, Perth by Spookfish, Sydney by Vexcel/AAM, Washington DC by Sanborn, Tel Aviv, London,
  Hong Kong, Vienna, Rome, Dubai), plus Hexagon/Luciad, Planet SkySat, Aerowest and WhereGroup samples. Each says it is
  not declared open data. In *Open data* and `world`.
- **Yamanashi Prefecture's colour point clouds** (six regions, about 9,000 km², CC BY) in `japan-pointclouds` (109).
- **EPSG:3414 (SVY21), 3826 (TWD97 TM2), 6673 (Japan plane V) and 9377 (Colombia's Origen Nacional)** are read
  without a network.
- **Docs: a page on the search itself**, *Finding public photomeshes*: what was found, why I3S outnumbers 3D Tiles, who
  made the satellite meshes and the splat tilesets, the locks some hosts use, and how to run the search again, with
  several agents or alone. Its scripts are in `scripts/photomesh-search/`.
- **Viewer: Draco-compressed point tiles** (`.pnts` with `3DTILES_draco_point_compression`) decode: 3DTRjs's point
  loader asks for a `.drc` handler, which the viewer now registers.

### Fixed — 2026-12-06
- Two aggregate tests read the set list through a child process with Node's default 1 MB output buffer, which the
  list now exceeds.
- Baked bounds of every I3S set redone: North Rhine-Westphalia's still had raw UTM coordinates from before projected
  layers were placed, and every sea-level layer moves up by its geoid height.

### Added — 2026-12-05 (afternoon)
- **I3S: layers in a projected CRS are placed on the globe.** UTM, Web Mercator and national grids (Lambert-93,
  EPSG:3301, NZTM, MGA …) used to come back at their raw coordinates. Every vertex and box corner now goes through
  proj4 to the layer's root frame, curved as COPC's points are, so a layer 100 km wide stays on the ellipsoid.
- **I3S: large layers are read in parts.** A tileset.json reads the nodes level by level and only the node pages
  those levels are on, up to 4,000 nodes. Below that, each branch is an external tileset, `/stream/i3s/node/<key>.json`,
  read when a viewer opens it. Karlsruhe 2024 (300,000 nodes): a 105 KB tileset in 2 s, instead of 108 MB.
- **I3S: layers without node pages** (I3S 1.5 and 1.6) are read from their node documents, one per node.
- **I3S: texture atlas regions** (`uvRegion`) are decoded, applied per triangle. Dresden's LOD3 landmarks and
  Tallinn's LoD2 buildings render with their textures.
- **27 more I3S layers in the open sets.** In `cities` (58 now): North Rhine-Westphalia, Nice, Prague, València,
  Dijon, Tallinn Nõmme, Vilnius 2022, Riga, Cergy-Pontoise, Cham, Passau, Cottbus, the Sunshine Coast, Auckland,
  Horizons, Brest, Karlsruhe, Melbourne CBD, Köln, Vaasa, Geneva 2019, Melbourne 2018 and Wellington. In
  `buildings-3d` (46): Tallinn LoD2 and LoD3, Dresden LOD3 and Esri's New York buildings v18.
- **A new `heritage-meshes` set** (30 I3S layers of heritage sites: Segovia, Kyoto 1946 to 2020, Pompeii, Rapa Nui,
  Giza, Trakai, Hohensalzburg …), in `open` and `world` and in the desktop app's list.
- **Viewer: 17 more I3S pills**, among them NRW, Nice, Prague, Tallinn, Karlsruhe, Geneva 2019, Dresden LOD3, Segovia
  and Giza.
- **EPSG:2193 (NZTM), 3346 (LKS94) and 3006 (SWEREF99 TM)** are read without a network.

- **A new `photomeshes-world` set: 688 city photomeshes from 50 countries**, in `open` and `world` and in the desktop
  app's list. Found by scanning every public ArcGIS Online integrated mesh and Esri-hosted 3D Tiles service, plus
  national and city portals searched in their languages; each one was opened through this server before going in.
  Most state no licence, and 67 vendor demos are marked as such.
- **More grids read without a network:** Israel (2039, 6991), Krovak (5514), the Japan plane zones II and VI (6670,
  6674), RDN2008 UTM 32 and 33 (7791, 7792), MGI Austria GK Central (31255), Texas North Central (32137), NAD83 UTM
  zones (2958, 6344) and CC48 (3948). I3S layers in CGCS2000, ETRS89, GDA, NAD83 or JGD2011 geographic coordinates
  are placed as WGS84 ones.

### Fixed — 2026-12-05 (afternoon)
- **I3S: a layer whose geometry definition names an attribute its buffers lack** (North Rhine-Westphalia's LoD2
  declares normals it does not store) no longer fails: the decoder drops what the byte length cannot hold.
- **I3S: each node is decoded with its own geometry definition**, not the layer's default schema. Tallinn's LoD2 lists
  a region attribute in the default schema that its buffers do not have.

### Changed — 2026-12-05
- **Open sets: photomeshes and buildings apart.** `cities` keeps the photomeshes (19), and a new `buildings-3d` set
  holds the LoD1 and LoD2 buildings (34). Both are in `open` (*Open data*) and `world`, and in the desktop app's list.
- **Added:** Taiwan's NLSC buildings (22 counties and cities), Hong Kong's buildings and infrastructure (in
  `buildings-3d`), and Hong Kong's 3D photomesh (in `cities`). They answer without a key.
- **More photomeshes in `cities`** (35 now): Lille 2016 and 2020, Strasbourg 2022, Rotterdam (5 parts), Vienna 2020
  (through `/proxy`), Düsseldorf 2025, Soest 2023, Aarhus, Køge, and as I3S Grand Nancy 2024, Kraków 2023 and
  Merri-bek 2025. **More buildings in `buildings-3d`** (42): Denmark (whole country), Rotterdam and Düsseldorf LoD2
  textured, Wiesbaden textured, and as I3S Vilnius, Dresden, Antwerpen and Ottawa. The viewer's I3S row has a pill for
  each of those I3S layers.

### Fixed — 2026-12-05
- **A large I3S layer stayed cut short.** Its tree is answered after 3 s with the node pages read so far, and that
  answer was kept for an hour: Melbourne CBD showed 6,208 of its 277,000 nodes. A tree cut short is no longer kept,
  so the next request gets the pages read since.

### Added — 2026-12-04 (night)
- **More national and regional 3D Tiles in the `cities` open set** (and so in *Open data*): North Rhine-Westphalia's
  LoD2 buildings (whole state), Luxembourg's LoD2 buildings and 2020 photomesh (whole country, CC0), Brandenburg's
  photomeshes of 25 towns, Hamburg's LoD2 buildings and 2022 photomesh, Bremen's LoD1 buildings, Lyon's 2023
  photomesh. 28 tilesets in the set.
- **`lean=1` for every mesh stream** (I3S, 3MX, OSGB, Nexus, packages, and Convert once): no normals, and no texture
  coordinates where there is no texture; faces that meet then share their corners. NYC buildings (I3S): 14.5 MB of
  tiles become 2.1 MB, and 0.37 MB on the wire with meshopt against 1.15 MB. The desktop app has it as
  *Attributes › Lean*, under *Output tiles*.
- **Desktop app: the terrain service's download and update show a four-step bar**: preparing, downloading (with
  its percentage, every 5 %), installing, starting.
- **Desktop app: the format menu has named groups**, *Single dataset* and *Sets and whole-globe sources*, with a
  heavier rule between them.

### Fixed — 2026-12-04 (night)
- **Convert once (`cache=full`) now takes `transform=`** (and `lean=1`): each tile is encoded on its first request
  and kept next to it in the cache. It used to send the tiles as built.
- **Compression reached only part of some meshes:** OSGB and 3MX fragments, and 3D Tiles packages, dropped
  `transform=` past the root. It now rides on every URI.
- **Desktop app:** the dataset field of a whole-globe source (buildings, Bing) is disabled, not only read-only; and
  splats no longer offer *Compression* (their Gaussian tiles are compressed already).

### Added — 2026-12-04 (evening)
- **Spain's PNOA true-orthophoto 3D** in the `cities` open set (and so in *Open data*): 31 urban cores of the 2025
  PNOA flights (Granada, Málaga, Sevilla, Murcia, Cádiz, Córdoba…), published by IGN España as 3D Tiles, CC BY 4.0.
- **Desktop app: compression for every streamed format.** Splats get *Compression › Meshopt* too (for splats drawn
  as points; Gaussian splat tiles go as they are).
- **Docs:** [COPCTilesetProvider](https://github.com/kunyoungparkk/COPCTilesetProvider), a COPC reader for CesiumJS
  in the browser, among the plugins outside upstream.

### Changed — 2026-12-04 (evening)
- **Desktop app: Advanced has two groups**, *Input* (how the dataset is read) and *Output tiles* (compression,
  hierarchy, tile error, prefetch, the buildings' attributes: what the server sends, the same for every dataset).
- **Desktop app: *Buildings and landmarks (Overture etc)*** is the new name in the format menu. Whole-globe sources
  (buildings, Bing) show their name in the dataset field, which cannot be typed in: a URL left there from another
  dataset no longer follows them. *Place on globe* is hidden for them.
- **Landmark counts in the menus:** *Reviewed [24]*, *Reviewed and in review [88]* (desktop app and viewer).
- **Desktop app header:** the Terrain pill's name is white and bold while it starts, like the Tile server pill.

### Added — 2026-12-04 (afternoon)
- **Lean building tiles share their corners.** Without normals a corner is only a place and a colour, so faces
  that meet share it: almost half the vertices go. Central Paris with `lean=1`: 3.40 MB to 2.28 MB once loaded;
  with meshopt as well, 0.38 MB on the wire against 1.72 MB for a plain tile.
- **Landmarks in review.** `landmarks=all` adds the 64 Open Landmarks models still in review (Paris, San
  Francisco, London) to the 24 reviewed ones; `landmarks=1` stays the reviewed ones. A model in review has
  `subtype` `in review` in the table. The light version is now `landmarks_lod=low` (`landmarks=low` is gone).
  The viewer and the desktop app have a three-way select: none, reviewed, with in review.
- **Desktop app: meshopt for point clouds too.** COPC, Potree and VPC streams get the *Compression* menu, with
  *Meshopt*: about a third of the bytes (an Autzen tile, 1.7 MB to 0.6 MB) for some 20 ms more per tile.

### Changed — 2026-12-04 (afternoon)
- **Desktop app: buildings default to meshopt and lean tiles**, the lightest, for Blender. *Compression › None*
  and *Attributes › All* give plain, whole tiles, which CesiumJS needs to light the walls and name a building. The
  server's own defaults do not change.

### Added — 2026-12-04 (landmark models)
- **`/buildings?landmarks=1`: models from [Open Landmarks](https://open-landmarks.benmaps.fr) in place of
  extruded footprints.** Where it has a model (24 approved, all in Paris: Sacré-Cœur, the Eiffel Tower, the Arc
  de Triomphe…), the zoom 14 tile draws it and leaves out the footprints under it. `landmarks=low` takes the
  light version.
  - The match is by place: Open Landmarks keys models by OpenStreetMap id, not by Overture id.
  - A model is one feature (`id` `open-landmarks:<name>`, `class` `landmark`). Its licence is added to the
    tile's `asset.copyright`.
  - With `landmarks` no answer is `immutable`: an hour, as the list of models may change.
  - A **landmarks** pill and a **Montmartre** preset in the viewer's Buildings tab; a *Landmarks* menu in the
    desktop app.
- **`/buildings`: a tile that points to a paging file carries `extras.cell`**, as the groups of `/aggregate`
  do. A client can then tell such a file from a dataset without guessing from its size.

### Added — 2026-12-04 (lean building tiles)
- **`/buildings?lean=1`: tiles without normals, feature ids and attribute table.** A vertex is 16 bytes instead
  of 32, for a client that shades faces itself and picks no building, such as Blender. Measured on Paris and
  Manhattan: 44 % less once loaded, a quarter less on the wire, a third less with meshopt. `lean=normals` or
  `lean=ids` drops only that one.
  - 3DTilesRendererJS shades lean tiles flat; **CesiumJS draws them unlit**.
  - It is a pill in the viewer's Buildings tab (`lean=1` in the page URL) and an *Attributes* menu in the
    desktop app.

### Changed — 2026-12-04
- **Building tiles are built faster.** The mesh is written straight into typed arrays: 16 to 45 % less mesh time
  on Paris and Manhattan, 4 % on Freiburg, with the same bytes out. A profile showed that writing vertices and
  garbage collection were a third of the time, and triangulating the caps under 3 %.
- **Building tiles, a second pass:** about a third less time for a whole tile (central Paris 54 → 37 ms), same
  bytes out. Footprint cleaning without `Math.hypot`, walls and caps written straight into the mesh, no copy of
  the arrays, one text encode per table column.
- **Building tiles are gzipped at level 1, not 5.** Level 5 took as long as building the tile, for 3 % fewer
  bytes.
- **A meshopt building tile is gzipped too.** It was sent as it was. Gzip halves it again: central Paris is
  1.72 MB plain, 1.43 MB with meshopt before, 0.70 MB now, and 0.48 MB with `lean=1` as well.
- **Docs: [Upstream threads](/docs/guide/planning/upstream-threads)** now has what is drafted but not posted,
  first on the page, folds each group, and puts an issue and its pull request in one row. Four threads added.
- **Docs: the title of a folded section shows a pointer on hover.**

### Removed — 2026-12-04
- **Viewer: the Venice map overlays and the Overlay select** (added on 2026-12-03). They belong in the terrain
  viewer. `overlay=` and `overlayopacity=` are no longer read.
- **`/buildings`: the two Venice sources of Time Atlas** (`source=timeatlas:venice-2024`, `…-1808`, added on
  2026-12-03), with their height join, their viewer pills and the desktop *Source* menu. `&source=` still reads
  any XYZ template or TileJSON.

### Added — 2026-12-03 (night: other vector sources)
- **`/buildings` reads footprints from any vector tile source.** `&source=` takes an XYZ template with `&bbox=`, or a
  TileJSON, with `&layer=`, `&height=`, `&height_attr=`, `&buffer=` and `&attribution=`. Such
  tiles are cached for an hour, never for good. Without `source` nothing changes: Overture, as before.
- **Every tileset below a `/buildings` root says it is a piece**: `asset.extras.part = { of, z, x, y }`, so a
  client lists one dataset, not one per piece.
- **Docs:** on the buildings page the roof names are text laid over the picture, at positions in percent, so
  another language is one more field per label.

### Changed — 2026-12-03 (night)
- **`&snap=` at 48 wide, measured on a 671-dataset set:** 22 to 23 s whether the terrain stage runs 16 or 48
  wide, once the terrain host has the tiles. The wait is reading each dataset's own geometry, which stays at 16.
  The wider stage only helps when the terrain tiles are new to their host.

### Added — 2026-12-03 (evening: names, buildings in the viewer, update progress)
- **Every tileset the server answers has a name.** It is written in `tileset.metadata` (NAME semantic of 3D Tiles
  1.1) and in `asset.extras.name`: `&name=` if given, else the source's own name (a Potree cloud's, an upstream
  tileset's), else its file or folder name, never a share-link token. A client such as the Blender add-on can
  name an entry after it.
  - In a mosaic the root, each group (`Estonia: 8 datasets`) and each dataset's own tileset are named too.
  - A name changes no cache key and is never sent to a source host.
- **Viewer: the Buildings tab has the options of `/buildings`** next to its city pills: flat roofs, plain colours,
  wall colour, ground, what is drawn from afar, Meshopt. A change reloads the tileset with the camera where it
  is, and the choices are in the page URL (`roofs=`, `colors=`, `facade=`, `ground=`, `parents=`).
- **Desktop: the "Update available" toast shows progress**: a bar with percent and MB while the update downloads,
  then "Verifying…". It sat on "Starting the download…" because Electrobun 2.0.8 no longer reports bytes; the
  app now watches the update folder grow. Checked on a real update here: Preparing for 20 s, the bar from 1 % to
  96 % over 95 s, Verifying for 22 s, then ready.
- **Docs:** [Upstream threads](/docs/guide/planning/upstream-threads), the issues and pull requests this project
  follows, with their state. On the buildings page: the twelve roof shapes drawn, with their French names; which
  open tile sets carry roof shapes; what Time Atlas (Venice Time Machine) serves.

### Changed — 2026-12-03 (evening)
- **`/buildings`: coarse tiles are no longer thinned by default.** `parents=full` is the default; `parents=thin`
  drops the smallest buildings of zooms 12 and 13 as before (lighter in dense cities). The desktop and viewer
  menus follow.
- **`/aggregate` `&snap=`: terrain is read 48 datasets at a time** (`SNAP_CONCURRENCY`), while reads of the
  datasets themselves stay at 16. An elevation tile not seen before takes 1.4 to 2.9 s to arrive, about one per
  dataset, and that wait was the slow part of a first snap.

### Changed — 2026-12-03 (afternoon)
- **Desktop: a new dataset clears *Place on globe*.** Typing, pasting or browsing to another dataset empties
  longitude, latitude, altitude, heading, scale and the height move (`&dz=`): they belonged to the dataset before.
  A Library entry still brings back its own placement.
- **Desktop: the tile-server pill says Starting** (amber outline) until the server first answers, for up to 30 s; it
  asks every second until then (it went straight to Running or "not answering").
- **Desktop: Restart and install** is a pill like the status pills of the header (same height and roundness, filled).

### Changed — 2026-12-03 (Electrobun 2.0.8)
- **Desktop: Electrobun 2.0.8** (from 2.0.2). It carries the fix for the updater hang that kept the app off 2.0.6
  (#605/#483). Checked here: a 2.0.8 → 2.0.8 update downloads, applies and relaunches on the new version (about 4
  min to download and stage, 80 s to apply). The 2.0.2 → 2.0.8 step every installed copy takes next could not be
  checked against a local feed. `Utils.openFileDialog` inside an RPC handler no longer deadlocks on 2.0.8
  (electrobun#156); the app keeps its own Windows dialogs for now.
- **Desktop workflow: a `publish` input** (default on; a `desktop-v*` tag still publishes): a run with it off keeps
  its files as a workflow artifact and leaves `desktop-latest` alone. The Windows feed uploads every
  `stable-win-x64-*` file, which takes in the checksum file 2.0.8 adds.

### Added — 2026-12-03 (buildings: roofs on L and U shapes, options, desktop entry)
- **`/buildings`: ridge roofs on L, T, U, cross and courtyard footprints.** A footprint made of rectangles is cut
  into its largest ones (the wings). Each wing gets its own gabled, hipped or other ridge roof at one pitch, and
  the roof is as high as the highest wing.
  - A wing's end that runs into another wing is hipped, which makes the valley inside a corner and the hip
    outside it. A free end keeps its gable.
  - Sides may be up to 0.5 m and 15° off. Other footprints keep a flat roof, as before.
  - Roofs built, of those the source states: 81 % in the Paris test tile (was 77 %), 90 % in Freiburg (was 83 %),
    97 % in Manhattan (was 96 %).
- **`/buildings`: new options.**
  - `&terrain=none` reads no terrain (same as `wgs84`): a first tile then takes 0.2 to 0.3 s.
  - `&colors=plain` ignores the source's wall and roof colours. `&facade=<rrggbb>` sets the colour of a wall
    that states none.
  - `&parents=full` keeps Overture's coarse tiles as they are, `&parents=none` has no coarse tiles (only zoom 14
    is drawn). The default still thins them.
- **Desktop: Buildings (Overture Maps) in the format menu**, under the rule with the aggregate sets. *Advanced*
  has its options as menus: roofs, ground, colours, wall colour, what is drawn from afar, compression. *Place on
  globe* holds the height move. Not yet run inside the built app.
- **Docs › Buildings on request:** screenshots, the options, a link to the roof gallery of maplibre-landmarks,
  where the 8 MB of a Paris tile go, and a split of the timings. The old planning URL redirects to the page.

### Changed — 2026-12-03 (buildings: one elevation tile per tile)
- **`/buildings`: a tile reads one elevation tile instead of up to nine.** The margin around a tile repeats the
  heights of its edge. A first tile with terrain takes 0.4 to 1.2 s (was 0.5 to 1.8 s).
- **Terrain: 64 decoded elevation tiles are kept, not 512** (about 1 MB each). `TERRAIN_TILES` changes it. This
  is the server's shared terrain cache, so it also holds for the aggregate's ground snap.
- **Docs:** the buildings timings said "mesh and GLB, 110 to 150 ms". That was a first run. Measured again: 40 to
  65 ms for the mesh with flat roofs, 10 to 55 ms more for shaped roofs, 13 to 19 ms for the GLB.

### Changed — 2026-12-03
- **Desktop: one height for both kinds of dataset.** In *Place on globe*, the altitude of a dataset placed by hand
  is still `&alt=`; for a dataset already on the globe (no longitude and latitude typed) the same field is a
  *Height move* and sets `&dz=`, so the move the Iconem hint applies shows there (and on the button, "Height
  +45.65 m"), and typing in either changes both. Clear removes it too.
- **Desktop: the terrain pill in the header** changes with the Terrain tab: it takes every answer the tab gets, and
  asks every 0.7 s while the service starts (it lagged up to 10 s behind).
- **Desktop: the Iconem hint shows nothing** for a link that no set of the app holds: most pasted links are in no
  manifest, and a "not in this set" line was noise.

### Added — 2026-12-02 (roofs on the buildings)
- **`/buildings`: roofs other than flat.** Zoom 14 tiles build the roof that Overture's `roof_shape` states:
  gabled, hipped, half-hipped, gambrel, mansard, saltbox, round and skillion roofs, and pyramids, cones, domes and
  onion domes.
  - A ridge roof is the lower envelope of a few planes laid on the footprint's bounding rectangle. Walls rise to
    meet it, gable ends included. `roof_orientation` and `roof_direction` turn the ridge; a skillion roof falls
    towards `roof_direction`.
  - `roof_height` is used when stated, else a usual pitch. A stated `height` is to the top of the roof; a height
    guessed from floors is the walls', and the roof goes on top.
  - A ridge roof needs a footprint with no courtyard that fills 80 % of its bounding rectangle. An L or U shape,
    a building cut at a tile edge and the coarse parent tiles keep a flat roof.
  - Built: 77 % of the stated roofs in a central Paris tile, 83 % in Freiburg, 96 % in Manhattan, for 15 to 25 ms
    more per tile.
  - The attribute table gains `roof` (what the mesh has) beside `roof_shape` (what the source states), and
    `height` is to the top of the roof. `&roofs=flat` turns the shapes off.
- **Fixed: a footprint could lose a corner** when its first and last points were within the simplification
  tolerance of each other.

### Added — 2026-12-02 (buildings on request)
- **`/buildings/tileset.json`: Overture Maps buildings as 3D Tiles, made when a tile is asked for.** One tileset
  for the whole world, for any 3D Tiles client (CesiumJS, Cesium for Unreal, 3DTilesRendererJS, the viewer's new
  **🏢 Buildings** pill). Nothing to import or convert first.
  - Footprints come from Overture's buildings PMTiles, one range read per tile. `&release=` names a release; without
    it the server follows the latest one from Overture's STAC catalog.
  - Each building is walls and a flat roof, as high as `height`, else `num_floors` × 3 m, else a default by class.
    Parts replace their building, and a part that starts above the ground gets a base.
  - Buildings stand on terrain (Mapterhorn, ellipsoidal heights). `&terrain=wgs84` puts them on the bare ellipsoid,
    and `&dz=<m>` lifts or lowers them all, as on `/stream`.
  - Each tile has a feature id per building and an attribute table (`EXT_mesh_features`,
    `EXT_structural_metadata`): id, name, class, subtype, roof shape, height, floors. Picking works in CesiumJS and
    3DTilesRendererJS.
  - A building on a tile edge is drawn once, whole, by the tile that holds its centre.
  - Zooms 12 and 13 are coarse parents, zoom 14 has every building. The tree is explicit over the Web Mercator
    grid and sent in pieces.
  - `&transform=meshopt` gives quantized, meshopt-compressed tiles that keep the attribute table. Plain tiles are
    gzipped on the wire.
  - A first request for a tile takes 0.5 to 1.8 s (mostly elevation tiles), then a few milliseconds. Tiles of a
    named release are cached for good.
  - Overture buildings are ODbL: the attribution is in the tileset's and every tile's `asset.copyright`.
- **Docs › Buildings on request:** the planning page became a how-to, with sizes, timings, limits and open
  questions. The endpoint is in the API reference.
- **`scripts/3dtr-harness.html`:** a stock 3DTilesRendererJS page for screenshots, next to the CesiumJS one. Both
  have `window.PICK(x, y)` to read the attributes under a pixel.

### Changed — 2026-12-02 (night)
- **Docs on GitHub Pages from both forks**: https://iconem.github.io/3dtiled-to-3dtiles/docs/ joins the jo-chemla
  site (Pages enabled on Iconem, the deploy job runs on both).
- **Iconem share-links script: `--include-deleted[=<regex>]`** keeps datasets deleted on the platform (a soft
  delete, read with `showDeleted`) when they still have a live share link, marked `deletedAt`; it never creates a
  link for them. Owned projects only (linked ones refuse it).
- **Desktop: a starting service** (tile server or terrain) gets the amber outline too, not only the amber dot.
- **Desktop: a stopped terrain service** keeps the usual text colour; amber is only its dot and outline.
- **Desktop: scrolling back to the Dataset card** stops 80 px below the top of the window instead of flush with it.
- **Docs › Tile raw input:** how splat-transform cuts a streamed SOG into chunks (count, size, the minimum that keeps
  sparse regions whole; `-C` is no longer the chunk count), from splat-transform#187, and the CRS staying across
  tools.
- **Docs › future work: `EXT_georeference`** (draft glTF 2.1 extension, cesium#14068): what it says (node anchor in
  lon/lat/ellipsoid height, `+y` up, `+z` north, heading as the node's own rotation) and how to conform ahead of it
  without placing tiles twice for 3D Tiles 1.1 clients.
- **Tile server: `asset.extras.georeference`** on every `/stream`, `/convert` and `/tiles` tileset placed on the globe
  through its root transform (a `&lon=&lat=` placement, or a COPC/Potree/LAS with its own CRS): `{ longitude,
  latitude, height, heading? }`, the origin of the local frame in degrees and metres above the WGS84 ellipsoid, the
  heading only when `&heading=` was given. The numbers `EXT_georeference` puts on a glTF node, as data; the extension
  itself is not emitted. Other `asset.extras` are kept.
- **Tile server: `&dz=<m>`** moves a dataset already on the globe (its own georeference, or a placement) along the
  ellipsoid normal at its anchor, for `/stream`, `/convert` and `/tiles`; ignored for a local dataset.
- **Desktop: the Iconem platform's height, one click away.** For an Iconem share link, the app looks the URL up in
  the set manifests it already has (its sets folder, the shared one; no platform login) and, when the platform's
  shift and scene offsets only move the point cloud up or down, says by how much under the dataset field with an
  Apply button (sets `&dz=`; Undo takes it back). A shift that turns it or moves it sideways is only mentioned.

### Changed — 2026-12-02 (evening)
- **Docs: the deck on the home page too**, under the cards.
- **The Media: slide decks release is only refreshed when `slides/` changed** (or on a manual run); a docs-only
  push redeploys the site alone. The old `slides` release is gone; `slide-decks` is the only one.
- **Desktop: header pills** show a pointer on hover; a stopped terrain service is an amber outline and amber text
  on the usual background, in the header and in the Terrain tab.
- **Desktop: the whole *More options* line folds and unfolds**, not only its words, and each fold (export, tiler,
  dataset) is remembered across restarts, as is the open tab.
- **Desktop: Running streams start condensed** (the choice is remembered).
- **Desktop: actions that fill the form further up show it.** A set's *Use*, a stream's cog, a library entry or a
  sample scrolls the Dataset card back into view and lights it a moment; *Use* also says so in a toast. *Check all*
  in the library ends with a toast, and a failed copy says so.
- **Tilers: every tool's arguments checked against its pinned release.**
  - PotreeConverter 2 offers `--projection` (proj4, or an EPSG code turned into proj4; written into metadata.json).
  - untwine's *Cubic octree* was inverted: it is now on by default, and off passes `--cube=false`.
  - py3dtiles reprojects LAS/LAZ to EPSG:4978 even without a typed input CRS (it did nothing before, leaving the
    tileset in projected coordinates); a file with no CRS now stops with py3dtiles' message, and Output CRS
    `local` keeps the old result. Its input CRS takes proj4 and WKT too.
  - rusty-tiles reads the CRS from the file when none is given, and takes proj4/WKT; mesh and vector get `--jobs`.
  - mago passes a proj4 input CRS as `--proj`; point-tiler (`--threads`) and Nexus (`-w`) follow the Threads setting.
- **Aggregate sets keep the Iconem platform's alignment.** `scripts/iconem-share-links.mjs` records each asset's
  `settings.shift` (a 4×4 matrix, when not identity) and each scene's EPSG code, Google 3D Tiles offset and Cesium
  offset; the tile server (`aggregate-placement.js`) turns them into a leaf transform: the shift first (in the
  cloud's native frame about its centre for Potree/COPC, in ECEF for 3D Tiles with the CRS transform on), then
  minus the scene's Google offset (the platform moved Google to the data; here Google stays put), or plus a typed
  Cesium offset, along the local up. `&snap=` only adds what is left.
- **Docs: planning page for buildings made on request** from Overture's buildings (heights, roof shapes) as 3D
  Tiles, with a proof of concept (`scripts/buildings-mvt-poc.mjs`: one z14 tile to a GLB with flat roofs on terrain,
  under a second cold).

### Changed — 2026-12-02
- **Docs: the slide deck live in the Slides page** (an iframe of the published deck, with full screen, a new tab,
  the presenter view and the PDF under it), below the cover that opens it in a new tab.
- **Docs on GitHub Pages, deck PDF on the release.** `docs-pages.yml` now runs on every push to main that touches
  the docs, the deck or the changelog: it builds the static docs with the deck at `/docs/slides/`, prints the PDF and
  replaces it on the **Media: slide decks** release (tag `slide-decks`, on both forks), and publishes the site to
  GitHub Pages from jo-chemla. The docs image fetches the PDF from that release.
- **Desktop: one instance at a time.** Opening the app again brings its window forward instead of starting a second
  copy with its own servers.
- **Desktop: service pills in the header**, the tile server and the terrain service, each with its state (a stopped
  terrain service in amber); a click opens its tab. The terrain service's *Stopped* chip is amber too.
- **Desktop: five built-in aggregate sets offered** (open, openheritage3d, world, cities, flai), in the picker and
  the Aggregate sets card; the others still answer by name.
- **Desktop › Tile raw input: the input CRS follows from tool to tool** (EPSG:2154 typed for untwine is still there
  for PotreeConverter 1.7), and the equivalent command shows the CRS as the tool reads it: the proj4 string for
  PotreeConverter 1.7, the bare code for point-tiler, py3dtiles and mago, EPSG:n for the others.
- **Desktop: a new stream goes to the top** of Running streams, with a toast.
- **Desktop: stream names.** Random share keys are recognised with an underscore in them too, and a Potree 1.x
  `cloud.js` is named after the file in its `sources.json`.
- **Desktop:** the Preview server entry left the Help menu (that page only shows a tileset it is given).

### Changed — 2026-12-01 (evening)
- **Tile server — mosaic titles as 3D Tiles 1.1 metadata.** `/aggregate/tileset.json` names the mosaic itself in
  `tileset.metadata` (class `mosaic`: `name` with the NAME semantic, `description` with DESCRIPTION, plus provider and
  attribution), from the manifest's own `label` or `title` (never its file name) or the built-in set's label, kept on
  `&cell=` subtrees. Each dataset's tile metadata takes its name from the manifest entry's `name`, `label` or `title`,
  then its scene, then a readable part of its URL (never a share-link token, in `index.json` too), and can carry a
  `description`. The Blender add-on and CesiumJS read these through the NAME semantic; ids and `hide=` are unchanged.
- **Desktop: CRS fields read the whole EPSG database** (`@developmentseed/epsg`, loaded on first use): any code is
  named and found by name; proj4 strings come from the bundled common codes, epsg.io only when one is missing. A copy
  button beside the field takes the code and its proj4 string.
- **Desktop: copying the tileset URL streams it** (*Stream and copy URL*), as before for every dataset; for a
  manifest path or URL, *Add to sets* sits beside it. Export to a folder is numbered as step 2.
- **Desktop: Terrain tab in three steps**: the terrain service, the input terrain source, the streaming terrain
  datasets (foldable, condensed view).
- **Desktop: Aggregate sets list the built-in sets too**, after yours (use, copy URL). Fold cards open and close from
  their whole title line. A documentation button sits beside Help. The preview server link opens the Cesium page.
- **Desktop: stream names.** Share-link ids and short hashes are no longer taken for names, an encoded path is
  decoded, streams named before are named again, and a Potree `cloud.js` gets the name of its Potree 2
  `metadata.json` when there is one.
- **CI: desktop builds pinned to hutch 0.30.0**: 0.31.0 builds a macOS app whose runtime fails at launch.

### Added — 2026-12-01 (later)
- **Desktop › Tile raw input: a CRS combo box** for every tiler CRS field (PDAL, untwine, PotreeConverter 1.x,
  gocesiumtiler, point-tiler, py3dtiles, mago, rusty-tiles). It filters EPSG codes by number or name as you type
  ("2154", "Lambert 93", "UTM 31N"); a chosen code shows its name and proj4 string; a pasted proj4 or WKT is kept as
  typed; "local" is offered where the tool takes it. Common codes are bundled (`packages/core/epsg.js`, moved out of
  `geo.js`), others looked up on epsg.io. PotreeConverter 1.x, which reads proj4 only, gets the proj4 of an EPSG code.
  The tilers CLI checks CRS values per tool (new `crs` option type, `accepts` and `emit`).
- **Desktop › Tile raw input: one Threads value** for every tool, on a ticked slider up to the machine's thread count
  (Auto where the tool has its own default). PotreeConverter 1.7's coordinate scale sits next to the projection, out
  of More options, and number fields refuse non-numeric keystrokes.
- **Desktop: a check-for-updates button** next to the version in the footer, which now shows the commit the build
  was made from (the Electrobun build hash is in its tooltip).
- **Desktop: the viewer's other stream options** under Advanced: prefetch (lazy streams), and for an aggregate set its
  group bounds, ground snap (ellipsoid or terrain) and newest version only.
- **Docs: the slide deck embedded** as in terrain-viewer: its cover opens the live deck in a new tab, with links to
  present (F full screen, P presenter window), the presenter view and the PDF, which opens in place in a fold (copied
  from the `slides` release into the docs image). The cover on the docs home opens the deck too.

### Changed — 2026-12-01 (later)
- **Desktop: macOS app icon.** The Mac build showed Electrobun's placeholder; it now has the 3D Tiled mark
  (`apps/desktop/icon.iconset`, regenerated by `scripts/make-mac-iconset.py`).
- **Desktop: stream names.** A new stream takes the dataset's own title when its entry file has one (a tileset's
  `asset.extras` name, Potree's metadata, an I3S layer, a manifest's label); otherwise the nearest readable part of
  its path; otherwise three friendly words, always the same for one source. Share links no longer give a UUID.
- **Desktop: Stream tab.** Numbered sections (input dataset, output tileset URL, running streams, aggregate sets). An
  aggregate set is picked in a combo box listing the app's sets and the shared folder's (local or shared, with their
  counts), plus the built-in `open` and `openheritage3d`; other built-in sets still answer by name. For a manifest
  path or URL, *Add to sets* takes the place of *Copy URL* (the URL still copies). *Stream it* replaces the `+`.
  Running streams fold, and have a condensed view (one line each). The empty URL field can't be focused or selected.
  The format menu puts Aggregate set and Bing under a rule; the Settings switch is now *Advanced sources in the
  format menu*. Baking bounds has a box icon. Settings shows the app's own sets folder when no shared one is set.
- **Desktop: Terrain sources fold**, with a condensed view: name, output, and its URL to copy.

### Added — 2026-12-01
- **Desktop: aggregate sets from a manifest.** A dataset of the format *Aggregate set (manifest)* is a set manifest
  served as one mosaic: by name from the app's sets folder (`?set=`), or read in place from a path or a URL
  (`?manifest=`, new on `/aggregate/tileset.json` and `index.json`; a public server takes URLs only). *Add to sets*
  and the new *Aggregate sets* card copy a manifest into the folder, list the sets there (datasets, how many placed
  from baked bounds), bake bounds (`scripts/aggregate-bake-bounds.mjs`, now in the app; run on import when a manifest
  has none) and remove one. Share links stay out of view: the card shows names and counts, unlisted sets stay out of
  `demo.json`, and a bake's messages have addresses masked.

- **Desktop: Advanced stream options per format**, folded under the dataset bar: hierarchy implicit or explicit,
  point attributes, curvature, harmonics, splats as points, tile error rule, tile compression, as the demo viewer
  offers them; only the options of the dataset's format are sent, and they are kept with a stream, a bookmark or a
  history entry.
- **Desktop: 3D Tiles packages** (`.3tz`, `.3dtiles`) in the format menu and detected from the extension; they
  stream by byte ranges, as before.
- **Desktop: Bing Maps 3D** in the format menu when Settings allow it (off by default).
- **Desktop: set names suggested** in the dataset field for an aggregate set (the sets the app's server knows), and
  **Settings › Shared sets folder** for manifests on a NAS, served beside the app's own folder. Tile server:
  `AGGREGATE_SETS_EXTRA` (a JSON file naming more folders of local sets) and `AGGREGATE_LIST_UNLISTED=1` (list the
  unlisted local sets in `demo.json`, names and counts only; the app's server sets it, as it answers this machine only).

### Changed — 2026-12-01
- **Tile server: hierarchy and tile building, a pass over every format** (same tile and tileset bytes):
  - **Worker threads that help, not hurt.** A worker took a task module (the splat readers: 2.5 s to import) at its
    first tile of that kind, and tiles asked one by one all went to the same worker, so the first burst of 8 waited on
    seven imports: SOG with workers was 4x slower than without. Workers now import a module in the background, a
    quarter of the pool at a time, and a tile is built on the server's thread while none that has it is free. Nexus
    sends a worker one node and its patches, not its whole index; OSGB units go to a worker only when a texture must
    be re-encoded, small uncompressed Potree nodes not at all.
  - **Potree 1.x:** nodes indexed as their `.hrc` chunk lands (400 lazy subtrees over 50k nodes 1.1 s to 0.37 s),
    a node name from its coordinates by bits (27 to 0.8 us), `.hrc` parsing 1.8x faster. Potree 2 chunk parsing
    2.8x faster. A finished subtree is kept (Potree 1.x and 2, COPC): asked again, about 1 us instead of 2 to 3 ms.
  - **Point tiles** written straight to a GLB, colours through one integer table, only the attributes asked for
    decoded: Potree 1 `.bin` node 0.9 to 0.23 ms, Potree 2 6.6 to 4.1 ms, COPC records read directly (77k points
    15.5 to 3.7 ms, 181k 21.6 to 3.3 ms).
  - **RAD:** the bounded topology scan kept per chunk and read through the range coalescer (Coit tileset: 3 797 to
    1 783 requests, 591 to 409 MB); column decoders through tables (8 instead of 12 ms per chunk).
  - **3MX:** `.3mxb` files and their parse kept (`TILED_3MX_CACHE_MB`, default 256): 40 tiles took 40 downloads of
    96 MB, now none. **OSGB:** parsed files kept (60 tiles 95-111 to 55-78 ms). **I3S:** texture fetched alongside
    the geometry, file-name spellings remembered, geodetic to local conversion in one loop (782k vertices 133 to 91
    ms). **SPZ** encoder 1.3x faster.
- **Desktop, Terrain tab: the latest Terrain Viewer tile service.** The service is installed from the newest
  `tile-service-*` release of Iconem/terrain-viewer (its own releases now, apart from the QGIS plugin's), checked
  against the SHA-256 GitHub computed at upload; `tile-service-2026-11-30` is pinned for when GitHub's API cannot be
  reached. A copy installed earlier keeps working: when a newer release is out, the service card shows **Update**
  (looked up once per session), which stops a service the app runs, installs the latest release, removes the old one
  and starts it again. `cli.js detect terrain-service --latest` names the latest release, `install --force` installs it.
- **Tile server: tiles, subtrees and whole tilesets cached for an hour.** `/stream` tiles and subtrees are sent with
  `Cache-Control: public, max-age=3600`, so a tile the client evicted and asks for again is not fetched, decoded and
  encoded once more. A source rewritten at the same URL shows its old tiles for up to an hour.
  The finished tileset JSON is kept on the server for an hour, and gzipped once, for the formats whose tree is
  read whole (I3S, Nexus, LCC, LCC2, SOG, RAD, OSGB, 3MX, GeoSplats) and for COPC and Potree with
  `cache=hierarchy`. These trees were rebuilt and stringified on every request.
- **Tile server: tiles decoded on worker threads by default** in the Docker image and the desktop app
  (`TILED_WORKERS=auto`: one per core but one, at most 8, about 50 MB each), not on the thread that answers every
  request. `TILED_WORKERS=0` puts them back on it.

### Changed — 2026-11-30
- **Tile server: less repeated work on `/stream`.** The tileset route no longer writes into the tree an adapter
  hands back. The curved COPC tree is kept and shared, so each request appended its `&format=…` suffix to every
  content URI once more, and the first client's `&colors=` and placement stayed for the next. A lazy Potree 2.0 subtree
  reads the node index kept as chunks load, rather than rebuilding it from every loaded node (56 ms per 100k nodes,
  780 ms per million). The chunks of a merged SOG tile load four at a time rather than one by one. Subtree bitstreams
  use the integer Morton decode rather than BigInt.
- **Tile server: faster GLB writes.** The per-tile writers (3MX, OSGB, Nexus, live COPC and Potree points, SPZ,
  `/gltf` and Bing decompression, `/extract`) and the batch converters write each vertex attribute in its own buffer
  view, which takes the patched whole-array copy instead of glTF-Transform's per-component interleaving: about 2.4x
  on a mesh tile and up to 3.2x on a point tile (synthetic 60k-vertex mesh and 100k-point cloud). Finished GLBs are
  wrapped rather than copied once more.
- **Tile server: point tiles about 5x faster to write, mesh tiles 1.5x more.** The glTF-Transform patch now writes
  a padded attribute (`_INTENSITY`, `_CLASSIFICATION`, an RGB colour) through a typed array rather than a value at a
  time through a DataView, passes an unpadded one on without copying it, assembles the GLB in one allocation rather
  than three concatenations, and no longer copies index buffers only to read their length. Same bytes as before.
  Synthetic 100k-point cloud 14.8 to 2.8 ms, 60k-vertex mesh 3.2 to 2.2 ms.
- **Desktop: a quicker start.** The tile server, the static server and the local viewer and docs probes start side
  by side rather than one after the other, and the update check no longer waits for them (it started 4 s after the
  servers were up).
- **Desktop, Terrain tab: Terrain Viewer links recognised by their site** (terrain-viewer, historical-imagery,
  historical-satellite) and dub.sh short links (followed by the app), not only by a few query keys. A link row's
  output menu lists the quantized mesh first, then the link's view (still the default), then each mode. A link pasted
  while the service is not running raises a toast with *Start* or *Download*, and the link is added once it runs.
- **Tilers: a vector feature group.** rusty-tiles `vector`, pg2b3dm and 3dtile `shape` (GeoJSON, GeoPackage,
  PostGIS and Shapefile features) are listed under *Vector feature tilers*, after the splat tilers, rather than with
  the meshes. A Terrain
  Viewer link row's output menu has a rule between the link's view and its modes alone.
- **Tilers: rusty-tiles is starred again**, beside mago 3D Tiler and Obj2Tiles. A mesh tiler that reads none of the
  common mesh formats says so in the list: fanvanzh's 3dtile *OSGB only*, its shapefile tool *Shapefile only*,
  pg2b3dm *PostGIS only*, rusty-tiles vector *GeoJSON, GeoPackage only*.

### Fixed — 2026-11-29
- **Desktop: a taskbar pin that opened nothing.** Pinning the running app pinned its runtime (`cottontail.exe`),
  which, started on its own, opens no window. The app now sets its AppUserModelID before the window opens and on the
  Start menu and Desktop shortcuts, so the shell pins the shortcut to `launcher.exe`; a pin made before is pointed
  at `launcher.exe` once.

### Changed — 2026-11-29
- **Desktop, Terrain tab: a Terrain Viewer link is a source type** (beside Terrarium, COG, VRT, LERC) rather than
  an output. Its row's output is the link's view by default, its modes blended in one XYZ tile by the service, then
  each of its modes alone with the link's settings, then the quantized mesh. *Terrain Viewer* in the Sources card
  opens the web app to set a look up.
- **Tilers: mesh favourites** are mago 3D Tiler and Obj2Tiles, then rusty-tiles; fanvanzh's 3dtile (OSGB only) is
  no longer starred.

### Added — 2026-11-26
- **Desktop: updates offered in a toast.** At start the app looks for a newer build and downloads it, a toast showing
  the progress; then *Restart and install* (in the toast and at the top) closes it, installs the update and opens it
  again. The first launch of the new build says so.
- **Desktop, Terrain tab: the Terrain Viewer service on Linux arm64** (bundle `qgis-plugins-2026-11-26e`, which every
  platform now uses).
- **Tilers: Gaussian Splat Lite's `gsl-build-sog` and `gsl-build-rad`** (William Liu, Apache-2.0, bundled): a splat
  PLY or SPZ to a streamed SOG v3 whose coarser levels merge splats rather than decimate them (up to SH4, bounded
  memory, CPU only), or to Spark's RAD without a Rust build. The SOG output streams through the tile server as is.
- **Desktop: a Terrain tab.** Terrain Viewer's tile service (Iconem, MIT) is downloaded on first use from a pinned
  release, SHA-256 checked, then started and stopped by the app (or an already running one is used). Any DEM
  (Terrarium, Terrain-RGB, COG, VRT, LERC, library ids such as `mapterhorn`) becomes a quantized-mesh `layer.json`,
  or hillshade, slope, aspect, sky-view factor, TPI, TRI and colour-relief tiles, with copy buttons and health pills.
  Tilers: `SERVICES` beside `RUNTIMES`; `cli.js detect|install terrain-service`.
- **Slides online.** The `docs` image builds `slides/` and serves the deck, with play and presenter modes, at
  https://docs.3dtiled.iconem.com/docs/slides/; Guide › Slides links it and the PDF. `pnpm pdf --release` in
  `slides/` prints the deck and uploads it to the `slides` GitHub release; the PDF is not committed.
- **A large `.3dtiles` sample:** one subtree of the Helsinki 2024 reality mesh (755 MB, 1,720 b3dm, © City of
  Helsinki, CC BY 4.0) on the `helsinki-2024-3dtiles` release of jo-chemla/3dtiles-samples, readable in place
  through the tile server (the release's signed redirect answers Range requests).
- **Viewer: the Helsinki `.3dtiles` as a Packages pill**, streamed by the tile server from the GitHub release.
- **Desktop: the Terrain tab's source field is a combo box** listing the running service's library
  (`/terrain-sources`: 147 sources, Worldwide defaults first, a key icon on those that need an API key), filtered by
  id, name and type as you type; or free text: a template, a COG or VRT address, or a source as JSON
  (`{"url": "…", "type": "cog"}`). A library pick keeps the library's name.
- **Tilers: favourites.** Starred tools (a plain star, in the text colour) are offered first, and the first starred
  tool already on the machine is chosen for an input: untwine and PotreeConverter; fanvanzh's 3dtile (OSGB only),
  rusty-tiles (glTF) and mago 3D Tiler, then Obj2Tiles; splat-transform and Gaussian Splat Lite build-sog (`favorite` in `tools.js` and `cli.js list --json`).
- **Docs: the home page opens on the slide deck's cover**, linked to the deck, its presenter view and the PDF; the
  Terrain tab section has a picture of it with Blender.

- **Desktop, Terrain tab: API keys.** A library source that needs one (Mapbox, MapTiler, Cesium ion) gets a key
  field; the key stays on this machine, is shared by that provider's rows, and goes into the URL as the service's
  `mapboxKey` / `maptilerKey` / `cesiumIonKey` parameter.
- **Desktop, Terrain tab: a Terrain Viewer link as a source.** Pasted in the source field, the service's `/view`
  reads it: the row takes its source and lists the modes it shows; those kept are blended in one tile by the service,
  with the link's settings (colour ramp and range, hillshade method…) and opacities.
- **Desktop, Terrain tab: the service's port** is set in the card's menu (*Port…*, 3400 by default, then the next
  three), kept in `terrain-service.json` beside the library.

### Changed — 2026-11-26
- **Slides:** the cover shows nine of the source trees in a 3×3 grid; GitHub links point to the Iconem repositories;
  *Around 3dtiled* lists repositories only.
- **Remote `.3dtiles` packages are read with wa-sqlite** (`@journeyapps/wa-sqlite`, Asyncify build) and a small HTTP
  VFS on the server's own thread: no worker; sqlite-wasm-http and `@mmomtchev/web-worker` are gone. Same requests per
  tile, about 20% fewer bytes read, repeat reads from the cache. URLs over 64 characters (presigned, GitHub release
  downloads) now open. `TILED_SQLITE_THREADS` is now `TILED_SQLITE_CONNECTIONS` (the old name still works).
- **Slides redone** in the open-slide house style of the terrain-viewer decks (white, Geist, one accent), with short
  titles and less text per slide.
- **`iconem-share-links.mjs --create-in`** matches the `project / scene / asset` label, not only the project name.
- **Docs: 3D Tiles 2.0 on glTF 2.1** updated: cesium-native streams glTF 2.1 tilesets since v0.67.0 (#1508).
- **Slides reordered (20):** the source trees and the formats come right after the overview; the desktop app comes
  before the viewer, over three slides (Stream live with the Streams pills; Export, Tile raw input and Library;
  Terrain); every repository on *Around 3dtiled* is a link; sources are labelled points, meshes, splats.
- **Roadmap: browser plugins for COPC, then perhaps VPC, only.** Nexus, 3MX, I3S and OSGB stay on the tile server
  (plan page and future work updated). The point tiler item is now a point and splat tiler.
- **Docs: Gaussian Splat Lite section rewritten** as a table against the official tools, then its options.

### Added — 2026-11-25
- **Desktop: a status pill on each Streams row.** The row's tileset URL is requested once when it appears or its port
  changes: green *OK* when it answers a tileset, red *Error* with the reason in its tooltip. A click checks again.
  A *Convert once* row is checked only on a click, since its first request starts the conversion.
- **Slides: a 19-slide deck on 3dtiled** (`slides/`, open-slide): genesis, push vs pull, hierarchy vs geometry, formats by
  vendor and primitive, meta-tilesets, the viewer and the desktop app. `pnpm install && pnpm dev` in `slides/`.
- **Viewer: Google Satellite basemap** (imagery without labels, `lyrs=s`), beside Google Hybrid.

### Fixed — 2026-11-25
- **Viewer (3DTRJS): a `view=` link or a city fly-to no longer opens on the empty sky away from the equator.** The
  orbit pivot is now the ground the camera looks at (its view ray against the WGS84 ellipsoid), not a point stretched
  out to the equatorial radius, which sat above any camera lower than about 10 km (11 km up at Autzen).
- **Changing how the same dataset is streamed keeps the view** (point colour intensity/classification, implicit or
  explicit tiling, centroids, harmonics, density error, cache) instead of re-framing the whole tileset.

### Added — 2026-11-24 (2)
- **Viewer: colour points by intensity or classification** from the Point colour select (`pcolor=intensity|classification`).
  COPC and Potree streams then reload with `&attributes=Intensity` or `&attributes=Classification`, so each tile ships
  that attribute. Intensity is a grey ramp over the 2nd–98th percentile of the loaded values; classification uses the
  ASPRS palette. The colouring is a self-contained module (`lib/pointColorBy.ts`), written to move upstream later.
- **Desktop: a Streams list** under the tileset URL. Every URL you add, copy or preview gets a row, kept across restarts.
  Each row can be renamed, copied, reordered, removed (with undo), or loaded back into the form with the cog and saved
  to the same row. Pause greys a row and hides its URL in the app; the server still answers clients that have the URL.
- **`/aggregate/index.geojson`**: the index rows as a GeoJSON FeatureCollection of points. Aggregate JSON answers are
  gzipped for clients that accept it (the 710-dataset Iconem index: 413 KB → 65 KB).
- **`unlisted` set manifests**: a manifest in the server's sets directory with `"unlisted": true` opens by name and is
  never listed, a private set with no expiry.
- The aggregate's `dataset` metadata class marks `id` and `name` with the 3D Tiles semantics `ID` and `NAME`.

### Changed — 2026-11-24 (2)
- **Remote `.3dtiles` packages are read by range requests**, a few SQLite pages per tile, through sqlite-wasm-http
  (official SQLite WASM with an HTTP VFS), instead of being downloaded whole. Opening a 10 MB package and serving its
  `tileset.json` reads 26 KB in 8 requests. A host that ignores Range is refused; local files still open in sql.js.
- **Uploaded aggregate manifests last a week after last use and survive restarts** (saved to `uploads.json` in
  `AGGREGATE_CACHE_DIR`; up to 50). Before: 24 h, in memory only.
- `scripts/iconem-share-links.mjs --create-in=<regex>` limits `--apply` to the matching projects.

### Changed — 2026-11-24
- **A host that ignores `Range` is refused, not downloaded** (tile server and the Potree lab's COPC plugin). A range
  read answered with 200 and more bytes than asked fails at once, with the body cancelled: `/stream` answers 502 and
  says why. Before, every such read downloaded the whole file again (COPC, Potree 2, LCC, Nexus, zipped OSGB), or
  once (RAD, SLPK). A file that fits in the range asked is still taken whole. `scripts/static-server.mjs` now answers
  `Range`.
- **GeoSplats uses the density rule by default** (`&ge=box` for the box rule; the viewer's pill starts on). Under the
  box rule the viewer asked for all ~1 560 leaves, filled its 1 GB tile cache with coarse stand-ins and never showed a
  leaf ([Geometric error](/docs/guide/geometric-error)).

### Added — 2026-11-24
- **macOS: an unsigned `.pkg`** beside the DMG (`macos-arm64-3DTiled.pkg`). macOS blocks it once, *Open Anyway* in
  System Settings › Privacy & Security lets it run, and the app it installs carries no quarantine, so it opens without
  Terminal. CI installs it from a quarantined copy and checks that. The DMG still needs `xattr -cr`. Terrain Viewer's
  macOS build was checked on the same runner: it is refused the same way (ad hoc signature, Gatekeeper rejects it).

### Fixed — 2026-11-23
- **macOS: the DMG's app carries a valid signature** (ad hoc, `codesign --sign -`, no Apple identity; the DMG is made
  again around it, with a retry when `hdiutil` says "Resource busy"). Electrobun's own signature was broken (`code has
  no resources but signature indicates they must be present`). It does **not** get past Gatekeeper: a downloaded copy
  is still refused as "damaged" ("« 3DTiled » est endommagé…", seen on a Mac on 2026-11-23). Open it with
  `xattr -cr /Applications/3DTiled.app`; only a Developer ID and notarization remove the step.
- **Desktop builds are released on both repositories**: each `desktop-latest` (jo-chemla and Iconem) has the
  Windows, Linux and macOS files of the same commit.

### Added — 2026-11-23 (gizmo pivot choice; manifests baked on write; box-only options documented)
- **Where the tileset gizmo stands is now a choice** (sidebar, *Pivot*): *Auto* (the data under the centre, as
  before; when the ray hits nothing, the centre of the bottom face for an octree, whose root box is a cube, else the
  root origin or the centre), *Centre*, *Bottom* (the centre of the root box's bottom face) or *Origin* (the root
  tile's own origin). It is also the point the gizmo turns and scales about.
- **The manifest generators bake bounds themselves**: `scripts/iconem-share-links.mjs` and
  `scripts/openheritage3d-manifest.mjs` run `aggregate-bake-bounds.mjs` after writing the manifest (new entries only;
  Potree and COPC entries through the tile server at `--server=`, default `http://localhost:3001`; `--no-bake` skips).
- **[Geometric error](/docs/guide/geometric-error)**: the other options for the box-only formats (the source's own
  switch rule, a factor or a target per format, fitted boxes, errors measured from decoded tiles), and which
  formats have boxes larger than their content.
- **GeoSplats at 2, 4 and 8 px**, box rule against `&ge=density`: both end on the same 37 tiles, but density
  settles at 62 to 114 s with 111 MB, the box rule at 145 s with 247 MB (8 px) or not within 180 s (2 and 4 px).
  The viewer's 0.5 px splat target, not the density errors, is what made density load more.

### Changed — 2026-11-23
- **The vendored `.3tz` plugin carries the fix proposed upstream**
  ([zalmoxes-laran/3d-tiles-renderer-3tz#2](https://github.com/zalmoxes-laran/3d-tiles-renderer-3tz/pull/2), issue #1)
  instead of our first patch: the suffix range is tried first, and only when it gets no response (a static host
  refusing the CORS preflight) does a HEAD give the size and a plain range the tail. A server that answers the suffix
  range now costs one request to open instead of two. Checked against raw.githubusercontent.com with a fetch that
  behaves as a browser on another origin: suffix refused, HEAD, then plain ranges.
- **The COPC plugin of the Potree lab, rewritten in 3DTilesRendererJS's code style** (tabs, spaced parentheses, a
  blank line inside each block): the decoder reads its attributes from one table, the worker pool copies chunks
  instead of transferring them (so a worker that fails hands its jobs back to the page without the earlier
  bookkeeping), and the CRS helpers come from `packages/core/geo.js`. 454 lines of code instead of 482, 119 of
  comments instead of 165; with the style's blank lines the files are longer (784 lines instead of 694, the
  lab's colour modes apart).

### Added — 2026-11-21 (hosted `.3tz` samples read in place; loading measured with `&ge=density`)
- **Two `.3tz` archives that open in place on any deployment**: loaders.gl's test archive, and Potree's lion as
  an implicit octree, packed and added to [3dtiles-samples](https://github.com/jo-chemla/3dtiles-samples). Both are
  read from raw.githubusercontent.com (CORS `*`, ranges on the file as stored; GitHub Pages gzips the archive and
  its ranges then point into the gzipped bytes). The lion reads 1.3 MB of its 7.9 MB in 22 requests.
- **The dev server answers range requests** on `/sample-data/` (206, suffix ranges, `Content-Range` exposed), so
  the bundled archives are read in place there too (14 requests for the tastier archive, which was one whole
  download).
- **Loading with `&ge=density`, measured**: from the viewer's framed view, 3.2× fewer bytes and about 3× sooner on
  the New York buildings (I3S), 4× fewer bytes on the Rancho mesh, 1.7 to 1.9× fewer bytes at the same time on
  Tunis (LCC2), no change on two small LCC scenes. GeoSplats loads more with it: with the box rule the renderer
  hits its 1 000 MB cache with 86 coarse tiles and stops. The table: [Geometric error](/docs/guide/geometric-error).
- **macOS: a `.dmg`** beside the update archive in the CI build (`ELECTROBUN_DMG=1`; local builds still skip it).

### Fixed — 2026-11-21 (`.3tz` in place from static hosts)
- **The 3tz plugin failed with "Failed to fetch" on GitHub-hosted archives.** It asked for the end of the file with
  a suffix range (`bytes=-n`), which across origins costs a CORS preflight that static hosts refuse (405), and it
  needed `Content-Range`, which they do not expose. The vendored `sources.js` now takes the size from a HEAD and
  asks `bytes=a-b`, checking a 206 by its length when `Content-Range` is hidden (marked `3dtiled:`).

### Added — 2026-11-21 (tile errors from density, as an option; a `.3tz` read in place; the COPC plugin, second pass)
- **`&ge=density` on `/stream/tileset.json`, and a *density error* pill** in the viewer's top bar for **I3S, LCC,
  LCC2 and GeoSplats**, whose tile errors come from the size of each box alone. With it, a tile's error is the
  spacing of what it draws, `k × √(largest face of its box ÷ count)`, never above the box rule nor above its
  parent's; I3S first uses its own `lodThreshold`. Off by default, and the default answers are unchanged (compared
  with the previous code on 14 samples). It only lowers errors, so less is loaded: one level below the root, the
  mean error goes from 4136 to 188 on the New York buildings (I3S), 18.8 to 5.3 on Tunis (LCC2), 741 to 9.2 on a
  GeoSplats scene. Not compared by eye with a reference viewer of each format, and the factors for points (1.5)
  and mesh vertices (1) are choices. Built for a VPC without an overview too, but not offered: there it hides the
  set until the camera is very close. The page: [Geometric error](/docs/guide/geometric-error).
- **A `.3tz` archive read in place** by 3DTilesRendererJS, with
  [`Tiles3tzPlugin`](https://github.com/zalmoxes-laran/3d-tiles-renderer-3tz) by Emanuel Demetrescu (MIT, vendored
  at its commit `4cc4536`, the package not being on npm): range requests on the archive itself, no tile server.
  Any URL ending in `.3tz` loads this way in the 3DTilesRendererJS view, and the *Packages* row has an *in place*
  pill beside each archive's server pill. Checked on the two sample archives (a mesh and a splat tileset); the dev
  server ignores `Range`, so there the plugin took the whole file, which it handles.
- **CopcPlugin, second pass** (Potree lab): chunks are decoded in workers (the page is held about 500 times less
  on Autzen's first 3 M points; the decode itself costs the same); intensity, classification, returns, source id,
  user data and GPS time are read, with a *colour by* control (also elevation) in `potree` and `copc` modes; and
  *place on the globe* builds the root transform from the file's CRS with proj4 (Autzen lands on its stadium, feet
  and grid convergence included; a file with no CRS stays local, with a note). Measured in headless Chrome only.
- **Gizmo keys: G, R, S** choose move, rotate and scale while a gizmo is shown, as in Blender (not while typing,
  nor in Fly mode).
- **CI: the macOS and Linux desktop builds can join the release.** `desktop-unix.yml` now adds the builds that
  pass its start-up test to `desktop-latest` (input `publish`, on by default), and the Windows workflow no longer
  deletes files that are not its own. Run of 2026-11-21: Linux x64, Linux arm64 and, for the first time, macOS
  arm64 pass and are in the release (the Mac build is an `.app.tar.zst`, unsigned, opened by nobody yet).

### Fixed — 2026-11-21 (geometric errors that disagreed)
- **3MX** errors had no pixel factor: `diagonal × 16 ÷ maxScreenDiameter` now, as OSGB, so a node is refined at
  the distance its source asks at a 16 px target (16 times earlier than before; expect more to load at an
  unchanged target). The tile pointing at a finer file has its node's error (it had half).
- **RAD, live**: no error rises across a fragment boundary any more (12 of 12 fragment roots were above the tile
  pointing at them on the Coit sample; none now). Still not equal to the offline errors, which need every chunk.
- **I3S**: the live stream and the offline converter give a node the same error, from its box in the index.
- **Potree, offline**: tileset-level error and the no-spacing fallback as live. **Streamed SOG**: tileset-level
  error the same live and offline. **Bing 3D**: the faces' errors are read (they were the assumed half).
- **The tileset gizmo stands on the data**: a ray dropped through the centre of the data lands on what is loaded.
  The root origin of an octree is the centre or a corner of its cube: on Autzen it was 2.3 km from the points.

### Added — 2026-11-19 (a COPC plugin for 3DTilesRendererJS, first attempt; uploaded manifests in the Potree lab; the geometric error page)
- **CopcPlugin, a first attempt** (`apps/viewer/src/potree-lab/copcPlugin.js`, Potree lab, *load as: CopcPlugin*):
  a `.copc.laz` read from its bucket by 3DTilesRendererJS with no tile server. It is upstream's `PotreePlugin`
  with another loader (a COPC octree has the shape of a Potree one), so the tiles, the error (spacing halved per
  level), the adaptive point size and eye-dome lighting are upstream's. copc.js reads the header and the
  hierarchy pages, laz-perf decodes each node. Checked in headless Chrome: Autzen (10.6 M points) draws from S3
  in its colours, 17 tiles and 578 k points for the first view from 20 range requests and 6.1 MB; closer, it
  refines; on the Namur overview the hierarchy stays lazy (1 page of 104 for the first view, 14 after a close
  zoom). Not done: placement on the globe from the CRS, decoding in a worker, other attributes, VPC. Timings
  beside the server path were not measured properly.
- **Potree lab: the manifests uploaded in the viewer are listed.** The lab only knew the dev server's
  `.local/aggregate-sets/iconem.json`; a manifest loaded through the viewer's Aggregate row (kept in the
  browser) was not looked at. Its Potree and COPC entries are now in the dataset list, and the manifest itself as
  a mosaic of its point clouds.
- **Docs: [Geometric error, format by format](/docs/guide/geometric-error)**, second page of the guide: where
  each format's tile error comes from, with the file, what each source stores that is not used, six
  inconsistencies found by reading every reader, and a rule proposed for the box-only formats.
- **CI: the desktop app on macOS and Linux** (`desktop-unix.yml`, on demand, nothing released): see the desktop
  page for what the first runs gave.

### Fixed — 2026-11-19 (the transform gizmo: where it stands, and the camera under it)
- **The camera no longer moves while a gizmo is dragged** (tileset gizmo and crop box). drei pauses the controls
  for the drag, but 3DTilesRendererJS's `CameraTransition` sets `controls.enabled` again on every frame, so the
  pause lasted one frame. The gizmo now holds the controls off itself for the length of the drag. Checked on a
  simulated drag: the controls stay off until the release (they came back on at the next frame before).
- **The tileset gizmo stands on the data.** It stood at the centre of the data's bounding sphere, which for a
  mosaic is deep inside the Earth. It now stands at the root tile's own origin when that lies in the data, else
  at the centre of the data, and for a mosaic at the point the camera looks at (7 km above the mean radius on the
  cities set, where it was near the centre of the Earth). Its arrows point east, north and up.
- **Scaling with the gizmo no longer throws the tileset away from the Earth**: the scale is applied about the
  gizmo, and it is one number for the three axes, as a placement has one.

### Changed — 2026-11-19
- **Controls mode defaults to Auto** (Globe from far away, Orbit close up) instead of Globe.

### Added — 2026-11-19 (a tour of a mosaic's sites; the placement typed)
- **Mosaic: previous, next and a random site.** Three buttons beside *in view* fly from one site of the mosaic to
  another, in the order of its index or drawn at random. Only the sites that are shown count, and the captures of
  one site are one stop. Checked on the cities set: 18 stops, the next and the previous wrap around, four random
  draws in a row gave four different sites.
- **Placement tool: the five numbers can be typed** (viewer, Local Frame, with the gizmo on): longitude, latitude,
  altitude, heading and scale are fields; Enter or leaving the field moves the tileset there, and the gizmo follows.
  A tilt the gizmo gave is kept. Checked on the Nexus gargoyle: a typed heading of 30°, scale of 2, altitude of
  150 m and a move to another continent read back exactly, and the server given the copied URL places the scene
  where the viewer drew it (difference under a millimetre).
- **Desktop app, Place on globe: a Scale field, and *Paste placed URL***, which takes the five numbers from a URL
  copied with the viewer's *Copy placed URL*. Type-checked only: no desktop build was made.

### Fixed — 2026-11-19 (offline COPC: a tile's error is its point spacing)
- **A COPC converted offline refined far too early.** Its tiles' geometric error was the octree cube's diagonal
  halved per level; the live stream had moved to the file's own point spacing (COPC info) halved per level, the
  offline converter had not. Autzen: the root tile's error goes from 8 064 m to 36.4 m, 222 times less, the same
  value the stream gives. The tileset's own error is unchanged. Folders converted before keep the old values.

### Added — 2026-11-19 (oriented crop box, placement tool, archives past 4 GB; the tilers on macOS and arm64)
- **Crop & Extract: the box can be turned.** A *Heading* turns it about its centre, for a street or a building that
  does not run north-south; the gizmo's rotate mode turns it in 3D, and *Set box to view* now gives a box turned to
  the camera. `&heading=` on `/extract`, the same in the browser. Autzen, a 600 m by 60 m box at 0°, 45°, 90° and
  360°: the browser and the server return the same points each time.
- **Placement tool** (viewer, Local Frame, 3DTRjs): with the transform gizmo on, the section shows where the tileset
  stands (longitude, latitude, altitude, heading, scale) and keeps it two ways: **Copy placed URL**, the `/stream`
  URL with those five numbers, and **Save tileset**, a `tileset.json` holding the source under the exact
  transform. Checked on the Nexus gargoyle: moved, turned 30° and doubled, the server given the copied URL places it
  within a millimetre of where the viewer drew it. `core/placement.js` maps the numbers and the matrix both ways.
- **A manual CI run for the tilers on macOS and Linux, x64 and arm64** (`tilers-platforms.yml`): every downloadable
  tool installed and run on the samples. All four systems pass.
- **Browser plugins: the plan** was rewritten from the draft
  ([Tiled formats read in the browser](/docs/guide/planning/tiled-formats-plugin)): upstream now reads Potree, the
  splat renderer streams RAD, SOG and LCC2 itself, so the plan is COPC and VPC first, then the four mesh formats.

### Fixed — 2026-11-19 (found by the multi-gigabyte extract and the four-platform run)
- **A zip of tiles past 4 GB**, or of more than 65 535 tiles, was not a valid archive: it is now a ZIP64. A 5.1 GB
  archive was read back with Python.
- **COPC streams advertised content for octree nodes that hold no point**: every client asked for tiles answered
  404 (143 of 9 672 over six AHN5 files). The implicit subtrees now say tile, no content.
- **A local scene in the 3DTRjs viewer stood turned from north** by an angle that depended on where it was (46° at
  the default frame). Its frame is now true east and north, as the server's placement and the Cesium renderer.
- **splat-transform on a machine without a GPU**: *Device: cpu* now reaches every decimation step, so the levels
  are made on a server or a CI runner.
- **mago 3DTiler ran out of Java heap** on a 7 GB machine: Java tools start with 70 % of the memory.
- **py3dtiles did not install on Intel macOS**: numba is held below 0.63 there.
- Measured, not changed: a 5.41 GB LAS (150 M points) written by the browser in 22 minutes with a flat 152 MB page
  heap; the SOG of the browser extract read back, same splats as its SPZ; the SOG and Nexus converter options and
  RAD's `--scale` and `--ge-scale` each change a real export. RAD's `--sh` was only seen on the live path (the one
  sample with harmonics is 1.28 GB).

### Fixed — 2026-11-19 (streamed SOG: stray splats, level of detail, placement; funes.world)
- **A streamed SOG with floaters or a sky box no longer loads whole.** funes.world's Pompeii is a site 1.5 km
  across inside a 40 km cube of sky; every tile's box was the cube, so a camera at the site was inside all of them
  and the scene refined to its finest level at once, and the viewer framed a 36 km sphere. A tile's box now comes
  from its leaves that are not stray (a leaf over 4 × the median leaf size). Pompeii's largest box went from
  20 km to 770 m.
- **A tile's geometric error follows the spacing of its splats** (8 × it, capped at the old size rule), and the
  viewer's default error target for a streamed SOG is 8 px, not the 0.5 px of other splats. Pompeii framed whole
  in the viewer: 22 tiles of the coarse level, where all 60 were loaded and 37 drawn at the finest.
- **`&center=1` and `&strays=0`** on a streamed SOG: the scene anchored by the median of its splats with its
  ground at height 0, and served without its stray splats. The `funes` set uses both, with the SRTM ground height
  of each site: Pompeii, seen from above, lies on the town; Xiaoxitian stood under the terrain (1 022 m) before.
- **Xiaoxitian is a viewer and desktop sample**, and the `funes` set is part of `world` as well as `open`.
- Not checked: frame rates (the checks ran without a GPU), and the heading of either scene against the imagery.

### Added — 2026-11-19 (one-stop tiler on Linux and macOS, `pdal_wrench build_vpc`, a funes.world set)
- **Tile raw input on Linux and macOS**: the tool downloads are per platform (Linux x64 and arm64, macOS arm64 and
  x64) where the project publishes a build, each with its pinned SHA-256; `.tar.gz` releases are unpacked by the
  package itself; QGIS is looked for in `/Applications` and in a distribution's QGIS folders. Run on Linux x64 in a
  container (gocesiumtiler, rusty-tiles, Obj2Tiles, py3dtiles, mago 3DTiler, Nexus); macOS and arm64 were not run.
  [Which tool on which system](https://jo-chemla.github.io/3dtiled-to-3dtiles/docs/guide/planning/one-stop-tiler/).
- **`pdal_wrench build_vpc`**, the 21st tool: a folder of COPC, LAZ or LAS tiles to one virtual point cloud
  (`.vpc`). The tile server reads a `.vpc` that is a local file, and the files it names, where it reads local
  files at all (the desktop app), so *Stream it* opens the folder as one dataset.
- **Aggregate set `funes`**: funes.world's Gaussian splats as streamed SOG (two scenes, the only two the
  site publishes that way on 2026-11-19: Pompeii, and the hanging sculptures of the Mahavira Hall at Xiaoxitian,
  11.2 M splats; CC BY-NC 4.0, so the set is non-commercial). The list is kept by hand: the site's `robots.txt`
  disallows the API that names a model's files. The set is part of `open`, so its scenes appear in the *Open
  data* mosaic; each sits at its site, not aligned (heading and scale are unknown).
- LCC version 1 harmonics are parked until a *Quality* scene is available to check against.

### Added — 2026-11-18 (browser extract reads Draco and writes SOG; a funes.world sample)
- **Crop and extract in the browser** reads Draco-compressed tiles (they were skipped and counted) and writes SOG,
  so it now offers the four splat outputs of the tile server.
- **Sample**: Pompeii from [funes.world](https://funes.world/) (4.6 M splats, streamed SOG with harmonics,
  CC BY-NC 4.0, captured by Fengze Cao and Yixuan Xie), in the viewer and in the desktop app's samples.

### Changed — 2026-11-18 (desktop app: third pass, and its docs get screens)
- **Tabs**: the underline of the open tab lies on the rule (it sat one pixel off it), and shows in the dark theme,
  where it did not.
- **Dataset bar**: the star of a bookmarked dataset is drawn in the text colour instead of grey; *Place on globe*
  is last in its row, after *Stream / Index first / Convert once*.
- **Tile raw input**: the tool list is half as tall again; a list of attributes can be copied back as one string
  (a button next to the chips, or Ctrl+C in the field). The chips select as the recipients of a mail do: a click
  or Shift+click, Left and Right with Shift to extend, Ctrl+A; Ctrl+C copies the run, Ctrl+X cuts it, Backspace
  removes it.
- **Docs**: [Tile raw input](/docs/guide/desktop-tile-raw-input) has
  a page of its own, and it and the desktop app page show the app's screens, light or dark with the docs' theme.
- **Docs media are not in git**: the screenshots are a content-addressed archive on the `docs-media` release,
  named by `apps/docs/media-screenshots.lock` and pulled before the docs dev server and build
  (`apps/docs/scripts/docs-media.mjs pull|push|status`, the scheme of blender_ogc3dtiles and terrain-viewer). After
  a retake: `pnpm --filter docs media push`, then commit the lock.

### Changed — 2026-11-18 (desktop app: second pass on the redesigned window)
- **Tabs** are drawn as a browser's: a rule across the window, the open tab underlined.
- **The window keeps its size**: it no longer resizes when a tab, a tool or a fold changes what is shown. Only a
  preview enlarges it, and gives the size back.
- **Tooltips** are the app's own (shadcn on Base UI), no `title` attribute is left.
- **Dataset bar**: Ctrl+Z after *Paste* or *File…* gives back the previous dataset; the star is filled once the
  dataset is in the Library, and a second click takes it out; **Threads** (tile threads) is next to the format, as
  well as in Settings; the formats gain VPC, LCC2 and Nexus.
  A format chosen for one dataset is dropped when another is typed whose name plainly says a different one (a sample's
  *Nexus* no longer sticks to a `.copc.laz` typed after it).
- **Export, offline converter**: the options shown are those the converter of the dataset's format reads (tiling for
  COPC and Potree; splats per tile, up axis and harmonics for streamed SOG; error scale, error layer, splat scale and
  harmonics for RAD; harmonics for LCC2; the DAG mode and error scale for Nexus; none for I3S), and they no longer
  move the method buttons. A format without an offline converter (3MX, OSGB, GeoSplats, VPC) disables that method.
  Before, the same five fields were shown for every format, whether its converter read them or not.
- **Tile raw input**: the tool is one searchable list grouped into point cloud, mesh and splat tilers, also shown
  without an input (all 20 tools); attributes (PotreeConverter 2 and 1.7, gocesiumtiler) are chips to pick, type or
  paste.
- **Library**: *Samples*, *Bookmarks* and *History* fold and remember it; 12 more samples (29), with VPC, LCC2, OSGB
  and Nexus groups.

### Fixed — 2026-11-18
- **RAD offline converter**: `--scale` (and the export form's *Splat scale*) was read by the standalone script only;
  run through `3dtiled` or the app it had no effect.
- **PotreeConverter 2 attributes**: a name that holds a space (`return number`) could not be given; a list with
  commas is now split on commas.
- `3dtiled … --sh N`: the value was also counted as a positional argument.

### Changed — 2026-11-18 (desktop app: the window redesigned, same features)
- **Controls instead of text.** Explanations moved behind an (i) or into tooltips; with every fold open a tab shows
  about a third of the words it did (Stream live: 229 then, 51 now).
- **Dataset bar**: the field, Paste, File…, a star to bookmark; under it the format (detected, or chosen from a
  menu), *Place on the globe* (a popover) and *Stream / Index first / Convert once*. A pasted or picked dataset no
  longer keeps the format of the one before.
- **Stream live**: the URL is a field with its copy button, one *Preview* with its renderer next to it, and a
  *More* menu (test the endpoint, hierarchy graph, API playground).
- **Export**: the method is a two-way choice that shows only its own options; the rest is under *More options*.
- **Tile raw input**: the tools are rows to pick from, with their state (ready, download size) and an (i); fields
  show the value a run will use; the output folder defaults to one next to the input.
- **Library**: a table with a row menu; samples are one button each, grouped by format. The rows/cards switch is gone.
- **Settings** (theme, tile threads) and **Help** (links) are two buttons in the header; passing messages are toasts.
- Three text sizes; shadcn components on Base UI (dropdown menu, popover, dialog, toggle group, table, sonner).

### Added — 2026-11-18 (a local file streams live; large-scene options for splat-transform; two samples)
- **A file on disk now streams with `cache=none`**, like a URL: the tile-server reads it by byte ranges through
  the same adapters (COPC, Potree, streamed SOG, LCC, LCC2, RAD), so nothing is converted or copied first. A
  folder is opened by its entry file. Before, such a path answered 502 with an empty body and needed `cache=full`.
  Only for a server that runs for one person: on with `TILED_ALLOW_EXPORT=1` (the desktop app) or
  `TILED_LOCAL_SOURCES=1`, refused with a message otherwise. The app's *Stream it* now uses it.
- **Server errors carry their message again**: every failed request answered an empty body.
- **splat-transform builds 10 levels by default** (it was 3), each 50 % of the one before.
- **splat-transform, large-scene options**: harmonics, rotation, crop box, floaters, Morton order, chunk minimum,
  splats per file per level, encoding threads, GPU adapter; up to 12 levels.
- **Two streamed SOG samples** from SuperSplat in the viewer: Shokei Falls (Izu Kawazu, 4.0 M splats, 3 levels) and
  Jerash (Jordan, 10.0 M, 5 levels). Their up axis is read off the data and not yet confirmed by eye.

### Changed — 2026-11-17 (desktop app: four tabs; splat-transform reads every format in place)
- **Tabs are now Stream live, Export to a folder, Tile raw input and Library.** The two flows of the former Build
  tab are tabs of their own; the dataset card is shown above both and keeps its content from one to the other.
- **Samples are a fold at the top of the Library**, closed by default, no longer a tab.
- **Dataset field: a Paste button, no Folder button.** *Paste* takes the dataset from the clipboard. A dataset
  that is a folder is opened by its entry file (`cloud.js`, `metadata.json`, `lod-meta.json`, `tileset.json`,
  `metadata.xml`), which the file dialog now lists; a folder path can still be typed.
- **splat-transform no longer copies a `.spz`, `.sog`, `.splat` or `.ksplat` to a PLY first**: a small patch of
  the tool (`patches/`) lets its level writer read them in place. One step fewer, the same output.

### Changed — 2026-11-17 (desktop app: *Tile raw input* is a tab of its own)
- **Tile raw input moved out of the Build tab**: it is now a top-level tab, next to Build, Library and Samples, with
  its own input field and its own **File…** and **Folder…** buttons. The Build tab's dataset takes tiled sources
  only again, and its file dialog lists only those. *Stream it* still hands the result to the Build tab.
- `.ksplat` (splat-transform and Spark `build-lod`) and `.lcc` (splat-transform) inputs are now tried: both run.

### Added — 2026-11-17 (one-stop tiler: every input each tool reads, pg2b3dm, a Rust toolchain fetched when needed)
- **Twenty tools.** New: **pg2b3dm** (a PostGIS table to 3D Tiles: the dataset is `postgresql://user@host:5432/database`),
  **3dtile `shape`** (a Shapefile of footprints, extruded) and **rusty-tiles `vector`** (GeoJSON, GeoPackage).
- **Inputs completed** after reading each tool's help again: PDAL also takes a point PLY, PTS, PTX, PCD, BPF, CSV
  and text; PotreeConverter 1.7 takes XYZ, TXT and PTS; Spark `build-lod` takes `.splat`, `.ksplat` and a
  compressed PLY; splat-transform takes an `.lcc`.
- **Spark `build-lod` on a machine without Rust**: the app now fetches a pinned Rust toolchain for the build
  (150 MB, removed afterwards) instead of sending the user to rustup. It needs no Visual Studio build tools.
- A database password given in the address reaches pg2b3dm through its environment only.

### Fixed — 2026-11-17 (one-stop tiler)
- **splat-transform failed on `.spz`, `.sog`, `.splat` and `.ksplat`**, which the app offered it: such an input is
  now first written out as a PLY.
- **rusty-tiles could not be run twice into the same folder.**
- **PotreeConverter 1.7 is no longer offered for PTX**: its released binary crashes on it. PDAL takes PTX.
- A compressed splat PLY was taken for a point cloud; a folder holding a `.txt` was taken for one too.

### Added — 2026-11-17 (one-stop tiler: five more tools, seventeen in all)
- **rusty-tiles** (glTF meshes and LAS to a `.3tz` archive), **Nexus `nxsbuild`** (PLY, OBJ, STL meshes to a Nexus
  file, which this repo streams), **3DGS-PLY-3DTiles-Converter** (splats to 3D Tiles; ships with the app) and
  **Spark `build-lod`** (splats to RAD), in *Tile raw input* and `3dtiled tile`.
- **A source-only tool is built on the machine**: Spark's `build-lod` comes as Rust source, so its hash-checked
  source archive is compiled once with `cargo`. Without a Rust toolchain the app says what is needed.
- **mago 3DTiler is offered for every format it reads** (23 extensions: also a PLY or STL mesh, COLLADA, IFC,
  3MF, X3D), so a PLY mesh now has tools.
- **Viewer**: with the *harmonics* pill on, the samples that hold no spherical harmonics are greyed.
- **Samples**: `tile samples` also writes the terrain as a GLB and as a PLY mesh.
- Tried in a built app: the native file and folder dialogs, *Write tiny sample files*, py3dtiles on a machine
  without uv (uv is fetched first) and mago with nothing installed (its Java runtime and 390 MB program fetched).

### Added — 2026-11-16 (one-stop tiler, phases 2 and 3)
- **Eight more tools in *Tile raw input*, twelve in all**, now for meshes too and with 3D Tiles as an output:
  gocesiumtiler 3.2 (points, and splats to 3D Tiles with SPZ), point-tiler, py3dtiles, PotreeConverter 1.7,
  Obj2Tiles, mago 3DTiler, fanvanzh/3dtiles (OSGB). Each is downloaded from its authors' release and checked
  against a pinned SHA-256.
- **Runtimes, next to the tool and never system-wide**: mago 3DTiler runs on a Java 25 runtime that is fetched
  when the machine has none; py3dtiles is installed by uv into a private environment with its own Python.
- **The input is a file or a folder**, and a `.ply` is read to tell points, a mesh and splats apart, so only the
  tools for what it holds are offered. The file dialog lists the types by family.
- **A 3D Tiles output is previewed as it is**: the tile server serves the folder a tiler wrote
  (`GET /tilers/files/<key>/…`, loopback, only for a folder a run finished in).
- **`3dtiled tile samples <folder>`** writes tiny synthetic inputs (a LAS, a splat PLY, a textured OBJ); the app
  has it as *Write tiny sample files*.
- **Run inside a built desktop app**: all twelve tools, fourteen runs on tiny synthetic inputs, driven through the
  app's own form, with the result previewed. Two form bugs found there and fixed (options carried over to the next
  input; colour codes shown in a tool's output). py3dtiles defaults to 3D Tiles 1.0: its 1.1 glTF tiles did not
  display.
- **Fix**: a Potree source given by its `cloud.js` or `metadata.json` path, instead of its folder, now converts.
- **Desktop bundle**: a Rust build folder no longer ends up in a locally built installer (238 MB down to 194 MB).

### Docs — 2026-11-16 (spherical harmonics, for users)
- The viewer guide describes the *harmonics* and *centroids* pills; the CLI guide has `--sh N`; the harmonics page
  lists which of the 21 streamed-SOG, LCC2 and RAD samples hold harmonics (10 do).
- The *Oval Interior Spaces* sample was removed: its host answers 403.

### Added — 2026-11-16 (one-stop tiler, phase 1)
- **Desktop app: a third flow, *Tile raw input*.** Give it a raw LAS, LAZ, E57 or splat PLY: it offers the
  third-party tilers that take it, shows each tool's own options, runs it in a subprocess with its output and
  Cancel, then *Stream it* hands the result to the stream flow.
- **Four tools**: PDAL `writers.copc` and untwine (found on the machine: `PATH`, a QGIS or OSGeo4W install, pixi),
  PotreeConverter 2.1.5 (downloaded from its GitHub release, checked against a pinned SHA-256), PlayCanvas
  splat-transform (ships with the app; builds a streamed SOG with levels of detail). Windows first.
- **`packages/tilers`** holds the tools' manifest and the logic, with `3dtiled tile list | detect | for | install |
  run` on the CLI and a read-only `GET /tilers` on a server started with `TILED_ALLOW_EXPORT=1`.
- Each tool was run on a real file and its output served by the tile server. Not run yet inside a built app.

### Added — 2026-11-16 (crop and extract in the browser)
- **Crop & Extract runs in the browser**: a *Tile server / In the browser* switch in the section. In the browser
  the page fetches the tiles and writes the file itself, in a Web Worker, with progress and Cancel: LAS, merged
  GLB, splats (SPZ, GLB, PLY), a zip of the tiles. Chrome and Edge write to disk as they go (no size limit);
  other browsers build the file in memory, up to 1 GB. Without a reachable tile server it is the default.
- **Same files as the server's**: LAS, zip, cropped tileset and merged GLB are identical byte for byte on the
  cases compared; a splat PLY differs by float rounding only.
- **One extractor**: the walk, the box test and the writers moved to `core/extract-core.js` (no Node imports),
  which the tile server's `/extract` and the viewer both call. The server's output is unchanged.
- Not in the browser: COPC, SOG output, Draco-compressed tiles (skipped and counted).

### Added — 2026-11-16 (spherical harmonics from streamed SOG and LCC2)
- **`sh=1|2|3` now works for streamed SOG and LCC2** as for RAD (`/stream`, `/convert`, `--sh N` offline, the
  *harmonics* pill in the viewer). The coefficients are looked up in each chunk's palette by PlayCanvas's reader.
- **Cost, as sent:** +10 % at degree 1, +19 % at 2, +31 % at 3 on Skatepark (streamed SOG); +11, +23 and +37 % on
  Tunis (LCC2). `scripts/measure-splat-sh.mjs` reproduces it.
- **`/extract/splat` passes them through** when the tileset was asked with `sh`.
- **Without `sh`, a streamed SOG chunk's harmonics planes are no longer fetched or decoded** (the server and the
  offline converter read them for nothing before): less to download and to decode per chunk, same tiles.

### Added — 2026-11-16 (spherical harmonics in splat tiles, RAD first)
- **`sh=1|2|3`** on `/stream` and `/convert` (`--sh N` offline, a *harmonics* pill in the viewer for RAD): splat
  tiles keep the source's spherical harmonics up to that degree, so colour changes with the viewing direction.
  Off by default, capped by the file's degree. RAD today, with the bands read by Spark's own decoder; streamed SOG
  and LCC are next.
- **The SPZ tile writer** (`core/spz-glb.js`) stores degrees 1 to 3 and declares them as the extension's
  `SH_DEGREE_l_COEF_n` attributes. Another SPZ reader gets the coefficients back within the format's rounding;
  without harmonics the tile is unchanged, byte for byte.
- **Checked on Coit Tower** (degree 1): the viewer's renderer builds a harmonics texture for the tiles; a
  65 536-splat tile grows from 1 051 to 1 180 KB sent (+12 %).

### Added — 2026-11-16 (Spark's own RAD decoder, as a reference)
- **`packages/rad-to-3dtiles/src/sparkRad.js`**: Spark's Rust RAD decoder (`spark-lib`, pinned at Spark 2.4.0)
  compiled to WebAssembly (`vendor/spark-rad-wasm`, 250 KB, built from `rust/spark-rad-wasm`). It decodes one chunk
  into columns, spherical harmonics included. Our reader still makes the tiles; Spark's checks it, in the tests and
  with `node scripts/compare-rad-readers.mjs <a .rad url>`.

### Fixed — 2026-11-16 (RAD colours on files with spherical harmonics)
- **Colours of a RAD file that carries spherical harmonics were shifted by up to 0.145** (of 1): such files store
  base colours outside 0..1 and give the range in the property's `min`/`max`, which our reader ignored. Found by the
  comparison with Spark's decoder on the Coit Tower file; the two now agree to 1e-7 on colour, exactly on position
  and opacity. Files without harmonics (range 0..1) are unchanged.

### Fixed — 2026-11-16 (meshopt tiles load in the viewer)
- **`transform=meshopt` tiles failed in our own three.js viewer** ("setMeshoptDecoder must be called"): the server
  could send them, CesiumJS could read them, the 3DTilesRendererJS viewer could not. The meshopt decoder is now
  registered in the viewer, the legacy page and the Potree lab (`?transform=meshopt` in stream mode). Checked on
  the Autzen COPC (163 tiles, none failed) and the lab's lion, with adaptive point size.
- **Docs: [Tile compression](/docs/guide/tile-compression)**, a page of its own: what meshopt, Draco and KTX2 do
  per tile, the measured cost, what meshopt rounds (positions to 1/16 384 of the tile, colours to 8 bits), how to
  turn it on, which viewers read it.

### Changed — 2026-11-16 (splats drawn by Gaussian Splat Lite, three.js 0.187)
- **`3d-tiles-rendererjs-3dgs-plugin` 0.1.13 → 0.3.1**, which draws through
  [Gaussian Splat Lite](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite) (1.8.1) instead of Spark, and
  **`three` 0.180 → 0.187** (viewer and `packages/core`). The viewer and the legacy page now own the one scene-level
  splat renderer, created with the blur settings Spark drew with. Spark leaves the viewer bundle: 5.1 MB of
  JavaScript replaced by 2.6 MB. The Spark LoD workaround (`lodInflate`) is gone with it.
- Checked in headless Chrome on the new stack: the Nexus gargoyle, the Autzen COPC, the Potree lab (plugin and
  stream modes) and the Skatepark streamed SOG, which now draws there. Still to compare by eye: the look of each
  splat preset against before.

### Changed — 2026-11-16 (Draco and KTX2 decode faster, meshopt measured)
- **`tex=ktx2`** on `/gltf` and `/stream?transform=decompress`: KTX2 textures are kept and only the geometry is
  decoded, for clients that read KTX2. Re-encoding textures was measured at nine tenths of a decode; this is 80×
  faster. `tex=webp` is now accepted on `/stream` as on `/gltf`; `jpg` stays the default, it is the fastest encode.
- **A tile with nothing to decode is passed on untouched** (read from its JSON chunk) instead of being parsed and
  written again.
- **With `TILED_WORKERS`, per-tile transforms run on tile workers** (`core/gltf-tiles.js`, `core/gltf-task.js`):
  about 4× the tiles per second on 8 workers, and the server's thread stays free. Used by `/gltf`, `/stream`
  transforms and the Bing decode.
- **meshopt on point tiles measured**: about +10 % server time per tile for 36 % of the bytes, lossy; it stays
  opt-in. Numbers and method on the [benchmarks](/docs/guide/planning/benchmarks) page;
  `scripts/bench-tile-transforms.mjs` reproduces them.

### Fixed — 2026-11-16
- **`transform=ktx` wrote KTX2 textures without declaring `KHR_texture_basisu`**: the encoder library declared the
  extension through another version of glTF-Transform than ours, which threw after the textures were converted.
  The extension is now declared here.

### Docs — 2026-11-16 (three more plans drafted)
- **[Tiled formats read in the browser (draft)](/docs/guide/planning/tiled-formats-plugin)**: 3DTilesRendererJS
  plugins that read COPC, Potree, Nexus, I3S, 3MX, OSGB, streamed SOG, RAD and LCC with no tile server, over the
  readers of this repo; design, six phases, tests and docs to write.
- **[Crop and extract in the browser (draft)](/docs/guide/planning/browser-crop-extract)**: the viewer's Crop &
  Extract without a server, streamed to disk.
- **[Splats: spherical harmonics and Spark's RAD reader (draft)](/docs/guide/planning/splat-sh-and-rad)**:
  view-dependent colour for every tiled splat format behind an `sh` option, and RAD read by Spark's own Rust code
  as WebAssembly.

### Docs — 2026-11-16 (the one-stop tiler, drafted)
- **[One-stop tiler (draft)](/docs/guide/planning/one-stop-tiler)**: the desktop app's planned third flow, raw input
  through the official tilers (PDAL/untwine, PotreeConverter, gocesiumtiler, py3dtiles, Obj2Tiles, mago-3d-tiler,
  fanvanzh/3dtiles, splat-transform), how each gets on the machine, Windows first, in four phases.

### Upstream — 2026-11-04 to 2026-11-16 (what we sent to other projects)
- **3DTilesRendererJS [#1792](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1792)** (open): adaptive point size
  for implicit `ADD` octrees in `PointCloudEffectsPlugin`, fixing our issue
  [#1783](https://github.com/NASA-AMMOS/3DTilesRendererJS/issues/1783). Live preview on
  [3dtiles-samples](https://jo-chemla.github.io/3dtiles-samples/3dtrjs-pr1792/three/potree.html?dataset=lion%203d%20tiles%20implicit);
  vendored in the Potree lab meanwhile. Also a note on
  [#912](https://github.com/NASA-AMMOS/3DTilesRendererJS/issues/912#issuecomment-6901134824): Potree colours could be
  stored as integers, not Float32 (half the memory).
- **Cesium for Unreal [#1914](https://github.com/CesiumGS/cesium-unreal/issues/1914)**: the same per-point adaptive size
  for additively refined point clouds, with the Lion octree rendered three ways.
- **cesium-native [#1486](https://github.com/CesiumGS/cesium-native/issues/1486)**: geometry clipping by box or polygon
  (a clipping `GltfModifier`).
- **Electrobun**: the root cause of the 2.0.6 updater hang added to
  [#605](https://github.com/blackboardsh/electrobun/issues/605#issuecomment-6875378103), and
  [#600](https://github.com/blackboardsh/electrobun/issues/600), an unattended install mode for winget.
- **glTF-Transform [glTF-Transform#1877](https://github.com/donmccurdy/glTF-Transform/pull/1877)** (open): the writer speed-up we patch in (`patches/`), every unpadded vertex attribute
  copied whole instead of component by component.

### Added — 2026-11-15 (Potree lab: adaptive point size on 3D Tiles)
- **The Potree lab sizes `/stream` and 3D Tiles point clouds per point**, like Potree: a new *point size* select
  (`sizing=adaptive|tile|fixed`, replacing the `geSize` toggle, still read) adds *adaptive*, where each point takes
  the size of the deepest loaded tile at its position, for implicit `ADD` octrees. It runs on a copy of
  3DTilesRendererJS#1792's files in `src/potree-lab/vendor` until that PR is released; the main viewer is unchanged.
- **Fixed: the Potree lab's per-tile and fixed sizes were 2 px dots** since the 0.5.4 upgrade: GLTFLoader marks glTF
  points as not attenuated (the spec's 1 px), which 3DTilesRendererJS honours since 0.5.4, so a size in metres was
  read as pixels and clamped. The lab now turns attenuation on with the size.
- **Docs: the glTF layers, drawn** (attribute, accessor, element, component, typed array, buffer view, buffer, the
  two layouts and padding) on a new [glTF-Transform](/docs/guide/gltf-transform) page, moved out of *Supported
  formats* with the writer patch, plus where glTF-Transform is used, why glTF aligns to 4 bytes and which of our
  attributes the patch speeds up.

### Fixed — 2026-11-14 (a Nexus mesh drawn while it loads)
- **A Nexus mesh drew nothing until its deepest level had loaded** in 3DTilesRendererJS (the dragon after its 85
  nodes, the gargoyle after 187): each level hung under a contentless level tile, and 3DTilesRendererJS counts a
  contentless child as ready even when it is refined further, so the root stopped standing in for the level still
  loading. The first node of each level now carries the next level (`dag=levels`); no tile is contentless but the
  empty leaves, and the root node stays on screen until the finer level is in.
- **Bing 3D took about a minute to draw a view** (Roma at 2 000 m, ~300 Draco + KTX2 tiles), which read as "needs a
  reload": the downloads were done in 10 s and the decoding took 50 more, five tiles at a time through
  3d-tiles-renderer's shared parse queue, four Draco and four KTX2 workers. A mesh dataset now parses 16 at a time
  with half the cores as decoder workers (4 to 8): 35 s for the whole view, the first 32 tiles at 11 s (locally,
  from the Google pill to the Bing pill).

### Features — 2026-11-14 (real buildings for Material *Features*)
- **Two building datasets on the 3D Tiles pill**: swisstopo's swissTLM3D (every building of Switzerland, 3D Tiles 1.0
  b3dm with a batch table of 17 attributes per building) and Delaware (3D Tiles 1.1, `EXT_mesh_features` and
  `EXT_structural_metadata`, until now only in the Tools datasets). Material *Features* also reads a b3dm's batch id
  (`_BATCHID`), so each Swiss building gets its own colour. The Swiss tiles hold glTF 1.0, which three.js cannot
  read, so the pill goes through the tile server's upgrade route (b3dm to glTF 2.0).

### Fixed — 2026-11-14 (the upgrade route on the public server)
- **`/3dtiles-tools/…?tool=upgrade` (and `implicit-to-explicit`, `upgrade-real`) failed on every nested tile on the
  public server**: the tile paths were written with `%2F`, which its proxy refuses with a bare 400 (the Lille pyramid
  and any tileset with content in sub-folders). They now use the same path keys as the other routes (a slash as `~`).
- **Nothing under a nested tileset loaded through `tool=upgrade`**, locally too: the nested tileset.json is served
  under `/3dtiles-tools/tile/`, and its rewritten content kept the `tile/` prefix, so a client asked for
  `tile/tile/…` (403). Seen on swisstopo, whose root points to 48 nested tilesets.

### Removed — 2026-11-14
- The eight CesiumGS metadata sample pills of 2026-11-13 (synthetic test tilesets, not data); Material *Features*
  stays.

### Fixed — 2026-11-13 (what the viewer showed for local scenes, splats, Google 3D and the fly camera)
- **A Nexus scene smaller than a metre showed nothing** (the Stanford dragon, 0.12 m; the Unio shell): GlobeControls
  floors the camera's near plane at 1 m and the viewer held the controls 1 m from the pivot, so a scene framed
  0.37 m from the camera was entirely inside the near plane. Close to the content the near plane now follows the
  distance (a wrapped `adjustCamera`), and the controls' closest approach follows the framed size (`minDistance`,
  a twentieth of the radius, 5 mm at least; the clearance sphere around the camera, `cameraRadius`, a quarter of
  it). Two more things then still hid it: the ground snap lifted the scene 26 m onto the terrain after the camera
  had been framed 0.37 m from it, so the camera looked at the ground (a snap that moves the scene by more than its
  own size within 20 s of the framing frames it again), and the controls' terrain-height rule lifted the camera 2.6 m
  when a coarse terrain tile stood above it for a moment (`adjustHeight` is off for a scene under 20 m across). The
  dragon is on screen 13 s after the click, its 85 nodes loaded.
- **A local scene smaller than the terrain's height was buried and never loaded** (the CesiumGS metadata samples, a
  metre wide, under the 16 m of San Francisco's terrain): the camera was pushed above the terrain, the scene left the
  view, so it never loaded and the snap had nothing to measure. The ground sampler now reads plain `.gltf` content
  (data-URI and external buffers) and 1.1 `contents` tiles, so the snap measures them before anything is drawn, and
  when it cannot, a local scene anchored at height 0 is put on the terrain at its anchor until it can be.
- **A Nexus mesh took 26 to 51 s to appear in 3DTilesRendererJS** (the bust, the gargoyle on the public server) where
  CesiumJS showed it at once: the single root node's content is now on the root tile itself (not under a contentless
  level tile), so the coarsest mesh is drawn from the first request and kept while the level the view needs loads;
  and the data renderer no longer loads every sibling of a used tile (`loadSiblings`, 3DTilesRendererJS's default),
  which on a levels tree meant every node of every level (the gargoyle: all 187 nodes, 51 s) and on a city what is
  behind the camera. CesiumJS loads what the view needs; so does the viewer now. The ancestors still load, to stand
  in while the children do.
- **The textured Unio shell (Nexus) never completed a level in 3DTilesRendererJS**: its cache refuses a tile past
  0.4 GB of decoded content, and the shell's nodes decode to about 30 MB each (every node carries the JPEGs its
  patches name, at their GPU size), so the 14th node was refused and nothing was drawn. The data renderer's cache is
  1 GB now, trimmed from 0.6 GB.
- **The Hong Kong PlanD tile +005_+000 is empty on PlanD's server** (a 403-byte zip holding a 62-byte `.osgb`), so its
  404 in the console is the dataset's; the index's other tiles load.
- **Every OSGB and 3MX tile failed on production only**: their tile keys are file paths, written with `%2F` for the
  slash, and the reverse proxy in front of `3dtiled.iconem.com` answers a header-less 400 to any path holding one
  (the browser showed it as a CORS error). `packages/tile-server/path-key.js` writes a slash in a key as `~` (a
  literal `~` as `%7E`): `/stream/tile/Data~Tile_%2B000_%2B001~….osgb__0.glb`, `/stream/osgb/node/…`,
  `/stream/threemx/node/…`; `scripts/osgb-stats.mjs` reads the same keys.
- **Globe controls kept a stale frame after moving between tilesets**: the R3F `GlobeControls` takes its ellipsoid
  frame from the TilesRenderer it sits in, the data tileset's group, which frameToTileset moves and rotates for a
  local scene; the controls then orbited an Earth centred at the anchor. The frame is now the world (`ellipsoid` and
  `ellipsoidFrame` props), whatever is loaded.
- Fly: **Q and E move down and up along the vertical** (A and E on an AZERTY keyboard, by key position), instead of
  the roll the level view undid anyway; W A S D and R F unchanged.
- **The side panel's settings are in the address bar**: `controls=`, `imagery=`, `terrain=`, `debug=` and `zauto=`
  (`apps/viewer/src/lib/urlSettings.ts`): a link opens with the same controls, imagery, terrain, debug view and
  ground snap, and every change in the panel is written back; a value equal to the default is left out.
- **A local scene's ground snap measured it 6 400 km off.** The ground sampler (`packages/core/dataset-ground.js`)
  read a tileset's coarse positions as Earth-centred metres; for a scene with no georeference (a Nexus statue, an
  LCC2 showroom, a streamed SOG) those are the scene's own metres, so the snap put the gargoyle 6 402 km up, out of
  sight. The viewer now hands the sampler the frame it anchors such a scene with (`frame`, the Local Frame's ENU basis,
  no Z offset) and the samples come out where the scene is: the gargoyle snaps by −13.7 m onto a flat terrain, the
  Lublin SOG by +32.6 m. Seen headless on the Nexus gargoyle.
- **The sampler reads splat tiles.** A `KHR_gaussian_splatting_compression_spz_2` tile keeps its positions in the
  gzip-compressed SPZ blob, not in an accessor, so every splat scene was "unreadable" and the snap fell back to picking
  the rendered surface, which a splat renderer does not raycast. The blob is inflated (`DecompressionStream`, browser
  and Node) and its 24-bit fixed-point positions sampled, so **Auto Z works on SOG, LCC, LCC2 and RAD scenes** like on
  meshes and point clouds.
- **Auto Z no longer reactivates after the user turned it off.** The 12 November change turned the snap on at every
  fresh local load, whatever the user had set. Now a fresh load sets it only while the user has not touched the toggle
  (on for a local scene, off again for a georeferenced one, `zOffsetAutoByUser` in the store); once they have, their
  choice holds across loads.
- **Google Photorealistic 3D Tiles as the data ("Google 3D" pill) loaded its root and nothing else**: Google names
  the children by root-relative paths with a session, and each needs the key appended, which only
  `GoogleCloudAuthPlugin` does; the data renderer now registers it for a `tile.googleapis.com` URL (the terrain path
  already had it). Headless: 45 tiles loaded, 0 failed, where it was 0 loaded and 37 failed. The key itself has no
  HTTP-referrer restriction (every Referer tested answers 200), nor has the terrain-viewer's.
- **Fly look turns with the mouse's movement**, not its position: three's `FlyControls` maps the cursor's offset from
  the viewport centre to a rotation rate, so the view kept turning while the cursor was off centre and a drag's end
  position set the heading. Its pointer handlers are replaced by mouse-look (yaw about the local vertical, pitch about
  the camera's right axis, one pixel of drag for one pixel of view, short of the poles); W A S D, R F and the arrows
  still go through `FlyControls.update()`.
- Streamed-SOG presets: Jastrzębia Góra and Dittrichova hrobka are Y-down (`&up=-y`, seen upside down with `y`;
  Dittrichova from its data: ground on the +Y side, 3.9° of slope). Lublin stays `y`, Itaka `-y`.

### Changed — 2026-11-13 (a large streamed SOG opens on a preview; the mesh-tiler survey; the recipe in the page)
- **Material "Features"** (3DTRjs): one colour per feature from the `EXT_mesh_features` ids a tile carries (a
  feature-ID attribute as vertex colours, one hashed hue per id; a feature-ID texture as the map; an implicit id per
  vertex), one colour per tile mesh where there are none.
- **Every side-panel setting is in the address bar** (`lib/urlSettings.ts`): after controls, imagery, terrain, debug
  and the ground snap, now the clearance, globe, collision, terrain-behind, FOV, orthographic, SSE, show-asset,
  material and x-ray opacity, point colour mode and colour, point size, shape, adaptive size, EDL and its strength,
  shadeless and brightness, as `clearance= globe= collision= tbehind= fov= ortho= sse= asset= material= xray= pcolor=
  color= psize= pshape= adaptive= edl= edls= shadeless= brightness=`; a value equal to the default is left out.
- **The root of a collapsed streamed SOG is a preview when the coarsest level alone is over the splat budget**
  (Jastrzębia Góra, 106 M: 838 k splats, 14 tiles and 26 MB before a first view; Lublin's 13 levels fit). The root
  carries every stride-th splat of the level (`tile/m_<level>s<stride>.glb`, the stride the smallest that fits the
  budget), enlarged by √stride so they still cover the surface, its geometric error grown the same, and the level's
  tiles replace it (`thinSplats` in `lodMeta.js`, offline and live alike). The runs are in Morton order, so the stride
  is a spatially uniform subsample.
- New docs page **Tiling massive meshes into 3D Tiles** (`references/mesh-generic/mesh-tilers`): the four hard parts
  (out-of-core input, partition, parent simplification, textures: cropping vs rebaking), one comparison table per
  step for rusty-tiles, Nexus nxsbuild, mago-3d-tiler, Obj2Tiles, py3dtiles, fanvanzh/3dtiles and VTK, a section per
  tool, 3d-tiles-tools' `mergeJson` / `merge` / `combine`, the glTF-Transform-inside-3d-tiles-tools pattern, the
  commercial tilers, and public massive textured meshes with verified links.
- The streamed-SOG page carries `scripts/make-streamed-sog.ps1` in full.
- Docs regrouped under a new sidebar group **Tiling (producing tilesets)** (`references/tiling`): the mesh-tiler survey
  moved there as `tiling/meshes` (out of `mesh-generic`), the chained 50 % recipe and its script moved out of the
  streamed-SOG page into `tiling/streamed-sog-recipe` (a pointer stays under the old heading), and two new pages,
  `tiling/pointclouds` (PotreeConverter, Entwine, PDAL `writers.copc` and untwine, pdal_wrench, py3dtiles, gotiler,
  3d-tiles-tools, Cesium ion, CloudCompare's global shift, with a comparison table) and `tiling/splats`
  (splat-transform, SuperSplat, Spark `build-lod`, XGRIDS LCC Studio, the `3dgs-ply-3dtiles-converter` npm package,
  GaussForge, Cesium ion and this repository's converters, with a comparison table).

### Changed — 2026-11-12 (a VPC's overview carries the far view; a country no longer opens every tile within 190 km)
- **The overview a VPC names is placed in the mosaic**, as a leaf as large as the set, beside the groups under
  an `ADD` root: its own COPC octree is the view from afar, and the files add theirs as the camera comes in.
  With it, **a file leaf's geometric error is the overview's point spacing** (its points over the set's
  footprint, from a 375-byte header read; the number a COPC node of that spacing declares) instead of the
  file's size. Seen in the viewer over Paris on the France grid: at 19.5 km the overview alone draws (40
  nodes, no file open); at 9.4 km 180 files are open under it (it was every tile in view at any height,
  each reading its COPC root). `&overview=0` leaves it out, `&leafError=<m>` sets the
  error by hand (also for sets without an overview: Canada, Switzerland, USGS Fairbanks have none). A nested
  child is told `&overview=0&leafError=<m>`, so the overview is placed once. `asset.extras.vpc` reports
  `overview: { url, points, spacing, areaKm2, placed }`, `leafError`, `areaKm2`, or `overviewError`.
- `scripts/vpc-split.mjs` writes the items' overview on the root as a `links` entry of `rel: "overview"` (an
  ItemCollection has no assets), and the parser reads one; the France split root on `sample-assets-v1`
  (`france-lidarhd.vpc.gz`) was re-uploaded with it. The VPC docs page says what was weighed (the overview as
  the root's content, one GLB of it, a GLB per group) and why a leaf beside the groups won.
- Checked after the 12 November history rewrite of `main`: the ten rewritten commits (the 13 between
  `255c227` and `4fd8616` kept their hashes) have the same author, dates, message, trees and diffs outside the
  eight purged sample paths, and no purged path exists anywhere in the new history; the Iconem fork is synced
  to `66211bd`. The pre-rewrite tip is kept here as the local branch `backup/main-before-purge-fe7f705`.

### Added — 2026-11-12 (grid VPC: a national campaign as its grid, all of France in 9.5 KB)
- **A grid VPC** (`packages/tile-server/vpc-grid.js`, `"type": "3dtiled:GridVPC"`, `.gridvpc.json[.gz]`, detected as
  `vpc`): the grid (CRS, cell size, the corner a name gives), a URL template with `{x}`, `{y}` and a variant `{v}`,
  and `rows`, one character per square saying whether it exists and under which variant; optionally each present
  square's heights and point count, and `extra` for files whose name is not of the grid. The server expands it in
  memory into the entries a STAC VPC gives and builds the same mosaic (`asset.extras.vpc.boundsFrom: { grid }`).
  **All of IGN's LiDAR HD (337 206 tiles) is 9.5 KB** with the availability alone, 1.5 MB with every tile's
  heights and count, against 30 MB of split STAC VPC in 564 files. Root 23 KB with 34 external subtrees, a subtree
  0.15 s; the first root of a server takes about 30 s (337 206 boxes projected and keyed), 0.1 s after.
- **`scripts/vpc-to-grid.mjs <in.vpc[.gz]> --grid ign-lidarhd|swisstopo --url <template> -o x.gridvpc.json.gz
  [--no-stats]`** writes one from a flat or split VPC, placing each item from its name. The grids
  (`GRIDS`) moved from `copc-to-vpc.mjs` to `vpc-grid.js`, which the script imports.
- **Corrected**: the VPC page said a grid template over IGN "404s on a quarter of its cells" and concluded the
  grid could not describe the set. The observation stands (flai names a square `_PTS_C_` or `_PTS_O_`, 258 474 and
  78 716, never both), the conclusion did not: one character per square says which, and a missing square is
  simply not listed. The page now says so.
- Library: `france-lidarhd` is now the grid VPC with heights and counts; `france-lidarhd-grid` the 9.5 KB
  availability-only one; `france-lidarhd-stac` the split STAC VPC.
- **A LOD level's geometric error is 1/√2 of the previous one's**, collapsed and 1:1 alike (`LEVEL_RATIO` in
  `lodMeta.js`, was 1/2): a streamed SOG's levels are 50 % decimations, a √2 spacing step on surfaces. Over ten
  levels the finest level was declared 512 × finer than the coarsest where it is 32 × finer, so clients refined the
  fine levels later than their error asked; the tree's depth steps keep halving.
- **`&up=z|y|-y` on a streamed SOG, `--up` offline**: the native axis that is up. A client ends up in the
  scene's native frame (the root transform undoes its Y-up→Z-up turn), which stands a Z-up scene upright and
  laid Shramko's Y-up Lublin on its side; the Lublin and Jastrzębia Góra presets carry `&up=y`, Itaka Stadium
  `&up=-y` (a viewer asset's `query`). `lodMeta.js`'s `upTransform`.
- **A `+` in a request query is a plus** (`literalPlus`, applied to `req.url` before any route): `Tile_+005_+006_OSGB.zip`
  reached PlanD as `Tile_ 005_ 006` and got a 403, so the `hk-pland-tile` preset never loaded; the viewer
  encodes it as `%2B` as well.
- **The viewer snaps a local scene to the ground on load**: a tileset that needs the ENU anchor (LCC2, Nexus, a
  SOG) turns the ground snap on when no Z offset was set by hand, instead of landing at the frame's altitude
  inside or under the terrain.
- `scripts/make-streamed-sog.ps1`: the chained recipe end to end (level 0, the 50 % levels, the bundle, the 3D Tiles),
  restartable per level, with the leaf and file flags as parameters.
- The streamed-SOG reference page gains **Producing one: the chained 50 % recipe** (splat-transform 3.10+:
  `-H 0 -m` for level 0, `--decimate-adaptive 50%` of the previous level for each next one, the bundle from
  `-l`-tagged PLYs with the four chunking flags), and the note that a halved count is a √2 spacing step while
  `collapseLodTree` halves the geometric error per level.

### Changed — 2026-11-12 (the country VPC sets leave the repository for a GitHub release)
- The four split sets (France, Canada NB + PEI, Switzerland, USGS Fairbanks: 757 files, 44 MB) are assets of the
  release **`sample-assets-v1`** and are removed from `packages/tile-server/samples/`, which is back to 1.6 MB
  (Dublin, Luxembourg, the Paris block, the 9.5 KB France grid). The library's presets and the docs point at
  `https://github.com/jo-chemla/3dtiled-to-3dtiles/releases/download/sample-assets-v1/<name>.vpc.gz`; the public
  tile-server and a local one read them from there alike (checked: Canada's root in 0.6 s, a child mosaic of 553
  items in 1.1 s, a COPC leaf in 1.0 s). The files remain in the history of `main` up to this commit.
- **`scripts/vpc-split.mjs --flat`** writes the children beside the root as `<name>.<quadkey>.vpc.gz`, since a
  release has no folders. **Fixed** on the way: with intermediate levels, a child file named its own children
  `./<name>/<key>` although it sits inside `<name>/` itself; it now says `./<key>`, and its parent link names
  the file that lists it (no committed set had an intermediate level).
- `/aggregate`: a VPC's root request reuses the mosaic key the first one derived, for as long as the mosaic
  lives (it was reused for `&cell=` subtrees only): 10 s → 0.1 s on a repeated root of 337 206 items.
- Docs, VPC page: how the splitter's quadtree is built (2 048 items and 2 MB of JSON per file, the cut, the
  quadkeys, when an intermediate level appears), where the sets are kept, and what a client sees from the whole
  country down (nothing until a group refines; a 1 km tile opens within about 190 km at 16 px, computed from the
  errors the server writes, not observed in a browser).

### Changed — 2026-11-12 (streamed SOG: the tree collapsed per LOD level, offline and live)
- **`sog-to-3dtiles --splat-budget N`** (default 100 000; `0` keeps one tile per leaf run): the tiles of a LOD level
  are the shallowest nodes whose splats of that level fit the budget, each holding the runs of all its leaves; a
  tile of level L has as children the tiles of level L−1 under it. Made for Andrii Shramko's Lublin scan, whose
  1:1 tree drew nothing in cesium-native until 126 672 tiles had loaded.
- **The live route collapses the same way** (`collapseLodTree` in `sog-to-3dtiles/src/lodMeta.js`, shared):
  `&splatBudget=N`, `TILED_SOG_SPLAT_BUDGET`. A merged tile is `tile/m<path>_<level>.glb`, its node and its level,
  and the server collects the runs under it. Lublin live (259 M gaussians at level 0, 518 M over 13 levels):
  **7 169 tiles and a 2.3 MB `tileset.json`, was 117 689 tiles and 40.9 MB**; median 65 000 splats a tile, one or
  two chunk files each (32 at most); the root tile is the whole scene at the coarsest level, 1 MB in 7.6 s cold.
  `lodErrors` is honoured by the 1:1 mapping only.
- Library: **Lublin, Poland** (259 M, CC BY, the scene PlayCanvas showed at the Metaverse Standards Forum town
  hall) and **Itaka Stadium, Opole** (212 M, CC BY), both by Andrii Shramko on SuperSplat's CDN.
- Docs: `KHR_gaussian_splatting` is marked **ratified** (it said release candidate), with a table of the
  extensions built on it, every one still an open pull request on 2026-11-12: `_compression_spz_2` (#2531),
  `_compression_lgsc` (#2551), `_compression_EGSC` (#2605), `MPEG_gaussian_splatting_transport` (#2573),
  `_wide_gamut_color` (#2539).

### Researched — 2026-11-11 (what was looked into and not built, and why)
- **OSGB in the 100 M-vertex range and above**: the only public one found is Hong Kong's Planning Department model
  (2 150 zipped tiles, 467 GB, about 10 G vertices, 4.7 M a tile on average, 6.4 M in the Central tile), now in
  the library. Every other public OSGB sample is under 10 M vertices.
- **Metaverse Standards Forum, 3D Gaussian Splat Compression Town Hall (2026-11-03)**: Streamed SOG is the only
  tiled format with levels of detail that has large public scenes (the 259 M one above); SOG v3 shipped a week
  later and is read here; SPZ 4 is one blob per file, chunks and levels of detail are a version 5 roadmap item
  with nothing published; L-GSC (Qualcomm) and EGSC compress one primitive's payload and have no public
  JavaScript decoder; MPEG's two codecs (V-PCC and G-PCC based) are not public. Nothing to build yet beyond SOG v3.
- **Range-request coalescing** (the idea in deck.gl-raster 0.10): built for Potree 2.0, LCC, LCC2 and Nexus, see
  the entry of 2026-11-11. Fewer requests (422 → 29 on a Potree hierarchy drain), the same wall time.
- **Open USD scenes as tiling candidates**: Kitchen Set, ALab, Intel Sponza, the da Vinci Workshop and the
  usd-wg assets are too small to need tiles; only Disney's Moana Island (about 90 M polygons, 28 M instances,
  research licence) is, and it is not built.
- **I3S point clouds** were already supported (three library entries). **Open samples of other formats**: Hexagon
  HSPC, Metashape TLS, Nearmap and Vexcel publish no native sample and export 3D Tiles; Skyline 3DML has one
  (262 MB); 3DBAG publishes 3D Tiles 1.1 directly; Matterport has no open tiled sample.
- **IGN's own LiDAR HD index** (the WFS layer `IGNF_LIDAR-HD_TA:nuage-dalle`) answers 403 outside IGN's portal, so
  the France sets are built from flai's COPC mirror and its listing of 2026-11-10.

### Added — 2026-11-11 (VPC of VPCs: a country as a hierarchy of VPC files, and four more countries' worth)
- **`scripts/vpc-split.mjs <in.vpc[.gz]> -o <dir>/<name>.vpc.gz [--max-items 2048] [--max-bytes 2000000]`** cuts a
  VPC into a quadtree of child VPC files, each under the item count and the JSON size (Potree's hierarchy pages,
  for VPCs), and writes a root whose items stand for the children: `pc:type: "vpc"`, the child file as the data
  asset, `vpc:items`, the sum of `pc:count`, and the union of the items' `bbox` / `geometry` / `proj:bbox` (the
  native box when they share one CRS); the same children as `links` of `rel: child`, each child linking back to
  its parent. The root lists the leaves directly when it fits the limits itself; intermediate levels only when
  not. Quadkeys 0 SW, 1 SE, 2 NW, 3 NE from the root's extent. All of France: 337 206 items → a 60 KB root
  over 563 files of 9–1 200 items (each with its WKT), 48 s.
- **Nested VPCs are served**: an item whose asset is a `.vpc` / `.vpc.gz` (or says `pc:type: "vpc"`), and a
  root-level child link, become `format: vpc` entries of the mosaic whose leaf content is this server's own
  mosaic of that child (`/stream/tileset.json?format=vpc&url=<child>`), placed from the item's `proj:bbox`
  like any other: the root mosaic is built from the root file alone and a child is read only when a client
  refines into it, where it is cut every four group levels past 1 024 items as any VPC. A child named only by a
  link is placed by reading its mosaic root. `asset.extras.vpc.nested` counts them; `index.json` lists them as
  `vpc` rows. The tile-server also serves its committed samples read-only at `/samples/<name>`, so a split set
  opens locally as `/aggregate/tileset.json?vpc=http://localhost:<port>/samples/<name>.vpc.gz` with the
  children resolved relative to it. Walked end to end on each set below: root (10–293 KB, 0.2–0.7 s) → child
  mosaic (19–317 KB, 0.2–0.3 s, cut when over 1 024 items) → subtree (27–29 ms) → COPC root (0.8–1.4 s from S3) →
  first tile (0.7–1.2 MB, 0.9–1.8 s).
- **Four more sets in the library, split**: **all of IGN's LiDAR HD** (`france-lidarhd.vpc.gz`, the 337 206
  `.copc.laz` tiles flai mirrors, every header read in about 70 minutes over three runs, 10 071 G points, Lambert-93 WKT per item,
  563 children, 30 MB gzipped in all under a 60 KB root), **swissSURFACE3D** (`switzerland-swisssurface3d.vpc.gz`:
  the 15 643 of swisstopo's 58 987 STAC items served as COPC on 2026-11-10, 514.8 G points, LV95 WKT, 27
  children), **CanElevation New Brunswick + Prince Edward Island** (`canada-canelevation-nb-pei.vpc.gz`: every
  COPC under `NB/` and `PEI/` of NRCan's bucket, 90 764 of its 751 929 tiles, 39 projects, 1 733 G points,
  NAD83(CSRS) UTM 19N / 20N WKT, 147 children, 9.9 MB gzipped in all) and a **USGS 3DEP project through NOAA's
  Digital Coast** (`usgs-3dep-fairbanks-2017.vpc.gz`: Fairbanks North Star Borough 2017 QL1 + QL2, dataset
  8663, 7 471 tiles, 63.0 G points, 15 children). USGS's own 3DEP is EPT (public) or COPC behind signed URLs,
  so NOAA's plain-COPC copies are what a static VPC can point at. Every header of the four was read.
- **`scripts/copc-to-vpc.mjs` for a country**: `--cache headers.ndjson` keeps every header read as it lands and
  resumes a killed run (France's and New Brunswick's each took several runs); the FeatureCollection is streamed
  out feature by feature, and `vpc-split` scans one in the same way, since all of France (557 MB of JSON) is more
  than one V8 string holds; `--listing keys.tsv` keeps the
  bucket listing (`--prefix` may repeat); `--concurrency N`; `--estimate <grid>` writes a country in two
  minutes from the listing alone, the footprint from the tile name (grids: `ign-lidarhd`, `swisstopo`) and
  `pc:count` from the file size through a bytes-per-point ratio fitted on `--calibrate N` real headers (IGN:
  5.609 B/point over 3 000 files, a count within 10.4 % at the median, 28 % at p90), heights from the nearest
  calibrated tiles, the items marked `3dtiled:estimated`; `--grid <grid> --extent … --url <template>` writes
  every cell of an extent with nothing read, a cell with no file 404ing at the leaf. Found on the way: IGN's
  tile names end in `_PTS_C_` (258 474) or `_PTS_O_` (78 716) and the grid does not say which, so a URL
  template over France misses a quarter of the tiles; the listing is what tells.
- 7 tests: the split (the union item; under the limits nothing is split; a 4 900-tile grid into leaves each item
  reaches once, the root's items and links naming every file; the byte limit and intermediate levels; items
  without a box kept) and the serving (a root of child items and links parsed to nested entries with bounds;
  a split set served through `/stream` from the root file alone, the leaf its child's mosaic, the child read
  once, `index.json` listing `vpc` rows).

### Changed — 2026-11-11 (SOG v3: splat-transform 3.11, opacity above 1, mixed-version streamed SOG)
- **SOG v3 is read**, live and offline, next to v2: `@playcanvas/splat-transform` ^3.11.1 (was 3.10.3) in
  `sog-to-3dtiles` and `tile-server`. Version 3 ([#370](https://github.com/playcanvas/splat-transform/pull/370),
  the default of splat-transform's CLI from 3.11 and what SuperSplat will publish) drops `quats.webp` for a 24-bit
  exponential-map rotation in the alpha channels of `means_l`/`means_u`/`scales`, stores opacity as `(b / 204)²` up
  to 1.5625 (`meta.opacity.max` when some exceed 1), labels its SH palette on 24 bits and allows a 4th SH band. None
  of that reaches our reader: `readSog` gives the same columns and row order for both. A streamed SOG's
  `lod-meta.json` stays version 1 and its chunks may mix v2 and v3; both routes take them chunk by chunk.
- **Opacity above 1 is clamped to 1 in the tile.** The DataTable's `opacity` logit saturates (`+Infinity` for 1,
  16.64 above it) and the true value comes as `opacity_linear`; `sogChunk.js`'s `extractRange` takes that column when
  it is there and clamps, since SPZ v2 holds one alpha byte of [0, 1] and this repo's viewers draw no opaque core.
  So a v3 chunk gives the tile its v2 encoding would (v2 clamps on write). The tile worker hands the column over
  too, and the GeoSplats and worker paths of `splat-tile.js` now go through the same `extractRange`.
- **`lodErrors`**: when a `lod-meta.json` says so, a leaf's `errors` (one per LOD level, relative magnitudes) set
  the geometric errors of its LOD chain: the coarsest level keeps its depth's error, each finer one its share, the
  finest refining to 0 (`sog-to-3dtiles/src/lodMeta.js`, shared by the converter and `sog-live.js`). Halving stays
  for a leaf without usable errors.
- Fixtures (`packages/sog-to-3dtiles/test/fixtures`, 829 KB, from `scripts/make-fixtures.mjs` and the seeded scene
  of `test/scene.mjs`, 3 000 splats with one SH band): the scene as SOG v2 and v3, and as a streamed SOG of three
  LOD levels in each version, whose decimated level holds opacity above 1 (`opacity.max` 1.05). 5 tests
  (`pnpm --filter sog-to-3dtiles test`): v2 and v3 decode alike (positions within 1e-4, colours within a codebook
  step, alphas within 0.01, rotations within 2.5°) and are the scene; the over-unity chunk clamps and its SPZ
  positions equal the v2 chunk's; a scene mixing v2 and v3 chunks converts offline and serves live; `lodErrors`.
- Checked end to end on the Skatepark preset through `/stream/tileset.json?format=sog`: the tileset (2 054 tiles,
  516 leaves) in 0.7 s, a 125-splat leaf GLB in 12.7 s with its chunk decoded cold, SPZ v2 payload and GLB chunk
  lengths as expected. The tile-server and core suites stay at 194 passing (one lcc2 expectation updated: a SOG
  written by 3.11 has no `quats.webp`); the viewer type-checks.

### Changed — 2026-11-11 (range reads of Potree 2.0, LCC, LCC2 and Nexus coalesced, one getter per source URL)
- **The Potree 2.0, LCC, LCC2 and Nexus live adapters read through the coalescing range getter** that COPC has used
  since 2026-10-29 (`packages/tile-server/range-getter.js`): reads of one file issued in the same tick are sorted by
  offset and merged when less than 64 KB apart, 8 MB at most a request, each caller given its own bytes. The getter
  is now **one per source URL, shared across tile requests** (`sharedRangeGetter`, an LRU of 256 URLs; `readRange`
  is the adapters' call), so a viewer's burst of sibling tiles, which these formats lay out back-to-back (Potree's
  `octree.bin` and `hierarchy.bin`, Nexus nodes and textures, LCC's `data.bin`, the planes of a bundled SOG chunk),
  is a few merged requests. Error semantics are unchanged: a merged request that fails rejects each of its reads with
  the host's error (`status`, `transient`), the per-host cap and retries of `core/source-fetch.js` apply to the
  merged request. A Nexus texture kept in the cache is copied out of the merged read so the cache does not pin it.
- `TILED_RANGE_COALESCE_MS=<ms>` (or `windowMs`) widens the batching window from one tick (`setImmediate`, the
  default, COPC's behaviour unchanged) to that many milliseconds, so that tile requests a few milliseconds apart
  merge too, at the cost of that latency on every read. `RANGE_DEBUG=1` logs each flush (reads → requests, bytes
  asked → fetched) and `rangeStats` counts them.
- Measured through the server (one client, a tileset and every tile of its first levels with 16 in flight, the public
  hosts; the table and the method in the architecture guide): the Potree lion's hierarchy drain goes from 422
  requests to 29 for the same 47 KB; 40 lion tiles from 40 requests to 26 (18 with a 20 ms window); 23 gargoyle
  nodes with their textures from 23 to 12 (3 with 20 ms), 91 from 91 to 74 (22); LCC2 Tunis stays at 6 requests
  for 30 tiles (a chunk is already a tail read plus one span per run of kept planes). Bytes read are the same
  (+1.3 % read through gaps on 155 lion tiles with a window) and wall time does not move against these hosts, so
  the default window stays at 0.
- Tests: `range-getter.test.js` (4): merging across gaps up to `gap` and the `maxBytes` cap, each read its own bytes
  and an invalid range refused; a failed merged request rejecting each read with the host's error; the shared
  per-URL getter, its keys and counters; the batching window against the one-tick default. The Nexus stream test
  now expects a node and its two textures as one merged read.

### Added — 2026-11-11 (OSGB at city scale: Hong Kong's 2 150 zipped tiles, read in place)
- **A city-scale OSGB dataset in the library**: the Hong Kong Planning Department's 3D Photo-realistic Model
  (data.gov.hk, free commercial and non-commercial reuse), Kowloon and Hong Kong Island in 2 150 tiles of 250 m,
  each one zip on `pdmap.pland.gov.hk`, **467.2 GB in all** (a `HEAD` of every zip; 0 to 1 394 MB each) and, from
  three tiles measured, of the order of 10 G vertices in some 700 000 files. Two families: 822 ContextCapture tiles
  over Kowloon (version 91, 12 levels, 101 GB) and 1 328 OSG-converted tiles over the island (version 97, an exact
  quadtree of 1 024 leaves, 366 GB), the family of the tile 21-25 already in the library. Two pills: the whole set by
  its `GridIdx_OSGB.csv` index, and one Mong Kok tile. The answer to "nothing in the 100 M range?": the only
  city-scale OSGB found in the open; every other open city mesh (LandsD's own, Helsinki, Melbourne, Estonia, Taiwan)
  is OBJ, 3D Tiles or I3S, and the big OSGB "shares" on CSDN are Google Earth re-exports on Baidu pan.
- **Datasets in zip archives are served without unpacking** (`url=…/tile.zip`): `core/zip.js` reads an archive
  member by member, over range requests or from disk, from its central directory (zip64 included); each `.osgb` is
  one range read, inflated in memory. `core/source-fetch.js` falls back to Node's lenient HTTP parser for a host
  whose answers `fetch` refuses (pdmap folds a long header over two lines), from the first refusal on.
- **A CSV index of zips is a collection**: one tileset whose children are the zips, each an external tileset placed
  by its extent (WGS84 columns, or projected ones with `&srs=` on the URL) and opened when the camera comes within
  twice the tile's width. `?srs=EPSG:2326&origin=x,y,z` on a dataset URL stand in for a missing `metadata.xml`.
  `_OSGB.zip` and `GridIdx_OSGB.csv` names are detected as OSGB.
- Measured through the server: a zip's root tileset in 3.0 s, an L22 leaf in 14 s, root to L17 in 49 s; the
  collection of 2 150 in 35 s (694 KB, 9 levels of groups). `scripts/osgb-stats.mjs` crawls a zip (`--max-files`,
  `--max-depth` for a big one, the unread files counted per depth): `Tile_+005_+006` 873 354 vertices, 1 187 533
  triangles, 309 tiles, 96 leaves, 12 levels; `tile_16_11` 3 234 618 vertices, 1 365 tiles, 1 024 leaves; `tile_18_27` (Central) 6 414 429 vertices, 2 138 143 triangles, the densest of the three (442.6 MB of files in a 332 MB zip).
  The host gives about 650 KB/s a connection and drops requests under many: 156 s, 802 s (4 DNS failures, re-run
  from the cache in 25 s) and 922 s for the three.
- 6 tests: the lenient client on a server that folds its headers; zip members by range and from a file, deflated and
  stored; a zipped dataset served member by member; the placement hints and their yielding to a `metadata.xml`; a
  tile index as a collection (the Planning Department's UTF-16 columns), its hints passed to each tile; osgb-stats
  on a zip, whole and cut by `--max-files` / `--max-depth`.

### Added — 2026-11-11 (Nexus: 3DHOP's multiresolution meshes, live and offline)
- **Nexus (`.nxs` / `.nxz`, CNR-ISTI Visual Computing Lab, the format of 3DHOP) is read, live and offline.**
  `GET /stream/tileset.json?format=nexus&url=<….nxz>` (`packages/tile-server/nexus-live.js`) builds the tileset
  from two range reads (the 88-byte header, then the node / patch / texture tables) and serves one node per tile,
  its bytes and the JPEGs its patches name read by range and written as a GLB (positions, int16 normals made unit,
  RGBA colours, uvs with v flipped, one primitive per texture); `3dtiled <file.nxs|nxz> <outDir>` converts the same
  way offline (`packages/nexus-to-3dtiles/`, `--dag`, `--ge-scale`, `--workers`). The reader is written from the
  layout alone; the compressed nodes of an `.nxz` are decoded by the MIT JavaScript decoders of Corto and of Nexus's
  own loader (meco), vendored unchanged with their licences, so nothing GPL is linked. Detected from the extension
  (`core/detect.js`), in `openapi.json`, on the server banner, tile workers through `tile-tasks-mesh.js`.
- **A DAG becomes a tree two ways** (`nexus-tileset.js`). A Nexus file is a DAG: a finer node is named by the
  patches of several coarser nodes (171 of the gargoyle's 187, up to 10 parents), and the viewer draws it once. By
  default (`dag=levels`) the DAG is cut by level, each level being a complete mesh at one resolution: a chain of
  contentless level tiles, under each the level's nodes as content tiles sharing one sphere and one geometric
  error so that a client switches them together, each node culled by its own sphere as `content.boundingVolume`
  and vanishing through an empty child. `dag=paths` writes a shared node under each parent, one tile per
  root-to-node path with the same GLB (130 for the shell, 25 202 for the gargoyle, 76 million for the bust), with
  Nexus's per-node choice of level and its duplicated draws. `geometricError = 8 × node error` (`ge=`,
  `--ge-scale`): Nexus refines at 2 px of error, a 3D Tiles client at 16 px, the same metric.
- **Four public `.nxz` files found and read in full**, every host answering `Range`: 3DHOP's gargoyle (7.3 MB,
  187 nodes in 9 levels, 3 966 820 triangles, normals and colours), and from the `JulyTheMonth/NexusDataset`
  Hugging Face dataset the Smithsonian's Unio hainesianus shell (40 MB, 28 nodes, 541 840 triangles, 28 JPEGs,
  CC0), the Stanford dragon (3.5 MB, 85 nodes, 1 735 694 triangles) and the Smithsonian's George Washington bust
  (242 MB, 2 541 nodes in 13 levels, 52 116 066 triangles, 2 541 JPEGs, CC0). All four in the viewer's new Nexus
  pill. Measured: the gargoyle's tileset in 5.8 s and its tiles (150 to 580 KB) in 0.5 to 1.1 s from GitHub's raw
  host; a textured shell tile in 22 to 36 s, the Hugging Face CDN's speed that day (1 MB in 25 s by curl); the
  dragon converted offline in 0.7 s into 85 GLBs, 32 MB. The docs page `references/mesh-generic/nexus` replaces the
  "doc-referenced only" stub, with the layout, the mappings, the datasets and the limits (one level for the whole
  model by default, textures passed through, `DEEPZOOM` files refused, meco and plain `.nxs` seen on synthetic files
  only).
- 13 tests without the network (`packages/tile-server/nexus.test.js`): the reader over a synthetic `.nxs` written
  by `nexus-fixture.js` (a four-node DAG with a shared node and two textures) and over the head of the real
  gargoyle (`gargo-head.nxz`, 37 KB, node 0 decoded from Corto), the DAG statistics, truncated and foreign files,
  both mappings, the cap on paths and the fallback for a DAG that is not layered, a textured and an untextured node's GLB, the live
  route on a host that answers `Range`, on a local file, a missing file and a `DEEPZOOM` file, and the offline
  converter. Tile-server suite 187/187, viewer typecheck clean.

### Added — 2026-11-10 (OSGB datasets measured: scripts/osgb-stats.mjs)
- **`scripts/osgb-stats.mjs <metadata.xml | root.osgb URL | folder>`** crawls an OSGB dataset as a client does, from
  the top tiles the tile-server finds (`--server=`, default `http://localhost:3016`; a local folder or one root
  `.osgb` needs none) down every finer file a PagedLOD names, reads each file once with the reader, and prints one
  line and a JSON: files, bytes, LOD depth, tiles and leaf tiles, vertices and triangles in all and at the finest
  level, embedded textures by kind and bytes (an image shared by several meshes is counted once), versions,
  skipped and misread classes, missing and failed files. Downloads are kept under `sample-data/osgb/<host_path>/`
  as the dataset has them, so a dataset is fetched once and the cached folder is one the server can open.
- **The nine datasets of the OSGB reference page, measured**: 3 909 files reached of 3 918 (the 9 others are named
  by nothing), 720.7 MB, 14 686 866 vertices, 12 557 552 triangles, 6 500 tiles of which 2 694 leaves
  (8 867 455 vertices at the finest level), 5 799 embedded JPEGs (271 MB) and the 3 raw images of the npm samples.
  Nothing skipped or misread in any file. Depths 1 to 10; Hong Kong's 1 024 leaves are an exact quadtree in 6
  levels, the "Block" export holds up to four textures per file (111 MB of its 216). The docs table carries the
  new columns (depth, tiles and leaves, vertices and triangles, finest level, textures). First crawls took 2.5 to
  339 s each, 1 196 s in all at about 650 KB/s; from the cache 0.1 to 0.5 s.
- 3 tests on the synthetic OSGB fixture: a file's counts and a shared image counted once, a local folder, and a
  dataset on a host with the roots from the tile-server, cached once and re-read from the cache.

### Added — 2026-11-10 (every public LCC2 dataset, and the `.spz` / `.ply` chunks two of them use)
- **Seven more LCC2 scenes and four LCC v1 scenes found and tested**, all on one public Google Cloud Storage bucket,
  the sample data of Spark's radix viewer (World Labs), which answers Range. Two are XGRIDS' own, from the
  `Content.zip` of [3dgs-unreal-example](https://github.com/xgrids/3dgs-unreal-example) (byte for byte the same
  files): a street of 2.83 M splats in 6 LODs and 18 chunks (46 MB) and four statues of 1.51 M in 7 LODs (19 MB).
  The other five are radix's conversions of its LCC v1 samples (XGRIDS' showroom and Unreal scene, Mip-NeRF 360's
  bicycle, Sutro Tower) to `.spz`, `.ply` and `.sog` chunks, 119 to 250 MB, 3.4 to 11.9 M splats. The LCC v1 set
  holds the one georeferenced XGRIDS scene found (EPSG:4547 + offset → 112.916 E, 27.864 N); no LCC2 with a
  usable `epsg` exists in public (the street has `epsg: 1`, read as none). All 11 are in the library's LCC and
  LCC2 pills, remote stream-only; the LCC2 docs page tables them with sizes, terms, timings and what could not be
  had (XGRIDS' developer-site samples need a login, `lcc-viewer.xgrids.com` shares a token).
- **`.spz` and `.ply` chunks are read**, live and offline: the whitepaper's other two chunk types, which the radix
  conversions use. A chunk of either kind cannot be read in part the way a bundled SOG's planes can, so it is
  downloaded whole and decoded by `splat-transform`'s `readSpz` / `readPly` into the table the SOG path cuts tiles
  from. Checked on 50 nodes of the Unreal scene's PLY and 7 of Sutro's SPZ: the rows of a run land in their node's
  box wherever the node is interior. Measured: the showroom's root of 593 tiles in 1.5 s, a tile of a 20 MB SPZ
  chunk in 10–31 s on a 700 KB/s link, 2 KB tiles of 9 and 66 splats among them; a test builds the same scene as
  SOG, SPZ and PLY and expects the same tiles.
- **The content pack from disk**: the docs say how to serve `Content.zip`'s three scenes through a static host and
  convert one with the CLI. The street's coarse tile from disk is byte for byte the streamed one; the statues'
  finest tile is the same from disk, from the bucket and from the offline converter (11 tiles, 2.2 s).
- Found and noted, not usable: XGRIDS' sample page (Stanford, 60.7 M splats, login and testing-only terms),
  `lcc-pub` on CloudFront (LCC v1 only, already in the library), SuperSplat's "LCC Studio" scenes (streamed SOG).
  Radix's converted scenes keep splats outside their node boxes (up to 400 m in Sutro), which XGRIDS' own do not.

### Added — 2026-11-10 (whole-country VPCs: Luxembourg, IGN LiDAR HD, and a depth cut for the mosaic root)
- **Luxembourg 2019, complete**: `packages/tile-server/samples/luxembourg-2019.vpc.gz`, every one of the 10 906
  500 m COPC tiles of flai's mirror of the national LiDAR (CC0), 80.35 G points, each item with `proj:bbox`,
  `pc:count` and `proj:epsg` 2169. 11.58 MB of JSON, 1.00 MB gzipped, built in 206 s (10 906 header reads of 2 KB
  at 16 in flight). In the library under the VPC pill.
- **IGN LiDAR HD, Paris 100 km block**: `france-lidarhd-paris-100km.vpc.gz`, the 5 712 1 km tiles of Lambert-93
  block X 600–700 / Y 6800–6900 km (Paris and most of Île-de-France) among the 337 206 `.copc.laz` tiles flai
  mirrors of IGN's LiDAR HD (Licence Ouverte 2.0), 127.0 G points, each item with the files' Lambert-93 WKT.
  10.14 MB of JSON, 0.52 MB gzipped, 133 s. In the library. All of France was not built: 337 206 header reads
  are an hour on this link and the VPC some 220 MB; a VPC of all 337 206 written from the tile names alone
  (footprint from the name, no counts) served as the scale fixture below and is not committed.
- **IGN's index** is the WFS layer `IGNF_LIDAR-HD_TA:nuage-dalle` on `data.geopf.fr/private/wfs` (one feature per
  tile, `name` and download `url`), read by the download portal with the key `interface_catalogue`; from outside
  the portal it answers 403, and the public WFS lists only the metadata layer. Whether IGN's own files are COPC
  could not be checked; flai's mirror is, in every file read.
- **`.vpc.gz` is read**: the gzip magic is checked, whatever the name or Content-Type; `.vpc.gz` is detected as a
  VPC. `scripts/copc-to-vpc.mjs` reads 2 KB per file instead of 64 KB (header, `copc`, laszip and WKT VLRs; the
  64 KB reader takes over when the VLRs run past), and writes `-o x.vpc.gz` gzipped.
- **The mosaic root is cut into external tilesets** (`&cut=auto|<depth>|0`, `&cell=<key>`). The geodetic
  nesting of a country-sized 1 km grid is a path-compressed quadtree (at most four sub-groups per group, 6 830
  of 28 530 groups with exactly four at 337 206 items; leaf cells of 3 × 5 tiles, median 15; group regions
  1.10× the union of their children on average), but the root held the whole tree inline at 616 bytes per
  dataset: 6.2 MB at 10 000 items, 61.6 MB at 100 000, 207.6 MB at 337 206. Past `cut` group levels a group with
  8 datasets or more below becomes a childless tile whose content is this same URL with `&cell=<key>`, answered
  as that group cut again the same way. Default: no cut under 1 024 datasets (every existing set is served byte
  for byte as before), every 4 levels from there. Roots now: Luxembourg 105 KB (72 externals), Paris 94 KB,
  10 000 items 21 KB, 100 000 26 KB, 337 206 22 KB; one subtree hop to a leaf at 10 906, two at 100 000 and
  337 206; a subtree answers in 12–58 ms because it reuses the cache key the root request derived (it took
  3.5 s at 337 206 before that). Root to a leaf's first point tile on Luxembourg: 157 + 12 + 714 + 1 051 ms,
  four requests. `index.json` still lists every dataset.
- **`Math.max(...children)` overflowed the call stack** past about 125 000 children (the 337 206-tile build
  died on it): a loop now.
- Tests: the quadtree shape of a 48 × 48 km grid, the cut's contract (childless externals, the tree left
  whole, every dataset reached exactly once through root and subtrees, subtree root equal to its external
  tile), a gzipped VPC of 1 156 items served cut end to end through `/stream`.

### Added — 2026-11-09 (LCC2, XGRIDS' successor to LCC, streamed and converted)
- **`format=lcc2`** on `/stream`, detected from a `.lcc2` URL. An LCC2 scene is a JSON manifest holding a tree of
  nodes, each a box and a run of rows in a chunk file; the tree becomes the tileset node for tile, with no splat
  decoded. It is an adapter of its own, as LCC2 shares LCC's frame and none of its layout: georeferencing and the
  upright transform are LCC's, the chunk decode, chunk cache and tile encoding are streamed SOG's, a chunk being a
  bundled `.sog`.
- **Tunis** (XGRIDS PortalCam, hosted by PlayCanvas for its `streamed-lcc2` example) is in the library under a new
  LCC2 pill: 84 247 558 splats in 8 levels, 140 chunks, 1.40 GB. Its root tileset is 571 tiles and 202 KB, built in
  1.9 s, the time to download the 1.1 MB manifest. The splats of each depth add up to the manifest's `lodSplats`,
  level by level, and to its total.
- **A chunk's spherical-harmonics planes are not downloaded**, as the tiles do not carry them: the ZIP directory is
  read from the end of the chunk, then one span. Two requests for 44 to 77 % of a chunk, 73 % of Tunis. The first
  tile of a chunk took 5 to 11 s at the 1 MB/s the CDN gave; a tile of a chunk already decoded, 4 to 140 ms.
  `&centroids=1` and `TILED_WORKERS` work as for streamed SOG, with the same tile bytes with and without workers.
- **Offline too**: `3dtiled scene.lcc2 out` (or `--format lcc2`), inside `lcc-to-3dtiles` and on the shared tile
  loop through streamed SOG's chunk task. Run on the two coarsest levels of Tunis (30 tiles, 984 571 splats); its
  tiles are byte for byte the live ones. The whole 1.4 GB scene was not converted.
- Not read: `.spz` chunks (refused with a message, no sample to check against), the environment chunk, the
  collision meshes. No georeferenced LCC2 sample was found, so placement from `epsg` is LCC's code, unchecked here.
- Docs: a reference page on LCC2 as the sample has it, and where it differs from the whitepaper.

### Added — 2026-11-09 (VPC: a PDAL / QGIS virtual point cloud as one tileset)
- **`/stream/tileset.json?format=vpc&url=<….vpc>`** serves a virtual point cloud, the STAC ItemCollection PDAL
  and QGIS write to treat a folder of LAS/LAZ/COPC tiles as one dataset, as a single mosaic whose leaves are the
  COPC streams of its items. `.vpc` is detected from the extension. The same mosaic is
  `/aggregate/tileset.json?vpc=<url>`: a VPC is parsed into the set manifest `/aggregate` already serves, so
  nesting, selection, `index.json` and `&cache=` all apply.
- **The root is built from the `.vpc` alone.** Each leaf is placed from its item's `proj:bbox`, reprojected to
  ECEF from `proj:wkt2` / `proj:projjson` / `proj:epsg` (each item may have its own CRS), then the WGS 84
  `bbox`, then the `geometry`. Measured: 1 000 tiles of Luxembourg's 2019 LiDAR (7.0 G points, a 1.06 MB
  `.vpc`) give a 643 KB root in 161 ms, 138 groups 8 deep, and no COPC file opened; the 9 AHN5 tiles of
  HPC-DAT/copc-dataset (227 M points) a 6.5 KB root. Against the COPC streams' own roots: centres 0.00 m apart
  on AHN5, geometric errors equal to the metre (1732.19 against 1732.0).
- **Only COPC items are streamed.** A plain LAS/LAZ item is skipped, like EPT and local paths, and counted with
  its reason in `asset.extras.vpc`, in `X-VPC-Streamed` / `X-VPC-Skipped` / `X-VPC-Skipped-Reasons` and in
  the log; a VPC with no COPC item is a 422 that says so. An item named `.laz` may be a COPC: one 589-byte
  read tells (the first 16, then all of them only if one was; `&sniff=all|0`).
- **The `overview` asset is reported, not drawn**: `asset.extras.vpc.overviews` gives its COPC stream. A tile
  whose content is an external tileset may not have children, so it cannot be the root's content over the
  leaves; the docs page says what the workaround would cost.
- A COPC that declares no CRS takes the item's EPSG code (`&crs=`, read from `proj:epsg` or from inside the
  WKT). WKT2 `COMPOUNDCRS` and PROJJSON compound CRSs are read through their horizontal part, as `COMPD_CS` was.
- `scripts/copc-to-vpc.mjs` writes a VPC over online COPC files without PDAL (one 64 KB read per file: 35
  files in 4.3 s, 1 000 in 107 s); `scripts/vpc-to-manifest.mjs` turns a VPC into a set manifest with baked
  bounds. `packages/tile-server/samples/dublin-city-2015.vpc` is self-made with the first: 35 tiles of NYU's
  2015 Dublin scan from flai's mirror, 1.42 G points, with its overview.
- Viewer: a **VPC** format with AHN5 Amsterdam, QGIS's Sunshine Coast test set and the Dublin sample. Docs: a
  VPC page under references, and sections in the formats and meta-tilesets guides. Not done: offline
  conversion of a whole VPC (refused with a message), plain LAS/LAZ and EPT items, local paths.

### Added — 2026-11-09 (OSGB: OpenSceneGraph tiled meshes, streamed)
- **A new input format, OSGB**, what ContextCapture / iTwin Capture, DJI Terra and Smart3D write as an
  "OpenSceneGraph" tiled model: `GET /stream/tileset.json?format=osgb&url=<…/metadata.xml | folder | root .osgb>`,
  from an http(s) URL or a local folder. Each `.osgb` is one level of one tile and names the file that refines it,
  so the tree is served as 3MX's is, one lazy external-tileset fragment per file (`/stream/osgb/node/…`). Detected
  from a URL ending in `metadata.xml` or `.osgb`. Reference:
  [OSGB](apps/docs/content/docs/references/mesh-generic/osgb.mdx).
- **A reader of OpenSceneGraph's binary scene files in JavaScript** (`packages/osgb-to-3dtiles`, no OSG library, no
  native code), written from the layout of the format, which has no specification: file versions 80 (OSG 3.0) to
  161 (3.6), with or without block sizes, zlib bodies, arrays inline or as objects. Checked on **3 918 real files of
  8 datasets** (14.7 million vertices, versions 80, 91, 97 and 131) and 4 generic OSG models: every file reads in
  full.
- **Geometric error from the PagedLOD's pixel range**: `2 · radius · 16 / range`, which makes a 3D Tiles client at
  its default 16 px switch levels at the distance OpenSceneGraph does. Bounding volumes are OSG's own spheres. The
  error never grows from a tile to its children on any dataset (7 600 tiles checked), and every mesh is inside its
  tile's sphere.
- **Georeference from `metadata.xml`**: `ENU:lat,lon`, a projected `EPSG:n` with its origin, or `EPSG:4326` with a
  longitude/latitude origin (the form of the DJI Terra layout). core/geo.js now derives the CGCS2000 Gauss-Krüger
  zones (EPSG:4491 to 4554) most Chinese exports are in; a code it does not know is asked from epsg.io once.
  Dayanta lands on the Giant Wild Goose Pagoda in Xi'an (34.2196° N, 108.9590° E), the Hong Kong tile on Central.
- **Textures**: the JPEG embedded in every photogrammetry export passes through untouched (6 867 of them in the
  eight datasets). DDS files and raw S3TC blocks (DXT1, 3, 5) and raw RGB(A) are decoded and re-encoded in
  JavaScript; an untextured mesh keeps the grey of its OSG material.
- **Top tiles without a directory listing**: a local folder is listed, a GitHub raw URL through one tree API call,
  an HTML index is read, and otherwise the exporters' names are probed (`Data/Tile_+xxx_+yyy/…` outwards from the
  tiles found, `Block/Block.osgb`, `Data/Model/Model.osgb`). A finer file a copy lacks is answered with its
  parent's mesh, not a hole: Dayanta's public copy stops at level 17.
- **Measured**: a tile is built in 1.3 to 4.2 ms and a fragment in 0.7 to 1.9 ms from disk. Weinan (2 641 files,
  183 MB on GitHub) opens in 2.0 to 3.1 s, the read of its 30 root files, and its whole tree is 3 701 tiles, 199 MB
  of GLB and 4.4 million triangles. `3dtiled export` of a streamed OSGB tileset writes it as static 3D Tiles.
- **Viewer**: an OSGB pill with four public datasets (Weinan, Dayanta, a Hong Kong tile, a one-tile sample);
  23 tests, on files written by a small OSGB encoder so that none needs the network.
- **Not there**: no offline converter (`/convert`); `&transform=` does not reach the tiles; classes outside the
  mesh ones (`ProxyNode`, `Billboard`, `osgSim`…) stop the read of a file that has no block sizes; a zlib body, a
  DDS file and OSG 3.6 files were not found in any real dataset and are covered by synthetic files only.

### Added — 2026-11-08 (the largest public streamed splats, in the library)
- **Streamed SOG from SuperSplat**: Andrii Shramko's **Jastrzębia Góra**, a 4 × 2 km scan of 105.9 M splats in 8 LOD
  levels (CC BY 4.0, [221ee167](https://superspl.at/scene/221ee167); its root tileset is 90 MB and 284 165 tiles) and
  Daniel Dworschak's **Dittrichova hrobka** (53.7 M, 7 levels, [6c09cd54](https://superspl.at/scene/6c09cd54)). Both
  stream through `/stream?format=sog`; every SuperSplat scene exposes its `lod-meta.json` at
  `d28zzqy0iyovbz.cloudfront.net/<id>/v1/`.
- **RAD from World Labs' Spark 2.0 demos**: **Poland village** (Teleportour, 106 M leaf splats, 2.75 GB) and **Cave**
  (73 M, 1.46 GB), beside Coit Tower from the same set. Not timed yet: the CDN gave 39 KB/s where this was added.

### Added — 2026-11-08 (an 83-million-splat streamed SOG in the library)
- **Vyšehrad Basilica and parks, Prague** (Daniel Dworschak, [superspl.at/scene/1b7afbf6](https://superspl.at/scene/1b7afbf6)): a
  splat-transform streamed SOG of 82.9 M splats in 7 LOD levels, streamed from SuperSplat's CDN through `/stream?format=sog`.
  Its root tileset is 20 MB and 65 975 tiles, the largest SOG in the library.

### Fixed — 2026-11-08 (why Electrobun 2.0.6 could not update: found)
- **The 2.0.6 updater hang has a one-line cause in Electrobun**, `archive_recipe.zig:716`: a `@min` against a
  comptime 65 536 narrows a byte count to 17 bits, `count * 2` wraps to 0 for any run of tar headers of 64 KB or
  more, and the loop that rebuilds the archive never advances. Our bundle has a 148 KB run of directory entries
  under `node_modules`. Reproduced between two local builds, confirmed by a Debug panic at that line, and the fix
  verified. The desktop app stays on 2.0.2 until a release carries it; `DESKTOP_UPDATE_BASE` lets a local build
  update from a folder on localhost, which is how the next attempt will be tested before anything is released.

### Changed — 2026-11-08 (splat-transform 3.x, no flat LAS/LAZ, the SOG cap explained)
- **`@playcanvas/splat-transform` 2.6 → 3.10.3.** Same SOG tile bytes; the extract endpoint's SPZ read goes through
  the new chunk sources. Node 22 or later is required, as it already was in Docker and the desktop bundle.
- **A plain LAS/LAZ file is refused**, with a message naming PDAL and untwine. It used to be cut into flat sibling
  tiles with no levels of detail, a path never tested on a real file: the toolbox converts tilings, it does not
  build them (see the one-stop tiler on the roadmap).
- **Streamed-SOG conversion hands chunks out largest first, and tile workers gzip in place** rather than through the
  thread pool the whole process shares. Same bytes. The remaining cap on the big scene is measured and explained in
  the formats guide: file creation on Windows, and the per-thread slowdown of a laptop CPU under eight threads.
- **COPC and Potree on the shared tile loop, measured against the former loops**: same bytes, same times.
- Docs: what LCC2 changes against LCC; a page comparing splat-transform, GaussForge, gsbox, Niantic spz, Spark's
  Rust crate and ffsplat; the glTF-Transform patch explained; where LEPCC decoders exist; what a reading of
  Electrobun 2.0.6's updater says about the hang, and how to test the next attempt locally
  (`DESKTOP_UPDATE_BASE`).

### Changed — 2026-11-07 (.3dtiles packages out of the box)
- **`better-sqlite3` is a root dependency** (v13, with prebuilt binaries for Node 22 and 24, no compiler needed), so
  `.3dtiles` SQLite packages are served by `/3dtiles-self-contained` and written by `--pack` / `POST /export` on every
  install. Before, they needed a manual `pnpm add -w better-sqlite3`, and the v11 that 3d-tiles-tools pulls in has no
  Node 24 build.

### Fixed — 2026-11-06 (desktop app: back to Electrobun 2.0.2)
- **Electrobun 2.0.6 was released for two hours and taken back.** An app on it could not update again: the updater's
  helper held a processor core without ever finishing. A copy installed or updated between 23:45 UTC on 5 November
  and the next release that night shows build `21mxvcs` or `1uvp5nt` in its footer and has to be reinstalled from
  the release page; every other copy updates as usual.

### Changed — 2026-11-06 (one tile loop for every converter, and faster mesh tiles)
- **COPC and Potree use core's `convertTiles` too**, like SOG, LCC, RAD and I3S: one loop, one place where tile
  workers and the low-memory pass live. Same files, byte for byte.
- **I3S and Bing globe tiles are written seven times faster.** glTF-Transform wrote vertex data component by
  component; a patch of it (`patches/`, applied by pnpm at install) copies a lone accessor whole. Same bytes. This
  takes back what the move to glTF-Transform had cost.

### Added — 2026-11-05 (tile workers in the offline converters of SOG, LCC, RAD and I3S)
- **`--workers` / `TILED_WORKERS` now apply to the SOG, LCC, RAD and I3S converters**, through one tile loop in core
  (`convertTiles`) that each converter hands its tiles to. Same files, byte for byte. Measured on 20 cores, one thread
  against 8 workers: I3S 95 s to 33 s, RAD 33 to 17, LCC 9.6 to 4.6, SOG 90 to 55 on a large scene. Off by default,
  as before. 3MX and GeoSplats have no offline converter.
- **The I3S converter builds its nodes in parallel on one thread too**: it used to read, decode and write one node at
  a time.
- **`TILED_SOG_CHUNK_CACHE`**: how many decoded chunks the live server keeps per streamed-SOG scene (default 24, as
  before).

### Changed — 2026-11-05 (I3S and Bing globe tiles are written with glTF-Transform)
- **The hand-written GLB container is gone**: I3S nodes, offline and live, and the Bing globe's own low-level tiles are
  written with glTF-Transform like every other tile. Same attributes, material and texture bytes, checked against
  the old files. It is about twice as slow to write as the container was (glTF-Transform copies vertex data
  element by element): an I3S conversion on one thread takes longer than before, and less with tile workers.

### Fixed — 2026-11-05 (tile workers)
- **A task that could not be sent to a worker left that worker busy for good.** It now fails alone and the worker
  takes the next task.

### Fixed — 2026-11-05 (desktop app: an "update" that went back to an older build)
- **The app no longer offers a release older than itself.** The updater called any release with a different build
  hash an update, so a build made after the last release was offered that release and, once accepted, went back to
  it. The release now has to have been built after the installed build: each carries a build stamp (time and commit),
  so two builds of the same day are told apart; without a stamp, the versions decide. A build installed by hand can also opt out
  of updates with a `no-update.txt` file beside `bin/`.

### Changed — 2026-11-05 (desktop app)
- **Tile threads are on by default in the app** (auto), as one setting for the tiles it streams and the exports it
  runs: the same choice sits under Advanced in both the Stream and the Export tab, and the app tells its server through
  `POST /workers` (loopback, on a server started with `TILED_ALLOW_EXPORT=1`). The server's own default stays off.
- **"Keep implicit tiling" is on by default** for exports.
- **Export's Advanced options are in a new order:** check the result, tile threads, method, max depth, what to do when
  part of the hierarchy cannot be read, run in.
- **Longitude, latitude, altitude and heading are folded** under "Manual georeference of a local tileset".
- **The Stream and Export tabs are always shown**, before a dataset is entered too.
- **The title bar has the app's icon** on Windows, not the generic one.
- **The footer's version opens the release on GitHub; the two ports open in the browser.** Docs is a book button next
  to the theme switch. The library's Rows / Cards switch sits beside the tabs, since it applies to both lists. Tabs show
  a pointer on hover.

### Added — 2026-11-05 (web viewer: Google 3D, and a view that survives a switch)
- **A "Google 3D" tab next to "Bing 3D"**: Google Photorealistic 3D Tiles, loaded straight from Google with the
  deployment's Maps key, with the same pills (world, Roma, Washington, Berlin). Hidden where no key is configured.
- **Switching between the two globes keeps the camera exactly where it is**, position and orientation, in CesiumJS
  and in 3DTilesRendererJS, so one can be compared with the other at the same place. A city pill still flies there.
- **The camera is in the address bar**: `view=lon,lat,height,heading,pitch,roll`, updated as it moves. A link opens on
  that exact view, whatever the dataset; `fly=` still wins when both are given.

### Added — 2026-11-05 (tile workers, behind a flag)
- **`TILED_WORKERS=auto|<n>` decodes and encodes point tiles on worker threads.** Off by default: nothing changes
  unless it is set. With it, the live server's COPC and Potree tiles (1.x and 2.0, `/stream` and crawl exports) and the
  offline `copc-to-3dtiles` and `potree-to-3dtiles` converters (also `--workers <n>`) hand each tile to a pool of
  `worker_threads`: the server's thread only fetches the bytes, a worker runs the LAZ or brotli decode and writes the GLB.
  `auto` is one worker per core but one, at most 8. Tiles are byte for byte the same either way (a test checks it).
- **Measured on the 10.6 million point Autzen COPC (278 tiles, local source, 20 cores):** every tile through `/stream`
  in 13.9 s on one thread and 3.5 s with 8 workers; the offline converter 15.7 s and 5.3 s. 4 workers already give
  2.6 to 2.9 times, and more than 8 gave nothing. While the single thread worked, another request to the server waited
  up to 1.8 s; with workers, 10 ms. The cost is memory: the server went from about 270 MB to about 680 MB with 8 workers.
- **The desktop app's Export card has it under Advanced, "Tile threads":** one thread (default), auto, 2, 4 or 8. It
  applies to that export only, crawl or offline converter, through `workers` on `POST /export` and `--workers` on the
  `3dtiled` CLI. A crawl run as a CLI subprocess reads tiles the tile-server builds, so the choice is greyed out there.
- **The desktop app's Build tab has a tab per flow**, "Stream live" and "Export to a folder", under the dataset
  form, instead of one card under the other. An export carries on while the other tab is open.
- **A tile the workers have no memory for is not lost.** If a worker dies or an allocation fails in it, that tile is
  built on the main thread instead, one at a time: straight away on the server, after all the others in the converters.
  A warning says how many, and that fewer workers would avoid it. A tile that fails for its own data still fails.
- **Every streamed format has it on the live server:** streamed SOG, LCC, RAD, GeoSplats, I3S and 3MX as well as
  COPC and Potree, so `/stream` and crawl exports of all of them. For SOG the chunk's WebP decode and each tile's
  encode run on workers while the decoded chunk stays cached on the main thread. Checked on two samples of most
  formats: tiles are byte for byte those of the previous release, with the flag off and with 4 workers. The gain is
  smaller than for point clouds, since splat tiles already compressed off the main thread and these sources are
  slower to fetch than to decode: 1.6 times on a streamed SOG, 1.35 on an I3S mesh, about 1.1 on RAD and LCC.
- Still on one thread: the offline converters other than COPC and Potree, and plain LAS/LAZ. A curved COPC placement
  is rebuilt in each worker.

### Fixed — 2026-11-04 (Potree 1.x lost most of a cloud's finest points)
- **Potree 1.x leaves counted as 0 points were dropped.** PotreeConverter writes a count of 0 in the `.hrc` for a leaf
  whose `.bin` holds thousands of points: a leaf's points go to its `store`, and only an inner node adds to `numAccepted`. `/stream`, crawl exports and the offline converter all skipped them. On a
  1.3 billion point Iconem cloud that was 169,134 of 209,474 nodes, about 3/4 of the points, all at the fine end. Potree
  itself reads any listed node, which is why it showed more detail. Re-export any Potree 1.x cloud exported before this.
- **The offline converter on a remote Potree 1.x cloud lost the same points**: its mirror had its own copy of the filter
  and never downloaded those files. `/convert` caches from before this are not reused.
- **A failed `.hrc` read no longer loses a branch.** It counted as "no such chunk", and the server remembered the chunk
  as loaded, so one failed request dropped that branch until a restart (8 of 493 nodes, 1% of the points, in one test).
  Reads now retry, and a read that still fails is an error the next request retries.
- **One read layer for every source format** (`core/source-fetch.js`): retries, a cap per host, errors that keep the host's
  status. SOG, LCC, RAD, I3S and 3MX had no retries: one 503 on their first file failed the dataset until a restart, as a
  failed first read was remembered for good. It now expires after a minute, on all of them. Exported through a host failing
  every request once, COPC, Potree 1 and 2, SOG, LCC, RAD, I3S and plain 3D Tiles come out identical to a clean export.
- **`/stream` says why a read failed:** 502 if the host did not answer, 404 if the file is not there. A test runs these rules
  against every format. GeoSplats, `.3dtiles` and `.3tz` packages pass the same export check as the others.
- **Point tiles can carry the LAS dimensions** as glTF custom attributes: `/stream` with `&attributes=` naming them by
  their PDAL names in any case (`Intensity,Classification,ReturnNumber,GpsTime`, …, or `all`), from COPC (every
  dimension the file has; GpsTime float32 relative to the tile, offset in the primitive's extras) and Potree 1.x/2.0
  (intensity and classification). The offline converters always write `_INTENSITY` and `_CLASSIFICATION`. Off by default on
  `/stream`, so a tile stays as light as its points and colours (each adds 4 bytes a point, glTF-aligned: +40% on an Autzen tile). Nothing was sent
  before: a cloud without RGB had only white `COLOR_0`.
- **A crawl export of a deep implicit tree shows progress and starts at once.** Reading the availability of a 25-level
  Potree cloud (the 1.5 billion point Venice scan) walked tens of thousands of subtrees before the first download and
  reported nothing meanwhile, so the desktop app sat on "Reading the tree" with an empty bar for minutes. The walk now
  counts the subtrees read, and a copy that keeps implicit tiling downloads each subtree and its tiles as soon as that
  subtree is read. The walk reads 8 subtrees at a time instead of every child at once, so the server that generates them
  keeps answering the viewer. Cancel stops the walk, not only the downloads after it.
- **Desktop: the file and folder pickers work.** Electrobun's `openFileDialog` never answers when called from an RPC
  request handler (blackboardsh/electrobun#156: its synchronous native call blocks the loop the answer travels on), and
  the view gave up after 1 s anyway ("RPC request timed out"). On Windows both pickers are now Windows' own dialogs,
  and the view waits as long as the user does.
- **Desktop: Export becomes a red, outlined Cancel while a run is on**; the Advanced options sit two to a row; the
  header pill probes the tile-server every 10 s and says when it stops answering; after an export, **Copy file:// URL
  for Unreal** gives the `file:///C:/…/tileset.json` URL Cesium for Unreal's URL source takes.
- **Web viewer: copy buttons** next to Load for the tileset URL being loaded (the middleware output, absolute) and the
  raw source URL behind it.
- **Desktop: the Advanced rows wrap** instead of squeezing five selects into one line.
- **Desktop: the servers the app starts exit with it.** Windows keeps a child running when its parent is killed or
  crashes; the tile-server of a dev build stayed up after the app was gone, and the next launch adopted it, running that
  old code. Both servers now follow the app's process, and closing the window stops them.
- **The cap on requests to one host adapts:** it halves when the host fails under load (a 429, a 503, a reset) and climbs
  back as reads pass, between 4 and the configured 32.
- **The tile-server listens in 0.5 s instead of 10–15 s:** the format adapters and the tools load after the port is bound.
- **Desktop: the window opens at once**, in its "starting the tile-server" state, and reloads with the ports when the servers
  are up. It used to wait for them, showing nothing for 15–20 s, and up to two minutes when a port probe hung.
- **Desktop: the view is React + Tailwind + shadcn/ui on Base UI**, built by Vite; same layout, texts and theme.
- **Windows Defender may quarantine the app's `launcher.exe`** (`Trojan:Win32/Bearfoos.A!ml`, a false positive on the unsigned
  Electrobun launcher, first seen 2026-11-04): the Start-menu shortcut then does nothing, an update fails while applying,
  and the installer fails with `AntivirusInterference`. See the desktop guide for the exclusion to add until the app is signed.
- **I3S: a node page that failed ended the pages**, and every node after it was lost until a restart. It now fails the
  request, and the next one resumes from that page.
- **I3S: a tile whose geometry could not be read was served as an empty tile**, and one whose texture or colours could not
  be read lost them, with a 200. An export now also asks for the whole tree when a huge layer was still loading.
- **LCC: a host that ignores `Range` got wrong splats**, read from the start of `data.bin`.
- **COPC: a CRS that could not be read left the dataset unplaced until a restart.** A file deeper than level 8 whose root
  page does not list the depth is no longer cut off there.
- **Offline converter: LCC's `index.bin` and `data.bin` could fail unnoticed.** Every mirror now retries.
- **An export of a mosaic that lost a child now says so**, under `hierarchyErrors`.
- **A failed hierarchy read reached clients as an empty file**, for every octree format: `/stream` sent its 200 before
  reading the subtree, so an error became an empty body.
- **A crawl pruned any subtree it could not read**, with no error. An export now stops on it, or with
  `hierarchyErrors: 'warn'` (`--hierarchy-errors warn`) lists it and carries on.
- **Potree 2: a block near the root could fire hundreds of range reads at once**, unbounded and without retries. On
  `lion` from potree.org, 25 of 116 subtrees failed and a client loaded 1,149 of its 1,624 nodes.
- **Potree 1.x: a subtree built while a chunk was in flight came out without it**, and a walk stopped at any chunk
  already loaded, missing those below it.

### Added — 2026-11-04 (desktop library)
- **Desktop: a progress bar in one block per step**, with *Step 2 of 3* in the status line.
- **Desktop: a theme button** (system, light, dark), shadcn-style controls, a footer at the bottom of the window, and the
  build in it: `v2026.11.4 · 1trdzhm`.
- **Library rows**, now the default: one line per entry, its title and buttons. A *Rows / Cards* switch brings back the cards.
- **Exports check themselves at the end**, on by default, for both methods: `verify` = `off`, `counts`, `sample` (default)
  or `full`. It walks the finished folder as a client would, reads every tile's header, and compares the points with the
  total a Potree or COPC source declares, which is the check that would have caught the Potree bug above. The outcome is
  in the status line and in `export-report.json`.
- **Point clouds in Cesium for Unreal**: the app and the [Demo viewer](/docs/guide/demo-viewer#point-clouds-need-a-low-target)
  page explain why its default screen-space error of 16 loads far fewer points, with measurements.

### Changed — 2026-11-03 (static docs)
- **The docs image serves plain files.** Pages were already pre-rendered when the image was built, but a Next.js server
  still ran to hand them out. It now holds the static export and a small file server, on the same port and address.
- **The desktop window opens at its content's width**, with the content centred if you widen it. Closing a preview
  returns the window to that size.

### Added — 2026-11-03 (desktop previews, viewer guide)
- **Desktop app icon**: the installer, shortcuts and taskbar use the 3D Tiled logo.
- **Desktop previews open over the launcher**, with a *Back to menu* button, instead of replacing the page with only
  Alt+Left to return. **Preview in 3DTRjs** joins *Preview in Cesium*, through the demo viewer. The API playground and
  hierarchy graph open the same way.
- **New docs page, [Demo viewer](/docs/guide/demo-viewer)**: both renderers, every sidebar option, when Auto controls
  switch, how a mosaic is built, and what is fetched from the root to the tiles as screen-space error is reached.

### Fixed — 2026-11-03
- A select's long value no longer pushes the sidebar's content past its right edge: it is cut with an ellipsis.
- `AGGREGATE_CACHE_DIR` without a trailing slash, as the desktop app sets it, wrote the cache beside the folder instead
  of inside it (`aggregate-cachesnap-offsets.json`).

### Added — 2026-11-03 (mosaics appear at once, snap follows)
- **A snapped mosaic no longer blocks on its first build** (22 s for the 660 Iconem datasets). It loads unsnapped at once,
  its dots show grey at their own height and settle one by one as each offset arrives, with a count next to *snap*,
  then the tileset moves to the snapped one. Already built, it loads directly.
- **`GET /aggregate/snap.ndjson`** streams the offsets, one line per dataset as each resolves.
- **Snap offsets are kept on the server's disk**, so a restart no longer costs the first build again. A deploy replaces
  the container, so that also needs a volume on `AGGREGATE_CACHE_DIR`, now in `docker-compose.yml`. Two clients asking for
  the same mosaic or offset now share one build.

### Added — 2026-11-03 (JSON subtrees)
- **The server tools read JSON subtrees as well as binary ones**, with external buffers and `constant` availability:
  `implicit-to-explicit`, `/stats`, `/export` and `/extract`, through one `loadSubtree` in `packages/core`. A crop used
  to treat a JSON subtree as missing, and silently return less. An implicit export keeps the source's encoding, with
  external buffers beside their subtree.

### Added — 2026-11-03 (desktop app library and layout)
- **Two flows in the Build tab**: enter a dataset, then *Live-stream* (copy a URL) or *Export to disk*. Everything else is
  folded under *Advanced*.
- **History** in the Library tab, next to bookmarks: what you served or exported, with JSON import and export of both.
  The library moves to `%LOCALAPPDATA%\3D Tiled\library.json`, so it survives updates.
- **The app is named `3DTiled`**, so that Windows search finds it by that word.
- A build updates from the releases of the repository that built it, so Iconem's builds follow Iconem's.

### Added — 2026-11-03 (usage analytics)
- **Umami for the demo and docs**, off unless configured: `UMAMI_SRC` and `UMAMI_WEBSITE_ID` on the viewer container, the
  repository variables `UMAMI_SRC` and `UMAMI_DOCS_WEBSITE_ID` for the docs image, `deploy/analytics` to run it.
- **`deploy/traefik/access-log.yml`**, a JSON access log and metrics for the tile-server that drop query strings, as they
  hold share links and SAS signatures.

### Security — 2026-11-03
- The Iconem viewer and tile-server images built before the keys left the source are deleted from the registry (162 versions).
  Publishing to Iconem's packages works again after Paul reset the GitHub Actions access on them, a settings change.

### Changed — 2026-11-03 (desktop app)
- **One-file installer, a portable zip, and automatic updates** for the Windows app, as in terrain-viewer. The installer
  no longer needs a `.installer` folder beside it. Updates download in the background and wait for an *Update ready* button.
- **Its servers listen on `127.0.0.1` only** (`HOST`), so Windows no longer asks to allow Node through its firewall, a dialog
  that needs admin rights. Docker and `pnpm dev` keep listening on all interfaces.
- On stable Electrobun 2.0.2, which can package on Windows, rather than a beta.

### Changed — 2026-11-03 (3d-tiles-renderer 0.5.4)
- **Viewer on `3d-tiles-renderer` 0.5.4**, which ships our [#1780](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780)
  and [#1782](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1782). `lib/implicitAddFix.ts` and the vendored
  `potree-lab/vendor` copies are gone. Three local changes upstream does not have stay, without a copy:
  `lib/potreePlugin.ts` (aborted hierarchy chunks, uint16 colours) and the child boxes in `lib/addRefinePointSize.ts`.
- **Re:Earth (Mapterhorn geoid)** in the terrain list, for both renderers: heights above the ellipsoid, so
  correctly georeferenced data sits on the terrain without a snap.
- The debug list has *Cells only* above *Cells + dataset roots*.

### Fixed — 2026-11-03
- **Colour by height on native Potree leaves.** A model whose tile was not attached yet was measured in its source
  CRS, read as ECEF: Etretat's range came out around 675 km. Native models now name the frame they belong to.

### Added — 2026-11-02 (desktop app release)
- **Windows desktop app on GitHub Releases** (`desktop-latest`), built by the `Desktop app (Windows)`
  workflow. It now carries its own Node and tile-server, so it no longer needs this repo or a system Node;
  the workflow installs it on the runner with the system Node hidden before publishing.

### Changed — 2026-11-02 (licence)
- **MIT licence** for the repository.

### Security — 2026-11-02 (API keys out of the repository)
- **Google and Cesium ion keys are no longer in the source or in git history.** Set them in
  `apps/viewer/.env.local` (see `.env.example`), or as `GOOGLE_MAPS_API_KEY` and `CESIUM_ION_TOKEN` on the
  viewer container, which keeps them out of published images. Without them, Google 3D and Cesium World
  Terrain are greyed out. History was rewritten, so existing clones must be reset to the new `main`.

### Fixed — 2026-11-02 (Terrarium globes, follow the terrain, crop box)
- **Mapterhorn and AWS terrain failed tile by tile in 3DTRjs** whenever imagery was on: since
  `fd46d51` the globe registered an undefined `load-model` listener, and three's event dispatch threw on
  every loaded tile. AWS Terrain Tiles work again.
- **Mapterhorn 404s** left holes in the globe. Open ocean now reads as sea level, and a deep tile without
  a regional DEM is cut out of its nearest ancestor.
- **Auto (follow the terrain) on mosaics**: `&snap=` used Mapterhorn even on WGS84, and never changed
  with the terrain. It now follows it, with a new `&snap=wgs84`; each dataset's samples are cached apart
  from the terrain, so switching takes 0.08 s on the 660 Iconem datasets (22 s for the first build).
- **Auto on a single tileset**: Google 3D and World Terrain mounted after the listener was attached,
  so a first failed measurement was never retried, and the ray could hit anything in the scene; it
  now reads the terrain renderer only. A failed measurement also retries as the data loads, on any terrain.
- **Set box to view (3DTRjs)**: its "east" axis was not east, which turned and mis-sized the box;
  a flat view gave a box with no height, hence empty extracts. It now uses true east/north, 80 % of the
  view as labelled, and pads the heights.
- **3D crop box**: it did not show until an unrelated re-render, ignored the numbers, and a drag never
  reached them, so the extract ignored it. It now follows the sidebar and writes back on release.
- **Switching controls**: a frame between the mount and the pivot could leave Orbit's target at the
  Earth's centre.

### Changed — 2026-11-02 (terrain list, controls Auto, point colour)
- **3DTRjs is the default renderer**, in the viewer, the aggregate builder and the desktop app's links.
  `?renderer=cesium` still opens Cesium; a link without `renderer` now opens 3DTRjs.
- **Terrain list**: WGS84, Google 3D, Mapterhorn, AWS Terrain Tiles, Cesium World Terrain. In 3DTRjs,
  Mapterhorn is now mapterhorn.com's own Terrarium webp tiles (sea level) rather than Re:Earth's
  ellipsoidal mirror (z14). A georeferenced dataset therefore floats above it by the geoid undulation
  until snapped. Its depth follows the location, z12 to z16, each missing tile being cut out of its
  nearest ancestor.
- **Controls mode Auto**: Globe from far away, Orbit below 3 km above the ground, back to Globe above 6 km.
- **Point colour** (RGB, one colour, height) in every material mode, replacing X-ray's own setting.
- **Debug: Cells only**, without the dataset roots' bounding spheres.
- **Native Potree leaves** on by default.
- **Auto (follow the terrain)** is the first control of Local Frame.

### Changed — 2026-10-30 (level Trackball and Fly, faster Orbit damping)
- **Trackball and Fly keep the camera level**, like Orbit: the roll each accumulates (Trackball
  rotates `camera.up` with the drag, Fly composes pitch and yaw in the camera's frame) is removed
  after every update, against the ellipsoid normal on the globe. Trackball stops 2° short of the
  poles; Fly's Q E roll no longer applies.
- **Orbit damping** 0.05 → 0.3: it settles six times faster.
- **Mosaic children never drain upfront.** `&cache=hierarchy` on `/aggregate` now asks each child
  for the new `/stream` **`cache=refine`**: open with nothing prefetched, then drain the whole
  hierarchy in the background on the first tile request below the root, so only the datasets a user
  zooms into are drained and nothing waits (Bastia: root in 186 ms, drain at ~270 `.hrc`/s, tile
  and subtree requests under 100 ms meanwhile). `&cache=none` passes `&prefetch=N` through. The
  top bar keeps none/hierarchy for mosaics (no `all`), and every cache pill and the prefetch input
  now explain their upfront cost and what they buy on hover.
- **Point colours as normalized `u16`** instead of `f32`: `/stream` and the offline converters write
  `COLOR_0` as normalized unsigned short VEC4 (8 B a point instead of 16; a Bastia tile 28 → 20 B a
  point), lossless for 8-bit sRGB sources. `&colors=u8|u16|f32` per `/stream` request,
  `POINT_COLORS` server-wide; `u8` halves again but bands the darkest values (glTF colours are
  linear). The vendored 3DTRjs Potree loader stores linear `Uint16` too (24 → 18 B a point).
- **Max SSE shows what auto is** for the loaded tileset (`auto · 2` for points).

### Fixed — 2026-10-31 (data stopped refining: the globe filled the shared tile cache)
- Measured, a globe tile holds a 512² RGBA imagery texture (1.05 MB), its share of a 514² Float32
  elevation grid (1.06 MB, shared by up to 16 tiles) and a 33×33 mesh (~70 KB). 3DTRjs's cache
  charges every tile for the whole shared grid: 161 tiles counted 350 MB for 223 MB really held
  (169 MB imagery, 43 MB for 41 grids, 11 MB meshes).
- 3DTRjs shares one LRU tile cache (0.4 GiB) between every renderer, and a renderer whose cache is
  full requests nothing more. The terrain and imagery globe weighs ~2.2 MB a tile: measured over
  Bastia at 150 m, 161 globe tiles held 350 MB of the 429 and the dataset's 211 point tiles 66 MB.
  A pitched view or a long browse filled the cache with terrain and the data stopped at whatever it
  had, often the root. The globe renderers now have their own cache; the data renderer and its
  native-leaf children keep the default one to themselves.

### Added — 2026-10-30 (baked mosaic bounds, `&cache=` on mosaics, tile-count table)
- **Docs: "What a mosaic costs"** in the meta-tilesets guide: where a dataset's sphere comes from
  (baked, cached, or probed), what the client fetches and when, what a lazy `/stream` open reads,
  what `cache=hierarchy` drains (one 2.45-billion-point Iconem cloud: 46,993 `.hrc` files, 210 s
  before the first answer, against 0.2 s lazy), and a table of every cache with its lifetime.
- **Aggregate presets wait for the server's set list**: `?preset=agg-iconem-all` used to load the
  open-data mosaic when the list arrived after the first render, and stay there.
- **Uploaded manifests keep their set name when baked**: the upload hash ignores `bounds`.
- **Points without RGB are white** (streaming and offline), not intensity-as-grey, which came out
  near black for the usual small 16-bit intensity values.
- **Imagery None** draws the 3DTRjs terrain unlit and black instead of a white hillshade.
- **X-ray points**: *RGB* or *one colour* with a colour picker (white by default).
- **`scripts/aggregate-bake-bounds.mjs`** writes each manifest entry's placement
  (`bounds: { sphere, geometricError, native? }`) into the manifest; `/aggregate` then builds the
  mosaic and its index without fetching any child root. The Iconem index (692 datasets) answers in
  60 ms on a cold server with no cache. Every committed manifest is baked; `iconem-share-links.mjs`
  and `openheritage3d-manifest.mjs` keep bounds across regenerations. `&ttl=0` and `&curved=` ignore
  them.
- **`&cache=none|hierarchy` on `/aggregate`**, passed to every `/stream` child, and the viewer's
  top-bar cache pill reaches the aggregate presets. Default stays `none`: measured cold on Iconem
  share links, `hierarchy` took 183 s and over 300 s for a cloud's first root (it drains the whole
  hierarchy), against 0.1–0.2 s lazy, and point tiles are built per request either way.
- The child-root cache key ignores `cache=`, so probing never drains a hierarchy and both modes
  share one cache.
- **Docs**: measured terrain and imagery tile counts per camera pitch, nadir to 110°.

### Fixed — 2026-10-29d (COPC geometric error was the node diagonal: everything refined to 2 px)
- **`/stream` COPC tilesets declared `geometricError = cube diagonal / 2^level`** (explicit and
  implicit trees alike), 100–200× the point spacing a tile actually carries, where Potree streams
  declare the spacing. With a 2 px error target that refines every node until it is two pixels wide:
  the `open` mosaic seen from orbit marked **14 829** tiles used and queued **7 591** downloads in
  3DTRjs — the national flai overviews (one with a 5 486 km cube) traversed to depth 13 — which is the
  "seeing the whole of France is slow" cost, in Cesium as much as in 3DTRjs. COPC tiles now declare
  `spacing / 2^level` from the COPC info VLR (fallback cube/128, the Potree convention): same view,
  **146** used, **39** queued. The mosaic's leaf error is unchanged (it takes the larger of the dataset's
  tileset-level error and sphere radius), and the viewer's adaptive point size now reads COPC tiles'
  spacing from the error directly, as it does for Potree.

### Added — 2026-10-29d (3DTRjs navigation, picking, loading and marker styling)
- **One picking rule** (`apps/viewer/src/lib/picking.ts`) for double-click, middle-drag and the
  controls' own drag/rotate/zoom pivots (GlobeControls/EnvironmentControls `_raycast` is wrapped per
  instance): never a hidden object (a picker-hidden dataset, the inactive native/stream variant),
  a wireframe (the reference sphere with imagery off), a transparent material or a back face; the data
  wins over the terrain when both are under the cursor, the nearest terrain hit otherwise.
- **Footprint gate** (`lib/footprintGate.ts`, a `calculateTileViewError` plugin): a mosaic dataset
  root is not requested until its bounding sphere spans 24 px on screen — the marker stands for it —
  so a national mosaic from orbit no longer fetches 100+ external roots and their root content
  (native Potree leaves included: the child renderer never mounts for a 5 px dataset).
- **Stale download abort** (`lib/staleLoads.ts`): 3DTRjs only cancels tiles still QUEUED; tiles
  downloading or parsing while unused for 12 updates are now removed from the cache (fetch aborted,
  parse discarded) on the mosaic, its native-leaf children and every globe renderer — the "loads every
  tile along the camera path" stall on a fast fly-to. The imagery globe refines to 2 px, not the
  plugin's recommended 1 px.
- **Terrain behind data** (on): terrain first, depth cleared, then the data (a render-order 0.5 hook;
  content models get render order 1), so datasets under the DEM stay visible. The camera roll is left
  to the controls (GlobeControls: local vertical near the surface, north only from far away).
- **Controls freeze**: two causes handled — a gizmo unmounted mid-drag leaving drei's
  `controls.enabled = false` (re-enabled whenever no gizmo is shown), and EnvironmentControls' stale
  `up` refusing near-parallel drags after the camera travelled (its up follows the ellipsoid normal at
  the camera every frame).
- **Motion LOD** (`lib/motionLod.ts`): for the duration of a scripted fly-to (`flight.active`) the
  globe renderers' error target is multiplied by 6, so the frames of the flight request only coarse
  imagery and terrain and the frame after arrival requests the destination at the normal target.
  Globe renderers only, flights only: a first version boosted every renderer from the camera's speed,
  which made the points and the terrain flicker between levels while panning or orbiting.
- **Picker**: the in-view list is a tree — country (ISO 3166-1 alpha-3) → agency / project → site —
  with one checkbox per level for everything under it and single-child levels collapsed; the
  provider "markers" pills are now **source pills** (the mosaic's server sets, or its providers when it
  has one) that hide the datasets themselves, tiles and markers. A hidden dataset is masked in the
  traversal too (`FootprintGatePlugin.isHidden`): its tiles stop loading and leave the cache instead
  of merely being drawn invisible. `/aggregate/index.json` rows carry `country` / `countryName` (from
  the manifest entry's `country`, else the "(XX)" alpha-2 in its project or name); the committed
  manifests (flai, cities, Esri, Open Heritage 3D, Aerometrex, Vexcel) and RESOURCES.md entries are
  tagged.
- **Z offset**: **Auto (follow the terrain)** keeps a tileset snapped to the ground — the dataset's own
  low bins against the selected terrain source (Mapterhorn/Terrarium sampled, World Terrain / Re:Earth /
  Google 3D by ray, WGS84 as 0), re-measured when the terrain under it refines, when the terrain mode
  changes and when a new tileset loads; on a mosaic it toggles the server-side per-dataset `&snap=`.
  **Undo** after a snap restores the previous offset (or removes the mosaic's `&snap=`): there was no
  way back before. **Clearance above ground** (10 m default) is added by Snap and Auto, so a scan lies
  above most of the terrain rather than half inside it.
- **Child-root cache persisted** (`.local/aggregate-cache/child-roots.json`, `AGGREGATE_CACHE_DIR`):
  a mosaic's child roots survive restarts and deploys, and a stale entry is served while it refreshes
  in the background — the Iconem mosaic no longer re-fetches 692 roots from the share-link API (9 s
  locally, a minute on prod) after every restart or 24 h.
- **Controls**: **Trackball** (free rotation about the target) and **Fly** (W A S D / R F / Q E, drag
  to look, speed from the height above ground; runs the frame loop while active) join Globe, Orbit and
  Environment. Bare `controls.update()` calls skip FlyControls (its update needs the frame delta; an
  undefined delta turned the camera to NaN).
- **X-ray** has an **opacity** slider (points; meshes at 60 % of it) and **RGB / white** points.
- **Sidebar regrouped** into six foldable sections that remember their state (localStorage): Basemap &
  Terrain, Camera & Controls, Tileset & LOD, Material & Points, and Crop & Extract / Local Frame, which
  start folded. **Material** (3DTRjs): Default / X-ray (additive, no depth write: meshes as a tint,
  points at 35 %) / Wireframe, applied to every loaded tile and native Potree leaf.
- **Open Heritage 3D manifest rebuilt from the source** (`scripts/openheritage3d-manifest.mjs`): 441
  point clouds from 243 projects (was 10 hand-picked), with title, country, licence and the project
  map's coordinates; 146 projects have no Potree viewer yet and 70 name clouds that were never
  uploaded (every URL is probed). **Terrain behind data** is now on by
  default.
- **Globe parse queue** (`GLOBE_PARSE_QUEUE`, 32 jobs) for the imagery and Terrarium globes: their
  `parseToMesh` is a network wait (elevation grid, then overlay image) and 3DTRjs ran it through the
  shared 5-job parse queue sized for Draco/glTF decoding, so a close view's ~300 terrain tiles drained
  five round-trips at a time — measured headless, fine imagery finished 8-10 s after arrival at a
  400 m view while each fetch took ~10 ms. The data renderers keep the shared queue. (The camera
  tween never held requests back; the parse queue did.)
- **Fixed: Orbit controls crashed the 3DTRjs viewer** (`installFilteredRaycast`: drei's OrbitControls
  has no `_raycast` to wrap — skipped now).
- **Fixed: native Potree leaf "Cannot read properties of undefined (reading 'childMask')"** after a
  fast camera move (a controls switch): the vendored loader marked a v1 hierarchy chunk as loaded
  before its fetch finished, so an aborted chunk (the tile left the cache) was never re-requested and
  the node's children were later expanded against a hierarchy that did not know them. The chunk is
  marked loaded once parsed, and a node without a hierarchy entry is a leaf.
- **Fixed: middle-drag zoom "did not react" on a point cloud**, especially right after flying to a
  marker: the points pick tolerance was one world radius for the whole ray, sized at the dataset's
  distance, so a stray point two metres in front of the lens matched and, being nearest, became the
  pivot. A point now counts only within 15 px at its own distance (`pickPoint`, also for the controls'
  own pivots).
- **Basemap**: Mapbox Satellite is the default when the build has `VITE_MAPBOX_TOKEN` (a git-ignored
  `apps/viewer/.env.local`), Esri World Imagery otherwise; Esri tiles are requested with
  `blankTile=false`, so a level with no imagery answers 404 and the parent's imagery stays instead of
  the grey placeholder.
- **Markers**: 13 px pastel discs with a bold dark anti-aliased ring (8 px grey when picker-hidden), the
  same in Cesium (outline 2.5); one colour for every format by default (new `uniform` colour mode, the
  per-format palette is pastel too). A marker now hides only when its dataset spans more than 10 % of
  the viewport **and** has tiles on screen (sampled every 10 frames from `visibleTiles`), or fills
  60 %: a nearby cloud that has not loaded keeps a clickable marker. Hover card redesigned (header with
  format badge, key/value grid: extent, captured, provider, licence; mosaic cell and snap in a quiet
  row).
- **Basemaps**: *Esri World Imagery* without labels is the default (both renderers); *Esri + labels*
  stays; *Mapbox Satellite* is listed when `VITE_MAPBOX_TOKEN` is set at build time.
- **Potree lab**: switching control schemes keeps the camera in place (the new scheme adopts the
  current focus: orbit target / pivot, else the dataset point under the screen centre, else the view
  axis); middle-drag dolly and filtered picks as in the viewer. Fixes a `tiles` temporal-dead-zone
  error when the page opened with `?controls=globe`.
- Not done: a Web Mercator / planar view. 3DTRjs's planar mode is for its generated image surface
  only; 3D Tiles content stays ECEF and would need per-vertex reprojection plus matching bounding
  volumes (see viewer.mdx, "Navigating in 3DTRjs").

### Docs — 2026-10-29c (changelog in the site, curved placement design, handoff)
- **The changelog is now a page of the docs site** (`/docs/changelog`, first entry of the sidebar and
  a card on the index): `apps/docs/scripts/sync-changelog.mjs` mirrors this file into
  `content/docs/changelog.mdx` before every `dev` and `build` (MDX-escaped), and the output is
  committed so a checkout without a build step has it too.
- **Curved placement, the design behind it** (`meta-tilesets.mdx`, "Why this shape, and what was not
  done"): the options table — one root transform, one transform per tile, exact per point, sampled per
  tile (chosen), regions instead of boxes — with cost and verdict for each, and why the root frame is
  kept for the whole dataset. The explicit-tree paragraph now states the 8-corner box fit under 20 km
  and the per-source cache (2026-10-29b).
- **Handoff note** (`planning/handoff-2026-10-29.mdx`) gained the table of exactly which vendored
  files, local plugins, imports and docs paragraphs to delete or change when PR #1780, PR #1782 and
  #1783 land upstream, and what to keep until each does.

### Fixed — 2026-10-29b (the prod stall: curved COPC trees built 113 times on the event loop)
- **Root cause of "3dtiled stalls on the open mosaic", found after the hang-up fix landed and prod
  got slower, not faster:** curved placement (2026-10-26) builds an EXPLICIT tree for every
  country-scale COPC, 15–25 k tiles with a 5×5×2 proj4 sample grid per tile — ~1 s of CPU locally,
  ~8 s on prod — and `/aggregate`'s `childInfo` fetched that whole 6–10 MB tree from our own
  `/stream` just to read the root bounds, 113 times for `flai`, on the single event loop. Before the
  hang-up fix most of those loads failed fast, which hid the cost behind holes in the mosaic; with
  every dataset loading, `set=open` took over five minutes on prod and the root page five seconds.
- **`/stream/tileset.json?…&depth=0`** returns the root tile alone (copc-live: from the header and
  root page already in the context, no drain, no prefetch, a curved root box from the cube corners);
  `childInfo` appends it to every `/stream` child URL. **`curvedBox`** samples only the 8 corners of
  tiles under 20 km (the `sag` term already covers the chord dip; the fine grid stays for the few
  tiles above), and the finished curved tree is **cached per context and CRS**, so the first client to
  open a dataset builds it once (~150–250 ms locally).
- Measured on a cold local server: Liège root-only 766 B in 0.35 s; full curved tree 6 MB in 0.4 s;
  **`flai` (113 COPCs) 2.4 s cold, 15 ms warm, 113/113 roots, no failures**; `open` 3.8 s. S3 still
  reset 4 range reads during that run; all 4 were retried successfully by `range-getter.js`.

### Changed — 2026-10-29 (ADD-skip regression filed upstream, public reproducer repo)
- **Upstream issue [#1781](https://github.com/NASA-AMMOS/3DTilesRendererJS/issues/1781) and PR
  [#1782](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1782)** for the ADD-skip traversal
  regression (fork branch `fix-implicit-add-skip`, `53a4415`), after Garrett asked for a dedicated
  issue in the #912 thread. `lib/implicitAddFix.ts` now points at them.
- **New public samples repo [jo-chemla/3dtiles-samples](https://github.com/jo-chemla/3dtiles-samples)**
  (GitHub Pages, CORS `*`): `lion_takanawa/implicit-octree/tileset.json` is the Lion `/stream`
  tileset exported static with `3dtiled export --keep-implicit` (no depth cap needed: 167 glb, 128
  subtrees, 7.8 MB, 9.5 s), so the upstream reproducer no longer depends on our server. The headless
  harness gives identical numbers against the Pages URL (master 0 tiles beyond 0.5 m, fix 1).
  `tileset-x100.json` next to it carries a root transform of scale 100 **and** geometric errors
  ×100 (3DTRjs divides the raw geometric error by distance, it does not scale it by the transform),
  so the 464 m model is on screen at the kitchen-sink example's 690 m start and vanishes past ~1 km
  on master.
- **Feature request [#1783](https://github.com/NASA-AMMOS/3DTilesRendererJS/issues/1783)**, adaptive
  point size for implicit ADD octrees (the generic form of our child-box sizing), with a proposed
  implementation shape; PR offered, pending Garrett's direction.
- PR #1780 review follow-up: the R3F `TilesPlugin` args note moved from the generated `API.md` into
  the JSDoc (`2878f781`); Potree's own material has `minSize` 2 / `maxSize` 50, our `maxPointSize`
  stays 0 (off) by default unless Garrett prefers 50.

### Fixed — 2026-10-29 (tile-server: S3 "socket hang up" no longer sticks)
- **Prod logs showed repeated `FetchError … socket hang up` from node-fetch inside the `copc` library**
  while the `open` mosaic loaded the DEFRA / NOAA overview COPCs. The errors were caught per request,
  so nothing crashed, but three things made one transient hang-up permanent until a restart:
  `memoizeAsync` cached a failed root load forever (the dataset answered 500 for the life of the
  process), `ensureForSubtree` / `drainAll` deleted a hierarchy page from `pendingPages` before
  reading it (a failed read lost the page and every subtree under it came back empty, silently), and
  a curved-placement tileset of a 900 km COPC drained its whole hierarchy with one unpooled,
  un-retried request per page (96 pages for DEFRA 2008) while the aggregate fanned out 16 such loads.
- **New `packages/tile-server/range-getter.js`** replaces the library's `Getter.http` for COPC: range
  reads issued in the same tick are sorted and coalesced when adjacent or less than 64 KB apart
  (capped at 8 MB per merged request), capped at 32 in flight per host (`TILED_RANGE_MAX_PER_HOST`),
  retried three times with backoff on resets / hang-ups / timeouts / 429 / 5xx, and any other non-2xx
  throws instead of being parsed as hierarchy or points. Measured: Liège overview, curved, 54 pages
  → 4 requests total (was 57); DEFRA 2008, 96 pages → 4 requests (was 99); Autzen implicit → 3.
- **`memoizeAsync` caches the promise** (concurrent first calls for one source share a single build)
  and takes `{ failureTtlMs }`; `copc-live` and `potree-live` pass 60 s, so a broken source still
  fails fast under polling but a hang-up during the root read heals by itself. Other adapters keep
  the permanent failure cache.
- **copc-live hierarchy pages are loaded through one in-flight map**: concurrent subtree requests
  share a page read instead of one of them answering with an empty block, a failed read puts the
  page back in `pendingPages`, and a failed `drainAll` resets so the next request finishes it.
  Verified by failing the first drain read three times: all 54 pages restored, next request loads
  them in one read. Background prefetches (`copc-live`, `potree-live`) now log failures instead of
  surfacing as `unhandledRejection` (the old `try { return promise } catch {}` caught nothing).

### Changed — 2026-10-28b (3DTRjs point-cloud patches proposed upstream)
- **Upstream [PR #1780](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780)** (branch `jo-chemla/3DTilesRendererJS:pointcloud-fixes`),
  off upstream master (which has not touched the Potree / point-cloud plugins since `0.5.3` shipped
  them on 2026-09-18), one commit per patch, each with a CHANGELOG line in upstream's format and
  passing upstream's lint: Potree 1.8 attribute objects ([`c3381669`](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780/commits/c3381669)), a clear error for LAS/LAZ node
  files and BROTLI encoding ([`8cb78c1e`](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780/commits/8cb78c1e)), a thrown error when a hierarchy or node download fails
  instead of decoding the error page as points ([`6b9071f5`](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780/commits/6b9071f5), found while testing: the loader had
  "loaded" a 403 body as 11 points per node), `maxPointSize` ([`ed4bcbb3`](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780/commits/ed4bcbb3)), `sizeAttenuation = false`
  ([`4e313f88`](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780/commits/4e313f88)), and an R3F docs note that `TilesPlugin` `args` are compared shallowly, so inline
  callbacks rebuild the plugin every render ([`aecb1edd`](https://github.com/NASA-AMMOS/3DTilesRendererJS/pull/1780/commits/aecb1edd)). Verified against the unpatched loader on a
  public Potree 1.8 cloud from Iconem's STAC catalogue (32 of the first 80 items are 1.8): upstream
  throws `Cannot read properties of undefined (reading 'name')`, the branch parses r=3409, r0=2788…
  points, same shape as the 1.7 Lion control.
- **Vendored copies re-synced to the branch.** `PotreeLoader.js` is the branch file verbatim; the
  material and effects plugin keep their patches with comments now naming the upstream commit, and
  only the child-box ADD sizing remains marked local (its generic form, an active-nodes driver for
  implicit octrees, is a separate feature request). Docs updated: the plugins are released in 0.5.3,
  the copies stay for the patches.
- Not in the PR: the per-renderer EDL pre-pass (dropped) and per-point LOD for non-Potree octrees
  (kept for later).
- **The ADD-skip traversal regression (#1673) is fixed on its own fork branch**,
  `jo-chemla/3DTilesRendererJS:fix-implicit-add-skip` (`53a4415`): the additive parent error skip
  in `markUsedTiles` now requires a parent with renderable content, as CesiumJS's
  `meetsScreenSpaceErrorEarly` does. Reproduced and verified headlessly in Node (no WebGL) with
  `.local/addskip-harness.mjs` on the public Lion Takanawa `/stream` tileset at
  3dtiled.iconem.com: master shows 0 visible tiles at 3, 10, 30 and 100 m (root content child
  error 13.8 px under the 16 px target); fixed, the root is drawn at every distance and 3 tiles at
  0.5 m. Upstream lint and the core/three/r3f suites pass (Babylon/PlayCanvas tests fail on
  pristine master too). `lib/implicitAddFix.ts` stays until a release ships it.

### Changed — 2026-10-28 (3DTRjs: native leaves switch in place, round points, ADD-refinement sizing)
- **Native Potree leaves no longer reload the mosaic.** An `/aggregate` URL is always requested with
  `&native=1` (the mosaic is the same either way), and `NativeLeavesPlugin` now mounts, per Potree
  leaf, both a `PotreePlugin` child and a plain `/stream` child renderer, created lazily: the
  checkbox flips which one updates and draws. Nothing is re-requested; the inactive reader keeps its
  tiles until the shared LRU evicts them, so flipping back is instant. The `/stream` child gets the
  parent's plugin set (implicit tiling, the ADD-refine fix, glTF extensions) and its models are
  picked, styled and sized like the parent's own.
- **One point renderer in 3DTRjs: `PointCloudEffectsPlugin` everywhere.** The main viewer now
  registers 3DTilesRendererJS's (vendored, unreleased) `PointCloudEffectsPlugin` on the parent
  renderer and on every `/stream` child, and the native leaves' `PotreePlugin` extends the same
  class, so one sidebar block drives all of them: **Point shape** (round / square / sphere, new,
  3DTRjs only) and **Eye-dome lighting** with its strength (previously Cesium-only in the main
  viewer; the lab had it). The hand-written `PointsMaterial` shader patch is gone.
- **Two local patches on the vendored `PointCloudMaterial`** (marked `LOCAL PATCH`, candidates for
  upstream): `maxPointSize`, a screen-size cap for attenuated points (three has none; Cesium has
  `maximumAttenuation`), set to 8 × the px size; and `sizeAttenuation = false` support, so the fixed
  pixel size works through the material. `PointCloudEffectsPlugin.processTileModel` keeps the
  source material's `sizeAttenuation`.
- **ADD-refinement point sizing.** A `/stream` Potree/COPC cloud refines additively, so a coarse
  tile kept drawing its points at its own spacing under its finer children: big blobs among small
  points ("weird adaptive point sizing"). Potree's per-point sizing needs an octree texture only
  `PotreePlugin` fills; `AddRefinePointSizePlugin` does it at tile granularity for any ADD tileset:
  each tile's material gets the boxes of up to 8 visible children (looking through implicit subtree
  roots) and the size to use inside each — the child's size scaled to the finest spacing visible in
  its subtree — and the vertex shader picks it per point (the child-box uniforms are the second
  local patch on the material).

### Fixed — 2026-10-28 (3DTRjs: native leaves surviving re-renders, zoom gestures, point-size cap)
- **Native Potree leaves vanished on a terrain, point-size or controls change.** `<TilesPlugin>`
  re-instantiates its plugin whenever its `args` object changes, and an inline literal with a fresh
  callback did that on every render of the scene: the Potree child renderers were disposed and the
  new plugin never re-claimed the already-parsed leaves. The args are now created once.
- **Middle-drag zoom** goes toward the point under the cursor (content or terrain), drag **down**
  zooms in, and OrbitControls' own middle-button dolly (which pulled the other way at the same time)
  is off. In globe/env mode the clicked point also becomes the pivot.
- **Double-click** zooms toward content *and* terrain in every control mode, the controls' built-in
  double-tap zoom is off (it raced the animated one: a jump, then the tween), any damping still in
  flight is cancelled first, and the tween starts from the camera's real orientation (the roll no
  longer snaps on the first frame). OrbitControls' cached up vector follows at the end.
- **Point size cap:** attenuated points are clamped to a screen size (8× the slider, 12–48 px) in
  the vertex shader. Zooming close into a dense cloud used to draw tens of thousands of points
  hundreds of pixels wide each, which stalls the GPU on fill rate (what a "freeze past a given zoom
  level" looks like); Cesium has `maximumAttenuation` for the same reason.
- **Default view** over AlUla (most Iconem projects are in Europe and MENA): a world-sized mosaic root
  used to be framed from the Canvas default on +Z, i.e. over the north pole.
- **Globe on/off is a checkbox** beside the Terrain select (the terrain choice is kept) instead of a
  "None (no globe)" terrain mode.
- `?load=` without `&type=` on a `/stream` point-cloud format loads as a point cloud (2 px error
  target, not the mesh default of 16).

### Fixed — 2026-10-27 (3DTRjs navigation, terrain "none", markers)
- **3DTRjs Environment controls:** left/right drag works on the terrain, not only on the loaded
  content: the controls now raycast the content *and* the globe/terrain renderers, and the fallback
  plane (a drag that hits nothing) is the local horizontal at the pivot instead of world Y = 0.
- **Framing faces north** (the camera used to sit north of the tileset, looking south).
- **Orbit/env near plane** also follows the camera's height above the ellipsoid, so content a few
  metres away is not clipped when the pivot was left kilometres behind (the tileset or the terrain
  "disappearing" in orbit).
- **Double-click fly:** the view direction and the roll ease from the current state (no jump on the
  first frame).
- **Adaptive point size** on 3D Tiles point clouds (Angkor): a tile's geometric error is only used as
  the point spacing when it is one; otherwise the spacing is estimated from the tile's own points.
- **Dataset markers** are composited on top (no depth test, far side of the globe culled in the
  shader): no more z-fighting with the ground.
- **Terrain "None (no globe)"** in both renderers, switched in place (the loaded tileset is untouched),
  for datasets that sit under the terrain or clouds seen from below.

### Fixed — 2026-10-27 (Azure SAS access for live Potree)
- **Azure SAS support (live Potree 1.x/2.0 only):** preserves the metadata URL query
  and forwards reusable Azure container/account SAS to same-origin child files
  without replacing child queries. This is not general signed-URL inheritance.
  Object-bound signatures and arbitrary metadata queries are not forwarded.

### Fixed — 2026-10-26 (country-scale COPC placement, 3DTRjs controls, viewer)
- **`/stream` COPC: curved placement past a 20 km extent.** Points are written through proj4 → ECEF
  → the root frame instead of "source minus origin" on the tangent plane, which floated Corsica 30 km
  above the ground in the France-wide IGN overview (d²/2R) and misplaced Catalonia and the Canaries.
  Such a source is served as an explicit tree with per-tile boxes fitted to the placed corners.
  `scripts/check-curved.mjs` verifies a tileset's farthest tile. The placement is sampled per tile
  on a ≤ 505 m grid and interpolated (1 cm), not computed per point; `&curved=on|off` (viewer:
  the *curved:* select) overrides the 20 km rule, and a mosaic forwards it to its COPC children.
- **3DTRjs orbit/env controls:** switching controls keeps the point last looked at as the pivot and
  takes "up" from the ellipsoid there (not the tileset's centre, degrees off once far from it);
  near/far clip planes now follow the pivot distance each frame (they were frozen at the first
  framing, so zooming into a facade clipped it).
- **3DTRjs native Potree leaves + picker:** re-showing a dataset also restyles the models its child
  renderer loaded while it was hidden (they stayed invisible).
- **3DTRjs picker "in view" list:** tested against the view pyramid alone, not the live clip planes
  (after framing a world mosaic the near plane sat at 200 km until the controls' next tick, so the
  picker listed nothing on screen).
- **Viewer:** everything clickable shows a pointer cursor (Tailwind v4 preflight left buttons at
  `default`); the 📂 manifest button moved into the *Aggregate* row, where each uploaded manifest is
  a pill before the server sets, named by the page URL (`preset=agg-upload-<hash>`); a `?load=`
  link to an uploaded mosaic shows that pill too.

### Added — 2026-10-23 (upload your own set manifest)
- **`POST /aggregate/set`** takes a local-set manifest (`{ label, entries: [{ url, format, name? … }] }`)
  and answers with `set=upload-<hash>`, usable with every `/aggregate` parameter. In memory, 24 h
  after last use, at most 20 × 10 MB; never listed in `demo.json`. The name hashes the entries, so
  the same file always gives the same URL.
- **Viewer: 📂 manifest** button next to *builder*: pick a `.json` from your disk, it is uploaded and
  loaded as a mosaic. The page URL gets `?load=<mosaic>` and the file stays in localStorage, so a
  reload after a server restart re-sends it first.

### Changed — 2026-10-23 (no Iconem share links in the repository)
- The `angkor` and `iconem-open` aggregate sets moved out of code into machine-local manifests
  (`.local/aggregate-sets/angkor.json`, `iconem-open.json`, gitignored). They appear only where those
  files exist; the *Iconem — demo* pill now requires its set.
- `world` is every committed dataset: `opendata` + `cities` + `esri-3d` + Aerometrex + Vexcel.
- Geghard is gone from the Potree presets, the desktop catalogue, the potree lab and the vanilla
  viewer; the lab's aggregate example is now Open Heritage 3D, the Potree debug script defaults to
  Lion Takanawa. The Angkor entries in the hierarchy explorer became the `open` set.

### Added — 2026-10-23 (native Potree leaves in mosaics)
- **`/aggregate?native=1`:** each Potree leaf also carries its source in
  `content.extensions.ICONEM_content_source` (`format`, `version`, `encoding`, `uri`, and a
  `transform` from the cloud's own coordinates to the leaf frame), listed in `extensionsUsed` only.
  `content.uri` is still the `/stream` 3D Tiles wrapper, so Cesium and other clients are unaffected.
  On the full Iconem manifest all 628 Potree leaves qualify (337 × 1.7, 291 × 1.8, all `.bin`).
- **`/stream` Potree roots report `extras.native`** (version, encoding, origin), which the aggregate
  reads from the child root it already fetches.
- **Viewer, 3DTRjs mode: *Native Potree leaves*** (`?native=true`). A plugin
  (`lib/nativeLeaves.ts`) mounts a `PotreePlugin` child renderer per visible Potree leaf, sharing
  the mosaic's cache and queues. Hide, tint, point size and raycast picking work on native points.
- **Measured:** identical nodes, points and placement to `/stream` at normal error targets
  (Geghard, six Angkor Thom clouds). At 0.25 px, native kept refining to 3.7 M points while `/stream`
  stopped at 1.7 M: under 3DTRjs, `/stream` Potree never passed level 3, its first child-subtree
  boundary. That is a separate `/stream` bug, logged in docs *Meta-tilesets*.

### Noted — 2026-10-20 (spec direction)
- glTF#1809 (Draco point compression) closed as superseded by `KHR_meshopt_compression`; Cesium's
  benchmark puts meshopt point GLBs at 1.01 GiB vs 1.19 GiB for `.pnts`+Draco on 313 M points, same
  load time. Confirms `/stream?transform=meshopt`; follow-ups in docs *TODO → Spec direction*.
- 3D Tiles 2.0 will be a set of glTF 2.1 extensions (3d-tiles#803, CesiumGS/glTF `3d-tiles-2.0`
  branch); `3DTILES_georeference` covers local → ECEF via a tangent plane, which is what the
  `&lon/&lat/&alt/&heading` placement already computes.

### Added — 2026-10-01 (open data sources)
- Three new committed sets, all in the *Open data* mosaic: `cities` (swisstopo, 3D BAG, PDOK, PLATEAU
  Japan, Helsinki, 12 more CRAIG meshes), `esri-3d` (nine Living Atlas integrated meshes as 3D Tiles,
  two I3S layers) and `openheritage3d` (ten Potree 2.0 heritage scans, licences per entry).
- Looked at and NOT added, with why (docs: Meta-tilesets): OpenTopography (per-dataset Potree viewers
  are per-job and gone; only four sample EPTs persist, and the server reads no EPT), Cesium ion (no
  public search API; Google/OSM/Bing assets need a token per request), Google/Bing 3D (global
  tilesets would draw over everything — they stay terrain choices), city-model ledgers (awesome-citygml,
  TU Delft 3D open cities STAC: CityGML/CityJSON downloads, no streamable tilesets).

### Changed — 2026-10-01 (lab controls feel · loading knobs · point controls on mixed mosaics)
- **Potree lab:** inertia slider (0.05 s default instead of 3DTRjs's 0.15 s), double-click to pivot
  and zoom with every control scheme, and loading knobs (parallel downloads, parses per frame, tile
  cache) with live queue/cache readouts in the HUD.
- **Point controls** apply to any tileset holding points, whatever the preset's type (the *Open data*
  mosaic is `mesh` but holds 113 COPC clouds); Cesium's style size is now the floor under attenuation.
- **Point clouds default to 2 px SSE** (was 4) in both renderers: a Potree root's spacing otherwise
  only refined below ~1 km.
- `iconem-open` is labelled **demo** (© Iconem, shared for demos), not public.

### Added / Changed — 2026-09-18 (debug cells · point controls · two pills · lab controls · external open)
- **Debug select** replaces the debug checkbox: **cells + dataset roots** draws the loaded tileset's own
  declared tiles (a mosaic's quadtree cells by depth, dataset roots in white; `lib/mosaicOutlines.ts`,
  both renderers); **all tiles** is the renderers' full debug view.
- **Point-cloud controls** in the sidebar for both renderers: point size, adaptive sizing (Cesium
  attenuation; 3DTRjs world-space size from the tile's geometric error), and eye-dome lighting +
  strength on Cesium.
- **Aggregate pills** are now two: *Iconem — all formats* first, then *Open data* (new `open` set:
  RESOURCES.md + Aerometrex + flai + Vexcel, 145 datasets). *Iconem — public* (new `iconem-open` set:
  Angkor + Geghard) stands in where the Iconem manifest is absent. The Angkor / Mes Aynak / per-format
  pills are gone — the picker does that.
- **Picker:** the *in view* list opens by default; the colour mode colours markers only; **⧉** opens a
  dataset alone in a new tab (potree lab for Potree, the 3DTRjs viewer otherwise).
- **Potree lab:** a **controls** select — EnvironmentControls, GlobeControls or three's OrbitControls
  (`?controls=`).
- **3DTRjs:** double-click and fly-to-sphere keep the camera upright (local up, or north when looking
  straight down) instead of three's default +Y roll.

### Added / Changed — 2026-09-17c (per-dataset snap · cell default · in-place picker · Vexcel · Esri · Mapterhorn default)
- **`&snap=`** on `/aggregate` snaps **each dataset separately**. Each leaf gets its own translation
  along the local up, computed server-side from the dataset's own top geometry against Mapterhorn.
  - New modules: `packages/core/dataset-ground.js` (shared with the viewer) and
    `packages/core/terrain.js` (Terrarium in Node, WebP via WASM).
  - Mes Aynak's seven captures: +3.2 to +6.5 m. The viewer's snap button now uses this on mosaics;
    snapping the mosaic as one tileset was why "Mes Aynak multi" did not snap.
  - Ground bins are now **8 × 8** (were 12 × 12).
- **`bv=cell` is the default.** Group tiles are their quadtree cells. `index.json` rows now carry
  `cell` and `depth`; the hover card and picker show where each dataset's root sits.
- **Picker changes no longer reload the mosaic.** The renderers keep the unfiltered tileset and hide
  datasets in place by their tile-metadata `id`.
  - Cesium: `tileVisible` sets `model.show` and `model.color`.
  - 3DTRjs: `scene.visible` and the materials.
  - Rapid clicks no longer lose changes while the index loads.
- **Picker controls:**
  - **colour** `format | provider | dataset` colours the markers and the data (one colour per Mes
    Aynak capture);
  - **provider pills** show or hide markers;
  - **bounds** and **snap** are segmented controls;
  - switching a format off removes its markers instead of greying them.
- **Vexcel:**
  - 10 Australian collections in a `vexcel` set and in `world` (55 datasets);
  - `/proxy` injects `VEXCEL_API_KEY` server-side and strips it from every URL it returns;
  - the server reads machine-local secrets from the gitignored `.local/tile-server.env`;
  - `requiresEnv` hides the set where the key is missing.
- **CRS placement:** `georefFromCrs` builds a **1 m trihedron** through proj4 instead of a plain
  ENU frame, keeping grid convergence and scale. The COPC offline converter uses it too.
- **Viewer defaults:**
  - **Esri World Imagery + labels** basemap in both renderers;
  - terrain **Mapterhorn (auto)**: quantized mesh in Cesium, Terrarium in 3DTRjs;
  - Re:Earth's z0 ellipsoid tile returns HTTP 500, so it is substituted;
  - 3DTRjs fly-to is north-up.
- **Aggregate Builder:** importing a tileset keeps its hierarchy (Angkor: 18 groups, 23 datasets,
  depth 8), with Flatten / group-by options.
- **Potree lab:** choosing a dataset in the select actually loads it (lil-gui `options()` dropped
  the change handler).
- **Desktop:** exports run either in the tile-server or as a CLI subprocess (allow-listed scripts,
  cancel, output tail, chained pack step).

### Added / Fixed — 2026-09-17b (terrain · snap · bounds · export options · providers · 3DTRjs findings)
- **Terrain:**
  - Added Mapterhorn in three forms: Re:Earth **quantized mesh (ellipsoidal)**, Re:Earth Terrarium
    (ellipsoidal) and mapterhorn.com Terrarium (sea level), next to the AWS Terrain Tiles, in both
    renderers.
  - Cesium's raster provider now falls back to the nearest available ancestor tile.
  - The docs explain the datum: 3D Tiles are ellipsoidal, and sea-level DEMs are off by the geoid
    undulation.
- **Snap to ground reads the dataset's own geometry.** It decodes the root content (glb/b3dm/pnts),
  bins it 12 × 12 and takes each bin's 10th-percentile height as the ground; the Z offset is the 70th
  percentile of terrain − ground. Both renderers now agree exactly: Geghard −53.5 m on Mapterhorn
  ellipsoid, 88/88 bins, i.e. the dataset floats ~55 m high. Picking remains as the fallback for
  compressed content.
- **`&bv=cell` and `&bv=box`:** groups bounded by their actual quadtree cells (geodetic 2×1 or
  web-mercator, widened only where a dataset pokes out), or by ENU-oriented boxes. Angkor pills for
  both.
  - **Fixed:** the geodetic cell key re-encoded the hemisphere bit and dropped the finest longitude
    bit, so cells were twice as wide as their key said.
  - Nesting tests now cover cell and box containment, plus a 2,000-point `cellAt` → `cellBounds`
    round trip.
- **Providers and attribution** on every dataset:
  - carried in index rows and tile metadata, and set in manifests and code sets;
  - the viewer shows "Data: …" credits for what is on screen;
  - the `world` set now includes the 12 Aerometrex cities (45 datasets), credited.
- **Aggregate Builder:**
  - several sources at once, with provider/set/format chips and a tag filter;
  - provider metadata end to end;
  - windowed tree;
  - tested on all 692 Iconem datasets (660 rows in ~100 ms; export of 660 datasets in 2–6 ms).
- **Export:**
  - `keepImplicit` (copies subtrees and templated tiles);
  - `method: "convert"` (the per-format offline converter, with its options);
  - `pack: ["3tz", "3dtiles"]` via the new `packages/convert/pack.js`;
  - CLI `--keep-implicit --pack`;
  - the desktop card gains method/option controls, a live "equivalent CLI" block, and links to the
    docs, the middleware home and the demo viewer (`?load=`).
- **Fixed: fly-tos lost at start-up in both renderers.**
  - Cesium dropped a fly-to issued before the viewer existed.
  - `App`'s renderer-switch reload also ran on mount and re-framed the whole tileset.
  - Cesium's preset fly-to now **looks at** its point (it used to look `height` m north of it).
- **Found: 3DTRjs `PotreePlugin` fails on every Potree 1.8 cloud** (attribute objects; 95% of
  Iconem's clouds). The lab's vendored loader carries a local patch. COPC and BROTLI Potree 2.0 are
  unsupported upstream, so COPC keeps going through `/stream`.
- **Upstream research, the ADD skip:**
  - It is a 3DTRjs **v0.5.1 regression** (#1673).
  - CesiumJS avoids it (`meetsScreenSpaceErrorEarly` returns early for implicit/tileset-content
    parents).
  - It is not reported yet. Draft issue:

    > **Traversal: implicit ADD tilesets render nothing at distance — the ADD-parent error skip
    > applies to SUBTREELoader's content child (regression in 0.5.1).** Load an implicit tileset with
    > `refine: "ADD"` (e.g. a point cloud) and move back until the root's SSE ≤ `errorTarget`: nothing
    > renders. `markUsedTiles` (traverseFunctions.js, #1673) skips a child when
    > `error × parent.geometricError / child.geometricError ≤ errorTarget`, and
    > `SUBTREELoader.expandSubtree` moves the root content into a clone with the *same* geometric
    > error under an unrenderable parent, so the ratio is 1. Suggested fix, as CesiumJS does: apply
    > the skip only when the parent has renderable content.

### Added — 2026-09-17 (export to folder · aggregate builder)
- **Added: export any tileset to a local folder.** `POST /export` on the tile-server, `3dtiled export`
  on the CLI, and an *Export to a folder* card in the desktop app. It crawls the URL, so `/stream`,
  `/convert`, `/tiles`, `/aggregate`, `/proxy` and remote 3D Tiles all work.
  - The output is a static, self-contained tree: relative uris, implicit tilings expanded (depth-capped
    via the new `implicit-to-explicit` `maxLevels`), sharded tile folders, and failures listed in
    `export-report.json` after retries.
  - `GET /export/{id}/files/…` previews the copy.
  - Writing to disk needs `TILED_ALLOW_EXPORT=1`, which the desktop app sets, and answers loopback
    clients only.
  - Verified: Geghard via the desktop UI (48 files in 5.3 s), Geghard and Brooklyn via the CLI (both
    copies render from a static server), and a proxied Aerometrex mosaic over HTTP. The Electrobun
    build succeeds.
- **Added: Aggregate Builder (`/builder`, 🧱 in the viewer's top bar)**, pure React + shadcn with no new
  dependencies.
  - Layout: a library of datasets (server sets, or any URL; fuzzy search), a drag-and-drop tree with
    groups, and an inspector for name, date, notes, custom metadata, refine, and display mode
    (`all` / `latest` / `first`).
  - Undo/redo, autosave, and project import/export.
  - Exports a 3D Tiles 1.1 `tileset.json` (sphere unions, GE doubling, tile metadata) or an aggregate set
    manifest.
  - **Preview in viewer** posts an in-memory draft (`POST /aggregate/draft`, 50 drafts, 24 h) and opens
    it through the viewer's new `?load=<url>&fly=<lon,lat,height>` start parameters.
  - Drafts also get `index.json` and the picker's filters. 62 self-checks cover the tree operations and
    export.

### Added / Fixed — 2026-09-16d (open sets · proxy · terrain · snap · 3DTRjs implicit fix)
- **Added: `set=flai`**: 113 national open-LiDAR campaigns from flai-ai/open-lidar-data as COPC
  overviews; all place and none fail. They are generated from the flai README by
  `scripts/flai-open-lidar-set.mjs`.
- **Added: `set=aerometrex`**: 12 US city meshes through `/proxy`. Committed public manifests now
  live in `packages/tile-server/aggregate-sets/`; entries may carry `proxy`, `crs`, `licence` and ISO
  date intervals.
- **Corrected: the "missing tileset-aware proxy" was never missing.** `/proxy` already rewrites child
  URIs; Brooklyn's 1,003 tiles stream through it. The docs said otherwise and are fixed.
- **Added: `/stream …&crs=EPSG:<n>`** for COPC/Potree files that declare no CRS. `core/geo.js` gains
  definitions for 15 national grids plus UTM rules (`crsDefinition`).
- **Added: dataset names in the 3D Tiles output.** Aggregate leaves carry 3D Tiles 1.1 tile
  metadata (class `dataset`).
- **Added: build timings in `asset.extras.build`** (`childRootsFetched`, `fetchMs`, `treeMs`).
  Iconem: a cold build fetches 692 roots in 10.8 s and builds the tree in 16 ms; a warm rebuild in
  another scheme takes 257 ms end to end.
- **Added: an *Angkor — 23 sites (regions)* preset** (`bv=region`); it renders in both Cesium and
  3DTRjs.
- **Docs:** a step-by-step account of how a mosaic is built, and why the output is an explicit
  quadtree with no height split.
- **Fixed: 3DTRjs showed nothing for implicit point clouds at normal distances.** This is an upstream
  traversal bug (the ADD-parent skip ignores unrenderable parents); `ImplicitAddRefineFixPlugin` works
  around it.
- **Fixed: 3DTRjs preset fly-tos were lost about half the time**: `flyToCity` reached the in-Canvas
  scene before it mounted. Such calls are now queued until the scene exists.
- **Added: Terrarium terrain** (open AWS tiles) in both renderers. Cesium gets it through a custom
  heightmap provider.
- **Added: ⤓ Snap to ground** in both renderers: 9 × 9 top-surface vs terrain samples, 80th
  percentile, two passes. On Geghard the renderers agree within 5 m.
- **Added: ✺ potree lab button** in the top bar. The lab gains a `tileset` mode (any URL, e.g. an
  aggregate), COPC input and `#crs=`.
- **Added: `scripts/build-3dtr-master.mjs` + `npm run dev:3dtr-master`**: the whole viewer on a
  from-source 3DTilesRendererJS build, with a Windows fix for upstream's library build. Verified at
  `70847eb`.
- `window.tiles3dtr` exposes the 3DTRjs renderer for inspection, like Cesium's `window.viewer`.
- The repo now pushes to both `jo-chemla/3dtiled-to-3dtiles` and `iconem/3dtiled-to-3dtiles`
  (`origin` has two push URLs).

### Added / Fixed — 2026-09-16c (aggregate picker · dates · regions · 3DTRjs markers)
- **Added: a dataset picker** for loaded mosaics. It lists what is on screen, grouped by platform
  scene, with per-dataset checkboxes and capture dates. Per-site **latest** and **all** buttons cover
  diachronic series (Mes Aynak) and multi-part sites (Venice). It also has format chips derived from
  the index, a global *latest only* switch and a capture-date range. Every action is a URL param, so
  the view stays one shareable tileset.
- **Added: `/aggregate` params `&hide=<id>`, `&latest=1`, `&from=` / `&to=`, `&bv=region`.** Each
  dataset has a stable `id`. `latest` keeps the newest capture among datasets on the same ground
  (geometric test, mixed date precision handled); on the Iconem set it keeps 625 of 660. `bv=region`
  bounds quadtree groups with lon/lat/height regions, verified to enclose every descendant.
- **Added: capture dates.** The share-link script records the platform `date`, or parses Iconem names
  (`_dYYYYMM`, `YYYY-MM`, bare years within 1990–2035; the `_p` processing date is ignored), along
  with project, scene and asset ids: 399 of 692 datasets are dated. `index.json` returns `id`, `group`
  and `date`.
- **Added: hover cards on markers** (name, scene, project, format, date, size) instead of the native
  canvas tooltip. Cesium hover now uses `drillPick`, so markers under already-loaded data still
  respond.
- **Added: markers in 3DTRjs**: one `THREE.Points` layer with the 10%-of-viewport hand-off in the
  vertex shader, screen-space hover/click and a fly-to. The 3DTRjs overlay plugins drape onto
  surfaces, so they don't fit this.
- **Added: typo-tolerant dataset search** ("mes aynek 2011", "venezzia"), and an *Iconem — latest
  captures* preset that flies to Mes Aynak.
- **Fixed: 3DTRjs flung worldwide mosaics off the globe.** Their Earth-centred root sphere looked like
  local, unplaced content, so the viewer re-anchored it to the local frame. Planet-sized spheres are
  now treated as global.

### Added / Fixed — 2026-09-16b (Potree 1.8 · aggregate search + markers)
- **Fixed: every Potree 1.8 dataset rendered nothing.** 1.8's `pointAttributes` are objects with a
  `size` field; the decoder read `byteSize`, so the point stride was `NaN` and every node decoded to
  zero points — the root tile 404'd ("no such node") and only the bounding sphere showed (e.g.
  Quéribus). Sweep of 60 Iconem Potree datasets: 27/60 → **60/60** (all 33 1.8 ones fixed). Affects
  both `/stream` and the offline converter. Unknown attribute sizes now throw instead of silently
  producing empty tiles.
- **Added: `/aggregate/index.json`** — one row per placed dataset (name, project, scene, format,
  lon/lat/height, radius) plus unplaced/failed, sharing the tileset's selection and cached mosaic.
- **Added: search box + dataset markers in the demo app** for any loaded mosaic: accent-insensitive
  dataset search plus OSM place search (Photon), and fixed-size format-coloured markers on the
  ellipsoid that hide once a dataset spans >10% of the viewport (per-point
  `DistanceDisplayCondition`); hover names, click flies. Cesium only for markers.
- **Changed: worldwide mosaics get an Earth-centred root sphere** when it is tighter than the greedy
  union (Iconem: 9 526 → 6 401 km).
- **Changed: Iconem pills only appear when the server has the set**, replacing the "(local)" suffix;
  Angkor demo entries carry distinct names ("PhnomKulen 02-1 OuThmorDab" instead of four
  "PhnomKulen").

### Added / Fixed — 2026-09-16 (Iconem share links · point colours · Potree lab · 0.5.2 · aggregate pill)
- **Ran the share-link script against production:** 692 `single-meta-tileset` links created (658
  Potree, 17 3D Tiles, 17 COPC) across 139 projects, 0 failures; a second run reused all 692 and
  created none. Every sampled link is public with CORS; COPC links answer range requests (`206 LASF`).
  `?set=iconem` mosaics them: 692 children, 0 failed.
- **Confirmed the COPC container finding empirically, not just from source.** In one project, COPC
  share A's token reads COPC file B (`206 LASF`), because a `las` share's container is the project.
  Blob names are UUIDs and nginx drops client query strings (no listing), which limits practical
  exposure, but a COPC link is still not scoped to its own file.
- **Fixed: every point cloud rendered washed out.** glTF `COLOR_0` is linear; all point writers wrote
  raw sRGB. Found by rendering Geghard through 3DTRjs's `PotreePlugin` (correct colours) and through
  `/stream` (pale) side by side. Colours are now linearised on write via a 16-bit table in the core
  writer, the offline COPC writer, and the `.pnts` upgrader (which also moves to normalized uint16 so
  linear shadows don't band). Splat centroids, already linear, opt out. 11 unit checks. `/convert`
  cache keys gain an output version so pre-fix conversions are rebuilt instead of served forever.
- **Fixed: the Angkor mosaic loaded nothing.** Iconem's site tilesets declare geometric error √3 for
  ~240 m sites; the reference tile copied it and every group doubled from there, so nothing refined
  beyond ~100 m. The reference tile's error is now `max(tileset GE, root GE, bounding radius)`.
  Verified in the demo app: sites load at Angkor Thom from 1.8 km.
- **Fixed: datasets without a georeference polluted mosaics.** Their centre is the Earth's core, so
  they landed in arbitrary cells and inflated the root past the planet's radius. Now excluded and
  listed in `asset.extras.unplaced` (32 of 692 on the Iconem set). An aggregate with nothing placeable
  answers `422` with the lists and a placement hint instead of `500`.
- **Added: `/aggregate&format=potree|copc|3dtiles`**: per-format variants of one mosaic (Iconem: 660
  all, 17 3D Tiles, 628 Potree, 15 COPC).
- **Added: 🧩 Aggregate pill in the demo app**: world / open data / Angkor (both nestings, PhnomKulen
  filter) and the four Iconem variants; Angkor presets fly close enough for sites to load.
- **Changed: viewer on `3d-tiles-renderer` 0.5.2** (was 0.4.28). Typecheck, build and point-cloud
  rendering verified. Splat rendering is identical on both versions under headless GL (A/B tested by
  reverting to 0.4.28), so the upgrade is neutral there, but splats remain unverified on a real GPU.
- **Added: `/potree-lab`**: one dataset at a time with 3DTRjs's unreleased `PotreePlugin` and
  `PointCloudEffectsPlugin` (vendored at a pinned commit, Apache-2.0): adaptive point size, shapes,
  eye-dome lighting, debug colours, plus a `stream` mode rendering our `/stream` output through the
  same effects for comparison. Iconem datasets are listed from the local manifest, served to loopback
  clients only. Finding: per-tile point sizing from geometric error is not enough for additive
  tilesets (ancestors draw blobs), so passing density down to plain 3D Tiles needs Potree's per-point
  active-node scheme, which our implicit `(level,x,y,z)` keys could drive (not built).
- **Added: `cdp-screenshot.mjs --print-eval`**, used for every headless check above.

### Added / Fixed — 2026-09-12 (aggregate demo sets · truncation reasons · native file picker · packaging)
- **Added: `/aggregate?set=opendata|angkor|world`** — curated demo mosaics of real, public, key-less
  tilesets, defined server-side so the viewer, docs and desktop app share one list instead of three
  copies drifting apart. `GET /aggregate/demo.json` indexes them; `?set=` composes with `?url=`.
  `opendata` is the ten datasets from 3D Tiles' own `RESOURCES.md` (four continents, and all three
  `boundingVolume` kinds — `region`, `box`, `sphere`); `angkor` is Iconem's campaign as **23
  individual site tilesets**; `world` is both. All 33 probed before being added; 33/33 reachable.
- **The Angkor set is the partitioning proof.** The sites are not uniformly spread — 19 inside the
  Angkor park, four at PhnomKulen ~30 km north-east — and nothing tells the aggregator that; it sees
  23 bounding spheres. It splits them at the root anyway, and the innermost Angkor group it forms is
  Bayon + Baphuon + Phimeanakas, i.e. exactly the monuments **inside Angkor Thom's walls**. Root
  fanout 23 → 2, depth 8 geodetic / 7 mercator. Against the hand-authored merged root in the
  explorer: same 23 datasets, **max fanout 23 → 8**, costing 3 levels of depth.
- **Fixed: `/stats` said “truncated” without saying why.** Three budgets can stop a walk and the fix
  differs for each, so the response now carries `truncatedBy: ["nodes"|"depth"|"external"]` plus the
  `limits` actually applied, and `&maxExternal=` is tunable (was a hidden constant of 64). This was
  not cosmetic: **RAD Coit reported 2 296 nodes under a 20 000-node budget** and the reason was
  invisible — it had exhausted external-tileset refs at 64, not nodes. `/aggregate` mosaics hit the
  same cap, being made of external refs.
- **Answered with data, not guesses: the small tile counts are mostly real.** LCC Big Mirror → 3
  tiles, `truncatedBy: []`, `maxFanout: 1`. RAD Tastier → 11 tiles is a genuinely small 500 k-splat
  scene. Only RAD Coit was misleading, per the item above.
  **Correction (same day):** an earlier version of this entry explained Big Mirror as *"LCC is not an
  octree, so the adapter emits a LoD chain"*. That is wrong. LCC **is** hierarchical — `index.bin`
  packs each **Unit** as a grid cell, and the adapter emits *root → one child per Unit → a REPLACE
  LoD chain per Unit*, so root fan-out is the Unit count. Big Mirror is a **single-Unit** capture.
  Guan Temple (11.4 M splats) through the same adapter: **155 nodes, fan-out 41, depth 4**.
- **Added: explorer depth cap, external cap, Reload all, and demo presets.** The depth cap doubles as
  a display control — capping at level 8 keeps a deep tileset's top structure legible instead of
  burying it under 4 000 leaves. Options apply to newly added tilesets and **Reload all** re-walks
  the rest, rather than auto-refiring N remote walks on every dropdown change.
- **Added: a `⌗ hierarchy` button in the viewer top bar** that forwards the currently-loaded tileset.
  It sends the *resolved* URL, not the input field: in `raw url` mode the field holds a bare dataset
  (`…/cloud.js`), which `/stats` cannot walk — only the wrapped middleware URL can be.
- **Fixed: two explorer labels.** `?set=` mosaics showed `aggregate ×?` (nothing to count, since the
  set expands server-side) and a UUID filename showed raw; both now resolve to something readable.
- **Added: a native file picker in the desktop app** — File… / Folder… over RPC to the main process.
  It must be the main process: a webview `<input type=file>` yields a sandboxed `File` with no real
  path, and the middleware needs a filesystem path. Two buttons because tree formats are a folder and
  single-file formats are a file, and one Windows dialog cannot offer both. Construction is guarded
  so the same bundle still renders outside an Electrobun host (the buttons hide).
- **Packaging now works, and the blocker was upstream.** Electrobun **2.0.1 (current stable) cannot
  package on Windows**: it pins cottontail 0.5.0, whose windows-x64 release ships `cottontail.exe`
  but not the `cottontail-core` its own build step copies → `CopySourceMissing`. Pinned
  `2.0.2-beta.20` (cottontail 0.7.0-canary.2), and verified **both `dev` and `build`** on it —
  producing `3D Tiled-Setup.exe`, a 20 MB installer zip and an update bundle. Also: the build must
  run from **PowerShell, not MSYS**, where `tar` reads `C:\…` as a remote host.
  Signing is configured but **off by default and unverified** — no certificate in this repo.
- **Fixed: a HiDPI regression I had introduced.** Widening the desktop container from 720 px to
  1000 px re-broke the documented Windows clipping — on a 1120 px window at 150 % scaling the right
  column, including the new Browse buttons, was simply never on screen. A plain-browser preview
  cannot reveal this (no DPI mismatch); only running the real app did. Reverted, with the constraint
  written into the CSS so it does not get "improved" again.

### Added / Fixed — 2026-09-11c (geodetic nesting · hierarchy explorer · desktop library · Potree write-up)
- **Added: `/aggregate&nest=geodetic`, and the distinction it exists to make.** "Morton order" and
  "web-mercator quadtree" are not the same thing: Morton (Z-order) is an *addressing* scheme —
  interleave a cell's x/y bits — and says nothing about the projection. Bing's quadkey is the base-4
  Morton code of a **web-mercator** cell; 3D Tiles implicit tiling (and therefore Cesium) subdivides
  the **root bounding volume in its own coordinate space** — for a `region`, "`x`, `y`, and `z` refer
  to `longitude`, `latitude`, and `height`", bisected arithmetically — i.e. a **geodetic** quadtree
  (Cesium's `GeographicTilingScheme`, 2×1 cells at level 0) merely *indexed* with Morton codes. So
  Cesium's Morton order is **not** a mercator quadtree. Both schemes are now offered (`mercator`
  stays the `auto` default; `geodetic`/`morton`/`implicit`/`cesium` selects the other), and every
  group and dataset carries an `extras.cell` breadcrumb (`scheme`, path `key`, `level`, `morton`) so
  "why is this grouped here" is answerable from the tileset alone.
- **Fixed: `/aggregate` silently lost more than half its children at scale.** Firing all children at
  once with a plain `Promise.allSettled` is fine for 12 and broken for 500: a 500-dataset mosaic came
  back with **232 datasets and 268 bare `fetch failed` entries** — still answering `200`, because
  failed children degrade into `asset.extras.failed` by design. It looked fine and was missing half
  the world, and the survivors varied run to run, so the tree was not even reproducible. Child
  fetches now run through a **16-way pool**: 500/500, identical tree cold and warm.
- **Fixed: flat `/aggregate` roots violated the decrease-on-refine rule.** The flat root took
  `max(child GE)`, tying it to its largest child so both became selectable at the same SSE. Now ×2,
  matching what the nested path always did. Caught by the new test's monotonicity assertion.
- **Added: mosaic caching with a day-scale TTL** (`&ttl=`, default 86 400 s), keyed on the exact child
  set plus scheme; each child's fetched root is cached the same way, failures at 60 s so one dead host
  cannot pin a degraded mosaic for a day. `&ttl=0` bypasses the cache **in both directions** (an
  earlier pass skipped only the write, which still served stale data — the one thing the flag exists
  to prevent). Measured at 500 datasets: cold build ~156 ms (loopback, dominated by the N
  round-trips), tree build **2.4 ms**, root fanout **4**, depth 10.
- **Added: `scripts/debug-aggregate-nesting.mjs`** — 19 assertions over synthetic children served from
  a throwaway localhost server, so it is reproducible and host-independent: flat/mercator/geodetic
  shapes, Paris-groups-apart-from-Rome, country-scale-stays-shallow, GE monotonicity, cache-state
  independence, and the 500-dataset scale run. It found both bugs above.
- **Added: a React/shadcn hierarchy explorer** (`apps/viewer/hierarchy.html`, served at `/hierarchy`)
  over `/stats` — the multi-tileset counterpart to the server's own single-tileset page. Top-down
  tidy trees (`d3-hierarchy`) plus **overlaid** per-level charts for breadth, leaves and
  geometric-error distribution, a comparison table, and content-sample panels. Layout comes from d3,
  drawing does not: links are concatenated into one `<path>` and nodes batched **one path per depth
  level**, so a 4 000-node tree is ~20 DOM elements and several fit on screen at once. Hue identifies
  the tileset across every chart; lightness encodes depth. It is a **separate Vite entry**, not a
  route in the main app — confirmed by the build, which emits a 25 kB `hierarchy` chunk with no
  Cesium/three/Spark. Truncated walks are badged "hit node budget" so a budget cap never reads as a
  shallow tileset.
- **Added: desktop app — Library and Samples tabs.** Library tracks datasets as *source + options*
  (not a built URL, so entries stay re-editable), with a cached `/stats` check per row; budget-capped
  walks render as `≥N … (node budget reached)` in amber rather than as fact. Refresh is **sequential
  by design** — it fans out to arbitrary third-party hosts, the same unbounded-concurrency trap
  `/aggregate` just fixed. Samples ships a real public dataset per format (COPC, Potree, SOG, LCC,
  RAD, I3S) with origins credited. Row icons are generated **format glyphs, not thumbnails** — a real
  preview would mean a hidden Cesium view per row. Docs/viewer links resolve local-first: env var →
  reachable localhost → public deployment.
- **Docs: the Potree 1.x `.hrc` truncation bug is now written up in the format reference**, not only
  the changelog — chunk trees, why **boundary nodes** are the only edge between chunk generations, and
  why a re-entry guard that returns an empty list truncates a *lazy* walk at `stepSize − 1` with no
  error at all (Geghard: level 4 against a real depth of 11). New pages: **Meta-tilesets**
  (`/aggregate`) and **Hierarchy explorer** (`/stats`).
- **Docs: transform-gizmo future work.** A free 6-DoF gizmo that bakes back into the
  `&lon/&lat/&alt/&heading/&scale` params, with WilliamLiu's **3DTiles-Inspector** credited as the
  closest prior art (same interaction; the difference worth keeping is ending at a *stateless URL*
  rather than an edited tileset), plus the two traps: composing on top of each adapter's up-axis flip,
  and origin-vs-centre anchoring.

### Added / Fixed — 2026-09-11b (aggregate spatial nesting · stats content sampling · Bing raster basemap)
- **Added: `/aggregate` spatial auto-nesting** (`&nest=auto`, on from 8 children). A flat root is fine
  for a dozen datasets and wrong for 500: every child sat directly under the root, so the moment the
  root refined, all 500 child `tileset.json` were candidates. Nesting builds a **web-mercator
  quadtree** from nothing but each child's root bounding sphere — the only thing knowable without
  opening the datasets — the same idea as 3D Tiles implicit tiling and Bing's quadkeys. Each dataset
  is placed at the **deepest level whose cell still comfortably contains it** (4× slack), so a 200 m
  scan lands in its city cell while a country-wide dataset stays shallow and is never split; the trie
  is then path-compressed, giving continent → country → city only where datasets actually diverge.
  Culling does the work at render time, but the **geometric error is what stops the fetch**: a group's
  GE is 2× its children's (also satisfying the spec's monotonic-decrease rule), so from a world view a
  site-sized group subtends a fraction of a pixel and is never traversed. Verified with 28 datasets
  worldwide — root fanout 28 → 4, depth 8, 20 groups, Paris nesting as Eiffel+Louvre (r≈2 km) →
  Sacré-Cœur (3 km) → Versailles (10 km), GE strictly monotonic. `&nest=0` restores the flat root.
- **Added: `/stats` content sampling** (`&sample=N`) plus `leafNodes`, per-level `leaves`, and
  `maxFanout`. The sampler picks N content tiles **stratified across depth** (leaves *and* intermediate
  nodes) and parses **only the GLB JSON chunk** — primitive counts, extensions, texture MIME types and
  compression are all declared there, so no Draco/meshopt/SPZ decode is needed. Off by default; the
  rest of the walk still reads nothing but tileset JSON and subtree buffers. Verified across content
  types: Potree → points, no triangles; Bing → 512 triangles / 1536 vertices / JPEG, exactly the globe
  shell's 16×16×2 grid; WL Elevator → ~24.7 k splats/tile with `KHR_gaussian_splatting` +
  `_compression_spz_2` + `KHR_materials_unlit` + `EXT_splat_opacity`.
- **Changed: the Bing globe shell now defaults to Bing's own raster tiles.** Low zoom was never a gap
  in `tf=3dv4` — it is a different product: Bing Maps itself draws imagery-on-terrain there and only
  switches to photogrammetry around z13. Those raster tiles are keyless, quadkey-addressed, and on the
  **same host** as the mesh, so the shell now matches what it hands over to. `&basemap=osm` and any
  `{z}/{x}/{y}` / `{q}` template remain available; attribution resolves from the *requested* basemap.
- **Fixed: two dead viewer splat presets.** The 3DGS-plugin repo renamed its samples
  (`data/gaussianSplat1|2` → `Elevator-3dtiles` / `SvirnasAlyt-3dtiles`); both preset URLs had been
  404ing. Found by the new `/stats?sample=` reporting HTTP 404 for every sampled tile.

### Added / Fixed — 2026-09-11 (Bing low-zoom globe · desktop app · L-GSC docs · branch consolidation)
- **Added: `apps/desktop`, an Electrobun companion app** that runs the tile-server **on-device** and
  turns a dataset (local path or URL) into a paste-ready 3D Tiles endpoint — the "companion app"
  roadmap item, previously reshaped into `3dtiled serve`. Framework choice was constrained: Tauri
  needs a Rust + MSVC toolchain this machine lacks, Electron would add a ~200 MB dependency to a
  monorepo whose CI runs `pnpm install` on every build, and Vercel's Native SDK compiles to Zig with
  **no webview and no JS runtime**, so it cannot host the existing web UI at all. Electrobun is
  webview-based with official Windows 11 / macOS 14 / Ubuntu 24.04 support. `apps/desktop` is
  **excluded from the pnpm workspace** so `--frozen-lockfile` installs stay untouched. An
  already-running 3dtiled server is *adopted* rather than duplicated; the Cesium preview is served by
  the existing `scripts/static-server.mjs` so it is a plain `http://` page.
- **Added: Bing Maps 3D low-zoom globe shell** (`bing-globe.js`). Bing's `tf=3dv4` mesh does not exist
  above face-local **level 12** — measured, not assumed, with the new
  `scripts/debug-bing-coverage.mjs` (levels 0–11 return 0-byte bodies; level 12 returns a 155 KB GLB
  over London). Twelve empty levels means every zoomed-out view of `/bing/tileset.json` was blank.
  Tiles with no Bing mesh at/above `&globe` (default 11) now carry a basemap-draped ellipsoid patch;
  because a Bing face-local `(level,x,y)` **is** the global mercator tile at `(level+1)`, the raster
  lookup is 1:1 — no resampling, no reprojection. `REPLACE` refinement hands over to real mesh where
  it exists and keeps the shell where it never does (oceans), so there is no hole at the transition.
  Deliberately **no tile `transform`** (a transform is inherited by the Bing subtree, whose GLBs bake
  their own ECEF into the glTF node matrix) — absolute ECEF swizzled `(X, Z, −Y)` instead, so
  Cesium's glTF→Z-up `RX(+90°)` restores it. Basemap is a URL template (`&basemap=`,
  `BING_GLOBE_BASEMAP`, default OpenStreetMap, attribution emitted in `asset.copyright`);
  `&globe=off` restores the previous behaviour. Verified in stock CesiumJS with Cesium's *own* globe
  hidden, so all visible geometry came from the tileset.
- **Fixed: `scripts/cesium-harness.html` readiness loop** — `Cartographic.fromCartesian` returns
  `undefined` for a degenerate centre, which a whole-globe tileset genuinely has; the unhandled throw
  killed the loop so `window.READY` never flipped and screenshots timed out despite rendering fine.
- **Added: `KHR_gaussian_splatting_compression_lgsc`** (Qualcomm **L-GSC** v1.0) documented alongside
  `_spz_2`. The rename during review (`..._lgsc` → `..._compression_lgsc`) confirms Khronos treats
  splat compression as an open set of interchangeable children under one base, SPZ being first rather
  than only. The PR is open and README-only, so the JSON nesting/`bufferView` are explicitly *not*
  asserted here, and the codec publishes no benchmark numbers.
- **Changed: WilliamLiu's `3DGS-PLY-3DTiles-Converter` went closed source** — the repo no longer
  resolves; dead links unlinked and the geometric-error model it inspired is now written out in-page,
  since the source is no longer citable.
- **Fixed: README claimed no public deployment.** Docs/viewer/middleware are live via the GHCR images
  behind Traefik. Domains appear only in the README — served artifacts still build every link from
  `DOCS_URL`/`VIEWER_URL`/`REPO_URL`, so the no-committed-domains policy holds where it matters.
  `docs-pages.yml` is now `workflow_dispatch`-only: Pages is not the canonical deployment and is not
  enabled on the repo, so its push trigger failed every run.
- **Repo hygiene:** `main` fast-forwarded to `origin/main`; `t3code/feature-roadmap-exploration`
  merged with main (the `openapi.json` overlap auto-resolved — the roadmap branch expanded `paths`
  while `423f963` touched only `info.description`) and pushed as a tracked remote branch. Five local
  branches plus the remote `stream-cache` were deleted after verifying each held **zero** commits not
  already reachable from `origin/main`.

### Added / Fixed — 2026-08-22 (roadmap batch: potree depth fix · globe placement · Pages docs · /aggregate · /stats+/hierarchy · bench · `serve` CLI)
- **Fixed: Potree 1.x live streaming truncated at hierarchy-chunk depth** (`potree-live.js`). An
  already-loaded `.hrc` chunk returned empty boundaries from `loadOne`, so any subtree walk re-entering
  a loaded chunk root (the level-3 subtree walking through chunk `r` after the root subtree loaded it
  shallowly) never reached the next chunk generation — availability silently stopped at level
  `stepSize−1`. Geghard (302 M pts, stepSize 5) refined to level 4 only; real depth 11+. Boundaries are
  now cached per chunk so later, deeper walks traverse THROUGH loaded chunks. Verified live with a
  client-style subtree BFS (`scripts/debug-potree-depth.mjs`): availability through level 11, deep
  tiles decode, Potree 2.0 unaffected.
- **Added: tileset-level globe placement** — `&lon=&lat=[&alt=][&heading=][&scale=]` on `/stream`,
  `/convert` and `/tiles` `tileset.json` attaches a LOCAL dataset to a real location as a root ENU
  transform composed ON TOP of each adapter's local-upright flip (SOG RX(−90°), RAD RX(180°), LCC
  upright), so up-axis normalization + placement live in the tileset itself and any client (Cesium for
  Unreal/Unity, QGIS, CesiumJS) streams it in place. Own-georef sources win (params ignored + warning).
  `core/geo.js`: `mat4Multiply`, `placementMatrix`, `isEcefPlaced`, `applyPlacement`. Verified in stock
  CesiumJS (`scripts/cesium-harness.html`): lion_takanawa upright at the Eiffel Tower, Cesium's own
  computed lon/lat matching the params.
- **Added: docs static export + GitHub Pages deploy** — `DOCS_STATIC_EXPORT=1` flips `apps/docs` to
  `output:'export'` (repo-name basePath, trailingSlash); search becomes fumadocs' static Orama index
  (works identically in dev); `.github/workflows/docs-pages.yml` deploys on push to main (one-time
  repo setup: Settings → Pages → Source: GitHub Actions).
- **Added: `/aggregate` meta-tileset endpoint** (MosaicJSON/STAC-style) — one tileset whose children
  external-reference N given tileset URLs, bounding spheres derived from each child root
  (box/sphere/region × transform), failures skipped into `asset.extras.failed`. Verified: Geghard +
  placed lion + Marseille in one endpoint, rendered on two continents from the same URL in stock Cesium.
- **Added: `/stats` hierarchy walker + `/hierarchy` visualization** — walks explicit trees, 3D Tiles 1.1
  implicit tiling (`.subtree` decode via new `core` `parseSubtreeBuffer`), and external refs; renders a
  cosmograph-style radial depth/breadth graph + per-level chart/table (light+dark, validated ordinal
  ramp). Doubles as a live-adapter diagnostic — the pre-fix Geghard truncation reads as a ring that
  stops at level 4.
- **Added: reproducible converter benchmark** (`scripts/benchmark-converters.mjs` +
  docs `guide/planning/benchmarks`) — first numbers: potree2 lion 1.01 M pts/s, RAD 0.94 M splats/s,
  SOG 8.3 MB/s (single-core; the WorkerPool tier remains unwired headroom).
- **Added: `3dtiled serve` subcommand** — starts the tile-server and prints the ready-to-paste
  3D Tiles URL (localhost + LAN) for a given dataset, `/stream` vs `/convert` auto-picked, with
  `--lon/--lat/--alt/--heading` placement flags — the local-first "point Cesium for Unreal at it"
  one-liner (covers most of the Tauri-companion idea's value).
- Verification tooling committed under `scripts/`: stock-Cesium harness, CDP screenshot driver
  (real readiness waits, no puppeteer), Pages-emulating static server.

### Fixed — 2026-07-07 (`main`: 3DTRJS wrong up-orientation on repeat Auto-zoom)
- **Root cause**: `frameToTileset` (`apps/viewer/src/components/Viewport/ThreeDTRjsViewer.tsx`) decides
  whether a tileset needs the synthetic ENU anchor (for non-georeferenced local content, e.g. Potree
  "Lion 2.0") by checking whether its bounding sphere — transformed by `tiles.group`'s CURRENT matrix —
  sits near world origin. Sound on the first call (fresh load), but the anchor branch then moves
  `tiles.group` onto the real ellipsoid, so any LATER call (e.g. clicking "Auto-zoom to tileset" again,
  with zero navigation in between) sees that same sphere near the real ellipsoid surface —
  indistinguishable from genuinely georeferenced content — and wrongly resets the rotation to identity
  while leaving the position at the anchor point. Reproduced in every controls mode (Globe/Orbit/
  Environment) since the bug lives entirely before any controls code runs.
- **Fix**: decide (and cache) whether a tileset needs the ENU anchor only once, on the fresh-load call
  (`frameToTileset` now takes an `isFreshLoad` flag), and reuse that cached decision on every later
  re-frame instead of re-deriving it from an already-moved sphere.
- A preceding, separate real bug was also fixed along the way: `GlobeControls`/`EnvironmentControls`
  (from `3d-tiles-renderer`) track a `zoomDirectionSet`/`zoomPoint` pair internally that's only ever
  cleared by real pointer input — after free-navigating far from a tileset and then hard-teleporting the
  camera back (`frameToTileset`), the controls' next tick re-raycast along that stale direction from the
  camera's new position and reoriented around a garbage point. `setControlsPivot` now optionally resets
  that state, used specifically by `frameToTileset`'s hard camera teleport.
- Verified live: Lion 2.0 stays upright across repeated Auto-zoom clicks in all three controls modes;
  real georeferenced content (COPC Autzen) is unaffected across the same repeat-click test.

### Docs — 2026-07-07 (`main`: vitepress theme, sidebar regroup, full MDX conversion, Scalar theming)
- Switched the Fumadocs UI theme to the `vitepress` preset.
- Sidebar reorganized: "Guide" and "Per-format reference docs" are now plain (non-clickable) separator
  labels with their pages inlined; the per-format clusters (3DTiles+glTF, Pointclouds, Mesh/Generic,
  3DGS Splats, Others) are real collapsible folders, open by default; planning/roadmap docs
  (dependencies, TODO, candidate formats, sample data, design log, appendix) live in a new
  "Reference & Planning" folder, collapsed by default.
- Large content reorg/cleanup pass across `guide/`/`references/` — reordered and regrouped CLI usage,
  ambition/supported-formats, related tilers, TODO/future-work, and candidate-source-formats sections;
  moved sections between pages to their more logical home (e.g. the offline-tilers catalogue into
  "Existing tilers", I3S open-data samples into "Sample Data").
- **Converted every `content/docs/*.md` file to `.mdx`** so Fumadocs' `InlineTOC` component (now on all
  large guide/reference pages) actually renders — fumadocs-mdx silently strips all raw JSX/HTML in plain
  `.md` files, which `InlineTOC` needs. Escaped/fixed everything that broke on the conversion: GFM
  `<https://...>` autolinks (MDX's tag-sniffer mis-parses the URL's `/`), same-line
  `<details><summary>...` (MDX's JSX tag-balancer needs `<details>` on its own line before a blank-line +
  fenced-code boundary), a raw `<!-- -->` HTML comment (→ `{/* */}`), and one bare struct-literal-shaped
  brace expression in prose that was valid enough JS to compile but threw `ReferenceError` at build time
  (`stream-sog` parses as a subtraction). Verified with a full production build, not just a parser check.
- Re-themed the embedded (`/docs/api-reference`) and external (tile-server `/playground`) Scalar API
  reference to `theme: 'none'` + a hand-written `--scalar-*` variable set matching the vitepress palette
  exactly (same primary/background/border/foreground values, Inter font) — both now read as the same
  product as the surrounding docs instead of a visually distinct third-party widget.
- Fixed the "Demo Viewer" card on `/docs` (was hardcoded to the API Reference link by mistake) to use
  the expanded `process.env.VIEWER_URL`.
- Removed two orphaned early-prototype scratch files (`ref-convert-core.js`, `ref-gsplat1.json`) and the
  stale duplicate root `viewer.html`/`vite.config.mjs` (the real, Docker-shipped copy has lived in
  `apps/viewer` since an earlier "consolidate dev ports" pass) along with their root `package.json` deps.
- Removed the `VITE_TILE_SERVER_URL` production-domain build-arg from `docker-publish.yml` — per-
  deployment tile-server/docs origins are already configurable at container start via the runtime
  `TILE_SERVER_URL`/`DOCS_URL` env vars, so a published, reusable image shouldn't have one deployment's
  domain baked in at build time.

### Fixed/Added — 2026-07-03 (`main`: uniform crop, CORS proxy, I3S SLPK+textures, Agisoft pill)
- **Uniform splat-crop flip.** Replaced the hardcoded `isLcc` special-case in `extract-live.js` with a
  documented `SPLAT_FLIP_BAKED = {lcc, sog}` table + `splatFlip()` — discovered SOG had the identical
  latent bug LCC did. Verified against real tile data for LCC, SOG, and RAD.
- **Generic CORS proxy** (`packages/tile-server/proxy-live.js`, new file): `/proxy?url=<source>`,
  tileset-aware (recursively rewrites nested `content.uri` to route children back through the proxy,
  inheriting the parent's query string — Agisoft Cloud's access token lives only on the root URL).
  Fixes the Agisoft Jam pill (its host sends no CORS header on any resource).
- **I3S SLPK detection fixed**: only ever matched `.slpk` literally in the URL; ArcGIS Online's own
  download endpoint (`.../content/items/<id>/data`) has no `.slpk` anywhere in the URL. Now sniffs the
  PKZIP magic bytes via a ranged GET when the URL doesn't already look like JSON.
- **I3S textures implemented** (previously geometry-only, a documented scope-gate): `materialDefinitions`/
  `textureSetDefinitions` lookup picks a browser-native `jpg`/`png` format when available (DDS/KTX2/
  Basis-only stays gated, same as Draco/LEPCC); texture bytes fetched via the same per-node resource
  bucket geometry uses, trying the bare resource name first (live ArcGIS REST) then the real extension
  (SLPK archives have no bare-name alias); a magic-byte check guards against ArcGIS's CDN occasionally
  returning HTTP 200 with a JSON error body instead of a real 404. `glbBuild.js` gained a `TEXCOORD_0`
  accessor + embedded image/material.
- **Real pre-existing bug found while wiring up textures**: `glbBuild.js`'s binary-buffer assembly reset
  the running byte offset to each bufferView's own padded length (`offset = padded`) instead of
  accumulating (`offset += padded`) — silently correct for 2-view outputs (POSITION+COLOR_0 point
  clouds) but corrupting every bufferView from the 3rd onward for mesh outputs (POSITION+NORMAL+COLOR_0,
  worse once TEXCOORD_0+image were added) — the actual root cause of the reported all-black textures,
  not a texture-specific bug at all. Fixed; both offline (`i3s-to-3dtiles`) and live (`i3s-live.js`)
  paths share the fix via the same `buildGlb()`.
- I3S LEPCC decompression researched (not implemented): no public bitstream spec, no known open
  decoder — verdict hard/impractical without Esri publishing the format.
- Added the Agisoft Cloud tileset pill (routed through `/proxy`).

### Docs — 2026-07-02 (`main`: README accuracy pass + new TODO items)
- Fixed a stale `/package` endpoint name throughout README (renamed to `/3dtiles-self-contained` a
  while back, but several examples/prose references never got updated) — heading, example URLs, and
  cross-references now all agree.
- Documented `/bing/fragment/<face>-<level>-<x>-<y>.json?g=<genid>`, the lazy-continuation route behind
  `/bing/tileset.json` (previously undocumented despite being load-bearing for Bing streaming).
- Documented `/3dtiles-self-contained`'s local-filesystem-path support (`?url=` resolves relative to
  the tile-server's own CWD, not fetched over HTTP — unique among the adapters here).
- Clarified `viewer.html`'s Tools → `packages` grouping routes to `/3dtiles-self-contained`, not a real
  `/3dtiles-tools?tool=packages` value.
- Expanded the `/stream?transform=` table row with `ktx`/`ktx-uastc` (previously only mentioned in prose).
- Documented that Arrival.Space's `.lod` payload carries no georeferencing metadata (checked directly).
- New TODO items: migrate `/threemx`/`/geosplats` into `/tiles`; find a real open-data `.3tz`/`.3dtiles`
  sample (currently only our own repo-packed one); a new "Inspected, no tiled splat/generic format
  found" section (Scaniverse, ESRI beyond I3S, other Bentley services, ReCap, Leica/Faro/Matterport,
  Gauzilla Pro).

### Changed — 2026-07-02 (`main`: `/dump` renamed to `/extract`)
- `packages/tile-server/dump-live.js` → `extract-live.js`, `handleDump` → `handleExtract`, `X-Dump-*`
  response headers → `X-Extract-*`, `viewer.html`'s `dumpCrop`/`getDumpMatrix`/"Crop & Dump" → `extractCrop`
  /`getExtractMatrix`/"Crop & Extract". No back-compat alias — the old `/dump/*` paths are gone.

### Changed — 2026-07-02 (`main`: RAD and I3S always fully materialize — no more lazy-fragment mode)
- **RAD**: removed the 4-level lazy-fragment continuation (`buildRadLazySubtree`, `/stream/rad/subtree/<n>.json`).
  RAD has no persisted spatial index, so a "lazy" read still needs each chunk's full bytes — measured
  against the 1.28 GB `coit.rad` sample, eager (all chunks) took 9.7s vs the old lazy fragment's 7.6s,
  not enough of a win to justify a whole extra code path. `cache=none` and `cache=hierarchy` now both
  eager-scan once (cached per URL, same `makeTileset` either way).
- **I3S**: same simplification — removed `buildI3sFragment`, `/stream/i3s/node/<n>.json`, and the
  `&lazy=1` tile mode. I3S node pages are cheap JSON metadata (not geometry), so eager cold start (page 0
  sync + remaining pages in the background, capped at a 3s wait) was already fast; the lazy path bought
  little for the added complexity. `cache=none`/`cache=hierarchy` are now equivalent for I3S too.
- Both mirror the Potree 1.x `tiling=explicit` simplification from earlier this session — one
  fully-materialized-explicit-tree code path instead of eager+lazy forks.

### Fixed — 2026-07-02 (`main`: `/dump/splat` LCC crops placed splats dozens of meters off)
- **`dump-live.js`'s generic Y-up→Z-up flip (`YUP_ZUP`) double-applied for LCC sources**, since
  `lccGeoref`'s `[East,−Up,North]` root-transform columns already bake that same flip in (unlike every
  other adapter's plain `[East,North,Up]` georef, which needs `dump-live.js` to supply it separately).
  Net effect: a real rotation-about-local-X error in every LCC `/dump/splat` (and `/dump/zip`) crop.
  Quantified against 10 sampled Guan_Temple tiles' own declared bounding boxes: the old default placed
  splat centroids 50–246 m outside their own ~31 m-half-diagonal tile box; the corrected rotation lands
  them 11–25 m off (plausible centroid-vs-box-center noise, not error) — this is the "horse statue
  cropped a few dozen meters off" bug. `dump-live.js` now detects an LCC source (`format=lcc` in the
  nested `/stream` URL, or an `/LCC/` path segment) and uses the inverse rotation (`YUP_ZUP_P90`) for it;
  every other no-node-matrix format is untouched. `&rx=90|-90` still force either rotation for testing.

### Fixed — 2026-07-02 (`main`: LCC scenes with no EPSG rendered lying on their side)
- **`lccGeoref()` returning `null` (meta.epsg 0/unknown — Guanlan Ancient Town, religious_center_L2_P)
  left `root.transform` unset entirely**, so the splat GLB content stayed in its raw Y-up frame while
  `boundToZUpBox` had already (unconditionally) RX(+90°)-flattened the bounding boxes — the box/content
  axis mismatch rendered as "lying vertical instead of flat" (confirmed: Guan_Temple has a real EPSG
  4547 and rendered correctly; the other two have `epsg: 0` and didn't).
- Added `LCC_LOCAL_UPRIGHT` (`packages/core/geo.js`) — the same RX(+90°) flip baked into `lccGeoref`'s
  `[East,−Up,North]` columns, but with identity East/Up/North and zero translation (no real ENU
  placement). `lcc-live.js` and `lcc-to-3dtiles` now fall back to it whenever `lccGeoref()` returns
  `null`, so ungeoreferenced LCC scenes still render flat/upright at the local frame origin — just not
  geolocated.

### Changed — 2026-07-02 (`main`: streaming endpoint consolidation, no back-compat)
- **`/stream` now reads `cache=none|hierarchy`**, not `hierarchy=lazy|eager` — matches the `/tiles`
  vocabulary, which now passes its query string straight through instead of translating it.
- **`/tiles` dispatches in-process** to `/stream`/`/convert` instead of a 307 redirect.
- **Removed the direct per-format endpoints** — `/copc`, `/potree`, `/sog`, `/lcc`, `/rad`, `/i3s` are
  gone. Verified they were a strict subset of `/stream/tileset.json?format=<fmt>` (for COPC/Potree they
  didn't even forward `hierarchy`/`prefetch`, so `cache=hierarchy` was silently unreachable through
  them). `viewer.html` and all sample pills updated to call `/stream` directly.
- **Potree 1.x's `&tiling=explicit` simplified**: now fully materializes the tree in one response
  (draining every `.hrc` chunk first) instead of lazily fragmenting it across per-chunk
  `/potree/hrc/<name>.json` continuation requests — one fewer moving part, and the removed direct
  endpoint would have broken that continuation chain anyway. Fine size-wise since Potree is already
  well-chunked; implicit tiling (the default) remains the path for genuinely huge datasets.
- **RAD's and I3S's lazy-fragment continuation** (needed for their core `cache=none` streaming, since
  neither has a true implicit-tiling representation to range into) moved from `/rad/subtree/<n>.json` /
  `/i3s/node/<n>.json` to `/stream/rad/subtree/<n>.json` / `/stream/i3s/node/<n>.json` (+
  `/stream/i3s/tile/<n>.glb`, which needs `&lazy=1` threaded through to hit the right cached context).
- No backwards-compatibility shims — this project has one user right now. If that changes, the old
  query param / endpoints would need explicit aliasing back in.

### Docs — 2026-07-02 (`main`: /dump documented, endpoint docs re-synced, ordered TODO)
- Added a proper `/dump` section (bbox + geometric-error crop/extract) to the README's Vision
  chapter — previously only mentioned once in passing in the Ambition paragraph despite being a
  real, separate endpoint family (not a `/convert` specialization).
- Re-synced the "Endpoint rework", "Two modes", and RAD streaming-roadmap sections to the
  now-implemented reality above (they'd described this as a "future" proposal, and separately still
  described RAD as unstreamable — both stale: RAD *is* streamed, just via a metadata-only parallel
  pass over every chunk rather than persisted per-tile bounds).
- Reordered `TODO / Future work` per plan: the streaming consolidation above (done) → the deferred,
  more invasive composable `tiling=explicit` via `/3dtiles-tools?tool=implicit-to-explicit` → Docker/
  GHCR/Traefik packaging → Fumadocs migration → the 3DTilesRendererJS-native plugin idea → pinned
  open-data test fixtures.

### Docs — 2026-07-02 (`main`: broader README staleness pass, 5 parallel audits)
- **RAD LoD geometric-error doc still described only the legacy `featuresize` basis** as if it were
  current — added a note pointing at the now-default `spatial` basis (kept the detailed writeup, since
  `--ge-basis=featuresize` still exists and behaves exactly as described).
- **`.3tz` packaging vs tileset-upgrade claims contradicted each other**: one section said packaging
  "is not built in," another correctly documented the in-repo packer (`scripts/pack-3dtiles.mjs`) and
  `/package` serving. Split the claim: packaging *is* built in; tileset-level transforms (`upgrade`,
  `combine`) still aren't, and still point at `3d-tiles-tools`.
- **`/geosplats/tile.glb`'s documented `grid=` values were missing `512`** (the endpoint accepts
  `1|8|64|512`; the HLOD tileset builder just doesn't request 512 automatically) — fixed.
- **"Potree 1.x always lazy" was wrong** — it supports `hierarchy=eager` (`drainAll`) exactly like
  every other converter with a hierarchy; fixed the "wired for" list to include it.
- **A `--3tz`/`--3dtiles` CLI flag was documented for `rad-to-3dtiles`/`copc-to-3dtiles` that doesn't
  exist** — `@cesium/3d-tiles-tools` is an optional dependency but isn't wired to any flag. Reworded
  in both the converter note and the Dependencies table to point at what actually works today
  (`scripts/pack-3dtiles.mjs` / `npx 3d-tiles-tools convert`).
- **RAD's LoD fanout numbers were swapped and one was fabricated** — the source spec gives Tiny-LoD a
  base β≈1.75 and leaves Bhatt-LoD's fanout unspecified; the README had them backwards ("BhattLod
  ~1.75 / TinyLod ~1.5"). Corrected and noted the ~1.5 as our converter's own observed value, not a
  spec'd number.

### Docs — 2026-07-02 (`main`: second README staleness pass)
- **`i3s-to-3dtiles` mislabeled "UNTESTED"** in the docs-references summary table while its own
  dedicated section already documents it as validated on `Buildings_NewYork_v18.slpk` (5882 tiles,
  placed correctly in NYC) — fixed the summary to match.
- **"Performance & parallelism" described conversion as still single-threaded/sequential**, with a
  worker/bounded-concurrency pool as "the clear next optimization... not yet done" — that work is
  already done (all five operational converters use `parallelMap` + async gzip, tier 1) and is
  accurately described in the separate "Parallelism (per converter)" section a few hundred lines
  earlier; this section just never got updated. Corrected in place (kept, since other headings link
  to it) rather than deleted, and pointed at the accurate section.
- **RAD `geometricError` undershoot listed as an open bug with only a `--ge-scale` workaround** —
  `rad-to-3dtiles` already defaults to a spatial GE basis (`bboxDiag/∛count`, `--ge-basis=spatial`)
  that fixes the underlying ~4× undershoot; the featureSize basis this bullet described as the only
  option is now opt-in legacy (`--ge-basis=featuresize`). Marked resolved.

### Docs — 2026-07-02 (`main`: README staleness pass)
- Fixed several stale claims flagged during review: the meta-converter dispatch note and two
  "Missing features" bullets described converters as not-yet-moved under `packages/<fmt>/` and
  dispatch as child-process-only — both are already done (in-process `import()` by default,
  child-process only as an `extraArgs` fallback; workspace `workspace:*` deps already declared, so
  the old "needs `npm install` first" caveat no longer applies). The `/potree` section described the
  default tileset as "explicit" and Potree 1.x as not range-served — both wrong: implicit tiling is
  the default (`&tiling=explicit` opts in), and 1.x's `.hrc` chunks are lazily range-served through
  the same implicit-subtree machinery as 2.0 (the streaming-roadmap table just below already said so
  correctly — the prose above it hadn't caught up).
- Reworked the Ambition section's "where this is going next" paragraph to call out Docker/GHCR/Traefik
  packaging and a Fumadocs migration as concretely addressable near-term items (not just aspirational),
  and note that the Fumadocs move is mostly *chunking* material that already exists in
  `docs-references/*.md` rather than writing new docs.

### Fixed — 2026-07-02 (`main`: Potree 2.0 hierarchy race, Cesium Local-Frame Z-offset, README overhaul)
- **Potree 2.0 live streaming (`/potree`, `/stream`) could serve incomplete implicit subtrees on a
  cold cache.** `loadChunk2()` marked a hierarchy chunk as loaded and removed it from the pending set
  *before* awaiting its actual fetch — a second, concurrent `ensureBlock2()` (routine on first load,
  when many `.subtree` requests arrive in parallel) could see the chunk as "already loaded" and index
  availability before that chunk's nodes had actually landed, so its subtree came back with that
  branch looking empty. 3d-tiles-renderer doesn't retry a subtree it already resolved, so the branch
  stayed empty until something else (e.g. reloading via explicit tiling) happened to fully populate
  the shared per-URL cache. Fixed to share one in-flight promise per chunk across concurrent callers —
  the same fix already applied to the Potree 1.x `.hrc` path (`loadOne`) previously, but missed here.
- **Cesium "Z offset" silently un-placed non-georeferenced tilesets** (most test splat data has no
  real CRS and auto-places via "Local Frame", i.e. `Cesium.Transforms.eastNorthUpToFixedFrame`).
  `applyZOffset()` replaced `tileset.modelMatrix` with a bare translation, discarding that ENU
  rotation outright — looked exactly like "Z offset does nothing" for splats specifically, since
  georeferenced point-cloud/mesh test data never went through the Local-Frame path. Now composes the
  vertical nudge on top of whatever placement (georef or Local Frame) is already in effect.
- **README**: major reorganization — Ambition/format-comparison/related-tilers move to the front;
  `/stream` lazy-loading status moves up next to the meta-converter docs; a new `TODO / Future work`
  section (Docker/GHCR/Traefik packaging, a 3DTilesRendererJS-native plugin, pinned open-data test
  fixtures, Fumadocs) sits right after `Monorepo & usage`; the materialization-continuum architecture
  doc moves ahead of the individual per-format converter docs; per-format schema diagrams move to a
  new end-of-document appendix. Format tables: added 3D Tiles packages (`.3tz`/`.3dtiles`), 3MX and
  Bing Maps 3D as a new "generic tiled formats" table (removing them from the stale "candidate/roadmap"
  list, where 3MX in particular was wrongly still listed as unsupported); dropped plain LAS/LAZ from
  the comparison table (no native tiling/LoD — point clouds there are now just COPC + Potree); removed
  a stale `copc-to-3dtiles` TODO for explicit tiling — both the offline converter and the live `/copc`
  endpoint already support `--tiling`/`?tiling=explicit`. Added a distilled local mirror of the COPC
  spec (`docs-references/copc-format.md`) alongside the existing per-format mirrors.

### Fixed — 2026-07-02 (`main`: splat/GeoSplats export & viewer follow-ups)
- **`/dump/splat` Y-up→Z-up regression on third-party tiles (WL Grange) fixed.** The 2026-07-01 auto-pick
  (`hasNodeMatrix ? YUP_ZUP_P90 : YUP_ZUP`) meant to give node-matrix-authored tiles real Cesium
  `Y_UP_TO_Z_UP` — but the two constants' inline labels were swapped (verified against a real
  `Cesium.Axis.Y_UP_TO_Z_UP` multiply in Node): `YUP_ZUP` is the one that equals it, not `YUP_ZUP_P90`. So
  third-party tiles got the inverse rotation — fixed the earlier vertical flip (a Y-histogram only checks
  up/down) but silently inverted the horizontal/depth axis instead. Both branches now default to `YUP_ZUP`;
  `&rx=90|-90` still forces either for one-off testing. Confirmed unaffected: every `/dump/*` export kind
  (las/copc/glb/zip/splat/tileset) shares one `traverse()` bbox+GE+refine walker — this was isolated to the
  splat content-decode step, not a codepath divergence.
- **GeoSplats Cesium Z-offset (`⊕ Local Frame → Z offset`) lag on splat tiles.** Cesium's native Gaussian-splat
  primitive caches its own ENU anchor and only rebuilds it after ~2 stable frames (or a ~30-frame/~0.5s stall
  fallback while a tileset is still streaming) — up to half a second of apparent "did nothing". `applyZOffset()`
  now also resets the primitive's internal anchor so the nudge is visible on the next frame.
- **3DTRJS large/slow tilesets (e.g. GeoSplats' aerial model) looked stuck.** Only the Cesium load path had
  tile-load progress feedback (`tlog`/`setStatus`); the 3DTRJS path set a status message once and then went
  silent for the whole (potentially multi-minute, single-threaded live-conversion) stream. Added the same
  first-tile/streaming-count/tiles-ready feedback used by Cesium.
- **3DTRJS globe mode: ortho could only zoom out, and mousewheel felt like it rotated instead of zoomed.**
  `GlobeControls` defaults `maxZoom` to `0.01`, calibrated for its own earth-scale ortho camera; our ortho
  camera is sized from the loaded tileset instead and starts at three.js's default `zoom=1` (~100× over that
  cap), so every zoom-IN tick was silently rejected — leaving only the incidental "tilt towards centre while
  zooming out near the surface" behaviour visible, which read as "wheel controls orientation". Removed the cap
  (`minZoom=0`, `maxZoom=Infinity`).
- **3DTRJS ortho↔perspective toggle was an instant cut.** Perspective and ortho can't share one camera object,
  but the outgoing/incoming projection matrices are now cross-faded over ~350ms so the switch reads as an
  animated transition instead of a pop.
- **3DTRJS "env" control mode hid the globe entirely**, even under georeferenced content where it's a useful
  ground/basemap reference (and gives `EnvironmentControls`' ground-raycast something to hug). Now shown
  whenever the loaded tiles are actually ECEF-placed; still hidden for local/non-georeferenced content.
- **GeoSplats pills renamed** from generic "model A (Baltic)"/"model B" to their actual place names —
  "Jastrzębia Góra, Poland" and "Biltmore Hotel, Miami".
- **README**: restated the project's ambition (converter → live streaming middleware → crop/export tool →
  planned splat-editor UI / geolocator / cross-platform aggregator), documented the GeoSplats SDK
  reverse-engineering findings (scale formula incl. the `cos(lat)` latitude correction, orientation frame,
  heading, altitude) in a new `/geosplats` section, and noted a Fumadocs migration as a follow-up (this file
  has grown large enough to want a real table-of-contents).

### Fixed — 2026-07-02 (`main`: 3DTRJS orthographic camera)
- **3DTRJS orthographic toggle now works.** The ortho frustum was sized from `controls.target`, which in globe
  mode is ~earth-centre → an earth-sized frustum (whole continent in view). Now sized from the distance to the
  loaded tileset's world centre. Returning to perspective reconstructs the eye from the scene focus + ortho
  zoom (GlobeControls moves the ortho camera far along its forward axis, so its position isn't a usable
  perspective eye). Splats DO render under 3DTRJS ortho (unlike Cesium). Transition is an instant cut — a
  smooth 1 s persp↔ortho via `CameraTransitionManager` is a possible future enhancement.
- **Cesium ortho + splats: documented Cesium limitation.** `PrimitiveGaussianSplatVS.glsl` computes the EWA
  covariance Jacobian as `focal / t.z` (perspective-only), so splat quads collapse under an ortho frustum and
  nothing draws. Ortho works for basemap/mesh/points in Cesium; use 3DTRJS for ortho splat comparison.

### Added — 2026-07-02 (`main`: viewer show/hide + orthographic camera)
- **"Show asset" toggle** in the sidebar — hide/show the loaded 3D asset (splat / mesh / point cloud) without
  unloading, to compare its footprint against the basemap. Works in CesiumJS (`tileset.show`) and 3DTRJS
  (`tiles.group.visible`); persists across loads.
- **"Orthographic camera" toggle** — plan/true-scale projection for distortion-free footprint checks, in both
  renderers (Cesium `switchToOrthographicFrustum`; 3DTRJS swaps in a `THREE.OrthographicCamera` + rebinds
  controls/tiles/globe). NB Cesium's Gaussian-splat shader does not draw under an ortho frustum — ortho is for
  basemap/mesh/point-cloud comparison; splats show in perspective.

### Fixed — 2026-07-02 (`main`: GeoSplats per-model heading)
- **GeoSplats compass heading was wrong** (model B / Biltmore rotated vs the map). The SDK stores a per-model
  heading in `global_position.offset.y_rot`; in the enu2 frame the aligning yaw is **`y_rot − 180°`** (B
  y_rot=217 → 37°: tennis courts land east, golf west, matching satellite; A y_rot=−178 → ≈+2°, negligible).
  Applied automatically; `&yaw=<deg>` fine-tunes on top. The `&yaw` knob now rotates the ENU basis about Up
  (a true heading) instead of the old content-Y spin.

### Fixed — 2026-07-02 (`main`: GeoSplats real-world scale + upright orientation)
- **GeoSplats models had no real-world scale** (B — the Biltmore Hotel, ~486 m — rendered ~4 m). `readSog`
  units are per-model and don't match; `model_scale` normalises them. Decoded from the MapTiler SDK: the
  world-unit→metre factor is `512·ZOOM_TO_METER[14]` = 2445.98, so real size ≈ `raw · model_scale · 2445.98`.
  Now baked as a uniform scale into the root transform's ENU basis (all geometricErrors ×S to keep LOD
  consistent). Verified: A ≈ 2 km (Jastrzębia Góra), B ≈ 486 m (Biltmore). `&scale=<f>` overrides.
- **GeoSplats rendered upside-down** with the earlier `[East, North, Up]` frame (flat but inverted — only
  obvious once B was scaled up to a recognisable building). After the renderer's glTF Y-up→Z-up correction
  the content's up is −Z, so the correct frame is `enu2` = **`[East, −North, −Up]`** (a 180° flip about East,
  a proper rotation). Now default. N/S heading is flipped 180° (SDK offset Euler still off); `&yaw` nudges.

### Fixed — 2026-07-01 (`main`: splat crop-export vertical flip + GeoSplats orientation)
- **Splat crop export (`/dump/splat`) flipped third-party 3D-Tiles splats vertically** (WL GSplat: the
  electric pole pointed away from the ground; adjacent tiles looked vertically offset). The dump baked a
  fixed `RX(−90)` Y-up→Z-up, but Cesium/3d-tiles-renderer use `RX(+90)` (`Y_UP_TO_Z_UP`) for standard
  Y-up glTF. Our own converters (`buildSpzGlb`) emit a bare `{mesh:0}` node and bake orientation into the
  tileset root transform, so they need `RX(−90)`; standard tilesets bake per-tile placement into an explicit
  `node.matrix` and need `RX(+90)`. The dump now **auto-detects per tile** (explicit `node.matrix` → RX(+90),
  else RX(−90)); `&rx=90|-90` forces it. Verified via Y-histogram: WL and LCC exports both land ground-down.
- **GeoSplats rendered as a vertical slab** in Cesium and 3DTRJS (models A and B). Both renderers apply the
  glTF Y-up→Z-up correction before the tileset transform, so the frame must be the **standard ENU
  `[East, North, Up]`** — the previous `[East, Up, −North]` double-rotated it upright→sideways. Now default;
  `&frame=` selects variants. (B is a genuinely small ~4 m capture, not mis-scaled.)

### Fixed — 2026-07-01 (`main`: GeoSplats now render in Cesium + correct altitude)
- **Cesium failed every GeoSplats tile** with `attribute.value.length must be in the range [1, 4]`. Root
  cause: the tileset.json didn't declare the `3DTILES_content_gltf` → `KHR_gaussian_splatting` extension, so
  Cesium routed our splat GLBs to its **mesh** loader (which chokes on the splat-only SCALE/ROTATION
  attributes) instead of its native Gaussian-splat renderer. The tileset now emits that extension block —
  the same one every other splat converter here already emits (`GaussianSplat3DTileContent.tilesetRequires
  GaussianSplattingExt` gates on it). GeoSplats render in **both** Cesium and 3DTRJS; the force-3DTRJS
  workaround in `viewer.html` is removed.
- **Scene was buried ~300 m underground.** `global_position.alt` is in MapTiler's `model_scale`-normalised
  MapLibre frame, not our 1:1 ellipsoidal metres (model A `alt=−307.6`; `alt·model_scale ≈ −0.2 m ≈ 0`).
  Placement height now defaults to **0** (origin on the ellipsoid ≈ ground for these near-sea-level
  captures); `&alt=<m>` overrides. Verified in Cesium: scene sits on the ground, correctly oriented
  (measured `X→East, Y→Up, Z→North`).
- **Sporadic tile failures.** Transient MapTiler rate-limiting (429) now retried with exponential backoff;
  deep octants whose `counts[]` claim a LOD with no baked `delta_data` entries now fall back to the highest
  available LOD instead of returning HTTP 500.

### Added — 2026-07-01 (`main`: GeoSplats HLOD octree)
- **`/geosplats` now emits an HLOD octree** from each sub-model's `voxel_grids` (grid_1 → grid_8 →
  grid_64), instead of one tile per sub-model. Parent→child by **spatial containment** (child octant
  centre inside parent bbox — independent of the octant-id bit layout); `geometricError` = octant diagonal
  (monotonically decreasing → correct `REPLACE` refinement); finer grids fetch higher progressive LODs
  (grid_1→LOD4, grid_8→LOD6, grid_64→LOD8, clamped to a LOD that has splats). Only occupied octants become
  tiles. Verified: model A → 1892 tiles, depth 3, GE 7880→722→378→38, every level a valid `_spz_2` GLB.
  grid_1's cell omits a bbox in the metadata, so it's synthesised from the sub-model bounds.

### Fixed — 2026-07-01 (`main`: GeoSplats orientation)
- **Scene was mis-oriented** (appeared vertical): the `global_position.offset` Euler is **per-model** (real
  orientation, not a constant), and — decoded from the SDK — is `Rx(x_rot)·Ry(y_rot)·Rz(z_rot)` applied in
  a Y-up model world (`X=East, Y=Up, Z=South`). The converter now applies exactly that (was wrong order /
  dropped) in the `[East, Up, −North]` placement frame. `model_scale` stays un-applied (readSog already
  yields real metric units; A ≈ 500 m aerial, B ≈ 4.6 m object). Heading may still need a visual tweak.

### Added — 2026-07-01 (`main`: MapTiler GeoSplats → 3D Tiles live converter)
- **`/geosplats` stream converter** (`packages/tile-server/geosplats-live.js`) — turns a MapTiler
  **GeoSplats** `model.json` into OGC 3D Tiles, reverse-engineered from the format + SDK bundle
  (see [`docs-references/maptiler-geosplats.md`](docs-references/maptiler-geosplats.md)):
  - `GET /geosplats/tileset.json?url=<model.json>[&lod=1..8]` → georeferenced tileset, one tile per
    sub-model (grid_1/octant_0), placed via `global_position` (lat/lon/alt) in a local **Y-up** ENU frame
    (`[East, Up, −North]`), recentred by the union bbox of all sub-models.
  - `GET /geosplats/tile.glb?…&m&grid&oct&lod` → fetch the octant bundle from the API proxy
    (`…/<modelId>/<baseurl>/<grid>/<octant>/<lod>` = the `entries` files concatenated in array order),
    slice by the TOC, `readSog` → **`KHR_gaussian_splatting_compression_spz_2`** GLB (`buildSplatTileGlb`).
  - **Keys are origin-restricted**, so the upstream fetch runs server-side with
    `Referer: https://www.maptiler.com/` — the browser only ever talks to our middleware.
  - Scale: `readSog` already decodes means to real local units, so `model_scale` (SDK raw-texture path,
    even `/=256`) is **not** applied; positions are placed 1:1 (was shrinking the scene sub-metre).
  - HLOD over the `voxel_grids` octree is a TODO (MVP = one tile per sub-model).
- **Viewer: ✨ GeoSplats format pills** (models A/B) → `/geosplats/tileset.json`. README + a
  reverse-engineered format mirror added under `docs-references/`.

### Fixed — 2026-07-01 (`main`: splat dump orientation + GeoSplats render)
- **Splat dump emitted ENU Z-up → ~90° tilt in SuperSplat** ("grass aligned along some directions"):
  splat-transform's engine space is PlayCanvas **Y-up** (`Transform.PLY` is only Rz180). The `/dump/splat`
  output frame is now local **Y-up** (`[East, Up, −North]`). Verified: LCC Guan height lands on Y.
- **Multi-tile splat dumps stacked all tiles at the origin** — each tile's node-local SPZ was never baked
  into a common frame, so `combine()` (identical transforms) baked nothing. Now each tile's `DataTable`
  is tagged with its `worldM·YUP_ZUP·nodeM` placement (→ positions + quats + scales + SH baked), anchored
  at the **source scene's own root origin** so multiple crops share one coordinate system.
- **Cesium crashed on splat tilesets** (fragment-shader compile error, `POINTS`+`UNLIT`): the shadeless
  CustomShader was being attached to splats. It's now **mesh-only** (Bing/3MX) — Cesium renders
  `KHR_gaussian_splatting` GLBs natively, so GeoSplats/other splats load there without the crash.

### Fixed — 2026-06-30 (`main`: 3DTRJS gizmo drag + mousewheel crash)
- **Crop gizmo drag was inverted/"applied twice":** `_closestOnAxis` (closest point of the mouse ray to a
  handle's world axis) had a sign error — it computed `(f − b·e)/(1−b²)` = **−s**, reflecting the dragged
  point through the current handle, so a face/arrow moved the wrong way by the same magnitude. Now
  `(b·e − f)/(1−b²)`. Verified numerically (ray over x=5 → closest (5,0,0), was (−5,0,0)). Affected both
  the face-resize handles and the translate arrows. (The old `_cropGizmoInfo` self-test missed it — it
  bypasses `_closestOnAxis`.)
- **3DTRJS mousewheel crash** (`Cannot read properties of null (reading 'layers')`, spamming every frame):
  `GlobeControls.update()` raycasts the whole scene on zoom (`intersectObject(scene)`); a tile disposed
  mid-frame leaves a transient null in the traversal. `controls.update()` is now wrapped in try/catch
  (log-once), mirroring the existing `tiles.update()` guard.
- **Gizmo handles smaller** (handle 0.06→0.03 of max half-extent; arrows 1.6→1.1× + shorter head) — they
  were bulky. **Auto-shown** now after "⬚ Set box to view" in 3DTRJS mode.

### Fixed — 2026-06-30 (`stream-cache` cont.: splat-dump output corruption + dump/viewer feedback)
- **`/dump/splat` produced corrupt SPZ/SOG/PLY** — three independent `@playcanvas/splat-transform` bugs,
  all now fixed + verified end-to-end with a standalone DataTable harness (see
  `memory/splat-transform-output-gotchas.md`):
  - **Buffer over-read (all 3 formats):** `mfs.results.get(name)` is a `Uint8Array` *view* into a 5 MB
    scratch buffer (`MemoryWriter.close` → `new Uint8Array(buffer.buffer, 0, cursor)`). `Buffer.from(out.buffer)`
    wrapped the whole 5 MB → trailing garbage. → SPZ NaN positions (SuperSplat `translate(NaN)`), SOG EOCD
    buried 5 MB from the end ("End of central directory not found"), bloated PLY. Now emits
    `Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength)`.
  - **SOG was not a bundle:** `writeSog` needs `bundle: true` to emit a single self-contained `.sog` zip;
    without it, loose `.webp`+meta files were written and `crop.sog` wasn't a zip.
  - **PLY wrote SPZ bytes:** the `else` branch routed `ply` → `writeSpz` into a `.ply` ("invalid file header").
    Now uses `writePly({ plyData: { elements: [{ name: 'vertex', dataTable }] } })`.
- **Dump now honours the viewer's extra modelMatrix** (`&matrix=<16 col-major>`): a Z-offset nudge
  (e.g. Geghard −1800 m) or local-frame ENU placement applied in the viewer is no longer invisible to the
  dumper — `traverse`/`forEachPoint` seed the world chain with it, so the crop matches the on-screen position.
  Cesium reads `tileset.modelMatrix`; 3DTRJS reports the globe-mode Z-offset (translate along ECEF up).
- **3DTRJS "⬚ Set box to view"** now works in 3DTRJS mode (was a Cesium-only no-op): raycasts the inner-80%
  canvas corners against the loaded tiles (fallback: globe surface), ECEF→carto → geographic crop bbox.
- **3DTRJS globe zoom no longer resets** as nested external tilesets stream in: framing is now one-shot per
  load (external `*.json` children also re-emit `load-tileset`); the ↗ Fly-to button re-frames on demand.

### Added — 2026-06-30 (`stream-cache` cont.: 3DTRJS point size + Bing city pills)
- **3DTRJS point-size slider** (Crop & Dump-adjacent control, 3DTRJS mode): sets the PointsMaterial `size`
  (screen px, sizeAttenuation off) on POINTS tiles — applied to loaded tiles and each as it streams in.
- **Bing 3D city pills** — Roma / Washington / Berlin load the same world tileset and fly the camera to the
  city (re-clicking a city when the world tileset is already loaded just flies, no reload). Works in both renderers.
- *Note on mesh GLB streaming:* a single merged-GLB 2-pass stream stays deferred — the GLB JSON chunk must
  declare every accessor's byte layout up front (needs all geometry **and** texture sizes, i.e. fetching
  textures, before any bytes are written; gltf-transform has no stream-writer). `/dump/zip` already streams
  meshes out-of-core (one tile in RAM at a time).

### Added — 2026-06-30 (`stream-cache` cont.: splat per-splat clip + PDAL via pixi + PivotControls)
- **`/dump/splat` per-splat clip** finished and **default ON** (`&clip=0` to disable): drops individual
  splats whose centroid falls outside the box. The earlier version under-clipped because it ignored the
  splat GLB's **node matrix**; SPZ positions are node-local, so they're now placed in ECEF via the same
  chain meshes use — `M = worldM · YUP_ZUP · nodeM` (nodeM = Rx180 spz→glTF axis fix + per-tile
  translation). Verified: SPZ centroids land inside their tile box only with this matrix (82.8% vs 0%);
  a georeferenced E2E run keeps 100% under a wide bbox, a central 60.9% under a tight one. New
  `X-Dump-Splats-Raw` / `X-Dump-Clipped` headers + a viewer "clip splats outside box" checkbox.
- **PDAL for `/dump/copc` via pixi** (not conda): `pixi global install pdal` (2.10.2) → `~/.pixi/bin/pdal`.
  The server resolves it as `$PDAL_BIN` → pixi-global shim → `pdal` on PATH. pixi is the right installer —
  PDAL is a conda-forge native binary, not a pip package (uv is Python-only, so it can't supply it).
- **3DTilesRendererJS bbox PivotControls gizmo** (`⬚ 3D box gizmo` in Crop & Dump, 3DTRJS mode): a
  vanilla-three port of the drei/threepipe PivotControls idea, purpose-built for the crop box — a
  translucent box with **3 ENU translate arrows** (move the whole box) + **6 face handles** (drag a face
  to resize that geographic bound; the requested face-gizmo bonus). Placed via the globe ellipsoid's
  `getEastNorthUpFrame` under `ecefRoot`, so it aligns with the tiles; bounds are re-derived exactly from
  each dragged handle's position (`getPositionToCartographic`). Shares the same DOM bbox the Cesium box
  and the dumper read. Verified in-browser: correct ECEF placement (centre at Earth radius), 12 handles,
  drag of the east face +100 m → +0.001352° lon (matches `100/(111320·cosφ)`), only that bound changes.

### Added — 2026-06-30 (`stream-cache` cont.: dumper out-of-core outputs + splat merge)
- **Disk-free out-of-core LAS** (`/dump/las?...&stream=1`): 2-pass (count+bbox, then stream 8k-record
  chunks with backpressure) — O(1) RAM, no temp file. Byte-identical to the disk path (verified 498 868 pts).
- **`/dump/copc`**: reuse the LAS temp file, `pdal translate … crop.copc.laz`, stream it; graceful 501 if no PDAL.
- **`/dump/tileset`**: no-decode filtered tileset (in-bbox tiles + transforms, original GLB URIs).
- **`/dump/zip`**: out-of-core streamed STORE-mode ZIP (one tile in RAM at a time) → tileset.json + tiles —
  the answer to "is the crop zipped?" + mesh-out-of-core single download. Works for mesh/splat/points.
- **`/dump/splat`**: merge in-bbox **splat** tiles → one supersplat-ingestable **SPZ/SOG** via
  `@playcanvas/splat-transform` (embeds the Niantic SPZ decoder). Extract each tile's SPZ blob straight
  from the GLB (gltf-transform can't read the required spz extension), `readSpz`→`combine`→`writeSpz`.
  Verified: LCC Guan_Temple → 41 tiles → 6 414 134 splats → 102 MB valid SPZ.
- Viewer Crop & Dump: LAS / COPC / GLB / Tileset / Splat(SPZ) / ZIP buttons + "disk-free stream" toggle.
- *Remaining*: single-file mesh merge out-of-core (streaming GLB needs 2-pass byte layout); zip64 for >4 GB.

### Added — 2026-06-30 (`stream-cache` cont.: dumper out-of-core + implicit + crop UI handles)
- **Generic 3D Tiles bbox dumper** matured: ingests any tileset (our /stream outputs, /bing, /threemx,
  external) and branches points→LAS / mesh→merged-GLB.
  - **Out-of-core LAS**: streams points to a temp file via the O(1)-RAM `LasWriter` (header back-patched
    on close) then pipes it to the response — constant RAM regardless of cloud size. (Mesh merge is still
    in-memory; huge-mesh out-of-core → USD streaming is future.)
  - **Implicit-subtree traversal**: walks OCTREE/QUADTREE `.subtree` availability (morton index, cell-box
    subdivision, template substitution) — so COPC/Potree/implicit tilesets dump directly. Verified on the
    implicit georeferenced vol_total: full 498 868 pts / 42 tiles / 18 MB valid LAS; half-bbox → 230 356.
  - **Viewer Crop & Dump UI**: "Set box to view (80%)", a translucent box on the globe, editable W/E/S/N
    + minH/maxH, max-GE, ⬇ LAS / ⬇ GLB. **Cesium drag handles** (yellow W/E/S/N face points dragged on the
    ellipsoid resize the box live).
  - **`/dump/copc`**: shells out to `pdal translate crop.las crop.copc.laz` (reuses the out-of-core LAS
    temp file), streams the COPC; graceful 501 when PDAL isn't on PATH.
  - **`/dump/tileset`**: no-decode crop — emits a filtered 3D Tiles tileset referencing only the in-bbox
    tiles (each leaf keeps its world transform + the original tile GLB URI). The clean **splat** crop
    (gltf-transform can't even read the SPZ-compressed splat GLBs — required extension fails validation),
    and works for points/mesh too. Verified: georeferenced LCC splat → 41 in-bbox tiles.
  - *Remaining*: single-file splat merge (raw container-level GLB concat preserving the SPZ extension, since
    gltf-transform refuses it), mesh out-of-core (USD streaming), NASA-3DTRJS/R3F TransformControls box
    (drei-style PivotControls, cf. repalash/threepipe), and LAS streaming-to-client without disk (two-pass).

### Added — 2026-06-29 (`stream-cache` cont.: bbox crop engine + shadeless rendering)
- **bbox crop / subsample extract — engine (point clouds → LAS)**. New `/dump/las?url=<potree>&bbox=
  minx,miny,minz,maxx,maxy,maxz[&maxLevel=N]` traverses the octree (ADD: accumulate every point inside the
  bbox from all nodes down to `maxLevel`), filters to the bbox, and streams an uncompressed LAS
  (`core/las-writer.js`; offset = points' min so int32 quantization stays in range). Verified on Potree
  lion: full = 272 768 pts / 167 nodes (valid LASF), a half-X bbox = 94 417 pts clipped exactly at the cut.
  First increment of the BLOSM-style crop feature. *Next*: COPC source, 3D-Tiles-mesh→merged glb/USD,
  lazy traversal for huge remote clouds (non-lazy full-hierarchy load is slow on big datasets), and the
  in-viewer draw-bbox UI (→ `pdal writers.copc`/`untwine` for LAZ/COPC).
- **Viewer shadeless (unlit) + brightness** — Bing/3MX bake lighting into textures, so a Cesium
  `CustomShader` (LightingModel.UNLIT + brightness multiply, default 1.6, on by default) renders them
  bright/clear instead of dark. Toggles in the Tileset & LoD panel.

### Added — 2026-06-29 (`stream-cache` cont.: server-side per-cache progress)
- **Server-side progress** for long ops — `core/progress.js` registry + `GET /progress?key=<srcUrl>`
  (JSON `{label, done, total, finished, elapsedMs}`). Hooked the Potree eager-drain (`cache=hierarchy`):
  ticks per `.hrc` chunk loaded. The viewer polls it (1.5s) during `cache=hierarchy`/`cache=all` loads and
  surfaces it in the timing-log modal (`server … drain: N`). Verified: drain reports 252→844→1776 chunks.
  (COPC/Potree-2.0 drains + convert follow the same pattern — easy to extend.)

### Fixed — 2026-06-29 (`stream-cache` cont.: Bing geometry renders)
- **Bing 3D now renders at the right location** (verified: photogrammetry mesh of Rome, 900+ tiles). Two
  bugs: (1) the viewer's auto-placement treated Bing's **world-spanning `region`** as local data (its
  bounding-sphere centre sits at the earth's centre) and applied a San-Francisco local frame `modelMatrix`
  → shifted everything off-globe. Now `isLocalCoords` also requires a **compact bounding radius** (`< 1e6`),
  so global/continental georeferenced tilesets are left at identity. (2) A wrong `gltfUpAxis:"Z"` I'd added
  — Bing GLBs are standard **Y-up** with ECEF in the node matrix, so Cesium's default Y-up→Z-up already
  places them correctly; setting Z put geometry in the Indian Ocean. Reverted.

### Added — 2026-06-29 (`stream-cache` cont.: in-process KTX2 texture encode)
- **In-process KTX2 encode** (`KHR_texture_basisu`) — `compressGlb({ktx, uastc})` and `/stream?transform=ktx`
  (ETC1S) / `ktx-uastc` (UASTC), via the **`ktx2-encoder` WASM basis encoder** + our pngjs/jpeg-js source
  decoder (the in-Node `imageDecoder` it needs). **No native `toktx`** — closes the encode gap. Verified
  end-to-end on a real textured 3MX tile (encoded.ktx=1, round-trips through the decoder). Pinned
  `@gltf-transform/*` to `^4.4.0`. (WebP texture encode still needs a WASM webp encoder.)

### Added / Changed / Fixed — 2026-06-29 (`stream-cache` cont.: Bing td1 rewrite)
- **Bing rewritten to the `td1` implicit manifest** — the old `mtx<quadkey>` HTTP-probe quadtree couldn't
  discover Bing's deep-only tiles (intermediate LODs are 0-byte, so probing from a shallow root pruned the
  whole tree → "only one request, world shows nothing"). Now: fetch `td1`, strip the `MICROSOFT_*`
  `extensionsRequired`, rewrite the `mtx`/`st` templates to proxy through `/bing/{tile,subtree}/{face}-{level}-{x}-{y}`
  with a standard `{y}`, and flip `y→reverseY` (= 2^level−1−y) when fetching from Bing. Subtree availability
  is standard `subt` morton(x,y) → passed through untouched. **Verified end-to-end**: manifest rewrites
  (MS exts stripped, templates routed), subtrees proxy with real availability, and a known-good tile
  (`/bing/tile/1-14-1141-4206.glb` → reverseY 12177) returns the real 203 KB glTF. **No API key needed.**
  Viewer: one "Bing 3D — world (td1)" pill (navigate/zoom to any city) replacing the root-quadkey pills.
- **Bing webmercator fix — convert implicit→explicit lazy fragments with correct regions.** Passing Bing's
  implicit tiling through made Cesium subdivide each face's latitude *linearly* (it can't do
  `MICROSOFT_webmercator_subdivision`), so deep regions were wrong and tiles were culled ("zoom to Rome
  shows nothing"). Now `/bing` walks Bing's `st` subtree availability itself and emits **explicit** tiles
  whose `region` is computed with proper web-mercator math (4 faces = quadrants; lon linear; lat =
  atan(sinh(mercator-y))), as lazy `/bing/fragment` tilesets (a few levels each, external-ref deeper).
  **Verified**: root = 4 faces; a level-12 fragment near Rome yields 85 content tiles, one at
  **12.566°E / 41.900°N** (Rome), fetching a real 203 KB glTF.

### Added / Changed / Fixed — 2026-06-29 (`stream-cache` cont.: 3MX georef/orientation, Z-offset, diagnostics)
- **Fix 3MX orientation** — node GLBs stored SRS Z-up `(E,N,U)` verbatim, so Cesium's glTF Y-up→Z-up
  rotation tipped meshes 90° (vertical instead of horizontal). Now swizzled `(E,N,U)→(E,U,−N)` like the
  point paths, matching the ENU root transform + bounding box.
- **Fix 3MX georef for compound CRS** — `core/geo.js` `georefFromCrs` now unwraps `COMPD_CS[...]` WKT
  (horizontal PROJCS/GEOGCS + vertical) that proj4 can't parse. Verified: Tende village (dept06, EPSG:2154
  Lambert-93 + NGF-IGN69) now georeferences to 7.59°E / 43.9°N instead of sitting at the local origin.
- **Viewer vertical Z-offset** — a "Z offset (m)" control nudges an already-georeferenced tileset along
  **geodetic up** (local vertical, not ECEF Z) via `tileset.modelMatrix`, composing with the dataset's
  own georef (for wrong-altitude datasets like Geghard). Verified it applies without replacing the georef.
- **README**: noted Arrival.Space `.lod` uses the streamed-SOG format (SOG adapter reads it directly).
- **Diagnostics (no viewer fix this pass)**: the Potree implicit "stops refining" report — verified
  **server-side is correct** (BFS reaches subtree level 9 / tile level 11, 161 subtrees, 0 errors; deep
  tiles load; implicit and explicit produce identical geometric errors). Any remaining under-refinement is
  Cesium-side and needs live repro; workaround = the viewer's tiling→explicit toggle.

### Added / Changed — 2026-06-29 (`stream-cache` cont.: pills, Arrival=SOG, timing modal, dev port)
- **Arrival.Space `.lod` = SOG** (confirmed by fetching the live fixture): identical `lod-meta.json` tree
  and per-chunk `version:2` webp splats (`means_l/u`, `quats`, `scales`, `sh0`, `shN_*`). The SOG adapter
  reads it directly — **no Arrival converter needed**. Added an Arrival jaffa3 pill (verified streaming).
- **Viewer pills**: Geghard (iconem Potree, remote), Marseille `root.json` (3D Tiles, CORS-ok), Tende
  village 3MX (dept06 — a real georeferenced 3MX; the earlier "white" was the SRS-less fixture), Arrival.
  Pills can now be absolute remote URLs (`isRemoteUrl`/`srcUrl`); offline mode hides assets with no output.
- **Timing log merged into the `#status` modal** (was a separate bottom-left panel overlapping the status
  overlay) — `#status` = `#status-line` + `#timing-log`.
- **Dev port fix**: the preview harness injects `PORT=3000` into `pnpm run dev`, collapsing the tile-server
  onto vite's port. `server.js` now resolves `--port > TILE_PORT > PORT > 3001`; `serve:tiles` passes
  `--port 3001`. `pnpm run dev` → vite 3000 + tiles 3001 under the harness.
- **Findings (answers, see Future work for the resulting tasks)**: (a) the Float32 world-coord precision
  bug was **Potree-only** — COPC subtracts origin in float64 before the f32 cast, and LCC/SOG/RAD store
  local model coords + georef via the root transform. (b) **Bing**: the `mtx<quadkey>` probe model is wrong
  — Bing serves a standard **implicit-tiling** 3D Tiles root at **`td1`** (QUADTREE, `subtreeLevels:7`,
  `availableLevels:21`, tile template `mtx{face}-{level}-{x}-{reverseY}`, subtree template `st{face}-…`);
  the probe only catches sparse deep `mtx` tiles (0-byte at low LOD) → "subsample"/"world shows nothing".
  (c) **No in-process KTX2 encode** (no `basis_encoder`/`toktx`; `three` ships only the transcoder) and no
  webp encoder (would pull `sharp`) — both need a new WASM dep. (d) **Nira** has no proprietary tiled format
  (adopting 3D Tiles `.3tz`/`b3dm`). (e) tastier `.3tz`/`.3dtiles` are already under the 📦 Packages pill.

### Added / Changed — 2026-06-29 (`stream-cache` cont.: encode/transform, texture format, LAS writer)
- **Per-tile encode + `&transform=` on `/stream`** — closes the implicit-octree gap the `/gltf` proxy
  can't reach (it URL-rewrites explicit tilesets; `/stream` builds each GLB itself). `transform=meshopt`
  (EXT_meshopt — works on **POINTS**, where Draco no-ops; verified Potree tile 203 KB → 65 KB, ~32%),
  `transform=draco` (mesh tiles), `transform=decompress` (decode draco/meshopt/KTX2, `+&tex=jpg|png`).
  New `core/gltf-compress.js` `compressGlb({meshopt|draco})`; verified end-to-end through the live server
  + round-trip decode. Viewer: **transform** dropdown next to cache/prefetch (before formats).
- **Configurable KTX2 decode output** — `core/gltf-decompress.js` + `/gltf?tex=jpg|png`. Default **jpg**
  (pure-JS `jpeg-js`, no native/sharp): measured ~30% smaller and ~2.6× faster than the prior `pngjs` path.
- **Out-of-core LAS writer** (`core/las-writer.js`) — hand-written LAS 1.4 / PDRF7 (no maintained JS/WASM
  LAS *writer* exists). Streaming `LasWriter` (O(1) RAM — header back-patch for count/bbox, so a 500 GB
  cloud needs ~constant memory) + in-memory `writeLasBuffer` for the browser. Hand off to
  `laszip`/`pdal writers.copc`/`untwine` for LAZ/COPC. Self-tested (LASF/PDRF7/count/bbox round-trip).
- **Bing**: default genid `15340 → 15530`; any root quadkey works (full-world); viewer World/Rome pills.
- **Viewer**: raw-url field re-resolves on toggle **and** on pill click; KTX→decode demo pill (Bing via
  `/gltf`). **Docs**: `/stream?transform=` + `/gltf?tex=` in the endpoints table; cache disk/RAM/none
  persistence note; blosm#498 + CesiumGS public-data refs.
- **Viewer permanent timing log** (bottom-left) — persistent per-load milestones with elapsed times
  (context: cache mode + prefetch + transform + format + renderer; then tileset resolved / first tile /
  streaming N / tiles ready N / failure). The **timing-log half** of the requested progress reporting.
- **Offline georef baked** — the prebuilt LCC + Potree converters now write `root.transform` from the
  data's own CRS, sharing the live adapters' math (new `core/geo.js` `cgcs2000Lon0`/`lccGeoref`; Potree
  via `georefFromCrs`). Regenerated **Guan_Temple** (EPSG:4547) + **vol_total** (Swiss somerc) — verified
  offline placement == live `/stream` adapter. Clouds with no CRS (Guanlan EPSG:0) correctly stay local.
- **Still deferred** (unverifiable here / greenfield): **server-side per-cache progress** (eager-drain /
  convert need a progress endpoint — the other half of progress reporting); Arrival.Space `.lod` adapter;
  Potree live zoom-stop above a level (needs live-viewer repro); 3MX visual debug (public fixture has no
  SRS); KTX2 *texture* encode (needs native `toktx`).

### Added / Changed / Fixed — 2026-06-29 (`stream-cache` branch: lazy hierarchy, cache continuum, new adapters)
- **Lazy hierarchy on demand** for every multi-page format (geometry was already per-tile): Potree 1.x
  (`.hrc` chunks → lazy implicit), Potree 2.0 (hierarchy chunks), COPC (hierarchy pages), RAD (4-level
  explicit fragments), I3S (node-page fragments). Huge clouds: Potree 1.7 302 M ~80 s → ~0.2 s; RAD 50 M
  9.6 s → 0.015 s. Lazy paths verified to reach the same node set as eager (Potree 2.0 byte-identical
  1624 nodes; RAD 765/765; I3S 5882/5882).
- **Single `cache` axis** (replaced `mode × hierarchy`): `cache=none` (live, lazy) · `cache=hierarchy`
  (whole tree in RAM, tiles per-request) · `cache=full` (whole dataset → disk, `/convert`). No "prebuilt"
  middleware mode. Unified **`/tiles`** endpoint 307-routes by `cache`; `/stream` & `/convert` are aliases.
  **`prefetch=N`** (0/N/-1) background-warms lazy hierarchy. **Bounded-parallel** lazy fragment builds
  (`parallelMap`, cap `min(cpus−1,16)`).
- **New `core/` shared services**: `geo.js` (ENU/ECEF georef, was 4× dup), `source.js` (`Source`:
  range/parallel-ranges/full/probe), `http.js` (CORS + send helpers), `octree.js` (`buildImplicitTileset`),
  `gltf-decompress.js`.
- **New adapters/tools**: **`/gltf`** generic per-tile glTF-Transform pipeline (`ops=decompress|draco|meshopt|ktx`,
  decode today — gltf-transform + draco3dgltf + Basis WASM from `three` + `pngjs`, **no sharp**, no native
  `ktx`); **`/bing`** Bing Maps 3D (`tf=3dv4` GLB) → quadtree (verified live keyless, Berlin); **`/threemx`**
  Bentley 3MX → lazy fragments + **OpenCTM MG1** decode (vendored js-openctm, `packages/threemx-to-3dtiles/`).
- **`centroids`** (`&centroids=1`) for SOG/LCC/RAD — POINTS preview of splat centres.
- **Fix — Potree live float32 precision striping**: decoders now build positions in **Float64Array**
  (world); origin subtraction casts the small local result to float32 (verified: iconem 1.x tile positions
  local ±351 m, not UTM ~5e5). 1.x & 2.0, implicit & explicit.
- **Viewer**: 3 modes (Live streaming · Prebuilt offline · Tools); `cache` pill + `prefetch` input placed
  right after the mode, before formats; **Bing 3D** + **3MX** pills; tastier `.3tz`/`.3dtiles` moved to
  Packages; public CesiumGS samples on the 3D Tiles pill; **raw-url** checkbox (re-resolves on toggle,
  auto-off in offline). centroids toggle for splats.
- **Docs**: README materialization continuum, multi-page-vs-monolithic-index, tools & endpoints, candidate-
  formats roadmap, future work; `docs-references/streaming-architecture-design-log.md`,
  `streaming-adapter-plans.md`; full `CONVERSATION.md`.
- **Deferred** (noted in README/CHANGELOG): glTF-Transform encode ops; `&transform=` in `/stream` (implicit
  per-tile transform); offline-georef regen (LCC Guan, Potree vol_total) + Potree implicit offline output;
  3MX visual debug (needs a georeferenced 3MX — public fixture has no SRS); live progress reporting;
  browser-native bbox crop → LAS → `pdal`/`untwine` COPC; fastest JS point-cloud tiler.

### Fixed — 2026-06-26 (server stability, pills, intensity, Potree 1.x convert, SOG rotation)
- **Server crash fix** (`ERR_HTTP_HEADERS_SENT`): catch blocks no longer write a 500 after streaming
  has started (`if (!res.headersSent)` guard). `laz-perf` WASM `abort()` handlers overridden so they
  log instead of re-throwing. Non-LAS `/copc` requests (e.g. wrong URL) fail fast with a clear error
  (LASF magic check) instead of hanging and killing the process.
- **Potree 1.x stream fix**: `cloud.js` (pure JSON) was being transformed by Vite's JS module pipeline
  (HMR footer appended), corrupting `JSON.parse`. Added a Vite plugin (`raw-sample-data-js`) that
  serves any `sample-data/**/*.js` request as raw bytes, bypassing module transformation. Tolerant
  brace-balanced parser in `potree1.js` as defence-in-depth.
- **Potree 1.x convert via middleware**: `/convert` can now fully mirror a remote Potree 1.x dataset
  (walks `cloud.js` → `.hrc` hierarchy → all per-node `.bin`/`.laz` files) before converting. Both
  inline (v1.4) and chunked-dir (v1.7) layouts handled. First request is slow (downloads the tree);
  subsequent requests hit the cache instantly.
- **Implicit/explicit tiling on `/stream`**: both COPC and Potree stream adapters now default to
  **implicit** (`implicitTiling` + on-the-fly subtrees) and support `&tiling=explicit`. Dedicated-package
  CLI shims gained `--tiling` flag. All four surfaces (dedicated CLI, meta CLI, `/convert`, `/stream`)
  are uniform.
- **Viewer stale-tileset bug**: clicking a new pill before the previous tileset finished loading left
  a ghost tileset in the scene. Fixed with a `_loadGen` counter; stale async completions remove their
  tileset immediately.
- **URL bar on its own line**: `#url-bar` uses `flex-basis: 100%` so it always wraps below the pill rows.
- **Intensity greyscale fallback**: when a point-cloud tile has no RGB channels, COPC and Potree 1.x
  decoders now emit intensity as greyscale (`Intensity/65535` → rgb). Covers `/stream` tiles. Potree
  1.x `.bin` nodes also detect the `INTENSITY` attribute.
- **SOG root transform (Cesium)**: `sog-live.js` now includes `root.transform = RX(+90°)` so that
  streamed-SOG scenes (PlayCanvas Y-up) appear upright when the user applies a local ENU frame in
  CesiumJS. Bounding volumes already used `boundToZUpBox`; content rotation now matches.
- **LCC georef**: `lcc-live.js` converts `meta.lcc` `epsg` + `offset` → ECEF `root.transform` via
  proj4 (CGCS2000 Gauss-Krüger EPSG 4513–4554). Handles CM-based vs zone-prefixed easting.

### Added — 2026-06-26 (3TZ/.3dtiles package server, I3S converter draft, docs)
- **`/package` endpoint (tile-server)**: serves `.3tz` (ZIP with `@3dtilesIndex1@` random-access
  index) and `.3dtiles` (SQLite `media` table) packages as if they were unpacked tileset directories.
  `GET /package/tileset.json?url=<local-path.3tz>` → parses the index and rewrites all tile URIs so
  follow-up requests route back through `/package/<key>?url=<same-url>`. Mirrors `npx 3d-tiles-tools
  serve` but in-process, with CORS and no CLI dependencies. `.3dtiles` requires `better-sqlite3`
  (optional; 501 + install hint if absent). No extraction needed — random-access reads via file
  descriptor + the ZIP index.
- **`i3s-to-3dtiles` draft package**: reads Esri I3S SLPK (extracted or REST-mirror directory) and
  converts to OGC 3D Tiles 1.1 explicit tree. Supported: IntegratedMesh / 3DObject / PointCloud
  layers with uncompressed DefaultGeometrySchema. ENU-frame shared root transform. Already wired
  into `3dtiles-convert` meta-converter REGISTRY and `/convert` middleware. Unsupported by this
  draft: Draco compression, LEPCC point clouds, textures, per-feature attributes.

### Added — 2026-06-26 (pill bar restructure, FORMAT selector, docs)
- **Pill bar restructure**: mode selector (⚡ Stream / 💾 Offline / 🛠 Convert) × FORMAT selector
  (COPC / Potree / SOG / RAD / LCC / I3S / 3D Tiles) × tiling toggle (⬡ implicit / ⬢ explicit,
  shown only for COPC/Potree). Asset pills show only the selected format's assets. Switching mode
  or tiling reloads the active asset. RAD/I3S disable in Stream mode (no stream adapter).
- **README**: implicit/explicit documentation (all surfaces, defaults, octree key convention);
  3D Tiles → 3D Tiles transcoding section (implicit→explicit, legacy upgrade, tools reference);
  LCC X/Y-only quadtree warning for tall scans; consolidated format-specification links.

### Added — 2026-06-23d (implicit/explicit tiling option; LCC live streaming; core/tiling)
- **Implicit ⇄ explicit tiling, both converters.** New `--tiling=implicit|explicit` (CLI) /
  `opts.tiling` (API) / `&tiling=` (`/convert`). **COPC** gained an **explicit** nested-tree mode (was
  implicit-only); **Potree** gained an **implicit** subtree mode (was explicit-only). Defaults unchanged
  (COPC implicit, Potree explicit). Potree implicit derives each node's `(level,x,y,z)` from its box vs
  the root box and **validates** that the implicit-derived box equals the explicit box before writing
  (0 mismatches on lion_p2; 116 subtrees, 6 levels).
- **Factored shared tiling into `3dtiles-convert-core/tiling`**: `keyToCoords`/`coordsToKey`,
  `octreeChildKeys`, `octreeSubCube`, `cubeToBox`, `buildExplicitTree`, `buildSubtreeBuffer` (moved from
  copc, BigInt Morton decode — fixes the >level-10 wrap), `subtreeRootKeys`. COPC's `subtreeBuilder.js`
  is now a thin re-export. Used by both copc + potree converters.
- **LCC live streaming** (`/lcc` + `/stream`): `meta.lcc` grid (`cellLengthX/Y` + `boundingBox`) +
  `index.bin` (cell packed x16/y16, per-LOD `{points,offset,size}`) → tileset built **without decoding**;
  each tile range-reads its `[offset,size)` slice of `data.bin` → SPZ-v2 GLB. Verified (Guan_Temple: 41
  units, 154 runs).

### Added — 2026-06-23c (true on-the-fly streaming: SOG + Potree 1.x; unified /stream)
- **Unified `/stream` dispatcher** — one front-door that detects the format and delegates to its range
  adapter; 501 (→ use `/convert`) for formats without one. Each streamed format is now a uniform
  `*-live.js` module (COPC extracted out of `server.js`).
- **streamed-SOG live streaming** (`/sog` + `/stream`): tileset built from `lod-meta.json` (bounds +
  leaf runs persisted, **no decode**); each tile fetches just that chunk's WebP set, decodes once
  (LRU-cached), extracts the `[offset,count)` run → SPZ-v2 GLB. Verified (skatepark).
- **Potree 1.x live streaming**: `potree1.js` refactored to read through an **injectable reader** (fs
  offline, fetch live) so the same authoritative reader serves both. `/potree` + `/stream` now handle
  1.x (`.hrc`/inline, `.bin` + per-node `.laz`) and 2.0. Verified live (lion_takanawa `.bin` 167 nodes,
  lion_takanawa_laz 200 nodes, potree.org 2.0 1624 nodes).
- **Potree 2.0 true range-streaming** (`/potree`): metadata.json + hierarchy.bin → tree; one HTTP-206
  range read of octree.bin per tile → POINTS GLB. `potree2.js` factored into pure
  `preparePotree2Schema`/`parsePotree2Hierarchy`/`decodePotree2Node` (shared offline + live).
- **Streaming roadmap documented**: a format streams only if it persists per-tile bounds — COPC, Potree
  2.0/1.x, SOG, LCC do; **RAD doesn't and isn't spatially tiled** → `/convert` only
  (`docs-references/rad-format-notes.md`, distilled from the SparkJS-team GitHub replies). Added the
  loaders.gl `@loaders.gl/tile-converter` reference (bidirectional I3S⇄3D Tiles).

### Added — 2026-06-23b (generic `/convert` live middleware; `--centroids-only`)
- **`/convert` — live any-format → 3D Tiles** (preprocess+cache): converts the whole dataset once on
  first request (cached on disk by `sha1(format|src)`), then serves static; rewrites the root tileset's
  relative URIs to absolute `/convert/<key>/…`. Works for every meta-converter format. `<SRC>` may be a
  **remote URL or local path**; remote directory formats are mirrored with the sibling files each
  converter needs.
- **Remote URLs across CLI + JS API + middleware** via shared `packages/convert/fetch-source.js`
  (`3dtiled https://…/metadata.json out/`, `convert('https://…', out)`); name-based detection
  (`detectFormatByName`) for remote inputs.
- **`--centroids-only` / `?centroids=1`**: splat formats (RAD/SOG/LCC) emit a plain glTF **POINTS**
  tileset of splat centroids (POSITION+COLOR_0, no `KHR_gaussian_splatting`) so point-cloud-only
  renderers can display tiled-splat scenes. Shared `core.buildSplatTileGlb` + a `swizzle` option on
  `buildPointsGlb`. Offline pills (RAD/LCC/SOG centroids) + live `&centroids=1`.

### Fixed — 2026-06-23a (dev ergonomics; viewer placement of local point clouds)
- **`pnpm run dev` now starts the viewer (:3000) AND tile-server (:3001) together** via `concurrently`
  (`dev:web` + `serve:tiles`; `serve:live` alias added).
- **Vite no longer crawls** — `server.watch.ignored: ['**/sample-data/**']` (sample-data moved into the
  repo is ~119k files / 29 GB; watching it stalled startup & HMR). Still served on demand.
- **Local point clouds now auto-place & zoom in CesiumJS** (centroid / non-georef Potree tilesets
  previously loaded but never framed — only splats auto-placed). Now any local-origin tileset is placed
  at the local frame and flown to.
- **pnpm workspace fix**: `3dtiles-convert` now declares the `<fmt>-to-3dtiles` packages as
  `workspace:*` deps (it `import()`s them by bare name; npm auto-links all workspaces, pnpm doesn't).

### Added — 2026-06-22g (live COPC→3D Tiles middleware; I3S geometricError; Potree CRS)
- **`tile-server` — live COPC → 3D Tiles middleware** (`packages/tile-server`, the "TiTiler for 3D"):
  `GET /copc/tileset.json?url=<COPC>` builds a 3D Tiles tree from the COPC hierarchy (HTTP-range), and
  `GET /copc/tile/<D-X-Y-Z>.glb?url=<COPC>` range-reads one octree node and returns a POINTS GLB on the fly
  (`core.buildPointsGlb`). One ENU→ECEF root transform from the COPC WKT CRS (proj4). `npm run serve:tiles`
  (:3001, CORS open). Verified: CesiumJS renders Autzen geo-referenced over Oregon, streamed live — the
  viewer only sees 3D Tiles. Added viewer pill **🛰 COPC→3DT (live middleware)**.
- **I3S geometricError** now = half the tile's bounding-box diagonal (shrinks with depth: 33 km root → 0
  leaves), so the renderer refines by camera distance instead of loading every tile always.
- **Potree CRS recovery**: readers surface `cloud.js.projection` (1.x) / `metadata` CRS (2.0) as `crs`
  for downstream geo-referencing.
- **`potree-to-copc` assessed, deferred**: read side ready (octree + points + CRS), but COPC needs LAZ and
  there's no pure-JS LAZ encoder (`laz-perf` WASM is decode-only). Path documented (Rust `copc-rs`/`laz-rs`
  → WASM, or PDAL `writers.copc` / copc-lib).

### Fixed — 2026-06-22f (I3S ENU frame — upright on the globe)
- **I3S buildings now sit flat & upright on the globe** (were tilted ~40° / looked like a plane
  perpendicular to the ground, with weirdly-rotated boxes). Root cause: geometry stored in **ECEF axes**,
  which are tilted vs the local horizon at NYC. Fix: a single **local ENU frame** — geometry in
  East/North/Up **metres**, with the root `transform` = ENU→ECEF (`[East,North,Up,origin]`). glTF POSITION
  is pre-swizzled to `(E,U,−N)` so the renderer's Y-up→Z-up RX(+90°) yields tileset `(E,N,U)`; boxes are
  AABBs in that ENU frame. Verified: root box ENU half-extents = 23.5 km × 23.1 km × **0.3 km** (a flat
  city slab, not a vertical plane); buildings follow the Manhattan street grid (Central Park visible),
  ground-aligned boxes. This is the "custom local CRS via tile transform" approach (vs converting every
  vertex to absolute ECEF).

### Fixed — 2026-06-22e (Potree 1.x scatter, I3S boxes/orientation)
- **Potree 1.x no longer scatters into duplicate clusters.** Two coupled bugs: (1) `POSITION_CARTESIAN` is
  **node-relative** — `raw·scale + THIS NODE's box.min` (the spec's "boundingBox.min" is the node's subdivided
  box; the global cloud min piles every node at the corner); (2) the octant→sub-box convention was wrong —
  Potree's `createChildAABB` is **bit0→Z, bit1→Y, bit2→X**, not bit0→X (an X/Z swap that put deep nodes in the
  wrong octant). Fixed both (potree1.js + potree2.js childBox). Verified: child→root NN 0.03 m, 60/60 nodes'
  geometry inside their box, lion_takanawa renders as one coherent statue with geometry filling the debug boxes.
  Added `docs-references/potree-format.md` (1.x `.hrc`/`.bin` + 2.0 binary octree, with the decode rules + source links).
- **I3S bounding boxes now contain the geometry (no weird rotation).** The I3S OBB quaternion is in a local
  frame that doesn't match our per-vertex-geodetic placement, so OBB-derived boxes were rotated wrong and
  didn't enclose the mesh. Now each tile's box is the **axis-aligned AABB of its actual decoded geometry**,
  unioned with children (parent ⊇ children). Verified: 40/40 sampled content tiles contain their geometry;
  NYC buildings render tangent to the globe over Manhattan and refine on zoom.

### Fixed — 2026-06-22d (I3S transform compounding)
- **I3S tiles no longer scatter / vanish on zoom.** The converter set a per-tile `transform` translating
  to each node's ECEF centre (~6.4M m), but 3D Tiles **composes transforms down the tree**, so child
  translations compounded (root + child + grandchild ≈ N×6.4M) and flung deep tiles off the planet.
  Fix: one shared ECEF origin (root OBB centre) — all tile geometry **and** bounding boxes are stored
  relative to it, and only the **root** carries a `transform`. Verified on NYC: buildings concentrate
  over Manhattan and refine on zoom (627 tiles vs the old 36 + scatter). (Potree 1.x re-verified correct
  via debug-box overlay — boxes wrap the point cloud; earlier "wrong" look was pre-fix / sparse ADD LoD.)

### Added — 2026-06-22c (in-process meta dispatch, offline Vite viewer)
- **Meta-converter now dispatches IN-PROCESS** — every converter exports a uniform
  `convert(input, outDir, opts)` plus a `fileURLToPath`-guarded CLI shim. The registry `import()`s the
  module (verified: **0 child processes spawned**); it falls back to `spawn` only when `opts.extraArgs`
  (format-specific CLI flags) are passed. rad's argv-consts became a settable `OPTS` object + `parseArgvOpts`.
- **Viewer is now offline / self-contained via Vite** — added `cesium`, `three`, `3d-tiles-renderer`,
  `@sparkjsdev/spark`, `3d-tiles-rendererjs-3dgs-plugin` as deps + `vite` / `vite-plugin-cesium`.
  Removed the importmap + CDN `<script>`s; Cesium is imported as ESM and exposed as the `window.Cesium`
  global the non-module scripts use (init deferred via a `cesium-ready` event). `npm run dev` →
  `http://localhost:3000/viewer.html`. **Verified 0 CDN requests** (Cesium, 3DTRJS globe, and Gaussian-splat
  streaming all from node_modules); `three` de-duplicated via `resolve.dedupe`. The dev server also serves
  `sample-data/` so the presets resolve same-origin. **pnpm supported**: `pnpm-workspace.yaml` +
  `.npmrc` (`node-linker=hoisted`, so `import('rad-to-3dtiles')` resolves), `convert`'s core dep uses the
  `workspace:*` protocol, and a root `index.html` redirects `/` → `/viewer.html`. `pnpm install && pnpm run dev` verified.

### Fixed / Added — 2026-06-22b (decode bug fixes, RAD spatial GE, packages/ migration)
- **RAD geometricError is now SPATIAL by default** — `geBasis: 'spatial'` = `2 × bboxDiagonal/∛(splatCount)`
  (mean representative-splat spacing). Elevator root GE 1.22 → **4.15** (≈ William's 4.66), fixing the
  under-refinement that showed as coarse/"missing" tiles at distance. Legacy basis via `--ge-basis=featuresize`.
- **Potree 2.0 BROTLI decode FIXED** — was rendering as a flat line. The decompressed buffer is
  **attribute-planar** (not interleaved) and position/rgb are **Morton-encoded** (16 B / 8 B per point);
  ported Potree's `dealign24b` + planar plane offsets. lion_p2 now decodes to a correct 3D lion with colour.
- **Potree 1.x parent/child offset FIXED** — points are quantised relative to **each node's bbox min**,
  not the root's (root min shifted deep nodes → misaligned clusters). Verified points now nest in their node box.
- **Potree 1.4 inline-hierarchy + tiled LAZ implemented** (was fast-fail). Reads the inline `hierarchy`
  array + flat `data/<name>.{bin,laz}`; LAZ nodes decoded with laz-perf (via `copc`). `lion_takanawa_laz`
  → 200 tiled-LAZ tiles, `vol_total` → 42. (This is the *tiled* LAZ path; plain untiled LAS/LAZ stays in copc.)
- **I3S mesh placement FIXED** — geographic-layer vertices are `(Δlon°, Δlat°, Δheight_m)` relative to the
  OBB centre; converted per-vertex to ECEF (stored centre-relative for float32 precision). NYC buildings now
  land at ≈ −74°, 40.7°. `detectFormat` also now recognises extracted SLPK dirs (`3dSceneLayer.json.gz`/`nodepages/`).
- **All six converters moved under `packages/<fmt>-to-3dtiles/`** (workspace members); core imports repointed
  (`../../core`), meta-converter registry paths updated. Meta dispatch retested on all formats. (In-process
  `convert()` export remains the next step; dispatch is still child-process.)
- **Viewer/inspector**: added Potree LAZ pill + `inspect:lion-laz`; regenerated all changed outputs (rad GE,
  potree decode, i3s placement) incl. the `output-meta-converter/` set.
- **README**: format table notes tiled-LAZ; `.3tz`/upgrades now point to CesiumGS **3d-tiles-tools**;
  added **loaders.gl I3S test-data** to open-data samples; Missing-features section trimmed to what's still open.

### Added / Changed — 2026-06-22 (parallelism rollout, I3S + Potree on real data, LAS/LAZ, output reorg)
- **Parallelism rolled out to all five operational converters.** `rad`, `sog`, `copc`, `potree` joined
  `lcc` on the shared `core` async-gzip + `parallelMap` tier (bounded concurrency = cores−1). Verified
  equivalent output: **rad byte-identical**, **copc byte-identical** (autzen 23.0→16.9 s), **potree
  byte-identical** (lion 6.2→5.0 s), **sog content-identical** (same 2054 tiles / 10,995,501 splats;
  tiles renumbered in task-order, deterministic across runs). `sog/spzGlb.js` deleted (now imports core).
- **I3S converter validated on real SLPKs.** `Buildings_NewYork_v18` (3DObject mesh, v1.8) →
  **5882 glTF TRIANGLES tiles**. Fixed the load-bearing encoding detector (was gating the whole layer as
  Draco when buffer 0 is uncompressed). `SMALL_AUTZEN_LAS_All` (PointCloud, **LEPCC**) → fast-fail (no
  decoder). CRS/ENU placement remains the known caveat. Status 🟡 draft → mesh works.
- **Potree validated on real datasets** (iTowns `lion` 2.0 BROTLI = 3,954,696 pts exact; `lion_takanawa`
  1.7 = 167 tiles). **Potree 1.4 inline-hierarchy** and **1.x LAZ** now **fast-fail** with stale-format
  messages (exit 1, no output) instead of writing an invalid `root:null` tileset.
- **Plain (non-COPC) LAS/LAZ** support added to `copc-to-3dtiles` (`plainLas.js`): detect via missing COPC
  VLR → flat tiling (≤2 M pts/tile, no native LoD), LAZ via `laz-perf`. Single-tile LAS tested; multi-tile
  + non-COPC LAZ end-to-end UNTESTED (no sample).
- **Meta-converter retested on every format** via the `3dtiled` CLI → `sample-data/output-meta-converter/`
  (auto-detect + dispatch): rad 11 · sog 2054 · lcc 154 · copc 278 · potree 1624 · **i3s 5882** tiles.
  Fixed `detectFormat` to recognize **extracted SLPK dirs** (`3dSceneLayer.json.gz` / `nodepages/`).
  **Note:** the meta-CLI requires `npm install` first (workspace symlink) — without it the bare
  `3dtiles-convert-core` import fails with `ERR_MODULE_NOT_FOUND`.
- **Output dirs reorganized** `sample-data/output-<fmt>/` → **`sample-data/output/<fmt>/`**; viewer presets
  (15), inspector scripts, and README paths repointed. **Viewer pills added**: Potree ×2, I3S (NYC), and a
  **meta-converter group** (🔀 ×6) pointing at `output-meta-converter/`; matching `inspect:*` scripts.
- **README**: format-comparison table **split** into Output / point-cloud&mesh / Gaussian-splat; added a
  **Parallelism (per-converter)** table and a **Missing features & unsupported code-paths** section.
- **Naming**: kept the `<fmt>-to-3dtiles` convention and the **`3dtiled`** CLI name; purged `@3dtiled/*`
  from docs/source (shared packages are unscoped `3dtiles-convert-core` / `3dtiles-convert`).

### Added — monorepo, shared core, meta-converter, parallelism (see ARCHITECTURE.md)
- **npm workspaces** root (`packages/*`). **`3dtiles-convert-core`** holds the shared machinery: the
  canonical SPZ-v2 + GLB splat encoder (now **async gzip** for parallelism), POINTS GLB writer,
  `parallelMap` (bounded concurrency) + `WorkerPool` (worker_threads), and `detectFormat`.
- **`3dtiles-convert`** — the **meta-converter**: `convert(input, outDir, opts)` JS API + `3dtiled`
  CLI that auto-detects the format and dispatches. Detection covers rad/sog/lcc/copc/potree/i3s.
  Dispatches to the standalone converters today (non-breaking); migrates to in-process `convert()`
  as each converter moves into `packages/`.
- **Parallelism** wired into `lcc-to-3dtiles` as the first adopter: two-phase (build tree + collect
  tasks → `parallelMap` decode/encode/gzip/write); uses `3dtiles-convert-core`. Validated identical output
  (11,424,293 splats), ~20% faster on Guan_Temple (more on gzip-heavy formats like SOG).
- **README**: format-comparison table + a **Runtime (Node / browser-capable)** table per converter
  (decoders mostly portable / WASM; Node-only gates are I/O + gzip/brotli + workers).

### Added — converters
- **sog-to-3dtiles** — PlayCanvas Streamed SOG → 3D Tiles. Walks the binary spatial tree
  (interior = grouping, leaf = REPLACE LOD chain); decodes each chunk via
  `@playcanvas/splat-transform`'s `readSog` (CPU `webp.wasm`, no GPU) into a `DataTable`,
  re-encodes to SPZ-v2 GLB. Validated on `example_skatepark_02` (2,054 tiles) and
  `example_roman_parish_02` (37,725 tiles). Memory-bounded (decode chunk → write → release).
  `scripts/fetch-sog.mjs` downloads a full streamed-SOG dataset.
- **lcc-to-3dtiles** — XGRIDS LCC → 3D Tiles. Reverse-engineered the uncompressed 32-B/splat
  `Data.bin` layout (pos f32×3 · color rgba8 (a=opacity) · rot u32 10-10-10-2 · scale u16×3),
  parses `meta.lcc` + `Index.bin` (Unit grid × LODs). Validated on `Guan_Temple`
  (154 tiles, 11,424,293 splats = `totalSplats`). Rotation matches the LCC-Web-SDK `QUAT_TAB`.
  Scale decode under active refinement (geometric vs. v5 codebook-LUT). SH not yet emitted.
- **i3s-to-3dtiles** — 🟡 draft (UNTESTED, no SLPK sample): node-tree → tileset, OBB→box,
  `DefaultGeometrySchema` mesh / PointCloud → glTF. Draco/textures/attributes/legacy index gated out.
- **potree-to-3dtiles** — 🟡 Potree octree point cloud → 3D Tiles glTF POINTS. Auto-detects 2.0
  (`metadata.json`/`hierarchy.bin`/`octree.bin`, incl. BROTLI) and 1.x (`cloud.js`/`.hrc`/`.bin`).
  Octree→tree, `refine: ADD`, GE = spacing/2^depth. 2.0 decode validated on a synthetic dataset
  (positions + RGB exact); 1.x best-effort; both untested on real data; output not geo-referenced.

### Fixed — rad-to-3dtiles (the "spiky render" saga)
- **SPZ v2, not v3** — `KHR_gaussian_splatting_compression_spz_2` is locked to SPZ v2 (3-byte
  "first-three" rotations). Emitting v3 mis-strided the rotation block in CesiumJS's decoder.
- **RAD column byte-layout** (the root cause, confirmed from SparkJS Rust `rad.rs` encoders):
  `f16`/`oct88r8` are **interleaved**, `ln_0r8`/`r8_delta` **planar**, `f32_lebytes` byte-transposed.
  Reading alpha & orientation as planar corrupted opacity + rotation (positions stayed correct, so
  the shape showed through the noise). Fixed; scales correctly reverted to planar.
- **`lodOpacity`** — RAD encoding params live under `meta.splatEncoding` (not `meta.encoding`);
  the missed `lodOpacity: true` meant opacity wasn't doubled. Cross-validated vs William's PLY
  pipeline: keep `α×1` (`--alpha-scale` flag added for A/B).
- **geometricError** — uniform-per-depth, anchored to a featureSize/spatial proxy with natural
  halving (`--ge-scale` / `--ge-layer`, default 1; an earlier ×16/×8 hack over-refined everything).
- **Bounding volumes** — emitted in the Z-up tileset frame (`RX+90°`), nested bottom-up
  (parent ⊇ children); root `RX(180°)` transform corrects the inverted-up artifact.
- Noise filtering made **opt-in** (`--opacity-filter`, `--max-scale-mult`, default off) — SparkJS
  renders the RAD without discarding splats, so we don't either by default.
- Processing-time estimate + actual-time logging.

### Added — viewer (`viewer.html`)
- Renderer toggle (CesiumJS / 3DTilesRendererJS-via-SparkJS); preset pills for every sample
  (RAD, SOG, LCC, COPC, PLY-comparison, alpha variants).
- SparkJS render settings on the 3DGS plugin (`maxStdDev=√8`, `blurAmount=0.3`); reaches the shared
  SparkRenderer to set `lodInflate`/`lodSplatScale`. 🪲 Debug tiles (boxes coloured by depth, dimmed).
  Max-SSE and FOV inputs; orbit/globe/env controls; Google-hybrid basemap default.

### Added — tooling & docs
- `tools-inspector/` (WilliamLiu 3DTiles-Inspector) with `npm run inspect:*` scripts.
- Local **build-lod** build recipe (rustup GNU + `rust-mingw` + `--no-default-features`) for the
  PLY→RAD→3DTiles comparison vs `3dgs-ply-3dtiles-converter`.
- `docs-references/`: `spz-format`, `KHR_gaussian_splatting(+_spz_2)`, `sog`, `streamed-sog`,
  `lcc-format`, `i3s-spec`, `nexus-format`, plus a top-of-README format-comparison table +
  per-format Mermaid diagrams.

### Known limitations
- **Spherical harmonics** not yet emitted (DC only) on any path — the largest remaining fidelity gap.
- LCC scale decode (v3 geometric vs v5 codebook) and SH still being finalised.
- Tile conversion is **single-threaded / sequential** (see README "Performance"); a worker pool is the
  obvious next optimization.
