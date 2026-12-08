# The whole ArcGIS Online integrated-mesh catalogue (2026-12-08)

Every public item ArcGIS Online's search tags `typekeywords:"IntegratedMesh"` (no key), not only the ~900 that
terrain-viewer's coverage layer listed (those were the 2026-12-08 import, `../esri-only/`). The coverage layer drops
items under 5 km²; here the small single-site meshes are kept, in a new set, `esri-sites`.

| Step | Script | Output |
| --- | --- | --- |
| 1. Crawl the search, sliced by `modified` year (a slice is halved while it holds more than 9,900 results; search stops at 10,000). The field is lower case: `typeKeywords:` matches nothing | `crawl.mjs` | `items.json` |
| 2. Dedupe: items without a service, Esri's test and publisher accounts (`scenelayerpublisher` …) and QA host, services already in a set or in search4's `vendors.json` (host + path; org id + service name across SceneServer/3DTilesServer), services the 2026-12-08 import vetted and dropped, index items over 4°, several items of one service, one mesh as both SceneServer and 3DTilesServer | `dedupe.mjs` | `candidates.json`, `drops.jsonl` |
| 3. Probe anonymously: the SceneServer, its mesh layer, the root node page, one geometry (3D Tiles: tileset.json and one content); 8 requests per host at most, retries on 429/5xx | `probe.mjs` | `probe.jsonl` |
| 4. Classify (public bodies, universities and personal accounts → public; vendors, survey and drone firms, Esri staff → vendor; "internal use only", "client data", "all rights reserved", Queensland SISP → restricted) and drop failed probes, non-mesh layers, tests, generic names without a description, tiny or untextured small layers, spatial twins | `classify.mjs` | `staged.json`, `groups.json`, `drops.jsonl` |
| 5. Bake bounds and footprints of the staged manifest: `aggregate-bake-bounds.mjs` in chunks of 100, three at a time, with a time limit per chunk (one bake of 6,500 layers stalls for hours on a few and writes nothing until the end) | `bake-chunks.mjs --server=http://[::1]:<port>` | `staged.json` (with bounds) |
| 6. Drop unbelievable bounds (none, no footprint, centre far below or above the ellipsoid, footprint under 0.0005 km²) and twins of what the sets hold (footprint centre within ~300 m, area within 3 %); name each entry from Esri's reverse geocoder; place it: public ≥ 5 km² → `photomeshes-world`, public < 5 km² → `esri-sites`, vendor → `vendor-meshes`, restricted → `restricted-meshes` | `place.mjs` | `new-entries.json`, `geocache.json`, the set files, `drops.jsonl` |

## Result (2026-12-08)

11,856 items, 11,756 service URLs; 8,928 candidates after dedupe; 7,592 answered the probe anonymously; 6,482 classified;
6,017 placed after the bake: 4,284 in `esri-sites` (new), 30 in `photomeshes-world`, 1,681 in `vendor-meshes`, 22 in
`restricted-meshes`. Dropped (5,839): 1,492 items of services already held, 1,218 Esri test/publisher accounts and QA
host, 1,336 behind a token or gone, 1,100 twins, 378 tests, generic names and tiny objects, 143 placed wrong or without
bounds, 85 vetted out by the earlier import, 44 index items over 4°, 43 packages without a service.

Committed: the scripts and the drops (`drops.jsonl`, one line per dropped item with its reason). Not committed (17 MB,
git-ignored, rebuilt by the scripts): the crawl (`items.json`), the probes (`probe.jsonl`), the placed entries without
their bounds (`new-entries.json`, their content is in the set files) and the geocoder cache (`geocache.json`); and the derived
`candidates.json`, `staged.json` and `groups.json`.